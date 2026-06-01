"""Shared fixtures for agent-roleplay regression tests.

Mirrors `agent-learnpath/tests/conftest.py`: stubs `livekit.rtc` in
sys.modules so events / audio_capture import-time references resolve
without installing the real livekit packages.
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
def sample_roleplay_context() -> dict:
    """Demo-shape roleplay context — matches what the backend's
    /internal/agent-context/roleplay/{id} returns."""
    return {
        "roleplay": {
            "id": 1,
            "name": "Meeting someone for the first time",
            "scenario": "Two strangers introduce themselves at a coffee shop.",
            "roleAI": "New friend",
            "roleLearner": "You",
            "openingLine": "Hi! Are you new here?",
            "typeLearning": "LEARNING",
            "tasks": [
                {"id": 1, "taskOrder": 1, "title": "Greet & name",
                 "content": "Say hello and your name.",
                 "example": "Hi, I'm Mike."},
                {"id": 2, "taskOrder": 2, "title": "Where from",
                 "content": "Say where you are from.",
                 "example": "I'm from New York."},
                {"id": 3, "taskOrder": 3, "title": "Ask back",
                 "content": "Ask the other person's name.",
                 "example": "What is your name?"},
            ],
        },
        "curated": {
            "taskHints": {},
            "openingVariants": [],
            "successCriteria": {"minTurns": 3},
        },
        "user": {"nativeLanguage": "vi"},
        "parentLesson": None,
    }


@pytest.fixture
def agent_main_source() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
