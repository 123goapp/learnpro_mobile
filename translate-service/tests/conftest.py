"""Shared fixtures for translate-service tests.

Generates a throwaway RS256 keypair so the auth path can be exercised with the
SAME algorithm/claim shape the backend uses (`sub` = userId, RS256). A fake
async OpenAI client lets us drive translator behaviour without network calls.
"""

from __future__ import annotations

import datetime as _dt
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture(scope="session")
def rsa_keys() -> dict[str, str]:
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv_pem = key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    pub_pem = key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    ).decode("utf-8")
    return {"private": priv_pem, "public": pub_pem}


def make_token(rsa_keys: dict[str, str], sub: str = "user-123", *, expired: bool = False) -> str:
    now = _dt.datetime.now(tz=_dt.timezone.utc)
    exp = now - _dt.timedelta(hours=1) if expired else now + _dt.timedelta(days=7)
    payload = {"sub": sub, "sessionId": "sess-1", "deviceCategory": "ios", "exp": exp}
    return jwt.encode(payload, rsa_keys["private"], algorithm="RS256")


class FakeChoice:
    def __init__(self, content: str) -> None:
        self.message = type("M", (), {"content": content})()


class FakeCompletions:
    def __init__(self, behaviour: Any) -> None:
        self._behaviour = behaviour
        self.calls: list[dict[str, Any]] = []

    async def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        b = self._behaviour
        if isinstance(b, Exception):
            raise b
        content = b(kwargs) if callable(b) else b
        return type("Resp", (), {"choices": [FakeChoice(content)]})()


class FakeOpenAI:
    """Minimal stand-in for AsyncOpenAI: `.chat.completions.create(...)`."""

    def __init__(self, behaviour: Any) -> None:
        self.chat = type("Chat", (), {})()
        self.chat.completions = FakeCompletions(behaviour)


def build_settings(rsa_keys: dict[str, str], **overrides: Any) -> Settings:
    base = dict(
        openai_api_key="sk-test",
        jwt_public_key=rsa_keys["public"],
        model="gpt-4o-mini",
        require_auth=True,
        rate_limit_requests=60,
        rate_limit_window_seconds=60,
        max_batch_items=100,
        max_total_chars=20000,
    )
    base.update(overrides)
    return Settings(**base)


@pytest.fixture
def make_client(rsa_keys: dict[str, str]):
    """Factory: (openai_behaviour, **settings_overrides) -> (TestClient, app)."""

    def _make(behaviour: Any = None, **overrides: Any):
        cfg = build_settings(rsa_keys, **overrides)
        app = create_app(cfg)
        # Default echo behaviour returns a strict-JSON translations array that
        # upper-cases each input so we can assert ordering/mapping.
        if behaviour is None:
            import json as _json

            def _echo(kwargs: dict[str, Any]) -> str:
                user_msg = kwargs["messages"][1]["content"]
                inputs = _json.loads(user_msg)["inputs"]
                return _json.dumps({"translations": [t.upper() for t in inputs]})

            behaviour = _echo
        app.state.openai = FakeOpenAI(behaviour)
        return TestClient(app), app

    return _make
