"""JWT auth regression tests.

The route reuses the app's EXISTING RS256 access token (verified with the
PUBLIC key only). A missing/invalid/expired token must yield 401 with the
{message, code, data} envelope so the FE can surface a clean error.
"""

from __future__ import annotations

from tests.conftest import make_token

ROUTE = "/now/v1/translate/free"


def test_missing_authorization_is_401(make_client, rsa_keys):
    client, _ = make_client()
    resp = client.post(ROUTE, json={"data": ["hi"]})
    assert resp.status_code == 401
    assert resp.json()["code"] == 401


def test_malformed_authorization_is_401(make_client, rsa_keys):
    client, _ = make_client()
    resp = client.post(ROUTE, json={"data": ["hi"]}, headers={"Authorization": "Token abc"})
    assert resp.status_code == 401


def test_invalid_token_is_401(make_client, rsa_keys):
    client, _ = make_client()
    resp = client.post(
        ROUTE, json={"data": ["hi"]}, headers={"Authorization": "Bearer not.a.jwt"}
    )
    assert resp.status_code == 401


def test_expired_token_is_401(make_client, rsa_keys):
    client, _ = make_client()
    token = make_token(rsa_keys, expired=True)
    resp = client.post(
        ROUTE, json={"data": ["hi"]}, headers={"Authorization": f"Bearer {token}"}
    )
    assert resp.status_code == 401


def test_token_signed_by_other_key_is_401(make_client, rsa_keys):
    # Build the app with rsa_keys' public key, but sign a token with a DIFFERENT
    # private key → signature verification must fail.
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa as _rsa
    import jwt as _jwt
    import datetime as _dt

    other = _rsa.generate_private_key(public_exponent=65537, key_size=2048)
    other_priv = other.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("utf-8")
    bad = _jwt.encode(
        {"sub": "x", "exp": _dt.datetime.now(tz=_dt.timezone.utc) + _dt.timedelta(days=1)},
        other_priv,
        algorithm="RS256",
    )
    client, _ = make_client()
    resp = client.post(
        ROUTE, json={"data": ["hi"]}, headers={"Authorization": f"Bearer {bad}"}
    )
    assert resp.status_code == 401


def test_valid_token_is_accepted(make_client, rsa_keys):
    client, _ = make_client()
    token = make_token(rsa_keys, sub="user-abc")
    resp = client.post(
        ROUTE, json={"data": ["hi"]}, headers={"Authorization": f"Bearer {token}"}
    )
    assert resp.status_code == 200


def test_auth_can_be_disabled_for_local_only(make_client, rsa_keys):
    # require_auth=False is the local-test escape hatch (never set in prod).
    client, _ = make_client(require_auth=False)
    resp = client.post(ROUTE, json={"data": ["hi"]})
    assert resp.status_code == 200
