"""Regression (2026-06-19) — LearnPath lesson "Done" trên Home trễ 2-5 phút
sau khi hoàn thành tab RolePlay.

Một LearnPath lesson chỉ "Done" khi CẢ BA tab (Learning + Speak + RolePlay) đạt
100%, và RolePlay là tab CUỐI. Agent RolePlay ghi
`history_roleplay_livekit.completionStatus` THẲNG vào Postgres (bypass backend),
nên cache Home `cache:learning:list:*` (findAllLevel, TTL ~5') vẫn trả snapshot
not-Done cho tới khi hết TTL → user thấy "tự chuyển Done" sau 2-5 phút.

Khác `agent-learnpath` (đã có `invalidate_learning_cache` trong persist_state),
`agent-roleplay` TRƯỚC ĐÂY không tự xoá cache — chỉ dựa backend
getRoleplayResult/getOverallResult (phụ thuộc FE mở màn Result đúng lúc).

Fix: `progress_persist.invalidate_learning_cache(user_id)` (mirror learnpath);
`agent_main.persist()` gọi nó NGAY khi `all_tasks_completed` (lúc lesson flip
Done), không phải mỗi lượt.

Behavioral (redis import được local → mock client) + source-lock.
"""
from __future__ import annotations

from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parent.parent


def _persist_src() -> str:
    return (AGENT_DIR / "progress_persist.py").read_text(encoding="utf-8")


def _agent_src() -> str:
    return (AGENT_DIR / "agent_main.py").read_text(encoding="utf-8")


# ── Behavioral: invalidate_learning_cache hits the right Redis keys ──────────

class _FakeRedis:
    """Minimal stand-in for redis.Redis covering scan + delete used by
    invalidate_learning_cache. Records every key passed to delete()."""

    def __init__(self, keys):
        self.store = list(keys)
        self.deleted: list[str] = []

    def delete(self, *keys):
        for k in keys:
            self.deleted.append(k)
            if k in self.store:
                self.store.remove(k)

    def scan(self, cursor=0, match=None, count=100):
        import fnmatch
        matched = [k for k in self.store if fnmatch.fnmatch(k, match)]
        return (0, matched)  # single batch, cursor 0 = sweep complete


def test_invalidate_sweeps_home_list_and_leaves_roleplay_catalog(monkeypatch):
    import progress_persist as pp

    fake = _FakeRedis(
        [
            "cache:learning:list:abc123",            # Home variant 1 (THE fix)
            "cache:learning:list:def456",            # Home variant 2
            "cache:lesson_history:list:user-1:zzz",  # per-user history list
            "cache:progress_evaluation:user-1",      # Process-tab eval snapshot
            "cache:roleplay_detail_lesson:31",       # unrelated → must survive
            "cache:learning:list:OTHERUSERHASH",     # other users' Home variant
        ]
    )
    monkeypatch.setattr(pp, "_redis_client", lambda: fake)

    pp.invalidate_learning_cache("user-1")

    # Every cache:learning:list:* variant is swept (pattern is user-agnostic by
    # design — findAllLevel keys by a query hash, so we must clear all of them).
    assert "cache:learning:list:abc123" in fake.deleted
    assert "cache:learning:list:def456" in fake.deleted
    assert "cache:learning:list:OTHERUSERHASH" in fake.deleted
    # Per-user lesson-history list swept.
    assert "cache:lesson_history:list:user-1:zzz" in fake.deleted
    # User-scoped exact eval keys always deleted.
    assert "cache:progress_evaluation:user-1" in fake.deleted
    assert "cache:progress_path_evaluation:user-1" in fake.deleted
    # Unrelated roleplay catalog cache is NOT touched.
    assert "cache:roleplay_detail_lesson:31" not in fake.deleted


