"""Freetalk voice agent — livekit-agents 1.x.

Pairs with the iOS Freetalk Talk screen (`bottom-bar` chức năng Freetalk
+ inside-lesson Freetalk). One worker registered as
`agent_name="freetalk-agent"` handles all sessions; the backend's
token endpoint dispatches every Freetalk room to this worker.

Memory model (per the PRD §5 requirements + user's task spec):

  - Name + profile + CEFR level: pulled from `Profile` via the backend
    internal endpoint when the agent starts.
  - Tutor identity (Character): pulled via `User.selectedCharacterId`.
    Single prompt template parameterized by Character columns — scales
    to 20+ tutors without per-tutor prompt files.
  - Chat history: persisted to `progress_freetalk` per turn (USER + AI
    rows). The agent prepends the LATEST `lastSummary` from
    `FreetalkService.summarizeLatest` + a window of recent messages to
    the system prompt at session start.
  - Time-since-last-chat: derived from `conversation.exitedAt`
    (preferred) / `lastMessageAt` / `startedAt`. Surfaced as a natural
    label ("2 days", "5 minutes") inside the kickoff instructions so
    the tutor opens with a "welcome back" line.

Production fixes inherited from agent-roleplay / agent-learnpath:
  - `sync_transcription=True` (text/voice ordering locked)
  - `close_on_disconnect=False` (survives iOS mic toggles)
  - `user_away_timeout=1800` (iOS keeps mic muted at start)
  - `min_interruption_words=3` (filler "uhm" doesn't cut AI off)
  - `min_endpointing_delay=2.0`, `max_endpointing_delay=8.0`
  - `use_realtime=True` on the OpenAI STT (fixes the "STT silent"
    regression we caught in agent-roleplay)
  - `tts_text_transforms` filter markdown / emoji so the TTS doesn't
    speak "*asterisk*"
  - kickoff via `session.generate_reply(instructions=…)` (not
    `session.say` — that one lazy-inits the output sink on iOS and
    swallows the first words)
"""

from __future__ import annotations

import asyncio
import time
import json
import logging
import os
import random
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
    WorkerOptions,
    cli,
    stt,
)

try:
    from livekit.agents.voice.transcription.text_transforms import (
        replace as text_replace,
    )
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
except Exception:  # pragma: no cover
    _TURN_DETECTOR_AVAILABLE = False

# DTLN in-process noise suppression (self-hosted alternative to LiveKit Cloud
# BVC). Guard the import so the module still loads where the plugin isn't
# installed (e.g. local test runs without the agent deps).
try:
    from livekit.plugins import dtln
    _DTLN_AVAILABLE = True
except Exception:  # pragma: no cover
    _DTLN_AVAILABLE = False

from config import AgentConfig, load_config
from context_client import FreetalkBackendClient
from tts_probe import elevenlabs_voice_healthy
from events import emit_agent_state, emit_first_user_message
from prompts.freetalk_prompt import (
    build_freetalk_prompt,
    build_kickoff_instructions,
    build_topic_pool,
    time_away_label,
)


load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("agent.freetalk")


