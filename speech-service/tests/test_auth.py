"""Auth tests — the route is gated by the app's existing RS256 Bearer JWT."""

from __future__ import annotations

from conftest import make_token

PATH = "/now/v1/ai-proxy/text-to-speech"
BODY = {"content": "Hello", "voice": "alloy", "instructions": "", "stream": False, "type": "openai"}


def test_missing_token_is_401(make_client):
    client, _ = make_client()
    r = client.post(PATH, json=BODY)
    assert r.status_code == 401


def test_malformed_authorization_is_401(make_client):
    client, _ = make_client()
    r = client.post(PATH, json=BODY, headers={"Authorization": "Token abc"})
    assert r.status_code == 401


def test_expired_token_is_401(make_client, rsa_keys):
    client, _ = make_client()
    tok = make_token(rsa_keys, expired=True)
    r = client.post(PATH, json=BODY, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 401


def test_token_signed_by_other_key_is_401(make_client, rsa_keys):
    # A token signed with a DIFFERENT key must not verify against our public key.
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa as _rsa
    import jwt as _jwt
    import datetime as _dt

    other = _rsa.generate_private_key(public_exponent=65537, key_size=2048)
    priv = other.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()
    tok = _jwt.encode(
        {"sub": "user-x", "exp": _dt.datetime.now(tz=_dt.timezone.utc) + _dt.timedelta(days=1)},
        priv,
        algorithm="RS256",
    )
    client, _ = make_client()
    r = client.post(PATH, json=BODY, headers={"Authorization": f"Bearer {tok}"})
    assert r.status_code == 401


def test_valid_token_passes(make_client, rsa_keys):
    client, _ = make_client()
    r = client.post(PATH, json=BODY, headers={"Authorization": f"Bearer {make_token(rsa_keys)}"})
    assert r.status_code == 200


def test_auth_can_be_disabled_for_tests(make_client):
    client, _ = make_client(require_auth=False)
    r = client.post(PATH, json=BODY)  # no token
    assert r.status_code == 200
