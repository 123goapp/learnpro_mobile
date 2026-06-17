"""Admin read-side (stats / export) — gated by X-Admin-Key.

DB access is monkeypatched (db.query_stats / db.query_rows) so no Postgres is
needed; the focus is the auth gate + response shape + CSV rendering.
"""

from __future__ import annotations

from app import db

STATS = "/learn-pro/v1/tracking-server/tracking-api/stats"
EXPORT = "/learn-pro/v1/tracking-server/tracking-api/export"


def test_stats_disabled_when_no_admin_key(make_client):
    client, _app, _buf = make_client()  # admin_key="" → endpoint disabled
    r = client.get(STATS)
    assert r.status_code == 403


def test_stats_wrong_key_forbidden(make_client):
    client, _app, _buf = make_client(admin_key="secret")
    r = client.get(STATS, headers={"X-Admin-Key": "nope"})
    assert r.status_code == 403


def test_stats_right_key_returns_aggregates(make_client, monkeypatch):
    captured = {}

    async def fake_stats(pool, **kwargs):
        captured.update(kwargs)
        return [{"event_name": "API_BE_Latency_Done", "service": "Backend", "count": 5, "avg_value": 120.0}]

    monkeypatch.setattr(db, "query_stats", fake_stats)
    client, _app, _buf = make_client(admin_key="secret")
    r = client.get(STATS, headers={"X-Admin-Key": "secret"}, params={"service": "Backend"})
    assert r.status_code == 200
    body = r.json()
    assert body["code"] == 200
    assert body["data"][0]["count"] == 5
    assert captured["service"] == "Backend"


def test_export_returns_csv(make_client, monkeypatch):
    async def fake_rows(pool, **kwargs):
        return [
            {
                "id": 1, "user_id": "u1", "event_name": "latency.tts.ttfb", "service": "TTS",
                "value": 31.2, "method": "", "payment_status": "PREMIUM",
                "created_at": "2026-06-16T00:00:00+00:00",
            }
        ]

    monkeypatch.setattr(db, "query_rows", fake_rows)
    client, _app, _buf = make_client(admin_key="secret")
    r = client.get(EXPORT, headers={"X-Admin-Key": "secret"})
    assert r.status_code == 200
    assert "text/csv" in r.headers["content-type"]
    assert "event_name" in r.text  # header row
    assert "latency.tts.ttfb" in r.text


def test_export_requires_admin_key(make_client):
    client, _app, _buf = make_client(admin_key="secret")
    r = client.get(EXPORT)
    assert r.status_code == 403
