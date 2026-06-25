"""
LiveTranslate Agent — production worker (ported from LiveTranslate_Livekit demo)
================================================================================
One-directional live interpreter. Pipeline (all streaming):

  Mic → Silero VAD → whisper-1 (STT, source pinned)
      → gpt-4o-mini (LLM, token streaming, custom worker)
      → gpt-4o-mini-tts (TTS, natural voice) → Speaker

Differences vs the standalone demo (kept behaviourally identical otherwise):
  1. Registers with `agent_name="translate-agent"` via WorkerOptions, so the
     backend's explicit dispatch (createDispatchOnce) routes translate rooms
     here — same mechanism as freetalk/roleplay/learnpath.
  2. Source/target languages + the TRANSLATE conversation id come from the
     dispatch/participant metadata the backend embeds, not hard-coded.
  3. Each turn (source utterance + translation) is persisted to
     progress_freetalk under the TRANSLATE FreetalkHistory via the existing
     internal backend endpoint (best-effort).

The LiveKit data-message protocol is IDENTICAL to the demo and to what the
iOS app already parses:
    {"type": <t>, "seq": <int>, "text": <str?>}
  t ∈ {transcript, translation_partial, translation, translation_failed, tts_skipped}
DO NOT rename these — iOS `LiveTranslateMessage` decodes them verbatim.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from collections import deque
from dataclasses import dataclass, field
from typing import Any, AsyncIterable

from dotenv import load_dotenv
from livekit import rtc
from livekit.agents import (
    Agent,
    AgentSession,
    MetricsCollectedEvent,
    metrics,
    AutoSubscribe,
    JobContext,
    JobProcess,
    ModelSettings,
    RoomInputOptions,
    WorkerOptions,
    cli,
    llm as lk_llm,
)
from livekit.plugins import openai as lk_openai, silero
from openai import AsyncOpenAI

from config import TranslateConfig, load_config
from context_client import TranslateBackendClient

load_dotenv()
logging.basicConfig(level=logging.INFO)
log = logging.getLogger("agent.livetranslate")


LANGS = {
    "en": "English", "vi": "Vietnamese", "ja": "Japanese",
    "ko": "Korean", "zh": "Chinese", "fr": "French",
    "de": "German", "es": "Spanish", "th": "Thai",
}

# Whisper silence/background hallucinations — verbatim from the demo so the
# same junk transcripts are dropped (subscribe-bait, filler, etc.).
BLACKLIST = [
    "thank you", "thanks for watching", "please subscribe",
    "like and subscribe", "bye", "you", "okay", "um", "hmm",
    "thank you for watching", "subscribe", "thanks for listening",
]


# ─── Metadata parsing (mirrors agent-freetalk) ───────────────────────────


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


def _pick_first(md: dict[str, Any], keys: list[str], default: Any = None) -> Any:
    for k in keys:
        v = md.get(k)
        if v not in (None, ""):
            return v
    return default


# ─── Dedup / cleaning (verbatim from demo) ───────────────────────────────


@dataclass
class Dedupe:
    accum: str = ""
    recent: deque = field(default_factory=lambda: deque(maxlen=5))
    seq: int = 0
    filtered: int = 0


def _check(text: str, state: Dedupe, typed: bool = False):
    """Lọc nhiễu + chống lặp cho luồng STT.

    `typed=True` (input BÀN PHÍM): bỏ qua lọc độ-dài-tối-thiểu + BLACKLIST +
    chống-lặp-chéo — vì user CỐ Ý gõ (vd "Hi", "Ok", "No" 2 ký tự là hợp lệ,
    KHÔNG phải tạp âm Whisper). Chỉ giữ gộp câu lặp trong CÙNG message.
    """
    t = text.strip()
    lo = t.lower()
    if not typed and (len(lo) < 3 or any(lo == b or lo.startswith(b + ".") for b in BLACKLIST)):
        return False, ""
    sents = [s.lower().strip() for s in re.split(r"(?<=[.!?。！？])\s+", t) if s.strip()]
    counts: dict[str, int] = {}
    for s in sents:
        counts[s] = counts.get(s, 0) + 1
        if counts[s] >= 3:
            return False, ""
    seen, unique = set(), []
    for s in re.split(r"(?<=[.!?。！？])\s+", t):
        k = s.lower().strip()
        if k and k not in seen:
            seen.add(k)
            unique.append(s)
    cleaned = " ".join(unique)
    # Input bàn phím: user cố ý gõ → KHÔNG chống-lặp-chéo (cho phép gõ lại "Hi").
    if typed:
        return True, cleaned
    tail = state.accum[-300:].lower()
    if tail and cleaned.lower() in tail:
        return False, ""
    cl = cleaned.lower()
    for rc in state.recent:
        rl = rc.lower()
        if rl in cl or cl in rl:
            return False, ""
        wa, wb = set(cl.split()), set(rl.split())
        if wa and wb and len(wa & wb) / max(len(wa), len(wb)) >= 0.75:
            return False, ""
    return True, cleaned


# ─── Streaming translation ───────────────────────────────────────────────


async def translate_streaming(oai: AsyncOpenAI, model: str, text, src, tgt, history=None):
    """STREAMING translate: yields text chunks as GPT generates them.

    `history`: list các cặp (source, translation) GẦN NHẤT → đưa làm NGỮ CẢNH
    THẬT (không chỉ "style") để LLM hiểu mạch hội thoại, giữ thuật ngữ/đại từ nhất
    quán và dịch SÁT NGHĨA hơn cho các đoạn ngắn rời rạc (tối ưu #2).
    """
    src_name = LANGS.get(src, src)
    tgt_name = LANGS.get(tgt, tgt)
    system = (
        f"You are a simultaneous interpreter translating from {src_name} to {tgt_name}. "
        f"Output ONLY the {tgt_name} translation of the LAST {src_name} line. "
        f"No explanations, no quotes, no greeting. "
        f"Preserve technical terms, proper nouns and numbers. "
        f"Use the prior conversation to resolve context, pronouns and continuation, "
        f"but DO NOT re-translate earlier lines. Keep concise and natural."
    )
    messages = [{"role": "system", "content": system}]
    if history:
        hist = "\n".join(
            f"{src_name}: {s}\n{tgt_name}: {t}" for s, t in list(history)[-5:]
        )
        messages.append({
            "role": "system",
            "content": f"Conversation so far (context only, already translated):\n{hist}",
        })
    messages.append({"role": "user", "content": text})

    stream = await oai.chat.completions.create(
        model=model,
        temperature=0.1,
        messages=messages,
        max_tokens=200,
        stream=True,
    )
    async for chunk in stream:
        delta = chunk.choices[0].delta.content
        if delta:
            yield delta


class TranslateAgent(Agent):
    """Silent interpreter — the LLM node yields nothing so the framework's
    default STT→LLM→TTS path never speaks a chatbot reply. Translation +
    speech are driven by our custom translator/speaker workers instead."""

    def __init__(self):
        super().__init__(instructions="Silent interpreter.")

    async def on_enter(self):
        pass

    async def on_user_turn_completed(self, turn_ctx, new_message):
        new_message.content = []

    async def llm_node(
        self,
        chat_ctx: lk_llm.ChatContext,
        tools: list,
        model_settings: ModelSettings,
    ) -> AsyncIterable[lk_llm.ChatChunk]:
        # Produce NOTHING — bypass the default LLM so no greeting is spoken.
        if False:
            yield  # type: ignore[unreachable]
        return


def prewarm(proc: JobProcess):
    # 2026-06-12 (tối ưu LiveTranslate #1): VAD NHẠY hơn để nghe từ XA (tivi, hội
    # trường). `activation_threshold` THẤP (0.5 → 0.35) → bắt cả giọng nhỏ/xa;
    # `min_silence` CAO hơn (0.4 → 0.6) → chờ lâu hơn trước khi cắt → câu ĐẦY ĐỦ
    # hơn (đỡ rời rạc, giúp dịch sát nghĩa — tối ưu #2). Tất cả env-tunable để
    # retune theo môi trường (phòng ồn / hội trường) mà không cần rebuild.
    proc.userdata["vad"] = silero.VAD.load(
        min_speech_duration=float(os.environ.get("TRANSLATE_VAD_MIN_SPEECH", "0.05")),
        min_silence_duration=float(os.environ.get("TRANSLATE_VAD_MIN_SILENCE", "0.6")),
        activation_threshold=float(os.environ.get("TRANSLATE_VAD_ACTIVATION", "0.35")),
        prefix_padding_duration=float(os.environ.get("TRANSLATE_VAD_PREFIX_PAD", "0.3")),
    )


async def publish_data(room, payload: dict):
    try:
        data = json.dumps(payload).encode("utf-8")
        await room.local_participant.publish_data(data, reliable=True)
    except Exception as e:  # noqa: BLE001
        log.error("Failed to publish data: %s", e)


# ─── Entrypoint ──────────────────────────────────────────────────────────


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

    # ── Resolve metadata (job → room → participant) ──────────────────
    job_meta = (
        getattr(getattr(ctx, "job", None), "metadata", None)
        or ctx.room.metadata
    )
    md = _parse_metadata(job_meta)
    log.info("Dispatch metadata: %s", md)

    src = str(_pick_first(
        md, ["src_lang", "source_language", "sourceLanguage"],
        default=cfg.default_src_lang,
    ))
    tgt = str(_pick_first(
        md, ["tgt_lang", "target_language", "targetLanguage"],
        default=cfg.default_tgt_lang,
    ))
    user_id = str(_pick_first(md, ["userId", "user_id", "identity"], default=""))
    conversation_id_raw = _pick_first(
        md, ["conversationId", "conversation_id", "lessonId", "lesson_id"], default=0
    )
    try:
        conversation_id = int(conversation_id_raw or 0)
    except (TypeError, ValueError):
        conversation_id = 0

    log.info(
        "=== LiveTranslate === room=%s  %s → %s  conv=%s user=%s",
        ctx.room.name, src, tgt, conversation_id, user_id,
    )

    client = TranslateBackendClient(cfg.backend_base_url, cfg.internal_agent_key)
    oai = AsyncOpenAI(api_key=cfg.openai_api_key, max_retries=2, timeout=20.0)

    # ── One-shot content title (mirror agent-freetalk) ───────────────
    # The backend token endpoint seeds the TRANSLATE conversation `name`
    # with a placeholder "Phiên dịch HH:mm DD/MM". After enough turns are
    # persisted we POST summary-initial so the backend LLM-overwrites it
    # with a content-based title in the user's NATIVE language — same
    # endpoint + behaviour Freetalk uses (e.g. "Du lịch Đà Lạt 🏔️").
    #
    # Gate = number of SOURCE (user) utterances persisted before firing.
    # 2 mirrors Freetalk's tuned gate: fires mid-session so the title is
    # saved well before iOS refreshes its history list on exit, while
    # still giving the LLM real content to title from. ENV-overridable.
    summary_state = {"fired": False}
    summary_after_n_user_turns = int(
        os.environ.get("TRANSLATE_NAME_AFTER_N_USER_TURNS", "2")
    )

    def _trigger_summary_initial_if_due() -> None:
        """Fire the one-shot content-title generation once enough source
        turns are persisted. Fire-and-forget, best-effort."""
        if summary_state["fired"]:
            return
        if not conversation_id or not user_id:
            return
        if dd.seq < summary_after_n_user_turns:
            return
        summary_state["fired"] = True
        log.info(
            "[summary-initial] triggering LLM content title after %d source turns",
            dd.seq,
        )
        asyncio.create_task(
            client.trigger_summary_initial(conversation_id, user_id)
        )

    # ── Streaming pipeline ───────────────────────────────────────────
    session = AgentSession(
        vad=ctx.proc.userdata["vad"],
        stt=lk_openai.STT(model=cfg.stt_model, language=src),
        llm=lk_openai.LLM(model=cfg.llm_model, temperature=0),
        tts=lk_openai.TTS(
            model=cfg.tts_model,
            voice=cfg.tts_voice,
            instructions=cfg.tts_instructions,
        ),
        allow_interruptions=False,
        discard_audio_if_uninterruptible=False,
        min_endpointing_delay=0.3,
        max_endpointing_delay=1.5,
        preemptive_generation=False,
    )

    dd = Dedupe()
    # Lịch sử SONG NGỮ (source, translation) gần nhất → ngữ cảnh THẬT cho LLM dịch
    # sát nghĩa + nhất quán (tối ưu #2). maxlen giới hạn để prompt gọn + rẻ.
    history_pairs: deque = deque(maxlen=8)

    stt_queue: asyncio.Queue = asyncio.Queue()
    tts_queue: asyncio.Queue = asyncio.Queue()
    session_closed = asyncio.Event()

    def _persist(seq: int, user_type: str, text: str) -> None:
        """Fire-and-forget persistence — never blocks the pipeline.

        Source utterance → userType=user (odd sequence 2*seq-1)
        Translation      → userType=ai   (even sequence 2*seq)
        so rows stay chronological per turn in progress_freetalk.
        """
        if not conversation_id or not text:
            return
        sequence = (2 * seq - 1) if user_type == "user" else (2 * seq)
        asyncio.create_task(
            client.add_message(
                conversation_id, user_type=user_type, text=text, sequence=sequence
            )
        )

    async def translator_worker():
        while True:
            try:
                if session_closed.is_set():
                    return
                seq, cleaned = await stt_queue.get()
                if session_closed.is_set():
                    return
                log.info("[T-START #%d] %s", seq, cleaned[:60])

                full_translation = ""
                buffer = ""
                try:
                    async for delta in translate_streaming(
                        oai, cfg.llm_model, cleaned, src, tgt, history_pairs
                    ):
                        full_translation += delta
                        buffer += delta
                        if len(buffer) >= 5:
                            await publish_data(ctx.room, {
                                "type": "translation_partial",
                                "seq": seq,
                                "text": full_translation,
                            })
                            buffer = ""
                except Exception as e:  # noqa: BLE001
                    log.error("[T-FAIL #%d] %s", seq, e)
                    await publish_data(ctx.room, {
                        "type": "translation_failed",
                        "seq": seq,
                    })
                    stt_queue.task_done()
                    continue

                full_translation = full_translation.strip()
                if not full_translation:
                    stt_queue.task_done()
                    continue

                history_pairs.append((cleaned, full_translation))
                log.info("[T-DONE #%d] %s", seq, full_translation[:60])

                await publish_data(ctx.room, {
                    "type": "translation",
                    "seq": seq,
                    "text": full_translation,
                })
                _persist(seq, "ai", full_translation)

                await tts_queue.put((seq, full_translation))
            except Exception as e:  # noqa: BLE001
                log.exception("Translator error: %s", e)
            finally:
                try:
                    stt_queue.task_done()
                except Exception:
                    pass

    async def speaker_worker():
        while True:
            try:
                if session_closed.is_set():
                    return
                # Drop old chunks if backlog (user spoke faster than TTS).
                while tts_queue.qsize() > cfg.max_tts_backlog:
                    try:
                        old_seq, _ = tts_queue.get_nowait()
                        log.warning("[BACKLOG-DROP #%d] backlog=%d", old_seq, tts_queue.qsize())
                        await publish_data(ctx.room, {
                            "type": "tts_skipped",
                            "seq": old_seq,
                        })
                        tts_queue.task_done()
                    except asyncio.QueueEmpty:
                        break

                seq, text = await tts_queue.get()
                if session_closed.is_set():
                    tts_queue.task_done()
                    return

                log.info("[TTS-START #%d] queue_size=%d", seq, tts_queue.qsize())
                try:
                    await session.say(text, allow_interruptions=False, add_to_chat_ctx=False)
                    log.info("[TTS-DONE #%d]", seq)
                except Exception as e:  # noqa: BLE001
                    log.error("[TTS-FAIL #%d] %s", seq, e)
                    if "isn't running" in str(e) or "not running" in str(e):
                        session_closed.set()
                        return
            except Exception as e:  # noqa: BLE001
                log.exception("Speaker error: %s", e)
            finally:
                try:
                    tts_queue.task_done()
                except Exception:
                    pass

    translator_task = asyncio.create_task(translator_worker())
    speaker_task = asyncio.create_task(speaker_worker())

    @session.on("user_input_transcribed")
    def on_stt(ev):  # type: ignore[no-untyped-def]
        if not getattr(ev, "is_final", False):
            return
        t = (getattr(ev, "transcript", "") or "").strip()
        if not t:
            return
        ok, cleaned = _check(t, dd)
        if not ok:
            dd.filtered += 1
            log.info("[DEDUPE] filtered: %s", t[:50])
            return
        dd.seq += 1
        dd.accum += " " + cleaned
        dd.recent.append(cleaned)
        log.info("[STT #%d] %s", dd.seq, cleaned[:80])

        asyncio.create_task(publish_data(ctx.room, {
            "type": "transcript",
            "seq": dd.seq,
            "text": cleaned,
        }))
        _persist(dd.seq, "user", cleaned)
        # After enough source turns persist, ask backend to LLM-generate a
        # content-based history title (replaces the placeholder name).
        _trigger_summary_initial_if_due()

        try:
            stt_queue.put_nowait((dd.seq, cleaned))
        except asyncio.QueueFull:
            log.warning("[STT-QUEUE-FULL]")

    # ── Keyboard (typed) input handler — same pipeline as voice ───────────
    # iOS sends typed messages over the lk.chat text-stream
    # (`sendText(text, for: "lk.chat")`). The framework routes them here via
    # RoomInputOptions.text_input_cb. We push the typed text through the EXACT
    # SAME translation pipeline the voice (STT) path uses so typed input is
    # transcribed → translated → spoken just like speech.
    #
    # CRITICAL: do NOT republish typed text to lk.transcription — iOS already
    # renders the typed bubble locally; re-publishing would duplicate it. We
    # only emit the "transcript" data message, exactly as the voice path does.
    async def _on_text_input(sess, ev):  # type: ignore[no-untyped-def]
        text = (getattr(ev, "text", "") or "").strip()
        if not text:
            return
        # typed=True → bỏ lọc tạp âm/min-length/chống-lặp (user gõ "Hi" là hợp lệ).
        ok, cleaned = _check(text, dd, typed=True)
        if not ok:
            dd.filtered += 1
            log.info("[DEDUPE] filtered (keyboard): %s", text[:50])
            return
        dd.seq += 1
        dd.accum += " " + cleaned
        dd.recent.append(cleaned)
        log.info("[CHAT #%d] %s", dd.seq, cleaned[:80])

        asyncio.create_task(publish_data(ctx.room, {
            "type": "transcript",
            "seq": dd.seq,
            "text": cleaned,
        }))
        _persist(dd.seq, "user", cleaned)
        _trigger_summary_initial_if_due()

        try:
            stt_queue.put_nowait((dd.seq, cleaned))
        except asyncio.QueueFull:
            log.warning("[CHAT-QUEUE-FULL]")

    await session.start(
        agent=TranslateAgent(),
        room=ctx.room,
        room_input_options=RoomInputOptions(
            text_enabled=True,
            audio_enabled=True,
            text_input_cb=_on_text_input,
        ),
    )
    log.info("=== Pipeline ready: %s + %s + %s ===",
             cfg.stt_model, cfg.llm_model, cfg.tts_model)

    # ── Token-usage telemetry (2026-06-20, dashboard "Chi phí AI") ───
    # Aggregate LLM/TTS/STT cho cả phiên rồi POST 1 lần lúc đóng (best-effort,
    # qua TranslateBackendClient — chỉ THÊM telemetry, KHÔNG đụng pipeline/
    # dispatch/data-message §1.7). HANDOFF kiến trúc B.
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
            await client.post_token_usage({
                "feature": "livetranslate",
                "kind": "agent",
                "userId": user_id,
                "lessonId": None,
                "conversationId": str(conversation_id) if conversation_id else None,
                "llmModel": cfg.llm_model,
                "llmPromptTokens": getattr(_s, "llm_prompt_tokens", 0),
                "llmCompletionTokens": getattr(_s, "llm_completion_tokens", 0),
                "llmCachedTokens": getattr(_s, "llm_prompt_cached_tokens", 0),
                "ttsModel": cfg.tts_model,
                "ttsCharacters": getattr(_s, "tts_characters_count", 0),
                "sttModel": cfg.stt_model,
                "sttAudioSeconds": getattr(_s, "stt_audio_duration", 0.0),
                "sessionStartedAt": None,
            })
        except Exception as e:  # noqa: BLE001
            log.warning("[token-usage] persist failed: %s", e)

    ctx.add_shutdown_callback(_persist_token_usage)

    @session.on("close")
    def _on_session_close(ev):  # type: ignore[no-untyped-def]
        log.info("[SESSION-CLOSE] clearing queues + stopping workers")
        session_closed.set()
        # Safety net: if the mid-session title trigger never fired (e.g.
        # the user spoke only 1 source turn, or a backend hiccup ate the
        # in-session call), fire it now so a short translate session still
        # gets a content title instead of the "Phiên dịch HH:mm" placeholder.
        # ≥1 persisted source turn is required so the LLM has content.
        if not summary_state["fired"] and conversation_id and user_id and dd.seq >= 1:
            summary_state["fired"] = True
            log.info(
                "[summary-initial] firing on session close (safety net — %d source turns)",
                dd.seq,
            )
            asyncio.create_task(
                client.trigger_summary_initial(conversation_id, user_id)
            )
        for q in (stt_queue, tts_queue):
            while not q.empty():
                try:
                    q.get_nowait()
                    q.task_done()
                except Exception:
                    break

    try:
        await session_closed.wait()
        log.info("[ENTRYPOINT] session_closed signaled, shutting down workers")
    finally:
        translator_task.cancel()
        speaker_task.cancel()
        try:
            await asyncio.wait_for(
                asyncio.gather(translator_task, speaker_task, return_exceptions=True),
                timeout=2.0,
            )
        except asyncio.TimeoutError:
            log.warning("[ENTRYPOINT] workers did not exit within 2s")


def main() -> None:
    cli.run_app(
        WorkerOptions(
            entrypoint_fnc=entrypoint,
            prewarm_fnc=prewarm,
            # Must match TRANSLATE_AGENT_NAME in backend
            # (`src/share/utils/aes-function.ts`).
            agent_name="translate-agent",
            # Bug 2026-06-05: never give up reconnecting to LiveKit (default 16 →
            # worker died after host reboot/blip, container "Up" but agent silent).
            max_retry=1_000_000,
        )
    )


if __name__ == "__main__":
    main()
