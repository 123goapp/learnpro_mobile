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
    # 2026-06-18: gpt-4o-mini → gpt-4.1. Lý do: gpt-4o-mini gọi function-tool
    # (`check_tasks`/`end_roleplay`) KHÔNG đáng tin → task không được đánh dấu →
    # all_tasks_completed không true → không check/Done được (cùng họ lỗi LearnPath
    # 2026-06-18). gpt-4.1 gọi tool tin cậy + rẻ hơn gpt-4o. gpt-4.1 là chat model
    # thường → agent_main giữ nhánh `temperature` (KHÔNG vào nhánh gpt-5
    # reasoning_effort). ENV overrides giữ (OPENAI_MODEL / OPENAI_TTS_VOICE).
    openai_api_key: str
    openai_model: str = "gpt-4.1"
    openai_tts_voice: str = "nova"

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

    # STT far-field / background-voice rejection (OpenAI Realtime server-side).
    # near_field tells the model the mic is held close to the mouth so it
    # suppresses far-away speakers (the self-hosted stand-in for Cloud BVC).
    # vad_threshold raises the server VAD gate (0.5 default) so quiet/far
    # speech isn't committed; vad_silence_ms is the end-of-turn pause.
    stt_noise_reduction: str = "near_field"
    stt_vad_threshold: float = 0.8
    stt_vad_silence_ms: int = 600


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
        openai_model=os.environ.get("OPENAI_MODEL", "gpt-4.1"),
        openai_tts_voice=os.environ.get("OPENAI_TTS_VOICE", "nova"),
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
        stt_vad_threshold=float(os.environ.get("STT_VAD_THRESHOLD", "0.8")),
        stt_vad_silence_ms=int(os.environ.get("STT_VAD_SILENCE_MS", "600")),
    )
