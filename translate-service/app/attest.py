"""App Attest session-token verification (phương án B — TTL ngắn, latency ≈ 0).

The main backend (`POST /attest/session`) verifies an Apple App Attest assertion
ONCE and issues a short-lived `attest_session_token` (HS256, `scope='attest'`),
signed with `ATTEST_SESSION_SECRET` — a secret SEPARATE from the RS256 auth key,
so this token can NEVER be used as a login token (and a login token can never be
used here). The FE attaches it on each translate/TTS call via the
`X-App-Attest-Session` header.

We verify it LOCALLY with HMAC (no backend round-trip → zero added latency per
request) and confirm: signature + expiry + `scope == 'attest'` + the token's
`sub` matches the authenticated user (the Bearer JWT's `sub`). Returns
`(valid, reason)` and NEVER raises — the caller decides monitor (log) vs enforce
(block).
"""

from __future__ import annotations

import logging

import jwt  # PyJWT

log = logging.getLogger("attest")

ATTEST_SESSION_HEADER = "X-App-Attest-Session"
ATTEST_SCOPE = "attest"


def verify_attest_session(
    token: str | None,
    expected_sub: str,
    secret: str,
) -> tuple[bool, str]:
    """Verify the attest session token. Returns (valid, reason); never raises."""
    if not secret:
        # Not configured on this service → treat as "skip" (caller fail-opens).
        return False, "ATTEST_NOT_CONFIGURED"
    if not token:
        return False, "MISSING_ATTEST_SESSION"
    try:
        payload = jwt.decode(
            token,
            secret,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
    except jwt.ExpiredSignatureError:
        return False, "ATTEST_SESSION_EXPIRED"
    except Exception as e:  # noqa: BLE001 — any decode failure ⇒ invalid
        log.info("[attest] session verify failed: %s", e)
        return False, "ATTEST_SESSION_INVALID"

    if payload.get("scope") != ATTEST_SCOPE:
        return False, "ATTEST_WRONG_SCOPE"
    sub = str(payload.get("sub") or "")
    if not sub or sub != expected_sub:
        return False, "ATTEST_SUB_MISMATCH"
    return True, ""
