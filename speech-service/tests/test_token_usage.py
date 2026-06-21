"""Token-usage telemetry for speech-service (HANDOFF v3 #3).

Pins: usage is recorded INSIDE synth (only a cache-miss reaches synth → cache
hits never counted), with ttsCharacters = len(input text); the helper POSTs to
the backend internal endpoint and is a no-op when unconfigured.
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from app.synth import synthesize

APP = Path(__file__).resolve().parent.parent / "app"


class _Resp:
    content = b"AUDIODATA"


class _Speech:
    async def create(self, **kwargs):  # noqa: ANN003
        return _Resp()


class _FakeClient:
    def __init__(self) -> None:
        self.audio = type("A", (), {"speech": _Speech()})


def test_synth_reports_char_count_to_sink():
    captured: dict[str, int] = {}

    def sink(n: int) -> None:
        captured["n"] = n

    audio = asyncio.run(
        synthesize(
            _FakeClient(),
            model="gpt-4o-mini-tts",
            voice="alloy",
            text="hello world",
            instructions="",
            response_format="mp3",
            timeout=10.0,
            usage_sink=sink,
        )
    )
    assert audio == b"AUDIODATA"
    assert captured["n"] == len("hello world")


def test_synth_without_sink_still_works():
    audio = asyncio.run(
        synthesize(
            _FakeClient(),
            model="gpt-4o-mini-tts",
            voice="alloy",
            text="hi",
            instructions="",
            response_format="mp3",
            timeout=10.0,
        )
    )
    assert audio == b"AUDIODATA"


def test_instrumented_at_synth_not_route():
    synth_src = (APP / "synth.py").read_text(encoding="utf-8")
    assert "usage_sink(len(text" in synth_src  # counted at synth = cache-miss only
    main_src = (APP / "main.py").read_text(encoding="utf-8")
    assert "usage_sink=_usage_sink" in main_src
    assert '"feature": "speech"' in main_src
    assert '"kind": "tts"' in main_src


def test_token_usage_helper_posts_to_internal_endpoint():
    src = (APP / "token_usage.py").read_text(encoding="utf-8")
    assert "/learn-pro/v1/internal/token-usage" in src
    assert "X-Internal-Key" in src
    assert "if not url or not key" in src
