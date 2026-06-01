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
    openai_model: str = "gpt-4o"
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

    # Far-field / background-voice rejection (2026-06-01 hardening, ported
    # from agent-learnpath / agent-roleplay). Under use_realtime=True the
    # OpenAI Realtime server VAD — not agent-side Silero — decides what gets
    # committed, so these knobs gate distant/quiet human speech.
    #   near_field tells the model the mic is held close to the mouth so it
    #   suppresses far-away speakers (the self-hosted stand-in for Cloud BVC).
    #   vad_threshold raises the server VAD gate (0.5 default) so quiet/far
    #   speech isn't committed; vad_silence_ms is the end-of-turn pause.
    stt_noise_reduction: str = "near_field"
    stt_vad_threshold: float = 0.8
    stt_vad_silence_ms: int = 600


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
        openai_model=os.environ.get("OPENAI_MODEL", "gpt-4o"),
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
        stt_vad_threshold=float(os.environ.get("STT_VAD_THRESHOLD", "0.8")),
        stt_vad_silence_ms=int(os.environ.get("STT_VAD_SILENCE_MS", "600")),
    )
