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
import enum
import json
import time
import logging
import os
import re
from typing import Any

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    MetricsCollectedEvent,
    metrics,
    Agent,
    AgentSession,
    AutoSubscribe,
    JobContext,
    RoomInputOptions,
    RoomOutputOptions,
    RunContext,
    StopResponse,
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

# FallbackAdapter: ElevenLabs lỗi/HẾT QUOTA lúc synth → tự rớt sang OpenAI TTS.
try:  # pragma: no cover
    from livekit.agents.tts import FallbackAdapter as _TTSFallbackAdapter  # type: ignore

    _TTS_FALLBACK_OK = True
except Exception:  # noqa: BLE001
    _TTSFallbackAdapter = None  # type: ignore
    _TTS_FALLBACK_OK = False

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
from tts_probe import elevenlabs_voice_healthy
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
from pron_detail import extract_weakest
from demo_content import content_matches
from stt_hallucination import is_likely_stt_hallucination
from noise_monitor import NoiseMonitor, poll_interval_s
from tool_call_sanitizer import looks_like_demo_done, sanitize_text_stream


load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("agent.main")


async def _build_tts(ctx: dict, cfg):
    """Chọn TTS theo ctx['tts']: provider='elevenlabs' + voice → (1) cờ thủ công
    TTS_DISABLE_ELEVENLABS bỏ HẲN EL → OpenAI; (2) PROBE key+voice EL 1 lần lúc
    start (GET /v1/voices/{id}); KHÔNG healthy (key chết 401 / voice 404 / quota /
    mạng) → OpenAI thẳng CẢ phiên (tránh FallbackAdapter retry EL mỗi lượt = churn
    → kẹt kickoff → STT câm). Healthy → ElevenLabs LÀM CHÍNH + OpenAI(openaiVoice)
    LÀM FALLBACK qua FallbackAdapter (chịu lỗi NGẮT QUÃNG/HẾT QUOTA giữa phiên);
    ngược provider → OpenAI thẳng voice tutor. Lỗi init EL → OpenAI."""
    import os
    tts_cfg = (ctx or {}).get("tts") or {}
    provider = tts_cfg.get("provider")
    voice = tts_cfg.get("voice")
    openai_voice = tts_cfg.get("openaiVoice") or cfg.openai_tts_voice
    openai_tts = openai.TTS(model="gpt-4o-mini-tts", voice=openai_voice)
    # 2026-06-15 — Khi ElevenLabs key CHẾT (401 mọi lần), FallbackAdapter vẫn thử
    # EL TRƯỚC ở mỗi lượt rồi mới rớt OpenAI → retry+recovery churn làm rối nhịp
    # hội thoại (kickoff kẹt → lượt user sau không listen → STT "không nhận voice").
    # Cờ này BỎ HẲN EL → OpenAI sạch. Reversible: bỏ env khi có key EL hợp lệ.
    # (2026-06-16: probe bên dưới tự xử key chết; cờ giữ làm kill-switch thủ công.)
    if os.environ.get("TTS_DISABLE_ELEVENLABS", "").strip().lower() in ("1", "true", "yes"):
        log.info("[TTS] ElevenLabs disabled by env (TTS_DISABLE_ELEVENLABS) → OpenAI voice=%s", openai_voice)
        return openai_tts
    if provider == "elevenlabs" and voice and _ELEVENLABS_OK:
        api_key = os.environ.get("ELEVEN_API_KEY") or os.environ.get("ELEVENLABS_API_KEY")
        # Probe ONCE up-front — a dead key churns the FallbackAdapter every turn.
        if not await elevenlabs_voice_healthy(voice, api_key):
            log.warning(
                "[TTS] ElevenLabs probe unhealthy (voice=%s) → OpenAI voice=%s",
                voice,
                openai_voice,
            )
            return openai_tts
        try:
            eleven_tts = _elevenlabs.TTS(
                voice_id=voice,
                model="eleven_turbo_v2_5",
                api_key=api_key,
            )
            if _TTS_FALLBACK_OK:
                log.info("[TTS] ElevenLabs voice_id=%s + fallback OpenAI voice=%s", voice, openai_voice)
                return _TTSFallbackAdapter([eleven_tts, openai_tts])
            log.info("[TTS] ElevenLabs voice_id=%s (no FallbackAdapter)", voice)
            return eleven_tts
        except Exception as e:  # noqa: BLE001
            log.warning("[TTS] ElevenLabs init failed (%s) → OpenAI voice=%s", e, openai_voice)
    log.info("[TTS] OpenAI voice=%s", openai_voice)
    return openai_tts


