"""Unit + integration tests for the translation core.

`build_messages` / `parse_translations` are pure and tested directly. The
end-to-end model-failure path is tested through the route to lock the critical
guarantee: a model/parse error degrades to the ORIGINAL English text, never a
blank bubble or a 500.
"""

from __future__ import annotations

import asyncio
import json

import pytest

from app.translator import build_messages, parse_translations, translate_batch
from tests.conftest import FakeOpenAI, make_token

ROUTE = "/now/v1/translate/free"


# ---- build_messages ---------------------------------------------------------

def test_build_messages_states_count_and_languages():
    msgs = build_messages(["a", "b", "c"], "en", "vi")
    system = msgs[0]["content"]
    assert "English" in system and "Vietnamese" in system
    assert "EXACTLY 3" in system
    user = json.loads(msgs[1]["content"])
    assert user == {"inputs": ["a", "b", "c"]}


def test_build_messages_unknown_lang_code_degrades_gracefully():
    msgs = build_messages(["x"], "en", "zz")
    # Unknown target falls back to the raw code, never crashes.
    assert "zz" in msgs[0]["content"]


# ---- parse_translations -----------------------------------------------------

@pytest.mark.parametrize(
    "raw",
    [
        '{"translations": ["a", "b"]}',
        '["a", "b"]',
        '{"outputs": ["a", "b"]}',
        '{"result": ["a", "b"]}',
        '{"anything": ["a", "b"]}',  # single-key object whose value is a list
    ],
)
def test_parse_accepts_known_shapes(raw):
    assert parse_translations(raw, 2) == ["a", "b"]


def test_parse_pads_short_list():
    assert parse_translations('{"translations": ["a"]}', 3) == ["a", "", ""]


def test_parse_truncates_long_list():
    assert parse_translations('["a","b","c"]', 2) == ["a", "b"]


def test_parse_coerces_dict_items():
    raw = '{"translations": [{"content": "a"}, {"text": "b"}, {"translation": "c"}]}'
    assert parse_translations(raw, 3) == ["a", "b", "c"]


def test_parse_raises_on_unusable_output():
    with pytest.raises(ValueError):
        parse_translations('{"foo": "not a list"}', 2)


# ---- translate_batch (pure async) -------------------------------------------

def test_translate_batch_keeps_order_and_blanks():
    client = FakeOpenAI(lambda kw: json.dumps(
        {"translations": [t.upper() for t in json.loads(kw["messages"][1]["content"])["inputs"]]}
    ))
    out = asyncio.run(translate_batch(client, "gpt-4o-mini", ["hi", "", "bye"], "en", "vi"))
    assert out == ["HI", "", "BYE"]


def test_translate_batch_falls_back_to_original_on_model_error():
    client = FakeOpenAI(RuntimeError("boom"))
    out = asyncio.run(translate_batch(client, "gpt-4o-mini", ["hello", "", "world"], "en", "vi"))
    # Non-empty inputs degrade to their original text; empties stay blank.
    assert out == ["hello", "", "world"]


def test_translate_batch_all_empty_skips_model_call():
    client = FakeOpenAI(RuntimeError("should not be called"))
    out = asyncio.run(translate_batch(client, "gpt-4o-mini", ["", "  "], "en", "vi"))
    assert out == ["", ""]
    assert client.chat.completions.calls == []  # no slot spent


# ---- end-to-end fallback through the route ----------------------------------

def test_route_returns_originals_when_model_fails(make_client, rsa_keys):
    client, _ = make_client(behaviour=RuntimeError("openai down"))
    inputs = ["Good morning", "", "See you"]
    resp = client.post(
        ROUTE,
        json={"data": inputs},
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    assert resp.status_code == 200
    items = resp.json()["data"]["translatedList"]
    assert [it["content"] for it in items] == ["Good morning", "", "See you"]


def test_route_uses_configured_model_and_json_format(make_client, rsa_keys):
    client, app = make_client()
    client.post(
        ROUTE,
        json={"data": ["hi"]},
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    call = app.state.openai.chat.completions.calls[0]
    assert call["model"] == "gpt-4o-mini"
    assert call["response_format"] == {"type": "json_object"}
