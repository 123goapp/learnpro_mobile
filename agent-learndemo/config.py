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
    # 2026-06-16: gpt-4o-mini → gpt-5-mini. Bộ đếm item deterministic đã gỡ
    # (skipped roleplay / lặp tổng kết); kết thúc do LLM tự lái Step 5 + marker →
    # cần model gọi tool/emit marker đáng tin. gpt-5-mini là REASONING model →
    # chỉ chấp nhận temperature=1; agent_main BỎ temperature khi model là gpt-5*.
    # ⚠️ cần cấp quyền gpt-5-mini cho project OpenAI (nếu chưa → 403). ⚠️ realtime
    # voice — verify latency + plugin trên DEV.
    openai_api_key: str
    openai_model: str = "gpt-5-mini"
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

    # STT mode (2026-06-11, ported from agent-freetalk). DemoLearning is a
    # BILINGUAL lesson for GLOBAL users, so — like Freetalk — the English
    # prompt anchor + near_field were removed (they mis-detected short
    # native-language utterances) and STT defaults to BATCH gpt-4o-transcribe
    # gated by the LOCAL Silero VAD: only VAD-detected speech is sent to
    # OpenAI, so room noise is rejected at the device (far better than the
    # realtime server VAD). ENV `STT_USE_REALTIME` (default False=batch); flip
    # to "true" via .env+restart if a future plugin bump makes batch silent.
    # near_field stays UNUSED (kept so old .env files don't break).
    stt_noise_reduction: str = "near_field"
    stt_vad_threshold: float = 0.7
    stt_vad_silence_ms: int = 600
    stt_use_realtime: bool = False
    # Silero VAD (local gate in batch mode), ENV-tunable for the noise/quiet
    # balance without a rebuild.
    silero_activation_threshold: float = 0.6
    silero_min_speech_duration: float = 0.4
    silero_min_silence_duration: float = 0.2

    # Live tutor-language switch (Bug 2026-06-05). iOS only PATCHes the backend
    # profile when the user changes "Ngôn ngữ của gia sư" mid-session (no live
    # LiveKit signal), so the demo agent re-polls getDemoContext every
    # `lang_poll_interval_s` seconds and rebuilds the system prompt live via
    # `agent.update_instructions(...)` when `responseLanguage` changes. Mirrors
    # agent-learnpath. ENV-overridable (LANG_POLL_INTERVAL_S); 0 disables.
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
        openai_model=os.environ.get("OPENAI_MODEL", "gpt-5-mini"),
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
        silero_min_speech_duration=float(os.environ.get("SILERO_MIN_SPEECH_S", "0.4")),
        silero_min_silence_duration=float(
            os.environ.get("SILERO_MIN_SILENCE_S", "0.2")
        ),
        lang_poll_interval_s=float(os.environ.get("LANG_POLL_INTERVAL_S", "5.0")),
    )
