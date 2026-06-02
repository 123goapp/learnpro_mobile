"""JWT (RS256) verification — reuses the app's EXISTING access token.

The backend signs access tokens with RS256 (`JWT_PRIVATE_KEY`) and the payload
carries `sub = userId` (plus sessionId / deviceCategory), 7-day expiry. We
verify here with the PUBLIC key only — so this service NEVER holds a secret and
cannot mint tokens, only validate them. The verified `sub` becomes the per-user
identity for rate-limiting + logging.
"""

from __future__ import annotations

import logging

import jwt  # PyJWT

log = logging.getLogger("translate.auth")


class AuthError(Exception):
    """Raised on missing/invalid/expired token. Maps to HTTP 401."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def extract_bearer(authorization: str | None) -> str:
    if not authorization or not isinstance(authorization, str):
        raise AuthError("INVALID_TOKEN", "Missing Authorization header")
    if not authorization.startswith("Bearer "):
        raise AuthError("INVALID_TOKEN", "Authorization must be a Bearer token")
    token = authorization[len("Bearer "):].strip()
    if not token:
        raise AuthError("INVALID_TOKEN", "Empty bearer token")
    return token


def verify_user_id(authorization: str | None, public_key: str, algorithm: str = "RS256") -> str:
    """Verify the Bearer JWT and return the userId (`sub`). Raises AuthError."""
    token = extract_bearer(authorization)
    try:
        payload = jwt.decode(
            token,
            public_key,
            algorithms=[algorithm],
            # The backend does not set aud/iss on access tokens, so don't require them.
            options={"verify_aud": False},
        )
    except jwt.ExpiredSignatureError:
        raise AuthError("TOKEN_EXPIRED", "Token expired")
    except Exception as e:  # noqa: BLE001 — any decode failure ⇒ invalid
        log.info("[auth] token verify failed: %s", e)
        raise AuthError("INVALID_TOKEN", "Invalid token")

    user_id = payload.get("sub")
    if not user_id:
        raise AuthError("INVALID_TOKEN", "Token missing sub")
    return str(user_id)
