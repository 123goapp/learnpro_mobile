"""Regression (2026-06-17) — Custom RolePlay TTS voice must match the Character the
user chose at creation.

Before: the agent read only `roleplay.openaiVoice`, which is NULL for custom
roleplays → every "My RolePlay" used the single default voice (cfg.openai_tts_voice),
not the chosen Character. Now the backend resolves the voice from
`roleplay.characterId` and returns it in `ctx['tts']`; the agent reads
`tts.openaiVoice` (custom → Character voice; curriculum → scenario voice), with a
fallback to the old scenario field + the cfg default.

Source-scan (TTS wiring lives inline in the livekit-heavy entrypoint).
"""
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent


def _src() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


def test_agent_reads_resolved_tts_voice_from_context():
    src = _src()
    # reads the backend-resolved tts block (Character voice for custom roleplay)
    assert 'rp_ctx.get("tts")' in src
    assert '_tts_block.get("openaiVoice")' in src
    # backward-compatible fallback to the old scenario field, then cfg default
    assert '(rp_ctx.get("roleplay") or {}).get("openaiVoice")' in src
    assert "cfg.openai_tts_voice" in src
    # still whitelisted to valid gpt-4o-mini-tts voices
    assert "_ALLOWED_OPENAI_VOICES" in src
