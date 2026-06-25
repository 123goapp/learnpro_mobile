"""Regression: agent thoát SẠCH trên room health-check-* của health-monitor
(KHÔNG wait_for_participant / KHÔNG session) → hết noise mỗi chu kỳ check
(`wait_pc_connection timed out` + `room disconnected while waiting for participant`).
Source-lock (đọc text, không cần import livekit)."""
import pathlib

SRC = (pathlib.Path(__file__).resolve().parent.parent / "agent_main.py").read_text()


def test_health_check_guard_present_and_returns():
    assert 'ctx.room.name.startswith("health-check")' in SRC
    g = SRC.index('ctx.room.name.startswith("health-check")')
    block = SRC[g:g + 400]
    assert "return" in block, "guard phải return (không chạy session)"


def test_guard_runs_before_full_session():
    ep = SRC.index("async def entrypoint")
    g = SRC.index('ctx.room.name.startswith("health-check")', ep)
    # Mọi điểm vào phiên thật phải nằm SAU guard. (Dùng lời gọi THẬT — tránh
    # khớp nhầm chữ trong comment của guard.)
    for marker in ("await ctx.wait_for_participant(", "session.start(", "_parse_metadata("):
        m = SRC.find(marker, ep)
        if m != -1:
            assert g < m, f"health-check guard phải đứng TRƯỚC {marker}"
