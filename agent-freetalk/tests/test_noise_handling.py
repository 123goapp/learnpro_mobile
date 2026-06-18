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


def test_noise_cancellation_removed_for_demo_parity():
    """Đường A (2026-06-11): DTLN noise suppression REMOVED — it distorted the
    speech signal → transcription errors. The Demo (pro_free_talk) runs with
    NO noise cancellation. Lock it out so it doesn't get re-wired."""
    assert "noise_cancellation=dtln.noise_suppression()" not in AGENT_MAIN


# ── Đường A: VAD matches the Demo exactly ────────────────────────────


def test_vad_is_env_tunable_noise_gate():
    """Silero VAD reads from config (ENV-tunable) so the noise/accuracy
    balance can be tuned with a restart (no rebuild). activation raised to 0.6
    for noise; min_speech LOWERED to 0.1 (2026-06-18) to catch short words
    like Hi/Hello (0.4 cũ cắt mất chúng)."""
    assert "activation_threshold=cfg.silero_activation_threshold" in AGENT_MAIN
    assert "min_speech_duration=cfg.silero_min_speech_duration" in AGENT_MAIN
    assert "min_silence_duration=cfg.silero_min_silence_duration" in AGENT_MAIN
    # Hard-coded Demo value must be gone (now env-driven).
    assert "activation_threshold=0.42" not in AGENT_MAIN
    # Config defaults + env overrides present.
    assert "silero_activation_threshold: float = 0.6" in CONFIG
    # 2026-06-18: min_speech default = 0.1 (bắt từ ngắn). Cấm 0.4 quay lại.
    assert "silero_min_speech_duration: float = 0.1" in CONFIG
    assert "silero_min_speech_duration: float = 0.4" not in CONFIG
    assert 'os.environ.get("SILERO_ACTIVATION_THRESHOLD"' in CONFIG
    assert 'os.environ.get("SILERO_MIN_SPEECH_S"' in CONFIG
    assert 'os.environ.get("SILERO_MIN_SILENCE_S"' in CONFIG


# ── Đường A: STT stripped back toward the Demo's bare gpt-4o-transcribe ─


def test_stt_no_near_field_noise_reduction():
    """near_field made OpenAI suppress anything not at the mouth — the Demo
    recognises at a distance precisely because it does NOT set this."""
    assert "noise_reduction_type=cfg" not in AGENT_MAIN


def test_stt_server_vad_threshold_gate():
    """#1 noise gate (2026-06-11): server_vad turn_detection is re-added with a
    RAISED, ENV-tunable threshold ONLY (NOT near_field) to reject quiet room
    noise without distorting the speech signal."""
    assert '"type": "server_vad"' in AGENT_MAIN
    assert '"threshold": cfg.stt_vad_threshold' in AGENT_MAIN
    assert '"silence_duration_ms": cfg.stt_vad_silence_ms' in AGENT_MAIN
    # Default raised above the plugin's lax 0.5, env-overridable.
    assert "stt_vad_threshold: float = 0.7" in CONFIG
    assert 'os.environ.get("STT_VAD_THRESHOLD"' in CONFIG
    # near_field must STILL be out (it was the accuracy killer, not the gate).
    assert "noise_reduction_type=cfg" not in AGENT_MAIN


def test_stt_mode_is_config_driven_batch_default():
    """2026-06-11 batch test (verified live): gpt-4o-transcribe BATCH works on
    1.5.x and rejects room noise much better than realtime (the local Silero
    VAD gates audio before it's sent to OpenAI — like the 1.4.3 Demo). STT mode
    is now config-driven, default BATCH; realtime stays available via ENV as a
    fallback. Both branches must exist."""
    assert "_build_stt(cfg)" in AGENT_MAIN
    assert "cfg.stt_use_realtime" in AGENT_MAIN
    # batch branch (default) + realtime branch (fallback) both present
    assert 'kwargs["use_realtime"] = False' in AGENT_MAIN
    assert 'kwargs["use_realtime"] = True' in AGENT_MAIN
    # config default batch + env override
    assert "stt_use_realtime: bool = False" in CONFIG
    assert 'os.environ.get("STT_USE_REALTIME"' in CONFIG


def test_no_multilingual_turn_detector():
    """MultilingualModel EOU detector REMOVED — it clipped sentence tails.
    The Demo uses plain VAD endpointing."""
    assert 'session_kwargs["turn_detection"] = MultilingualModel()' not in AGENT_MAIN
