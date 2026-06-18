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
CONFIG = (ROOT / "config.py").read_text(encoding="utf-8")


# ── Layer A: DTLN noise suppression ──────────────────────────────────


def test_dtln_in_requirements():
    assert "livekit-plugins-dtln" in REQUIREMENTS


def test_dtln_import_is_guarded():
    """Import must be guarded so the module still loads without the plugin."""
    assert "from livekit.plugins import dtln" in AGENT_MAIN
    assert "_DTLN_AVAILABLE" in AGENT_MAIN


def test_noise_cancellation_removed_demo_parity():
    """Đường A (2026-06-11): DTLN noise suppression REMOVED — it distorted the
    speech signal. The local Silero VAD gate (batch STT) rejects room noise
    without touching the signal. Lock it OUT."""
    assert "noise_cancellation=dtln.noise_suppression()" not in AGENT_MAIN


# ── Đường A (2026-06-11): noise gate via BATCH STT + local Silero VAD ─


def test_vad_is_env_tunable_noise_gate():
    """Silero VAD reads from config (ENV-tunable). In BATCH mode it is THE
    local gate that rejects room noise before audio is sent to OpenAI."""
    assert "activation_threshold=cfg.silero_activation_threshold" in AGENT_MAIN
    assert "min_speech_duration=cfg.silero_min_speech_duration" in AGENT_MAIN
    assert "silero_activation_threshold: float = 0.6" in CONFIG
    assert 'os.environ.get("SILERO_ACTIVATION_THRESHOLD"' in CONFIG
    # 2026-06-18: min_speech default = 0.1 (bắt từ ngắn Hi/Hello). Cấm 0.4 quay lại.
    assert "silero_min_speech_duration: float = 0.1" in CONFIG
    assert "silero_min_speech_duration: float = 0.4" not in CONFIG


def test_stt_mode_batch_default_no_near_field():
    """BATCH gpt-4o-transcribe by default (config-driven). near_field REMOVED
    (it suppressed speech unless the mic was at the mouth). server_vad
    turn_detection only exists in the realtime fallback branch."""
    assert "_build_stt(cfg)" in AGENT_MAIN
    assert "cfg.stt_use_realtime" in AGENT_MAIN
    assert 'kwargs["use_realtime"] = False' in AGENT_MAIN  # batch (default)
    assert 'kwargs["use_realtime"] = True' in AGENT_MAIN  # realtime fallback
    assert "noise_reduction_type=cfg" not in AGENT_MAIN
    assert "stt_use_realtime: bool = False" in CONFIG


def test_multilingual_turn_detector_kept():
    """KEEP MultilingualModel (unlike Freetalk) — LearnPath has an FSM +
    Azure scoring that rely on turn-taking."""
    assert 'session_kwargs["turn_detection"] = MultilingualModel()' in AGENT_MAIN


def test_stt_vad_knobs_env_overridable():
    """Realtime-fallback server-VAD knobs stay env-tunable (no rebuild)."""
    assert 'os.environ.get("STT_VAD_THRESHOLD"' in CONFIG
    assert 'os.environ.get("STT_USE_REALTIME"' in CONFIG