async def _build_tts(ctx: dict, cfg):
    """Chọn TTS theo ctx['tts']: provider='elevenlabs' + voice → PROBE key+voice
    EL 1 lần lúc start (GET /v1/voices/{id}); KHÔNG healthy (key chết 401 / voice
    404 / quota / mạng) → OpenAI thẳng CẢ phiên (tránh FallbackAdapter retry EL
    mỗi lượt = churn → kẹt kickoff → STT câm). Healthy → ElevenLabs LÀM CHÍNH +
    OpenAI(openaiVoice) LÀM FALLBACK qua FallbackAdapter (chịu lỗi NGẮT QUÃNG/HẾT
    QUOTA giữa phiên); ngược provider → OpenAI thẳng voice tutor. Lỗi init EL → OpenAI."""
    tts_cfg = (ctx or {}).get("tts") or {}
    provider = tts_cfg.get("provider")
    voice = tts_cfg.get("voice")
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
    OpenAI TTS cold TTFB ~1.2s vs ~0.4s warm). Synth 1 câu ngắn rồi BỎ (không route
    ra room). Fire-and-forget — không bao giờ chặn setup agent. 2026-06-16."""
    try:
        async for _ in tts.synthesize("Hello."):
            pass
        log.info("[prewarm] TTS connection warmed")
    except Exception as e:  # noqa: BLE001
        log.warning("[prewarm] TTS warm failed: %s", e)


def _build_stt(cfg):
    """Build the OpenAI STT.

    Two modes, switched by `cfg.stt_use_realtime` (ENV STT_USE_REALTIME):

      - BATCH (False, default 2026-06-11, like the 1.4.3 Demo): bare
        gpt-4o-transcribe. The local Silero VAD segments speech and ONLY
        VAD-detected segments are sent to OpenAI → room noise is rejected at
        the device before transcription. No `turn_detection` (that's a
        Realtime-only concept). Risk: 1.5.x once dropped audio in this mode —
        if STT goes silent, flip STT_USE_REALTIME=true via .env + restart.
      - REALTIME (True): WSS streaming. The OpenAI server VAD decides commits;
        it picks up more background noise, so a raised `turn_detection`
        threshold (ENV STT_VAD_THRESHOLD) gates it.

    In BOTH modes the English-anchor `prompt=` and `near_field` stay REMOVED
    (they degraded recognition — Đường A)."""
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


# ─── Metadata parsing ────────────────────────────────────────────────────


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


# Whisper STT prompt-hallucination filter lives in `stt_hallucination`
# as a livekit-free module so unit tests can exercise it without the
# runtime. See that file for the full rationale.

from stt_hallucination import (  # noqa: E402
    _STT_HALLUCINATION_PATTERNS,
    is_likely_stt_hallucination,
)
from noise_monitor import NoiseMonitor, poll_interval_s  # noqa: E402


# Cost cap (2026-06-13): max chat items sent to the LLM per turn. truncate()
# always keeps the system-prompt prefix (cache-friendly) and drops only the
# OLDEST turns. Freetalk is free conversation (no step/task tracking) + a summary
# is persisted every few turns, so dropping the oldest turns is safe.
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

    NOTE (2026-06-11, Đường A — Demo parity): the Whisper `prompt=` English
    vocab anchor was REMOVED (it pulled SHORT Vietnamese utterances toward
    English → transliterated to random scripts). With no prompt to echo, the
    `is_prompt_echo` filter is no longer needed and was removed. Only the
    static instructional-phrase filter (`is_likely_stt_hallucination`) runs
    here as defence-in-depth.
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
                    # Drop static instructional-phrase echoes only.
                    if _drop:
                        log.info("[STT] dropping hallucination at stt_node: %r", txt)
                        continue
            except Exception as e:  # noqa: BLE001
                log.warning("[STT] stt_node filter error: %s", e)
            yield ev

    async def on_user_turn_completed(self, turn_ctx, new_message):  # type: ignore[override]
        # Cost: cap chat history sent to the LLM (system prefix always kept by
        # truncate → prompt cache intact; only oldest turns dropped). 2026-06-13.
        try:
            turn_ctx.truncate(max_items=_LLM_HISTORY_MAX_ITEMS)
        except Exception as e:  # noqa: BLE001
            log.warning("[cost] history truncate failed: %s", e)


def _pick_first(d: dict[str, Any], keys: list[str], default: Any = None) -> Any:
    for k in keys:
        v = d.get(k)
        if v is not None and v != "":
            return v
    return default


# ─── Session state ──────────────────────────────────────────────────────


class SessionState:
    """Bundles everything the runtime needs after context fetch.

    Kept dataclass-ish (no @dataclass because mutable fields + DB
    handles). Exposes `persist_user_turn` / `persist_ai_turn` /
    `trigger_summary_if_due` / `update_exit_time` so the entrypoint
    can call them without leaking the client / counter through
    closures.
    """

    def __init__(
        self,
        *,
        cfg: AgentConfig,
        client: FreetalkBackendClient,
        room: rtc.Room,
        user_id: str,
        conversation_id: int,
        context: dict[str, Any],
    ) -> None:
        self.cfg = cfg
        self.client = client
        self.room = room
        self.user_id = user_id
        self.conversation_id = conversation_id
        self.context = context

        # Per-session counters
        self.turn_count_since_summary = 0
        self.total_user_turns_this_session = 0
        self.first_user_emitted = False
        # Backend seeds the conversation `name` with a placeholder
        # ("Trò chuyện HH:mm DD/MM"). After the user's 3rd turn we
        # trigger a LLM-generated title that replaces it. Fire once
        # per session — the backend force-overwrites so a second call
        # would just burn tokens.
        self.summary_initial_fired = bool(
            (context.get("conversation") or {}).get("isFirstSession") is False
        )
        # Whether this conversation had NO prior persisted history when the
        # session started (backend: isFirstSession == recentMessages.length 0).
        # Used to gate the short-session DISCARD so we NEVER delete a topic
        # the user has resumed — only ever a brand-new one that never took off.
        self.is_first_session = bool(
            (context.get("conversation") or {}).get("isFirstSession")
        )
        # Gate lowered 3 → 2 to win the race against iOS list refresh.
        # iOS auto-fetches /freetalk/conversations the moment the user
        # exits the chat screen (~100ms after disconnect). Backend's
        # summary-initial pipeline (load msgs + OpenAI call + DB save)
        # takes 500ms-2s. With gate=3 the trigger fires AFTER the 3rd
        # turn, racing with iOS list-load — losing → iOS shows
        # "Trò chuyện HH:mm" placeholder.
        # Gate=2 fires the trigger mid-session: by the time user spends
        # another ~10-30s on turns 3-5+, title has long been saved.
        # Disconnect-time safety net (≥1 user turn) catches sessions
        # that exited at turn 1.
        self._summary_initial_after_n_user_turns: int = int(
            os.environ.get("FREETALK_NAME_AFTER_N_USER_TURNS", "2")
        )

        # Sequence handed to backend; backend will auto-derive if we
        # send None, but tracking locally avoids a SELECT MAX(seq) per
        # turn under heavy chatter.
        recent = context.get("recentMessages") or []
        self._sequence_cursor: int = (
            max((m.get("sequence") or 0) for m in recent) if recent else 0
        )

    # ── Persistence ──────────────────────────────────────────────

    def _next_sequence(self) -> int:
        self._sequence_cursor += 1
        return self._sequence_cursor

    async def persist_user_turn(self, text: str) -> None:
        if not text:
            return
        seq = self._next_sequence()
        try:
            await self.client.add_message(
                self.conversation_id,
                user_type="user",
                text=text,
                sequence=seq,
            )
            log.info("[persist] user turn seq=%d len=%d", seq, len(text))
        except Exception as e:  # noqa: BLE001
            log.warning("[persist] user turn failed: %s", e)
        self.total_user_turns_this_session += 1
        self.turn_count_since_summary += 1

    async def persist_ai_turn(self, text: str) -> None:
        if not text:
            return
        seq = self._next_sequence()
        try:
            await self.client.add_message(
                self.conversation_id,
                user_type="ai",
                text=text,
                sequence=seq,
            )
            log.info("[persist] ai turn seq=%d len=%d", seq, len(text))
        except Exception as e:  # noqa: BLE001
            log.warning("[persist] ai turn failed: %s", e)

    async def trigger_summary_if_due(self) -> None:
        if self.turn_count_since_summary < self.cfg.summary_every_n_turns:
            return
        log.info(
            "[summary] triggering refresh (%d turns since last)",
            self.turn_count_since_summary,
        )
        self.turn_count_since_summary = 0
        # Fire-and-forget — the next welcome-back will read the cached
        # result, no need to block the current turn for it.
        asyncio.create_task(self.client.trigger_summary(self.conversation_id))

    async def trigger_summary_initial_if_due(self) -> None:
        """After the Nth user turn (default 3), ask backend to
        LLM-generate a topic-based conversation title. Replaces the
        placeholder "Trò chuyện HH:mm" that the token endpoint seeded.

        Only fires for FRESH sessions (isFirstSession=True from the
        context bundle). Returning users keep their previous name —
        if they want it regenerated they can manually rename via the
        iOS rename surface.

        Fire-and-forget. iOS sees the new name on the next list refresh.
        """
        if self.summary_initial_fired:
            return
        if self.total_user_turns_this_session < self._summary_initial_after_n_user_turns:
            return
        self.summary_initial_fired = True
        log.info(
            "[summary-initial] triggering LLM-generated title after %d user turns",
            self.total_user_turns_this_session,
        )
        asyncio.create_task(
            self.client.trigger_summary_initial(self.conversation_id, self.user_id)
        )

    async def update_exit_time(self) -> None:
        await self.client.update_exit_time(self.conversation_id, self.user_id)


# ─── Entrypoint ─────────────────────────────────────────────────────────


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
    log.info("Participant joined: %s", participant.identity)

    @ctx.room.on("track_subscribed")
    def _on_track(track, _pub, p):  # type: ignore[no-untyped-def]
        log.info("[track_subscribed] kind=%s from=%s", track.kind, p.identity)

    # ── Resolve metadata (room or participant or job) ────────────────
    job_meta = (
        getattr(getattr(ctx, "job", None), "metadata", None)
        or ctx.room.metadata
    )
    md = _parse_metadata(job_meta)
    if not md and getattr(participant, "metadata", None):
        md = _parse_metadata(participant.metadata)
    log.info("Dispatch metadata: %s", md)

    user_id = str(
        _pick_first(md, ["userId", "user_id", "identity"], default="")
    )
    conversation_id_raw = _pick_first(
        md,
        ["conversationId", "conversation_id", "lessonId", "lesson_id"],
        default=0,
    )
    try:
        conversation_id = int(conversation_id_raw or 0)
    except (TypeError, ValueError):
        conversation_id = 0

    if not user_id or not conversation_id:
        log.error(
            "Missing required dispatch metadata (userId=%r, conversationId=%r); "
            "cannot start Freetalk session",
            user_id, conversation_id,
        )
        return

    # ── Fetch agent context bundle (user + tutor + history + summary) ─
    client = FreetalkBackendClient(cfg.backend_base_url, cfg.internal_agent_key)
    try:
        context = await client.get_freetalk_context(conversation_id, user_id)
    except Exception as e:  # noqa: BLE001
        log.exception("Failed to fetch freetalk context: %s", e)
        return

    conv_block = context.get("conversation") or {}
    user_block = context.get("user") or {}
    tutor_block = context.get("tutor") or {}
    recent_messages = context.get("recentMessages") or []

    learner_name = user_block.get("name") or ""
    native_language = user_block.get("nativeLanguage") or "vi"
    # TUTOR SPEAKING/TEACHING language ("Ngôn ngữ của gia sư"). The backend
    # `user` block now carries this (mirrors getLearningContext). It DEFAULTS to
    # native_language when the user has not set a separate tutor language, so the
    # AI now follows the Tutor-language setting on Freetalk too — and switches on
    # reconnect (parity with Learning). Bug 3 (2026-06-05): Freetalk ignored it.
    response_language = (
        str(user_block.get("responseLanguage") or "").strip() or native_language
    )
    cefr_raw = user_block.get("cefr") or "A1"
    time_away_ms = conv_block.get("timeAwayMs")
    last_summary = conv_block.get("lastSummary") or ""
    is_first_session = bool(conv_block.get("isFirstSession"))

    # Personalisation context (additive — empty/defaults when backend or survey
    # data is absent, so behaviour is unchanged for fresh learners):
    #   - profile: survey goal/hobbies + gender/age (used SUBTLY)
    #   - localTime/partOfDay: greet for the correct time of day
    #   - learningStatus: My RolePlay (custom) + recent lessons/roleplays → topics
    #   - globalTimeAway: time since last talk across ALL topics (not just this one)
    profile_block = user_block.get("profile") or {}
    local_time = user_block.get("localTime") or ""
    part_of_day = user_block.get("partOfDay") or ""
    learning_block = context.get("learningStatus") or {}
    global_time_label = time_away_label(conv_block.get("globalTimeAwayMs"))
    # Topic hint for the opener. Build a pool from the learner's personal
    # signals (My RolePlay + hobbies + recent lessons/roleplays) and pick ONE
    # at RANDOM so the opener ROTATES across sessions. The old code always took
    # customRoleplays[0] then hobbies[0] deterministically → every Freetalk
    # session opened on the same topic (user saw e.g. cooking twice in a row).
    # Empty pool → topic_hint="" → system prompt's generic rotation takes over.
    _topic_pool = build_topic_pool(profile_block, learning_block)
    topic_hint = random.choice(_topic_pool) if _topic_pool else ""

    # Pre-format recent dialogue for the prompt block (chronological).
    recent_dialogue_lines: list[str] = []
    for m in recent_messages[-cfg.max_recent_turns :]:
        role = "User" if m.get("userType") == "user" else (
            tutor_block.get("name") or "Tutor"
        )
        text = (m.get("text") or "").strip()
        if text:
            recent_dialogue_lines.append(f"{role}: {text}")

    # ── Build system prompt from Character row + memory ──────────────
    time_label = time_away_label(time_away_ms)
    system_prompt = build_freetalk_prompt(
        tutor=tutor_block,
        user={
            "name": learner_name,
            "nativeLanguage": native_language,
            "cefr": cefr_raw,
        },
        memory={
            "lastSummary": last_summary,
            "timeAwayLabel": time_label,
            "learnerName": learner_name,
            "recentDialogue": recent_dialogue_lines,
        },
        response_language=response_language,
        profile=profile_block,
        learning=learning_block,
        local_time=local_time,
        part_of_day=part_of_day,
    )
    log.info(
        "Built system prompt: tutor=%s cefr=%s timeAway=%r recent=%d summary_len=%d",
        tutor_block.get("name"),
        cefr_raw,
        time_label,
        len(recent_dialogue_lines),
        len(last_summary),
    )

    # ── Session state ─────────────────────────────────────────────────
    sess_state = SessionState(
        cfg=cfg,
        client=client,
        room=ctx.room,
        user_id=user_id,
        conversation_id=conversation_id,
        context=context,
    )

    # ── Build Agent ───────────────────────────────────────────────────
    # Same plugin stack as agent-roleplay (avoid drift):
    #   STT: gpt-4o-transcribe + detect_language + use_realtime=True
    #   LLM: gpt-4o (per config default)
    #   TTS: gpt-4o-mini-tts + voice from cfg (default nova)
    #   VAD: Silero with the tuned thresholds
    # Prewarm TTS ngay (overlap với session.start + LLM kickoff) → câu mở đầu warm.
    _tts = await _build_tts(context, cfg)
    asyncio.create_task(_prewarm_tts(_tts))
    agent = _FilteredAgent(
        instructions=system_prompt,
        stt=_build_stt(cfg),
        # gpt-5 (reasoning): API chỉ nhận temperature=1 → BỎ temperature khi gpt-5*
        # (tránh 400 → câm) + reasoning_effort="minimal" để cắt latency thoại (đo
        # được: default ~4s/lượt → minimal ~1.1s, hết timeout). model non-gpt-5 giữ
        # temperature đã tune. (2026-06-16: gpt-4o → gpt-5-mini.)
        llm=openai.LLM(model=cfg.openai_model, **({"reasoning_effort": "minimal"} if cfg.openai_model.startswith("gpt-5") else {"temperature": 0.7})),
        tts=_tts,
        # Silero VAD — noise/sensitivity gate, ENV-tunable (see config.py).
        # Demo used 0.42/0.2/0.2 (very sensitive); raised to reject room noise
        # leaking in as fragment turns, without re-adding near_field/DTLN.
        vad=silero.VAD.load(
            activation_threshold=cfg.silero_activation_threshold,
            min_speech_duration=cfg.silero_min_speech_duration,
            min_silence_duration=cfg.silero_min_silence_duration,
        ),
    )

    # ── Session knobs ─────────────────────────────────────────────────
    tts_transforms: list[Any] = ["filter_markdown", "filter_emoji"]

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
    # NOTE (2026-06-11, Đường A — Demo parity): the MultilingualModel turn
    # detector was REMOVED. The Demo (pro_free_talk) uses plain Silero-VAD
    # endpointing with no turn-detector model; the EOU model could end a turn
    # early and clip the tail of a sentence (→ garbled transcript). Falling
    # back to VAD endpointing (min_endpointing_delay below) matches the Demo.
    session = AgentSession(**session_kwargs)

    # ── Keyboard input via built-in `text_input_cb` ──────────────────
    # iOS Talk screen also publishes the typed bubble locally before
    # sending; do NOT republish via transcription or we get duplicates.
    #
    # Critical: keyboard turns MUST fire the same downstream triggers
    # as STT turns. Earlier bug — `_on_user_transcribed` called
    # `trigger_summary_initial_if_due` via `_persist_then_summary`,
    # but this keyboard path only persisted → counter incremented
    # without ever consulting the gate → keyboard-heavy sessions
    # (very common when user is in a quiet place or has mic issues)
    # NEVER got an LLM-generated title, only the placeholder.
    async def _on_text_input(sess, ev):  # type: ignore[no-untyped-def]
        text = (getattr(ev, "text", "") or "").strip()
        if not text:
            return
        log.info("[chat] keyboard text: %r", text)
        try:
            await sess_state.persist_user_turn(text)
            # Same gate-check + rolling-summary triggers as STT path,
            # in the same task ordering so a refactor can't drift.
            await sess_state.trigger_summary_initial_if_due()
            await sess_state.trigger_summary_if_due()
        except Exception as e:  # noqa: BLE001
            log.warning("persist keyboard turn failed: %s", e)
        sess.interrupt()
        sess.generate_reply(user_input=text)

    # ── Start session ─────────────────────────────────────────────────
    await session.start(
        agent=agent,
        room=ctx.room,
        room_input_options=RoomInputOptions(
            text_enabled=True,
            audio_enabled=True,
            text_input_cb=_on_text_input,
            close_on_disconnect=False,
            # NOTE (2026-06-11, Đường A — Demo parity): DTLN noise suppression
            # REMOVED. It can distort the speech signal (→ transcription
            # errors); the Demo runs with no noise cancellation and the user
            # accepts a little background noise in exchange for accuracy.
        ),
        room_output_options=RoomOutputOptions(
            transcription_enabled=True,
            audio_enabled=True,
            sync_transcription=True,
        ),
    )
    log.info("Agent session started (conv=%s user=%s)", conversation_id, user_id)

    # ── Mid-session live Tutor-language switching (agent-side polling) ──
    # Mirrors the Learning approach: a background task re-fetches the freetalk
    # context every ~5s, and if `responseLanguage` changed (user flipped the
    # Tutor-language setting while talking), it rebuilds the system prompt with
    # the new speaking language and applies it LIVE via the livekit-agents 1.x
    # API `agent.update_instructions(...)` (verified to exist on Agent in
    # livekit-agents 1.5.x; it is a coroutine). The current turn finishes in the
    # old language; the next turn switches. Best-effort: any poll/apply failure
    # is swallowed + logged, never crashes the session.
    lang_holder = {"response_language": response_language}

    def _rebuild_system_prompt(new_response_language: str) -> str:
        return build_freetalk_prompt(
            tutor=tutor_block,
            user={
                "name": learner_name,
                "nativeLanguage": native_language,
                "cefr": cefr_raw,
            },
            memory={
                "lastSummary": last_summary,
                "timeAwayLabel": time_label,
                "learnerName": learner_name,
                "recentDialogue": recent_dialogue_lines,
            },
            response_language=new_response_language,
            profile=profile_block,
            learning=learning_block,
            local_time=local_time,
            part_of_day=part_of_day,
        )

    _LANG_POLL_INTERVAL_S = float(
        os.environ.get("FREETALK_LANG_POLL_INTERVAL_S", "5")
    )

    async def _lang_poll_watcher() -> None:
        while True:
            try:
                await asyncio.sleep(_LANG_POLL_INTERVAL_S)
                fresh = await client.get_freetalk_context(conversation_id, user_id)
                fresh_user = fresh.get("user") or {}
                new_lang = (
                    str(fresh_user.get("responseLanguage") or "").strip()
                    or (fresh_user.get("nativeLanguage") or "vi")
                )
                if new_lang and new_lang != lang_holder["response_language"]:
                    log.info(
                        "[LANG-SWITCH] responseLanguage %r → %r (conv=%s) — "
                        "applying new prompt live",
                        lang_holder["response_language"], new_lang,
                        conversation_id,
                    )
                    lang_holder["response_language"] = new_lang
                    new_prompt = _rebuild_system_prompt(new_lang)
                    await agent.update_instructions(new_prompt)
                    # Updating the system prompt alone is NOT enough mid-session: the
                    # LLM keeps speaking the PRIOR language (conversation inertia) even
                    # though it now "knows" the new one (it can even SAY it switched
                    # while still speaking the old language). Force the switch by making
                    # the tutor speak a short acknowledgement ENTIRELY in the new
                    # language — that anchors every following turn to it. Best-effort.
                    try:
                        session.generate_reply(instructions=(
                            f"The learner just switched your speaking language to "
                            f"{new_lang}. From now on speak ONLY in {new_lang}. Say one "
                            f"short, warm line in {new_lang} acknowledging the switch, "
                            f"then keep going ONLY in {new_lang}. Do NOT use the previous "
                            f"language at all."
                        ))
                    except Exception as e:  # noqa: BLE001
                        log.warning("[LANG-SWITCH] forced switch reply failed: %s", e)
                    log.info("[LANG-SWITCH] applied new tutor language %r", new_lang)
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                log.warning("[LANG-SWITCH] poll failed (non-fatal): %s", e)

    _lang_poll_task = asyncio.create_task(_lang_poll_watcher())

    async def _cancel_lang_poll() -> None:
        _lang_poll_task.cancel()
        try:
            await _lang_poll_task
        except asyncio.CancelledError:
            pass
        except Exception:  # noqa: BLE001
            pass

    try:
        ctx.add_shutdown_callback(_cancel_lang_poll)
    except Exception as e:  # noqa: BLE001
        log.warning("[LANG-SWITCH] could not register shutdown cancel: %s", e)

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

    try:
        ctx.add_shutdown_callback(_cancel_noise_watch)
    except Exception as e:  # noqa: BLE001
        log.warning("[noise] could not register shutdown cancel: %s", e)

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
            await client.post_token_usage({
                "feature": "freetalk",
                "kind": "agent",
                "userId": user_id,
                "lessonId": None,
                "conversationId": str(conversation_id) if conversation_id else None,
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

    # ── Hook STT user transcripts → persist + first-user emit ─────────
    @session.on("user_input_transcribed")
    def _on_user_transcribed(ev):  # type: ignore[no-untyped-def]
        if not getattr(ev, "is_final", False):
            return
        text = (getattr(ev, "transcript", "") or "").strip()
        if not text:
            return
        lang = (getattr(ev, "language", "") or "").lower()

        # Defense-in-depth observer (stt_node already drops upstream): static
        # instructional-phrase echoes only (the English-anchor prompt + its
        # is_prompt_echo filter were removed in Đường A — 2026-06-11).
        if is_likely_stt_hallucination(text):
            log.warning(
                "[STT] dropping likely hallucination: %r",
                text[:80],
            )
            return

        log.info("[STT] user said: %r (lang=%s)", text, lang or "?")

        async def _persist_then_summary():
            await sess_state.persist_user_turn(text)
            # Two independent triggers, both fire-and-forget:
            #   - rolling summary every 5 turns (long-term memory)
            #   - one-shot LLM-generated title after 3rd user turn
            await sess_state.trigger_summary_initial_if_due()
            await sess_state.trigger_summary_if_due()

        asyncio.create_task(_persist_then_summary())

        if not sess_state.first_user_emitted:
            sess_state.first_user_emitted = True
            asyncio.create_task(emit_first_user_message(ctx.room, text))

    # ── Hook AI turn commits → persist ───────────────────────────────
    @session.on("conversation_item_added")
    def _on_item(ev):  # type: ignore[no-untyped-def]
        try:
            item = ev.item
            role = getattr(item, "role", "")
            text = (
                getattr(item, "text_content", None)
                or getattr(item, "content", "")
                or ""
            )
            if (
                role != "assistant"
                or not isinstance(text, str)
                or not text.strip()
            ):
                return
            asyncio.create_task(sess_state.persist_ai_turn(text))
        except Exception as e:  # noqa: BLE001
            log.warning("conversation_item_added persist failed: %s", e)

    # ── Disconnect hook → stamp exit_time / discard / flush title ──
    @ctx.room.on("participant_disconnected")
    def _on_participant_disconnected(p: rtc.RemoteParticipant):  # type: ignore[no-untyped-def]
        if p.identity != participant.identity:
            return

        # UX rule (user-confirmed 2026-06-01): a conversation that
        # never reached 2 user turns isn't worth keeping in history —
        # the LLM has nothing meaningful to title from, and iOS would
        # show either the placeholder forever or hide the row via the
        # null-name compactMap filter. Discard the row outright so
        # "Gần đây" stays clean.
        #
        # CRITICAL (2026-06-01 bug fix): `total_user_turns_this_session`
        # counts ONLY the current session's turns — NOT prior history.
        # Re-entering an EXISTING topic (with many past turns), saying
        # just 1 turn, then exiting must NOT delete the whole topic. Only
        # discard a BRAND-NEW conversation (isFirstSession — i.e. it had
        # zero persisted history when this session began). A resumed topic
        # is always kept regardless of how few turns this session added.
        DISCARD_THRESHOLD = 2
        if (
            sess_state.is_first_session
            and sess_state.total_user_turns_this_session < DISCARD_THRESHOLD
        ):
            log.info(
                "[lifecycle] discarding short FIRST session (%d user turns < %d) — "
                "deleting brand-new conversation %s",
                sess_state.total_user_turns_this_session,
                DISCARD_THRESHOLD,
                sess_state.conversation_id,
            )
            asyncio.create_task(
                client.delete_conversation(sess_state.conversation_id)
            )
            return  # skip exit-time + summary-initial — row is gone

        log.info("[lifecycle] participant disconnected — stamping exit_time")
        asyncio.create_task(sess_state.update_exit_time())

        # Safety net for the rare case the mid-session trigger never
        # fired despite reaching the gate (e.g. backend hiccup during
        # the user-turn 2 trigger HTTP call). With both STT + keyboard
        # paths now firing trigger_summary_initial_if_due, this is
        # mostly defensive — but harmless if already fired since the
        # backend `force=true` regenerates the title cheaply.
        if not sess_state.summary_initial_fired:
            log.info(
                "[lifecycle] firing summary-initial on disconnect "
                "(safety net — %d user turns, gate %d)",
                sess_state.total_user_turns_this_session,
                sess_state._summary_initial_after_n_user_turns,
            )
            sess_state.summary_initial_fired = True
            asyncio.create_task(
                client.trigger_summary_initial(
                    sess_state.conversation_id, sess_state.user_id
                )
            )

    # ── Kickoff: tutor speaks the very first message ──────────────────
    kickoff_instructions = build_kickoff_instructions(
        tutor_name=tutor_block.get("name") or "Lina",
        cefr=cefr_raw,
        native_language=native_language if native_language != "vi" else "Vietnamese",
        time_away_label_str=time_label,
        is_first_session=is_first_session,
        response_language=(
            response_language if response_language != "vi" else "Vietnamese"
        ),
        part_of_day=part_of_day,
        global_time_away_label=global_time_label,
        topic_hint=topic_hint,
    )
    log.info(
        "[kickoff] firing generate_reply (first_session=%s, time_away=%r)",
        is_first_session, time_label,
    )
    try:
        session.generate_reply(instructions=kickoff_instructions)
    except Exception as e:  # noqa: BLE001
        log.warning(
            "[kickoff] generate_reply failed (%s) — falling back to say", e
        )
        try:
            opening = tutor_block.get("introMessage") or "Hi! How are you today?"
            session.say(opening, allow_interruptions=True)
        except Exception as e2:  # noqa: BLE001
            log.exception("[kickoff] say fallback also failed: %s", e2)


def main() -> None:
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            # Phải khớp với FREETALK_AGENT_NAME trong backend
            # (`src/share/utils/aes-function.ts`).
            agent_name="freetalk-agent",
            # Bug 2026-06-05: never give up reconnecting to LiveKit (default 16 →
            # worker died after host reboot/blip, container "Up" but agent silent).
            max_retry=1_000_000,
        )
    )


if __name__ == "__main__":
    main()
