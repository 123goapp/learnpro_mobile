"""Shared audio cache backed by Redis.

A synthesized clip is identical no matter who asks — the same lesson sentence in
the same voice/tone produces the same audio. So the cache key is
`model + voice + format + sha256(instructions + content)` with NO userId: user B
reuses user A's clip and the model is NOT called again. Including `model` /
`voice` / `format` in the key means changing any of them starts a fresh
namespace instead of serving a mismatched clip.

Bytes are stored base64-encoded so the cache works with the same
`decode_responses=True` redis client the translate-service uses. The cache is
best-effort: every method swallows Redis errors and degrades to a miss, so a
Redis outage slows things down (back to calling the model) but never breaks a
request. It is also DISABLED entirely when no Redis host is configured (unit
tests), in which case `AudioCache` is never constructed.
"""

from __future__ import annotations

import base64
import hashlib
import logging
from typing import Any

log = logging.getLogger("speech.cache")


class AudioCache:
    """Thin async wrapper over a redis.asyncio client for audio bytes."""

    def __init__(
        self,
        client: Any,
        model: str,
        ttl_seconds: int,
        prefix: str = "tts",
    ) -> None:
        self._r = client
        self._model = model
        self._ttl = ttl_seconds
        self._prefix = prefix

    def _key(self, text: str, voice: str, fmt: str, instructions: str) -> str:
        h = hashlib.sha256(f"{instructions}\x00{text}".encode("utf-8")).hexdigest()
        return f"{self._prefix}:{self._model}:{voice}:{fmt}:{h}"

    async def get(self, text: str, voice: str, fmt: str, instructions: str) -> bytes | None:
        """Return cached audio bytes, or None on miss / Redis error."""
        try:
            val = await self._r.get(self._key(text, voice, fmt, instructions))
        except Exception as e:  # noqa: BLE001
            log.warning("[cache] get failed — treating as miss: %s", e)
            return None
        if val is None:
            return None
        try:
            raw = val.encode("utf-8") if isinstance(val, str) else val
            return base64.b64decode(raw)
        except Exception as e:  # noqa: BLE001
            log.warning("[cache] decode failed — treating as miss: %s", e)
            return None

    async def set(
        self, text: str, voice: str, fmt: str, instructions: str, data: bytes
    ) -> None:
        """Store audio bytes (base64) with the configured TTL. Errors ignored."""
        if not data:
            return
        try:
            encoded = base64.b64encode(data).decode("ascii")
            await self._r.set(
                self._key(text, voice, fmt, instructions), encoded, ex=self._ttl
            )
        except Exception as e:  # noqa: BLE001
            log.warning("[cache] set failed — skipping cache write: %s", e)
