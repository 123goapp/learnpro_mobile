"""Capture the learner's audio in a rolling buffer at 16kHz mono PCM (Azure-compatible).

Ported VERBATIM from linaoi-demo/agent/audio_capture.py. Used by Azure
pronunciation assessment — when the learner speaks an English sentence,
we look back ~3-12s in the rolling buffer to grab the recent utterance.
"""

import asyncio
import logging
import time
from collections import deque

from livekit import rtc

logger = logging.getLogger("audio-capture")

AZURE_SAMPLE_RATE = 16000


class UserAudioCapture:
    """Subscribes to a participant's audio track and keeps the last N seconds
    of audio resampled to 16kHz mono PCM 16-bit (the format Azure expects)."""

    def __init__(self, max_seconds: float = 15.0):
        self.max_seconds = max_seconds
        # Each entry: (timestamp_seconds, raw_pcm_bytes)
        self._chunks: deque[tuple[float, bytes]] = deque()
        self._lock = asyncio.Lock()
        self._resampler: rtc.AudioResampler | None = None
        self._input_rate: int = 0
        self._consume_task: asyncio.Task | None = None
        self._stopped = False

    def attach(self, room: rtc.Room, participant_identity: str):
        """Subscribe to the named participant's audio track (sync — registers handlers)."""

        def _start_if_audio(track: rtc.Track):
            if track.kind == rtc.TrackKind.KIND_AUDIO and self._consume_task is None:
                self._consume_task = asyncio.create_task(self._consume(track))
                logger.info(f"🎙️  Started audio capture for {participant_identity}")

        # Check tracks already subscribed
        for rp in room.remote_participants.values():
            if rp.identity != participant_identity:
                continue
            for pub in rp.track_publications.values():
                if pub.track:
                    _start_if_audio(pub.track)

        @room.on("track_subscribed")
        def on_sub(track: rtc.Track, _pub, p: rtc.RemoteParticipant):
            if p.identity == participant_identity:
                _start_if_audio(track)

    async def _consume(self, track: rtc.Track):
        stream = rtc.AudioStream.from_track(track=track)
        try:
            async for ev in stream:
                if self._stopped:
                    break
                pcm_bytes = self._frame_to_azure_bytes(ev.frame)
                if pcm_bytes:
                    async with self._lock:
                        self._chunks.append((time.time(), pcm_bytes))
                        self._trim()
        except asyncio.CancelledError:
            pass
        except Exception as e:
            logger.error(f"Audio consume error: {e}", exc_info=True)

    def _frame_to_azure_bytes(self, frame: rtc.AudioFrame) -> bytes:
        # Lazy-init resampler (input_rate known from first frame)
        if self._resampler is None or self._input_rate != frame.sample_rate:
            self._input_rate = frame.sample_rate
            self._resampler = rtc.AudioResampler(
                input_rate=frame.sample_rate,
                output_rate=AZURE_SAMPLE_RATE,
                num_channels=1,
            )

        # Downmix to mono if needed (raw 16-bit PCM interleaved)
        src_frame = frame
        if frame.num_channels > 1:
            try:
                import array
                samples = array.array("h")
                samples.frombytes(bytes(frame.data))
                mono = array.array(
                    "h",
                    [
                        int(sum(samples[i:i + frame.num_channels]) / frame.num_channels)
                        for i in range(0, len(samples), frame.num_channels)
                    ],
                )
                src_frame = rtc.AudioFrame(
                    data=mono.tobytes(),
                    sample_rate=frame.sample_rate,
                    num_channels=1,
                    samples_per_channel=frame.samples_per_channel,
                )
            except Exception as e:
                logger.warning(f"Mono downmix failed: {e}; using first channel only")
                return b""

        resampled_frames = self._resampler.push(src_frame)
        out = bytearray()
        for rf in resampled_frames:
            out += bytes(rf.data)
        return bytes(out)

    def _trim(self):
        now = time.time()
        while self._chunks and now - self._chunks[0][0] > self.max_seconds:
            self._chunks.popleft()

    async def get_recent_audio(self, seconds: float) -> bytes:
        """Return the last `seconds` of buffered PCM bytes (16kHz mono 16-bit)."""
        async with self._lock:
            now = time.time()
            cutoff = now - seconds
            return b"".join(chunk for (t, chunk) in self._chunks if t >= cutoff)

    async def stop(self):
        self._stopped = True
        if self._consume_task:
            self._consume_task.cancel()
            try:
                await self._consume_task
            except asyncio.CancelledError:
                pass
