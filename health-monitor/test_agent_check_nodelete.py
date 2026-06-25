"""Regression: agent-check KHÔNG được xoá room đột ngột (force-teardown PC của
agent → noise `wait_pc_connection timed out`). Dựa empty_timeout tự dọn.
Source-lock (đọc text)."""
import pathlib
SRC = (pathlib.Path(__file__).resolve().parent / "app" / "agent_check.py").read_text()

def test_no_abrupt_delete_room_call():
    # KHÔNG còn lời gọi delete_room thật (chỉ được phép xuất hiện trong comment).
    for line in SRC.splitlines():
        code = line.split("#", 1)[0]
        assert "delete_room(" not in code, f"agent-check KHÔNG được gọi delete_room: {line!r}"

def test_room_created_with_empty_timeout():
    # Vẫn tạo room với empty_timeout để LiveKit tự dọn.
    assert "empty_timeout" in SRC
