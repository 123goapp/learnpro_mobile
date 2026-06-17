"""In-memory batch buffer — keeps DB writes off the request hot path.

The route handler validates the event, calls `offer(row)` (non-blocking), and
returns 200 immediately. A single background task drains the queue and writes
in batches (flush when `flush_max_rows` are queued OR every `flush_interval_s`).

Design choices for a fire-and-forget telemetry path:
  - `offer` NEVER blocks: if the queue is full (DB slow/down), the row is
    DROPPED and counted — losing telemetry is acceptable, stalling the app is
    not. Drops are logged so silent loss is visible.
  - The sink is injected (`async def sink(rows)`) so tests don't need a real DB.
  - `stop()` flushes whatever is still queued before returning.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Awaitable, Callable

log = logging.getLogger("tracking.buffer")

Sink = Callable[[list[dict[str, Any]]], Awaitable[Any]]


class IngestBuffer:
    def __init__(
        self,
        sink: Sink,
        *,
        flush_max_rows: int = 200,
        flush_interval_s: float = 2.0,
        queue_max: int = 20000,
    ) -> None:
        self._sink = sink
        self._flush_max_rows = max(1, flush_max_rows)
        self._flush_interval_s = max(0.05, flush_interval_s)
        self._queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=queue_max)
        self._task: asyncio.Task | None = None
        self._stopping = False
        # observability counters
        self.dropped = 0
        self.accepted = 0
        self.flushed = 0

    def offer(self, row: dict[str, Any]) -> bool:
        """Non-blocking enqueue. Returns False (and drops) when the queue is full."""
        if self._stopping:
            self.dropped += 1
            return False
        try:
            self._queue.put_nowait(row)
            self.accepted += 1
            return True
        except asyncio.QueueFull:
            self.dropped += 1
            # Log sparsely to avoid log floods under sustained overload.
            if self.dropped % 1000 == 1:
                log.warning("[buffer] queue full — telemetry dropped (total=%d)", self.dropped)
            return False

    async def start(self) -> None:
        if self._task is None:
            self._stopping = False
            self._task = asyncio.create_task(self._run(), name="tracking-flush")

    async def stop(self) -> None:
        """Stop accepting, cancel the loop, then flush whatever remains."""
        self._stopping = True
        if self._task is not None:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        await self._drain_and_flush()

    async def _run(self) -> None:
        loop = asyncio.get_event_loop()
        while True:
            try:
                first = await self._queue.get()
            except asyncio.CancelledError:
                raise
            rows = [first]
            deadline = loop.time() + self._flush_interval_s
            while len(rows) < self._flush_max_rows:
                timeout = deadline - loop.time()
                if timeout <= 0:
                    break
                try:
                    rows.append(await asyncio.wait_for(self._queue.get(), timeout=timeout))
                except asyncio.TimeoutError:
                    break
            await self._flush(rows)

    async def _drain_and_flush(self) -> None:
        rows: list[dict[str, Any]] = []
        while True:
            try:
                rows.append(self._queue.get_nowait())
            except asyncio.QueueEmpty:
                break
        if rows:
            await self._flush(rows)

    async def _flush(self, rows: list[dict[str, Any]]) -> None:
        if not rows:
            return
        try:
            await self._sink(rows)
            self.flushed += len(rows)
        except Exception as e:  # noqa: BLE001 — a failed flush must not kill the loop
            log.warning("[buffer] flush failed (%d rows): %s", len(rows), e)
