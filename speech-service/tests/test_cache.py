"""Tests for the Redis-backed audio cache + the route's cache short-circuit."""

from __future__ import annotations

import asyncio

from app.cache import AudioCache
from conftest import make_token

PATH = "/now/v1/ai-proxy/text-to-speech"


class FakeRedis:
    """Minimal async redis stub (get/set) with optional failure injection."""

    def __init__(self, fail: bool = False) -> None:
        self.store: dict[str, str] = {}
        self.fail = fail

    async def get(self, key):
        if self.fail:
            raise RuntimeError("redis down")
        return self.store.get(key)

    async def set(self, key, value, ex=None):
        if self.fail:
            raise RuntimeError("redis down")
        self.store[key] = value


def _run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def test_roundtrip_bytes():
    cache = AudioCache(FakeRedis(), "gpt-4o-mini-tts", 60)
    _run(cache.set("hello", "alloy", "mp3", "cheerful", b"\x00\x01AUDIO"))
    got = _run(cache.get("hello", "alloy", "mp3", "cheerful"))
    assert got == b"\x00\x01AUDIO"


def test_key_varies_by_voice_and_instructions():
    cache = AudioCache(FakeRedis(), "gpt-4o-mini-tts", 60)
    _run(cache.set("hi", "alloy", "mp3", "cheerful", b"A"))
    # Different voice → miss.
    assert _run(cache.get("hi", "nova", "mp3", "cheerful")) is None
    # Different instructions → miss.
    assert _run(cache.get("hi", "alloy", "mp3", "serious")) is None


def test_redis_error_degrades_to_miss():
    cache = AudioCache(FakeRedis(fail=True), "gpt-4o-mini-tts", 60)
    _run(cache.set("hi", "alloy", "mp3", "", b"A"))  # swallowed
    assert _run(cache.get("hi", "alloy", "mp3", "")) is None


def test_route_serves_cache_hit_without_synthesis(make_client, rsa_keys):
    client, app = make_client()
    fake = FakeRedis()
    app.state.cache = AudioCache(fake, "gpt-4o-mini-tts", 60)

    hdr = {"Authorization": f"Bearer {make_token(rsa_keys)}"}
    body = {"content": "Repeat me", "voice": "alloy",
            "instructions": "Speak in a cheerful tone", "stream": False, "type": "openai"}

    # 1st call → synthesizes + stores.
    r1 = client.post(PATH, json=body, headers=hdr)
    assert r1.status_code == 200
    assert len(app.state.openai.audio.speech.calls) == 1

    # 2nd identical call → served from cache, no new synthesis.
    r2 = client.post(PATH, json=body, headers=hdr)
    assert r2.status_code == 200
    assert r2.content == r1.content
    assert len(app.state.openai.audio.speech.calls) == 1
