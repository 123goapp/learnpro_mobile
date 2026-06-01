"""Shared fixtures for agent-learnpath regression tests.

Tests run WITHOUT installing the heavy livekit / openai / silero stack —
we stub `livekit.rtc` in sys.modules before the agent modules import it.
The stub only provides the symbols the events module touches at import
time; runtime calls (publish_data) get mocked per-test.
"""

from __future__ import annotations

import sys
import types
from pathlib import Path

import pytest

# Put the agent package on sys.path so tests can `import prompt_builder` etc.
AGENT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AGENT_DIR))


def _install_livekit_stub() -> None:
    """Insert a minimal `livekit.rtc` stub into sys.modules so importing
    events.py succeeds even when the real livekit packages aren't on the
    test machine. Real LiveKit behavior is mocked at the test level."""
    if "livekit" in sys.modules:
        return
    livekit_pkg = types.ModuleType("livekit")
    rtc = types.ModuleType("livekit.rtc")

    class _Stub:
        pass

    # Symbols touched at import time by events.py + audio_capture.py.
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
def sample_lesson_dict() -> dict:
    """Demo-shape lesson dict — same shape `prompt_builder.build_system_prompt`
    expects (vocab/grammar/fill_blanks/greeting/...).
    """
    return {
        "id": "1",
        "name": "Hello & Introduce Yourself",
        "level": "A1",
        "description": "Learn to say hello and introduce yourself.",
        "duration_min": 5,
        "vocab": [
            {"word": "Hello", "actions": [True, True, True]},
            {"word": "My name is", "actions": [True, True, True]},
            {"word": "Nice to meet you", "actions": [True, True, True]},
            {"word": "I am from", "actions": [True, True, True]},
            {"word": "How are you", "actions": [True, True, True]},
        ],
        "grammar": {
            "point": "Verb To Be (am/is/are)",
            "example": "I am Sarah. She is my friend.",
            "actions": [True, True],
        },
        "fill_blanks": [
            {"text": "I ___ a student. (am / is / are)"},
            {"text": "She ___ my teacher. (am / is / are)"},
            {"text": "We ___ friends. (am / is / are)"},
        ],
        "greeting": {"text": "Hello", "actions": []},
        "speaking_sentences": [],
    }


@pytest.fixture
def sample_backend_context() -> dict:
    """Mock of the v3 backend's agent-context payload (what
    `_build_lesson_dict_for_prompt` consumes)."""
    return {
        "lesson": {
            "id": 1,
            "title": "Hello & Introduce Yourself",
            "level": 1,
            "description": "Learn to say hello and introduce yourself.",
            "contents": [
                {
                    "contentId": 1,
                    "words": [
                        {"wordId": 1, "text": "Hello"},
                        {"wordId": 2, "text": "My name is"},
                        {"wordId": 3, "text": "Nice to meet you"},
                        {"wordId": 4, "text": "I am from"},
                        {"wordId": 5, "text": "How are you"},
                    ],
                    "grammarPoints": [
                        {
                            "grammarPointId": 1,
                            "grammarPoint": "Verb To Be (am/is/are)",
                            "example": "I am Sarah.",
                        }
                    ],
                }
            ],
        },
        "curated": {
            "fillBlankQuestions": [
                {
                    "sentence": "I ___ a student.",
                    "blank": "am",
                    "choices": ["am", "is", "are"],
                },
                {
                    "sentence": "She ___ my teacher.",
                    "blank": "is",
                    "choices": ["am", "is", "are"],
                },
                {
                    "sentence": "We ___ friends.",
                    "blank": "are",
                    "choices": ["am", "is", "are"],
                },
            ],
            "warmupScript": {
                "opening": "Hello, are you ready?",
                "prompts": [],
            },
            "vocabTeachingNotes": {},
            "grammarExamplesExtended": {},
        },
        "user": {"nativeLanguage": "vi"},
    }


@pytest.fixture
def agent_main_source() -> str:
    """Raw source of agent_main.py for static-pattern regression tests."""
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
