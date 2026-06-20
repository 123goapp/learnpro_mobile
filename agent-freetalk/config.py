"""Environment configuration for the Freetalk Python LiveKit agent."""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class AgentConfig:
    # LiveKit
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str

    # OpenAI (LLM + STT + TTS)
    #
    # Defaults match the production-tuned demo (linaoi-roleplay) which we
    # standardized across all agents:
    #   - LLM: gpt-4o (4o-mini was tested and noticeably weaker at Echo
    #     Method correction + persona stickiness for C1+ levels).
    #   - TTS voice: nova (warm, energetic — matches the "friend not
    #     teacher" persona). ENV `OPENAI_TTS_VOICE` overrides per
    #     deployment.
    openai_api_key: str
    # 2026-06-20: gpt-5-mini → gpt-4.1 (chat model). A/B test trên CHÍNH prompt
    # Freetalk: chat model tự nhiên + gọn + thoại mượt (không reasoning latency) +
    # rẻ hơn cho voice-chat thân mật personality-forward; reasoning gpt-5-mini dài
    # dòng + sửa-lỗi kỹ-thuật-hơn + cost. agent_main GIỮ nhánh gpt-5* (reasoning_
    # effort) forward-safe nếu set lại qua ENV; gpt-4.1 (non-gpt-5) → temperature.
    openai_model: str = "gpt-4.1"
    openai_tts_voice: str = "nova"

    # Backend internal endpoint — used to fetch user/character/summary
    # context AND to persist each turn back. Same auth pattern as the
    # other two agents: `X-Internal-Key: $INTERNAL_AGENT_KEY`.
    backend_base_url: str = "http://learn-pro-backend:3000"
    internal_agent_key: str = ""

    # Behaviour knobs
    # max_recent_turns: how many of the most recent messages we keep in
    # the live LLM context (in addition to the summary). Demo used 15;
    # bumping to 20 helps the tutor reference yesterday's joke when the
    # user re-enters mid-session.
    max_recent_turns: int = 20
    # summary_every_n_turns: trigger backend summarizeLatest after this
    # many new user turns within a session. Backend is cached so calling
    # too often is mostly free, but generating fresh summaries does
    # spend tokens.
    summary_every_n_turns: int = 5

    # near_field noise reduction stays UNUSED (it degraded recognition by
    # suppressing speech that wasn't right at the mic). Kept only so old .env
    # files don't break.
    stt_noise_reduction: str = "near_field"
    # #1 noise gate (2026-06-11): server_vad threshold + end-of-turn silence
    # for the OpenAI Realtime STT. RAISED above the plugin default (0.5) so
    # quiet room noise isn't committed as a fragment turn. This gates commits
    # WITHOUT distorting the signal (unlike near_field), so real-speech
    # accuracy is unchanged. ENV-tunable to balance noise vs quiet speech.
    stt_vad_threshold: float = 0.7
    stt_vad_silence_ms: int = 600

    # ── Silero VAD (agent-side) — the noise/sensitivity gate ─────────────
    # Đường A matched the Demo (0.42 / 0.2 / 0.2) but that was TOO sensitive
    # in noisy rooms (background taps/voices leaked in as fragment turns).
    # Raise the activation threshold + min speech duration to reject noise
    # without re-adding the accuracy-harmful near_field/DTLN. ENV-overridable
    # (SILERO_ACTIVATION_THRESHOLD / SILERO_MIN_SPEECH_S / SILERO_MIN_SILENCE_S)
    # so the noise/accuracy balance can be tuned with a restart, no rebuild.
    silero_activation_threshold: float = 0.6
    silero_min_speech_duration: float = 0.1  # 2026-06-18: 0.4→0.1, bắt từ ngắn (Hi/Hello)
    silero_min_silence_duration: float = 0.2

    # STT transcription mode (2026-06-11 test). The Demo (pro_free_talk, 1.4.3)
    # uses BATCH gpt-4o-transcribe gated by the local Silero VAD — only
    # VAD-detected speech is ever sent to OpenAI, so room noise is rejected at
    # the device before transcription. use_realtime=True streams ALL audio to
    # the OpenAI Realtime server VAD, which picks up far more background noise.
    # ENV `STT_USE_REALTIME` (default False = batch like Demo). If batch goes
    # silent on 1.5.x (the documented regression), flip it back to "true" via
    # .env + restart — no rebuild needed.
    stt_use_realtime: bool = False


def load_config() -> AgentConfig:
    def req(k: str) -> str:
        v = os.environ.get(k)
        if not v:
            raise RuntimeError(f"Required env var missing: {k}")
        return v

    return AgentConfig(
        livekit_url=req("LIVEKIT_URL"),
        livekit_api_key=req("LIVEKIT_API_KEY"),
        livekit_api_secret=req("LIVEKIT_API_SECRET"),
        openai_api_key=req("OPENAI_API_KEY"),
        openai_model=os.environ.get("OPENAI_MODEL", "gpt-4.1"),
        openai_tts_voice=os.environ.get("OPENAI_TTS_VOICE", "nova"),
        backend_base_url=os.environ.get(
            "BACKEND_BASE_URL", "http://learn-pro-backend:3000"
        ),
        internal_agent_key=req("INTERNAL_AGENT_KEY"),
        max_recent_turns=int(os.environ.get("FREETALK_MAX_RECENT_TURNS", "20")),
        summary_every_n_turns=int(
            os.environ.get("FREETALK_SUMMARY_EVERY_N_TURNS", "5")
        ),
        stt_noise_reduction=os.environ.get("STT_NOISE_REDUCTION", "near_field"),
        stt_vad_threshold=float(os.environ.get("STT_VAD_THRESHOLD", "0.7")),
        stt_vad_silence_ms=int(os.environ.get("STT_VAD_SILENCE_MS", "600")),
        silero_activation_threshold=float(
            os.environ.get("SILERO_ACTIVATION_THRESHOLD", "0.6")
        ),
        silero_min_speech_duration=float(
            os.environ.get("SILERO_MIN_SPEECH_S", "0.1")
        ),
        silero_min_silence_duration=float(
            os.environ.get("SILERO_MIN_SILENCE_S", "0.2")
        ),
        stt_use_realtime=os.environ.get("STT_USE_REALTIME", "false").strip().lower()
        in ("1", "true", "yes", "on"),
    )