def test_invalidate_with_lesson_id_clears_exact_per_lesson_keys(monkeypatch):
    import progress_persist as pp

    fake = _FakeRedis([])
    monkeypatch.setattr(pp, "_redis_client", lambda: fake)

    pp.invalidate_learning_cache("user-1", lesson_id=7)

    assert "cache:learning_lesson:7" in fake.deleted
    assert "cache:learning_resume:user-1:7" in fake.deleted
    assert "cache:lesson_history:user-1:7" in fake.deleted


def test_invalidate_noop_when_redis_unavailable(monkeypatch):
    import progress_persist as pp

    monkeypatch.setattr(pp, "_redis_client", lambda: None)
    # Must return cleanly (no raise) so it can never block lesson.completed.
    pp.invalidate_learning_cache("user-1")


def test_invalidate_swallows_redis_errors(monkeypatch):
    import progress_persist as pp

    class _Boom:
        def delete(self, *a, **k):
            raise RuntimeError("redis down")

        def scan(self, *a, **k):
            raise RuntimeError("redis down")

    monkeypatch.setattr(pp, "_redis_client", lambda: _Boom())
    # Best-effort: a Redis hiccup must never propagate.
    pp.invalidate_learning_cache("user-1")


# ── Source-lock ─────────────────────────────────────────────────────────────

def test_progress_persist_defines_invalidate_learning_cache():
    src = _persist_src()
    assert "def _redis_client(" in src
    assert "def invalidate_learning_cache(" in src
    # THE key the LearnPath Home (findAllLevel) reads.
    assert '"cache:learning:list:*"' in src
    # Best-effort: swallowed failure, never raises.
    assert "invalidate_learning_cache failed" in src


def test_agent_imports_and_calls_invalidate_inside_persist_on_completion():
    src = _agent_src()
    # Imported from progress_persist.
    assert "invalidate_learning_cache" in src
    # The call lives INSIDE persist() and is guarded by `done` (all tasks complete
    # OR a force_complete finalize on time-up — 2026-06-20), so it fires only the
    # moment the lesson flips Done — never on an intermediate turn.
    start = src.index("def persist(self, force_complete")
    end = src.index("\n    def ", start + 1)  # next method boundary
    persist_body = src[start:end]
    assert "invalidate_learning_cache(self.user_id)" in persist_body
    # the gate still REQUIRES completion (force_complete OR all tasks) → never every-turn
    assert "done = bool(force_complete or self.state.all_tasks_completed)" in persist_body
    assert "if done:" in persist_body


def test_persist_schedules_delayed_reinvalidate_for_race():
    """Bug 2026-06-21 (Home Done trễ): read-then-cache race — an in-flight GET
    /learning re-caches the pre-completion (not-Done) value just AFTER persist()'s
    immediate invalidate, so Home serves not-Done for the full ~5 min TTL. persist()
    must ALSO schedule a delayed SECOND invalidate inside the `done` block so the
    stale entry is cleared before the learner's next Home refetch."""
    src = _agent_src()
    start = src.index("def persist(self, force_complete")
    end = src.index("\n    def ", start + 1)
    persist_body = src[start:end]
    assert "_reinvalidate_learning_after_settle(self.user_id)" in persist_body
    assert "create_task(" in persist_body
    # immediate invalidate MUST precede the scheduled re-invalidate
    assert persist_body.index("invalidate_learning_cache(self.user_id)") < persist_body.index(
        "_reinvalidate_learning_after_settle(self.user_id)"
    )


def test_reinvalidate_helper_sleeps_then_invalidates():
    src = _agent_src()
    start = src.index("async def _reinvalidate_learning_after_settle(")
    end = src.index("\nasync def _emit_completion_summary", start)
    body = src[start:end]
    assert "asyncio.sleep(_LEARNING_REINVALIDATE_DELAY_S)" in body
    assert "invalidate_learning_cache(user_id)" in body
    # env-tunable delay + best-effort (propagate cancellation, swallow other errors)
    assert 'os.environ.get("LEARNING_REINVALIDATE_DELAY_S"' in src
    assert "except asyncio.CancelledError:" in body
