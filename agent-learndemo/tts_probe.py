"""ElevenLabs key/voice health probe — pure httpx, no livekit deps so it can be
unit-tested without the agent plugin stack (mirrors stt_hallucination.py /
tool_call_sanitizer.py).

2026-06-16: an ElevenLabs key can die outright (401) or a voice can disappear
(404). The livekit ``FallbackAdapter`` only rides out INTERMITTENT synth errors
(e.g. quota hit mid-session) — a 100%-dead key makes it retry ElevenLabs FIRST
on every turn (kickoff churn → ``process exiting`` → STT "no voice"). So probe
the key+voice ONCE at session start; if it isn't healthy the caller skips
ElevenLabs entirely and uses OpenAI for the WHOLE session (no per-turn churn).
The FallbackAdapter is still kept when the probe passes, to cover mid-session
intermittent failures.
"""

from __future__ import annotations

import logging
import os

import httpx

log = logging.getLogger("agent.tts")

ELEVENLABS_API_BASE = "https://api.elevenlabs.io/v1"
_DEFAULT_TIMEOUT_S = 4.0


def _probe_timeout() -> float:
    """Probe timeout in seconds (env ELEVENLABS_PROBE_TIMEOUT_S, default 4.0)."""
    try:
        return float(os.environ.get("ELEVENLABS_PROBE_TIMEOUT_S", _DEFAULT_TIMEOUT_S))
    except (TypeError, ValueError):
        return _DEFAULT_TIMEOUT_S


async def elevenlabs_voice_healthy(
    voice_id: str | None,
    api_key: str | None,
    timeout: float | None = None,
) -> bool:
    """Return True only when ``GET /v1/voices/{voice_id}`` answers HTTP 200.

    A dead key (401), missing voice (404), billing/quota block, or any
    network/timeout error → False (treat as unhealthy → caller falls back to
    OpenAI for the whole session). Never raises.
    """
    if not api_key or not voice_id:
        return False
    url = f"{ELEVENLABS_API_BASE}/voices/{voice_id}"
    try:
        async with httpx.AsyncClient(timeout=timeout or _probe_timeout()) as client:
            resp = await client.get(url, headers={"xi-api-key": api_key})
        if resp.status_code == 200:
            return True
        log.warning(
            "[TTS] ElevenLabs probe voice=%s → HTTP %s (unhealthy)",
            voice_id,
            resp.status_code,
        )
        return False
    except Exception as e:  # noqa: BLE001
        log.warning(
            "[TTS] ElevenLabs probe voice=%s failed (%s) → unhealthy", voice_id, e
        )
        return False
