"""Shared fixtures for speech-service tests.

Generates a throwaway RS256 keypair so the auth path can be exercised with the
SAME algorithm/claim shape the backend uses (`sub` = userId, RS256). A fake
async OpenAI client lets us drive synthesis behaviour without network calls — it
mirrors `client.audio.speech.create(...)` returning a binary response object.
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


class FakeBinaryResponse:
    """Stand-in for openai's HttpxBinaryResponseContent — exposes `.content`."""

    def __init__(self, content: bytes) -> None:
        self.content = content


class FakeSpeech:
    def __init__(self, behaviour: Any) -> None:
        self._behaviour = behaviour
        self.calls: list[dict[str, Any]] = []

    async def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        b = self._behaviour
        if isinstance(b, Exception):
            raise b
        out = b(kwargs) if callable(b) else b
        if isinstance(out, (bytes, bytearray)):
            return FakeBinaryResponse(bytes(out))
        return out


class FakeOpenAI:
    """Minimal stand-in for AsyncOpenAI: `.audio.speech.create(...)`."""

    def __init__(self, behaviour: Any) -> None:
        self.audio = type("Audio", (), {})()
        self.audio.speech = FakeSpeech(behaviour)


def build_settings(rsa_keys: dict[str, str], **overrides: Any) -> Settings:
    base = dict(
        openai_api_key="sk-test",
        jwt_public_key=rsa_keys["public"],
        model="gpt-4o-mini-tts",
        require_auth=True,
        rate_limit_requests=120,
        rate_limit_window_seconds=60,
        max_chars=4096,
    )
    base.update(overrides)
    return Settings(**base)


@pytest.fixture
def make_client(rsa_keys: dict[str, str]):
    """Factory: (openai_behaviour, **settings_overrides) -> (TestClient, app)."""

    def _make(behaviour: Any = None, **overrides: Any):
        cfg = build_settings(rsa_keys, **overrides)
        app = create_app(cfg)
        # Default behaviour returns deterministic fake mp3 bytes whose content
        # encodes the synthesized text so tests can assert what was sent.
        if behaviour is None:
            def _echo(kwargs: dict[str, Any]) -> bytes:
                return b"ID3" + kwargs["input"].encode("utf-8")

            behaviour = _echo
        app.state.openai = FakeOpenAI(behaviour)
        return TestClient(app), app

    return _make
