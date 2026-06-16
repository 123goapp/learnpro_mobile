"""
2026-06-14: ElevenLabs HẾT QUOTA → tutor Premium mất tiếng → `_build_tts` dựng
FallbackAdapter([ElevenLabs, OpenAI(openaiVoice)]) → lỗi NGẮT QUÃNG giữa phiên tự
rớt OpenAI (không mất tiếng).

2026-06-15: key có thể CHẾT 100% (401) → FallbackAdapter churn (retry+recovery
mỗi lượt) → kickoff kẹt → STT câm → thêm cờ thủ công `TTS_DISABLE_ELEVENLABS`
(kill-switch) bỏ HẲN EL.

2026-06-16: probe TỰ ĐỘNG — `_build_tts` (async) PROBE key+voice EL 1 lần lúc
start qua `tts_probe.elevenlabs_voice_healthy`; KHÔNG healthy (401/404/quota/mạng)
→ OpenAI thẳng CẢ phiên (không cần set env tay). Cờ env GIỮ làm kill-switch
thủ công (check TRƯỚC probe). Source-scan lock.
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
    assert "await _build_tts(" in _SRC


def test_build_tts_wraps_elevenlabs_with_openai_fallback():
    body = _build_tts_body()
    assert 'tts_cfg.get("openaiVoice")' in body
    assert "openai_tts = openai.TTS(" in body
    assert "_TTSFallbackAdapter([eleven_tts, openai_tts])" in body
    assert "if _TTS_FALLBACK_OK:" in body


def test_tts_disable_elevenlabs_env_flag_forces_openai():
    """2026-06-15 kill-switch thủ công vẫn GIỮ: cờ env đứng TRƯỚC nhánh elevenlabs
    + return openai_tts khi bật."""
    body = _build_tts_body()
    assert 'os.environ.get("TTS_DISABLE_ELEVENLABS"' in body
    assert body.index("TTS_DISABLE_ELEVENLABS") < body.index('provider == "elevenlabs"')
    assert "return openai_tts" in body


def test_build_tts_probes_after_env_flag_before_elevenlabs_init():
    """2026-06-16 probe TỰ ĐỘNG: chạy SAU env-flag, TRƯỚC `_elevenlabs.TTS`;
    unhealthy → return openai_tts thẳng (bỏ EL cả phiên)."""
    body = _build_tts_body()
    assert "if not await elevenlabs_voice_healthy(" in body
    # cờ thủ công (kill-switch) đứng trước probe tự động
    assert body.index("TTS_DISABLE_ELEVENLABS") < body.index("elevenlabs_voice_healthy(")
    # probe đứng trước khi init ElevenLabs
    assert body.index("elevenlabs_voice_healthy(") < body.index("_elevenlabs.TTS(")


def test_tts_prewarmed_before_kickoff():
    """2026-06-16: TTS cold-start (TTFB ~2.9s vs ~0.8s warm) làm câu mở đầu giật/lag.
    Làm ấm connection TTS bằng synth throwaway TRƯỚC kickoff (fire-and-forget)."""
    assert "async def _prewarm_tts(" in _SRC
    assert "asyncio.create_task(_prewarm_tts(" in _SRC
    assert ".synthesize(" in _SRC
    assert "tts=_tts" in _SRC
