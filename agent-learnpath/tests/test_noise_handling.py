"""Lock for the 2026-06-01 environmental-noise hardening (LearnPath Tab 1).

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


def test_vad_activation_threshold_raised():
    assert "activation_threshold=0.75" in AGENT_MAIN
    assert "activation_threshold=0.7," not in AGENT_MAIN, "old 0.7 must be gone"


def test_vad_min_speech_duration_raised():
    assert "min_speech_duration=0.4" in AGENT_MAIN
    assert "min_speech_duration=0.3" not in AGENT_MAIN, "old 0.3 must be gone"
