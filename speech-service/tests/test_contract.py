"""Contract tests — the exact request/response shape the iOS app relies on.

Path/method/body mirror `EndPoint.speech` + `SpeechBody` in the app; the success
response MUST be raw audio bytes (not JSON), and the synthesis call must carry
the requested voice + the input text + (for gpt-4o-mini-tts) the tone
instructions.
"""

from __future__ import annotations

from conftest import make_token

PATH = "/now/v1/ai-proxy/text-to-speech"


def _body(content="Hello world", **over):
    b = {
        "content": content,
        "voice": "alloy",
        "instructions": "Speak in a cheerful tone",
        "stream": False,
        "type": "openai",
    }
    b.update(over)
    return b


def test_returns_raw_audio_bytes_on_success(make_client, rsa_keys):
    client, _ = make_client()
    r = client.post(
        PATH,
        json=_body("Good morning"),
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    assert r.status_code == 200
    # Body is the raw mp3 bytes (our fake encodes the input after an ID3 tag).
    assert r.content == b"ID3" + b"Good morning"
    assert r.headers["content-type"].startswith("audio/")


def test_passes_voice_input_and_instructions_to_openai(make_client, rsa_keys):
    client, app = make_client()
    client.post(
        PATH,
        json=_body("Practice time", voice="nova"),
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    call = app.state.openai.audio.speech.calls[-1]
    assert call["voice"] == "nova"
    assert call["input"] == "Practice time"
    assert call["model"] == "gpt-4o-mini-tts"
    assert call["response_format"] == "mp3"
    assert call["instructions"] == "Speak in a cheerful tone"


def test_empty_content_is_400(make_client, rsa_keys):
    client, _ = make_client()
    r = client.post(
        PATH,
        json=_body("   "),
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    assert r.status_code == 400
    assert r.json()["code"] == 400


def test_overlong_content_is_400(make_client, rsa_keys):
    client, _ = make_client(max_chars=10)
    r = client.post(
        PATH,
        json=_body("x" * 50),
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    assert r.status_code == 400


def test_synth_failure_is_502_json(make_client, rsa_keys):
    client, _ = make_client(RuntimeError("openai boom"))
    r = client.post(
        PATH,
        json=_body("Hi"),
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    assert r.status_code == 502
    assert r.json()["code"] == 502


def test_health_ok(make_client):
    client, _ = make_client()
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_tts1_model_drops_instructions(make_client, rsa_keys):
    # tts-1 ignores `instructions`; the service must NOT forward it (avoids 400).
    client, app = make_client(model="tts-1")
    client.post(
        PATH,
        json=_body("Hello"),
        headers={"Authorization": f"Bearer {make_token(rsa_keys)}"},
    )
    call = app.state.openai.audio.speech.calls[-1]
    assert "instructions" not in call
