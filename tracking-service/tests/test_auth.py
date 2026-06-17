"""Auth on the ingest route.

Default (TRACKING_REQUIRE_AUTH=false): best-effort — a valid token captures the
userId, anything else still yields 200 with a null userId (no 401-spam).
When require_auth=true: missing/invalid/expired → 401.
"""

from __future__ import annotations

from tests.conftest import make_token

INGEST = "/learn-pro/v1/tracking-server/tracking-api"
BODY = {"eventName": "x", "service": "Backend", "value": 1.0, "method": "", "paymentStatus": "FREE"}


def test_optional_valid_token_captures_user_id(make_client, rsa_keys):
    client, _app, buf = make_client()
    tok = make_token(rsa_keys, sub="user-abc")
    r = client.post(INGEST, json=BODY, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 200
    assert buf.rows[0]["user_id"] == "user-abc"


def test_optional_missing_token_still_200_null_user(make_client):
    client, _app, buf = make_client()
    r = client.post(INGEST, json=BODY)
    assert r.status_code == 200
    assert buf.rows[0]["user_id"] is None


def test_optional_expired_token_still_200_null_user(make_client, rsa_keys):
    client, _app, buf = make_client()
    tok = make_token(rsa_keys, sub="user-abc", expired=True)
    r = client.post(INGEST, json=BODY, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 200
    assert buf.rows[0]["user_id"] is None


def test_optional_garbage_token_still_200_null_user(make_client):
    client, _app, buf = make_client()
    r = client.post(INGEST, json=BODY, headers={"Authorization": "Bearer not.a.jwt"})
    assert r.status_code == 200
    assert buf.rows[0]["user_id"] is None


def test_require_auth_rejects_missing_token(make_client):
    client, _app, buf = make_client(require_auth=True)
    r = client.post(INGEST, json=BODY)
    assert r.status_code == 401
    assert buf.rows == []


def test_require_auth_accepts_valid_token(make_client, rsa_keys):
    client, _app, buf = make_client(require_auth=True)
    tok = make_token(rsa_keys, sub="user-xyz")
    r = client.post(INGEST, json=BODY, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 200
    assert buf.rows[0]["user_id"] == "user-xyz"
