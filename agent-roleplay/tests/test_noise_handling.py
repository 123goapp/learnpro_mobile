"""Lock for the 2026-06-01 environmental-noise hardening (RolePlay).

Two layers, both source-level locked here so a future refactor can't
silently drop them:

  A. DTLN in-process noise suppression wired into RoomInputOptions
     (self-hosted alternative to LiveKit Cloud BVC, which does NOT work
     on our self-hosted LiveKit server).
  B. VAD tightened so short / low-energy environmental noise is less
     likely to be mis-detected as learner speech.
"""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AGENT_MAIN = (ROOT / "agent_main.py").read_text(encoding="utf-8")
REQUIREMENTS = (ROOT / "requirements.txt").read_text(encoding="utf-8")
CONFIG = (ROOT / "config.py").read_text(encoding="utf-8")


# ── Layer A: DTLN noise suppression ──────────────────────────────────


def test_dtln_in_requirements():
    assert "livekit-plugins-dtln" in REQUIREMENTS


def test_dtln_import_is_guarded():
    """Import must be guarded so the module still loads without the plugin."""
    assert "from livekit.plugins import dtln" in AGENT_MAIN
    assert "_DTLN_AVAILABLE" in AGENT_MAIN


def test_noise_cancellation_wired_into_room_input():
    assert "noise_cancellation=dtln.noise_suppression()" in AGENT_MAIN
    # Must appear after the RoomInputOptions( opener (i.e. as one of its
    # kwargs in session.start), not somewhere unrelated.
    rio_idx = AGENT_MAIN.index("room_input_options=RoomInputOptions(")
    nc_idx = AGENT_MAIN.index("noise_cancellation=dtln.noise_suppression()")
    assert nc_idx > rio_idx


# ── Layer B: VAD tightening ──────────────────────────────────────────


def test_vad_activation_threshold():
    # Khớp giá trị THỰC trong code (AzureSTT PoC 2026-06-10 đã hạ 0.75→0.5;
    # assert 0.75 cũ là stale, sửa cho đúng để suite xanh).
    assert "activation_threshold=0.5" in AGENT_MAIN
    assert "activation_threshold=0.75" not in AGENT_MAIN


def test_vad_min_speech_duration_catches_short_words():
    # 2026-06-18: 0.2 → 0.1 để bắt từ ngắn (Hi/Hello ~150ms). (assert 0.4 cũ là
    # stale — code thực tế từng là 0.2 sau AzureSTT PoC.)
    assert "min_speech_duration=0.1" in AGENT_MAIN
    assert "min_speech_duration=0.4" not in AGENT_MAIN
    assert "min_speech_duration=0.2" not in AGENT_MAIN


# ── Layer D: far-field / background-voice rejection at the STT itself ─
# DTLN (layer A) only removes non-speech noise; a person talking far away
# is still speech, so it slips through. The real lever is the OpenAI
# Realtime server-side VAD + near_field noise reduction. These lock that
# wiring so a refactor can't silently drop it.


def test_stt_uses_near_field_noise_reduction():
    assert "noise_reduction_type=cfg.stt_noise_reduction" in AGENT_MAIN
    # default must be the aggressive far-speaker-suppressing mode
    assert 'stt_noise_reduction: str = "near_field"' in CONFIG


def test_stt_server_vad_threshold_raised():
    assert 'turn_detection={' in AGENT_MAIN
    assert '"type": "server_vad"' in AGENT_MAIN
    assert '"threshold": cfg.stt_vad_threshold' in AGENT_MAIN
    # default gate must be above the plugin's lax 0.5; baked to 0.8 after
    # 2026-06-01 far-field on-device tuning confirmed 0.8 blocks far voice
    # while keeping the near learner's own speech.
    assert "stt_vad_threshold: float = 0.8" in CONFIG


def test_stt_vad_knobs_env_overridable():
    """Must be tunable via .env (no rebuild) for on-device tuning."""
    assert 'os.environ.get("STT_NOISE_REDUCTION"' in CONFIG
    assert 'os.environ.get("STT_VAD_THRESHOLD"' in CONFIG
    assert 'os.environ.get("STT_VAD_SILENCE_MS"' in CONFIG
