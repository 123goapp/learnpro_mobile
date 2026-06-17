"""Entrypoint: liveness 5'/lần + deep-check thưa + tin ổn định 9h/20h (GMT+7)."""
from __future__ import annotations

import asyncio
import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.interval import IntervalTrigger

from .agent_check import run_agent_checks
from .checker import run_checks
from .config import Settings, load_settings
from .notifier import (
    build_alert_message,
    build_healthy_message,
    build_recovery_message,
    send_discord,
)
from .state import MonitorState, evaluate_cycle

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
log = logging.getLogger("monitor")


def _service_order(settings: Settings) -> list[str]:
    return [s.name for s in settings.services]


def _runnable(settings: Settings, services: list) -> list:
    """Bỏ qua check thiếu credential (provider thiếu key / deep thiếu JWT) -> tránh báo giả."""
    out = []
    for s in services:
        if s.validate == "openai_models" and not settings.openai_api_key:
            log.warning("Bỏ qua '%s': thiếu OPENAI_API_KEY trong .env", s.name)
            continue
        if s.validate == "elevenlabs_subscription" and not settings.elevenlabs_api_key:
            log.warning("Bỏ qua '%s': thiếu ELEVENLABS_API_KEY trong .env", s.name)
            continue
        if s.needs_auth and not (settings.jwt_private_key or settings.deep_bearer_token):
            log.warning("Bỏ qua '%s': thiếu JWT cho deep-check", s.name)
            continue
        out.append(s)
    return out


async def _run_and_notify(settings: Settings, state: MonitorState, kind: str) -> None:
    """Chạy 1 nhịp check (liveness/deep/agent), gộp vào state, gửi Discord nếu cần."""
    if kind == "liveness":
        services = _runnable(settings, settings.liveness_services)
    elif kind == "deep":
        services = _runnable(settings, settings.deep_services)
    else:  # agent
        services = settings.agent_services if settings.has_livekit_creds else []
        if settings.agent_services and not settings.has_livekit_creds:
            log.warning("Bỏ qua agent-check: thiếu LIVEKIT_URL/API_KEY/API_SECRET trong .env")
    if not services:
        return

    if kind == "agent":
        results = await run_agent_checks(settings, services)
    else:
        results = await run_checks(settings, services)
    decision = evaluate_cycle(state, results, _service_order(settings))

    log.info(
        "[%s] check: pass %d/%d | action=%s | down=%s",
        kind, decision.pass_count, decision.total, decision.action, state.is_down,
    )

    if decision.action == "alert":
        header, body, color = build_alert_message(decision.results, settings.timezone)
        await send_discord(settings, header, body, color)
    elif decision.action == "recovery":
        header, body, color = build_recovery_message(decision.results, settings.timezone)
        await send_discord(settings, header, body, color)


async def liveness_cycle(settings: Settings, state: MonitorState) -> None:
    await _run_and_notify(settings, state, "liveness")


async def deep_cycle(settings: Settings, state: MonitorState) -> None:
    await _run_and_notify(settings, state, "deep")


async def agent_cycle(settings: Settings, state: MonitorState) -> None:
    await _run_and_notify(settings, state, "agent")


async def daily_healthy_report(settings: Settings, state: MonitorState) -> None:
    """Tin 'hệ thống ổn định' lúc 9h/20h — CHỈ gửi khi đang HEALTHY."""
    if state.is_down:
        log.info("Tới giờ báo định kỳ nhưng hệ thống đang DOWN -> bỏ qua tin ổn định.")
        return

    order = _service_order(settings)
    results = [state.latest_by_name[n] for n in order if n in state.latest_by_name]
    if not results:
        return
    if any(not r.ok for r in results):
        log.info("Báo định kỳ: có service đang fail (chưa đủ ngưỡng) -> bỏ qua tin ổn định.")
        return

    header, body, color = build_healthy_message(results, settings.timezone)
    await send_discord(settings, header, body, color)
    log.info("Đã gửi tin ổn định định kỳ.")


async def amain() -> None:
    settings = load_settings()
    state = MonitorState(failure_threshold=settings.failure_threshold)

    log.info(
        "Khởi động health-monitor | liveness=%d deep=%d agent=%d | interval=%ds deep=%ds agent=%ds | threshold=%d | tz=%s | daily=%s",
        len(settings.liveness_services), len(settings.deep_services), len(settings.agent_services),
        settings.check_interval, settings.deep_check_interval, settings.agent_check_interval,
        settings.failure_threshold, settings.timezone, settings.daily_healthy_hours,
    )
    scheduler = AsyncIOScheduler(timezone=settings.timezone)

    scheduler.add_job(
        liveness_cycle, IntervalTrigger(seconds=settings.check_interval),
        args=[settings, state], id="liveness_cycle", max_instances=1, coalesce=True,
    )
    if settings.deep_services:
        scheduler.add_job(
            deep_cycle, IntervalTrigger(seconds=settings.deep_check_interval),
            args=[settings, state], id="deep_cycle", max_instances=1, coalesce=True,
        )
    if settings.agent_services:
        scheduler.add_job(
            agent_cycle, IntervalTrigger(seconds=settings.agent_check_interval),
            args=[settings, state], id="agent_cycle", max_instances=1, coalesce=True,
        )
    for hour in settings.daily_healthy_hours:
        scheduler.add_job(
            daily_healthy_report, CronTrigger(hour=hour, minute=0, timezone=settings.timezone),
            args=[settings, state], id=f"daily_healthy_{hour}",
        )

    scheduler.start()

    # chạy cả 3 nhịp 1 lần lúc khởi động để có baseline đầy đủ
    await liveness_cycle(settings, state)
    await deep_cycle(settings, state)
    await agent_cycle(settings, state)

    stop = asyncio.Event()
    try:
        await stop.wait()
    except (KeyboardInterrupt, SystemExit):
        log.info("Đang tắt health-monitor...")
        scheduler.shutdown(wait=False)


def main() -> None:
    asyncio.run(amain())


if __name__ == "__main__":
    main()
