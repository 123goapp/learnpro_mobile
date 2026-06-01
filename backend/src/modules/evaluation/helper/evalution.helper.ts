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

export function pickLatestByKey<T>(items: T[], keyFn: (item: T) => string | undefined) {
  const map = new Map<string, T>();
  for (const item of items) {
    const key = keyFn(item);
    if (!key || map.has(key)) continue;
    map.set(key, item);
  }
  return map;
}
