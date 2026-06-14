import { PronunciationAssessmentResult } from '@share/utils/evalution.utils';
import { promises as fsp } from 'fs';
import { EvaluationHistory } from '../entities/evalution-history.entity';

export function getRecognizedText(raw: PronunciationAssessmentResult): string | null {
  const best = raw?.NBest?.[0];
  return best?.Display ?? raw?.DisplayText ?? best?.Lexical ?? null;
}

export function buildAzureScores(raw: PronunciationAssessmentResult) {
  const best = raw?.NBest?.[0];
  return {
    pronunciationScore: best?.PronScore ?? null,
    fluencyScore: best?.FluencyScore ?? null,
    prosodyScore: best?.ProsodyScore ?? null,
    accuracyScore: best?.AccuracyScore ?? null,
    completenessScore: best?.CompletenessScore ?? null,
  };
}

export function getWavMetaFromBuffer(buffer: Buffer): {
  durationMs?: number;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  dataSize?: number;
} {
  if (!buffer || buffer.length < 44) return {};

  try {
    const riff = buffer.toString('ascii', 0, 4);
    const wave = buffer.toString('ascii', 8, 12);
    if (riff !== 'RIFF' || wave !== 'WAVE') return {};

    let offset = 12;
    let sampleRate: number | undefined;
    let channels: number | undefined;
    let bitsPerSample: number | undefined;
    let dataSize: number | undefined;

    while (offset + 8 <= buffer.length) {
      const chunkId = buffer.toString('ascii', offset, offset + 4);
      const chunkSize = buffer.readUInt32LE(offset + 4);
      const chunkDataStart = offset + 8;

      if (chunkId === 'fmt ' && chunkDataStart + 16 <= buffer.length) {
        channels = buffer.readUInt16LE(chunkDataStart + 2);
        sampleRate = buffer.readUInt32LE(chunkDataStart + 4);
        bitsPerSample = buffer.readUInt16LE(chunkDataStart + 14);
      } else if (chunkId === 'data') {
        dataSize = chunkSize;
      }

      if (
        sampleRate !== undefined &&
        channels !== undefined &&
        bitsPerSample !== undefined &&
        dataSize !== undefined
      ) {
        break;
      }

      offset = chunkDataStart + chunkSize + (chunkSize % 2);
    }

    const bytesPerSample = bitsPerSample ? bitsPerSample / 8 : undefined;
    const durationMs =
      channels && sampleRate && bytesPerSample && dataSize !== undefined
        ? Math.round((dataSize / (channels * sampleRate * bytesPerSample)) * 1000)
        : undefined;

    return { durationMs, sampleRate, channels, bitsPerSample, dataSize };
  } catch {
    return {};
  }
}

export async function getWavMetaFromPath(filePath: string): Promise<{
  durationMs?: number;
  sampleRate?: number;
  channels?: number;
  bitsPerSample?: number;
  dataSize?: number;
}> {
  try {
    const fileBuffer = await fsp.readFile(filePath);
    return getWavMetaFromBuffer(fileBuffer);
  } catch {
    return {};
  }
}

export async function safeUnlink(filePath?: string) {
  if (!filePath) return;
  try {
    await fsp.unlink(filePath);
  } catch {
    return;
  }
}

export function getNumberFromResult(value: unknown): number | null {
  return typeof value === 'number' && !Number.isNaN(value) ? value : null;
}

export function extractPaAvg(history?: EvaluationHistory | null) {
  const result = history?.evaluationResult;
  const paAvg = (result?.pa_avg as Record<string, unknown>) ?? undefined;
  return {
    pron: getNumberFromResult(paAvg?.pron_score) ?? history?.pronunciationScore ?? 0,
    fluency: getNumberFromResult(paAvg?.fluency_score) ?? history?.fluencyScore ?? 0,
    prosody: getNumberFromResult(paAvg?.prosody_score) ?? history?.prosodyScore ?? 0,
  };
}

/**
 * 2026-06-14 (Mục 2 audit): trung bình PA (pron/fluency/prosody) trên TOÀN BỘ
 * utterance của 1 buổi, thay vì chỉ lấy row mới nhất (pickLatestByKey) — vốn
 * khiến điểm per-lesson Speak chỉ phản ánh CÂU CUỐI (thường yếu nhất) → lệch so
 * với màn Kết quả (đã là TB cả buổi). Bỏ qua row không có điểm tương ứng (NULL/0
 * cho từng metric) để 1 utterance thiếu prosody không kéo trung bình xuống.
 */
export function extractPaAvgFromRows(rows: Array<EvaluationHistory | null | undefined>) {
  const valid = (rows ?? []).filter(Boolean) as EvaluationHistory[];
  const avgOf = (pick: (pa: { pron: number; fluency: number; prosody: number }) => number) => {
    const vals = valid.map((r) => pick(extractPaAvg(r))).filter((v) => typeof v === 'number' && v > 0);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : 0;
  };
  return {
    pron: avgOf((pa) => pa.pron),
    fluency: avgOf((pa) => pa.fluency),
    prosody: avgOf((pa) => pa.prosody),
  };
}

