"""Regression — live Tutor-language switch via agent polling (Bug 2026-06-05).

Symptom: the Learning tutor read the user's tutor/response language ONCE at
connect time and baked it into an immutable system prompt. Changing the
Tutor-language setting mid-session had NO effect until reconnect, because iOS
only PATCHes the backend profile (it sends no live LiveKit signal).

Fix (agent-only, FE-impact=0, additive): a mutable holder for the current
language + a background poller (mirroring the `_time_watcher` pattern) that
re-fetches the learning context every `LANG_POLL_INTERVAL_SEC` (== config
`lang_poll_interval_s`, default 5s). When `responseLanguage` changes, it
rebuilds the system prompt with the SAME other args and applies it LIVE via
`agent.update_instructions(...)` — the live-update API exposed by the installed
livekit-agents Agent class. The poll loop is wrapped in try/except so a
transient backend error never kills the session, and the task is cancelled on
shutdown.

Two layers:
  (1) static-pattern tests — fail loud if a future refactor drops the poller,
      the interval constant, the comparison, the rebuild, or the live-update.
  (2) a behavioral async test — reconstruct the poller closure from the real
      source with mocked dependencies and assert that, on a changed language,
      it calls update_instructions with a prompt rebuilt in the new language.
"""

from __future__ import annotations

import ast
import asyncio
import re
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest

AGENT_DIR = Path(__file__).resolve().parent.parent


def _func_source(source: str, name: str) -> str:
    tree = ast.parse(source)
    for node in ast.walk(tree):
        if isinstance(node, (ast.AsyncFunctionDef, ast.FunctionDef)) and node.name == name:
            return ast.get_source_segment(source, node) or ""
    raise AssertionError(f"function {name!r} not found in agent_main.py")


# ── (a) a poll interval constant exists + a poller task is created ──────────


def test_lang_poll_interval_constant_exists():
    """A config-driven poll interval must exist (default ~5s). It lives in
    config.py as `lang_poll_interval_s` (ENV LANG_POLL_INTERVAL_S)."""
    cfg_src = (AGENT_DIR / "config.py").read_text(encoding="utf-8")
    assert "lang_poll_interval_s" in cfg_src, (
        "config.py must define lang_poll_interval_s (the poll interval)"
    )
    # Default value is 5 seconds.
    m = re.search(r"lang_poll_interval_s:\s*float\s*=\s*([0-9.]+)", cfg_src)
    assert m, "lang_poll_interval_s must have a numeric default"
    assert float(m.group(1)) == 5.0, "default poll interval should be 5s"
    assert "LANG_POLL_INTERVAL_S" in cfg_src, (
        "the interval must be ENV-overridable via LANG_POLL_INTERVAL_S"
    )


def test_poller_task_is_created(agent_main_source):
    """The entrypoint must spawn the poller as a background task (mirror the
    _time_watcher pattern)."""
    assert "_lang_poller" in agent_main_source, "missing the _lang_poller task"
    assert "asyncio.create_task(_lang_poller())" in agent_main_source, (
        "the poller must be launched with asyncio.create_task(_lang_poller())"
    )
    # The poller body must use the config interval and sleep on it.
    poller = _func_source(agent_main_source, "_lang_poller")
    assert "cfg.lang_poll_interval_s" in poller, (
        "poller must read the interval from cfg.lang_poll_interval_s"
    )
    assert "asyncio.sleep" in poller, "poller must sleep between polls"


# ── (b) poller re-fetches context + compares responseLanguage ──────────────


def test_poller_refetches_context_and_compares_language(agent_main_source):
    poller = _func_source(agent_main_source, "_lang_poller")
    # Re-fetch the learning context (the same one-shot GET used at start).
    assert "get_learning_context(" in poller, (
        "poller must call context_client.get_learning_context again"
    )
    # Read the fresh responseLanguage and compare against the current value.
    assert 'get("responseLanguage")' in poller, (
        "poller must read the fresh responseLanguage from the user block"
    )
    assert 'lang_state["response_language"]' in poller, (
        "poller must compare against the mutable current language holder"
    )
    assert "!=" in poller, "poller must detect a CHANGE (inequality check)"


# ── (c) on change: rebuild via build_system_prompt + live-update ────────────


