"""Per-user sliding-window rate limiter (in-process).

Keyed on the verified userId (`sub`). In-memory is sufficient: this is a single
container and the limit is abuse-protection (not billing-grade). If it ever
scales horizontally, swap this for Redis — the call-site interface stays the
same.
"""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque


class RateLimiter:
    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, now: float | None = None) -> bool:
        """Record a hit for `key`; return False if it exceeds the window quota."""
        if self.max_requests <= 0:
            return True
        t = time.monotonic() if now is None else now
        cutoff = t - self.window
        with self._lock:
            dq = self._hits[key]
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= self.max_requests:
                return False
            dq.append(t)
            return True