async def _prewarm_tts(tts) -> None:
    """Làm ẤM connection TTS TRƯỚC kickoff để câu mở đầu không bị giật/lag (đo:
    OpenAI TTS cold TTFB ~2.9s vs ~0.8s warm qua plugin). Synth 1 câu ngắn rồi BỎ
    (không route ra room). Fire-and-forget — không chặn setup agent. 2026-06-16."""
    try:
        async for _ in tts.synthesize("Hello."):
            pass
        log.info("[prewarm] TTS connection warmed")
    except Exception as e:  # noqa: BLE001
        log.warning("[prewarm] TTS warm failed: %s", e)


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


# Cost cap (2026-06-13): max chat items sent to the LLM per turn. truncate()
# always keeps the system-prompt prefix (cache-friendly) and drops only the
# OLDEST turns. The 5-step demo is far under this cap → never trimmed (no
# behaviour change for step tracking); the cap only guards pathological length.
_LLM_HISTORY_MAX_ITEMS: int = int(os.environ.get("LLM_HISTORY_MAX_ITEMS", "40"))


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
                    _drop = bool(txt) and is_likely_stt_hallucination(txt)
                    # Environment-noise nudge (2026-06-20): on each FINAL, a
                    # dropped echo OR an empty/whitespace transcript (VAD fired
                    # but STT recognised nothing) = noise; a real utterance =
                    # clean. The monitor's rate decides when to nudge.
                    _mon = getattr(self, "_noise_monitor", None)
                    if _mon is not None and getattr(ev, "type", None) == stt.SpeechEventType.FINAL_TRANSCRIPT:
                        try:
                            if _drop or not txt.strip():
                                _mon.record_noise(time.monotonic())
                            else:
                                _mon.record_clean(time.monotonic())
                        except Exception:  # noqa: BLE001
                            pass
                    # Đường A (2026-06-11): prompt anchor removed → only the
                    # static instructional-phrase filter runs here.
                    if _drop:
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

    async def on_user_turn_completed(self, turn_ctx, new_message):  # type: ignore[override]
        """Runs after the learner finishes speaking, BEFORE the LLM replies (the
        pipeline awaits this). 2026-06-12: this is where the REAL Azure
        pronunciation score is measured and injected into the turn context, so
        the tutor's Step-3 feedback quotes the learner's actual number instead of
        inventing one. The entrypoint attaches the scoring closure as
        `_on_user_turn_cb`; awaiting it here (race-free, unlike a parallel STT-event
        task) guarantees the score is in context for THIS reply. Best-effort —
        never block the reply on a scoring failure."""
        # 2026-06-15: demo ĐÃ kết thúc (end_demo / sentinel đã fire) → KHÔNG để LLM
        # trả lời thêm lượt user nào. Nếu không, lượt user lọt vào lúc/sau wrap-up
        # sẽ sinh 1 reply thừa rồi bị FE cắt khi chuyển màn Tổng kết ("định nói tiếp").
        ud = getattr(getattr(self, "session", None), "userdata", None)
        if ud is not None and getattr(ud, "demo_end_triggered", False):
            raise StopResponse()
        cb = getattr(self, "_on_user_turn_cb", None)
        if cb is not None:
            try:
                await cb(turn_ctx, new_message)
            except Exception as e:  # noqa: BLE001
                log.warning("on_user_turn_completed callback failed: %s", e)
        # Cost: cap chat history sent to the LLM (system prefix always kept by
        # truncate → prompt cache intact). Runs AFTER the score-note injection so
        # the fresh telemetry note (most recent item) is retained. 2026-06-13.
        try:
            turn_ctx.truncate(max_items=_LLM_HISTORY_MAX_ITEMS)
        except Exception as e:  # noqa: BLE001
            log.warning("[cost] history truncate failed: %s", e)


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


# Pronunciation "pass" threshold + max guided retries per practice item
# (2026-06-12). Below the threshold the tutor keeps guiding the SAME item up to
# _MAX_PRON_RETRIES times, then praises and moves on. Env-overridable.
_PRON_PASS_THRESHOLD: int = int(os.environ.get("DEMO_PRON_PASS_THRESHOLD", "70"))
_MAX_PRON_RETRIES: int = int(os.environ.get("DEMO_MAX_PRON_RETRIES", "3"))
# Token/sequence-similarity threshold for "did the learner actually SAY the
# target phrase" (Bug 2026-06-17 #2). Env-overridable.
_CONTENT_MATCH_THRESHOLD: float = float(os.environ.get("DEMO_CONTENT_MATCH_THRESHOLD", "0.6"))


