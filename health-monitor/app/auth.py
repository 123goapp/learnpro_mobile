"""Mint JWT (RS256) cho deep-check gọi endpoint nghiệp vụ yêu cầu auth."""
from __future__ import annotations

import time

import jwt  # PyJWT

from .config import Settings


def get_bearer_token(settings: Settings) -> str | None:
    """Trả về Bearer token cho deep-check.

    Ưu tiên:
      1. JWT_PRIVATE_KEY  -> tự mint token RS256 ngắn hạn (sub = jwt_sub).
      2. DEEP_CHECK_BEARER_TOKEN -> token tĩnh dài hạn.
      3. None -> không có auth (deep-check sẽ nhận 401 nếu service yêu cầu).
    """
    if settings.jwt_private_key:
        now = int(time.time())
        payload = {
            "sub": settings.jwt_sub,
            "iat": now,
            "exp": now + settings.jwt_ttl_seconds,
        }
        return jwt.encode(payload, settings.jwt_private_key, algorithm=settings.jwt_algorithm)

    if settings.deep_bearer_token:
        return settings.deep_bearer_token

    return None
