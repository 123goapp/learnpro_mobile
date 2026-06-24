"""App Attest session-token (phương án B) — verify pure-fn + route monitor/enforce.

The backend issues a short-lived HS256 `attest_session_token` (scope='attest')
after one assertion check; the service verifies it LOCALLY (no backend hop) and,
when ATTEST_ENFORCE=true, blocks requests lacking a valid one. Secret unset ⇒
feature is a no-op (fail-open). Token signed with a SEPARATE secret from the
RS256 auth key, and must carry scope='attest' + a sub matching the user JWT.
"""

from __future__ import annotations

import datetime as _dt

import jwt as _jwt

from app.attest import ATTEST_SESSION_HEADER, verify_attest_session
from tests.conftest import make_token

ROUTE = "/now/v1/ai-proxy/text-to-speech"
SECRET = "attest-test-secret"


def _attest_token(sub: str = "user-123", *, secret: str = SECRET,
                  scope: str = "attest", expired: bool = False) -> str:
    now = _dt.datetime.now(tz=_dt.timezone.utc)
    exp = now - _dt.timedelta(minutes=1) if expired else now + _dt.timedelta(hours=1)
    return _jwt.encode({"sub": sub, "scope": scope, "exp": exp}, secret, algorithm="HS256")


def _body(content: str = "Hello world") -> dict:
    return {"content": content, "voice": "alloy", "instructions": "", "stream": False, "type": "openai"}


# ---------- pure function ----------

def test_valid_token_passes():
    ok, reason = verify_attest_session(_attest_token("u1"), "u1", SECRET)
    assert ok and reason == ""


def test_no_secret_is_not_configured():
    ok, reason = verify_attest_session(_attest_token(), "u1", "")
    assert not ok and reason == "ATTEST_NOT_CONFIGURED"


def test_missing_token():
    ok, reason = verify_attest_session(None, "u1", SECRET)
    assert not ok and reason == "MISSING_ATTEST_SESSION"


def test_expired_token():
    ok, reason = verify_attest_session(_attest_token("u1", expired=True), "u1", SECRET)
    assert not ok and reason == "ATTEST_SESSION_EXPIRED"


def test_wrong_secret_invalid():
    ok, reason = verify_attest_session(_attest_token("u1", secret="other-secret"), "u1", SECRET)
    assert not ok and reason == "ATTEST_SESSION_INVALID"


def test_wrong_scope_rejected():
    ok, reason = verify_attest_session(_attest_token("u1", scope="login"), "u1", SECRET)
    assert not ok and reason == "ATTEST_WRONG_SCOPE"


def test_sub_mismatch_rejected():
    ok, reason = verify_attest_session(_attest_token("u1"), "u2", SECRET)
    assert not ok and reason == "ATTEST_SUB_MISMATCH"


# ---------- route monitor vs enforce ----------

def test_monitor_does_not_block_when_missing(make_client, rsa_keys):
    client, _ = make_client(attest_session_secret=SECRET, attest_enforce=False)
    token = make_token(rsa_keys, sub="user-123")
    r = client.post(ROUTE, json=_body(), headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200  # monitor: no attest header → still synthesizes
    assert r.headers["content-type"].startswith("audio/")


def test_enforce_blocks_when_missing(make_client, rsa_keys):
    client, _ = make_client(attest_session_secret=SECRET, attest_enforce=True)
    token = make_token(rsa_keys, sub="user-123")
    r = client.post(ROUTE, json=_body(), headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401  # enforce: missing attest → blocked


def test_enforce_allows_valid_matching_attest(make_client, rsa_keys):
    client, _ = make_client(attest_session_secret=SECRET, attest_enforce=True)
    token = make_token(rsa_keys, sub="user-123")
    attest = _attest_token("user-123")
    r = client.post(ROUTE, json=_body(), headers={
        "Authorization": f"Bearer {token}", ATTEST_SESSION_HEADER: attest,
    })
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("audio/")


def test_enforce_blocks_attest_for_other_user(make_client, rsa_keys):
    client, _ = make_client(attest_session_secret=SECRET, attest_enforce=True)
    token = make_token(rsa_keys, sub="user-123")
    attest = _attest_token("someone-else")
    r = client.post(ROUTE, json=_body(), headers={
        "Authorization": f"Bearer {token}", ATTEST_SESSION_HEADER: attest,
    })
    assert r.status_code == 401  # sub mismatch → blocked


def test_secret_unset_is_noop_even_with_enforce(make_client, rsa_keys):
    client, _ = make_client(attest_enforce=True)  # no secret → skip entirely
    token = make_token(rsa_keys, sub="user-123")
    r = client.post(ROUTE, json=_body(), headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200
