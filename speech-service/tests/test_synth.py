"""Unit tests for the synthesis wrapper (bytes extraction + instructions gate)."""

from __future__ import annotations

import asyncio
from typing import Any

import pytest

from app.synth import synthesize, _supports_instructions


class _Speech:
    def __init__(self, ret: Any) -> None:
        self.ret = ret
        self.calls: list[dict] = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        return self.ret


class _Client:
    def __init__(self, ret: Any) -> None:
        self.audio = type("A", (), {})()
        self.audio.speech = _Speech(ret)


def _run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


def test_supports_instructions_only_for_4o_family():
    assert _supports_instructions("gpt-4o-mini-tts")
    assert not _supports_instructions("tts-1")
    assert not _supports_instructions("tts-1-hd")


def test_extracts_content_attribute():
    client = _Client(type("R", (), {"content": b"AUDIO"})())
    out = _run(synthesize(
        client, model="gpt-4o-mini-tts", voice="alloy", text="hi",
        instructions="cheerful", response_format="mp3", timeout=5,
    ))
    assert out == b"AUDIO"
    assert client.audio.speech.calls[0]["instructions"] == "cheerful"


def test_extracts_raw_bytes_return():
    client = _Client(b"RAW")
    out = _run(synthesize(
        client, model="gpt-4o-mini-tts", voice="alloy", text="hi",
        instructions="", response_format="mp3", timeout=5,
    ))
    assert out == b"RAW"
    # No instructions key when instructions is empty.
    assert "instructions" not in client.audio.speech.calls[0]


def test_drops_instructions_for_tts1():
    client = _Client(b"RAW")
    _run(synthesize(
        client, model="tts-1", voice="alloy", text="hi",
        instructions="cheerful", response_format="mp3", timeout=5,
    ))
    assert "instructions" not in client.audio.speech.calls[0]


def test_raises_on_unknown_shape():
    client = _Client(type("R", (), {})())  # no content/read
    with pytest.raises(RuntimeError):
        _run(synthesize(
            client, model="gpt-4o-mini-tts", voice="alloy", text="hi",
            instructions="", response_format="mp3", timeout=5,
        ))
