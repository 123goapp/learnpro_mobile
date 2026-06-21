"""Token-usage telemetry for translate-service (HANDOFF v3 #2).

Pins: translate_batch surfaces the model usage to a sink ONLY on a real
(non-empty, cache-miss) model call; the helper POSTs to the backend internal
endpoint with X-Internal-Key and is a no-op when unconfigured.
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from app.translator import translate_batch

APP = Path(__file__).resolve().parent.parent / "app"


class _Usage:
    def __init__(self, p: int, c: int) -> None:
        self.prompt_tokens = p
        self.completion_tokens = c


class _Resp:
    def __init__(self, content: str, usage: _Usage) -> None:
        self.choices = [type("Ch", (), {"message": type("M", (), {"content": content})})]
        self.usage = usage


class _Completions:
    def __init__(self, resp: _Resp) -> None:
        self._resp = resp

    async def create(self, **kwargs):  # noqa: ANN003
        return self._resp


class _FakeClient:
    def __init__(self, content: str, usage: _Usage) -> None:
        self.chat = type("C", (), {"completions": _Completions(_Resp(content, usage))})


def test_translate_batch_reports_usage_on_model_call():
    captured: dict[str, int] = {}

    def sink(pt: int, ct: int) -> None:
        captured["pt"] = pt
        captured["ct"] = ct

    client = _FakeClient('{"translations": ["xin chào"]}', _Usage(11, 7))
    out = asyncio.run(
        translate_batch(client, "gpt-4.1-mini", ["hello"], "en", "vi", usage_sink=sink)
    )
    assert out == ["xin chào"]
    assert captured == {"pt": 11, "ct": 7}


def test_no_usage_when_all_inputs_empty():
    called = {"n": 0}

    def sink(pt: int, ct: int) -> None:
        called["n"] += 1

    client = _FakeClient('{"translations": []}', _Usage(1, 1))
    out = asyncio.run(
        translate_batch(client, "gpt-4.1-mini", ["", "   "], "en", "vi", usage_sink=sink)
    )
    assert out == ["", ""]
    assert called["n"] == 0  # no model call → no usage recorded


def test_token_usage_helper_posts_to_internal_endpoint():
    src = (APP / "token_usage.py").read_text(encoding="utf-8")
    assert "/learn-pro/v1/internal/token-usage" in src
    assert "X-Internal-Key" in src
    assert "internal_agent_key" in src
    assert "if not url or not key" in src  # no-op when unconfigured


def test_main_wires_translate_feature():
    src = (APP / "main.py").read_text(encoding="utf-8")
    assert "usage_sink=_usage_sink" in src
    assert '"feature": "translate"' in src
    assert '"kind": "llm"' in src
