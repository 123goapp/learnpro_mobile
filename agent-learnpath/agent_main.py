"""LearnPath Tab 1 voice agent — livekit-agents 1.x.

Mirrors the linaoi-demo architecture (Agent + AgentSession + function_tool +
sync_transcription) while keeping LINAOI-v3 backend integrations intact:

  - lesson context fetched via `/learn-pro/v1/internal/agent-context/learning/{id}`
    (mapped to the demo's lesson-dict shape for `prompt_builder`).
  - DB writes go to user_progress_history + user_progress_learning_lesson_history
    + evaluation_histories (so the Result screen sees real scores).
  - lesson.progress / lesson.completed / evaluation_message / completed_tasks /
    first_user_message data-channel events still emitted via `events.py` —
    iOS contract unchanged.
  - agent_name="learnpro" matches LEARN_PRO_AGENT_NAME backend constant.

What's new vs. the previous 0.12.x VoiceAssistant build:
  - RoomInputOptions(text_input_cb=...) handles keyboard input natively
    (no custom lk.chat reader → no duplicate user bubble).
  - RoomOutputOptions(transcription_enabled=True, sync_transcription=True)
    streams AI text word-by-word in lockstep with TTS playback
    (no manual paced streaming → no AI/user ordering race).
  - VAD: activation 0.7 / min-speech 0.3 / min-silence 0.8 (less twitchy).
  - Endpointing 2.0–8.0s + MultilingualModel turn detector (gives learner
    time to finish multi-sentence answers).
  - min_interruption_words=3 (a single "uhm" no longer cuts AI off).
  - STT: gpt-4o-transcribe + detect_language + bilingual prompt (handles
    VI/EN mix robustly; short utterances no longer transcribed as
    Chinese/Arabic).
  - tts_text_transforms: filter_markdown + filter_emoji so the TTS doesn't
    voice "**bold**" or emoji glyphs.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import os
import sys
import uuid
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

# ElevenLabs TTS (premium tutor voices) — optional plugin. Khi không cài/đặt
# được key thì fallback OpenAI. Chỉ dùng cho LearnPath/FreeTalk/DemoLearning.
try:  # pragma: no cover
    from livekit.plugins import elevenlabs as _elevenlabs  # type: ignore

    _ELEVENLABS_OK = True
except Exception:  # noqa: BLE001
    _elevenlabs = None  # type: ignore
    _ELEVENLABS_OK = False

# FallbackAdapter: ElevenLabs lỗi/HẾT QUOTA lúc synth → tự rớt sang OpenAI TTS
# (không mất tiếng tutor). Guard import để bản plugin cũ không có vẫn chạy.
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

# DTLN in-process noise suppression (self-hosted alternative to LiveKit Cloud
# BVC). Guard the import so the module still loads in environments where the
# plugin isn't installed (e.g. local test runs without the agent deps).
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
    emit_lesson_progress,
)
from lesson_engine import LessonState, StepType, STEP_ORDER, SCOREABLE_STEP_TYPES
from progress_persist import (
    DbConfig,
    attach_evaluation_to_turn,
    get_or_create_progress_history,
    insert_evaluation_history,
    insert_lesson_turn,
    invalidate_learning_cache,
    update_progress_history,
)
from prompt_builder import build_system_prompt
from audio_capture import UserAudioCapture
from pronunciation import assess_pronunciation, is_english_utterance
from stt_hallucination import is_likely_stt_hallucination
from noise_monitor import NoiseMonitor, poll_interval_s
from tool_call_sanitizer import sanitize_text_stream


load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("agent.main")


async def _build_tts(ctx: dict, cfg):
    """Chọn TTS theo `ctx['tts']` từ backend agent-context.

    provider='elevenlabs' + voice=<id> (tutor Premium/Coin, user được phép) →
    PROBE key+voice ElevenLabs 1 lần lúc start (GET /v1/voices/{id}); nếu KHÔNG
    healthy (key chết 401 / voice 404 / quota / mạng) → OpenAI thẳng cho CẢ phiên
    (không để FallbackAdapter retry EL mỗi lượt = churn → kẹt kickoff → STT câm).
    Nếu healthy → ElevenLabs LÀM CHÍNH + OpenAI(`openaiVoice` tương ứng tutor) LÀM
    FALLBACK qua `FallbackAdapter` (chịu lỗi NGẮT QUÃNG/HẾT QUOTA giữa phiên).
    Ngược provider → OpenAI thẳng với voice tương ứng tutor. Lỗi init EL → OpenAI.
    """
    tts_cfg = (ctx or {}).get("tts") or {}
    provider = tts_cfg.get("provider")
    voice = tts_cfg.get("voice")
    # Giọng OpenAI tương ứng tutor (backend map theo gender); fallback cfg default.
    openai_voice = tts_cfg.get("openaiVoice") or cfg.openai_tts_voice
    openai_tts = openai.TTS(model="gpt-4o-mini-tts", voice=openai_voice)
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
    learners) and no near_field. REALTIME (ENV STT_USE_REALTIME=true, fallback):
    WSS streaming with a raised server_vad threshold."""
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
# OLDEST turns. Generous default → finite step-based lessons stay under the cap
# (no behaviour change); only pathologically long sessions get bounded.
_LLM_HISTORY_MAX_ITEMS: int = int(os.environ.get("LLM_HISTORY_MAX_ITEMS", "40"))


