"""Shared test fixtures + livekit stubbing for agent-freetalk.

Same approach as `agent-roleplay/tests/conftest.py`: stub the `livekit`
package in `sys.modules` so import-time references in `events.py` /
`agent_main.py` resolve without installing the real native libs.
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
def sample_freetalk_context() -> dict:
    """Shape matches `AgentContextService.getFreetalkContext` exactly.

    Used by prompt + agent_main tests so a future backend response
    shape change forces this fixture to update — surfacing breakage at
    test time rather than runtime.
    """
    return {
        "conversation": {
            "id": 42,
            "type": "freetalk",
            "name": "Buổi nói chuyện tối thứ Sáu",
            "timezone": "Asia/Ho_Chi_Minh",
            "startedAt": "2026-05-30T14:00:00Z",
            "lastMessageAt": "2026-05-30T14:30:00Z",
            "exitedAt": "2026-05-30T14:31:00Z",
            "lastSummary": (
                "Bạn đã kể về chuyến đi Đà Lạt cuối tuần. "
                "Mai thích cà phê đen, không thích thời tiết lạnh."
            ),
            "timeAwayMs": 2 * 24 * 3600 * 1000,
            "isFirstSession": False,
        },
        "recentMessages": [
            {"sequence": 1, "userType": "ai", "text": "Hi Mai! How was your trip?", "createdAt": "..."},
            {"sequence": 2, "userType": "user", "text": "It was great, very cold though.", "createdAt": "..."},
            {"sequence": 3, "userType": "ai", "text": "Cold? Tell me more!", "createdAt": "..."},
        ],
        "user": {
            "userId": "user-uuid",
            "name": "Mai",
            "nativeLanguage": "vi",
            "cefr": "A2",
        },
        "tutor": {
            "id": "tutor-uuid",
            "name": "Nova",
            "personality": ["friendly", "warm", "energetic"],
            "speed": "NORMAL",
            "countryCode": "US",
            "gender": "FEMALE",
            "introMessage": "Hi! I'm Nova, your English tutor.",
            "voiceIntro": "Hi! I'm Nova.",
            "responseLanguage": "ENGLISH",
            "responseMode": "CONVERSATIONAL",
            "responseLength": "NORMAL",
            "feedbackStyle": "GENTLE",
            "avatar": "https://...",
        },
        "userTypeEnum": {"user": "user", "ai": "ai"},
    }


@pytest.fixture
def agent_main_source() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")
