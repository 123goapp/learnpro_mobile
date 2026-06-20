"""
Environment-noise nudge monitor (2026-06-20).

Detects a NOISY learning environment by COUNTING the noise signals the agent
already computes at the STT chokepoint (`_FilteredAgent.stt_node`):

  * a transcript dropped as a hallucination / instructional-echo
    (`is_likely_stt_hallucination`) — loud noise that fooled VAD then got
    transcribed into garbage;
  * an EMPTY / whitespace FINAL transcript — VAD thought it was speech (gated
    audio up to STT) but STT recognised nothing → background noise.

When the RATE of these noise events inside a rolling time window is high enough
(an absolute floor AND a ratio vs. clean speech), `should_nudge()` returns True
so a background watcher can have the tutor gently suggest the learner move
somewhere quieter. Throttled by a cooldown + a hard per-session cap so it never
nags, and gated behind an env kill-switch.

Pure module (NO livekit / openai deps) — mirrors `stt_hallucination.py` /
`tts_probe.py` so the decision logic is unit-testable with an injected clock
(`now` is passed in; the caller uses `time.monotonic()`). Every threshold is
env-tunable → tune on the server via `.env` + restart, no rebuild (same
convention as the Silero VAD knobs).
"""

from __future__ import annotations

import os
from collections import deque
from typing import Deque, Optional, Tuple


def _env_float(name: str, default: float) -> float:
    v = os.environ.get(name)
    if v in (None, ""):
        return default
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def _env_int(name: str, default: int) -> int:
    v = os.environ.get(name)
    if v in (None, ""):
        return default
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def _env_bool(name: str, default: bool) -> bool:
    v = os.environ.get(name)
    if v in (None, ""):
        return default
    return v.strip().lower() in ("1", "true", "yes", "on")


def poll_interval_s() -> float:
    """How often the background watcher checks `should_nudge` (seconds).

    Kept here (not in agent_main) so each agent reads the same env knob without
    importing os itself. Floored at 1s so a typo can't busy-loop the watcher."""
    return max(1.0, _env_float("NOISE_POLL_INTERVAL_S", 5.0))


class NoiseMonitor:
    """Rolling-window noise-rate tracker deciding WHEN to nudge the learner.

    Feed events via ``record_noise(now)`` / ``record_clean(now)`` (``now`` =
    ``time.monotonic()``); a background watcher polls ``should_nudge(now)``.
    ``should_nudge`` is SELF-CONSUMING: on a True it arms the cooldown, bumps the
    per-session count and clears the window so the same accumulated noise does
    not re-fire on the very next tick.
    """

    def __init__(
        self,
        *,
        enabled: Optional[bool] = None,
        window_s: Optional[float] = None,
        min_noise_events: Optional[int] = None,
        noise_ratio: Optional[float] = None,
        cooldown_s: Optional[float] = None,
        max_nudges: Optional[int] = None,
    ) -> None:
        self.enabled = _env_bool("NOISE_NUDGE_ENABLED", True) if enabled is None else enabled
        self.window_s = _env_float("NOISE_WINDOW_S", 90.0) if window_s is None else window_s
        self.min_noise_events = (
            _env_int("NOISE_MIN_EVENTS", 5) if min_noise_events is None else min_noise_events
        )
        self.noise_ratio = _env_float("NOISE_RATIO", 0.6) if noise_ratio is None else noise_ratio
        self.cooldown_s = _env_float("NOISE_COOLDOWN_S", 240.0) if cooldown_s is None else cooldown_s
        self.max_nudges = _env_int("NOISE_MAX_NUDGES", 2) if max_nudges is None else max_nudges

        # (timestamp, is_noise) within the rolling window.
        self._events: Deque[Tuple[float, bool]] = deque()
        self._nudges_done = 0
        self._last_nudge_at: Optional[float] = None

    # -- ingest (called from _FilteredAgent.stt_node) -----------------------
    def record_noise(self, now: float) -> None:
        """A noise event: dropped hallucination OR empty/whitespace FINAL."""
        self._add(now, True)

    def record_clean(self, now: float) -> None:
        """A real recognised utterance (non-empty FINAL that passed the filter)."""
        self._add(now, False)

    def _add(self, now: float, is_noise: bool) -> None:
        if not self.enabled:
            return
        self._events.append((now, is_noise))
        self._prune(now)

    def _prune(self, now: float) -> None:
        cutoff = now - self.window_s
        ev = self._events
        while ev and ev[0][0] < cutoff:
            ev.popleft()

    # -- decision (polled by the background watcher) ------------------------
    def _counts(self, now: float) -> Tuple[int, int]:
        self._prune(now)
        noise = sum(1 for _, n in self._events if n)
        clean = len(self._events) - noise
        return noise, clean

    def noise_ratio_now(self, now: float) -> float:
        """Current noise share in the window (0..1) — handy for logging."""
        noise, clean = self._counts(now)
        total = noise + clean
        return (noise / total) if total > 0 else 0.0

    def should_nudge(self, now: float) -> bool:
        """True at most ``max_nudges`` times/session, when recent STT traffic is
        DOMINATED by noise (>= min_noise_events absolute AND >= noise_ratio
        share). Self-consuming: arms cooldown + clears the window on a True."""
        if not self.enabled:
            return False
        if self._nudges_done >= self.max_nudges:
            return False
        if self._last_nudge_at is not None and (now - self._last_nudge_at) < self.cooldown_s:
            return False

        noise, clean = self._counts(now)
        if noise < self.min_noise_events:
            return False
        total = noise + clean
        if total <= 0 or (noise / total) < self.noise_ratio:
            return False

        # Commit: arm cooldown, count it, reset the window so we don't re-fire on
        # the same accumulated noise next tick.
        self._nudges_done += 1
        self._last_nudge_at = now
        self._events.clear()
        return True
