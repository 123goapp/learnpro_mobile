"""Environment configuration for the LiveTranslate Python LiveKit agent.

Mirrors agent-freetalk/config.py conventions (required-env helper, ENV
overridable knobs) but for the one-directional live-interpreter pipeline:

    Mic → Silero VAD → whisper-1 STT → gpt-4o-mini (stream translate)
        → gpt-4o-mini-tts → Speaker

Models are pinned to the demo stack (LiveTranslate_Livekit/agent.py) which
was chosen for stable, sentence-complete translation at low cost. All three
are ENV-overridable so a deployment can retune without a rebuild.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class TranslateConfig:
    # LiveKit (Server A self-hosted for translate — same creds the backend
    # signs the translate token + dispatch with).
    livekit_url: str
    livekit_api_key: str
    livekit_api_secret: str

    # OpenAI
    openai_api_key: str
    # STT: whisper-1 — batch, accurate, supports `language` pin. Batch (commit
    # on end-of-utterance) is a FEATURE for translation: we translate complete
    # sentences, not jumpy partials.
    stt_model: str = "whisper-1"
    # LLM: gpt-4.1-mini (2026-06-16, was gpt-4o-mini) — fast token streaming;
    # translation is short so cost is negligible (~$0.01/h of talk).
    llm_model: str = "gpt-4.1-mini"
    # TTS: gpt-4o-mini-tts (natural voice). This model takes pace via
    # `instructions`, not a `speed` param.
    tts_model: str = "gpt-4o-mini-tts"
    tts_voice: str = "nova"
    tts_instructions: str = "Speak quickly, clearly, and naturally at a fast pace."

    # Default languages if the dispatch/participant metadata omits them.
    default_src_lang: str = "en"
    default_tgt_lang: str = "vi"

    # Backend internal endpoint — persist each turn (source + translation) to
    # progress_freetalk under a TRANSLATE FreetalkHistory. Same auth pattern
    # as the other agents: `X-Internal-Key: $INTERNAL_AGENT_KEY`.
    backend_base_url: str = "http://backend:3000"
    internal_agent_key: str = ""

    # Pipeline tuning (ported from demo).
    max_tts_backlog: int = 4


def load_config() -> TranslateConfig:
    def req(k: str) -> str:
        v = os.environ.get(k)
        if not v:
            raise RuntimeError(f"Required env var missing: {k}")
        return v

    return TranslateConfig(
        livekit_url=req("LIVEKIT_URL"),
        livekit_api_key=req("LIVEKIT_API_KEY"),
        livekit_api_secret=req("LIVEKIT_API_SECRET"),
        openai_api_key=req("OPENAI_API_KEY"),
        stt_model=os.environ.get("TRANSLATE_STT_MODEL", "whisper-1"),
        llm_model=os.environ.get("TRANSLATE_LLM_MODEL", "gpt-4.1-mini"),
        tts_model=os.environ.get("TRANSLATE_TTS_MODEL", "gpt-4o-mini-tts"),
        tts_voice=os.environ.get("OPENAI_TTS_VOICE", "nova"),
        default_src_lang=os.environ.get("TRANSLATE_DEFAULT_SRC", "en"),
        default_tgt_lang=os.environ.get("TRANSLATE_DEFAULT_TGT", "vi"),
        backend_base_url=os.environ.get("BACKEND_BASE_URL", "http://backend:3000"),
        internal_agent_key=req("INTERNAL_AGENT_KEY"),
        max_tts_backlog=int(os.environ.get("TRANSLATE_MAX_TTS_BACKLOG", "4")),
    )
