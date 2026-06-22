"""Regression (2026-06-20) — RolePlay: HẾT GIỜ phải chuyển Done dù chưa đủ 3 task.

User-confirmed design (3 tin nhắn làm rõ):
  • Hết giờ (vd 2/3 task) → roleplay Done (cs=true, completionPercentage=100),
    ghi nhận số task đã xong. FE đã đặt isRoleplayCompleted=true khi benchmarkTimer
    hết (LessonDetailViewModel.tickBenchmark → performRoleplayCompleteFlow); agent/
    backend phải KHỚP (trước đây persist cs=false → lesch → lesson không Done +
    vào lại resume-fail).
  • Vào lại bài Done → Agent IM LẶNG (FE KHÔNG reconnect LiveKit khi
    isRoleplayCompleted=true → không có phiên agent; + completed-reentry branch
    belt-and-suspenders cho ca FE có reconnect). Học lại = User CHỌN Reset.
  • Phiên DỞ thật (thoát giữa chừng, CHƯA hết giờ) → KHÔNG đi qua đường end →
    vẫn cs=false → resume bình thường (§6 2026-06-19, đã verify).

Cơ chế: MỌI đường KẾT THÚC (end_roleplay NORMAL path, _force_end_from_text safety
net, _time_watcher khi hết giờ) gọi persist(force_complete=True) → cs=true +
pct=100 dù completed_task_orders < total. check_tasks (lượt giữa phiên) gọi
persist() (force_complete=False) → chỉ Done khi đủ task. _time_watcher đánh Done
DETERMINISTIC (không phụ thuộc LLM gọi end_roleplay) vì agent sống sau khi learner
disconnect (close_on_disconnect=False).

⚠️ Thay model cũ §6 2026-06-12 ("hết giờ giữ cs=false để resume tích luỹ"): AN TOÀN
vì §6 2026-06-20 đã thêm completed-fallback (get_or_create trả row cs=true) + ta ÉP
pct=100 → KHÔNG tái phát bug "row split 67% lesson không Done".

Source-lock (DB + livekit heavy → scan source, như các spec roleplay khác).
"""
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent


def _agent_src() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


def test_task_completion_persists_summary_before_spoken_wrapup():
    """Bug 2026-06-22: xong 3 task nhưng ẩn app TRƯỚC khi agent nói tổng kết → _emit_completion_summary
    (persist summaryFeedback SAU wait_for_playout) không chạy tới → summaryFeedback rỗng → reconnect
    (completed-reentry im lặng) re-emit placeholder → màn Kết quả TRỐNG. Fix: task-completion path persist
    summaryFeedback NGAY (trước spawn wrap-up nói) → ẩn app vẫn còn summary trong DB."""
    src = _agent_src()
    idx_persist = src.find("early persist feedback failed")
    idx_spawn = src.find("asyncio.create_task(_emit_completion_summary(sess))")
    assert idx_persist != -1, "thiếu early-persist summaryFeedback trong task-completion path"
    assert idx_spawn != -1, "thiếu spawn _emit_completion_summary"
    assert idx_persist < idx_spawn, "early-persist PHẢI trước spawn wrap-up (để summary có sẵn nếu ẩn app)"
    assert "update_roleplay_feedback(" in src


def test_persist_has_force_complete_param():
    src = _agent_src()
    assert "def persist(self, force_complete: bool = False)" in src
    # Done = force_complete OR all-tasks; force pct=100 when Done, real % otherwise.
    assert "done = bool(force_complete or self.state.all_tasks_completed)" in src
    assert "pct = 100 if done else self.state.completion_percentage" in src
    assert "completion_status=done" in src
    assert "completion_percentage=pct" in src
    # cache eviction now keyed off `done` (not all_tasks) so a time-up-Done lesson
    # refreshes Home immediately too.
    assert "if done:" in src


def test_three_end_paths_force_complete_on_finalize():
    """Every legitimate END path finalizes Done (cs=true, 100%) even at partial
    tasks: end_roleplay NORMAL path + _force_end_from_text safety net + the
    _time_watcher time-up floor. (All are reached only past the early-end guard /
    at time-up.)"""
    src = _agent_src()
    assert src.count("persist(force_complete=True)") >= 3


def test_force_end_safety_net_finalizes_done():
    src = _agent_src()
    safety = src[src.index("async def _force_end_from_text"):]
    safety = safety[: safety.index("async def _emit_completion_summary")]
    assert "sess.persist(force_complete=True)" in safety


def test_time_watcher_deterministically_marks_done_on_timeup():
    """At time-up the watcher persists Done ITSELF (force_complete) — NOT relying on
    the LLM then calling end_roleplay — because the agent stays alive after the
    learner disconnects (close_on_disconnect=False) so this fires within ~30s of
    time-up."""
    src = _agent_src()
    watcher = src[src.index("async def _time_watcher"):]
    watcher = watcher[: watcher.index("asyncio.create_task(_time_watcher())")]
    assert "remaining <= 0" in watcher
    assert "sess_state.persist(force_complete=True)" in watcher


def test_intermediate_persist_does_not_force_complete():
    """check_tasks / task-completion path keep a BARE persist() (force_complete=False)
    so a mid-session 2/3 turn stays in-progress (cs=false) — only END paths finalize
    Done. Guards the distinction that keeps genuine interruptions resumable."""
    src = _agent_src()
    assert "sess.persist()" in src
