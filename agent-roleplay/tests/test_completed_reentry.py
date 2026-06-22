"""Regression (2026-06-20) — RolePlay: mở lại roleplay ĐÃ hoàn thành → đánh lại Task 1.

Kịch bản (user test): hoàn thành đủ 3 task nhưng ẩn app GIỮA lúc agent đang nói
tổng kết — server-side completion VẪN chạy (`completionStatus=true` +
`summaryFeedback` persisted) nhưng FE đang background nên lỡ `lesson.completed` →
KHÔNG chuyển Result. Mở lại → agent đánh lại từ Task 1.

Nguyên nhân: `get_or_create_history` chỉ reuse row `completionStatus=false`; row
đã xong là `cs=true` → mở lại không tìm thấy row resumable → tạo row FRESH →
`resuming=False` → kickoff nhánh fresh "Start the roleplay NOW... opening line".

Fix (FE-impact=0):
- `progress_persist.get_or_create_history`: khi KHÔNG có row in-progress nhưng CÓ
  row `cs=true` → trả row đó (agent vào trạng thái done) thay vì tạo row fresh.
  Re-practice vẫn qua RESET (xoá row → fresh INSERT).
- `agent_main` kickoff: `resuming + all_tasks_completed` → RE-EMIT lesson.completed
  (im lặng, dùng summaryFeedback đã lưu) → FE hoàn tất chuyển Result, KHÔNG đánh
  lại Task 1. Set guard chống emit/đáp trùng.

Source-lock (DB + livekit heavy → scan source, như các spec roleplay khác).
"""
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent


def _persist_src() -> str:
    return (AGENT_DIR / "progress_persist.py").read_text(encoding="utf-8")


def _agent_src() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


# ── progress_persist.get_or_create_history ──────────────────────────────────

def test_get_or_create_returns_completed_row_when_no_inprogress():
    src = _persist_src()
    # Fallback SELECT for an already-completed row (cs=true) + return it.
    assert '"completionStatus" = true' in src
    assert "done_row = cur.fetchone()" in src
    assert "if done_row:" in src
    assert "return done_row" in src


def test_completed_fallback_sits_between_inprogress_and_insert():
    """Order matters: in-progress reuse → completed fallback → fresh INSERT.

    The completed fallback must come AFTER the in-progress `return row` and
    BEFORE the fresh INSERT, so an active session still wins and a brand-new /
    post-reset roleplay still creates a row.
    """
    src = _persist_src()
    i_return_row = src.index("return row")
    i_done = src.index("return done_row")
    i_insert = src.index("INSERT INTO history_roleplay_livekit")
    assert i_return_row < i_done < i_insert


def test_get_or_create_selects_summary_feedback():
    """summaryFeedback must be SELECTed so the kickoff can re-emit it verbatim."""
    src = _persist_src()
    assert '"summaryFeedback"' in src
    # still creates a fresh row when nothing exists (re-practice after reset)
    assert "INSERT INTO history_roleplay_livekit" in src


# ── agent_main: SessionState captures stored summary ────────────────────────

def test_session_state_captures_completed_summary():
    src = _agent_src()
    assert 'self.completed_summary' in src
    assert 'history.get("summaryFeedback")' in src


# ── agent_main: kickoff re-delivers completion instead of restarting ────────

def test_kickoff_reemits_completion_for_already_completed_roleplay():
    src = _agent_src()
    # 2026-06-20: branch now fires on all_tasks_completed OR the PERSISTED Done flag
    # (history_completion_status), so a time-up-Done roleplay finalized at partial
    # tasks (e.g. 2/3) ALSO re-enters silently here — not just 3/3-Done.
    assert (
        "sess_state.state.all_tasks_completed or sess_state.history_completion_status"
        in src
    )
    # re-emit lesson.completed with the stored payload, then RETURN (no restart)
    assert "emit_lesson_completed(" in src
    assert "sess_state.completed_summary" in src


def test_completed_branch_sets_guards_against_double_completion():
    """The completed branch must block every other completion/answer path."""
    src = _agent_src()
    branch = src[src.index(
        "sess_state.state.all_tasks_completed or sess_state.history_completion_status"
    ):]
    branch = branch[: branch.index("if sess_state.resuming:")]  # up to the normal kickoff
    assert "sess_state.roleplay_end_triggered = True" in branch
    assert "sess_state.closing_spoken = True" in branch
    assert "sess_state.completion_wrapup_started = True" in branch
    assert "emit_lesson_completed(" in branch
    # must return BEFORE the normal resume/fresh kickoff (no Task-1 restart)
    assert "\n        return\n" in branch


def test_completed_branch_precedes_normal_kickoff():
    src = _agent_src()
    i_completed = src.index("roleplay already completed — re-emitting lesson.completed")
    i_resume = src.index("The learner is RESUMING this roleplay.")
    i_fresh = src.index("Start the roleplay NOW as")  # fresh kickoff (Bug 2026-06-22: mở màn trong vai)
    assert i_completed < i_resume < i_fresh


def test_session_state_captures_persisted_completion_status():
    """Bug 2026-06-20: SessionState must capture the PERSISTED completionStatus so
    the kickoff completed-branch can fire on a time-up-Done roleplay (finalized at
    partial tasks, all_tasks_completed=False) — re-entering silently like 3/3-Done
    instead of resuming + re-teaching the unfinished task. A genuinely interrupted
    session (cs=false) → history_completion_status=False → resumes (§6 2026-06-19)."""
    src = _agent_src()
    assert "self.history_completion_status" in src
    assert 'bool(history.get("completionStatus"))' in src
