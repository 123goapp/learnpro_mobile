"""OpenAI text-to-speech synthesis.

Wraps `client.audio.speech.create(...)` and returns the raw audio bytes the iOS
app expects (it writes them to a temp .mp3 and plays via AVPlayer). The
`instructions` tone-steer is only sent when non-empty AND the model supports it
(the gpt-4o-mini-tts family); tts-1/tts-1-hd silently ignore it, so we drop it
there to avoid an API 400.
"""

from __future__ import annotations

import logging
from typing import Any, Callable, Optional

log = logging.getLogger("speech.synth")

# Models that accept the `instructions` parameter (tone steer).
_INSTRUCTION_MODELS = ("gpt-4o-mini-tts", "gpt-4o-audio", "gpt-4o-tts")


def _supports_instructions(model: str) -> bool:
    m = (model or "").lower()
    return any(m.startswith(p) for p in _INSTRUCTION_MODELS)


async def _extract_bytes(resp: Any) -> bytes:
    """Pull the audio bytes out of the OpenAI binary response object.

    The async SDK returns an `HttpxBinaryResponseContent`; `.content` is the
    eager bytes. We also tolerate a `.read()` coroutine / a raw bytes return so
    tests can hand back a plain object.
    """
    if isinstance(resp, (bytes, bytearray)):
        return bytes(resp)
    content = getattr(resp, "content", None)
    if isinstance(content, (bytes, bytearray)):
        return bytes(content)
    read = getattr(resp, "read", None)
    if callable(read):
        data = read()
        if hasattr(data, "__await__"):
            data = await data
        if isinstance(data, (bytes, bytearray)):
            return bytes(data)
    raise RuntimeError("Unexpected TTS response shape (no audio bytes)")


async def synthesize(
    client: Any,
    *,
    model: str,
    voice: str,
    text: str,
    instructions: str,
    response_format: str,
    timeout: float,
    usage_sink: Optional[Callable[[int], None]] = None,
) -> bytes:
    """Synthesize `text` → audio bytes. Raises on failure (caller maps to 502)."""
    kwargs: dict[str, Any] = {
        "model": model,
        "voice": voice,
        "input": text,
        "response_format": response_format,
        "timeout": timeout,
    }
    if instructions and _supports_instructions(model):
        kwargs["instructions"] = instructions

    resp = await client.audio.speech.create(**kwargs)
    audio = await _extract_bytes(resp)
    # Token-usage telemetry (#3) — TTS bills per character; only a real synth
    # (cache-miss) reaches here, so we never over-count cache hits. Best-effort.
    try:
        if usage_sink is not None:
            usage_sink(len(text or ""))
    except Exception:  # noqa: BLE001
        pass
    return audio
