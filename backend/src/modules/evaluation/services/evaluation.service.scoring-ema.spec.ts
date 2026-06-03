/**
 * Regression locks for the 2026-06-03 scoring-formula alignment with
 * PRD_User_Progress_Evaluation_v4.1 (§6.1 EMA + §6.5 Overall).
 *
 * Two divergences from the PRD were fixed together:
 *
 *  (D1) Overall score formula. The per-USER and per-LESSON summaries computed
 *       Overall via `calculateWeightedTabScore({learning×0.4, speak×0.35,
 *       roleplay×0.25})` where speak/roleplay were PURE pronunciation — so
 *       grammar / vocabulary / communication never affected the Home total at
 *       all. PRD §6.5 wants Overall = Pron×0.25 + Fluency×0.25 + Vocab×0.20 +
 *       Grammar×0.20 + Comm×0.10. Fix: both updaters now call
 *       `calculateOverallFromDimensions` (normalized over dimensions that have
 *       data, then Math.round).
 *
 *  (D2) EMA was never applied. PRD §6.1: Skill(t) = 0.3·new + 0.7·Skill(t-1),
 *       first session = new_signal — "1 session xấu không làm sập điểm". The
 *       code took only the latest-utterance snapshot. Because the per-utterance
 *       `refresh-user-summary` endpoint fires after EVERY utterance, a stateful
 *       EMA would converge to the current session (0.7^k → 0). Fix: a STATELESS
 *       fold — each refresh re-folds the full history into sessions and replays
 *       the EMA, so the result is idempotent regardless of call count.
 *
 *       Session unit (the part the user explicitly chose): standalone PA
 *       sources (SPEAK / DEMO / ROLEPLAY pronunciation) cluster by TIME GAP
 *       (>30 min ⇒ new session) so an afternoon burst is its own EMA step and
 *       is not averaged-away into a single daily mean ("end-of-day dilution").
 *       LiveKit roleplay holistic scores already have a true session boundary
 *       (one history_roleplay_livekit row = one session) so they fold per-row.
 *
 * Layer 1 — pure-function unit tests for the math (no DB/Nest).
 * Layer 2 — source-scan locks so a future refactor can't silently revert the
 *           wiring inside EvaluationService.
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  calculateOverallFromDimensions,
  clusterSessionSignals,
  foldSessionEMA,
  initializeSkillEMA,
  updateSkillEMA,
} from '@share/utils/evalution.utils';

const approx = (v: number) => Math.round(v * 100) / 100;

describe('Scoring EMA + Overall (PRD §6.1 / §6.5) — pure math', () => {
  // ── D1: Overall = 5-dimension weighted blend, normalize over present ──────
  describe('calculateOverallFromDimensions (§6.5)', () => {
    it('applies the exact §6.5 weights when all 5 dimensions are present', () => {
      // 0.25+0.25+0.20+0.20+0.10 = 1.0
      const v = calculateOverallFromDimensions({
        pronunciation: 100,
        fluency: 80,
        vocabulary: 60,
        grammar: 40,
        communication: 20,
      });
      // 100*.25 + 80*.25 + 60*.20 + 40*.20 + 20*.10 = 25+20+12+8+2 = 67
      expect(approx(v)).toBe(67);
    });

    it('normalizes over ONLY the dimensions that have data (no 0-drag)', () => {
      // Only pronunciation present → equals pronunciation (weight renormalized).
      expect(approx(calculateOverallFromDimensions({ pronunciation: 80 }))).toBe(80);
      // pron + vocab present (weights .25 and .20) → renormalize over .45.
      const v = calculateOverallFromDimensions({ pronunciation: 60, vocabulary: 90 });
      expect(approx(v)).toBe(approx((60 * 0.25 + 90 * 0.2) / 0.45)); // 73.33
    });

    it('returns 0 when no dimension has data', () => {
      expect(calculateOverallFromDimensions({})).toBe(0);
    });
  });

  // ── D2: EMA fold (alpha = 0.3, first session = new_signal) ────────────────
  describe('foldSessionEMA (§6.1)', () => {
    it('initializes to the first signal (not 0)', () => {
      expect(foldSessionEMA([{ t: 1, value: 50 }])).toBe(50);
      expect(initializeSkillEMA(50)).toBe(50);
      expect(updateSkillEMA(90, 50)).toBe(0.3 * 90 + 0.7 * 50);
    });

    it('folds chronologically: 0.3·new + 0.7·prev', () => {
      // 50 → 0.3*75+0.7*50=57.5 → 0.3*90+0.7*57.5=67.25
      expect(approx(foldSessionEMA([
        { t: 1, value: 50 },
        { t: 2, value: 75 },
        { t: 3, value: 90 },
      ]))).toBe(67.25);
    });

    it('is order-independent of input (sorts by t) and recent gets only 0.3', () => {
      const shuffled = foldSessionEMA([
        { t: 3, value: 90 },
        { t: 1, value: 50 },
        { t: 2, value: 75 },
      ]);
      expect(approx(shuffled)).toBe(67.25);
    });

    it('returns 0 for an empty history', () => {
      expect(foldSessionEMA([])).toBe(0);
    });
  });

  // ── D2: time-cluster session grouping (the chosen session unit) ───────────
  describe('clusterSessionSignals (time-gap sessions)', () => {
    const MIN = 60_000;

    it('collapses same-partition utterances within 30 min into ONE averaged session', () => {
      const sessions = clusterSessionSignals([
        { partition: 'SPEAK|1', t: 0, value: 40 },
        { partition: 'SPEAK|1', t: 1 * MIN, value: 60 },
      ]);
      expect(sessions).toHaveLength(1);
      expect(sessions[0]).toEqual({ t: 0, value: 50 }); // avg(40,60)=50, t=earliest
    });

    it('splits into a new session when the gap exceeds 30 min', () => {
      const sessions = clusterSessionSignals([
        { partition: 'SPEAK|1', t: 0, value: 40 },
        { partition: 'SPEAK|1', t: 1 * MIN, value: 40 }, // morning burst (avg 40)
        { partition: 'SPEAK|1', t: 40 * MIN, value: 90 }, // afternoon (+39 min gap)
        { partition: 'SPEAK|1', t: 41 * MIN, value: 90 },
      ]).sort((a, b) => a.t - b.t);
      expect(sessions).toHaveLength(2);
      expect(sessions[0].value).toBe(40);
      expect(sessions[1].value).toBe(90);
      // Folded: 0.3*90 + 0.7*40 = 55 (afternoon burst is its OWN EMA step, not
      // averaged into a single daily mean of 65).
      expect(approx(foldSessionEMA(sessions))).toBe(55);
    });

    it('keeps different partitions (type|lesson) separate', () => {
      const sessions = clusterSessionSignals([
        { partition: 'SPEAK|1', t: 0, value: 40 },
        { partition: 'ROLEPLAY|1', t: 0, value: 80 },
      ]);
      expect(sessions).toHaveLength(2);
    });

    it('ignores null / NaN values', () => {
      const sessions = clusterSessionSignals([
        { partition: 'A', t: 0, value: null },
        { partition: 'A', t: 1 * MIN, value: 70 },
      ]);
      expect(sessions).toEqual([{ t: 1 * MIN, value: 70 }]);
    });
  });
});

describe('EvaluationService — D1/D2 wiring (source lock)', () => {
  const SERVICE_PATH = path.join(__dirname, 'evaluation.service.ts');
  let source = '';

  beforeAll(() => {
    source = fs.readFileSync(SERVICE_PATH, 'utf8');
  });

  function sliceFn(header: string): string {
    const startIdx = source.indexOf(header);
    expect(startIdx).toBeGreaterThan(0);
    return source
      .slice(startIdx, startIdx + 12000)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
  }

  it('updateOverallUserSummary computes Overall via §6.5 dimensions, not the legacy tab formula', () => {
    const region = sliceFn('private async updateOverallUserSummary(');
    expect(region).toContain('calculateOverallFromDimensions({');
    expect(region).not.toContain('calculateWeightedTabScore');
  });

  it('updateOverallUserSummary folds each PA source + roleplay feedback via EMA', () => {
    const region = sliceFn('private async updateOverallUserSummary(');
    expect(region).toContain("foldPaSourceEMA(others, EvaluationTypeEnum.SPEAK, 'pron')");
    expect(region).toContain("foldPaSourceEMA(others, EvaluationTypeEnum.ROLEPLAY, 'pron')");
    expect(region).toContain("foldRoleplayFeedbackEMA(rpHistoriesUser, 'grammar_score')");
  });

  it('EXCLUDES the post-Survey Demo Learning (DEMO) from the score (2026-06-03 rule)', () => {
    // DEMO is an onboarding placement try — it must NOT be folded into any score
    // dimension. (The `demo` var may still exist purely as a latest_sources
    // pointer, but DEMO must never reach a fold or a score source.)
    const region = sliceFn('private async updateOverallUserSummary(');
    expect(region).not.toContain('foldPaSourceEMA(others, EvaluationTypeEnum.DEMO');
    // Standalone_Speak (the source DEMO used to feed) is dropped from Pron/Fluency.
    expect(region).not.toContain('Standalone_Speak');
  });

  it('updateLessonSummary computes Overall via §6.5 dimensions (point-in-time, no EMA)', () => {
    const region = sliceFn('private async updateLessonSummary(');
    expect(region).toContain('calculateOverallFromDimensions({');
    expect(region).not.toContain('calculateWeightedTabScore');
  });

  it('foldPaSourceEMA uses time-cluster sessions + foldSessionEMA', () => {
    const region = sliceFn('private foldPaSourceEMA(');
    expect(region).toContain('clusterSessionSignals(');
    expect(region).toContain('foldSessionEMA(');
    expect(region).toContain('extractPaAvg(r)[pick]');
  });

  it('foldRoleplayFeedbackEMA treats one roleplay row as one session', () => {
    const region = sliceFn('private foldRoleplayFeedbackEMA(');
    expect(region).toContain('this.getFeedbackScore(');
    expect(region).toContain('foldSessionEMA(signals)');
  });
});
