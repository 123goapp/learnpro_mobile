"""IngestBuffer — async batch behaviour without a real DB.

Driven via asyncio.run so no pytest-asyncio plugin is needed (matching the repo
convention of dependency-light service tests).
"""

from __future__ import annotations

import asyncio

from app.buffer import IngestBuffer


def _run(coro):
    return asyncio.run(coro)


def test_flush_by_max_rows():
    async def go():
        got: list[list] = []

        async def sink(rows):
            got.append(list(rows))

        buf = IngestBuffer(sink, flush_max_rows=3, flush_interval_s=5.0, queue_max=100)
        await buf.start()
        for i in range(3):
            assert buf.offer({"event_name": f"e{i}"}) is True
        await asyncio.sleep(0.15)
        await buf.stop()
        # All 3 were available → flushed as one batch well before the 5s interval.
        assert got and len(got[0]) == 3
        assert buf.flushed == 3

    _run(go())


def test_flush_by_interval():
    async def go():
        got: list[list] = []

        async def sink(rows):
            got.append(list(rows))

        buf = IngestBuffer(sink, flush_max_rows=100, flush_interval_s=0.1, queue_max=100)
        await buf.start()
        buf.offer({"event_name": "solo"})
        await asyncio.sleep(0.3)  # > interval → flushes the single row
        await buf.stop()
        assert got and got[0] == [{"event_name": "solo"}]

    _run(go())


def test_queue_full_drops_without_blocking():
    async def go():
        async def sink(rows):
            pass

        # Not started → nothing drains the queue, so it fills.
        buf = IngestBuffer(sink, queue_max=2)
        assert buf.offer({"a": 1}) is True
        assert buf.offer({"a": 2}) is True
        assert buf.offer({"a": 3}) is False
        assert buf.dropped == 1
        assert buf.accepted == 2

    _run(go())


def test_stop_flushes_remaining():
    async def go():
        got: list[list] = []

        async def sink(rows):
            got.append(list(rows))

        buf = IngestBuffer(sink, flush_max_rows=100, flush_interval_s=5.0, queue_max=100)
        # Enqueue without starting the loop, then stop → drains + flushes.
        buf.offer({"a": 1})
        buf.offer({"a": 2})
        await buf.stop()
        assert sum(len(b) for b in got) == 2

    _run(go())


def test_flush_failure_does_not_kill_loop():
    async def go():
        async def bad_sink(rows):
            raise RuntimeError("db down")

        buf = IngestBuffer(bad_sink, flush_max_rows=1, flush_interval_s=0.1, queue_max=100)
        await buf.start()
        buf.offer({"a": 1})
        await asyncio.sleep(0.15)
        # Loop survived the failed flush — a second offer is still accepted.
        assert buf.offer({"a": 2}) is True
        await buf.stop()
        assert buf.flushed == 0  # both flushes raised

    _run(go())
