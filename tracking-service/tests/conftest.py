"""Shared fixtures for tracking-service tests.

Throwaway RS256 keypair (same algo/claim shape as the backend: `sub` = userId).
A FakeBuffer records offered rows without a real DB; a FakePool + monkeypatched
db functions exercise the admin read-side without Postgres.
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


class FakeBuffer:
    """Stand-in for IngestBuffer: records offered rows, never touches a DB."""

    def __init__(self, *, full: bool = False) -> None:
        self.rows: list[dict[str, Any]] = []
        self.accepted = 0
        self.dropped = 0
        self.flushed = 0
        self._full = full

    def offer(self, row: dict[str, Any]) -> bool:
        if self._full:
            self.dropped += 1
            return False
        self.rows.append(row)
        self.accepted += 1
        return True


class FakePool:
    """Sentinel pool object — the db.* functions are monkeypatched in tests."""


def build_settings(rsa_keys: dict[str, str], **overrides: Any) -> Settings:
    base = dict(
        database_url="postgresql://test/none",
        jwt_public_key=rsa_keys["public"],
        require_auth=False,
        admin_key="",
        flush_max_rows=200,
        flush_interval_s=2.0,
        queue_max=20000,
    )
    base.update(overrides)
    return Settings(**base)


@pytest.fixture
def make_client(rsa_keys: dict[str, str]):
    """Factory: (**settings_overrides, buffer=?, pool=?) -> (TestClient, app, buffer)."""

    def _make(buffer: FakeBuffer | None = None, pool: Any | None = None, **overrides: Any):
        cfg = build_settings(rsa_keys, **overrides)
        buf = buffer or FakeBuffer()
        app = create_app(cfg, buffer=buf, pool=pool or FakePool())
        return TestClient(app), app, buf

    return _make
