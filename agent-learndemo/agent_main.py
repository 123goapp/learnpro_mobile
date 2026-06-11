"""Demo Learning ("Học thử") voice agent — livekit-agents 1.x.

Registered as `agent_name="demo-agent"` to match the backend's explicit
dispatch (DEMO_PRO_AGENT_NAME in `aes-function.ts`). The backend's
`generateTokenDemo` mints room `demo_room_{userId}_{uuid}` and dispatches THIS
agent with job metadata `{user_id, userId, level, native_language}` — NO
lessonId, NO goal. The trial lesson is resolved entirely from the user's
Survey via `GET /internal/agent-context/demo?userId=...`.

Mirrors the LearnPath agent's audio→Azure→evaluation pipeline and the demo's
voice UX (Agent + AgentSession + sync_transcription + DTLN noise suppression
+ English-anchor STT), but DIFFERS deliberately:

  - NO finite-state machine / lesson_engine — the LLM tracks the 5 steps from
    chat history (per DemoLearn_Prompt_V1.0). The only tool is `end_demo`.
  - NO user_progress_history / resume — the demo is standalone.
  - Pronunciation scores persist to `evaluation_histories` with
    evaluation_type="DEMO", lesson_id=0, mode="UNSCRIPTED" — exactly what
    `lessons.service.getDemoResult` reads, aggregates, then deletes.
  - The same iOS data-channel contract is reused: `evaluation_message`
    (evaluation.result / evaluation.skipped), `first_user_message`, and
    `lesson.completed` (fired by `end_demo` after the wrap-up). FE unchanged.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentSession,
    AutoSubscribe,
    JobContext,
    RoomInputOptions,
    RoomOutputOptions,
    RunContext,
    WorkerOptions,
    cli,
    function_tool,
    stt,
)

try:
    from livekit.agents.voice.transcription.text_transforms import replace as text_replace
    _TEXT_REPLACE_OK = True
except Exception:  # pragma: no cover
    _TEXT_REPLACE_OK = False

from livekit.plugins import openai, silero

# ElevenLabs TTS (premium tutor voices) — optional; fallback OpenAI nếu thiếu.
try:  # pragma: no cover
    from livekit.plugins import elevenlabs as _elevenlabs  # type: ignore

    _ELEVENLABS_OK = True
except Exception:  # noqa: BLE001
    _elevenlabs = None  # type: ignore
    _ELEVENLABS_OK = False

try:
    from livekit.plugins.turn_detector.multilingual import MultilingualModel
    _TURN_DETECTOR_AVAILABLE = True
except Exception:
    _TURN_DETECTOR_AVAILABLE = False

try:
    from livekit.plugins import dtln
    _DTLN_AVAILABLE = True
except Exception:
    _DTLN_AVAILABLE = False

from config import AgentConfig, load_config
from context_client import AgentContextClient
from events import (
    emit_evaluation_result,
    emit_evaluation_skipped,
    emit_first_user_message,
    emit_lesson_completed,
)
from progress_persist import DbConfig, insert_evaluation_history
from prompt_builder import build_system_prompt
from audio_capture import UserAudioCapture
from pronunciation import assess_pronunciation, is_english_utterance
from stt_hallucination import is_likely_stt_hallucination
from tool_call_sanitizer import sanitize_text_stream


load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("agent.main")


def _build_tts(ctx: dict, cfg):
    """Chọn TTS theo ctx['tts'] (ElevenLabs nếu đủ điều kiện, ngược lại OpenAI)."""
    import os
    tts_cfg = (ctx or {}).get("tts") or {}
    provider = tts_cfg.get("provider")
    voice = tts_cfg.get("voice")
    if provider == "elevenlabs" and voice and _ELEVENLABS_OK:
        try:
            log.info("[TTS] ElevenLabs voice_id=%s", voice)
            return _elevenlabs.TTS(
                voice_id=voice,
                model="eleven_turbo_v2_5",
                api_key=(os.environ.get("ELEVEN_API_KEY") or os.environ.get("ELEVENLABS_API_KEY")),
            )
        except Exception as e:  # noqa: BLE001
            log.warning("[TTS] ElevenLabs init failed (%s) → fallback OpenAI", e)
    log.info("[TTS] OpenAI voice=%s", cfg.openai_tts_voice)
    return openai.TTS(model="gpt-4o-mini-tts", voice=cfg.openai_tts_voice)


def _build_stt(cfg):
    """Build the OpenAI STT (ported from agent-freetalk, 2026-06-11).

    BATCH (default, like the 1.4.3 Demo): bare gpt-4o-transcribe — the LOCAL
    Silero VAD gates audio, so only speech is sent to OpenAI and room noise is
    rejected at the device. No English `prompt=` anchor (bilingual global
    learners) and no near_field (suppressed speech unless at the mic).
    REALTIME (ENV STT_USE_REALTIME=true, fallback): WSS streaming with a raised
    server_vad threshold."""
    kwargs = dict(model="gpt-4o-transcribe", detect_language=True)
    if cfg.stt_use_realtime:
        log.info("[STT] mode=REALTIME (server VAD, threshold=%s)", cfg.stt_vad_threshold)
        kwargs["use_realtime"] = True
        kwargs["turn_detection"] = {
            "type": "server_vad",
            "threshold": cfg.stt_vad_threshold,
            "prefix_padding_ms": 300,
            "silence_duration_ms": cfg.stt_vad_silence_ms,
        }
    else:
        log.info("[STT] mode=BATCH (local Silero VAD gate, like Demo)")
        kwargs["use_realtime"] = False
    return openai.STT(**kwargs)


class _FilteredAgent(Agent):
    """Agent that drops Whisper STT prompt-echo hallucinations at `stt_node`
    and scrubs leaked tool-call syntax from the outbound text streams.

    Ported verbatim from the LearnPath agent — same rationale: filtering at
    the pipeline chokepoint prevents phantom user bubbles + the LLM replying
    to its own STT prompt; scrubbing both the tts_node and transcription_node
    forks stops the learner ever seeing `end_demo(...)` in a bubble.
    """

    async def stt_node(self, audio, model_settings):  # type: ignore[override]
        gen = Agent.default.stt_node(self, audio, model_settings)
        if gen is None:
            return
        _drop_types = (
            stt.SpeechEventType.FINAL_TRANSCRIPT,
            stt.SpeechEventType.INTERIM_TRANSCRIPT,
            stt.SpeechEventType.PREFLIGHT_TRANSCRIPT,
        )
        async for ev in gen:
            try:
                if getattr(ev, "type", None) in _drop_types:
                    alts = getattr(ev, "alternatives", None) or []
                    txt = (alts[0].text if alts else "") or ""
                    # Đường A (2026-06-11): prompt anchor removed → only the
                    # static instructional-phrase filter runs here.
                    if txt and is_likely_stt_hallucination(txt):
                        log.info("[STT] dropping hallucination at stt_node: %r", txt)
                        continue
            except Exception as e:  # noqa: BLE001
                log.warning("[STT] stt_node filter error: %s", e)
            yield ev

    async def tts_node(self, text, model_settings):  # type: ignore[override]
        async for frame in Agent.default.tts_node(
            self, sanitize_text_stream(text), model_settings
        ):
            yield frame

    async def transcription_node(self, text, model_settings):  # type: ignore[override]
        async for chunk in Agent.default.transcription_node(
            self, sanitize_text_stream(text), model_settings
        ):
            yield chunk


def _parse_metadata(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {}


# ─── Session-wide state exposed to tools via RunContext.userdata ────────────

# Detects the `end_demo` tool written as TEXT (e.g. `end_demo(...)` or
# `functions.end_demo(...)`) instead of being CALLED. The demo's only end
# mechanism is the `end_demo` tool; when the LLM leaks it as text the session
# never ends and iOS waits for one more user turn (Bug 2026-06-05). Detecting
# the leak lets the auto-end fallback fire deterministically. Only `end_demo`
# is matched (NOT report_pronunciation_score etc.) so mid-lesson turns can't
# trip it.
_END_DEMO_TEXT_RE = re.compile(r"(?:functions\.)?end_demo\s*\(")


def _looks_like_end_demo(text: str) -> bool:
    return bool(text) and bool(_END_DEMO_TEXT_RE.search(text))


class DemoState:
    """Bundles what the `end_demo` tool + event handlers need. No FSM."""

    def __init__(
        self,
        *,
        cfg: AgentConfig,
        db_cfg: DbConfig,
        room: rtc.Room,
        user_id: str,
        demo: dict[str, Any],
        learner_name: str,
        native_language: str,
    ) -> None:
        self.cfg = cfg
        self.db_cfg = db_cfg
        self.room = room
        self.user_id = user_id
        self.demo = demo
        self.learner_name = learner_name
        self.native_language = native_language
        self.first_user_emitted: bool = False
        self.demo_end_triggered: bool = False


# ─── Tool: end the demo ─────────────────────────────────────────────────────

@function_tool(
    description=(
        "End the demo trial session. Call IMMEDIATELY after the wrap-up speech "
        "in Step 5 — do not wait for learner input. Pass `ai_summary`: a 1-2 "
        "sentence personal feedback in the learner's tutor language."
    )
)
async def end_demo(
    ctx: RunContext,  # type: ignore[no-untyped-def]
    ai_summary: str = "",
):
    sess: DemoState = ctx.userdata
    if sess.demo_end_triggered:
        return json.dumps({"status": "already_ended"})
    sess.demo_end_triggered = True

    # Wait for the wrap-up TTS to finish playing before switching iOS to the
    # Result screen — same race the LearnPath end_lesson guards against.
    try:
        await asyncio.wait_for(ctx.wait_for_playout(), timeout=60.0)
        log.info("[end_demo] TTS playout finished — emitting lesson.completed")
    except asyncio.TimeoutError:
        log.warning("[end_demo] TTS playout timeout — emitting anyway")
    except Exception as e:  # noqa: BLE001
        log.warning("[end_demo] wait_for_playout failed: %s", e)
    await asyncio.sleep(0.3)
    await emit_lesson_completed(sess.room, ai_summary or "Demo complete")
    return json.dumps({"status": "demo_ended"})


# ─── Entrypoint ─────────────────────────────────────────────────────────────

async def entrypoint(ctx: JobContext) -> None:
    cfg = load_config()
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    log.info("Connected to room: %s", ctx.room.name)

    participant = await ctx.wait_for_participant()
    log.info("Participant joined: %s (kind=%s)", participant.identity,
             getattr(participant, "kind", "?"))

    @ctx.room.on("track_subscribed")
    def _on_track(track, _pub, p):  # type: ignore[no-untyped-def]
        log.info("[track_subscribed] kind=%s from=%s", track.kind, p.identity)

    # Metadata — backend dispatches the demo agent with {user_id, userId,
    # level, native_language}. There is NO lessonId / goal.
    job_meta = getattr(getattr(ctx, "job", None), "metadata", None) or ctx.room.metadata
    md = _parse_metadata(job_meta)
    if not md and getattr(participant, "metadata", None):
        md = _parse_metadata(participant.metadata)
    log.info("Dispatch metadata: %s", md)
    user_id = str(md.get("userId") or md.get("user_id") or "")
    if not user_id:
        log.error("Missing userId in dispatch metadata; aborting demo.")
        return

    # Resolve the single trial lesson from the user's Survey. The backend
    # throws a clear error (no silent guessing) when level/goal can't be
    # mapped — we abort the job rather than teach arbitrary content.
    context_client = AgentContextClient(cfg.backend_base_url, cfg.internal_agent_key)
    try:
        demo_ctx = await context_client.get_demo_context(user_id)
    except Exception as e:  # noqa: BLE001
        log.exception("Failed to fetch demo context for user %s: %s", user_id, e)
        return

    demo = demo_ctx.get("demo") or {}
    user_block = demo_ctx.get("user") or {}
    tutor_block = demo_ctx.get("tutor") or {}

    native_language = user_block.get("nativeLanguage") or "vi"
    learner_name = md.get("learnerName") or user_block.get("name") or ""
    # Tutor TEACHING/GREETING language ("Ngôn ngữ của gia sư"); defaults to
    # native_language when the user hasn't picked a separate tutor language.
    response_language = (
        str(user_block.get("responseLanguage") or "").strip() or native_language
    )
    # Selected tutor persona; default "Nova" (the DemoLearn prompt default).
    tutor_name = (tutor_block.get("name") or "").strip() or "Nova"

    if not demo.get("phrase"):
        log.error("Demo context has no phrase for user %s; aborting.", user_id)
        return

    db_cfg = DbConfig(
        host=cfg.db_host,
        port=cfg.db_port,
        dbname=cfg.db_name,
        user=cfg.db_user,
        password=cfg.db_password,
    )

    sess_state = DemoState(
        cfg=cfg,
        db_cfg=db_cfg,
        room=ctx.room,
        user_id=user_id,
        demo=demo,
        learner_name=learner_name,
        native_language=native_language,
    )

    # ── Mutable holder for the LIVE tutor language (Bug 2026-06-05) ────
    # iOS only PATCHes the backend profile when the user changes "Ngôn ngữ của
    # gia sư" mid-session (no live LiveKit signal). A background poller (spawned
    # after session.start) re-fetches the demo context and, when responseLanguage
    # changes, rebuilds this prompt and applies it via agent.update_instructions
    # so the NEXT turn speaks the new language. Mirrors agent-learnpath.
    lang_state: dict[str, str] = {"response_language": response_language}

    def _build_instructions(resp_lang: str) -> str:
        return build_system_prompt(
            demo,
            native_language,
            tutor_name=tutor_name,
            learner_name=learner_name,
            response_language=resp_lang,
        )

    instructions = _build_instructions(response_language)

    # STT: BATCH gpt-4o-transcribe gated by local Silero VAD (Đường A,
    # 2026-06-11). Bilingual global learners → no English prompt anchor /
    # near_field (they mis-detected short native-language speech). See
    # _build_stt() for the realtime fallback.
    agent = _FilteredAgent(
        instructions=instructions,
        stt=_build_stt(cfg),
        llm=openai.LLM(model=cfg.openai_model, temperature=0.8),
        tts=_build_tts(demo_ctx, cfg),
        # Silero VAD — local noise gate, ENV-tunable (config.py).
        vad=silero.VAD.load(
            activation_threshold=cfg.silero_activation_threshold,
            min_speech_duration=cfg.silero_min_speech_duration,
            min_silence_duration=cfg.silero_min_silence_duration,
        ),
        tools=[end_demo],
    )

    tts_transforms: list[Any] = ["filter_markdown", "filter_emoji"]
    if _TEXT_REPLACE_OK:
        tts_transforms = [text_replace({"<<<NEXT>>>": " "})] + tts_transforms

    session_kwargs: dict[str, Any] = dict(
        userdata=sess_state,
        allow_interruptions=True,
        min_interruption_duration=1.0,
        min_interruption_words=3,
        min_endpointing_delay=2.0,
        max_endpointing_delay=8.0,
        user_away_timeout=1800.0,
        tts_text_transforms=tts_transforms,
    )
    if _TURN_DETECTOR_AVAILABLE:
        try:
            session_kwargs["turn_detection"] = MultilingualModel()
            log.info("Turn detector enabled (MultilingualModel)")
        except Exception as e:  # noqa: BLE001
            log.warning("Turn detector init failed: %s", e)

    session = AgentSession(**session_kwargs)

    async def _on_text_input(sess, ev):  # type: ignore[no-untyped-def]
        text = (getattr(ev, "text", "") or "").strip()
        log.info("[chat] keyboard text received: %r", text)
        if not text:
            return
        sess.interrupt()
        sess.generate_reply(user_input=text)

    await session.start(
        agent=agent,
        room=ctx.room,
        room_input_options=RoomInputOptions(
            text_enabled=True,
            audio_enabled=True,
            text_input_cb=_on_text_input,
            # DTLN noise_cancellation REMOVED (Đường A, 2026-06-11): it
            # distorted the speech signal; the local Silero VAD gate (batch STT)
            # rejects room noise without touching the signal.
            close_on_disconnect=False,
        ),
        room_output_options=RoomOutputOptions(
            transcription_enabled=True,
            audio_enabled=True,
            sync_transcription=True,
        ),
    )
    log.info("Agent session started")

    # ── Live tutor-language poller (Bug 2026-06-05) ───────────────────
    # Mid-session "Ngôn ngữ của gia sư" switch: re-fetch the demo context every
    # few seconds and, when responseLanguage changes, rebuild + apply the system
    # prompt live (agent.update_instructions) so the NEXT turn speaks the new
    # language. The current turn finishes in the old language — acceptable.
    # Resilient: a poll failure is logged + swallowed (never crashes the session);
    # cancelled cleanly on shutdown. Mirrors agent-learnpath._lang_poller.
    async def _lang_poller() -> None:
        interval = cfg.lang_poll_interval_s
        if interval <= 0:
            return
        while True:
            await asyncio.sleep(interval)
            try:
                fresh = await context_client.get_demo_context(user_id)
                fresh_user = fresh.get("user") or {}
                new_lang = (
                    str(fresh_user.get("responseLanguage") or "").strip()
                    or native_language
                )
                if new_lang and new_lang != lang_state["response_language"]:
                    old_lang = lang_state["response_language"]
                    lang_state["response_language"] = new_lang
                    await agent.update_instructions(_build_instructions(new_lang))
                    log.info("[LANG-SWITCH] %s -> %s", old_lang, new_lang)
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                log.warning("[lang-poll] failed (ignored): %s", e)

    _lang_poller_task = asyncio.create_task(_lang_poller())

    async def _cancel_lang_poller() -> None:
        _lang_poller_task.cancel()
        try:
            await _lang_poller_task
        except (asyncio.CancelledError, Exception):  # noqa: BLE001
            pass

    ctx.add_shutdown_callback(_cancel_lang_poller)

    # ── Audio capture for Azure pronunciation ─────────────────────────
    audio_capture = UserAudioCapture(max_seconds=15.0)
    audio_capture.attach(ctx.room, participant.identity)

    # Build the lesson-specific English word set so the heuristic accepts the
    # demo phrase / keywords / expansion as English.
    lesson_english_words: set[str] = set()
    for field in ("phrase", "keywords", "expansion"):
        val = (demo.get(field) or "")
        for part in str(val).lower().split():
            w = part.strip(".,!?;:\"'()[]_")
            if w:
                lesson_english_words.add(w)

    async def _assess_and_broadcast(reference_text: str) -> None:
        """Azure-assess the recent learner audio, persist a DEMO eval row, and
        emit the score over the iOS data channel (`evaluation_message`)."""
        try:
            if not cfg.azure_speech_key:
                await emit_evaluation_skipped(ctx.room)
                return
            est_seconds = max(3.0, min(12.0, len(reference_text) / 25.0))
            audio_bytes = await audio_capture.get_recent_audio(seconds=est_seconds + 1.0)
            if len(audio_bytes) < 6400:
                log.info("Not enough audio buffered (%dB) for %r",
                         len(audio_bytes), reference_text)
                await emit_evaluation_skipped(ctx.room)
                return
            log.info("Azure assess %r (~%.1fs audio)",
                     reference_text, len(audio_bytes) / 32000)
            scores = await asyncio.to_thread(
                assess_pronunciation,
                audio_bytes,
                reference_text,
                speech_key=cfg.azure_speech_key,
                speech_region=cfg.azure_speech_region,
            )
            if not scores:
                await emit_evaluation_skipped(ctx.room)
                return

            # Persist as a DEMO row (lesson_id=0, UNSCRIPTED) — getDemoResult
            # aggregates these then deletes them.
            try:
                insert_evaluation_history(
                    sess_state.db_cfg,
                    user_id=sess_state.user_id,
                    lesson_id=0,
                    step_type=None,
                    evaluation_type="DEMO",
                    mode="UNSCRIPTED",
                    reference_text=reference_text,
                    recognized_text=scores.recognized_text or reference_text,
                    pronunciation_score=float(scores.pron_score),
                    accuracy_score=float(scores.accuracy_score),
                    fluency_score=float(scores.fluency_score),
                    completeness_score=float(scores.completeness_score),
                    prosody_score=float(scores.prosody_score),
                    final_score=float(scores.pron_score),
                    raw_assessment_response=scores.raw,
                )
            except Exception as e:  # noqa: BLE001
                log.warning("DEMO score persist failed: %s", e)
            try:
                await context_client.refresh_user_summary(sess_state.user_id)
            except Exception as e:  # noqa: BLE001
                log.warning("refresh_user_summary failed: %s", e)

            # Demo Learning does not score grammar / communication, so omit those
            # keys (grammar_score / comm_score default to None → not sent).
            # Accuracy + Completeness ARE Azure metrics, so surface them too — iOS
            # renders the score keys it recognises and skips the rest.
            await emit_evaluation_result(
                ctx.room,
                pron_score=scores.pron_score,
                accuracy_score=scores.accuracy_score,
                fluency_score=scores.fluency_score,
                completeness_score=scores.completeness_score,
                prosody_score=scores.prosody_score,
            )
        except Exception as e:  # noqa: BLE001
            log.exception("_assess_and_broadcast failed: %s", e)

    # ── Hook STT user transcripts: first_user_message + Azure scoring ─
    @session.on("user_input_transcribed")
    def _on_user_transcribed(ev):  # type: ignore[no-untyped-def]
        if not getattr(ev, "is_final", False):
            return
        text = (getattr(ev, "transcript", "") or "").strip()
        if not text:
            return
        if is_likely_stt_hallucination(text):
            log.info("[STT] dropping likely hallucination: %r", text)
            return
        lang = (getattr(ev, "language", "") or "").lower()
        log.info("[STT] user said: %r (lang=%s)", text, lang or "?")
        if not sess_state.first_user_emitted:
            sess_state.first_user_emitted = True
            asyncio.create_task(emit_first_user_message(ctx.room, text))

        # Score any English utterance — the demo is a speaking trial, so every
        # English turn (Steps 3 & 4) should produce a pronunciation score.
        is_english = lang.startswith("en") if lang else is_english_utterance(
            text, extra_english_words=lesson_english_words,
        )
        if not is_english:
            log.info("Skipping Azure — utterance not English (lang=%r)", lang)
            asyncio.create_task(emit_evaluation_skipped(ctx.room))
            return
        asyncio.create_task(_assess_and_broadcast(text))

    # ── Auto-end fallback (Bug 2026-06-05) ────────────────────────────
    # The demo's only end mechanism is the `end_demo` tool. When the LLM speaks
    # the Step-5 wrap-up but writes `end_demo(...)` as TEXT instead of CALLING
    # it (the "TOOLS ARE SILENT" rule is sometimes violated), nothing ends the
    # session → iOS waits for ONE MORE user utterance before showing the Result
    # screen. This deterministic fallback (mirrors agent-learnpath's summary
    # auto-end) detects the leaked call in the committed assistant turn and fires
    # `lesson.completed` itself — AFTER the wrap-up TTS plays out, so iOS does
    # NOT switch mid-speech. Idempotent via `demo_end_triggered`.
    @session.on("conversation_item_added")
    def _on_item(ev):  # type: ignore[no-untyped-def]
        try:
            item = ev.item
            role = getattr(item, "role", "")
            text = getattr(item, "text_content", None) or getattr(item, "content", "") or ""
            if role != "assistant" or not isinstance(text, str) or not text.strip():
                return
            if _looks_like_end_demo(text) and not sess_state.demo_end_triggered:
                sess_state.demo_end_triggered = True
                log.info("[auto-end] end_demo leaked as text → waiting for TTS playout")

                async def _fire():
                    try:
                        sh = session.current_speech
                        if sh is not None and not sh.done():
                            await asyncio.wait_for(sh.wait_for_playout(), timeout=60.0)
                        else:
                            await asyncio.sleep(0.8)
                    except asyncio.TimeoutError:
                        log.warning("[auto-end] TTS playout timeout — emitting anyway")
                    except Exception as e:  # noqa: BLE001
                        log.warning("[auto-end] wait_for_playout failed: %s", e)
                    log.info("[auto-end] TTS done → emitting lesson.completed")
                    await emit_lesson_completed(ctx.room, "Demo complete")

                asyncio.create_task(_fire())
        except Exception as e:  # noqa: BLE001
            log.warning("conversation_item_added (demo auto-end) failed: %s", e)

    # ── Kickoff: start Step 1 (Hook & Situation) ──────────────────────
    learner_addr = f" {learner_name}" if learner_name else ""
    initial_instructions = (
        f"Start the TRIAL demo lesson NOW with STEP 1 (Hook & Situation). "
        f"Greet the learner{learner_addr} in {response_language} and introduce "
        f"yourself as {tutor_name}. Use the hook to paint a specific real-life "
        f"situation that motivates today's phrase, but DO NOT reveal the target "
        f"phrase yet. End by asking if they're ready to learn. Keep it short "
        f"(2-3 sentences)."
    )
    log.info("[kickoff] demo step 1 (%d chars instr)", len(initial_instructions))
    try:
        session.generate_reply(instructions=initial_instructions)
        log.info("[kickoff] generate_reply scheduled")
    except Exception as e:  # noqa: BLE001
        log.warning("[kickoff] generate_reply failed (%s) — falling back to say()", e)
        try:
            _name_addr = f" {learner_name}" if learner_name else ""
            fallback = (
                f"Hello{_name_addr}! I'm {tutor_name}. Ready to learn something "
                f"useful in English today?"
            )
            session.say(fallback, allow_interruptions=True)
            log.info("[kickoff] say() fallback scheduled")
        except Exception as e2:  # noqa: BLE001
            log.exception("[kickoff] both generate_reply and say failed: %s", e2)


def main() -> None:
    cli.run_app(WorkerOptions(
        entrypoint_fnc=entrypoint,
        agent_name="demo-agent",
        # Bug 2026-06-05: never give up reconnecting to LiveKit (default 16 →
        # worker died after host reboot/blip, container "Up" but agent silent).
        max_retry=1_000_000,
    ))


if __name__ == "__main__":
    main()
