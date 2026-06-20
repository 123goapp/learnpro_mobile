"""Behavioural tests for the environment-noise nudge monitor (2026-06-20).

`NoiseMonitor` decides WHEN the tutor should gently suggest the learner move to
a quieter space, from the noise signals the agent already drops at the STT
chokepoint. Pure module → drive it with an INJECTED clock (`now` passed in) so
timing is deterministic, no sleeps.

Locks the product guarantees:
  * a quiet/normal session NEVER nudges (no false alarms);
  * a clear noisy burst nudges exactly ONCE, then respects cooldown + a hard
    per-session cap (never nags);
  * "mostly real speech with a little noise" does NOT nudge (ratio guard);
  * a few stray noise blips below the floor do NOT nudge (absolute floor);
  * old noise outside the window is forgotten;
  * the kill-switch + env knobs work.
"""

from __future__ import annotations

from noise_monitor import NoiseMonitor, poll_interval_s


def _mon(**over):
    # Small, explicit thresholds so tests don't depend on env/defaults.
    base = dict(
        enabled=True,
        window_s=90.0,
        min_noise_events=5,
        noise_ratio=0.6,
        cooldown_s=240.0,
        max_nudges=2,
    )
    base.update(over)
    return NoiseMonitor(**base)


def _feed(mon, *, noise=0, clean=0, at=0.0):
    for _ in range(noise):
        mon.record_noise(at)
    for _ in range(clean):
        mon.record_clean(at)


def test_quiet_session_never_nudges():
    mon = _mon()
    _feed(mon, clean=30, at=10.0)
    assert mon.should_nudge(11.0) is False


def test_clear_noisy_burst_nudges_once():
    mon = _mon()
    _feed(mon, noise=6, clean=1, at=5.0)  # 6/7 ≈ 0.86 ≥ 0.6, noise ≥ 5
    assert mon.should_nudge(6.0) is True


def test_mostly_real_speech_does_not_nudge():
    # Floor met (5 noise) but the learner is clearly talking → ratio guard blocks.
    mon = _mon()
    _feed(mon, noise=5, clean=20, at=5.0)  # 5/25 = 0.2 < 0.6
    assert mon.should_nudge(6.0) is False


def test_below_floor_does_not_nudge_even_if_all_noise():
    mon = _mon()
    _feed(mon, noise=3, at=5.0)  # 100% noise but < min_noise_events
    assert mon.should_nudge(6.0) is False


def test_self_consuming_does_not_refire_next_tick():
    mon = _mon()
    _feed(mon, noise=6, at=5.0)
    assert mon.should_nudge(6.0) is True
    # Window cleared on fire → immediate re-check is False (no double nudge).
    assert mon.should_nudge(6.5) is False


def test_cooldown_blocks_then_allows_second():
    mon = _mon()
    _feed(mon, noise=6, at=5.0)
    assert mon.should_nudge(6.0) is True  # 1st

    # New noisy burst still inside cooldown (240s) → blocked.
    _feed(mon, noise=6, at=30.0)
    assert mon.should_nudge(31.0) is False

    # After cooldown elapses, a fresh burst nudges again (2nd).
    _feed(mon, noise=6, at=300.0)
    assert mon.should_nudge(301.0) is True


def test_hard_cap_max_nudges():
    mon = _mon(max_nudges=2)
    _feed(mon, noise=6, at=5.0)
    assert mon.should_nudge(6.0) is True  # 1
    _feed(mon, noise=6, at=300.0)
    assert mon.should_nudge(301.0) is True  # 2
    _feed(mon, noise=6, at=600.0)
    assert mon.should_nudge(601.0) is False  # capped


def test_old_noise_outside_window_is_forgotten():
    mon = _mon(window_s=90.0)
    _feed(mon, noise=6, at=0.0)
    # 200s later the burst is outside the 90s window → pruned → no nudge.
    assert mon.should_nudge(200.0) is False
    # A fresh burst now does nudge.
    _feed(mon, noise=6, at=205.0)
    assert mon.should_nudge(206.0) is True


def test_disabled_kill_switch_never_nudges():
    mon = _mon(enabled=False)
    _feed(mon, noise=50, at=5.0)
    assert mon.should_nudge(6.0) is False


def test_noise_ratio_now_reports_share():
    mon = _mon()
    _feed(mon, noise=3, clean=1, at=5.0)
    assert abs(mon.noise_ratio_now(6.0) - 0.75) < 1e-9


def test_env_knobs_override_defaults(monkeypatch):
    monkeypatch.setenv("NOISE_NUDGE_ENABLED", "false")
    monkeypatch.setenv("NOISE_WINDOW_S", "45")
    monkeypatch.setenv("NOISE_MIN_EVENTS", "9")
    monkeypatch.setenv("NOISE_RATIO", "0.8")
    monkeypatch.setenv("NOISE_COOLDOWN_S", "120")
    monkeypatch.setenv("NOISE_MAX_NUDGES", "1")
    mon = NoiseMonitor()  # no explicit kwargs → read env
    assert mon.enabled is False
    assert mon.window_s == 45.0
    assert mon.min_noise_events == 9
    assert mon.noise_ratio == 0.8
    assert mon.cooldown_s == 120.0
    assert mon.max_nudges == 1


def test_poll_interval_env_and_floor(monkeypatch):
    monkeypatch.delenv("NOISE_POLL_INTERVAL_S", raising=False)
    assert poll_interval_s() == 5.0  # default
    monkeypatch.setenv("NOISE_POLL_INTERVAL_S", "8")
    assert poll_interval_s() == 8.0
    monkeypatch.setenv("NOISE_POLL_INTERVAL_S", "0")  # typo → floored, never busy-loop
    assert poll_interval_s() == 1.0
