"""Behavioral tests for `tts_probe.elevenlabs_voice_healthy` — pure httpx, no
livekit deps (mirrors stt_hallucination/tool_call_sanitizer test style).

2026-06-16: probe GET /v1/voices/{id} với header xi-api-key. Chỉ HTTP 200 =
healthy. Key chết (401), voice không tồn tại (404), lỗi mạng/timeout → False
(caller rớt OpenAI cả phiên). Thiếu key/voice → False, KHÔNG gọi mạng.
"""
import asyncio
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

import tts_probe  # noqa: E402

_ORIG_CLIENT = tts_probe.httpx.AsyncClient


def teardown_function(_):
    tts_probe.httpx.AsyncClient = _ORIG_CLIENT


class _FakeResp:
    def __init__(self, status_code):
        self.status_code = status_code


class _FakeClient:
    """Async-context-manager stand-in cho httpx.AsyncClient; ghi lại request."""

    last: dict = {}

    def __init__(self, *, status=None, exc=None, timeout=None):
        self._status = status
        self._exc = exc
        type(self).last = {"timeout": timeout}

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def get(self, url, headers=None):
        type(self).last["url"] = url
        type(self).last["headers"] = headers or {}
        if self._exc is not None:
            raise self._exc
        return _FakeResp(self._status)


def _install(status=None, exc=None):
    def factory(*_args, **kwargs):
        return _FakeClient(status=status, exc=exc, timeout=kwargs.get("timeout"))

    tts_probe.httpx.AsyncClient = factory


def _explode_client(*_a, **_k):
    raise AssertionError("must NOT hit the network")


def _run(coro):
    return asyncio.run(coro)


def test_healthy_when_voice_returns_200():
    _install(status=200)
    assert _run(tts_probe.elevenlabs_voice_healthy("voiceX", "key123")) is True
    # đúng endpoint voice + header xi-api-key
    assert _FakeClient.last["url"].endswith("/v1/voices/voiceX")
    assert _FakeClient.last["headers"].get("xi-api-key") == "key123"


def test_unhealthy_on_401_dead_key():
    _install(status=401)
    assert _run(tts_probe.elevenlabs_voice_healthy("voiceX", "deadkey")) is False


def test_unhealthy_on_404_voice_not_found():
    _install(status=404)
    assert _run(tts_probe.elevenlabs_voice_healthy("ghost", "key123")) is False


def test_unhealthy_on_network_error():
    _install(exc=RuntimeError("connection reset"))
    assert _run(tts_probe.elevenlabs_voice_healthy("voiceX", "key123")) is False


def test_unhealthy_when_api_key_missing_without_network():
    tts_probe.httpx.AsyncClient = _explode_client
    assert _run(tts_probe.elevenlabs_voice_healthy("voiceX", None)) is False
    assert _run(tts_probe.elevenlabs_voice_healthy("voiceX", "")) is False


def test_unhealthy_when_voice_missing_without_network():
    tts_probe.httpx.AsyncClient = _explode_client
    assert _run(tts_probe.elevenlabs_voice_healthy(None, "key123")) is False
    assert _run(tts_probe.elevenlabs_voice_healthy("", "key123")) is False
