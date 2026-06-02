"""Shared test fixtures for agent-livetranslate.

The regression suite is source-pattern based (reads `agent_main.py` as text
and asserts the load-bearing wiring survives a refactor) — same style as
`agent-freetalk/tests/test_discard_short_session_regression.py`. It does NOT
import the agent module, so we don't need the heavy livekit native stack.

We still install a light `livekit` stub (mirroring agent-freetalk) so that a
future test which DOES import `agent_main` resolves without the native libs.
"""

from __future__ import annotations

import sys
import types
from pathlib import Path

import pytest


AGENT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AGENT_DIR))


def _install_livekit_stub() -> None:
    if "livekit" in sys.modules:
        return
    livekit_pkg = types.ModuleType("livekit")
    rtc = types.ModuleType("livekit.rtc")

    class _Stub:
        pass

    rtc.Room = _Stub
    rtc.AudioFrame = _Stub
    rtc.AudioStream = _Stub
    rtc.Track = _Stub
    rtc.RemoteParticipant = _Stub
    livekit_pkg.rtc = rtc

    sys.modules["livekit"] = livekit_pkg
    sys.modules["livekit.rtc"] = rtc


_install_livekit_stub()


@pytest.fixture
def agent_main_source() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


@pytest.fixture
def config_source() -> str:
    return (AGENT_DIR / "config.py").read_text(encoding="utf-8")


@pytest.fixture
def context_client_source() -> str:
    return (AGENT_DIR / "context_client.py").read_text(encoding="utf-8")
