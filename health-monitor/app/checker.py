"""Gọi health-check (liveness + deep) tới các service và đánh giá pass/fail."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass

import httpx

from .auth import get_bearer_token
from .config import ServiceCfg, Settings


@dataclass
class CheckResult:
    name: str
    ok: bool
    reason: str = ""  # lý do lỗi: "HTTP 500", "Timeout 10s", "Connection refused"...


def _eval_status_json(cfg: ServiceCfg, resp: httpx.Response) -> CheckResult:
    """Đánh giá liveness / deep kiểu status_json."""
    if resp.status_code != cfg.expect_status:
        return CheckResult(cfg.name, False, f"HTTP {resp.status_code}")

    if cfg.expect_json:
        try:
            body = resp.json()
        except Exception:
            return CheckResult(cfg.name, False, "Response không phải JSON hợp lệ")
        for key, expected in cfg.expect_json.items():
            actual = body.get(key)
            if actual != expected:
                return CheckResult(
                    cfg.name, False,
                    f"Sai field '{key}': nhận '{actual}', cần '{expected}'",
                )
    return CheckResult(cfg.name, True)


def _eval_audio(cfg: ServiceCfg, resp: httpx.Response) -> CheckResult:
    """Deep-check TTS: phải trả audio bytes thật (không phải JSON lỗi)."""
    if resp.status_code != cfg.expect_status:
        # OpenAI quota/key lỗi -> service trả JSON lỗi + mã != 200
        return CheckResult(cfg.name, False, f"HTTP {resp.status_code} (TTS lỗi)")
    ctype = resp.headers.get("content-type", "")
    if not ctype.lower().startswith("audio"):
        return CheckResult(cfg.name, False, f"Không trả audio (content-type: {ctype or 'rỗng'})")
    if len(resp.content) < 200:  # mp3 hợp lệ luôn lớn hơn nhiều
        return CheckResult(cfg.name, False, f"Audio rỗng/quá ngắn ({len(resp.content)} bytes)")
    return CheckResult(cfg.name, True)


def _eval_translation(cfg: ServiceCfg, resp: httpx.Response) -> CheckResult:
    """Deep-check Translate: bản dịch phải KHÁC input.

    translate-service fallback trả lại text GỐC khi OpenAI lỗi (theo bug log),
    nên chỉ HTTP 200 là chưa đủ — phải xác nhận đã dịch thật sang ngôn ngữ đích.
    """
    if resp.status_code != cfg.expect_status:
        return CheckResult(cfg.name, False, f"HTTP {resp.status_code} (translate lỗi)")
    try:
        body = resp.json()
        translated = body["data"]["translatedList"][0]["content"]
    except Exception:
        return CheckResult(cfg.name, False, "Response sai cấu trúc translatedList")

    source = (cfg.translate_input or "").strip().lower()
    if not translated or not translated.strip():
        return CheckResult(cfg.name, False, "Bản dịch rỗng")
    if translated.strip().lower() == source:
        # OpenAI lỗi -> service fallback trả nguyên text gốc
        return CheckResult(cfg.name, False, "Bản dịch == input (OpenAI lỗi → fallback text gốc)")
    return CheckResult(cfg.name, True)


def _eval_openai_models(cfg: ServiceCfg, resp: httpx.Response) -> CheckResult:
    """Provider-check OpenAI: GET /v1/models — key sống + có quyền required_model."""
    if resp.status_code == 401:
        return CheckResult(cfg.name, False, "OpenAI key chết (401)")
    if resp.status_code != 200:
        return CheckResult(cfg.name, False, f"HTTP {resp.status_code}")
    if cfg.required_model:
        try:
            ids = {m.get("id") for m in resp.json().get("data", [])}
        except Exception:
            return CheckResult(cfg.name, False, "Response /v1/models sai cấu trúc")
        if cfg.required_model not in ids:
            return CheckResult(
                cfg.name, False,
                f"Không có quyền model '{cfg.required_model}' (403/chưa cấp)",
            )
    return CheckResult(cfg.name, True)


def _eval_elevenlabs_subscription(cfg: ServiceCfg, resp: httpx.Response) -> CheckResult:
    """Provider-check ElevenLabs: GET /v1/user/subscription — key sống + còn quota."""
    if resp.status_code == 401:
        return CheckResult(cfg.name, False, "ElevenLabs key chết (401)")
    if resp.status_code != 200:
        return CheckResult(cfg.name, False, f"HTTP {resp.status_code}")
    try:
        body = resp.json()
        used = int(body.get("character_count", 0))
        limit = int(body.get("character_limit", 0))
    except Exception:
        return CheckResult(cfg.name, False, "Response subscription sai cấu trúc")
    if limit > 0 and used / limit >= cfg.quota_warn_ratio:
        return CheckResult(
            cfg.name, False,
            f"Quota sắp cạn {used}/{limit} ký tự ({used / limit:.0%})",
        )
    return CheckResult(cfg.name, True)


_VALIDATORS = {
    "status_json": _eval_status_json,
    "audio": _eval_audio,
    "translation": _eval_translation,
    "openai_models": _eval_openai_models,
    "elevenlabs_subscription": _eval_elevenlabs_subscription,
}


def _build_headers(cfg: ServiceCfg, settings: Settings, jwt_bearer: str | None) -> dict:
    """Gắn auth header phù hợp từng loại check."""
    if cfg.validate == "openai_models":
        return {"Authorization": f"Bearer {settings.openai_api_key}"} if settings.openai_api_key else {}
    if cfg.validate == "elevenlabs_subscription":
        return {"xi-api-key": settings.elevenlabs_api_key} if settings.elevenlabs_api_key else {}
    if cfg.needs_auth and jwt_bearer:
        return {"Authorization": f"Bearer {jwt_bearer}"}
    return {}


async def _check_one(
    client: httpx.AsyncClient,
    cfg: ServiceCfg,
    settings: Settings,
    jwt_bearer: str | None,
) -> CheckResult:
    timeout = cfg.timeout if cfg.timeout is not None else settings.default_timeout
    headers = _build_headers(cfg, settings, jwt_bearer)

    try:
        resp = await client.request(
            cfg.method, cfg.url,
            timeout=timeout,
            json=cfg.body if cfg.body is not None else None,
            headers=headers or None,
        )
        validator = _VALIDATORS.get(cfg.validate, _eval_status_json)
        return validator(cfg, resp)
    except httpx.TimeoutException:
        return CheckResult(cfg.name, False, f"Timeout {int(timeout)}s")
    except httpx.ConnectError:
        return CheckResult(cfg.name, False, "Connection refused")
    except httpx.HTTPError as e:
        return CheckResult(cfg.name, False, f"Lỗi kết nối: {type(e).__name__}")
    except Exception as e:  # noqa: BLE001
        return CheckResult(cfg.name, False, f"Lỗi không xác định: {type(e).__name__}")


async def run_checks(settings: Settings, services: list[ServiceCfg]) -> list[CheckResult]:
    """Chạy song song health-check cho danh sách service truyền vào."""
    if not services:
        return []
    # chỉ mint JWT nếu có service deep cần auth JWT (provider dùng key riêng)
    jwt_bearer = get_bearer_token(settings) if any(s.needs_auth for s in services) else None
    async with httpx.AsyncClient(follow_redirects=True) as client:
        tasks = [_check_one(client, cfg, settings, jwt_bearer) for cfg in services]
        return await asyncio.gather(*tasks)
