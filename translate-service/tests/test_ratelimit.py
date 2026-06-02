"""Rate-limit regression tests (per-userId sliding window).

Two distinct users must NOT share a quota; a single user exceeding the window
quota gets 429. Also unit-tests the RateLimiter directly with an injected clock.
"""

from __future__ import annotations

from app.ratelimit import RateLimiter
from tests.conftest import make_token

ROUTE = "/now/v1/translate/free"


def _auth(rsa_keys, sub):
    return {"Authorization": f"Bearer {make_token(rsa_keys, sub=sub)}"}


def test_per_user_quota_returns_429_over_limit(make_client, rsa_keys):
    client, _ = make_client(rate_limit_requests=2, rate_limit_window_seconds=60)
    h = _auth(rsa_keys, "user-A")
    assert client.post(ROUTE, json={"data": ["a"]}, headers=h).status_code == 200
    assert client.post(ROUTE, json={"data": ["a"]}, headers=h).status_code == 200
    third = client.post(ROUTE, json={"data": ["a"]}, headers=h)
    assert third.status_code == 429
    assert third.json()["code"] == 429


def test_quota_is_isolated_per_user(make_client, rsa_keys):
    client, _ = make_client(rate_limit_requests=1, rate_limit_window_seconds=60)
    a = _auth(rsa_keys, "user-A")
    b = _auth(rsa_keys, "user-B")
    assert client.post(ROUTE, json={"data": ["a"]}, headers=a).status_code == 200
    # user-A is now over quota, but user-B has its own bucket.
    assert client.post(ROUTE, json={"data": ["a"]}, headers=a).status_code == 429
    assert client.post(ROUTE, json={"data": ["a"]}, headers=b).status_code == 200


def test_limiter_window_slides():
    rl = RateLimiter(max_requests=2, window_seconds=10)
    assert rl.allow("k", now=100.0) is True
    assert rl.allow("k", now=101.0) is True
    assert rl.allow("k", now=102.0) is False  # 3rd within window
    # Past the window the old hits expire.
    assert rl.allow("k", now=112.0) is True


def test_limiter_zero_disables():
    rl = RateLimiter(max_requests=0, window_seconds=10)
    for t in range(100):
        assert rl.allow("k", now=float(t)) is True
