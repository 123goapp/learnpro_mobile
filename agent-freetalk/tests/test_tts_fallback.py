"""
2026-06-14: ElevenLabs HẾT QUOTA → tutor Premium mất tiếng (try/except cũ chỉ bắt
lỗi INIT, không bắt lỗi runtime synth) → `_build_tts` dựng
FallbackAdapter([ElevenLabs, OpenAI(openaiVoice)]) → lỗi NGẮT QUÃNG giữa phiên tự
rớt OpenAI (không mất tiếng).

2026-06-16: key có thể CHẾT 100% (401) / voice 404 → FallbackAdapter retry EL mỗi
lượt = churn (kẹt kickoff → STT câm). `_build_tts` (async) PROBE key+voice EL 1
lần lúc start qua `tts_probe.elevenlabs_voice_healthy`; KHÔNG healthy → OpenAI
thẳng CẢ phiên (bỏ EL); healthy → giữ FallbackAdapter. Source-scan lock.
"""
import os

_SRC = open(
    os.path.join(os.path.dirname(__file__), "..", "agent_main.py"), encoding="utf-8"
).read()


def _build_tts_body() -> str:
    """Thân hàm _build_tts: từ `def _build_tts(` tới định nghĩa hàm kế (_build_stt)."""
    i = _SRC.index("def _build_tts(")
    j = _SRC.index("def _build_stt(", i)
    return _SRC[i:j]


def test_fallback_adapter_imported_guarded():
    assert "from livekit.agents.tts import FallbackAdapter" in _SRC
    assert "_TTS_FALLBACK_OK" in _SRC


def test_probe_helper_imported():
    assert "from tts_probe import elevenlabs_voice_healthy" in _SRC


def test_build_tts_is_async():
    assert "async def _build_tts(" in _SRC


def test_call_site_awaits_build_tts():
    # call site phải await (đổi từ sync sang async)
    assert "await _build_tts(" in _SRC


def test_build_tts_wraps_elevenlabs_with_openai_fallback():
    body = _build_tts_body()
    # giọng OpenAI tương ứng tutor (backend trả) dùng cho cả nhánh thuần lẫn fallback
    assert 'tts_cfg.get("openaiVoice")' in body
    assert "openai_tts = openai.TTS(" in body
    # ElevenLabs làm chính + OpenAI làm fallback qua FallbackAdapter (lỗi ngắt quãng)
    assert "_TTSFallbackAdapter([eleven_tts, openai_tts])" in body
    assert "if _TTS_FALLBACK_OK:" in body


def test_build_tts_probes_before_elevenlabs_init():
    """Probe key+voice EL 1 lần lúc start; unhealthy → return openai_tts TRƯỚC khi
    dựng `_elevenlabs.TTS` (tránh churn key chết). Khoá await + ordering."""
    body = _build_tts_body()
    assert "if not await elevenlabs_voice_healthy(" in body
    # probe đứng TRƯỚC khi init ElevenLabs
    assert body.index("elevenlabs_voice_healthy(") < body.index("_elevenlabs.TTS(")
    # nhánh unhealthy trả openai_tts thẳng (bỏ EL cả phiên)
    assert "return openai_tts" in body


def test_tts_prewarmed_before_kickoff():
    """2026-06-16: TTS cold-start (TTFB ~2.9s vs ~0.8s warm) làm câu mở đầu giật/lag.
    Làm ấm connection TTS bằng synth throwaway TRƯỚC kickoff (fire-and-forget)."""
    assert "async def _prewarm_tts(" in _SRC
    assert "asyncio.create_task(_prewarm_tts(" in _SRC
    assert ".synthesize(" in _SRC
    # tts truyền vào agent là biến đã prewarm (không build inline await nữa)
    assert "tts=_tts" in _SRC
