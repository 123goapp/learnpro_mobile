"""Định dạng và gửi tin nhắn vào Discord qua webhook."""
from __future__ import annotations

import logging
from datetime import datetime
from zoneinfo import ZoneInfo

import httpx

from .checker import CheckResult
from .config import Settings

log = logging.getLogger("notifier")

# màu viền embed Discord
COLOR_GREEN = 0x2ECC71
COLOR_RED = 0xE74C3C


def _now_str(tz: str) -> str:
    return datetime.now(ZoneInfo(tz)).strftime("%H:%M:%S")


def _service_lines(results: list[CheckResult]) -> str:
    lines = []
    for idx, r in enumerate(results, start=1):
        if r.ok:
            lines.append(f"- Service {idx}: {r.name} | Trạng thái done")
        else:
            lines.append(f"- Service {idx}: {r.name} | Trạng thái Error | {r.reason}")
    return "\n".join(lines)


def build_healthy_message(results: list[CheckResult], tz: str) -> tuple[str, str, int]:
    total = len(results)
    header = (
        f"[LearnPro] Check hoạt động hệ thống lúc: {_now_str(tz)} "
        f"— Tỷ lệ pass {total}/{total} ✅"
    )
    return header, _service_lines(results), COLOR_GREEN


def build_alert_message(results: list[CheckResult], tz: str) -> tuple[str, str, int]:
    total = len(results)
    pass_count = sum(1 for r in results if r.ok)
    header = (
        f"[LearnPro] Check hoạt động hệ thống lúc: {_now_str(tz)} "
        f"— Tỷ lệ pass {pass_count}/{total} ❌"
    )
    return header, _service_lines(results), COLOR_RED


def build_recovery_message(results: list[CheckResult], tz: str) -> tuple[str, str, int]:
    total = len(results)
    header = (
        f"[LearnPro] Hệ thống đã hoạt động bình thường trở lại lúc: {_now_str(tz)} "
        f"— Tỷ lệ pass {total}/{total} ✅"
    )
    return header, _service_lines(results), COLOR_GREEN


async def send_discord(
    settings: Settings,
    header: str,
    body: str,
    color: int,
) -> None:
    content = "@everyone" if settings.mention_everyone else ""

    payload = {
        "content": content,
        "embeds": [
            {
                "title": header,
                "description": body,
                "color": color,
            }
        ],
        "allowed_mentions": {"parse": ["everyone"] if settings.mention_everyone else []},
    }

    try:
        async with httpx.AsyncClient() as client:
            resp = await client.post(settings.webhook_url, json=payload, timeout=15)
            if resp.status_code >= 300:
                log.error("Discord trả lỗi %s: %s", resp.status_code, resp.text[:300])
    except Exception as e:  # noqa: BLE001
        log.error("Không gửi được Discord webhook: %s", e)
