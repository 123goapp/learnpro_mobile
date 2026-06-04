/**
 * Speak-Result pronunciation feedback prompt — MINIMAL_JSON rewrite.
 *
 * Spec: LearnPro "Phản hồi kết quả phát âm của AI" v1.0. The Speak result
 * screen feedback now feeds the coach LLM a MINIMAL_JSON reduced from the heavy
 * Azure assessment:
 *
 *   { score, words: [ { w, s, e, ph: [ { p, s } ] } ] }
 *
 * containing ONLY problematic words (ErrorType !== "None" OR accuracy < 80) and
 * each word's single worst phoneme. The prompt asks for a ≤15-word, single worst
 * phoneme tip in the learner's native language with Azure-code→IPA conversion.
 *
 * Behavioural tests pin the reducer (`buildMinimalPronunciation`); source-scan
 * locks pin the new prompt shape + wiring so a regression to the old verbose
 * "attempts / IPA-in-parentheses" prompt fails the suite.
 */

import * as fs from 'fs';
import * as path from 'path';
import { buildMinimalPronunciation } from '../helper/evalution.helper';
import { PronunciationAssessmentResult } from '@share/utils/evalution.utils';

function rawWithWords(
  pronScore: number,
  words: Array<{
    Word: string;
    AccuracyScore: number;
    ErrorType: string;
    Phonemes?: Array<{ Phoneme: string; AccuracyScore: number }>;
  }>,
): PronunciationAssessmentResult {
  return { NBest: [{ PronScore: pronScore, Words: words }] } as PronunciationAssessmentResult;
}

describe('buildMinimalPronunciation — Azure → MINIMAL_JSON reducer', () => {
  it('keeps only problematic words, worst phoneme each, sorted worst-first', () => {
    const raw = rawWithWords(76, [
      {
        Word: 'boarding',
        AccuracyScore: 52,
        ErrorType: 'Mispronunciation',
        Phonemes: [
          { Phoneme: 'b', AccuracyScore: 95 },
          { Phoneme: 'ao', AccuracyScore: 28 },
          { Phoneme: 'r', AccuracyScore: 80 },
        ],
      },
      {
        Word: 'please',
        AccuracyScore: 61,
        ErrorType: 'Mispronunciation',
        Phonemes: [
          { Phoneme: 'p', AccuracyScore: 90 },
          { Phoneme: 'iy', AccuracyScore: 38 },
        ],
      },
      // High-accuracy + ErrorType None → must be dropped.
      {
        Word: 'the',
        AccuracyScore: 99,
        ErrorType: 'None',
        Phonemes: [{ Phoneme: 'dh', AccuracyScore: 99 }],
      },
      // Omission → problematic even with empty phonemes.
      { Word: 'go', AccuracyScore: 0, ErrorType: 'Omission', Phonemes: [] },
    ]);

    const minimal = buildMinimalPronunciation(raw);

    expect(minimal.score).toBe(76);
    expect(minimal.words).toEqual([
      { w: 'go', s: 0, e: 'Omission', ph: [] },
      { w: 'boarding', s: 52, e: 'Mispronunciation', ph: [{ p: 'ao', s: 28 }] },
      { w: 'please', s: 61, e: 'Mispronunciation', ph: [{ p: 'iy', s: 38 }] },
    ]);
  });

  it('returns empty words when everything is good (praise-only path)', () => {
    const raw = rawWithWords(98, [
      {
        Word: 'hello',
        AccuracyScore: 99,
        ErrorType: 'None',
        Phonemes: [{ Phoneme: 'hh', AccuracyScore: 99 }],
      },
    ]);

    expect(buildMinimalPronunciation(raw)).toEqual({ score: 98, words: [] });
  });

  it('flags a low-accuracy word even when ErrorType is None', () => {
    const raw = rawWithWords(70, [
      {
        Word: 'pass',
        AccuracyScore: 71,
        ErrorType: 'None',
        Phonemes: [
          { Phoneme: 'p', AccuracyScore: 92 },
          { Phoneme: 'ae', AccuracyScore: 45 },
          { Phoneme: 's', AccuracyScore: 88 },
        ],
      },
    ]);

    const minimal = buildMinimalPronunciation(raw);
    expect(minimal.words).toEqual([
      { w: 'pass', s: 71, e: 'None', ph: [{ p: 'ae', s: 45 }] },
    ]);
  });
});

describe('Speak feedback prompt + wiring (source lock)', () => {
  const source = fs.readFileSync(path.join(__dirname, 'evaluation.service.ts'), 'utf8');

  it('prompt enforces ≤15 words + single worst phoneme + native language', () => {
    expect(source).toContain('Maximum 15 words');
    expect(source).toContain('Identify the single worst phoneme error');
    expect(source).toContain("Respond in the learner's native language");
  });

  it('prompt embeds the Azure-code → IPA mapping table', () => {
    expect(source).toContain('ao→/ɔː/');
    expect(source).toContain('ae→/æ/');
    expect(source).toContain('iy→/iː/');
  });

  it('buildSpeakFeedbackPrompt consumes MINIMAL_JSON (not the old attempts array)', () => {
    expect(source).toMatch(/buildSpeakFeedbackPrompt\(\s*minimal:\s*MinimalPronunciation/);
    // The old verbose "IPA in parentheses / attempts" prompt must be gone.
    expect(source).not.toContain('Input JSON (attempts in chronological order)');
  });

  it('the Speak call site builds MINIMAL_JSON from the Azure raw result', () => {
    expect(source).toContain('buildMinimalPronunciation(azure.raw)');
    expect(source).toMatch(/streamSpeakFeedbackWithOpenAI\(\{[\s\S]*minimal,/);
  });
});
