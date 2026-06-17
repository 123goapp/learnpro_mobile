"""Máy trạng thái: gộp kết quả liveness + deep, quyết định khi nào báo/recovery."""
from __future__ import annotations

from dataclasses import dataclass, field

from .checker import CheckResult


@dataclass
class MonitorState:
    failure_threshold: int = 2
    # số lần fail liên tiếp theo từng service (theo tên)
    consecutive_fails: dict[str, int] = field(default_factory=dict)
    # kết quả check GẦN NHẤT theo từng service (gộp cả liveness + deep)
    latest_by_name: dict[str, CheckResult] = field(default_factory=dict)
    # hệ thống hiện đang ở trạng thái DOWN (đã/đang báo lỗi)
    is_down: bool = False


@dataclass
class Decision:
    results: list[CheckResult]   # toàn bộ service đã từng check (gộp), theo thứ tự ổn định
    pass_count: int
    total: int
    action: str  # "alert" | "recovery" | "none"


def evaluate_cycle(
    state: MonitorState,
    new_results: list[CheckResult],
    service_order: list[str],
) -> Decision:
    """Cập nhật state với kết quả MỚI của 1 nhịp (subset service) rồi đánh giá toàn cục.

    - new_results: kết quả vừa check (chỉ các service của nhịp này — liveness HOẶC deep).
    - service_order: thứ tự hiển thị TẤT CẢ service (để message ổn định).
    """
    # cập nhật fail liên tiếp + latest cho các service vừa check
    for r in new_results:
        state.latest_by_name[r.name] = r
        if r.ok:
            state.consecutive_fails[r.name] = 0
        else:
            state.consecutive_fails[r.name] = state.consecutive_fails.get(r.name, 0) + 1

    # tổng hợp trên TẤT CẢ service đã có kết quả (giữ thứ tự cấu hình)
    results = [state.latest_by_name[name] for name in service_order if name in state.latest_by_name]
    total = len(results)
    pass_count = sum(1 for r in results if r.ok)

    confirmed_down = [
        r.name for r in results
        if not r.ok and state.consecutive_fails.get(r.name, 0) >= state.failure_threshold
    ]

    if confirmed_down:
        state.is_down = True
        return Decision(results, pass_count, total, "alert")

    if total > 0 and pass_count == total:
        if state.is_down:
            state.is_down = False
            return Decision(results, pass_count, total, "recovery")
        return Decision(results, pass_count, total, "none")

    # có service fail nhưng chưa đủ ngưỡng -> chưa báo, chưa recovery
    return Decision(results, pass_count, total, "none")
