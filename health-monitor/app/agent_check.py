"""Giám sát 5 LiveKit agent qua dispatch: tạo room test -> dispatch agent ->
xem agent có join không (join = worker còn sống/đăng ký). An toàn:
- room tên unique riêng, KHÔNG đụng room người dùng.
- KHÔNG đăng ký worker -> KHÔNG gây bug tranh-chấp-room (2 cụm worker).
- xóa room ngay sau khi xong -> agent rời, phiên test cực ngắn.
"""
from __future__ import annotations

import asyncio
import logging
import uuid

from .checker import CheckResult
from .config import ServiceCfg, Settings

log = logging.getLogger("agent_check")

try:
    from livekit import api as lkapi  # livekit-api
    _LK_OK = True
except Exception:  # noqa: BLE001
    _LK_OK = False


async def _check_one_agent(settings: Settings, cfg: ServiceCfg) -> CheckResult:
    agent_name = cfg.agent_name or cfg.name
    room_name = f"health-check-{agent_name}-{uuid.uuid4().hex[:8]}"
    client = lkapi.LiveKitAPI(
        settings.livekit_url, settings.livekit_api_key, settings.livekit_api_secret
    )
    try:
        # tạo room test (empty_timeout ngắn để LiveKit tự dọn nếu sót)
        await client.room.create_room(lkapi.CreateRoomRequest(name=room_name, empty_timeout=30))
        # dispatch agent vào ĐÚNG room test này
        await client.agent_dispatch.create_dispatch(
            lkapi.CreateAgentDispatchRequest(agent_name=agent_name, room=room_name, metadata="{}")
        )
        # poll xem agent có join (participant xuất hiện) trong timeout không
        deadline = asyncio.get_event_loop().time() + settings.livekit_join_timeout
        while asyncio.get_event_loop().time() < deadline:
            res = await client.room.list_participants(lkapi.ListParticipantsRequest(room=room_name))
            if res.participants:  # room test không có người -> participant nào = agent
                return CheckResult(cfg.name, True)
            await asyncio.sleep(0.25)
        return CheckResult(
            cfg.name, False,
            f"Agent '{agent_name}' không join sau {settings.livekit_join_timeout}s "
            f"(worker chết / rớt đăng ký LiveKit)",
        )
    except Exception as e:  # noqa: BLE001
        return CheckResult(cfg.name, False, f"LiveKit API lỗi: {type(e).__name__}")
    finally:
        # KHÔNG delete_room ở đây: xoá room khi agent CÒN kết nối sẽ force-teardown
        # PeerConnection của agent → log noise phía agent (`wait_pc_connection timed
        # out` + `room disconnected while waiting for participant`). Room được tạo với
        # empty_timeout nên LiveKit tự dọn ngay sau khi agent rời (agent exit sạch nhờ
        # health-check guard) — không churn. (empty_timeout=30 > join_timeout=20 để
        # room không bị xoá sớm khi worker chết / đang poll.)
        try:
            await client.aclose()
        except Exception:  # noqa: BLE001
            pass


async def run_agent_checks(settings: Settings, agent_services: list[ServiceCfg]) -> list[CheckResult]:
    """Check tuần tự từng agent (tránh dồn nhiều job test cùng lúc lên PROD)."""
    if not agent_services:
        return []
    if not _LK_OK:
        log.error("Thiếu thư viện livekit-api -> không chạy được agent-check.")
        return [CheckResult(s.name, False, "Thiếu thư viện livekit-api") for s in agent_services]

    results: list[CheckResult] = []
    for cfg in agent_services:
        results.append(await _check_one_agent(settings, cfg))
    return results