def test_poller_rebuilds_and_applies_new_prompt_live(agent_main_source):
    poller = _func_source(agent_main_source, "_lang_poller")
    # Rebuild via the shared helper (which calls build_system_prompt with the
    # SAME other args + the NEW language).
    assert "_build_instructions(new_lang)" in poller, (
        "poller must rebuild the prompt with the new language"
    )
    # Apply it live via the installed livekit-agents Agent API.
    assert "agent.update_instructions(" in poller, (
        "poller must apply the rebuilt prompt via agent.update_instructions "
        "(the live-update method exposed by the installed livekit-agents Agent)"
    )
    # The mutable holder must be updated to the new value.
    assert 'lang_state["response_language"] = new_lang' in poller, (
        "poller must update the mutable holder to the new language"
    )
    # The switch must be logged.
    assert "LANG-SWITCH" in poller or "switched" in poller.lower(), (
        "poller should log the language switch"
    )


def test_poller_forces_spoken_switch_to_break_inertia(agent_main_source):
    """Bug 2026-06-20: prompt-update alone left the LLM speaking the PRIOR
    language mid-session (conversation inertia). The poller must FORCE a spoken
    switch ENTIRELY in the new language (session.generate_reply) to break it."""
    poller = _func_source(agent_main_source, "_lang_poller")
    assert "session.generate_reply(" in poller, (
        "poller must force a spoken switch, not just update the prompt"
    )
    assert "switched your teaching language to" in poller
    assert "speak ONLY in {new_lang}" in poller


def test_helper_rebuilds_full_prompt_with_same_args(agent_main_source):
    """`_build_instructions(resp_lang)` must call build_system_prompt with the
    SAME structural args used at start, only varying response_language — so a
    live switch produces an equivalent prompt in the new language."""
    helper = _func_source(agent_main_source, "_build_instructions")
    assert "build_system_prompt(" in helper
    assert "response_language=resp_lang" in helper, (
        "helper must forward its resp_lang param as response_language"
    )
    for arg in ("tutor_name=", "tutor_personality=", "learner_name="):
        assert arg in helper, f"helper must preserve {arg} from the initial build"


# ── poll loop is resilient (try/except) + cancelled on shutdown ────────────


def test_poller_swallows_transient_errors(agent_main_source):
    poller = _func_source(agent_main_source, "_lang_poller")
    assert "try:" in poller and "except" in poller, (
        "each poll iteration must be wrapped in try/except so a transient "
        "backend error never kills the session"
    )
    # CancelledError must still propagate so shutdown works.
    assert "asyncio.CancelledError" in poller, (
        "poller must re-raise CancelledError so shutdown cancellation works"
    )


def test_poller_cancelled_on_shutdown(agent_main_source):
    assert "_cancel_lang_poller" in agent_main_source
    assert "ctx.add_shutdown_callback(_cancel_lang_poller)" in agent_main_source, (
        "the poller must be cancelled on shutdown (mirror _time_watcher cleanup)"
    )
    cancel = _func_source(agent_main_source, "_cancel_lang_poller")
    assert "_lang_poller_task.cancel()" in cancel


# ── (d) language is NOT set only once at entrypoint (mutable holder) ────────


def test_language_is_mutable_not_set_only_once(agent_main_source):
    """Regression: the language must live in a MUTABLE holder seeded from the
    connect-time value, so the poller can change it mid-session."""
    assert 'lang_state: dict[str, str] = {"response_language": response_language}' in (
        agent_main_source
    ), "the current language must be held in a mutable dict, not a bare local"
    # And the poller must mutate that holder (proves it's not write-once).
    assert agent_main_source.count('lang_state["response_language"] = new_lang') >= 1


# ── Behavioral: simulate a changed language → live update is invoked ────────


