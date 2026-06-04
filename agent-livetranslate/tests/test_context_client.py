"""Behavioural lock for the LiveTranslate backend HTTP client.

Mirrors `agent-freetalk/tests/test_context_client.py`. We don't hit a real
backend here; we DO test:

  - URL composition + auth header for the new `trigger_summary_initial`
    (typos must not escape review — it MUST hit the shared type-agnostic
    internal Freetalk route so the placeholder name gets an LLM content title).
  - `userId` is passed so the backend can resolve the user's native language.
  - Failures are swallowed (best-effort) — a title hiccup must never crash
    the live interpreter pipeline.
  - `add_message` still posts to the shared internal route (regression guard
    on the persistence path the title generation depends on).
"""

from __future__ import annotations

import pytest

# httpx is a runtime-only dep (installed inside the container, not on local
# dev). Skip the whole module when it's absent; container CI runs it.
pytest.importorskip("httpx")

import context_client  # noqa: E402


class TestUrlComposition:
    def setup_method(self):
        self.client = context_client.TranslateBackendClient(
            "http://backend:3000/", "secret-key"
        )

    def test_base_url_trailing_slash_stripped(self):
        assert self.client.base_url == "http://backend:3000"

    def test_headers_include_internal_key(self):
        h = self.client._headers
        assert h["X-Internal-Key"] == "secret-key"
        assert h["Content-Type"] == "application/json"


@pytest.mark.asyncio
async def test_trigger_summary_initial_hits_shared_route_with_userid(monkeypatch):
    """summary-initial must POST to the SAME internal Freetalk route Freetalk
    uses (type-agnostic), carrying userId so the backend titles in the user's
    native language — this is what replaces 'Phiên dịch HH:mm DD/MM'."""
    client = context_client.TranslateBackendClient("http://backend:3000", "k")
    captured = {}

    class _Resp:
        def raise_for_status(self):  # noqa: D401
            pass

        def json(self):
            return {"success": True, "data": {"name": "Du lịch Đà Lạt", "icon": "🏔️"}}

    class _AC:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, params, headers):
            captured["url"] = url
            captured["params"] = params
            captured["headers"] = headers
            return _Resp()

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())

    out = await client.trigger_summary_initial(42, "user-uuid")
    assert out["success"] is True
    assert captured["url"] == (
        "http://backend:3000/learn-pro/v1/internal/freetalk/conversations/42/summary-initial"
    )
    assert captured["params"] == {"userId": "user-uuid"}
    assert captured["headers"]["X-Internal-Key"] == "k"


@pytest.mark.asyncio
async def test_trigger_summary_initial_swallows_errors(monkeypatch):
    """A title-generation hiccup (backend slow/down) must NEVER crash the live
    interpreter — best-effort, returns None on failure."""
    client = context_client.TranslateBackendClient("http://backend:3000", "k")

    class _AC:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, *_a, **_k):
            raise TimeoutError("upstream slow")

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())

    result = await client.trigger_summary_initial(99, "u")
    assert result is None


@pytest.mark.asyncio
async def test_trigger_summary_initial_noop_without_conversation(monkeypatch):
    """No conversation id → don't POST junk to the backend."""
    client = context_client.TranslateBackendClient("http://backend:3000", "k")
    called = {"hit": False}

    class _AC:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, *_a, **_k):
            called["hit"] = True
            raise AssertionError("should not POST when conversation_id is 0")

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())

    result = await client.trigger_summary_initial(0, "u")
    assert result is None
    assert called["hit"] is False


@pytest.mark.asyncio
async def test_add_message_posts_to_internal_route(monkeypatch):
    """Regression guard on the persistence path the title generation reads
    from: turns persist via the INTERNAL Freetalk route (X-Internal-Key)."""
    client = context_client.TranslateBackendClient("http://backend:3000", "k")
    captured = {}

    class _Resp:
        def raise_for_status(self):  # noqa: D401
            pass

        def json(self):
            return {"ok": True}

    class _AC:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, url, json, headers):
            captured["url"] = url
            captured["json"] = json
            return _Resp()

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())

    await client.add_message(7, user_type="user", text="hello", sequence=1)
    assert captured["url"] == (
        "http://backend:3000/learn-pro/v1/internal/freetalk/conversations/7/messages"
    )
    assert captured["json"] == {"userType": "user", "text": "hello", "sequence": 1}
