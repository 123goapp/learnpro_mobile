"""Rate-limit tests — per-user sliding window + the route's 429."""

from __future__ import annotations

from app.ratelimit import RateLimiter
from conftest import make_token

PATH = "/now/v1/ai-proxy/text-to-speech"
BODY = {"content": "Hi", "voice": "alloy", "instructions": "", "stream": False, "type": "openai"}


def test_allows_up_to_quota_then_blocks():
    rl = RateLimiter(max_requests=3, window_seconds=60)
    assert rl.allow("u", now=0)
    assert rl.allow("u", now=1)
    assert rl.allow("u", now=2)
    assert not rl.allow("u", now=3)  # 4th in-window → blocked


def test_window_slides():
    rl = RateLimiter(max_requests=1, window_seconds=10)
    assert rl.allow("u", now=0)
    assert not rl.allow("u", now=5)
    assert rl.allow("u", now=11)  # first hit aged out


def test_per_user_isolation():
    rl = RateLimiter(max_requests=1, window_seconds=60)
    assert rl.allow("a", now=0)
    assert rl.allow("b", now=0)
    assert not rl.allow("a", now=1)


def test_route_returns_429_over_quota(make_client, rsa_keys):
    client, _ = make_client(rate_limit_requests=2, rate_limit_window_seconds=60)
    hdr = {"Authorization": f"Bearer {make_token(rsa_keys)}"}
    assert client.post(PATH, json=BODY, headers=hdr).status_code == 200
    assert client.post(PATH, json=BODY, headers=hdr).status_code == 200
    assert client.post(PATH, json=BODY, headers=hdr).status_code == 429
