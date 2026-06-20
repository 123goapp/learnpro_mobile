"""Source-lock: the environment-noise nudge is wired into THIS agent (2026-06-20).

The decision logic is unit-tested in `test_noise_monitor.py`; here we pin the
INTEGRATION into `agent_main.py` so a future STT/agent refactor cannot silently
drop it — the same static defence-in-depth that has caught past "mic dead"
NameErrors. We scan source text (no import) so livekit need not be installed.
"""

from __future__ import annotations

from pathlib import Path

SRC = (Path(__file__).resolve().parent.parent / "agent_main.py").read_text(encoding="utf-8")


def test_noise_monitor_imported():
    assert "from noise_monitor import NoiseMonitor, poll_interval_s" in SRC


def test_stt_node_counts_noise_and_clean():
    # stt_node feeds the monitor: noise on drop/empty FINAL, clean on real speech.
    assert "_mon.record_noise(" in SRC
    assert "_mon.record_clean(" in SRC
    assert 'getattr(self, "_noise_monitor", None)' in SRC
    # Count FINAL transcripts only (don't double-count interim/preflight).
    assert "stt.SpeechEventType.FINAL_TRANSCRIPT" in SRC


def test_background_watcher_nudges_via_generate_reply():
    assert "async def _noise_watcher()" in SRC
    assert "_noise_monitor.should_nudge(" in SRC
    assert "session.generate_reply(" in SRC
    # The monitor instance is attached to the agent whose stt_node records into it.
    assert "agent._noise_monitor = _noise_monitor" in SRC


def test_watcher_cancelled_on_shutdown():
    assert "_cancel_noise_watch" in SRC
    assert "add_shutdown_callback(_cancel_noise_watch)" in SRC


def test_nudge_spoken_in_a_learner_language():
    # FE-impact=0: SPOKEN nudge only, in the tutor's speaking language
    # (response_language for the learning agents; native_language for roleplay).
    assert ("{response_language}" in SRC) or ("{native_language}" in SRC)