@pytest.mark.asyncio
async def test_poller_invokes_update_instructions_with_new_language():
    """Reconstruct the real `_lang_poller` closure from source with mocked
    dependencies and run ONE poll iteration. The fresh context returns a CHANGED
    responseLanguage, so the poller must call agent.update_instructions(...) with
    a prompt rebuilt in the NEW language."""
    source = (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
    poller_src = _func_source(source, "_lang_poller")

    # Stop the infinite loop after the first iteration by making sleep raise
    # CancelledError on the SECOND call (first call = initial wait).
    sleep_calls = {"n": 0}

    async def fake_sleep(_interval):
        sleep_calls["n"] += 1
        if sleep_calls["n"] >= 2:
            raise asyncio.CancelledError()
        return None

    # Fresh context returns a NEW language ("French") vs current ("English").
    context_client = MagicMock()
    context_client.get_learning_context = AsyncMock(
        return_value={"user": {"responseLanguage": "French"}}
    )

    agent = MagicMock()
    agent.update_instructions = AsyncMock()

    captured = {}

    def _build_instructions(resp_lang):
        captured["resp_lang"] = resp_lang
        return f"SYSTEM PROMPT teaching in {resp_lang}"

    lang_state = {"response_language": "English"}

    cfg = MagicMock()
    cfg.lang_poll_interval_s = 5.0

    log = MagicMock()

    ns = {
        "asyncio": asyncio,
        "cfg": cfg,
        "context_client": context_client,
        "lesson_id": 1,
        "user_id": "u-1",
        "native_language": "English",
        "lang_state": lang_state,
        "agent": agent,
        "_build_instructions": _build_instructions,
        "log": log,
    }
    # Patch asyncio.sleep inside the exec namespace via a shim module object.
    shim = MagicMock(wraps=asyncio)
    shim.sleep = fake_sleep
    shim.create_task = asyncio.create_task
    shim.CancelledError = asyncio.CancelledError
    ns["asyncio"] = shim

    exec(compile(poller_src, "<poller>", "exec"), ns)
    _lang_poller = ns["_lang_poller"]

    # The loop ends when fake_sleep raises CancelledError on the 2nd sleep.
    with pytest.raises(asyncio.CancelledError):
        await _lang_poller()

    # The live-update API was called with a prompt rebuilt in the NEW language.
    agent.update_instructions.assert_awaited_once()
    applied_prompt = agent.update_instructions.await_args.args[0]
    assert "French" in applied_prompt, (
        "update_instructions must receive a prompt rebuilt in the new language"
    )
    assert captured["resp_lang"] == "French"
    # The mutable holder was updated to the new language.
    assert lang_state["response_language"] == "French"


@pytest.mark.asyncio
async def test_poller_no_update_when_language_unchanged():
    """When responseLanguage is unchanged, the poller must NOT rebuild/apply."""
    source = (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
    poller_src = _func_source(source, "_lang_poller")

    sleep_calls = {"n": 0}

    async def fake_sleep(_interval):
        sleep_calls["n"] += 1
        if sleep_calls["n"] >= 2:
            raise asyncio.CancelledError()
        return None

    context_client = MagicMock()
    context_client.get_learning_context = AsyncMock(
        return_value={"user": {"responseLanguage": "English"}}  # SAME as current
    )
    agent = MagicMock()
    agent.update_instructions = AsyncMock()

    lang_state = {"response_language": "English"}
    cfg = MagicMock()
    cfg.lang_poll_interval_s = 5.0

    ns = {
        "cfg": cfg,
        "context_client": context_client,
        "lesson_id": 1,
        "user_id": "u-1",
        "native_language": "English",
        "lang_state": lang_state,
        "agent": agent,
        "_build_instructions": lambda r: f"PROMPT {r}",
        "log": MagicMock(),
    }
    shim = MagicMock(wraps=asyncio)
    shim.sleep = fake_sleep
    shim.CancelledError = asyncio.CancelledError
    ns["asyncio"] = shim

    exec(compile(poller_src, "<poller>", "exec"), ns)
    with pytest.raises(asyncio.CancelledError):
        await ns["_lang_poller"]()

    agent.update_instructions.assert_not_awaited()
    assert lang_state["response_language"] == "English"


@pytest.mark.asyncio
async def test_poller_survives_backend_error():
    """A transient backend error during a poll must be swallowed (logged) and
    must NOT propagate / kill the session."""
    source = (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
    poller_src = _func_source(source, "_lang_poller")

    sleep_calls = {"n": 0}

    async def fake_sleep(_interval):
        sleep_calls["n"] += 1
        if sleep_calls["n"] >= 2:
            raise asyncio.CancelledError()
        return None

    context_client = MagicMock()
    context_client.get_learning_context = AsyncMock(
        side_effect=RuntimeError("backend down")
    )
    agent = MagicMock()
    agent.update_instructions = AsyncMock()

    cfg = MagicMock()
    cfg.lang_poll_interval_s = 5.0
    log = MagicMock()

    ns = {
        "cfg": cfg,
        "context_client": context_client,
        "lesson_id": 1,
        "user_id": "u-1",
        "native_language": "English",
        "lang_state": {"response_language": "English"},
        "agent": agent,
        "_build_instructions": lambda r: f"PROMPT {r}",
        "log": log,
    }
    shim = MagicMock(wraps=asyncio)
    shim.sleep = fake_sleep
    shim.CancelledError = asyncio.CancelledError
    ns["asyncio"] = shim

    exec(compile(poller_src, "<poller>", "exec"), ns)
    # The backend error is swallowed; only CancelledError (from fake_sleep)
    # ends the loop — the RuntimeError must NOT surface.
    with pytest.raises(asyncio.CancelledError):
        await ns["_lang_poller"]()

    agent.update_instructions.assert_not_awaited()
    log.warning.assert_called()  # the error was logged, not raised
