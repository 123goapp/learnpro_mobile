"""Contract-shape regression tests for POST /now/v1/translate/free.

The iOS app matches translations BY INDEX, so the response `translatedList`
MUST have the same length and order as the input `data`, with `id` == index.
These tests lock that contract so a future refactor cannot silently break the FE.
"""

from __future__ import annotations

from tests.conftest import make_token

ROUTE = "/now/v1/translate/free"


def _auth(rsa_keys):
    return {"Authorization": f"Bearer {make_token(rsa_keys)}"}


def test_response_shape_matches_legacy_contract(make_client, rsa_keys):
    client, _ = make_client()
    resp = client.post(
        ROUTE,
        json={"data": ["hello", "world"], "targetLang": "vi", "sourceLang": "en"},
        headers=_auth(rsa_keys),
    )
    assert resp.status_code == 200
    body = resp.json()
    # Top-level keys the FE decodes.
    assert set(body.keys()) == {"message", "code", "data"}
    assert body["code"] == 200
    data = body["data"]
    assert set(data.keys()) == {"translatedList", "combinedText"}
    assert data["combinedText"] is None
    items = data["translatedList"]
    assert isinstance(items, list)
    assert all(set(it.keys()) == {"id", "content"} for it in items)


def test_order_and_count_preserved_by_index(make_client, rsa_keys):
    client, _ = make_client()
    inputs = ["one", "two", "three", "four"]
    resp = client.post(ROUTE, json={"data": inputs}, headers=_auth(rsa_keys))
    items = resp.json()["data"]["translatedList"]
    assert len(items) == len(inputs)
    # id == input index, in order; default fake upper-cases each input.
    for i, inp in enumerate(inputs):
        assert items[i]["id"] == i
        assert items[i]["content"] == inp.upper()


def test_empty_and_whitespace_inputs_map_to_blank(make_client, rsa_keys):
    client, _ = make_client()
    inputs = ["hello", "", "   ", "world"]
    resp = client.post(ROUTE, json={"data": inputs}, headers=_auth(rsa_keys))
    items = resp.json()["data"]["translatedList"]
    assert [it["id"] for it in items] == [0, 1, 2, 3]
    assert items[0]["content"] == "HELLO"
    assert items[1]["content"] == ""
    assert items[2]["content"] == ""
    assert items[3]["content"] == "WORLD"


def test_empty_data_returns_empty_list(make_client, rsa_keys):
    client, _ = make_client()
    resp = client.post(ROUTE, json={"data": []}, headers=_auth(rsa_keys))
    assert resp.status_code == 200
    assert resp.json()["data"]["translatedList"] == []


def test_model_returning_too_few_items_is_padded_then_falls_back(make_client, rsa_keys):
    # Model returns only 1 translation for 3 non-empty inputs → parser pads with
    # "" → blank entries fall back to the ORIGINAL text (never a blank bubble).
    client, _ = make_client(behaviour='{"translations": ["XX"]}')
    inputs = ["aaa", "bbb", "ccc"]
    resp = client.post(ROUTE, json={"data": inputs}, headers=_auth(rsa_keys))
    items = resp.json()["data"]["translatedList"]
    assert len(items) == 3
    assert items[0]["content"] == "XX"
    assert items[1]["content"] == "bbb"  # fell back to original
    assert items[2]["content"] == "ccc"


def test_model_returning_too_many_items_is_truncated(make_client, rsa_keys):
    client, _ = make_client(behaviour='{"translations": ["A", "B", "C", "D", "E"]}')
    resp = client.post(ROUTE, json={"data": ["x", "y"]}, headers=_auth(rsa_keys))
    items = resp.json()["data"]["translatedList"]
    assert len(items) == 2
    assert [it["content"] for it in items] == ["A", "B"]


def test_batch_size_over_limit_is_rejected(make_client, rsa_keys):
    client, _ = make_client(max_batch_items=3)
    resp = client.post(ROUTE, json={"data": ["a", "b", "c", "d"]}, headers=_auth(rsa_keys))
    assert resp.status_code == 400
    assert resp.json()["code"] == 400


def test_total_chars_over_limit_is_rejected(make_client, rsa_keys):
    client, _ = make_client(max_total_chars=10)
    resp = client.post(ROUTE, json={"data": ["x" * 20]}, headers=_auth(rsa_keys))
    assert resp.status_code == 400
    assert resp.json()["code"] == 400


def test_health_endpoint(make_client, rsa_keys):
    client, _ = make_client()
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"
