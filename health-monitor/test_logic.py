"""Smoke test logic state machine + format tin nhắn + deep validators (không gọi mạng)."""
import httpx

from app.checker import (
    CheckResult, _eval_audio, _eval_translation,
    _eval_openai_models, _eval_elevenlabs_subscription,
)
from app.config import ServiceCfg
from app.state import MonitorState, evaluate_cycle
from app.notifier import (
    build_alert_message, build_healthy_message, build_recovery_message,
)

TZ = "Asia/Ho_Chi_Minh"
ORDER = ["A", "B", "C"]


def res(ok_map):
    return [CheckResult(n, ok, reason) for n, (ok, reason) in ok_map.items()]


def test_threshold_and_recovery():
    st = MonitorState(failure_threshold=2)
    all_ok = res({"A": (True, ""), "B": (True, ""), "C": (True, "")})
    one_bad = res({"A": (True, ""), "B": (False, "HTTP 500"), "C": (True, "")})

    d = evaluate_cycle(st, all_ok, ORDER)
    assert d.action == "none" and d.pass_count == 3, d

    d = evaluate_cycle(st, one_bad, ORDER)
    assert d.action == "none" and not st.is_down, ("lần 1 không alert", d)

    d = evaluate_cycle(st, one_bad, ORDER)
    assert d.action == "alert" and st.is_down, ("lần 2 phải alert", d)

    d = evaluate_cycle(st, one_bad, ORDER)
    assert d.action == "alert", d

    d = evaluate_cycle(st, all_ok, ORDER)
    assert d.action == "recovery" and not st.is_down, ("phải recovery", d)

    d = evaluate_cycle(st, all_ok, ORDER)
    assert d.action == "none", d
    print("PASS: threshold + recovery")


def test_merge_two_cadences():
    """Liveness check subset {A,B}, deep check {C} — gộp đúng vào 1 trạng thái."""
    st = MonitorState(failure_threshold=2)
    order = ["A", "B", "C"]
    # nhịp liveness: A,B ok (C chưa có)
    d = evaluate_cycle(st, res({"A": (True, ""), "B": (True, "")}), order)
    assert d.total == 2 and d.action == "none", d
    # nhịp deep: C fail 2 lần -> alert, total giờ = 3
    evaluate_cycle(st, res({"C": (False, "HTTP 429 (TTS lỗi)")}), order)
    d = evaluate_cycle(st, res({"C": (False, "HTTP 429 (TTS lỗi)")}), order)
    assert d.action == "alert" and d.total == 3 and d.pass_count == 2, d
    # deep C hồi phục -> recovery (A,B vẫn ok từ nhịp trước)
    d = evaluate_cycle(st, res({"C": (True, "")}), order)
    assert d.action == "recovery", d
    print("PASS: gộp 2 nhịp liveness + deep")


def _resp(status, content=b"", ctype="", json_body=None):
    headers = {"content-type": ctype} if ctype else {}
    if json_body is not None:
        import json as _j
        content = _j.dumps(json_body).encode()
        headers["content-type"] = "application/json"
    return httpx.Response(status_code=status, content=content, headers=headers)


def test_deep_audio_validator():
    cfg = ServiceCfg(name="TTS", url="x", validate="audio")
    assert _eval_audio(cfg, _resp(200, content=b"\xff\xf3" + b"0" * 500, ctype="audio/mpeg")).ok
    # OpenAI lỗi -> JSON + 200? content-type không phải audio -> FAIL
    assert not _eval_audio(cfg, _resp(200, json_body={"message": "quota"})).ok
    # 429 quota -> FAIL
    r = _eval_audio(cfg, _resp(429, json_body={"message": "rate"}))
    assert not r.ok and "429" in r.reason
    print("PASS: deep validator audio")


def test_deep_translation_validator():
    cfg = ServiceCfg(name="TR", url="x", validate="translation", translate_input="hello")
    ok_body = {"data": {"translatedList": [{"id": 0, "content": "xin chào"}]}}
    assert _eval_translation(cfg, _resp(200, json_body=ok_body)).ok
    # fallback trả lại input "hello" -> FAIL (OpenAI lỗi)
    fb = {"data": {"translatedList": [{"id": 0, "content": "hello"}]}}
    r = _eval_translation(cfg, _resp(200, json_body=fb))
    assert not r.ok and "input" in r.reason
    print("PASS: deep validator translation (bắt fallback)")


def test_provider_openai_validator():
    cfg = ServiceCfg(name="OpenAI", url="x", validate="openai_models", required_model="gpt-5-mini")
    ok = {"data": [{"id": "gpt-4o"}, {"id": "gpt-5-mini"}]}
    assert _eval_openai_models(cfg, _resp(200, json_body=ok)).ok
    # key chết
    r = _eval_openai_models(cfg, _resp(401, json_body={"error": "x"}))
    assert not r.ok and "401" in r.reason
    # mất quyền model (bug 403 gpt-5-mini)
    no_model = {"data": [{"id": "gpt-4o"}]}
    r = _eval_openai_models(cfg, _resp(200, json_body=no_model))
    assert not r.ok and "gpt-5-mini" in r.reason
    print("PASS: provider validator OpenAI (key + model access)")


def test_provider_elevenlabs_validator():
    cfg = ServiceCfg(name="EL", url="x", validate="elevenlabs_subscription", quota_warn_ratio=0.95)
    assert _eval_elevenlabs_subscription(cfg, _resp(200, json_body={"character_count": 100, "character_limit": 10000})).ok
    # key chết
    r = _eval_elevenlabs_subscription(cfg, _resp(401, json_body={}))
    assert not r.ok and "401" in r.reason
    # quota sắp cạn (>=95%)
    r = _eval_elevenlabs_subscription(cfg, _resp(200, json_body={"character_count": 9600, "character_limit": 10000}))
    assert not r.ok and "Quota" in r.reason
    print("PASS: provider validator ElevenLabs (key + quota)")


def test_messages():
    ok = res({"Backend API": (True, ""), "Speech TTS (deep)": (True, "")})
    bad = res({"Backend API": (True, ""), "Speech TTS (deep)": (False, "Không trả audio (content-type: application/json)")})
    h, b, _ = build_healthy_message(ok, TZ)
    assert "Tỷ lệ pass 2/2" in h
    h, b, _ = build_alert_message(bad, TZ)
    assert "1/2" in h and "Error" in b
    print("\n--- ALERT (deep TTS lỗi) ---\n@everyone\n" + h + "\n" + b)
    build_recovery_message(ok, TZ)
    print("PASS: format tin nhắn")


if __name__ == "__main__":
    test_threshold_and_recovery()
    test_merge_two_cadences()
    test_deep_audio_validator()
    test_deep_translation_validator()
    test_provider_openai_validator()
    test_provider_elevenlabs_validator()
    test_messages()
    print("\n✅ TẤT CẢ TEST PASS")
