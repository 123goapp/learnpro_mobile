"""Environment configuration for LearnPath agent."""

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class AgentConfig:
    # LiveKit
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str

    # OpenAI (LLM + STT + TTS)
    # 2026-06-18: thử gpt-4.1 NHƯNG verify DEV thấy KẸT FSM — gpt-4.1 KHÔNG gọi
    # tool im lặng `advance_to_next_step` đáng tin (user nói tiếng Anh rõ 4 câu,
    # STT bắt hết, 0 dòng `advance:` → FSM kẹt intro → không tới step chấm Azure).
    # Y hệt lỗi gpt-4o-mini. LearnPath là FSM thuần LLM-tool-driven (KHÔNG backstop
    # deterministic) → REVERT về gpt-4o (đã verify chạy đúng: step nhảy + bắn
    # lesson.completed). Chat model thường → agent_main giữ temperature=0.7.
    openai_api_key: str
    openai_model: str = "gpt-4o"
    openai_tts_voice: str = "alloy"

    # Azure pronunciation
    azure_speech_key: str = ""
    azure_speech_region: str = "eastus"

    # Backend internal endpoint
    backend_base_url: str = "http://learn-pro-backend:3000"
    internal_agent_key: str = ""

    # Database (for progress persistence)
    db_host: str = "postgres"
    db_port: int = 5432
    db_name: str = "linaoi"
    db_user: str = "postgres"
    db_password: str = ""

    # Behaviour
    en_prob_threshold: float = 0.65
    lang_detect_fail_open: bool = False
    max_attempts_per_item: int = 3

    # STT mode (2026-06-11, ported from agent-freetalk). LearnPath Tab 1 is a
    # BILINGUAL lesson for GLOBAL users → like Freetalk, the English prompt
    # anchor + near_field were removed (they mis-detected short native-language
    # speech) and STT defaults to BATCH gpt-4o-transcribe gated by the LOCAL
    # Silero VAD: only VAD-detected speech is sent to OpenAI, so room noise is
    # rejected at the device (far better than the realtime server VAD). ENV
    # `STT_USE_REALTIME` (default False=batch); flip to "true" via .env+restart
    # if a future plugin bump makes batch silent. near_field stays UNUSED.
    stt_noise_reduction: str = "near_field"
    stt_vad_threshold: float = 0.7
    stt_vad_silence_ms: int = 600
    stt_use_realtime: bool = False
    # Silero VAD (local gate in batch mode), ENV-tunable.
    silero_activation_threshold: float = 0.6
    silero_min_speech_duration: float = 0.1  # 2026-06-18: 0.4→0.1, bắt từ ngắn (Hi/Hello)
    silero_min_silence_duration: float = 0.2

    # Live tutor-language switch (Bug 2026-06-05). The iOS app only PATCHes
    # the backend profile when the user changes "Ngôn ngữ của gia sư"
    # mid-session — it emits no live LiveKit signal. So the agent re-polls the
    # learning context every `lang_poll_interval_s` seconds and, when
    # `responseLanguage` changes, rebuilds the system prompt live via
    # `agent.update_instructions(...)` so the NEXT turn speaks the new
    # language. 5s balances responsiveness vs. backend load (1 lightweight GET
    # per session every 5s). ENV-overridable (LANG_POLL_INTERVAL_S); set 0 to
    # disable the poller entirely.
    lang_poll_interval_s: float = 5.0


def load_config() -> AgentConfig:
    """Load config from env. Required vars throw if missing."""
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
        openai_model=os.environ.get("OPENAI_MODEL", "gpt-4o"),
        openai_tts_voice=os.environ.get("OPENAI_TTS_VOICE", "alloy"),
        azure_speech_key=os.environ.get("AZURE_SPEECH_KEY", ""),
        azure_speech_region=os.environ.get("AZURE_SPEECH_REGION", "eastus"),
        backend_base_url=os.environ.get("BACKEND_BASE_URL", "http://learn-pro-backend:3000"),
        internal_agent_key=req("INTERNAL_AGENT_KEY"),
        db_host=os.environ.get("DB_HOST", "postgres"),
        db_port=int(os.environ.get("DB_PORT", "5432")),
        db_name=os.environ.get("DB_NAME", "linaoi"),
        db_user=os.environ.get("DB_USER", "postgres"),
        db_password=os.environ.get("DB_PASSWORD", ""),
        en_prob_threshold=float(os.environ.get("EN_PROB_THRESHOLD", "0.65")),
        lang_detect_fail_open=os.environ.get("LANG_DETECT_FAIL_OPEN", "false").lower() == "true",
        max_attempts_per_item=int(os.environ.get("MAX_ATTEMPTS_PER_ITEM", "3")),
        stt_noise_reduction=os.environ.get("STT_NOISE_REDUCTION", "near_field"),
        stt_vad_threshold=float(os.environ.get("STT_VAD_THRESHOLD", "0.7")),
        stt_vad_silence_ms=int(os.environ.get("STT_VAD_SILENCE_MS", "600")),
        stt_use_realtime=os.environ.get("STT_USE_REALTIME", "false").strip().lower()
        in ("1", "true", "yes", "on"),
        silero_activation_threshold=float(
            os.environ.get("SILERO_ACTIVATION_THRESHOLD", "0.6")
        ),
        silero_min_speech_duration=float(os.environ.get("SILERO_MIN_SPEECH_S", "0.1")),
        silero_min_silence_duration=float(
            os.environ.get("SILERO_MIN_SILENCE_S", "0.2")
        ),
        lang_poll_interval_s=float(os.environ.get("LANG_POLL_INTERVAL_S", "5.0")),
    )
