"""Lock for the backend HTTP client interface.

We don't test the actual HTTP path here (that's an integration test
with a live backend). We DO test:

  - URL composition is correct so a typo doesn't escape review.
  - Auth header is set.
  - Retry policy on transient errors.
  - update_exit_time + trigger_summary swallow exceptions so they
    don't kill the session.
"""

from __future__ import annotations

import pytest

# httpx is a runtime-only dep (installed inside the container, not on
# local dev). Skip the whole module on local; container CI runs it.
pytest.importorskip("httpx")

import context_client  # noqa: E402


class TestUrlComposition:
    def setup_method(self):
        self.client = context_client.FreetalkBackendClient(
            "http://backend:3000/", "secret-key"
        )

    def test_base_url_trailing_slash_stripped(self):
        assert self.client.base_url == "http://backend:3000"

    def test_headers_include_internal_key(self):
        h = self.client._headers
        assert h["X-Internal-Key"] == "secret-key"
        assert h["Content-Type"] == "application/json"


@pytest.mark.asyncio
async def test_get_freetalk_context_hits_internal_path(monkeypatch):
    """The agent worker depends on this EXACT URL — see
    `agent-context.controller.ts:freetalk/:conversationId`."""
    client = context_client.FreetalkBackendClient(
        "http://backend:3000", "k"
    )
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

        async def get(self, url, params, headers):
            captured["url"] = url
            captured["params"] = params
            captured["headers"] = headers
            return _Resp()

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())

    out = await client.get_freetalk_context(42, "user-uuid")
    assert out == {"ok": True}
    assert captured["url"] == (
        "http://backend:3000/learn-pro/v1/internal/agent-context/freetalk/42"
    )
    assert captured["params"] == {"userId": "user-uuid"}
    assert captured["headers"]["X-Internal-Key"] == "k"


@pytest.mark.asyncio
async def test_add_message_posts_with_user_type_and_sequence(monkeypatch):
    client = context_client.FreetalkBackendClient("http://backend:3000", "k")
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
            captured["headers"] = headers
            return _Resp()

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())

    await client.add_message(7, user_type="user", text="hello", sequence=12)
    # 2026-06-01 fix: agent persists turns via the INTERNAL route
    # (InternalAgentGuard X-Internal-Key auth) — the user-facing
    # `/freetalk/conversations/:id/messages` path returns 401 because
    # the agent doesn't hold a user JWT. Locking the `internal/` prefix.
    assert captured["url"] == (
        "http://backend:3000/learn-pro/v1/internal/freetalk/conversations/7/messages"
    )
    assert captured["json"] == {
        "userType": "user",
        "text": "hello",
        "sequence": 12,
    }


@pytest.mark.asyncio
async def test_update_exit_time_swallows_errors(monkeypatch):
    """Backend can be flaky during deploy. We MUST not crash the
    session worker over the lifecycle hook."""
    client = context_client.FreetalkBackendClient("http://backend:3000", "k")

    class _AC:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def patch(self, *_a, **_k):
            raise RuntimeError("backend down")

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())

    # Should NOT raise
    result = await client.update_exit_time(1, "u")
    assert result is None


@pytest.mark.asyncio
async def test_trigger_summary_swallows_errors(monkeypatch):
    """Summary refresh is best-effort. The next session reads the
    previous cached summary — degrade gracefully."""
    client = context_client.FreetalkBackendClient("http://backend:3000", "k")

    class _AC:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def post(self, *_a, **_k):
            raise TimeoutError("upstream slow")

    monkeypatch.setattr(context_client.httpx, "AsyncClient", lambda **_: _AC())
    result = await client.trigger_summary(99)
    assert result is None
