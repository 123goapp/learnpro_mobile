"""
2026-06-14: ElevenLabs HẾT QUOTA → tutor Premium mất tiếng (try/except cũ chỉ bắt
lỗi INIT, không bắt lỗi runtime synth như quota_exceeded). `_build_tts` giờ dựng
FallbackAdapter([ElevenLabs, OpenAI(openaiVoice tương ứng tutor)]) → ElevenLabs
lỗi/quota lúc synth tự rớt OpenAI (không mất tiếng). Source-scan lock.
"""
import os

_SRC = open(
    os.path.join(os.path.dirname(__file__), "..", "agent_main.py"), encoding="utf-8"
).read()


def test_fallback_adapter_imported_guarded():
    assert "from livekit.agents.tts import FallbackAdapter" in _SRC
    assert "_TTS_FALLBACK_OK" in _SRC


def test_build_tts_wraps_elevenlabs_with_openai_fallback():
    i = _SRC.index("def _build_tts(")
    body = _SRC[i : i + 1700]
    # giọng OpenAI tương ứng tutor (backend trả) dùng cho cả nhánh thuần lẫn fallback
    assert 'tts_cfg.get("openaiVoice")' in body
    assert "openai_tts = openai.TTS(" in body
    # ElevenLabs làm chính + OpenAI làm fallback qua FallbackAdapter
    assert "_TTSFallbackAdapter([eleven_tts, openai_tts])" in body
    assert "if _TTS_FALLBACK_OK:" in body
