"""Infer the correct answer for fill-blank questions using OpenAI.

Caches answers in a local JSON file so re-runs are free. Batches all 3
fill-blanks of one lesson into ONE OpenAI call to reduce cost (~233 calls,
~$0.30 with gpt-4o-mini).
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

# Lazy openai import so dry-run that doesn't need inference can skip dep.

CACHE_FILE = Path(__file__).parent / "fillblank_answers_cache.json"


def _load_cache() -> dict[str, str]:
    if not CACHE_FILE.exists():
        return {}
    try:
        return json.loads(CACHE_FILE.read_text())
    except json.JSONDecodeError:
        return {}


def _save_cache(cache: dict[str, str]) -> None:
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2))


def _cache_key(sentence: str, choices: list[str]) -> str:
    return f"{sentence} | {' / '.join(choices)}"


def _heuristic(sentence: str, choices: list[str]) -> str | None:
    """Quick heuristic for `be` verb fills — handles the bulk of A1 lessons."""
    cs = [c.lower() for c in choices]
    # Tokenize on whitespace (preserves "___" as its own token)
    tokens = [t.strip(".,!?;:").lower() for t in sentence.split()]
    if set(cs) == {"am", "is", "are"}:
        # Find the subject pronoun BEFORE the blank token
        idx_blank = -1
        for i, t in enumerate(tokens):
            if "___" in t:
                idx_blank = i
                break
        subject = tokens[idx_blank - 1] if idx_blank > 0 else None
        if subject == "i":
            return next((c for c in choices if c.lower() == "am"), None)
        if subject in {"we", "they", "you"}:
            return next((c for c in choices if c.lower() == "are"), None)
        if subject in {"he", "she", "it"}:
            return next((c for c in choices if c.lower() == "is"), None)
        # Subject is a noun — singular vs plural by 's' suffix?
        if subject and subject.endswith("s") and not subject.endswith("ss"):
            return next((c for c in choices if c.lower() == "are"), None)
        if subject:
            return next((c for c in choices if c.lower() == "is"), None)
    return None


def infer_batch(
    items: list[tuple[str, list[str], str, str]],
    *,
    api_key: str,
    model: str = "gpt-4.1-mini",  # 2026-06-16: gpt-4o-mini → gpt-4.1-mini
) -> dict[str, str]:
    """items: list of (sentence, choices, grammar_point, grammar_example)
    Returns {cache_key: chosen_answer}.
    """
    if not items:
        return {}
    try:
        from openai import OpenAI  # type: ignore
    except ImportError as e:
        raise RuntimeError("openai package missing — pip install openai") from e

    client = OpenAI(api_key=api_key)
    # Build prompt
    lines = []
    for i, (sentence, choices, gp, ex) in enumerate(items, 1):
        lines.append(
            f"#{i} grammar={gp!r} example={ex!r}\n"
            f"   sentence: {sentence}\n"
            f"   choices : {' / '.join(choices)}"
        )
    prompt = (
        "For each fill-blank exercise below, pick the SINGLE correct choice "
        "that grammatically completes the sentence. Return JSON object with "
        "keys '1','2',... mapping to the exact chosen choice string.\n\n"
        + "\n\n".join(lines)
    )
    resp = client.chat.completions.create(
        model=model,
        messages=[
            {"role": "system", "content": "You output strict JSON only."},
            {"role": "user", "content": prompt},
        ],
        response_format={"type": "json_object"},
        temperature=0,
    )
    text = resp.choices[0].message.content or "{}"
    parsed: dict[str, Any] = json.loads(text)
    out: dict[str, str] = {}
    for i, (sentence, choices, _, _) in enumerate(items, 1):
        v = parsed.get(str(i), "")
        if not isinstance(v, str):
            v = ""
        out[_cache_key(sentence, choices)] = v
    return out


def fill_answers(lessons: list[Any], api_key: str | None) -> dict[str, str]:
    """Mutates `lesson.fill_blanks[].blank` in-place. Returns the cache.

    Strategy:
    1. Heuristic for `be` verb pattern.
    2. Cache lookup.
    3. Batch OpenAI for the rest (group of 30 items per call).
    """
    cache = _load_cache()
    stats = {"heuristic": 0, "cached": 0, "openai": 0, "fallback": 0}
    todo: list[tuple[str, list[str], str, str, Any]] = []  # last = ref to FillBlank dataclass

    for l in lessons:
        for fb in l.fill_blanks:
            if not fb.choices:
                fb.blank = ""
                continue
            h = _heuristic(fb.sentence, fb.choices)
            if h is not None:
                fb.blank = h
                stats["heuristic"] += 1
                continue
            ck = _cache_key(fb.sentence, fb.choices)
            if ck in cache:
                fb.blank = cache[ck]
                stats["cached"] += 1
                continue
            todo.append((fb.sentence, fb.choices, l.grammar_point, l.grammar_example, fb))

    if todo:
        if not api_key:
            print(f"[infer] {len(todo)} questions need OpenAI but no API key — "
                  "falling back to choices[0]", file=sys.stderr)
            for sentence, choices, _, _, fb in todo:
                fb.blank = choices[0] if choices else ""
                stats["fallback"] += 1
        else:
            BATCH = 30
            for i in range(0, len(todo), BATCH):
                chunk = todo[i : i + BATCH]
                items = [(s, c, gp, ex) for (s, c, gp, ex, _) in chunk]
                print(f"[infer] OpenAI batch {i // BATCH + 1} "
                      f"({len(chunk)} items)", file=sys.stderr)
                try:
                    res = infer_batch(items, api_key=api_key)
                except Exception as e:  # noqa: BLE001
                    print(f"[infer] OpenAI batch failed: {e}", file=sys.stderr)
                    res = {}
                for sentence, choices, _, _, fb in chunk:
                    ck = _cache_key(sentence, choices)
                    ans = res.get(ck, "")
                    if ans and ans in choices:
                        fb.blank = ans
                        cache[ck] = ans
                        stats["openai"] += 1
                    else:
                        fb.blank = choices[0] if choices else ""
                        stats["fallback"] += 1
            _save_cache(cache)

    print(f"[infer] heuristic={stats['heuristic']} cached={stats['cached']} "
          f"openai={stats['openai']} fallback={stats['fallback']}",
          file=sys.stderr)
    return cache


if __name__ == "__main__":
    # standalone CLI: parse + infer + write JSON dump
    from parse_excel import parse_all

    cat = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    lessons = parse_all(cat)
    api_key = os.environ.get("OPENAI_API_KEY")
    fill_answers(lessons, api_key)
    # Dump first few
    for l in lessons[:3]:
        print(f"\n{l.code}")
        for fb in l.fill_blanks:
            print(f"  {fb.sentence}  → {fb.blank!r}  choices={fb.choices}")