export function extractLearningMetric(
  history: EvaluationHistory | null,
  key: string,
): number | null {
  const result = history?.evaluationResult;
  const calculatedScores = (result?.calculated_scores as Record<string, unknown>) ?? undefined;
  return getNumberFromResult(result?.[key]) ?? getNumberFromResult(calculatedScores?.[key]);
}

export type PronunciationIssue = {
  word: string;
  errorType?: string;
  accuracyScore?: number;
};

export function extractPronunciationIssues(
  raw: PronunciationAssessmentResult,
  options?: { accuracyThreshold?: number },
): PronunciationIssue[] {
  const threshold = options?.accuracyThreshold ?? 80;
  const best = raw?.NBest?.[0];
  const words = best?.Words ?? [];
  const issues = new Map<string, PronunciationIssue>();

  for (const w of words) {
    const wordText = (w.Word ?? '').trim();
    if (!wordText) continue;
    const errorType = w.ErrorType ?? undefined;
    const accuracyScore =
      typeof w.AccuracyScore === 'number' && !Number.isNaN(w.AccuracyScore)
        ? w.AccuracyScore
        : undefined;

    const hasErrorType = Boolean(errorType && errorType !== 'None');
    const hasLowAccuracy = typeof accuracyScore === 'number' && accuracyScore < threshold;

    if (!hasErrorType && !hasLowAccuracy) continue;

    const key = wordText.toLowerCase();
    const existing = issues.get(key);
    if (!existing) {
      issues.set(key, { word: wordText, errorType, accuracyScore });
      continue;
    }

    const shouldReplace =
      (typeof accuracyScore === 'number' &&
        (existing.accuracyScore === undefined || accuracyScore < existing.accuracyScore)) ||
      (existing.errorType === undefined && errorType !== undefined);
    if (shouldReplace) {
      issues.set(key, { word: wordText, errorType, accuracyScore });
    }
  }

  return Array.from(issues.values());
}

/**
 * MINIMAL_JSON shape fed to the Speak-Result pronunciation coach prompt
 * (LearnPro spec "Phản hồi kết quả phát âm của AI" v1.0). We strip the heavy
 * Azure assessment down to ONLY what the coach needs so the LLM stays fast and
 * focused on the single worst phoneme:
 *
 *   { score, words: [ { w, s, e, ph: [ { p, s } ] } ] }
 *
 *   - score : overall pronunciation score (NBest[0].PronScore, rounded)
 *   - words : ONLY problematic words (ErrorType !== "None" OR accuracy < threshold)
 *   - w/s/e : word text / word accuracy / Azure ErrorType
 *   - ph    : the word's worst phoneme(s) only (lowest AccuracyScore), where
 *             p = Azure phoneme code (e.g. "ao"), s = phoneme accuracy
 *
 * Phoneme code → IPA conversion is delegated to the prompt (mapping table lives
 * there), so this reducer keeps Azure's raw codes untouched.
 */
export type MinimalPhoneme = { p: string; s: number };
export type MinimalWord = { w: string; s: number; e: string; ph: MinimalPhoneme[] };
export type MinimalPronunciation = { score: number; words: MinimalWord[] };

export function buildMinimalPronunciation(
  raw: PronunciationAssessmentResult,
  options?: {
    accuracyThreshold?: number;
    maxWords?: number;
    maxPhonemesPerWord?: number;
  },
): MinimalPronunciation {
  const threshold = options?.accuracyThreshold ?? 80;
  const maxWords = options?.maxWords ?? 5;
  const maxPhonemesPerWord = options?.maxPhonemesPerWord ?? 1;

  const best = raw?.NBest?.[0];
  const score = Math.round(Number(best?.PronScore ?? best?.AccuracyScore ?? 0));
  const words = best?.Words ?? [];

  const problematic: MinimalWord[] = [];
  for (const w of words) {
    const wordText = (w.Word ?? '').trim();
    if (!wordText) continue;

    const errorType = w.ErrorType ?? 'None';
    const accuracyScore =
      typeof w.AccuracyScore === 'number' && !Number.isNaN(w.AccuracyScore)
        ? w.AccuracyScore
        : undefined;

    const hasErrorType = errorType !== 'None';
    const hasLowAccuracy = typeof accuracyScore === 'number' && accuracyScore < threshold;
    if (!hasErrorType && !hasLowAccuracy) continue;

    const phonemes: MinimalPhoneme[] = (w.Phonemes ?? [])
      .map((p) => ({
        p: (p.Phoneme ?? '').trim(),
        s:
          typeof p.AccuracyScore === 'number' && !Number.isNaN(p.AccuracyScore)
            ? Math.round(p.AccuracyScore)
            : 0,
      }))
      .filter((p) => p.p.length > 0)
      .sort((a, b) => a.s - b.s)
      .slice(0, maxPhonemesPerWord);

    problematic.push({
      w: wordText,
      s: typeof accuracyScore === 'number' ? Math.round(accuracyScore) : 0,
      e: errorType,
      ph: phonemes,
    });
  }

  problematic.sort((a, b) => a.s - b.s);
  return { score, words: problematic.slice(0, maxWords) };
}

export function pickLatestByKey<T>(items: T[], keyFn: (item: T) => string | undefined) {
  const map = new Map<string, T>();
  for (const item of items) {
    const key = keyFn(item);
    if (!key || map.has(key)) continue;
    map.set(key, item);
  }
  return map;
}
