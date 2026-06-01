"""Behavioral lock for the voice-STT-silent regression (2026-05-31).

The static `test_stt_pins_use_realtime_true` in test_agent_main_regression.py
only checks the SOURCE STRING contains `use_realtime=True`. That alone is
insufficient — it doesn't catch:

  * A future `livekit-plugins-openai` upgrade that changes the mapping
    `use_realtime=True → STTCapabilities(streaming=True, interim_results=True)`.
  * A future refactor that passes `use_realtime=True` but ALSO passes a
    kwarg that overrides capabilities (e.g. `streaming=False` if such a
    kwarg is ever added).
  * A typo like `use_realtime="true"` (string instead of bool) — would
    string-match the regex but be falsy at runtime.

This test actually CONSTRUCTS the STT instance and asserts the resulting
capabilities. It is a behavioral assertion against the real plugin code
shipped in the container.

Skipped automatically if `livekit-plugins-openai` is not installed in the
local environment (e.g. local dev without the agent runtime deps). On
CI / inside the container, this test runs and protects the fix.
"""

from __future__ import annotations

import os

import pytest

try:
    from livekit.plugins import openai as _openai_plugin

    _PLUGIN_AVAILABLE = True
except Exception:  # pragma: no cover - local dev without plugin
    _PLUGIN_AVAILABLE = False


# Provide a dummy key for the constructor — STT() ctor doesn't make API
# calls, but `openai.AsyncClient` complains if neither api_key nor env is
# given. Use a placeholder; don't ever hit the API.
_DUMMY_KEY = os.environ.get("OPENAI_API_KEY", "sk-test-do-not-use")


@pytest.mark.skipif(
    not _PLUGIN_AVAILABLE,
    reason="livekit-plugins-openai not installed in this environment",
)
def test_stt_with_use_realtime_true_advertises_streaming():
    """`use_realtime=True` must produce `STTCapabilities.streaming=True`.

    Without this, livekit-agents wraps the STT in a non-streaming adapter
    that, combined with our agent-level Silero VAD + `gpt-4o-transcribe`,
    silently drops audio chunks → NO `user_input_transcribed` events.
    """
    stt = _openai_plugin.STT(
        model="gpt-4o-transcribe",
        detect_language=True,
        prompt="test bilingual prompt",
        use_realtime=True,
        api_key=_DUMMY_KEY,
    )
    caps = stt.capabilities
    assert caps.streaming is True, (
        "STT.capabilities.streaming MUST be True. If this fails after a "
        "plugin upgrade, the new version changed how `use_realtime=True` "
        "maps to capabilities — investigate before relaxing."
    )


@pytest.mark.skipif(
    not _PLUGIN_AVAILABLE,
    reason="livekit-plugins-openai not installed in this environment",
)
def test_stt_with_use_realtime_true_advertises_interim_results():
    """`use_realtime=True` must also produce `interim_results=True`.

    Without interim results, transcripts only emit at full turn end (after
    `max_endpointing_delay=8.0s` of silence). User sees no feedback while
    speaking and perceives the system as broken. iOS UI also depends on
    seeing the bubble within ~500ms of speech start.
    """
    stt = _openai_plugin.STT(
        model="gpt-4o-transcribe",
        detect_language=True,
        prompt="test bilingual prompt",
        use_realtime=True,
        api_key=_DUMMY_KEY,
    )
    caps = stt.capabilities
    assert caps.interim_results is True, (
        "STT.capabilities.interim_results MUST be True so iOS gets early "
        "user bubble paint and the agent endpoint detector has signal."
    )


@pytest.mark.skipif(
    not _PLUGIN_AVAILABLE,
    reason="livekit-plugins-openai not installed in this environment",
)
def test_stt_default_use_realtime_is_FALSE_in_plugin_1_5_x():
    """Pin the OBSERVED plugin default so an upgrade that flips the
    default to `True` is detected (then we could simplify and drop the
    explicit kwarg). If this test fails, it's GOOD NEWS — verify the
    plugin upgrade and consider removing `use_realtime=True` everywhere.

    Until then, keep `use_realtime=True` explicit so production behavior
    is independent of plugin defaults.
    """
    stt = _openai_plugin.STT(
        model="gpt-4o-transcribe",
        detect_language=True,
        prompt="test",
        api_key=_DUMMY_KEY,
        # no use_realtime kwarg → uses plugin default
    )
    caps = stt.capabilities
    assert caps.streaming is False, (
        "Plugin default changed: STT.capabilities.streaming is now True "
        "without explicit `use_realtime=True`. Verify and consider "
        "simplifying agent_main.py."
    )
