/**
 * Mục 2 audit (2026-06-14): điểm PA per-lesson phải là TB CẢ BUỔI, không chỉ
 * utterance cuối. `extractPaAvgFromRows` trung bình pron/fluency/prosody trên
 * nhiều row (bỏ qua giá trị 0/thiếu cho từng metric).
 */
import { extractPaAvgFromRows } from './evalution.helper';

const row = (pron: number, fluency: number, prosody: number) =>
  ({
    pronunciationScore: pron,
    fluencyScore: fluency,
    prosodyScore: prosody,
    evaluationResult: null,
  }) as never;

describe('extractPaAvgFromRows', () => {
  it('averages PA across ALL rows (not just the last one)', () => {
    // tái hiện ca BachNX: 3 câu pron 75/83/69 → TB ≈ 75.67 (KHÔNG phải 69 của câu cuối)
    const pa = extractPaAvgFromRows([row(75, 90, 66), row(83, 94, 63), row(69, 89, 53)]);
    expect(Math.round(pa.pron)).toBe(76); // (75+83+69)/3 = 75.67
    expect(Math.round(pa.fluency)).toBe(91); // (90+94+89)/3
    expect(Math.round(pa.prosody)).toBe(61); // (66+63+53)/3 = 60.67
  });

  it('ignores 0/missing values per-metric (one row lacking prosody không kéo TB)', () => {
    const pa = extractPaAvgFromRows([row(80, 80, 0), row(90, 90, 60)]);
    expect(pa.pron).toBe(85);
    expect(pa.prosody).toBe(60); // chỉ row có prosody>0 được tính
  });

  it('empty / all-null → 0', () => {
    expect(extractPaAvgFromRows([])).toEqual({ pron: 0, fluency: 0, prosody: 0 });
    expect(extractPaAvgFromRows([null, undefined])).toEqual({ pron: 0, fluency: 0, prosody: 0 });
  });
});