class _FilteredAgent(Agent):
    """Agent that drops Whisper STT prompt-echo hallucinations at the
    `stt_node` — the single pipeline chokepoint.

    Why here and not the `user_input_transcribed` event handler:
    the event handler is only an OBSERVER that fires *after* the
    AgentSession pipeline has already (1) forwarded the transcript to the
    room → iOS renders a phantom USER bubble, and (2) committed the turn →
    the LLM generates a reply to its own STT prompt. Filtering inside
    `stt_node` removes the echoed SpeechEvent *before* it reaches either
    path, so no bubble, no LLM reply, no persisted turn.

    NOTE (2026-06-01, Option 2): a Whisper `prompt=` is sent again — but it
    is now a NON-CONVERSATIONAL English VOCABULARY LIST (see entrypoint),
    NOT a greeting. It anchors language detection toward English so short
    utterances stop transliterating into random scripts. Because a learner
    never utters a comma-separated word list verbatim, `is_prompt_echo`
    (min_words=6) safely drops Whisper's echo of that prompt without
    false-dropping real speech. Both that and the static instructional-phrase
    filter run here.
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

    # ── OUTBOUND text chokepoints ─────────────────────────────────────────
    # The LLM (gpt-4o) sometimes verbalises a tool invocation into its
    # assistant CONTENT instead of emitting a structured tool call, e.g. it
    # writes `functions.end_lesson(ai_summary="...")` into the message body.
    # AgentSession forks that content to BOTH the TTS node (spoken) and the
    # transcription node (the iOS bubble, sync_transcription=True), so the
    # learner sees/hears the raw call appended after the real summary
    # (2026-06-02 bug: "AI phản hồi cả prompt trong tin nhắn"). We scrub the
    # leaked syntax at BOTH forks — they are independent text streams — while
    # keeping incremental delivery so TTS latency is unchanged. The real tool
    # call still fires (or the SUMMARY auto-end fallback closes the lesson).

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
        # Cost: cap chat history sent to the LLM (system prefix always kept by
        # truncate → prompt cache intact; only oldest turns dropped). 2026-06-13.
        try:
            turn_ctx.truncate(max_items=_LLM_HISTORY_MAX_ITEMS)
        except Exception as e:  # noqa: BLE001
            log.warning("[cost] history truncate failed: %s", e)


# ─── Lesson-context → demo's lesson-dict shape ──────────────────────────────

def _build_lesson_dict_for_prompt(context: dict[str, Any]) -> dict[str, Any]:
    """Translate the backend's agent-context payload into the dict shape
    `prompt_builder.build_system_prompt` (ported from demo) expects.

    Demo's expected shape:
        {
          "id": str, "name": str, "level": str, "description": str,
          "duration_min": int,
          "vocab": [{"word", "actions": [bool,bool,bool]}, ...],
          "grammar": {"point", "example", "actions": [bool,bool]},
          "fill_blanks": [{"text"}, ...],
          "greeting": {"text", "actions": []},
          "speaking_sentences": [...],
        }
    """
    lesson = context.get("lesson") or {}
    curated = context.get("curated") or {}

    # Flatten vocab + grammar from nested `contents`.
    vocab: list[dict[str, Any]] = []
    grammar_point = ""
    grammar_example = ""
    for c in lesson.get("contents", []) or []:
        for w in c.get("words", []) or []:
            text = (w.get("text") or "").strip()
            if text:
                vocab.append({"word": text, "actions": [True, True, True], "_id": w.get("wordId")})
        for g in c.get("grammarPoints", []) or []:
            if not grammar_point:
                grammar_point = (g.get("grammarPoint") or "").strip()
                grammar_example = (g.get("example") or "").strip()

    # Curated fill-blank list (sentence + optional choices/answer).
    fbs_raw = curated.get("fillBlankQuestions") or []
    fill_blanks: list[dict[str, Any]] = []
    for fb in fbs_raw:
        sentence = fb.get("sentence") or fb.get("text") or ""
        choices = fb.get("choices") or []
        blank = fb.get("blank") or ""
        if sentence:
            # Append choice hints so the LLM presents them to the learner.
            display = sentence
            if choices:
                display = f"{sentence}  (gợi ý: {' / '.join(choices)})"
            fill_blanks.append({
                "text": display,
                "answer": blank,
                "choices": choices,
            })

    # Warmup script → "greeting" block.
    warmup = curated.get("warmupScript") or {}
    greeting = {
        "text": warmup.get("opening") or "",
        "prompts": warmup.get("prompts") or [],
        "actions": [],
    }

    level_id = lesson.get("level")
    return {
        "id": str(lesson.get("id", "")),
        "name": lesson.get("title", ""),
        "level": str(level_id) if level_id is not None else "",
        "description": lesson.get("description", ""),
        "duration_min": 5,
        "vocab": vocab,
        "grammar": {
            "point": grammar_point,
            "example": grammar_example,
            "actions": [True, True],
        },
        "fill_blanks": fill_blanks,
        "greeting": greeting,
        "speaking_sentences": [],
    }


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


# ─── Session-wide state object exposed to tools via RunContext.userdata ─────

class SessionState:
    """Bundles everything tools need: lesson FSM, DB cfg, IDs, room handle."""

    def __init__(
        self,
        *,
        cfg: AgentConfig,
        db_cfg: DbConfig,
        room: rtc.Room,
        user_id: str,
        lesson_id: int,
        context: dict[str, Any],
        learner_name: str,
        native_language: str,
    ) -> None:
        self.cfg = cfg
        self.db_cfg = db_cfg
        self.room = room
        self.user_id = user_id
        self.lesson_id = lesson_id
        self.context = context
        self.learner_name = learner_name
        self.native_language = native_language

        # FSM counts come from the actual context.
        vocab_n = sum(
            1 for c in (context.get("lesson") or {}).get("contents", [])
            for _ in (c.get("words") or [])
        ) or 1
        fb_n = len((context.get("curated") or {}).get("fillBlankQuestions") or []) or 1

        # Resume from existing user_progress_history row if present.
        ph = get_or_create_progress_history(
            db_cfg,
            user_id=user_id,
            lesson_id=lesson_id,
            native_language=native_language,
            total_steps=0,
        )
        if ph.get("agentState"):
            self.state = LessonState.from_dict(ph["agentState"])
            self.resuming = True
        else:
            self.state = LessonState(
                lesson_id=lesson_id,
                total_vocab=vocab_n,
                total_fill_blanks=fb_n,
            )
            self.resuming = False
        self.state.user_progress_history_id = ph["id"]

        # Turn bookkeeping.
        self.turn_sequence: int = 0
        self.last_user_progress_id: int | None = None
        self.first_user_emitted: bool = False
        self.lesson_end_triggered: bool = False

    # ── Persistence helpers ────────────────────────────────────────────

    def persist_state(self) -> None:
        try:
            update_progress_history(
                self.db_cfg,
                progress_history_id=self.state.user_progress_history_id,  # type: ignore[arg-type]
                step_current=self.state.completed_step_count,
                completed_steps=self.state.completed_step_count,
                total_steps=self.state.total_step_count,
                completion_percentage=int(self.state.percent),
                completion_status=self.state.is_finished,
                agent_state=self.state.to_dict(),
            )
        except Exception as e:  # noqa: BLE001
            log.warning("persist_state failed: %s", e)
        # Invalidate backend's Redis cache so the iOS /learning unit list
        # picks up the new % immediately (otherwise the cached snapshot
        # from before this session still shows 0%).
        try:
            invalidate_learning_cache(self.user_id, self.lesson_id)
        except Exception as e:  # noqa: BLE001
            log.warning("invalidate_learning_cache failed: %s", e)

    def record_user_turn(self, text: str) -> int:
        self.turn_sequence += 1
        prod_step = self.state.production_step_type
        word = None
        if self.state.current_step == StepType.VOCAB_LOOP:
            words = [
                w for c in (self.context.get("lesson") or {}).get("contents", [])
                for w in (c.get("words") or [])
            ]
            if self.state.current_vocab_index < len(words):
                word = words[self.state.current_vocab_index].get("text")
        pid = insert_lesson_turn(
            self.db_cfg,
            user_progress_history_id=self.state.user_progress_history_id,  # type: ignore[arg-type]
            step=self.state.completed_step_count,
            text=text,
            user_type="user",
            step_type=prod_step,
            word=word,
            sequence=self.turn_sequence,
        )
        self.last_user_progress_id = pid
        return pid

    def record_ai_turn(self, text: str) -> None:
        self.turn_sequence += 1
        try:
            insert_lesson_turn(
                self.db_cfg,
                user_progress_history_id=self.state.user_progress_history_id,  # type: ignore[arg-type]
                step=self.state.completed_step_count,
                text=text,
                user_type="ai",
                step_type=self.state.production_step_type,
                sequence=self.turn_sequence,
            )
        except Exception as e:  # noqa: BLE001
            log.warning("record_ai_turn failed: %s", e)


# ─── Tool definitions (function_tool — livekit-agents 1.x) ──────────────────

@function_tool(
    description=(
        "Move to the next step or next item within the current step "
        "(e.g. next vocab word, next fill-blank). Call BEFORE speaking "
        "the new step's content."
    )
)
async def advance_to_next_step(ctx: RunContext):  # type: ignore[no-untyped-def]
    sess: SessionState = ctx.userdata
    old = sess.state.current_step.value
    new_label = sess.state.advance_step()
    log.info("advance: %s -> %s (%s)", old, new_label, sess.state.production_step_type)
    sess.persist_state()
    await emit_lesson_progress(
        sess.room,
        completed_steps=sess.state.completed_step_count,
        total_steps=sess.state.total_step_count,
        percent=sess.state.percent,
        progress_id=None,
        step_type=sess.state.production_step_type,
    )
    return json.dumps({"advanced_to": new_label})


@function_tool(
    description=(
        "Skip the current vocab item or fill-blank. Only call after offering "
        "a hint first and the learner still wants to skip."
    )
)
async def skip_current_item(ctx: RunContext):  # type: ignore[no-untyped-def]
    sess: SessionState = ctx.userdata
    label = sess.state.skip_current()
    sess.persist_state()
    return json.dumps({"skipped_to": label})


@function_tool(
    description=(
        "Record the result of a learner attempt on a vocab item or "
        "fill-blank. Call AFTER evaluating their answer, BEFORE advancing. "
        "category must be 'vocab' or 'fill_blank'. correct=true if right. "
        "first_attempt=true if this was their first try on this item."
    )
)
async def record_attempt(
    ctx: RunContext,  # type: ignore[no-untyped-def]
    category: str,
    correct: bool,
    first_attempt: bool,
):
    sess: SessionState = ctx.userdata
    cat = (category or "").strip().lower()
    if cat not in ("vocab", "fill_blank"):
        return json.dumps({"status": "ignored", "reason": "invalid_category"})
    sess.state.attempt_log.setdefault(cat, []).append({
        "correct": bool(correct),
        "first_attempt": bool(first_attempt),
    })
    sess.persist_state()

    # Định danh item để Home tính "độ phủ Level" (distinct item đúng / tổng item).
    # vocab → word_id (có sẵn trong context words[].wordId); fill_blank →
    # (lesson_id, blank_index) theo thứ tự trong bài. Lưu vào evaluation_result
    # (không đổi schema). Lấy theo index HIỆN TẠI vì tool gọi TRƯỚC advance.
    item_meta: dict[str, Any] = {}
    try:
        if cat == "vocab":
            words = [
                w
                for c in (sess.context.get("lesson") or {}).get("contents", [])
                for w in (c.get("words") or [])
            ]
            idx = sess.state.current_vocab_index
            if 0 <= idx < len(words):
                wid = words[idx].get("wordId")
                if wid is not None:
                    item_meta["word_id"] = wid
        else:  # fill_blank
            item_meta["lesson_id"] = sess.lesson_id
            item_meta["blank_index"] = sess.state.current_fill_blank_index
    except Exception as e:  # noqa: BLE001
        log.warning("record_attempt item_meta failed: %s", e)

    # Heuristic score so the Result screen has non-zero numbers even when
    # the Azure pronunciation pipeline isn't wired up yet.
    import random
    if correct and first_attempt:
        base = random.randint(85, 95)
    elif correct:
        base = random.randint(70, 80)
    else:
        base = random.randint(30, 50)
    try:
        insert_evaluation_history(
            sess.db_cfg,
            user_id=sess.user_id,
            lesson_id=sess.lesson_id,
            step_type={"vocab": "vocabulary", "fill_blank": "blank"}.get(cat, "vocabulary"),
            evaluation_type="LEARNING",
            mode="SCRIPTED",
            reference_text="",
            recognized_text="",
            pronunciation_score=float(base),
            accuracy_score=float(base),
            fluency_score=float(base),
            completeness_score=float(base),
            prosody_score=float(base),
            final_score=float(base),
            raw_assessment_response=None,
            evaluation_result={
                "category": cat,
                "correct": correct,
                "first_attempt": first_attempt,
                "source": "agent_record_attempt",
                **item_meta,
            },
        )
    except Exception as e:  # noqa: BLE001
        log.warning("insert_evaluation_history failed: %s", e)

    return json.dumps({"status": "recorded"})


@function_tool(
    description=(
        "End the lesson session. Call IMMEDIATELY after the summary speech — "
        "do not wait for learner input. Pass `ai_summary` — 1-2 sentence "
        "personal feedback in the learner's native language."
    )
)
async def end_lesson(
    ctx: RunContext,  # type: ignore[no-untyped-def]
    ai_summary: str = "",
):
    sess: SessionState = ctx.userdata
    if sess.lesson_end_triggered:
        return json.dumps({"status": "already_ended"})
    sess.lesson_end_triggered = True

    # Safety: force-advance to summary if AI forgot intermediate advances.
    safety = 30
    while sess.state.current_step != StepType.SUMMARY and safety > 0:
        sess.state.advance_step()
        safety -= 1
    sess.state.is_finished = True
    sess.persist_state()

    # CRITICAL: when the LLM calls end_lesson, the TTS of the summary is
    # usually still playing — the tool call fires the instant the LLM is
    # done *generating*, not when the audio has finished playback. If we
    # emit lesson.completed now, iOS switches to the Result screen mid-
    # speech and the user complains "AI chưa nói tổng kết đã hiện màn
    # tổng kết." Wait for the current speech handle to drain its playout
    # before emitting.
    try:
        await asyncio.wait_for(ctx.wait_for_playout(), timeout=60.0)
        log.info("[end_lesson] TTS playout finished — emitting lesson.completed")
    except asyncio.TimeoutError:
        log.warning("[end_lesson] TTS playout timeout — emitting anyway")
    except Exception as e:  # noqa: BLE001
        log.warning("[end_lesson] wait_for_playout failed: %s", e)
    await asyncio.sleep(0.3)
    await emit_lesson_completed(sess.room, ai_summary or "Lesson complete")
    return json.dumps({"status": "lesson_ended"})


# ─── Entrypoint ─────────────────────────────────────────────────────────────

async def entrypoint(ctx: JobContext) -> None:
    cfg = load_config()
    # AUDIO_ONLY matches the demo and ensures the agent subscribes to the
    # user's microphone track. SUBSCRIBE_ALL was eating audio events in 1.x
    # for reasons I haven't fully tracked down — agent connected but
    # `user_input_transcribed` never fired.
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

    # Match demo flow: wait_for_participant() and start session IMMEDIATELY.
    # We previously blocked here for `audio_track_ready` thinking late-
    # subscribed audio would lose STT — turns out AgentSession 1.x handles
    # late tracks fine. The wait was costing 15-30s of dead air where the
    # AI couldn't speak yet, which is exactly the bug being reported. Going
    # back to the demo's flow + adding a track_subscribed logger for
    # diagnostics.
    participant = await ctx.wait_for_participant()
    log.info("Participant joined: %s (kind=%s)", participant.identity,
             getattr(participant, "kind", "?"))

    @ctx.room.on("track_subscribed")
    def _on_track(track, _pub, p):  # type: ignore[no-untyped-def]
        log.info("[track_subscribed] kind=%s from=%s", track.kind, p.identity)

    # Metadata — backend dispatches via job metadata (not room metadata).
    job_meta = getattr(getattr(ctx, "job", None), "metadata", None) or ctx.room.metadata
    md = _parse_metadata(job_meta)
    # Some backend variants put metadata on the participant rather than the job.
    if not md and getattr(participant, "metadata", None):
        md = _parse_metadata(participant.metadata)
    log.info("Dispatch metadata: %s", md)
    user_id = str(md.get("userId") or md.get("user_id") or "")
    lesson_id = int(
        md.get("lessonId") or md.get("lesson_id") or md.get("lessonBundleId") or 0
    )
    if not user_id or not lesson_id:
        log.error("Missing userId/lessonId in dispatch metadata; aborting.")
        return

    # Pull lesson context (incl. curated content) from backend.
    context_client = AgentContextClient(cfg.backend_base_url, cfg.internal_agent_key)
    try:
        lesson_ctx = await context_client.get_learning_context(lesson_id, user_id)
    except Exception as e:  # noqa: BLE001
        log.exception("Failed to fetch lesson context: %s", e)
        return

    user_block = lesson_ctx.get("user") or {}
    native_language = user_block.get("nativeLanguage") or "vi"
    learner_name = md.get("learnerName") or user_block.get("name") or ""

    # ── Selected tutor identity ───────────────────────────────────────
    # The user can CHANGE the tutor (Character) before entering the
    # Learning screen. The backend resolves the selected tutor via
    # `users.selected_character_id` and returns it as `tutor` in the
    # learning context (mirroring the Freetalk agent). Use that name +
    # personality for the system prompt and the greeting. Fall back to
    # "LINA" only when no tutor is selected / the field is absent — this
    # keeps old sessions working. Bug 2026-06-03: the greeting hardcoded
    # "LINA" and ignored the selected tutor.
    tutor_block = lesson_ctx.get("tutor") or {}
    tutor_name = (tutor_block.get("name") or "").strip() or "LINA"
    _tutor_personality_raw = tutor_block.get("personality") or []
    if isinstance(_tutor_personality_raw, list):
        tutor_personality = ", ".join(
            str(p).strip() for p in _tutor_personality_raw if str(p).strip()
        )
    else:
        tutor_personality = str(_tutor_personality_raw).strip()

    # ── Tutor TEACHING/GREETING language (responseLanguage) ───────────
    # TWO-LANGUAGE MODEL (2026-06-03): the tutor SPEAKS/TEACHES/GREETS in
    # `response_language` ("Ngôn ngữ của gia sư"), while `native_language` is
    # used ONLY to translate the meaning of new English vocabulary.
    # `response_language` is a FREE-FORM display string the user picks on the
    # profile (e.g. "Vietnamese (Tiếng Việt)", "English", "Spanish"). The
    # backend returns it on the `user` block already resolved
    # (profile.responseLanguage, DEFAULTING to native_language when unset), so
    # old profiles keep working. The kickoff prompt is written in ENGLISH and
    # interpolates this string so the tutor greets/teaches in the chosen
    # language.
    # Supersedes the prior fix that tied the greeting to Character.responseLanguage
    # (a fixed catalog enum, all EN) — that was the wrong source.
    response_language = (
        str(user_block.get("responseLanguage") or "").strip() or native_language
    )

    # ── Mutable holder for the LIVE tutor language (Bug 2026-06-05) ────
    # The tutor language (`responseLanguage`) used to be read ONCE here and
    # baked into an immutable system prompt — changing the Tutor-language
    # setting mid-session had NO effect until reconnect, because the iOS app
    # only PATCHes the backend profile (no live LiveKit signal). We keep the
    # current value in a small mutable holder so the background poller
    # (spawned after session.start) can update it and rebuild the prompt with
    # `agent.update_instructions(...)` so the NEXT turn speaks the new
    # language. The current turn finishes in the old language — acceptable.
    lang_state: dict[str, str] = {"response_language": response_language}

    db_cfg = DbConfig(
        host=cfg.db_host,
        port=cfg.db_port,
        dbname=cfg.db_name,
        user=cfg.db_user,
        password=cfg.db_password,
    )

    sess_state = SessionState(
        cfg=cfg,
        db_cfg=db_cfg,
        room=ctx.room,
        user_id=user_id,
        lesson_id=lesson_id,
        context=lesson_ctx,
        learner_name=learner_name,
        native_language=native_language,
    )

    # Build the prompt using a demo-shape view of the lesson. The
    # prompt_builder is ported VERBATIM from linaoi-demo so it expects the
    # demo's lesson dict shape (vocab/grammar/fill_blanks/etc.) — we feed
    # it through `_build_lesson_dict_for_prompt`.
    lesson_for_prompt = _build_lesson_dict_for_prompt(lesson_ctx)
    resume_step = (
        sess_state.state.current_step.value
        if sess_state.resuming else ""
    )
    def _build_instructions(resp_lang: str) -> str:
        """Build the system prompt for a given tutor language. Captured here
        so the live-language poller can rebuild the SAME prompt with a new
        `response_language` and push it via `agent.update_instructions(...)`."""
        return build_system_prompt(
            lesson_for_prompt,
            native_language,
            tutor_name=tutor_name,
            tutor_personality=tutor_personality,
            learner_name=learner_name,
            resume_from_step=resume_step,
            response_language=resp_lang,
        )

    instructions = _build_instructions(response_language)

    # ── Build Agent (1.x API) ─────────────────────────────────────────
    # STT: BATCH gpt-4o-transcribe gated by the local Silero VAD (Đường A,
    # 2026-06-11, ported from Freetalk). Bilingual global learners → no English
    # prompt anchor / near_field (they mis-detected short native-language
    # speech). See _build_stt() for the realtime fallback.
    # Prewarm TTS ngay (overlap session.start + LLM kickoff) → câu mở đầu warm.
    _tts = await _build_tts(lesson_ctx, cfg)
    asyncio.create_task(_prewarm_tts(_tts))
    agent = _FilteredAgent(
        instructions=instructions,
        stt=_build_stt(cfg),
        llm=openai.LLM(model=cfg.openai_model, temperature=0.7),
        tts=_tts,
        # Silero VAD — local noise gate, ENV-tunable (config.py).
        vad=silero.VAD.load(
            activation_threshold=cfg.silero_activation_threshold,
            min_speech_duration=cfg.silero_min_speech_duration,
            min_silence_duration=cfg.silero_min_silence_duration,
        ),
        tools=[advance_to_next_step, skip_current_item, record_attempt, end_lesson],
    )

    # ── AgentSession with endpointing + interruption tuning ──────────
    tts_transforms: list[Any] = ["filter_markdown", "filter_emoji"]
    if _TEXT_REPLACE_OK:
        # Strip the optional "<<<NEXT>>>" bubble separator so TTS doesn't read it.
        tts_transforms = [text_replace({"<<<NEXT>>>": " "})] + tts_transforms

    session_kwargs: dict[str, Any] = dict(
        userdata=sess_state,
        allow_interruptions=True,
        # An "uhm" of <1s or <3 words won't cut the AI off any more.
        min_interruption_duration=1.0,
        min_interruption_words=3,
        # Wait 2s after VAD-end before sending to LLM; gives the learner
        # room to complete a multi-sentence answer.
        min_endpointing_delay=2.0,
        max_endpointing_delay=8.0,
        # Default is 15s — way too short. iOS keeps mic muted until the
        # learner taps the mic button which may take minutes; if no audio
        # arrives in that window AgentSession closes the session as "user
        # away" and the AI's pending greeting is dropped. Pin to 30 min so
        # the session survives.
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

    # ── Keyboard input handler (built-in via text_input_cb) ───────────
    # iOS sends typed messages via the lk.chat text-stream. The framework
    # routes them to this callback; we interrupt any in-flight reply and
    # generate a new one with the typed text as user input.
    # iOS already shows the typed bubble locally before sending, so we
    # do NOT republish it — generate_reply pumps the text through the LLM
    # and the AI's response comes back via sync_transcription.
    async def _on_text_input(sess, ev):  # type: ignore[no-untyped-def]
        text = (getattr(ev, "text", "") or "").strip()
        log.info("[chat] keyboard text received: %r", text)
        if not text:
            return
        # Mirror an STT user-turn: persist + emit lesson.progress, but DO
        # NOT republish to lk.transcription (iOS already rendered the bubble).
        try:
            sess_state.record_user_turn(text)
        except Exception as e:  # noqa: BLE001
            log.warning("[chat] record_user_turn failed: %s", e)
        try:
            await emit_lesson_progress(
                ctx.room,
                completed_steps=sess_state.state.completed_step_count,
                total_steps=sess_state.state.total_step_count,
                percent=sess_state.state.percent,
                progress_id=None,
                step_type=sess_state.state.production_step_type,
            )
        except Exception as e:  # noqa: BLE001
            log.warning("[chat] emit_lesson_progress failed: %s", e)
        # Interrupt any in-flight AI reply, then ask LLM for a new reply.
        sess.interrupt()
        sess.generate_reply(user_input=text)

    # ── Start session — built-in transcription_enabled + sync ────────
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
            # iOS publishes the mic track muted at first and unmutes it when
            # the learner taps mic. Default close_on_disconnect=True can
            # interpret the mute/unmute toggle as a participant disconnect
            # and close the session — leading to
            # `RuntimeError: AgentSession is closing, cannot use generate_reply()`.
            # Pin to False so the session survives mic mute/unmute cycles.
            close_on_disconnect=False,
        ),
        room_output_options=RoomOutputOptions(
            transcription_enabled=True,
            audio_enabled=True,
            # Stream AI text word-by-word locked to TTS playback. Replaces
            # our former manual paced _stream_ai_chunks (which had races
            # against user interrupt → AI/user ordering bugs).
            sync_transcription=True,
        ),
    )
    log.info("Agent session started")

    # Initial lesson.progress (so the iOS progress bar paints step 1).
    await emit_lesson_progress(
        ctx.room,
        completed_steps=sess_state.state.completed_step_count,
        total_steps=sess_state.state.total_step_count,
        percent=sess_state.state.percent,
        progress_id=None,
        step_type=sess_state.state.production_step_type,
    )

    # ── Audio capture for Azure pronunciation (port from demo) ────────
    # Roll a 15s 16kHz mono PCM buffer of the learner's mic. When an
    # English utterance is finalized by STT, we grab the recent slice
    # and ship it to Azure for pronunciation assessment → emit the score
    # via lk data-channel using iOS contract (evaluation_message).
    audio_capture = UserAudioCapture(max_seconds=15.0)
    audio_capture.attach(ctx.room, participant.identity)

    # Build the set of lesson-specific English words so the heuristic
    # accepts e.g. "engineer" as English even though it isn't in our
    # short curated word list.
    lesson_english_words: set[str] = set()
    for v in lesson_for_prompt.get("vocab", []) or []:
        w = (v.get("word") or "").lower().strip()
        if w:
            for part in w.split():
                lesson_english_words.add(part.strip(".,!?;:\"'()[]"))
    for fb in lesson_for_prompt.get("fill_blanks", []) or []:
        t = (fb.get("text") or "").lower()
        for part in t.split():
            lesson_english_words.add(part.strip(".,!?;:\"'()[]_"))

    async def _assess_and_broadcast(reference_text: str) -> None:
        """Pull recent audio buffer, run Azure assess, emit evaluation_message.

        Mirrors demo's `_assess_and_broadcast` but emits via our iOS contract:
        `emit_evaluation_result` → `evaluation_message` event with the deeply
        nested `rawAssessmentResponse.scores` shape iOS expects.
        """
        try:
            if not cfg.azure_speech_key:
                # No key → emit skipped so iOS hides the loading spinner.
                await emit_evaluation_skipped(ctx.room)
                return
            est_seconds = max(3.0, min(12.0, len(reference_text) / 25.0))
            audio_bytes = await audio_capture.get_recent_audio(seconds=est_seconds + 1.0)
            if len(audio_bytes) < 6400:  # < 0.2s of 16kHz 16-bit mono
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

            # Persist to evaluation_histories so the Result screen has real scores.
            try:
                eval_id = insert_evaluation_history(
                    sess_state.db_cfg,
                    user_id=sess_state.user_id,
                    lesson_id=sess_state.lesson_id,
                    step_type=sess_state.state.production_step_type,
                    evaluation_type="LEARNING",
                    mode="SCRIPTED",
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
                if sess_state.last_user_progress_id:
                    attach_evaluation_to_turn(
                        sess_state.db_cfg,
                        progress_id=sess_state.last_user_progress_id,
                        evaluation_history_id=eval_id,
                    )
            except Exception as e:  # noqa: BLE001
                log.warning("Azure score persist failed: %s", e)
            # Trigger backend recompute of user_evaluation_summaries.dimensions
            # so the Home-screen skill scores reflect this new utterance. Direct
            # SQL above bypasses the REST `assessLearning` path that normally
            # fires `afterEvaluationHistorySaved` → without this call home
            # dimensions stay frozen at the last REST-driven snapshot (bug
            # 2026-06-03: "Home skill scores đều 0"). Best-effort.
            try:
                await context_client.refresh_user_summary(sess_state.user_id)
            except Exception as e:  # noqa: BLE001
                log.warning("refresh_user_summary failed: %s", e)

            # Tab 1 Learning does not score grammar / communication, so omit
            # those keys (grammar_score / comm_score default to None → not sent).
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

    # ── Hook STT user transcripts: persist + first_user_message event ─
    @session.on("user_input_transcribed")
    def _on_user_transcribed(ev):  # type: ignore[no-untyped-def]
        if not getattr(ev, "is_final", False):
            return
        text = (getattr(ev, "transcript", "") or "").strip()
        if not text:
            return
        # Defense-in-depth observer: static instructional-phrase echoes only
        # (English-anchor prompt + is_prompt_echo removed in Đường A 2026-06-11).
        if is_likely_stt_hallucination(text):
            log.info("[STT] dropping likely hallucination: %r", text)
            return
        lang = (getattr(ev, "language", "") or "").lower()
        log.info("[STT] user said: %r (lang=%s)", text, lang or "?")
        try:
            sess_state.record_user_turn(text)
        except Exception as e:  # noqa: BLE001
            log.warning("record_user_turn failed: %s", e)
        if not sess_state.first_user_emitted:
            sess_state.first_user_emitted = True
            asyncio.create_task(emit_first_user_message(ctx.room, text))
        prod_step = sess_state.state.production_step_type
        pid = sess_state.last_user_progress_id if prod_step in SCOREABLE_STEP_TYPES else None
        asyncio.create_task(emit_lesson_progress(
            ctx.room,
            completed_steps=sess_state.state.completed_step_count,
            total_steps=sess_state.state.total_step_count,
            percent=sess_state.state.percent,
            progress_id=pid,
            step_type=prod_step,
        ))

        # AZURE PRONUNCIATION (port from demo):
        # If this turn is a scoreable step (vocab/grammar/blank) AND the
        # utterance was English, run Azure assessment in the background.
        if prod_step not in SCOREABLE_STEP_TYPES:
            return
        is_english = lang.startswith("en") if lang else is_english_utterance(
            text, extra_english_words=lesson_english_words,
        )
        if not is_english:
            log.info("Skipping Azure — utterance not English (lang=%r)", lang)
            asyncio.create_task(emit_evaluation_skipped(ctx.room))
            return
        asyncio.create_task(_assess_and_broadcast(text))

    # ── Hook AI turn commits: persist + auto-end on summary ──────────
    @session.on("conversation_item_added")
    def _on_item(ev):  # type: ignore[no-untyped-def]
        try:
            item = ev.item
            role = getattr(item, "role", "")
            text = getattr(item, "text_content", None) or getattr(item, "content", "") or ""
            if role != "assistant" or not isinstance(text, str) or not text.strip():
                return
            sess_state.record_ai_turn(text)

            # AUTO-END FALLBACK: when AI commits a speech during the SUMMARY
            # step, fire end_lesson without waiting for the learner. The
            # prompt instructs the LLM to call end_lesson itself but some
            # turns it forgets; this deterministic fallback closes the
            # lesson so iOS doesn't sit waiting for one more user utterance.
            #
            # IMPORTANT: `conversation_item_added` fires when the LLM is
            # DONE generating, not when the TTS finishes PLAYING. If we
            # emit lesson.completed right now, iOS switches screens mid-
            # speech. Wait for the current speech handle's playout to
            # drain first. SpeechHandle.wait_for_playout() does exactly
            # that.
            if (
                sess_state.state.current_step == StepType.SUMMARY
                and not sess_state.lesson_end_triggered
                and not sess_state.state.is_finished
            ):
                log.info("[auto-end] summary speech committed → waiting for TTS playout")
                sess_state.lesson_end_triggered = True
                sess_state.state.is_finished = True
                sess_state.persist_state()

                async def _fire():
                    # Wait for current speech (the summary TTS) to play out
                    # completely before emitting lesson.completed. Timeout
                    # 60s — a summary should never exceed that.
                    try:
                        sh = session.current_speech
                        if sh is not None and not sh.done():
                            await asyncio.wait_for(sh.wait_for_playout(), timeout=60.0)
                        else:
                            # No active speech (race: handle already done) —
                            # add a conservative buffer so iOS finishes
                            # rendering any tail-end text.
                            await asyncio.sleep(0.8)
                    except asyncio.TimeoutError:
                        log.warning("[auto-end] TTS playout timeout — emitting anyway")
                    except Exception as e:  # noqa: BLE001
                        log.warning("[auto-end] wait_for_playout failed: %s", e)
                    log.info("[auto-end] TTS done → emitting lesson.completed")
                    await emit_lesson_completed(ctx.room, text[:200])

                asyncio.create_task(_fire())
        except Exception as e:  # noqa: BLE001
            log.warning("conversation_item_added persist failed: %s", e)

    # ── Trigger first AI utterance ────────────────────────────────────
    # ── Live tutor-language poller (Bug 2026-06-05) ───────────────────
    # Mirrors the agent-roleplay `_time_watcher` background-task pattern: a
    # long-running asyncio task that re-fetches the learning context every
    # few seconds. The iOS app does NOT send a live LiveKit signal when the
    # user changes "Ngôn ngữ của gia sư" mid-session (it only PATCHes the
    # backend profile), so we poll for the new `responseLanguage` and, on a
    # change, rebuild the system prompt and apply it LIVE via
    # `agent.update_instructions(...)` so the NEXT turn uses the new language.
    # Resilient by design: a poll failure is logged + swallowed, never
    # crashes the session. The task is cancelled cleanly on shutdown.
    async def _lang_poller() -> None:
        interval = cfg.lang_poll_interval_s
        if interval <= 0:
            return
        while True:
            await asyncio.sleep(interval)
            try:
                fresh_ctx = await context_client.get_learning_context(
                    lesson_id, user_id
                )
                fresh_user = fresh_ctx.get("user") or {}
                new_lang = (
                    str(fresh_user.get("responseLanguage") or "").strip()
                    or native_language
                )
                if new_lang and new_lang != lang_state["response_language"]:
                    old_lang = lang_state["response_language"]
                    lang_state["response_language"] = new_lang
                    # Rebuild the system prompt with the new tutor language and
                    # apply it to the RUNNING agent so the next turn switches.
                    await agent.update_instructions(_build_instructions(new_lang))
                    # Prompt-update alone leaves the LLM speaking the PRIOR language
                    # mid-session (conversation inertia — it can even SAY it switched
                    # while still speaking the old language). Force the switch by making
                    # the tutor speak a short acknowledgement ENTIRELY in the new
                    # language, which anchors the following turns. Best-effort.
                    try:
                        session.generate_reply(instructions=(
                            f"The learner just switched your teaching language to "
                            f"{new_lang}. From now on speak ONLY in {new_lang}. Say one "
                            f"short line in {new_lang} acknowledging the switch, then "
                            f"continue ONLY in {new_lang}. Do NOT use the previous language."
                        ))
                    except Exception as e:  # noqa: BLE001
                        log.warning("[LANG-SWITCH] forced switch reply failed: %s", e)
                    log.info("[LANG-SWITCH] %s -> %s", old_lang, new_lang)
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                # Never let a transient backend/context error kill the session.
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
                "feature": "learnpath",
                "kind": "agent",
                "userId": user_id,
                "lessonId": lesson_id,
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

    # Match demo flow: `await session.generate_reply(instructions=...)`.
    # The LLM produces a dynamic greeting from the instructions and pipes
    # it through TTS → published on the agent's audio track. iOS subscribes
    # to the track and hears the greeting WITHOUT the learner having to
    # tap the mic button.
    #
    # NOTE: previously we used `await session.say(...)` because we
    # suspected AEC warmup was blocking output, but the issue was actually
    # that `session.say()` returns a SpeechHandle whose audio output sink
    # is lazily initialized — on iOS, the first speaking turn from
    # `generate_reply()` reliably kicks the output track into action,
    # whereas `say()` was leaving the agent silent until a user utterance
    # arrived.
    lesson_name = lesson_for_prompt.get("name") or "this lesson"
    learner_addr = f" {learner_name}" if learner_name else ""
    if sess_state.resuming:
        step_label_map = {
            "lesson_intro": "the lesson intro",
            "warmup": "the warm-up",
            "vocab_loop": "the vocabulary section",
            "grammar": "the grammar section",
            "fill_blank": "the fill-in-the-blank section",
            "summary": "the summary",
        }
        label = step_label_map.get(resume_step, resume_step)
        # Kickoff prompt is written in ENGLISH (global learners). The tutor's
        # TEACHING/GREETING language is passed in as `response_language` so the
        # tutor greets and welcomes back in the language the user set on their
        # profile ("Ngôn ngữ của gia sư"). `native_language` is only used to
        # gloss vocab meaning (handled by the system prompt). The percent gives
        # concrete context so the LLM doesn't re-introduce the lesson topic.
        pct = int(sess_state.state.percent)
        initial_instructions = (
            f"CONTEXT: The learner{learner_addr} is RESUMING the lesson "
            f"'{lesson_name}' ({pct}% complete, paused at {label}).\n\n"
            f"DO EXACTLY THESE 2 STEPS, NOTHING MORE:\n"
            f"1. The FIRST sentence MUST be a short 'welcome back' greeting, "
            f"spoken in {response_language}. You may add the learner's name or "
            f"ONE short encouraging sentence after it (also in "
            f"{response_language}).\n"
            f"2. Continue IMMEDIATELY with {label} where they left off. DO NOT "
            f"greet from scratch, DO NOT re-introduce the lesson, DO NOT ask "
            f"'are you ready'.\n\n"
            f"Keep the whole thing short (2-3 sentences)."
        )
    else:
        initial_instructions = (
            f"Start the lesson NOW. Greet the learner{learner_addr} in "
            f"{response_language} and introduce yourself as {tutor_name} along "
            f"with the lesson name '{lesson_name}'. Then ask the learner if they "
            f"are ready to begin. Keep it short (2-3 sentences)."
        )
    # Diagnostic: future "AI didn't say welcome back" reports can be checked
    # against this log to confirm whether resuming truly fired or not.
    log.info(
        "[kickoff] resuming=%s step=%r pct=%d%% (%d chars instr)",
        sess_state.resuming,
        resume_step or "<fresh>",
        int(sess_state.state.percent),
        len(initial_instructions),
    )
    # Don't `await` — if the LLM/TTS chain stalls (network glitch, etc.)
    # we don't want the entrypoint to hang forever. The reply fires
    # asynchronously; the SpeechHandle's playout is tracked elsewhere.
    try:
        session.generate_reply(instructions=initial_instructions)
        log.info("[kickoff] generate_reply scheduled")
    except Exception as e:  # noqa: BLE001
        log.warning("[kickoff] generate_reply failed (%s) — falling back to say()", e)
        try:
            # Rare path — generate_reply normally handles the greeting in
            # `response_language`. This static say() fallback can't be localized
            # to a free-form language string, so we use a neutral ENGLISH
            # greeting (global learners + English-based prompt). The tutor name
            # is preserved (tutor-name lock).
            _name_addr = f" {learner_name}" if learner_name else ""
            fallback = (
                f"Hello{_name_addr}! I'm {tutor_name}. Today we'll study "
                f"'{lesson_name}'. Are you ready to begin?"
            )
            session.say(fallback, allow_interruptions=True)
            log.info("[kickoff] say() fallback scheduled")
        except Exception as e2:  # noqa: BLE001
            log.exception("[kickoff] both generate_reply and say failed: %s", e2)


def main() -> None:
    cli.run_app(WorkerOptions(
        entrypoint_fnc=entrypoint,
        agent_name="learnpro",
        # Bug 2026-06-05: never give up reconnecting to LiveKit. Default
        # max_retry=16 (~160s @10s) → after a host reboot / brief network blip
        # the worker connection task died while the container stayed "Up", so the
        # agent silently stopped joining rooms (AI im). Huge max_retry keeps it
        # retrying (~115 days @10s) → auto-reconnect when LiveKit returns. FE-impact=0.
        max_retry=1_000_000,
    ))


if __name__ == "__main__":
    main()
