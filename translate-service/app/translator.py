"""Batch translation via OpenAI gpt-4o-mini.

Contract guarantees the call-site relies on:
  - Output list length == input list length, SAME order (FE matches by index).
  - Empty / whitespace-only inputs map to "" WITHOUT spending a model call slot.
  - Any model/parse failure falls back to returning the ORIGINAL text, so the
    iOS UI degrades to English rather than showing blanks or erroring.

Pure helpers (`build_messages`, `parse_translations`) are split from the async
network call so they can be unit-tested without hitting OpenAI.
"""

from __future__ import annotations

import json
import logging
from typing import Any, Callable, Optional

log = logging.getLogger("translate.translator")

LANG_NAMES = {
    "en": "English", "vi": "Vietnamese", "ja": "Japanese", "ko": "Korean",
    "zh": "Chinese", "fr": "French", "de": "German", "es": "Spanish",
    "th": "Thai", "id": "Indonesian", "pt": "Portuguese", "ru": "Russian",
    "hi": "Hindi", "ar": "Arabic", "it": "Italian",
}


def _lang_name(code: str) -> str:
    return LANG_NAMES.get((code or "").lower(), code or "the target language")


def build_messages(texts: list[str], src: str, tgt: str) -> list[dict[str, str]]:
    """Build the chat messages for translating `texts` (all non-empty) in order."""
    src_name = _lang_name(src)
    tgt_name = _lang_name(tgt)
    system = (
        f"You are a professional translator. Translate each input string from "
        f"{src_name} to {tgt_name}. "
        f"Return STRICT JSON: an object {{\"translations\": [...]}} whose array "
        f"has EXACTLY {len(texts)} strings, in the SAME order as the input. "
        f"Translate ONLY — do not add notes, quotes, numbering or explanations. "
        f"Preserve meaning, tone, placeholders, numbers and proper nouns. "
        f"If an input is already in {tgt_name} or is untranslatable (a name, a "
        f"URL, an emoji), return it unchanged."
    )
    user = json.dumps({"inputs": texts}, ensure_ascii=False)
    return [
        {"role": "system", "content": system},
        {"role": "user", "content": user},
    ]


def parse_translations(raw: str, expected_count: int) -> list[str]:
    """Parse the model's JSON output into exactly `expected_count` strings.

    Accepts {"translations": [...]}, a bare JSON array, or {"inputs": [...]}.
    Pads with "" / truncates so the result length is always `expected_count`.
    Raises ValueError if nothing usable is found (caller falls back to originals).
    """
    data: Any = json.loads(raw)
    items: Any
    if isinstance(data, dict):
        items = (
            data.get("translations")
            or data.get("translation")
            or data.get("outputs")
            or data.get("result")
            or data.get("results")
        )
        if items is None:
            # Single-key object whose value is a list.
            list_vals = [v for v in data.values() if isinstance(v, list)]
            items = list_vals[0] if list_vals else None
    elif isinstance(data, list):
        items = data
    else:
        items = None

    if not isinstance(items, list):
        raise ValueError("no translation list in model output")

    out: list[str] = []
    for it in items:
        if isinstance(it, str):
            out.append(it)
        elif isinstance(it, dict):
            out.append(str(it.get("content") or it.get("text") or it.get("translation") or ""))
        else:
            out.append(str(it))

    if len(out) < expected_count:
        out += [""] * (expected_count - len(out))
    return out[:expected_count]


async def translate_batch(
    client: Any,
    model: str,
    texts: list[str],
    src: str,
    tgt: str,
    timeout: float = 30.0,
    cache: Any | None = None,
    usage_sink: Optional[Callable[[int, int], None]] = None,
) -> list[str]:
    """Translate `texts`, returning a list of the SAME length and order.

    Empty/whitespace inputs map to "". On any error the non-empty inputs fall
    back to their ORIGINAL text (English) so the UI never breaks.

    When a `cache` is supplied, texts already translated are served from it and
    the model is called ONLY for the cache misses (deduped). Successful new
    translations are written back; failures/fallbacks are NOT cached so a bad
    response never poisons future lookups.
    """
    # Map non-empty inputs to their original positions.
    idx_map: list[int] = [i for i, t in enumerate(texts) if (t or "").strip()]
    nonempty = [texts[i] for i in idx_map]

    result = [""] * len(texts)
    if not nonempty:
        return result

    # 1. Serve whatever the shared cache already knows.
    cached: dict[str, str] = {}
    if cache is not None:
        cached = await cache.get_many(nonempty, src, tgt)

    # 2. Only the misses (deduped, order-preserving) cost a model call.
    misses: list[str] = []
    seen: set[str] = set()
    for t in nonempty:
        if t not in cached and t not in seen:
            seen.add(t)
            misses.append(t)

    fresh: dict[str, str] = {}      # text -> value used in the response
    cacheable: dict[str, str] = {}  # text -> value safe to persist
    if misses:
        try:
            resp = await client.chat.completions.create(
                model=model,
                temperature=0.1,
                messages=build_messages(misses, src, tgt),
                response_format={"type": "json_object"},
                timeout=timeout,
            )
            content = resp.choices[0].message.content or ""
            # Token-usage telemetry (#2) — best-effort, only on a real model call.
            try:
                _u = getattr(resp, "usage", None)
                if usage_sink is not None and _u is not None:
                    usage_sink(
                        int(getattr(_u, "prompt_tokens", 0) or 0),
                        int(getattr(_u, "completion_tokens", 0) or 0),
                    )
            except Exception:  # noqa: BLE001
                pass
            translated = parse_translations(content, len(misses))
            for pos, orig in enumerate(misses):
                val = translated[pos]
                if (val or "").strip():
                    fresh[orig] = val
                    cacheable[orig] = val  # only real translations are cached
                else:
                    fresh[orig] = orig  # blank item ⇒ keep original, don't cache
        except Exception as e:  # noqa: BLE001
            log.warning("[translate] batch failed (%d items) — falling back to source: %s",
                        len(misses), e)
            for orig in misses:
                fresh[orig] = orig  # graceful degradation to English, not cached

    # 3. Persist the freshly translated (good) entries for the next caller.
    if cache is not None and cacheable:
        await cache.set_many(cacheable, src, tgt)

    # 4. Reassemble in original order: cache hit → fresh → original text.
    for orig_idx in idx_map:
        t = texts[orig_idx]
        result[orig_idx] = cached.get(t) or fresh.get(t) or t
    return result
