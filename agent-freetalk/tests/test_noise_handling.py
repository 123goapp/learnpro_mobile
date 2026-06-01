"""Lock for the 2026-06-01 environmental-noise hardening (Freetalk).

Ported to parity with agent-learnpath / agent-roleplay so a far-away
human voice can't be committed as a learner turn (which made the AI
auto-reply to background speech). All source-level locked here so a
future refactor can't silently drop them:

  A. DTLN in-process noise suppression wired into RoomInputOptions
     (self-hosted alternative to LiveKit Cloud BVC, which does NOT work
     on our self-hosted LiveKit server).
  B. Silero VAD activation threshold tightened.
  D. OpenAI Realtime server-side VAD + near_field noise reduction — the
     real lever for far HUMAN speech under use_realtime=True (DTLN only
     removes non-speech noise; a distant talker is still 'speech').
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
    rio_idx = AGENT_MAIN.index("room_input_options=RoomInputOptions(")
    nc_idx = AGENT_MAIN.index("noise_cancellation=dtln.noise_suppression()")
    assert nc_idx > rio_idx


# ── Layer B: VAD tightening ──────────────────────────────────────────


def test_vad_activation_threshold_raised():
    assert "activation_threshold=0.75" in AGENT_MAIN
    assert "activation_threshold=0.7," not in AGENT_MAIN, "old 0.7 must be gone"


# ── Layer D: far-field / background-voice rejection at the STT itself ─


def test_stt_uses_near_field_noise_reduction():
    assert "noise_reduction_type=cfg.stt_noise_reduction" in AGENT_MAIN
    assert 'stt_noise_reduction: str = "near_field"' in CONFIG


def test_stt_server_vad_threshold_raised():
    assert 'turn_detection={' in AGENT_MAIN
    assert '"type": "server_vad"' in AGENT_MAIN
    assert '"threshold": cfg.stt_vad_threshold' in AGENT_MAIN
    # default gate must be above the plugin's lax 0.5; 0.8 matches the
    # value confirmed by 2026-06-01 far-field on-device tuning.
    assert "stt_vad_threshold: float = 0.8" in CONFIG


def test_stt_vad_knobs_env_overridable():
    """Must be tunable via .env (no rebuild) for on-device tuning."""
    assert 'os.environ.get("STT_NOISE_REDUCTION"' in CONFIG
    assert 'os.environ.get("STT_VAD_THRESHOLD"' in CONFIG
    assert 'os.environ.get("STT_VAD_SILENCE_MS"' in CONFIG
