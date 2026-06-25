"""LearnPath Tab 3 / RolePlay-tab voice agent — livekit-agents 1.x.

Mirrors `linaoi-roleplay/agent/roleplay_agent.py` (Agent + AgentSession +
function_tool + sync_transcription + turn detector + endpointing knobs +
time watcher), while keeping LINAOI-v3 specifics:

  * 3-profile dispatch  — LEARNING / ROLEPLAY / CUSTOM, picked from
    `roleplay.typeLearning`. Each profile injects its own system prompt.
  * Backend agent-context fetch (`/learn-pro/v1/internal/agent-context/
    roleplay/{id}`) + progress persistence to
    `history_roleplay_livekit` / `progress_roleplay_livekit`.
  * iOS event contract preserved verbatim via `events.py`:
        - `completed_tasks` event when a task completes
        - `lesson.completed`     when the roleplay ends
        - `evaluation_message`   for Azure pronunciation scores
        - `first_user_message`   on first STT-confirmed user turn
  * `agent_name="roleplay-agent"` matches backend's `ROLEPLAY_AGENT_NAME`.

Fixes brought from agent-learnpath migration (don't regress):
  - `sync_transcription=True`              (text/voice locked)
  - `close_on_disconnect=False`            (survives iOS mic mute toggles)
  - `user_away_timeout=1800`               (iOS keeps mic muted at start)
  - `min_interruption_words=3`             ("uhm" doesn't cut AI off)
  - `min_endpointing_delay=1.0`            (let learner finish sentences)
  - `tts_text_transforms` filter markdown/emoji
  - kickoff via `session.generate_reply(instructions=…)` not `session.say`
  - `end_roleplay` tool awaits `ctx.wait_for_playout()` BEFORE emit
    `lesson.completed` — prevents Result screen popping mid-goodbye
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import os
from typing import Any

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    MetricsCollectedEvent,
    metrics,
    Agent,
    AgentSession,
    AutoSubscribe,
    JobContext,
    RoomInputOptions,
    RoomOutputOptions,
    RunContext,
    StopResponse,
    WorkerOptions,
    cli,
    function_tool,
    stt,
)

try:
    from livekit.agents.voice.transcription.text_transforms import replace as text_replace
    _TEXT_REPLACE_OK = True
except Exception:  # pragma: no cover
    _TEXT_REPLACE_OK = False

from livekit.plugins import openai, silero

try:
    from livekit.plugins.turn_detector.multilingual import MultilingualModel
    _TURN_DETECTOR_AVAILABLE = True
except Exception:
    _TURN_DETECTOR_AVAILABLE = False

# DTLN in-process noise suppression (self-hosted alternative to LiveKit Cloud
# BVC). Guard the import so the module still loads in environments where the
# plugin isn't installed (e.g. local test runs without the agent deps).
try:
    from livekit.plugins import dtln
    _DTLN_AVAILABLE = True
except Exception:
    _DTLN_AVAILABLE = False

from openai import OpenAI as OpenAIClient

from config import AgentConfig, load_config
from context_client import AgentContextClient
from events import (
    emit_agent_state,
    emit_completed_tasks,
    emit_evaluation_result,
    emit_evaluation_skipped,
    emit_first_user_message,
    emit_lesson_completed,
)
from roleplay_engine import RoleplayProfileType, RoleplayState, TaskState
from progress_persist import (
    DbConfig,
    get_max_sequence,
    get_or_create_history,
    get_recent_turns,
    insert_evaluation_history,
    insert_progress,
    invalidate_learning_cache,
    update_history,
    update_roleplay_feedback,
)
from profiles import scenario_roleplay, lesson_roleplay, custom_roleplay

from audio_capture import UserAudioCapture
from pronunciation import assess_pronunciation, is_english_utterance
from azure_stt import AzureSTT  # PoC: Azure STT gộp transcript + chấm phát âm
from stt_hallucination import is_likely_stt_hallucination, is_prompt_echo
from noise_monitor import NoiseMonitor, poll_interval_s
from tool_call_sanitizer import sanitize_text_stream
from utterance_eval import score_utterance


load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("agent.main")


# Cost cap (2026-06-13): max chat items sent to the LLM per turn. truncate()
# always keeps the system-prompt prefix (cache-friendly) and drops only the
# OLDEST turns. Generous default; roleplay tracks tasks via tool/state (not chat
# history) so trimming old turns on long sessions is safe.
_LLM_HISTORY_MAX_ITEMS: int = int(os.environ.get("LLM_HISTORY_MAX_ITEMS", "40"))

# RESUME MEMORY (Bug 2026-06-17): how many prior turns to reload into the system
# prompt when the learner returns to an unfinished roleplay (esp. Custom) so the
# tutor continues the SAME content, not just the right task. Env-overridable.
_RESUME_MEMORY_MAX_TURNS: int = int(os.environ.get("RESUME_MEMORY_MAX_TURNS", "20"))


class _FilteredAgent(Agent):
    """Agent that drops Whisper STT prompt-echo hallucinations at the
    `stt_node` — the single pipeline chokepoint.

    Why here and not the `user_input_transcribed` event handler:
    the event handler is only an OBSERVER that fires *after* the
    AgentSession pipeline has already (1) forwarded the transcript to the
    room → iOS renders a phantom USER bubble, and (2) committed the turn →
    the LLM generates a reply to its own STT prompt. Filtering inside
    `stt_node` removes the echoed SpeechEvent *before* it reaches either
    path, so no bubble, no LLM reply, no persisted turn.

    NOTE (2026-06-01, Option 2): a Whisper `prompt=` is sent again — but it
    is now a NON-CONVERSATIONAL English VOCABULARY LIST (see entrypoint),
    NOT a greeting. It anchors language detection toward English so short
    utterances stop transliterating into random scripts. Because a learner
    never utters a comma-separated word list verbatim, `is_prompt_echo`
    (min_words=6) safely drops Whisper's echo of that prompt without
    false-dropping real speech. Both that and the static instructional-phrase
    filter run here.
    """

    async def stt_node(self, audio, model_settings):  # type: ignore[override]
        gen = Agent.default.stt_node(self, audio, model_settings)
        if gen is None:
            return
        _prompt = getattr(self, "_stt_prompt", None)
        _drop_types = (
            stt.SpeechEventType.FINAL_TRANSCRIPT,
            stt.SpeechEventType.INTERIM_TRANSCRIPT,
            stt.SpeechEventType.PREFLIGHT_TRANSCRIPT,
        )
        async for ev in gen:
            try:
                if getattr(ev, "type", None) in _drop_types:
                    alts = getattr(ev, "alternatives", None) or []
                    txt = (alts[0].text if alts else "") or ""
                    _drop = bool(txt) and (
                        is_likely_stt_hallucination(txt)
                        or is_prompt_echo(txt, _prompt)
                    )
                    # Environment-noise nudge (2026-06-20): on each FINAL, a
                    # dropped echo OR an empty/whitespace transcript (VAD fired
                    # but STT recognised nothing) = noise; a real utterance =
                    # clean. The monitor's rate decides when to nudge.
                    _mon = getattr(self, "_noise_monitor", None)
                    if _mon is not None and getattr(ev, "type", None) == stt.SpeechEventType.FINAL_TRANSCRIPT:
                        try:
                            if _drop or not txt.strip():
                                _mon.record_noise(time.monotonic())
                            else:
                                _mon.record_clean(time.monotonic())
                        except Exception:  # noqa: BLE001
                            pass
                    # Drop static instructional-phrase echoes AND verbatim
                    # echoes of the English-anchor vocab prompt (>=6 words).
                    if _drop:
                        log.info("[STT] dropping prompt-echo at stt_node: %r", txt)
                        continue
            except Exception as e:  # noqa: BLE001
                log.warning("[STT] stt_node filter error: %s", e)
            yield ev

    # ── OUTBOUND text chokepoints ─────────────────────────────────────────
    # gpt-4o sometimes verbalises a tool invocation into its assistant CONTENT
    # instead of emitting a structured tool call, e.g. it writes
    # `functions.end_roleplay(...)` / `check_tasks()` into the message body.
    # AgentSession forks that content to BOTH the TTS node (spoken) and the
    # transcription node (the iOS bubble, sync_transcription=True), so the
    # learner sees/hears the raw call (2026-06-02, mirrors the LearnPath fix).
    # We scrub the leaked syntax at BOTH forks — independent text streams —
    # while keeping incremental delivery so TTS latency is unchanged.
    #
    # COMPLEMENTARY to the end_roleplay JSON safety net: that recovers
    # BEHAVIOUR from the raw conversation_item_added content (unaffected by
    # these overrides); this scrubs the visible/spoken CALL-syntax text.

    async def tts_node(self, text, model_settings):  # type: ignore[override]
        async for frame in Agent.default.tts_node(
            self, sanitize_text_stream(text), model_settings
        ):
            yield frame

    async def transcription_node(self, text, model_settings):  # type: ignore[override]
        async for chunk in Agent.default.transcription_node(
            self, sanitize_text_stream(text), model_settings
        ):
            yield chunk

    async def on_user_turn_completed(self, turn_ctx, new_message):  # type: ignore[override]
        # 2026-06-14: phiên roleplay ĐANG KẾT THÚC (đã đủ task + đang/đã tổng kết)
        # → KHÔNG để LLM trả lời thêm lượt user nào. Nếu không, lượt user lọt vào
        # lúc agent đang nói tổng kết sẽ sinh 1 reply ngắn ("It…") ngay sau summary,
        # rồi bị FE cắt khi chuyển màn Kết quả. `completion_wrapup_started` set ở
        # end_roleplay (TRƯỚC khi generate summary) nên phủ trọn cửa sổ.
        sess = getattr(self, "session", None)
        ud = getattr(sess, "userdata", None) if sess is not None else None
        if ud is not None and (
            getattr(ud, "completion_wrapup_started", False)
            or getattr(ud, "roleplay_end_triggered", False)
        ):
            raise StopResponse()
        # Cost: cap chat history sent to the LLM (system prefix always kept by
        # truncate → prompt cache intact; only oldest turns dropped). 2026-06-13.
        try:
            turn_ctx.truncate(max_items=_LLM_HISTORY_MAX_ITEMS)
        except Exception as e:  # noqa: BLE001
            log.warning("[cost] history truncate failed: %s", e)


def _parse_metadata(raw: str | None) -> dict[str, Any]:
    if not raw:
        return {}
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return data
    except Exception:
        pass
    return {}


# ─── JSON-in-text safety net for end_roleplay ────────────────────────────────
#
# Sometimes (especially under the time-up wrap-up instruction) the LLM
# writes `end_roleplay`'s JSON arguments as a TEXT bubble instead of
# invoking the structured tool call. Without this guard the tool never
# fires → `lesson.completed` never emits → iOS sits on the roleplay
# screen forever showing raw JSON noise (bug 2026-06-01).
#
# Detection + extraction live in `end_roleplay_safety` (pure functions,
# unit-testable without livekit stubs). This wrapper drives the same
# end-of-roleplay flow that the `end_roleplay` tool would.

from end_roleplay_safety import (  # noqa: E402
    looks_like_end_roleplay_json as _looks_like_end_roleplay_json,
    extract_end_roleplay_payload as _extract_end_roleplay_payload,
)


async def _force_end_from_text(sess: Any, room: Any, text: str) -> None:
    """Drive the same end-of-roleplay flow as the `end_roleplay` tool
    would, but triggered by detecting JSON-in-text in an assistant
    message. Idempotent via `roleplay_end_triggered`."""
    if sess.roleplay_end_triggered:
        return
    s = sess.state
    # Bug 2026-06-12: CHẶN kết thúc SỚM qua safety-net — mirror guard end_roleplay.
    # Nếu LLM viết JSON end-as-text khi CHƯA xong HẾT task và CÒN thời gian (>60s)
    # → KHÔNG emit lesson.completed (tránh pop màn Kết quả ở 2/3). KHÔNG set
    # roleplay_end_triggered để lần end THẬT (đủ task) sau vẫn chạy. Phiên tiếp tục.
    if not s.all_tasks_completed and s.time_remaining_seconds > 60:
        log.info(
            "[safety-net] suppressed early end at %d/%d tasks (%.0fs left)",
            s.completed_task_count, len(s.tasks), s.time_remaining_seconds,
        )
        return
    sess.roleplay_end_triggered = True
    s.is_finished = True
    try:
        # Past the early-end guard above → legitimate end → finalize as Done
        # (bug 2026-06-20: time-up / wrap-up at partial tasks still = Done).
        sess.persist(force_complete=True)
    except Exception as e:  # noqa: BLE001
        log.warning("[safety-net] persist failed: %s", e)

    payload = _extract_end_roleplay_payload(text)
    payload["completed_tasks"] = s.completed_task_count
    payload["total_tasks"] = len(s.tasks)

    # Persist the extracted feedback to summaryFeedback, exactly like the
    # normal `end_roleplay` and time-up paths do (bug 2026-06-03). Without
    # this, a session that ends via the JSON-in-text safety net leaves
    # summaryFeedback NULL → getRoleplayResult serves an EMPTY comment and
    # grammar falls back to 0. The extractor already produced the full iOS
    # shape (scores + highlights/suggestions/errors), so the Result screen
    # gets the agent's real feedback. Best-effort: never block lesson.completed.
    try:
        update_roleplay_feedback(
            sess.db_cfg,
            history_id=s.history_roleplay_id,  # type: ignore[arg-type]
            feedback=payload,
        )
    except Exception as e:  # noqa: BLE001
        log.warning("[safety-net] persist feedback failed: %s", e)

    # Give the in-flight TTS a moment to finish whatever it's reading
    # (the LLM might still be mid-stream when this fires).
    await asyncio.sleep(1.5)
    try:
        await emit_lesson_completed(room, json.dumps(payload, ensure_ascii=False))
        log.info("[safety-net] emitted lesson.completed from extracted text")
    except Exception as e:  # noqa: BLE001
        log.warning("[safety-net] emit_lesson_completed failed: %s", e)


# Delay (s) before the post-completion settle re-invalidate (bug 2026-06-21).
_LEARNING_REINVALIDATE_DELAY_S = float(
    os.environ.get("LEARNING_REINVALIDATE_DELAY_S", "5.0")
)


async def _reinvalidate_learning_after_settle(user_id: str) -> None:
    """Second, delayed invalidate of the Home learning-list cache after a roleplay
    is persisted Done — closes a read-then-cache race (bug 2026-06-21).

    persist() invalidates `cache:learning:list:*` the instant the roleplay is Done,
    but a GET /learning that was already in-flight (it read the pre-completion
    roleplay %) can re-WRITE the cache with the STALE not-Done value just AFTER that
    invalidate → Home serves not-Done for the full ~5 min TTL. Re-invalidate once
    more after a short settle (after any racing GET has finished re-caching, before
    the learner navigates back to Home) so the next Home refetch computes fresh =
    Done. Best-effort; cancellation on session shutdown is propagated."""
    try:
        await asyncio.sleep(_LEARNING_REINVALIDATE_DELAY_S)
        invalidate_learning_cache(user_id)
        log.info("[cache] post-completion settle re-invalidate done (user=%s)", user_id)
    except asyncio.CancelledError:
        raise
    except Exception as e:  # noqa: BLE001
        log.warning("[cache] post-completion re-invalidate failed: %s", e)


async def _emit_completion_summary(sess: Any) -> None:
    """Task-completion ending (bug 2026-06-02).

    When the learner finishes all tasks, the model almost always calls
    `end_roleplay` WITHOUT first speaking a closing line — so `wait_for_playout`
    drains nothing and `lesson.completed` emits instantly, popping the Result
    screen in silence. `end_roleplay` defers that case to THIS background task,
    which mirrors the proven `_time_watcher` pattern: FORCE a spoken summary via
    `session.generate_reply(...)`, await its playout, THEN persist feedback and
    emit `lesson.completed`. So the learner always HEARS the wrap-up before the
    Result screen appears. Idempotent via `roleplay_end_triggered`."""
    s = sess.state
    live = getattr(sess, "session", None)
    if live is not None:
        try:
            handle = live.generate_reply(
                instructions=(
                    "The learner has COMPLETED ALL TASKS in this scenario. Stay "
                    "IN CHARACTER and speak a warm closing summary (2-3 "
                    "sentences): congratulate them on completing the situation, "
                    "note they handled it well, and give a friendly goodbye. "
                    "Speak ONLY this closing aloud — do NOT call any tool and do "
                    "NOT output JSON or anything else."
                )
            )
            # Block until the spoken summary has fully played out, so the
            # Result screen does not pop mid-speech.
            await handle.wait_for_playout()
            log.info("[wrapup] spoken completion summary finished playing")
        except Exception as e:  # noqa: BLE001
            log.warning("[wrapup] forced summary generate_reply failed: %s", e)
    sess.closing_spoken = True

    if sess.roleplay_end_triggered:
        return
    sess.roleplay_end_triggered = True

    summary = sess.pending_summary or {
        "comm_score": 70, "grammar_score": 70, "vocab_score": 70,
        "highlights": [], "errors": [], "suggestions": [],
    }
    summary["completed_tasks"] = s.completed_task_count
    summary["total_tasks"] = len(s.tasks)
    try:
        update_roleplay_feedback(
            sess.db_cfg,
            history_id=s.history_roleplay_id,
            feedback=summary,
        )
    except Exception as e:  # noqa: BLE001
        log.warning("[wrapup] persist feedback failed: %s", e)
    # iOS gates its own navigation on the agent audio track finishing playout
    # (isTutorSpeaking active-speaker signal — see LessonDetailViewModel
    # .awaitTutorFinishThenCompleteRoleplay), so emit promptly here.
    await asyncio.sleep(0.3)
    try:
        await emit_lesson_completed(
            sess.room, json.dumps(summary, ensure_ascii=False)
        )
        log.info("[wrapup] emitted lesson.completed after spoken summary")
    except Exception as e:  # noqa: BLE001
        log.warning("[wrapup] emit_lesson_completed failed: %s", e)
    # Belt-and-suspenders (2026-06-14): cắt mọi generation đang dở (vd mảnh "It…"
    # cho lượt user lọt vào lúc nói summary). Guard StopResponse ở
    # on_user_turn_completed là chính; đây là backup. interrupt() trả Future →
    # fire-and-forget.
    try:
        if live is not None:
            live.interrupt()
    except Exception:  # noqa: BLE001
        pass


# ─── Session state — bundles everything the function_tool callbacks need ────

class SessionState:
    def __init__(
        self,
        *,
        cfg: AgentConfig,
        db_cfg: DbConfig,
        room: rtc.Room,
        user_id: str,
        roleplay_id: int,
        context: dict[str, Any],
        learner_name: str,
        native_language: str,
    ) -> None:
        self.cfg = cfg
        self.db_cfg = db_cfg
        self.room = room
        self.user_id = user_id
        self.roleplay_id = roleplay_id
        self.context = context
        self.learner_name = learner_name
        self.native_language = native_language

        rp = context["roleplay"]
        profile_str = rp.get("typeLearning") or "ROLEPLAY"
        try:
            self.profile = RoleplayProfileType(profile_str)
        except ValueError:
            self.profile = RoleplayProfileType.ROLEPLAY

        # Resume from history row if it exists (agentState column).
        history = get_or_create_history(
            db_cfg,
            user_id=user_id,
            roleplay_id=roleplay_id,
        )
        if history.get("agentState"):
            self.state = RoleplayState.from_dict(history["agentState"])
            self.resuming = True
        else:
            self.state = RoleplayState(
                roleplay_id=roleplay_id,
                profile=self.profile,
                scenario_name=rp.get("name", ""),
                ai_persona=rp.get("roleAI", ""),
                user_role=rp.get("roleLearner", ""),
                context=rp.get("scenario", ""),
                opening_line=rp.get("openingLine") or "Hello!",
                duration_min=5,
                tasks=[
                    TaskState(
                        task_order=t["taskOrder"],
                        task_id=t.get("id", 0),
                        title=t.get("title", ""),
                        content=t.get("content", ""),
                        example=t.get("example", ""),
                    )
                    for t in rp.get("tasks", [])
                ],
            )
            self.resuming = False
        self.state.history_roleplay_id = history["id"]

        # Stored end-of-roleplay summary (summaryFeedback JSONB), present when the
        # roleplay was already completed. Used to re-emit lesson.completed verbatim
        # if the learner re-enters an already-completed roleplay (bug 2026-06-20) —
        # see the kickoff completed-branch.
        self.completed_summary: dict[str, Any] | None = history.get("summaryFeedback")
        # Persisted completion flag — True when the roleplay was FINALIZED: all 3
        # tasks done OR finalized on time-up at partial tasks (bug 2026-06-20,
        # force_complete). The kickoff completed-branch keys off THIS (not
        # all_tasks_completed) so a time-up-Done roleplay (e.g. 2/3) re-enters
        # SILENTLY like a 3/3-Done one — view history, no re-teaching — and the
        # learner explicitly RESETs to redo. A genuinely interrupted session
        # (left before time-up) stays cs=false → resumes normally (§6 2026-06-19).
        self.history_completion_status: bool = bool(history.get("completionStatus"))

        # Bug 2026-06-19 (RolePlay resume): CONTINUE the turn sequence from the
        # last persisted turn instead of restarting at 0. Same history row is
        # reused on resume, and the FE sorts the transcript by `sequence`;
        # restarting would collide old + new turns → jumbled / lost messages.
        # Fresh row (or post-reset, 0 children) → 0. Best-effort.
        try:
            self.turn_sequence = get_max_sequence(db_cfg, history["id"])
        except Exception as e:  # noqa: BLE001
            log.warning("get_max_sequence failed (fallback 0): %s", e)
            self.turn_sequence = 0
        self.first_user_emitted = False
        self.last_user_progress_id: int | None = None
        self.roleplay_end_triggered: bool = False
        # Guard so the forced completion-summary generation fires at most once.
        self.completion_wrapup_started: bool = False
        # Set once a closing line has been spoken (time-watcher goodbye, or the
        # forced task-completion wrap-up) — routes end_roleplay correctly.
        self.closing_spoken: bool = False
        # Scores captured from a deferred end_roleplay call, for the background
        # wrap-up (_emit_completion_summary) to persist + emit.
        self.pending_summary: dict[str, Any] | None = None
        # Live AgentSession, wired in entrypoint after construction. The tools
        # use it to force a spoken wrap-up when all tasks complete.
        self.session: Any = None

    # ── DB writes ─────────────────────────────────────────────────────

    def persist(self, force_complete: bool = False) -> None:
        # Bug 2026-06-20 (RolePlay hết-giờ phải Done): force_complete=True báo đây là
        # 1 đường KẾT THÚC (hết giờ / xong hết task) đang finalize → đánh roleplay
        # Done DÙ chưa đủ 3 task (ghi nhận số task đã xong). Lượt giữa phiên
        # (check_tasks) gọi force_complete=False → chỉ Done khi all_tasks_completed.
        # (Thay model cũ §6 2026-06-12 "hết giờ giữ cs=false để resume tích luỹ":
        # nay hết-giờ = Done + vào-lại = im-lặng/reset theo yêu cầu user; AN TOÀN vì
        # §6 2026-06-20 đã có completed-fallback + ta ÉP 100% → KHÔNG tái phát bug
        # "row split 67%". Phiên DỞ thật chưa hết giờ KHÔNG qua đường end → vẫn
        # cs=false → resume bình thường, §6 2026-06-19.)
        done = bool(force_complete or self.state.all_tasks_completed)
        # Khi Done: tab RolePlay phải đọc 100% (cổng Home Done = roleplay
        # completionPercentage); task chips vẫn hiện completed_task_orders thật (2/3).
        pct = 100 if done else self.state.completion_percentage
        try:
            update_history(
                self.db_cfg,
                history_id=self.state.history_roleplay_id,  # type: ignore[arg-type]
                tasks=self.state.completed_task_orders,
                completion_status=done,
                completion_percentage=pct,
                agent_state=self.state.to_dict(),
            )
        except Exception as e:  # noqa: BLE001
            log.warning("persist failed: %s", e)
        # Evict the backend's Home/learning-list Redis cache the moment the
        # roleplay is Done (3/3 tasks OR finalized on time-up). RolePlay is the
        # LAST tab gating a LearnPath lesson's Done, and we just wrote
        # completionStatus directly (bypassing the backend), so GET /learning
        # would otherwise keep serving a stale not-Done snapshot until its ~5 min
        # TTL → "Done chỉ chuyển sau 2-5'". On intermediate turns (not Done) there
        # is nothing to refresh. Best-effort, mirrors agent-learnpath.
        if done:
            try:
                invalidate_learning_cache(self.user_id)
            except Exception as e:  # noqa: BLE001
                log.warning("invalidate_learning_cache failed: %s", e)
            # Bug 2026-06-21 (Home Done trễ — read-then-cache race): the immediate
            # invalidate above clears the cache, but a GET /learning that was already
            # in-flight (it READ the pre-completion roleplay %) can re-WRITE the cache
            # with the STALE not-Done value just AFTER it → Home keeps serving not-Done
            # for the full ~5 min TTL ("vài phút sau mới tự Done"). Schedule ONE more
            # invalidate a few seconds later — after any such racing GET has finished
            # re-caching, and before the learner navigates back to Home — so the next
            # Home refetch computes fresh = Done. Best-effort; every persist() caller
            # runs inside the agent's async loop.
            try:
                asyncio.get_running_loop().create_task(
                    _reinvalidate_learning_after_settle(self.user_id)
                )
            except RuntimeError:
                pass  # no running loop (shouldn't happen) — immediate invalidate ran

    def record_user_turn(self, text: str, current_task: int | None = None) -> int:
        self.turn_sequence += 1
        pid = insert_progress(
            self.db_cfg,
            history_id=self.state.history_roleplay_id,  # type: ignore[arg-type]
            task=current_task,
            user_type="user",
            text=text,
            sequence=self.turn_sequence,
        )
        self.last_user_progress_id = pid
        return pid

    def record_ai_turn(self, text: str, current_task: int | None = None) -> None:
        self.turn_sequence += 1
        try:
            insert_progress(
                self.db_cfg,
                history_id=self.state.history_roleplay_id,  # type: ignore[arg-type]
                task=current_task,
                user_type="ai",
                text=text,
                sequence=self.turn_sequence,
            )
        except Exception as e:  # noqa: BLE001
            log.warning("record_ai_turn failed: %s", e)


# ─── Tools ──────────────────────────────────────────────────────────────────

@function_tool(
    description=(
        "Evaluate which tasks the learner has completed based on their latest "
        "response. Call AFTER every learner turn. completed_task_orders is a "
        "JSON array of task order numbers (1, 2, 3, ...) including previously "
        "completed ones."
    )
)
async def check_tasks(
    ctx: RunContext,  # type: ignore[no-untyped-def]
    completed_task_orders: list[int],
):
    sess: SessionState = ctx.userdata
    s = sess.state
    newly_completed: list[int] = []
    for order in completed_task_orders or []:
        if s.mark_task_completed(int(order)):
            newly_completed.append(int(order))
            log.info(
                "Task %s done (%d/%d)",
                order, s.completed_task_count, len(s.tasks),
            )
    if newly_completed:
        await emit_completed_tasks(sess.room, s.completed_task_orders)
    sess.persist()

    payload: dict[str, Any] = {
        "completed_now": newly_completed,
        "all_completed": s.all_tasks_completed,
        "completion_percentage": s.completion_percentage,
        "time_remaining_seconds": round(s.time_remaining_seconds),
    }
    if s.all_tasks_completed:
        # All tasks done → the model should call end_roleplay (with scores) so
        # we capture the evaluation. The SPOKEN closing summary is handled by
        # end_roleplay itself (it forces a spoken wrap-up before emitting
        # lesson.completed — see end_roleplay / _emit_completion_summary,
        # bug 2026-06-02). So we only need the structured tool call here.
        payload["instruction"] = (
            "All tasks completed! Call the end_roleplay tool NOW with your "
            "evaluation scores (comm/grammar/vocab 0-100, highlights, "
            "errors_json, suggestions) via the structured function-call "
            "interface — do NOT type JSON as text. A warm spoken closing "
            "summary will be delivered automatically."
        )
    elif s.time_remaining_seconds < 60:
        payload["instruction"] = (
            "Time is almost up! In your next response, stay in character and "
            "give a warm, polite closing — thank the learner and say a "
            "friendly goodbye. Speak the goodbye FIRST, then call "
            "end_roleplay in the same response."
        )
    return json.dumps(payload)


@function_tool(
    description=(
        "End the roleplay session. Call AFTER speaking your goodbye line in "
        "the SAME response. Scores are 0-100; highlights/suggestions are "
        "lists of strings in the learner's native language; errors_json is a "
        'JSON string of errors with shape [{"original","correction","explanation"}].'
    )
)
async def end_roleplay(
    ctx: RunContext,  # type: ignore[no-untyped-def]
    comm_score: int = 70,
    grammar_score: int = 70,
    vocab_score: int = 70,
    highlights: list[str] | None = None,
    errors_json: str = "[]",
    suggestions: list[str] | None = None,
):
    sess: SessionState = ctx.userdata
    if sess.roleplay_end_triggered:
        return json.dumps({"status": "already_ended"})

    s = sess.state

    # Bug 2026-06-12: CHẶN KẾT THÚC SỚM. LLM hay gọi end_roleplay (nói "Goodbye")
    # khi MỚI xong vài task (vd 2/3) trong khi còn thời gian → roleplay chỉ 67%
    # → tab RolePlay của LearnPath lesson < 100% → lesson KHÔNG Done trên Home +
    # vào lại bị tạo phiên mới (restart). Nếu CHƯA xong hết task VÀ còn thời gian
    # (>60s, ngoài cửa sổ wrap-up cuối) → KHÔNG kết thúc; trả instruction đẩy LLM
    # tiếp tục moi task còn lại. (Áp cho mọi profile.)
    if not s.all_tasks_completed and s.time_remaining_seconds > 60:
        nxt = next((t for t in s.tasks if not t.completed), None)
        nxt_desc = (getattr(nxt, "title", "") or getattr(nxt, "content", "")) if nxt else ""
        nxt_order = getattr(nxt, "task_order", "?") if nxt else "?"
        log.info(
            "[end_roleplay] BLOCKED early end — %d/%d tasks, %ds left (next=Task %s)",
            s.completed_task_count, len(s.tasks), round(s.time_remaining_seconds), nxt_order,
        )
        return json.dumps({
            "status": "not_finished",
            "completed": sorted(s.completed_task_orders),
            "remaining_count": len(s.tasks) - s.completed_task_count,
            "instruction": (
                f"DO NOT end yet — only {s.completed_task_count}/{len(s.tasks)} tasks done. "
                f"Stay in character and naturally lead the learner to complete Task "
                f"{nxt_order}: \"{nxt_desc}\". Do NOT say goodbye and do NOT call "
                f"end_roleplay until ALL tasks are completed (or time runs out)."
            ),
        })

    # Compose the iOS-shape evaluation payload from the tool args so the Result
    # screen (and persisted summaryFeedback) has scores.
    parsed_errors: list[Any] = []
    if errors_json:
        try:
            parsed_errors = json.loads(errors_json)
        except (json.JSONDecodeError, TypeError):
            pass
    summary = {
        "comm_score": max(0, min(100, comm_score)),
        "grammar_score": max(0, min(100, grammar_score)),
        "vocab_score": max(0, min(100, vocab_score)),
        "highlights": highlights or [],
        "errors": parsed_errors,
        "suggestions": suggestions or [],
        "completed_tasks": s.completed_task_count,
        "total_tasks": len(s.tasks),
    }

    # TASK-COMPLETION PATH (bug 2026-06-02): when all tasks are done the model
    # almost always calls end_roleplay WITHOUT first speaking a closing line, so
    # `wait_for_playout` below would drain nothing and lesson.completed would
    # emit instantly → Result screen pops in silence. Instead, hand the scores
    # to a background wrap-up that SPEAKS a summary (forced generate_reply),
    # waits for its playout, then persists + emits. `closing_spoken` is set by
    # the time-watcher (goodbye already spoken) so THAT path falls through to
    # the original wait-then-emit behavior below.
    live = getattr(sess, "session", None)
    if live is not None and s.all_tasks_completed and not sess.closing_spoken:
        sess.pending_summary = summary
        s.is_finished = True
        sess.persist()
        # Bug 2026-06-22: persist summaryFeedback NGAY (TRƯỚC khi nói wrap-up). Nếu user ẩn app giữa
        # lúc agent đang nói tổng kết → _emit_completion_summary (persist SAU playout, dòng ~401) KHÔNG
        # chạy tới → summaryFeedback rỗng → reconnect (completed-reentry im lặng) re-emit placeholder →
        # màn Kết quả trống. Persist sớm ở đây để summary đã nằm DB trước event client có thể lỡ;
        # _emit_completion_summary vẫn re-persist sau playout (idempotent, cùng data).
        try:
            update_roleplay_feedback(
                sess.db_cfg,
                history_id=s.history_roleplay_id,  # type: ignore[arg-type]
                feedback=summary,
            )
        except Exception as e:  # noqa: BLE001
            log.warning("[end_roleplay] early persist feedback failed: %s", e)
        if not sess.completion_wrapup_started:
            sess.completion_wrapup_started = True
            asyncio.create_task(_emit_completion_summary(sess))
            log.info(
                "[end_roleplay] all tasks done — deferring to spoken wrap-up "
                "before emitting lesson.completed"
            )
        return json.dumps({"status": "wrapup_pending", **summary})

    # NORMAL PATH (time-based ending / a closing has already been spoken).
    # Same bug class as Tab 1: the LLM finishes the tool call BEFORE the TTS has
    # finished the goodbye line. Wait for the SpeechHandle playout to drain
    # before emitting so iOS does not pop Result mid-speech.
    sess.roleplay_end_triggered = True
    s.is_finished = True
    # Reaching the NORMAL PATH means a legitimate end (the early-end guard above
    # only lets us past when all tasks are done OR time is up) → finalize as Done
    # (bug 2026-06-20: hết giờ ở 2/3 vẫn chuyển Done).
    sess.persist(force_complete=True)
    try:
        await asyncio.wait_for(ctx.wait_for_playout(), timeout=60.0)
        log.info("[end_roleplay] TTS playout finished — emitting lesson.completed")
    except asyncio.TimeoutError:
        log.warning("[end_roleplay] TTS playout timeout — emitting anyway")
    except Exception as e:  # noqa: BLE001
        log.warning("[end_roleplay] wait_for_playout failed: %s", e)

    # Persist the feedback durably BEFORE emitting, so the Result screen can
    # serve it from the backend (getRoleplayResult) without a second LLM call —
    # and so it survives a missed event / a later revisit. Best-effort: never
    # let a DB hiccup block lesson.completed.
    try:
        update_roleplay_feedback(
            sess.db_cfg,
            history_id=s.history_roleplay_id,  # type: ignore[arg-type]
            feedback=summary,
        )
    except Exception as e:  # noqa: BLE001
        log.warning("[end_roleplay] persist feedback failed: %s", e)
    await asyncio.sleep(0.3)
    await emit_lesson_completed(sess.room, json.dumps(summary, ensure_ascii=False))
    return json.dumps({"status": "roleplay_ended", **summary})


# ─── Entrypoint ─────────────────────────────────────────────────────────────

async def entrypoint(ctx: JobContext) -> None:
    cfg = load_config()
    await ctx.connect(auto_subscribe=AutoSubscribe.AUDIO_ONLY)
    log.info("Connected to room: %s", ctx.room.name)

    # Health-check rooms: health-monitor dispatches agents into "health-check-*"
    # rooms (no real participant) to verify the worker is alive — it polls
    # list_participants, so simply joining proves liveness. Running the full
    # session here only produces noise (wait_for_participant() RuntimeError +
    # wait_pc_connection churn). Hold briefly so the monitor's poll sees us,
    # then exit cleanly without starting a session.
    if ctx.room.name.startswith("health-check"):
        log.info("[health-check] room=%s — worker alive, exiting (no session)", ctx.room.name)
        await asyncio.sleep(2)
        return

    participant = await ctx.wait_for_participant()
    log.info("Participant joined: %s", participant.identity)

    @ctx.room.on("track_subscribed")
    def _on_track(track, _pub, p):  # type: ignore[no-untyped-def]
        log.info("[track_subscribed] kind=%s from=%s", track.kind, p.identity)

    job_meta = getattr(getattr(ctx, "job", None), "metadata", None) or ctx.room.metadata
    md = _parse_metadata(job_meta)
    if not md and getattr(participant, "metadata", None):
        md = _parse_metadata(participant.metadata)
    log.info("Dispatch metadata: %s", md)
    user_id = str(md.get("userId") or md.get("user_id") or "")
    roleplay_id = int(
        md.get("roleplayId") or md.get("roleplay_id")
        or md.get("lessonId") or md.get("lesson_id") or 0
    )
    if not user_id or not roleplay_id:
        log.error("Missing userId/roleplayId in dispatch metadata")
        return

    context_client = AgentContextClient(cfg.backend_base_url, cfg.internal_agent_key)
    try:
        rp_ctx = await context_client.get_roleplay_context(roleplay_id, user_id)
    except Exception as e:  # noqa: BLE001
        log.exception("Failed to fetch roleplay context: %s", e)
        return

    user_block = rp_ctx.get("user") or {}
    native_language = user_block.get("nativeLanguage") or "vi"
    learner_name = md.get("learnerName") or user_block.get("name") or ""

    db_cfg = DbConfig(
        host=cfg.db_host,
        port=cfg.db_port,
        dbname=cfg.db_name,
        user=cfg.db_user,
        password=cfg.db_password,
    )

    sess_state = SessionState(
        cfg=cfg,
        db_cfg=db_cfg,
        room=ctx.room,
        user_id=user_id,
        roleplay_id=roleplay_id,
        context=rp_ctx,
        learner_name=learner_name,
        native_language=native_language,
    )

    # ── 3-profile dispatch ───────────────────────────────────────────
    # LearnPath Tab 3 picks profile by `roleplay.typeLearning`. Demo only
    # has the ROLEPLAY profile; we preserve all three because iOS UI
    # routes to LEARNING and CUSTOM as well.
    profile = sess_state.profile
    # RESUME (2026-06-11): khi vào lại topic học dở, báo LLM task nào đã xong để
    # KHÔNG học lại từ task 1 (state khôi phục từ agentState ở SessionState.__init__).
    _completed_orders = sess_state.state.completed_task_orders
    if profile == RoleplayProfileType.LEARNING:
        system_prompt = lesson_roleplay.build_prompt(
            rp_ctx, learner_name=learner_name, completed_task_orders=_completed_orders
        )
    elif profile == RoleplayProfileType.CUSTOM:
        oa_client = OpenAIClient(api_key=cfg.openai_api_key)
        system_prompt = custom_roleplay.build_prompt(
            rp_ctx, learner_name=learner_name, openai_client=oa_client
        )
        # custom_roleplay may have generated ephemeral tasks; sync state.
        rp_tasks_after = rp_ctx["roleplay"].get("tasks", [])
        if not sess_state.state.tasks and rp_tasks_after:
            sess_state.state.tasks = [
                TaskState(
                    task_order=t["taskOrder"],
                    task_id=t.get("id", 0),
                    title=t.get("title", ""),
                    content=t.get("content", ""),
                    example=t.get("example", ""),
                )
                for t in rp_tasks_after
            ]
            sess_state.persist()
    else:
        system_prompt = scenario_roleplay.build_prompt(
            rp_ctx, learner_name=learner_name, completed_task_orders=_completed_orders
        )

    log.info("Profile=%s, %d tasks", profile.value, len(sess_state.state.tasks))

    # RESUME MEMORY (Bug 2026-06-17): the agent restores TASK progress (agentState)
    # but the LLM otherwise has NO memory of what was actually said — so on resume
    # it could not continue the right content (names/details the learner shared),
    # esp. for Custom roleplay. Reload the prior conversation turns for THIS exact
    # history row and append them to the system prompt (mirrors Freetalk). Empty on
    # a fresh session → no block. Best-effort: never block the agent on failure.
    _recent_turns: list[dict] = []
    if sess_state.state.history_roleplay_id:
        try:
            _recent_turns = get_recent_turns(
                sess_state.db_cfg,
                history_id=sess_state.state.history_roleplay_id,
                limit=_RESUME_MEMORY_MAX_TURNS,
            )
        except Exception as e:  # noqa: BLE001
            log.warning("[resume-memory] load prior turns failed: %s", e)
    if _recent_turns:
        _ai_name = (rp_ctx["roleplay"].get("roleAI") or "").strip() or "You"
        _mem_lines = [
            f"{'Learner' if m.get('userType') == 'user' else _ai_name}: {m['text']}"
            for m in _recent_turns
            if (m.get("text") or "").strip()
        ]
        if _mem_lines:
            system_prompt += (
                "\n\n## CONVERSATION SO FAR (you are RESUMING this roleplay)\n"
                "Below is what you and the learner already said. CONTINUE the same "
                "conversation naturally from where it left off — do NOT restart, do "
                "NOT re-introduce the scenario, and remember the names and details "
                "the learner already shared:\n" + "\n".join(_mem_lines)
            )
            log.info("[resume-memory] injected %d prior turns", len(_mem_lines))

    # Scenario vocabulary — used to bias pronunciation scoring toward the
    # roleplay's English words (record_user_turn extra_english_words below).
    scenario_words: set[str] = set()
    for t in sess_state.state.tasks:
        for piece in (t.content or "").split():
            scenario_words.add(piece.strip(".,!?;:\"'()[]_").lower())

    # Per-utterance grammar + communication scorer (bug fix): Azure only
    # yields prosody/accuracy/fluency, so the inline score card had EMPTY
    # Grammar (Ngữ pháp) + Communication (Giao tiếp) columns. We score each
    # English utterance with a cheap LLM call so all 3 components are
    # populated per turn. Best-effort: on failure score_utterance returns
    # None and we fall back to 0 (the prior behaviour). Reuse a single
    # client; gpt-4o-mini keeps latency/cost low regardless of cfg model.
    eval_client = OpenAIClient(api_key=cfg.openai_api_key)
    scenario_context = " ".join(
        (t.content or "").strip() for t in sess_state.state.tasks if (t.content or "").strip()
    ).strip()

    # ── STT prompt — English language anchor (2026-06-01, Option 2) ───
    # A Whisper `prompt=` is sent again, but as a NON-CONVERSATIONAL English
    # VOCABULARY LIST (not a greeting). With no prompt, gpt-4o-transcribe lost
    # its language anchor and transliterated SHORT utterances into random
    # scripts/languages ("I love music" → "Alaibub muzik") for both English
    # and native speech. LINAOI serves GLOBAL learners so we can't pin a
    # native language — but English is the universal TARGET language, so we
    # anchor toward it. A vocab list (vs the old greeting) means a real
    # learner never says it verbatim, so is_prompt_echo (min_words=6, wired in
    # _FilteredAgent.stt_node + the observer) drops Whisper's echo without
    # false-dropping real speech. (Kept independent of scenario_words above so
    # a NameError can't recur and the prompt stays static + testable.)
    stt_prompt = (
        "English conversation practice vocabulary: hello, thanks, please, "
        "yes, no, okay, today, tomorrow, morning, evening, music, travel, "
        "weather, family, friend, food, coffee, water, work, school, "
        "weekend, movie, book, study, practice, question, answer, happy, "
        "tired, busy, money, time, city, country, language, English."
    )

    # ── STT chọn theo profile ────────────────────────────────────────
    # ROLEPLAY (bottom-bar) + LEARNING (RolePlay trong LearnPath/Tab 3) dùng
    # AzureSTT gộp transcript + chấm phát âm trong 1 lần nhận dạng, CỐ ĐỊNH en-US
    # (khoá tiếng Anh — không auto-detect). CUSTOM giữ OpenAI STT đa ngôn ngữ.
    # ⚠️ en-US cố định: học viên nói tiếng Việt sẽ bị phiên âm sai (đánh đổi đã chốt).
    azure_stt: AzureSTT | None = None
    if (
        profile in (RoleplayProfileType.ROLEPLAY, RoleplayProfileType.LEARNING)
        and cfg.azure_speech_key
    ):
        azure_stt = AzureSTT(
            speech_key=cfg.azure_speech_key,
            speech_region=cfg.azure_speech_region,
            languages=["en-US", "vi-VN"],
        )
        _stt_impl = azure_stt
        log.info(
            "[AzureSTT] enabled for %s profile (STT+pronunciation gộp, en-US)",
            profile.value,
        )
    else:
        _stt_impl = openai.STT(
            model="gpt-4o-transcribe",
            detect_language=True,
            prompt=stt_prompt,
            use_realtime=True,
            noise_reduction_type=cfg.stt_noise_reduction,
            turn_detection={
                "type": "server_vad",
                "threshold": cfg.stt_vad_threshold,
                "prefix_padding_ms": 300,
                "silence_duration_ms": cfg.stt_vad_silence_ms,
            },
        )

    # ── Giọng OpenAI TTS theo Character / scenario ───────────────────
    # Backend `tts.openaiVoice` (2026-06-17): CUSTOM RolePlay (My RolePlay) →
    # giọng của Character user CHỌN LÚC TẠO (roleplay.characterId); curriculum →
    # giọng pin theo scenario. TRƯỚC ĐÂY agent chỉ đọc roleplay.openaiVoice (NULL
    # với custom) → mọi custom roleplay dùng 1 giọng mặc định, KHÔNG khớp Character.
    # Whitelist giọng gpt-4o-mini-tts hợp lệ → NULL/lạ rớt về cfg.openai_tts_voice.
    _ALLOWED_OPENAI_VOICES = {
        "alloy", "ash", "ballad", "coral", "echo", "fable",
        "nova", "onyx", "sage", "shimmer", "verse",
    }
    _tts_block = rp_ctx.get("tts") or {}
    _resolved_voice = (
        _tts_block.get("openaiVoice")  # custom → Character voice; curriculum → scenario
        or (rp_ctx.get("roleplay") or {}).get("openaiVoice")  # fallback (BE cũ)
    )
    tts_voice = (
        _resolved_voice
        if _resolved_voice in _ALLOWED_OPENAI_VOICES
        else cfg.openai_tts_voice
    )
    log.info(
        "[TTS] voice=%s (resolved=%r, provider=%s, default=%s)",
        tts_voice, _resolved_voice, _tts_block.get("provider"), cfg.openai_tts_voice,
    )

    # ── Agent (1.x API) ──────────────────────────────────────────────
    # _FilteredAgent overrides stt_node to drop Whisper prompt-echo
    # hallucinations before they reach the frontend / LLM (phantom bubble).
    # Prewarm TTS ngay (overlap session.start + LLM kickoff) → câu mở đầu warm
    # (đo: OpenAI TTS cold TTFB ~2.9s vs ~0.8s warm). Fire-and-forget, không chặn setup.
    _tts = openai.TTS(model="gpt-4o-mini-tts", voice=tts_voice)

    async def _prewarm_tts() -> None:
        try:
            async for _ in _tts.synthesize("Hello."):
                pass
            log.info("[prewarm] TTS connection warmed")
        except Exception as e:  # noqa: BLE001
            log.warning("[prewarm] TTS warm failed: %s", e)

    asyncio.create_task(_prewarm_tts())
    agent = _FilteredAgent(
        instructions=system_prompt,
        stt=_stt_impl,
        # gpt-5 (reasoning): API chỉ nhận temperature=1 → BỎ temperature khi gpt-5*
        # (tránh 400 → câm) + reasoning_effort="minimal" để cắt latency thoại (đo
        # được: default ~4s/lượt → minimal ~1.1s, hết timeout). model non-gpt-5 giữ
        # temperature đã tune. (2026-06-16: gpt-4o → gpt-5-mini.)
        llm=openai.LLM(model=cfg.openai_model, **({"reasoning_effort": "minimal"} if cfg.openai_model.startswith("gpt-5") else {"temperature": 0.7})),
        tts=_tts,
        # VAD tuned to ignore short / low-energy environmental noise being
        # mistaken for learner speech (layer C, on top of DTLN suppression).
        vad=silero.VAD.load(
            # 0.7 → 0.75: higher speech-probability gate so steady background
            # noise doesn't activate VAD.
            activation_threshold=0.5,
            # 2026-06-18: 0.2 → 0.1 để bắt từ ngắn (Hi/Hello ~150ms);
            # trước đây 0.4 (PoC AzureSTT hạ về 0.2) còn cắt mất từ ngắn.
            min_speech_duration=0.1,
            min_silence_duration=0.5,
        ),
        tools=[check_tasks, end_roleplay],
    )
    # Expose the English-anchor prompt to _FilteredAgent.stt_node so it can
    # drop Whisper's verbatim echo of it (is_prompt_echo) before it reaches
    # the room / LLM.
    agent._stt_prompt = stt_prompt  # type: ignore[attr-defined]

    # ── AgentSession with the production fixes baked in ──────────────
    tts_transforms: list[Any] = ["filter_markdown", "filter_emoji"]
    if _TEXT_REPLACE_OK:
        tts_transforms = [text_replace({"<<<NEXT>>>": " "})] + tts_transforms

    session_kwargs: dict[str, Any] = dict(
        userdata=sess_state,
        allow_interruptions=True,
        min_interruption_duration=1.0,
        min_interruption_words=3,
        min_endpointing_delay=1.0,
        max_endpointing_delay=8.0,
        # iOS keeps mic muted at start; default 15s fires user_away before
        # any audio arrives. 30 min keeps the session alive comfortably.
        user_away_timeout=1800.0,
        tts_text_transforms=tts_transforms,
    )
    if _TURN_DETECTOR_AVAILABLE:
        try:
            session_kwargs["turn_detection"] = MultilingualModel()
            log.info("Turn detector enabled (MultilingualModel)")
        except Exception as e:  # noqa: BLE001
            log.warning("Turn detector init failed: %s", e)

    session = AgentSession(**session_kwargs)
    # Expose the live session to the function_tools (module-level fns reach it
    # via ctx.userdata). check_tasks uses it to FORCE a dedicated spoken
    # completion-summary generation when all tasks are done — see check_tasks.
    sess_state.session = session

    # ── Keyboard input via built-in `text_input_cb` ──────────────────
    # iOS LessonDetailViewModel for RolePlay also appends the typed
    # bubble locally before sending; do NOT republish via transcription.
    async def _on_text_input(sess, ev):  # type: ignore[no-untyped-def]
        text = (getattr(ev, "text", "") or "").strip()
        if not text:
            return
        log.info("[chat] keyboard text: %r", text)
        # Active task = first incomplete one (for DB attribution).
        active = next(
            (t.task_order for t in sess_state.state.tasks if not t.completed),
            None,
        )
        try:
            sess_state.record_user_turn(text, current_task=active)
        except Exception as e:  # noqa: BLE001
            log.warning("[chat] record_user_turn failed: %s", e)
        sess.interrupt()
        sess.generate_reply(user_input=text)

    # ── Start session ────────────────────────────────────────────────
    await session.start(
        agent=agent,
        room=ctx.room,
        room_input_options=RoomInputOptions(
            text_enabled=True,
            audio_enabled=True,
            text_input_cb=_on_text_input,
            close_on_disconnect=False,
            # DTLN in-process noise suppression (layer A): cleans the mic
            # stream BEFORE VAD/STT see it, so background noise / other voices
            # are less likely to be mis-detected as the learner speaking.
            # None when the plugin isn't installed (local dev) → no NC, no crash.
            noise_cancellation=dtln.noise_suppression() if _DTLN_AVAILABLE else None,
        ),
        room_output_options=RoomOutputOptions(
            transcription_enabled=True,
            audio_enabled=True,
            sync_transcription=True,
        ),
    )
    log.info("Agent session started")

    # Replay any previously-completed task list when resuming so iOS
    # progress bar paints the right state on entry.
    if sess_state.resuming and sess_state.state.completed_task_orders:
        await emit_completed_tasks(ctx.room, sess_state.state.completed_task_orders)

    # ── Audio capture for Azure pronunciation (port from demo) ────────
    audio_capture = UserAudioCapture(max_seconds=15.0)
    audio_capture.attach(ctx.room, participant.identity)

    async def _assess_and_broadcast(reference_text: str) -> None:
        try:
            if not cfg.azure_speech_key:
                await emit_evaluation_skipped(ctx.room)
                return
            if azure_stt is not None:
                # AzureSTT đã chấm điểm NGAY lúc nhận dạng (gộp 1 lần Azure)
                # → lấy điểm đã stash, KHÔNG gọi Azure lần 2.
                scores = azure_stt.pop_last_scores()
            else:
                est = max(3.0, min(12.0, len(reference_text) / 25.0))
                audio_bytes = await audio_capture.get_recent_audio(seconds=est + 1.0)
                if len(audio_bytes) < 6400:
                    await emit_evaluation_skipped(ctx.room)
                    return
                scores = await asyncio.to_thread(
                    assess_pronunciation,
                    audio_bytes,
                    reference_text,
                    speech_key=cfg.azure_speech_key,
                    speech_region=cfg.azure_speech_region,
                )
            if not scores:
                await emit_evaluation_skipped(ctx.room)
                return
            try:
                insert_evaluation_history(
                    sess_state.db_cfg,
                    user_id=sess_state.user_id,
                    roleplay_id=sess_state.roleplay_id,
                    reference_text=reference_text,
                    recognized_text=scores.recognized_text or reference_text,
                    pronunciation_score=float(scores.pron_score),
                    accuracy_score=float(scores.accuracy_score),
                    fluency_score=float(scores.fluency_score),
                    completeness_score=float(scores.completeness_score),
                    prosody_score=float(scores.prosody_score),
                    final_score=float(scores.pron_score),
                    raw_assessment_response=scores.raw,
                )
            except Exception as e:  # noqa: BLE001
                log.warning("insert_evaluation_history failed: %s", e)
            # Trigger backend recompute of user_evaluation_summaries.dimensions
            # so the Home-screen skill scores reflect this new utterance.
            # Direct SQL above bypasses the REST `assessRoleplay` path that
            # normally fires `afterEvaluationHistorySaved` → without this call
            # home dimensions stay frozen at the last REST-driven snapshot
            # (bug 2026-06-03: "Home skill scores đều 0"). Best-effort: never
            # block the assessment broadcast on a refresh failure.
            try:
                await context_client.refresh_user_summary(sess_state.user_id)
            except Exception as e:  # noqa: BLE001
                log.warning("refresh_user_summary failed: %s", e)
            # Grammar + communication for THIS utterance so the inline card's
            # "Ngữ pháp" / "Giao tiếp" columns aren't blank. Run off-thread;
            # None → fall back to 0 (prior behaviour, FE shows blank).
            grammar_score = 0
            comm_score = 0
            try:
                utter = await asyncio.to_thread(
                    score_utterance,
                    eval_client,
                    scores.recognized_text or reference_text,
                    scenario_context=scenario_context,
                )
                if utter is not None:
                    grammar_score = utter.grammar
                    comm_score = utter.communication
            except Exception as e:  # noqa: BLE001
                log.warning("score_utterance failed: %s", e)
            await emit_evaluation_result(
                ctx.room,
                pron_score=scores.pron_score,
                fluency_score=scores.fluency_score,
                prosody_score=scores.prosody_score,
                grammar_score=grammar_score,
                comm_score=comm_score,
            )
        except Exception as e:  # noqa: BLE001
            log.exception("_assess_and_broadcast failed: %s", e)

    # ── Hook STT user transcripts ────────────────────────────────────
    @session.on("user_input_transcribed")
    def _on_user_transcribed(ev):  # type: ignore[no-untyped-def]
        if not getattr(ev, "is_final", False):
            return
        text = (getattr(ev, "transcript", "") or "").strip()
        if not text:
            return
        # Defense-in-depth observer (stt_node already drops upstream): static
        # instructional-phrase echoes + verbatim echoes of the English-anchor
        # vocab prompt (is_prompt_echo, >=6 words — real speech never matches).
        if is_likely_stt_hallucination(text) or is_prompt_echo(text, stt_prompt):
            log.info("[STT] dropping likely prompt-echo hallucination: %r", text)
            return
        lang = (getattr(ev, "language", "") or "").lower()
        log.info("[STT] user said: %r (lang=%s)", text, lang or "?")
        active = next(
            (t.task_order for t in sess_state.state.tasks if not t.completed),
            None,
        )
        try:
            sess_state.record_user_turn(text, current_task=active)
        except Exception as e:  # noqa: BLE001
            log.warning("record_user_turn failed: %s", e)
        if not sess_state.first_user_emitted:
            sess_state.first_user_emitted = True
            asyncio.create_task(emit_first_user_message(ctx.room, text))
        # Azure pronunciation only for English utterances.
        is_english = lang.startswith("en") if lang else is_english_utterance(
            text, extra_english_words=scenario_words,
        )
        if is_english:
            asyncio.create_task(_assess_and_broadcast(text))
        else:
            asyncio.create_task(emit_evaluation_skipped(ctx.room))

    # DIAG 2026-06-14 (RolePlay voice không nhận): theo dõi VAD phát hiện giọng
    # user. "listening → speaking" = VAD CÓ nhận audio mic; nếu không bao giờ
    # thấy "speaking" → audio mic không tới VAD (vấn đề ở subscribe/track).
    @session.on("user_state_changed")
    def _on_user_state_diag(ev):  # type: ignore[no-untyped-def]
        old = getattr(ev, "old_state", "?")
        new = getattr(ev, "new_state", "?")
        log.info("[diag] user_state: %s → %s", old, new)

    # ── Hook AI turn commits: persist to DB + JSON-in-text safety net ─
    @session.on("conversation_item_added")
    def _on_item(ev):  # type: ignore[no-untyped-def]
        try:
            item = ev.item
            role = getattr(item, "role", "")
            text = getattr(item, "text_content", None) or getattr(item, "content", "") or ""
            if role != "assistant" or not isinstance(text, str) or not text.strip():
                return
            active = next(
                (t.task_order for t in sess_state.state.tasks if not t.completed),
                None,
            )
            sess_state.record_ai_turn(text, current_task=active)

            # SAFETY NET — sometimes (especially after time-up wrap-up
            # instruction) the LLM writes `end_roleplay`'s JSON arguments
            # as TEXT in the chat bubble instead of using the structured
            # tool-call API. When that happens, the tool never fires,
            # `lesson.completed` never emits, and iOS sits on the
            # roleplay screen forever with raw JSON noise. Detect the
            # pattern, extract whatever scores we can, and force-fire
            # `emit_lesson_completed` so the Result screen still appears.
            if not sess_state.roleplay_end_triggered and _looks_like_end_roleplay_json(text):
                log.warning(
                    "[safety-net] assistant emitted end_roleplay JSON as "
                    "TEXT instead of tool call — extracting + force-firing"
                )
                asyncio.create_task(_force_end_from_text(sess_state, ctx.room, text))
        except Exception as e:  # noqa: BLE001
            log.warning("conversation_item_added persist failed: %s", e)

    # ── Timer watcher (port from demo) ───────────────────────────────
    # Every 30s, check remaining time. At 0s, instruct the agent to wrap
    # up. The agent's prompt makes it call end_roleplay after the goodbye.
    async def _time_watcher():
        while not sess_state.state.is_finished and not sess_state.roleplay_end_triggered:
            await asyncio.sleep(30)
            if sess_state.state.is_finished or sess_state.roleplay_end_triggered:
                break
            remaining = sess_state.state.time_remaining_seconds
            if remaining <= 0:
                log.info("[time] up — marking Done + instructing agent to wrap up")
                # The model is told to SPEAK the goodbye first here, so the
                # subsequent end_roleplay should take the normal wait-then-emit
                # path (not the forced task-completion wrap-up).
                sess_state.closing_spoken = True
                # Deterministic floor (bug 2026-06-20: hết-giờ = Done): mark the
                # roleplay Done NOW (cs=true, 100%) even at partial tasks, so time-up
                # = Done regardless of whether the LLM then calls end_roleplay. The
                # agent stays alive after the learner disconnects
                # (close_on_disconnect=False) so this watcher always fires ~30s of
                # time-up. A following end_roleplay re-persists idempotently + adds
                # the spoken goodbye, scores and the lesson.completed emit.
                try:
                    sess_state.persist(force_complete=True)
                except Exception as e:  # noqa: BLE001
                    log.warning("[time] force-complete persist failed: %s", e)
                try:
                    session.generate_reply(
                        instructions=(
                            "TIME IS UP. Stay IN CHARACTER and FIRST speak a "
                            "warm, polite goodbye (1-2 sentences) that thanks "
                            "the learner and wishes to see them again. AFTER "
                            "the goodbye, INVOKE the end_roleplay tool with "
                            "your evaluation scores via the structured "
                            "function-call interface — do NOT write the JSON "
                            "arguments as text in your message. Your visible "
                            "message contains ONLY the goodbye sentence; the "
                            "scores/highlights/suggestions go inside the tool "
                            "call. Never call end_roleplay without the goodbye "
                            "line first, and never type the JSON arguments out "
                            "as chat text."
                        )
                    )
                except Exception as e:  # noqa: BLE001
                    log.warning("[time] generate_reply failed: %s", e)
                break
            elif remaining <= 60:
                log.info("[time] %.0fs left — agent will be warned via check_tasks", remaining)

    asyncio.create_task(_time_watcher())

    # ── Environment-noise nudge watcher (2026-06-20) ─────────────────
    # Reuses the noise the agent already drops at stt_node: when recent STT
    # traffic is dominated by garbage/empty transcripts (a noisy room), the
    # tutor gently suggests moving somewhere quieter — at most a couple of
    # times per session, throttled. SUPPRESSED once the roleplay is ending so it
    # never injects a stray turn into the completion flow (§6 roleplay-completion
    # is sensitive). AGENT-only, FE-impact=0. NOISE_* env-tunable.
    _noise_monitor = NoiseMonitor()
    agent._noise_monitor = _noise_monitor  # type: ignore[attr-defined]

    async def _noise_watcher() -> None:
        interval = poll_interval_s()
        while True:
            await asyncio.sleep(interval)
            try:
                if getattr(sess_state, "roleplay_end_triggered", False):
                    continue
                now = time.monotonic()
                if _noise_monitor.should_nudge(now):
                    log.info(
                        "[noise] noisy environment (ratio=%.2f) → nudging learner",
                        _noise_monitor.noise_ratio_now(now),
                    )
                    session.generate_reply(instructions=(
                        "The learner's environment sounds noisy — background sound keeps "
                        "interfering with what they say. In ONE short, warm sentence spoken "
                        f"ONLY in {native_language}, gently suggest they move to a quieter "
                        "spot so the session goes smoothly. Keep it light and caring, do not "
                        "lecture, then continue naturally."
                    ))
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001
                log.warning("[noise] watcher failed (ignored): %s", e)

    _noise_task = asyncio.create_task(_noise_watcher())

    async def _cancel_noise_watch() -> None:
        _noise_task.cancel()
        try:
            await _noise_task
        except (asyncio.CancelledError, Exception):  # noqa: BLE001
            pass

    try:
        ctx.add_shutdown_callback(_cancel_noise_watch)
    except Exception as e:  # noqa: BLE001
        log.warning("[noise] could not register shutdown cancel: %s", e)

    # ── Token-usage telemetry (2026-06-20, dashboard "Chi phí AI") ───
    # Aggregate LLM/TTS/STT cho cả phiên rồi POST 1 lần lúc đóng (best-effort,
    # qua context_client — KHÔNG đụng _cursor/DB). HANDOFF kiến trúc B.
    _usage = metrics.UsageCollector()

    @session.on("metrics_collected")
    def _on_metrics(ev: MetricsCollectedEvent) -> None:  # type: ignore[no-untyped-def]
        try:
            _usage.collect(ev.metrics)
        except Exception as e:  # noqa: BLE001
            log.warning("[token-usage] collect failed: %s", e)

    async def _persist_token_usage() -> None:
        try:
            _s = _usage.get_summary()
            _conv = getattr(sess_state.state, "history_roleplay_id", None)
            await context_client.post_token_usage({
                "feature": "roleplay",
                "kind": "agent",
                "userId": user_id,
                "lessonId": roleplay_id,
                "conversationId": str(_conv) if _conv else None,
                "llmModel": cfg.openai_model,
                "llmPromptTokens": getattr(_s, "llm_prompt_tokens", 0),
                "llmCompletionTokens": getattr(_s, "llm_completion_tokens", 0),
                "llmCachedTokens": getattr(_s, "llm_prompt_cached_tokens", 0),
                "ttsModel": "gpt-4o-mini-tts",
                "ttsCharacters": getattr(_s, "tts_characters_count", 0),
                "sttModel": "azure",
                "sttAudioSeconds": getattr(_s, "stt_audio_duration", 0.0),
                "sessionStartedAt": None,
            })
        except Exception as e:  # noqa: BLE001
            log.warning("[token-usage] persist failed: %s", e)

    ctx.add_shutdown_callback(_persist_token_usage)

    # ── Kickoff: AI speaks the opening line ──────────────────────────
    opening = sess_state.state.opening_line or "Hello!"

    # Already-completed re-entry (bug 2026-06-20): the learner finished all tasks
    # but backgrounded the app mid-summary, before the FE received lesson.completed
    # → it never navigated to the Result screen. get_or_create_history returned the
    # COMPLETED row (resuming=True + all tasks done), so instead of restarting the
    # roleplay from Task 1, RE-DELIVER the completion: re-emit lesson.completed with
    # the stored summaryFeedback → the FE finishes the transition to Result. Stay
    # silent (no spoken kickoff) so iOS's "tutor finished speaking" navigation gate
    # fires immediately ("done thì dừng, không nói thêm"). Re-practice = RESET.
    # Bug 2026-06-20: fire on the PERSISTED Done flag (history_completion_status),
    # not all_tasks_completed — so a time-up-Done roleplay finalized at partial
    # tasks (e.g. 2/3) ALSO re-enters silently here, exactly like a 3/3-Done one.
    if sess_state.resuming and (
        sess_state.state.all_tasks_completed or sess_state.history_completion_status
    ):
        # Block every other completion path from double-firing (the time-watcher
        # wrap-up, end_roleplay) and stop the agent replying to any stray user turn
        # (on_user_turn_completed raises StopResponse on these flags).
        sess_state.roleplay_end_triggered = True
        sess_state.closing_spoken = True
        sess_state.completion_wrapup_started = True
        _payload = (
            dict(sess_state.completed_summary)
            if isinstance(sess_state.completed_summary, dict)
            else {
                "comm_score": 70, "grammar_score": 70, "vocab_score": 70,
                "highlights": [], "errors": [], "suggestions": [],
            }
        )
        _payload.setdefault("completed_tasks", sess_state.state.completed_task_count)
        _payload.setdefault("total_tasks", len(sess_state.state.tasks))
        log.info("[kickoff] roleplay already completed — re-emitting lesson.completed (no restart)")
        # Small settle delay so the freshly-reconnected FE is subscribed to the
        # room data channel before the event is published.
        await asyncio.sleep(1.0)
        try:
            await emit_lesson_completed(
                sess_state.room, json.dumps(_payload, ensure_ascii=False)
            )
            log.info("[kickoff] re-emitted lesson.completed for already-completed roleplay")
        except Exception as e:  # noqa: BLE001
            log.warning("[kickoff] re-emit lesson.completed failed: %s", e)
        return

    if sess_state.resuming:
        _done = sorted(sess_state.state.completed_task_orders)
        _all = [t.task_order for t in sess_state.state.tasks]
        _remaining = [o for o in _all if o not in set(_done)]
        _done_str = ", ".join(f"Task {o}" for o in _done) if _done else "none yet"
        _next_str = (
            f"continue naturally toward Task {_remaining[0]}"
            if _remaining
            else "all tasks are done — wrap up warmly"
        )
        kickoff_instructions = (
            f"The learner is RESUMING this roleplay. Stay in character as "
            f"{sess_state.state.ai_persona!r}. Already completed: {_done_str}. "
            f"Give a brief 1-sentence 'welcome back' line, then {_next_str}. "
            f"Do NOT re-introduce the scenario and do NOT re-ask completed tasks."
        )
        log.info("[kickoff] resume completed=%s remaining=%s", _done, _remaining)
    elif sess_state.profile == RoleplayProfileType.LEARNING:
        # Bug 2026-06-22: LearnPath Tab3 (profile LEARNING) — rp.openingLine RỖNG ở 198/233 bài → kickoff
        # cũ ép nói "Hello!" → MỌI roleplay chào GIỐNG NHAU + không vào vai. roleAI + scenario_name +
        # tasks CÓ sẵn → để LLM TỰ mở màn TRONG VAI. CHỈ áp cho LEARNING; bottom-bar (ROLEPLAY, có
        # openingLine thật) + CUSTOM giữ NGUYÊN nhánh else (user: bug CHỈ ở LearnPath Tab3).
        _scene = sess_state.state.context or sess_state.state.scenario_name or ""
        _real_open = (
            sess_state.state.opening_line
            if sess_state.state.opening_line and sess_state.state.opening_line != "Hello!"
            else ""
        )
        _open_hint = f' You may begin with: "{_real_open}".' if _real_open else ""
        kickoff_instructions = (
            f"Start the roleplay NOW as {sess_state.state.ai_persona!r}"
            + (f" in this situation: {_scene}." if _scene else ".")
            + " OPEN THE SCENE in character — greet the learner AS your character and naturally set up"
            " the situation so they can begin the first task."
            + _open_hint
            + " Speak ONLY your in-character opening — no explanation or meta-commentary."
        )
    else:
        kickoff_instructions = (
            f"Start the roleplay NOW. Speak this opening line in character "
            f"as {sess_state.state.ai_persona!r}: \"{opening}\" "
            f"Do NOT add explanation or meta-commentary."
        )
    log.info("[kickoff] firing generate_reply (resuming=%s)", sess_state.resuming)
    try:
        session.generate_reply(instructions=kickoff_instructions)
    except Exception as e:  # noqa: BLE001
        log.warning("[kickoff] generate_reply failed (%s) — falling back to say", e)
        try:
            session.say(opening, allow_interruptions=True)
        except Exception as e2:  # noqa: BLE001
            log.exception("[kickoff] say fallback also failed: %s", e2)


def main() -> None:
    cli.run_app(WorkerOptions(
        entrypoint_fnc=entrypoint,
        # Phải khớp với ROLEPLAY_AGENT_NAME backend constant.
        agent_name="roleplay-agent",
        # Bug 2026-06-05: never give up reconnecting to LiveKit (default 16 →
        # worker died after host reboot/blip, container "Up" but agent silent).
        max_retry=1_000_000,
    ))


if __name__ == "__main__":
    main()
