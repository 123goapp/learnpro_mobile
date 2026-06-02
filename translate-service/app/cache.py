"""Shared translation cache backed by Redis.

A translation is identical no matter who asks — "Hello" → "Xin chào" is the
same for every user. So the cache key is `model + src + tgt + sha1(text)` with
NO userId: user B reuses user A's result and the model is NOT called again.
Including `model` in the key means switching models (e.g. gpt-4o-mini →
gpt-4.1-nano) starts a fresh namespace instead of serving stale translations.

The cache is best-effort: every method swallows Redis errors and degrades to a
miss, so a Redis outage slows things down (back to calling the model) but never
breaks a request. The cache is also DISABLED entirely when no Redis host is
configured (unit tests), in which case `TranslationCache` is never constructed.
"""

from __future__ import annotations

import hashlib
import logging
from typing import Any

log = logging.getLogger("translate.cache")


class TranslationCache:
    """Thin async wrapper over a redis.asyncio client with mget/pipeline."""

    def __init__(self, client: Any, model: str, ttl_seconds: int, prefix: str = "tr") -> None:
        self._r = client
        self._model = model
        self._ttl = ttl_seconds
        self._prefix = prefix

    def _key(self, text: str, src: str, tgt: str) -> str:
        h = hashlib.sha1(text.encode("utf-8")).hexdigest()
        return f"{self._prefix}:{self._model}:{(src or '').lower()}:{(tgt or '').lower()}:{h}"

    async def get_many(self, texts: list[str], src: str, tgt: str) -> dict[str, str]:
        """Return {text: translation} for the texts that are cached (a subset).

        Deduplicates keys; a Redis error returns {} (treat all as misses).
        """
        if not texts:
            return {}
        uniq = list(dict.fromkeys(texts))  # preserve order, drop dups
        keys = [self._key(t, src, tgt) for t in uniq]
        try:
            values = await self._r.mget(keys)
        except Exception as e:  # noqa: BLE001
            log.warning("[cache] mget failed — treating as miss: %s", e)
            return {}
        out: dict[str, str] = {}
        for text, val in zip(uniq, values):
            if val is None:
                continue
            out[text] = val.decode("utf-8") if isinstance(val, (bytes, bytearray)) else val
        return out

    async def set_many(self, mapping: dict[str, str], src: str, tgt: str) -> None:
        """Store {text: translation} with the configured TTL. Errors are ignored."""
        if not mapping:
            return
        try:
            pipe = self._r.pipeline()
            for text, translation in mapping.items():
                pipe.set(self._key(text, src, tgt), translation, ex=self._ttl)
            await pipe.execute()
        except Exception as e:  # noqa: BLE001
            log.warning("[cache] set_many failed — skipping cache write: %s", e)
