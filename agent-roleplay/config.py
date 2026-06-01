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
    # Defaults mirror linaoi-roleplay demo (gpt-4o + nova) — production prompt
    # was tuned against these. ENV overrides still respected (OPENAI_MODEL /
    # OPENAI_TTS_VOICE), so server .env can pin a cheaper model if needed.
    openai_api_key: str
    openai_model: str = "gpt-4o"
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
    )
