"""Shared fixtures for agent-learndemo regression tests.

Tests run WITHOUT installing the heavy livekit / openai / silero stack —
we stub `livekit.rtc` in sys.modules before the agent modules import it.
Mirrors agent-learnpath/tests/conftest.py.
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
    rtc.AudioResampler = _Stub
    rtc.AudioStream = _Stub
    rtc.Track = _Stub

    class TrackKind:
        KIND_AUDIO = "audio"

    rtc.TrackKind = TrackKind
    rtc.RemoteParticipant = _Stub
    livekit_pkg.rtc = rtc

    sys.modules["livekit"] = livekit_pkg
    sys.modules["livekit.rtc"] = rtc


_install_livekit_stub()


@pytest.fixture
def sample_demo() -> dict:
    """Demo trial-lesson dict — the shape `getDemoContext` returns under
    `demo` (the variables `prompt_builder.build_system_prompt` injects)."""
    return {
        "id": 7,
        "cefrLevel": "A1",
        "goal": "Workplace Communication",
        "topic": "First-day introductions",
        "title": "Nice to meet you!",
        "phrase": "Nice to meet you!",
        "meaning": "Rất vui được gặp bạn!",
        "situation": "It's your first day at a new job and you meet a colleague.",
        "keywords": "nice, meet, you",
        "grammar": "Fixed social expression — no conjugation needed.",
        "expansion": "Great to meet you!",
        "hook": "Imagine walking into a new office full of strangers...",
    }


@pytest.fixture
def sample_demo_context(sample_demo) -> dict:
    """Mock of the backend's getDemoContext payload {demo, user, tutor}."""
    return {
        "demo": sample_demo,
        "user": {
            "userId": "user-123",
            "name": "Bach",
            "nativeLanguage": "vi",
            "responseLanguage": "Vietnamese (Tiếng Việt)",
            "level": "A1",
            "goal": "Workplace Communication",
        },
        "tutor": {
            "id": 3,
            "name": "Nova",
            "personality": ["warm", "patient"],
        },
    }


@pytest.fixture
def agent_main_source() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


@pytest.fixture
def context_client_source() -> str:
    return (AGENT_DIR / "context_client.py").read_text(encoding="utf-8")


@pytest.fixture
def progress_persist_source() -> str:
    return (AGENT_DIR / "progress_persist.py").read_text(encoding="utf-8")
