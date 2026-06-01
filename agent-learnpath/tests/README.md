# agent-learnpath regression tests

Pytest suite that locks down the 4 fixed bugs so they can't silently regress
during future refactors.

## Run locally

```bash
cd linaoi-v3/agent-learnpath
pip install pytest pytest-asyncio
python -m pytest tests/ -v
```

Tests do NOT require a live DB, Redis, LiveKit server, or OpenAI / Azure key
— everything is mocked / static-source-scanned.

## What each test file guards

| File | Bug it guards |
|------|---------------|
| `test_prompt_builder.py` | **Bug 2** — 6-step flow + transition rules + golden rule (tool BEFORE speech) + record-attempt rule + summary→end_lesson rule + message-formatting rule. If any of these are dropped from `prompt_builder.py` the LLM loses lesson structure. |
| `test_lesson_engine.py`  | **Bug 2** — state machine: 6 steps in order, percent calc reaches 100, scoreable-step strings match backend enum, resume-state round-trip. |
| `test_events.py`         | **Bug 3** — data-channel payload shapes EXACTLY match what `LiveKitLessonEvent.parse` on iOS reads: `lesson.completed.message`, `lesson.progress.{completedSteps,totalSteps,percent,progressId,stepType}`, `evaluation_message.message.data.data.rawAssessmentResponse.scores[]`, `completed_tasks.tasks`. A rename anywhere here makes iOS silently drop the event. |
| `test_agent_main_regression.py` | **Bug 1** (end_lesson waits for TTS playout), **Bug 3** (sync_transcription, close_on_disconnect=False, no keyboard republish, STT pinned, interruption tuning), **Bug 4** (no audio-track wait, generate_reply for kickoff, user_away_timeout ≥ 600, AUDIO_ONLY subscribe). |

## What these tests DON'T cover (manual smoke needed)

- DB writes against real prod schema (run `agent_main.py` against staging).
- Azure pronunciation against live audio.
- iOS app actually playing the agent's audio output.
- LiveKit ICE/STUN negotiation.

Cover these with the manual smoke checklist in `docs/FE_INTEGRATION_GUIDE.md`.