# ─── Demo step FSM (2026-06-17, mirrors LearnPath Tab 1's StepType) ──────────
#
# The demo USED to be FSM-less: it scored EVERY learner utterance and inferred
# the step by counting passes. That mis-counted "ready" confirmations + arbitrary
# utterances as practice attempts → it skipped the roleplay and ended early
# (Bug 2026-06-17 #1/#4). Like Tab 1 we now track an explicit step:
#   HOOK → TEACH → PRACTICE → ROLEPLAY → WRAPUP
# Pronunciation is scored ONLY in PRACTICE/ROLEPLAY. The AGENT advances every step
# (2026-06-17 v2 — an LLM-driven advance tool was unreliable): the learner's first
# turn moves HOOK→TEACH, their next turn (the attempt) moves TEACH→PRACTICE, and
# PRACTICE→ROLEPLAY→WRAPUP advance on the real scored signal.
class DemoStep(str, enum.Enum):
    HOOK = "hook"
    TEACH = "teach"
    PRACTICE = "practice"
    ROLEPLAY = "roleplay"
    WRAPUP = "wrapup"


_DEMO_STEP_ORDER: tuple[DemoStep, ...] = (
    DemoStep.HOOK,
    DemoStep.TEACH,
    DemoStep.PRACTICE,
    DemoStep.ROLEPLAY,
    DemoStep.WRAPUP,
)


def _next_demo_step(step: DemoStep) -> DemoStep:
    i = _DEMO_STEP_ORDER.index(step)
    return _DEMO_STEP_ORDER[min(i + 1, len(_DEMO_STEP_ORDER) - 1)]

