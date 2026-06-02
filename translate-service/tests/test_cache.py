"""Translation-cache regression tests.

Locks the speed-up guarantees:
  - A cache hit serves WITHOUT calling the model.
  - Only cache MISSES (deduped) reach the model; new translations are written
    back so the next caller is a hit.
  - A model failure / blank item is NOT cached (never poison the cache).
  - The cache is SHARED across users: user B reuses user A's translation with
    no extra model call (the key is model+src+tgt+text, no userId).
  - The model name namespaces the key (switching models = fresh cache).
"""

from __future__ import annotations

import asyncio
import json

from app.cache import TranslationCache
from app.translator import translate_batch
from tests.conftest import FakeOpenAI, make_token

ROUTE = "/now/v1/translate/free"


# ---- Fake redis.asyncio client (mget + pipeline.set/execute) ----------------

class FakePipeline:
    def __init__(self, store: dict[str, str]) -> None:
        self._store = store
        self._ops: list[tuple[str, str]] = []

    def set(self, key: str, value: str, ex: int | None = None) -> "FakePipeline":
        self._ops.append((key, value))
        return self

    async def execute(self) -> None:
        for k, v in self._ops:
            self._store[k] = v
        self._ops = []


class FakeRedis:
    def __init__(self) -> None:
        self.store: dict[str, str] = {}

    async def mget(self, keys: list[str]) -> list[str | None]:
        return [self.store.get(k) for k in keys]

    def pipeline(self) -> FakePipeline:
        return FakePipeline(self.store)


def _echo_upper():
    def _b(kw):
        inputs = json.loads(kw["messages"][1]["content"])["inputs"]
        return json.dumps({"translations": [t.upper() for t in inputs]})
    return _b


# ---- translate_batch with cache ---------------------------------------------

def test_cache_hit_skips_model_call():
    cache = TranslationCache(FakeRedis(), "m", 100)
    asyncio.run(cache.set_many({"hi": "XX"}, "en", "vi"))
    client = FakeOpenAI(RuntimeError("model must not be called on a full hit"))
    out = asyncio.run(translate_batch(client, "m", ["hi"], "en", "vi", cache=cache))
    assert out == ["XX"]
    assert client.chat.completions.calls == []


def test_only_misses_reach_model_and_are_cached():
    cache = TranslationCache(FakeRedis(), "m", 100)
    asyncio.run(cache.set_many({"hi": "XX"}, "en", "vi"))
    client = FakeOpenAI(_echo_upper())
    out = asyncio.run(translate_batch(client, "m", ["hi", "bye"], "en", "vi", cache=cache))
    assert out == ["XX", "BYE"]  # cached + freshly translated, in order
    # The model saw ONLY the miss.
    sent = json.loads(client.chat.completions.calls[0]["messages"][1]["content"])["inputs"]
    assert sent == ["bye"]
    # And the miss is now cached for the next caller.
    assert asyncio.run(cache.get_many(["bye"], "en", "vi")) == {"bye": "BYE"}


def test_duplicate_misses_collapse_to_one_model_entry():
    cache = TranslationCache(FakeRedis(), "m", 100)
    client = FakeOpenAI(_echo_upper())
    out = asyncio.run(translate_batch(client, "m", ["hi", "hi"], "en", "vi", cache=cache))
    assert out == ["HI", "HI"]
    sent = json.loads(client.chat.completions.calls[0]["messages"][1]["content"])["inputs"]
    assert sent == ["hi"]  # deduped before the model call


def test_model_failure_is_not_cached():
    cache = TranslationCache(FakeRedis(), "m", 100)
    client = FakeOpenAI(RuntimeError("boom"))
    out = asyncio.run(translate_batch(client, "m", ["hello"], "en", "vi", cache=cache))
    assert out == ["hello"]  # graceful fallback to original
    assert asyncio.run(cache.get_many(["hello"], "en", "vi")) == {}  # NOT cached


def test_blank_item_is_not_cached():
    cache = TranslationCache(FakeRedis(), "m", 100)
    client = FakeOpenAI(json.dumps({"translations": [""]}))
    out = asyncio.run(translate_batch(client, "m", ["hello"], "en", "vi", cache=cache))
    assert out == ["hello"]  # blank ⇒ keep original
    assert asyncio.run(cache.get_many(["hello"], "en", "vi")) == {}


def test_model_name_namespaces_the_key():
    shared = FakeRedis()
    c_a = TranslationCache(shared, "model-a", 100)
    c_b = TranslationCache(shared, "model-b", 100)
    asyncio.run(c_a.set_many({"hi": "A"}, "en", "vi"))
    assert asyncio.run(c_a.get_many(["hi"], "en", "vi")) == {"hi": "A"}
    assert asyncio.run(c_b.get_many(["hi"], "en", "vi")) == {}  # other model ⇒ miss


# ---- end-to-end: cache is shared across users -------------------------------

def _auth(rsa_keys, sub):
    return {"Authorization": f"Bearer {make_token(rsa_keys, sub=sub)}"}


def test_route_user_b_reuses_user_a_cache_without_model_call(make_client, rsa_keys):
    client, app = make_client()  # default echo upper-cases
    app.state.cache = TranslationCache(FakeRedis(), app.state.settings.model, 100)

    a = client.post(ROUTE, json={"data": ["hello"]}, headers=_auth(rsa_keys, "user-A"))
    assert a.json()["data"]["translatedList"][0]["content"] == "HELLO"
    calls_after_a = len(app.state.openai.chat.completions.calls)
    assert calls_after_a == 1

    # Different user, SAME text → served from the shared cache, no new model call.
    b = client.post(ROUTE, json={"data": ["hello"]}, headers=_auth(rsa_keys, "user-B"))
    assert b.json()["data"]["translatedList"][0]["content"] == "HELLO"
    assert len(app.state.openai.chat.completions.calls) == calls_after_a  # no extra call
