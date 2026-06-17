"""Ingestion contract: the exact POST the iOS TrackingService fires.

    POST /learn-pro/v1/tracking-server/tracking-api
    body {"eventName","service","value","method","paymentStatus"}
    -> 200, event enqueued to the buffer with sanitised fields.
"""

from __future__ import annotations

INGEST = "/learn-pro/v1/tracking-server/tracking-api"

FULL_BODY = {
    "eventName": "API_BE_Latency_Done",
    "service": "getLearning",
    "value": 123.4,
    "method": "LearnPath",
    "paymentStatus": "FREE",
}


def test_accepts_full_body_and_enqueues(make_client):
    client, _app, buf = make_client()
    r = client.post(INGEST, json=FULL_BODY)
    assert r.status_code == 200
    assert r.json() == {"message": "ok", "code": 200, "data": None}
    assert len(buf.rows) == 1
    row = buf.rows[0]
    assert row["event_name"] == "API_BE_Latency_Done"
    assert row["service"] == "getLearning"
    assert row["value"] == 123.4
    assert row["method"] == "LearnPath"
    assert row["payment_status"] == "FREE"
    # No token sent + auth optional → null userId, never a 401.
    assert row["user_id"] is None


def test_lenient_defaults_for_missing_fields(make_client):
    client, _app, buf = make_client()
    r = client.post(INGEST, json={"eventName": "latency.tts.ttfb"})
    assert r.status_code == 200
    row = buf.rows[0]
    assert row["event_name"] == "latency.tts.ttfb"
    assert row["service"] == ""
    assert row["value"] is None
    assert row["method"] == ""
    assert row["payment_status"] == ""


def test_empty_body_does_not_500(make_client):
    client, _app, buf = make_client()
    r = client.post(INGEST, json={})
    assert r.status_code == 200
    assert len(buf.rows) == 1


def test_value_coerces_numeric_string(make_client):
    client, _app, buf = make_client()
    r = client.post(INGEST, json={"eventName": "x", "value": "88.5"})
    assert r.status_code == 200
    assert buf.rows[0]["value"] == 88.5


def test_oversized_event_name_is_truncated(make_client):
    client, _app, buf = make_client(max_event_name_len=50)
    r = client.post(INGEST, json={"eventName": "E" * 500})
    assert r.status_code == 200
    assert len(buf.rows[0]["event_name"]) == 50


def test_queue_full_still_returns_200(make_client):
    from tests.conftest import FakeBuffer

    client, _app, buf = make_client(buffer=FakeBuffer(full=True))
    r = client.post(INGEST, json=FULL_BODY)
    # Dropped telemetry must never surface as an error to the app.
    assert r.status_code == 200
    assert buf.dropped == 1
    assert buf.rows == []


def test_env_header_is_captured(make_client):
    # One tracking VPS serves dev+prod — each nginx edge tags X-Tracking-Env.
    client, _app, buf = make_client()
    r = client.post(INGEST, json=FULL_BODY, headers={"X-Tracking-Env": "prod"})
    assert r.status_code == 200
    assert buf.rows[0]["env"] == "prod"


def test_env_falls_back_to_default(make_client):
    client, _app, buf = make_client(env_default="dev")
    r = client.post(INGEST, json=FULL_BODY)  # no header
    assert r.status_code == 200
    assert buf.rows[0]["env"] == "dev"


def test_health_reports_counters(make_client):
    client, _app, buf = make_client()
    client.post(INGEST, json=FULL_BODY)
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["accepted"] == 1