# 2026-06-15 — Issue 2: when a learner turn is NOT scored (non-English / STT
# hallucination / insufficient audio / Azure failure) the FE shows no score card,
# but the LLM still INVENTED a number (e.g. "78/100"). The static prompt line
# "give encouragement WITHOUT a number" was too weak. This AUTHORITATIVE per-turn
# note is injected on EVERY non-scored turn so the tutor can never fabricate a
# score. Symmetric to the real-score telemetry note.
_NO_PRON_SCORE_NOTE = (
    "[PRONUNCIATION TELEMETRY — system-measured, AUTHORITATIVE] No pronunciation "
    "score was measured for the learner's last attempt (it was not a clear spoken "
    "English attempt, or the audio was insufficient). You MUST NOT state, invent, "
    'guess, imply, or round to ANY numeric pronunciation score (e.g. "78/100") on '
    "this turn — there is no score to report. Give brief, warm qualitative "
    "encouragement; if this is a pronunciation-practice step, simply invite the "
    "learner to say the English phrase again clearly. Never read this note aloud."
)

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
        # Consecutive PRACTICE attempts that did not pass (low pron OR wrong words)
        # for the current item. Drives "retry up to 3× then move on" (2026-06-12).
        # Reset to 0 on a passing attempt.
        self.low_score_streak: int = 0
        # FSM step (2026-06-17). The agent advances every step from the learner's
        # turns + the scored signal (no LLM advance tool — it was unreliable).
        # Scoring runs ONLY in PRACTICE/ROLEPLAY.
        self.current_step: DemoStep = DemoStep.HOOK

    def advance_step(self) -> str:
        """Move to the next demo step (clamped at WRAPUP). Returns the new label."""
        self.current_step = _next_demo_step(self.current_step)
        return self.current_step.value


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

    # Health-check rooms: health-monitor dispatches agents into "health-check-*"
    # rooms (no real participant) to verify the worker is alive — it polls
    # list_participants, so simply joining proves liveness. Running the full
    # session here only produces noise (wait_for_participant() RuntimeError +
    # wait_pc_connection churn). Hold briefly so the monitor's poll sees us,
    # then exit cleanly without starting a session.
    if ctx.room.name.startswith("health-check"):
        log.info("[health-check] room=%s — worker alive, exiting (no session)", ctx.room.name)
        await asyncio.sleep(2)
        return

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
    # Tutor personality traits (drives the human-like persona block). Mirror
    # agent-learnpath: the Character.personality column is a list of trait words.
    _tutor_personality_raw = tutor_block.get("personality") or []
    if isinstance(_tutor_personality_raw, list):
        tutor_personality = ", ".join(
            str(p).strip() for p in _tutor_personality_raw if str(p).strip()
        )
    else:
        tutor_personality = str(_tutor_personality_raw).strip()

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
            tutor_personality=tutor_personality,
            learner_name=learner_name,
            response_language=resp_lang,
        )

    instructions = _build_instructions(response_language)

    # STT: BATCH gpt-4o-transcribe gated by local Silero VAD (Đường A,
    # 2026-06-11). Bilingual global learners → no English prompt anchor /
    # near_field (they mis-detected short native-language speech). See
    # _build_stt() for the realtime fallback.
    # Prewarm TTS ngay (overlap session.start + LLM kickoff) → câu mở đầu warm.
    _tts = await _build_tts(demo_ctx, cfg)
    asyncio.create_task(_prewarm_tts(_tts))
    agent = _FilteredAgent(
        instructions=instructions,
        stt=_build_stt(cfg),
        # gpt-5 (reasoning): API chỉ nhận temperature=1 → BỎ temperature khi gpt-5*
        # (tránh 400 → câm) + reasoning_effort="minimal" để cắt latency thoại (đo
        # được: default ~4s/lượt → minimal ~1.1s, hết timeout). model non-gpt-5 giữ
        # temperature đã tune. (2026-06-16: gpt-4o → gpt-5-mini.)
        llm=openai.LLM(model=cfg.openai_model, **({"reasoning_effort": "minimal"} if cfg.openai_model.startswith("gpt-5") else {"temperature": 0.8})),
        tts=_tts,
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

    # ── Environment-noise nudge watcher (2026-06-20) ─────────────────
    # Reuses the noise the agent already drops at stt_node: when recent STT
    # traffic is dominated by garbage/empty transcripts (a noisy room), the
    # tutor gently suggests moving somewhere quieter — at most a couple of
    # times per session, throttled. AGENT-only, FE-impact=0. NOISE_* env-tunable.
    _noise_monitor = NoiseMonitor()
    agent._noise_monitor = _noise_monitor  # type: ignore[attr-defined]

    async def _noise_watcher() -> None:
        interval = poll_interval_s()
        while True:
            await asyncio.sleep(interval)
            try:
                now = time.monotonic()
                if _noise_monitor.should_nudge(now):
                    log.info(
                        "[noise] noisy environment (ratio=%.2f) → nudging learner",
                        _noise_monitor.noise_ratio_now(now),
                    )
                    session.generate_reply(instructions=(
                        "The learner's environment sounds noisy — background sound keeps "
                        "interfering with what they say. In ONE short, warm sentence spoken "
                        f"ONLY in {response_language}, gently suggest they move to a quieter "
                        "spot so the session goes smoothly. Keep it light and caring, do not "
                        "lecture, then continue naturally."
                    ))
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                log.warning("[noise] watcher failed (ignored): %s", e)

    _noise_task = asyncio.create_task(_noise_watcher())

    async def _cancel_noise_watch() -> None:
        _noise_task.cancel()
        try:
            await _noise_task
        except (asyncio.CancelledError, Exception):  # noqa: BLE001
            pass

    ctx.add_shutdown_callback(_cancel_noise_watch)

    # ── Token-usage telemetry (2026-06-20, dashboard "Chi phí AI") ───
    # Aggregate LLM/TTS/STT cho cả phiên rồi POST 1 lần lúc đóng (best-effort,
    # qua context_client — KHÔNG đụng _cursor/DB). HANDOFF kiến trúc B.
    _usage = metrics.UsageCollector()

    @session.on("metrics_collected")
    def _on_metrics(ev: MetricsCollectedEvent) -> None:  # type: ignore[no-untyped-def]
        try:
            _usage.collect(ev.metrics)
        except Exception as e:  # noqa: BLE001
            log.warning("[token-usage] collect failed: %s", e)

    async def _persist_token_usage() -> None:
        try:
            _s = _usage.get_summary()
            await context_client.post_token_usage({
                "feature": "learndemo",
                "kind": "agent",
                "userId": user_id,
                "lessonId": None,
                "conversationId": None,
                "llmModel": cfg.openai_model,
                "llmPromptTokens": getattr(_s, "llm_prompt_tokens", 0),
                "llmCompletionTokens": getattr(_s, "llm_completion_tokens", 0),
                "llmCachedTokens": getattr(_s, "llm_prompt_cached_tokens", 0),
                "ttsModel": "gpt-4o-mini-tts",
                "ttsCharacters": getattr(_s, "tts_characters_count", 0),
                "sttModel": "gpt-4o-transcribe",
                "sttAudioSeconds": getattr(_s, "stt_audio_duration", 0.0),
                "sessionStartedAt": None,
            })
        except Exception as e:  # noqa: BLE001
            log.warning("[token-usage] persist failed: %s", e)

    ctx.add_shutdown_callback(_persist_token_usage)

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

    async def _assess_and_broadcast(reference_text: str):
        """Azure-assess the recent learner audio, persist a DEMO eval row, and
        emit the score over the iOS data channel (`evaluation_message`). Returns
        the AzureScores (or None when skipped/failed) so the on_user_turn hook
        can inject the REAL numbers into the LLM context before it replies."""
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
            return scores
        except Exception as e:  # noqa: BLE001
            log.exception("_assess_and_broadcast failed: %s", e)
        return None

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

        # NOTE: Azure pronunciation scoring is NO LONGER triggered here. It now
        # runs in `on_user_turn_completed` (the closure below), which the pipeline
        # AWAITS before the LLM replies — so the real score is injected into the
        # turn context and the tutor quotes the learner's ACTUAL number instead of
        # inventing one. Scoring off this fire-and-forget STT event raced the
        # reply (the score arrived too late). first_user_message stays here
        # (pure emit, no timing dependency).

    # ── Real pronunciation score → injected into the reply turn (2026-06-12) ──
    # The prompt's Step-3 "a pronunciation score may be provided by the system"
    # was aspirational: nothing actually fed the score to the LLM, so it made up
    # a number. This closure (invoked from _FilteredAgent.on_user_turn_completed,
    # awaited BEFORE generation) measures the real Azure score and injects it as
    # an authoritative system note the tutor must quote verbatim.
    async def _score_and_inject_turn(turn_ctx, new_message):  # type: ignore[no-untyped-def]
        # 2026-06-15 — Issue 2: inject the authoritative "no score" note on EVERY
        # branch that does NOT produce a real number, so the tutor can never invent
        # one (e.g. "78/100" when the FE showed no card).
        def _inject_no_score():
            try:
                turn_ctx.add_message(role="system", content=_NO_PRON_SCORE_NOTE)
            except Exception as e:  # noqa: BLE001
                log.warning("[turn] inject no-score note failed: %s", e)

        text = (getattr(new_message, "text_content", "") or "").strip()
        if not text:
            return

        # FSM advance (2026-06-17 v2): drive the EARLY steps from the AGENT, not an
        # LLM tool. gpt-5-mini did NOT reliably call the early-step advance tool at
        # TEACH→PRACTICE, so the FSM got stuck at TEACH → scoring never ran (no
        # score shown — Bug ①) and WRAPUP was never reached (no auto-Done — Bug ②).
        # The learner's first turn (their "ready") moves Hook→Teach; their first
        # turn after teaching IS the practice attempt (Teach→Practice). The scored
        # PRACTICE→ROLEPLAY→WRAPUP advances stay agent-driven below.
        step = sess_state.current_step
        if step is DemoStep.WRAPUP:
            return
        if step is DemoStep.HOOK:
            sess_state.advance_step()  # HOOK → TEACH (the learner is ready)
            return  # the "ready" confirmation is not a scored attempt
        if step is DemoStep.TEACH:
            sess_state.advance_step()  # TEACH → PRACTICE; THIS turn is the attempt
            step = sess_state.current_step

        # step is PRACTICE or ROLEPLAY → score the learner's attempt.
        if is_likely_stt_hallucination(text):
            _inject_no_score()
            return
        if not is_english_utterance(text, extra_english_words=lesson_english_words):
            await emit_evaluation_skipped(ctx.room)
            _inject_no_score()
            return
        try:
            scores = await asyncio.wait_for(_assess_and_broadcast(text), timeout=8.0)
        except asyncio.TimeoutError:
            log.warning("[turn] Azure scoring timed out — replying without a score note")
            _inject_no_score()
            return
        if not scores:
            _inject_no_score()
            return

        # PASS requires BOTH: overall pron >= threshold (#2: never a component) AND
        # the words actually matching the target phrase — a high pron number on the
        # WRONG words (e.g. "Gwe izer in ciq" → 88) must NOT count as correct.
        recognized = scores.recognized_text or text
        target_phrase = str((sess_state.demo or {}).get("phrase") or "")
        content_ok = content_matches(
            recognized,
            target_phrase,
            ratio_threshold=_CONTENT_MATCH_THRESHOLD,
            overlap_threshold=_CONTENT_MATCH_THRESHOLD,
        )
        pron_ok = scores.pron_score >= _PRON_PASS_THRESHOLD
        passed = pron_ok and content_ok

        # Behaviour for each result code lives in the SYSTEM PROMPT ("RESULT CODES"),
        # NOT in this note — so the note stays PURE DATA. A data note is short and,
        # if the LLM ever echoes it, harmless + easy to scrub (Bug #3 prompt-leak);
        # imperative prose in the note was the thing that leaked into bubbles.
        retry: str = ""
        if step is DemoStep.PRACTICE:
            # Agent advances PRACTICE→ROLEPLAY on the real pass/limit signal.
            if passed:
                sess_state.low_score_streak = 0
                sess_state.advance_step()
                result = "PASS"
            else:
                sess_state.low_score_streak += 1
                streak = sess_state.low_score_streak
                if streak >= _MAX_PRON_RETRIES:
                    sess_state.low_score_streak = 0
                    sess_state.advance_step()  # 3 tries → give up, move to roleplay
                    result = "RETRY_LIMIT"
                else:
                    result = "WRONG_WORDS_RETRY" if not content_ok else "LOW_PRON_RETRY"
                    retry = f" retry={streak}/{_MAX_PRON_RETRIES};"
        else:
            # ROLEPLAY — exactly ONE sentence, then wrap up (no retry).
            sess_state.advance_step()  # ROLEPLAY → WRAPUP
            result = "ROLEPLAY_DONE"

        hint = ""
        if result == "LOW_PRON_RETRY":
            weak = extract_weakest(scores.raw)
            if weak and weak.get("word"):
                hint = f' hardest_word="{weak["word"]}";'

        note = (
            "[PRONUNCIATION TELEMETRY — INTERNAL DATA, never say or quote this] "
            f"overall_pron={round(scores.pron_score)};{retry}{hint} "
            f'recognised="{recognized}"; target="{target_phrase}"; '
            f"words_match={'yes' if content_ok else 'no'}; result={result} "
            "(act on result per the RESULT CODES in your instructions; any number "
            "you say MUST equal overall_pron; never invent a number)."
        )

        # 2026-06-16: bộ đếm item deterministic (items_done/wrapup_triggered/
        # passed_texts → _drive_wrapup_and_end) ĐÃ GỠ. Nó đoán step qua "distinct
        # text" nên Step-3 luyện >1 câu distinct → wrap-up nhảy trước roleplay (bỏ
        # qua roleplay) + LLM-wrap-up trùng agent-wrap-up (lặp tổng kết). Kết thúc
        # giờ do LLM tự lái Step 5 + [[DEMO_DONE]] (gpt-4o đáng tin), text-detect
        # auto-end bên dưới bắt marker → emit Done không cần user nói thêm. Như RolePlay.
        try:
            turn_ctx.add_message(role="system", content=note)
            log.info(
                "[turn] injected real pronunciation score %d/100 into reply context",
                round(scores.pron_score),
            )
        except Exception as e:  # noqa: BLE001
            log.warning("[turn] inject score note failed: %s", e)

    agent._on_user_turn_cb = _score_and_inject_turn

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
            # Done fires on EITHER: (a) the LLM end signal (marker / leaked end_demo),
            # OR (b) the FSM is at WRAPUP — THIS assistant turn IS the wrap-up, so emit
            # Done after its playout WITHOUT a further learner turn / marker. This is
            # exactly agent-learnpath Tab 1's `current_step == SUMMARY` auto-end, and
            # it is reliable because the step is FSM-tracked (not score-counted).
            # 2026-06-17.
            _end_signal = _looks_like_end_demo(text) or looks_like_demo_done(text)
            _at_wrapup = sess_state.current_step is DemoStep.WRAPUP
            if (_end_signal or _at_wrapup) and not sess_state.demo_end_triggered:
                sess_state.demo_end_triggered = True
                log.info(
                    "[auto-end] end-of-demo (%s) → waiting for TTS playout",
                    "marker/leaked-end_demo" if _end_signal else "WRAPUP step",
                )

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
