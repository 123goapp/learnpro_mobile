import { Level } from 'src/common/enums/level.enum';
import { FolderItemType } from 'src/common/enums/folder-item-type.enum';
import { inferFolderItemType } from '@modules/analysis/utils/english-validation';
import { Speak, TypeGoalSpeak, TypeSpeak } from '@modules/speaks/entities/speak.entity';
import { SpeakStep, SpeakStepContents } from '@modules/speaks/entities/step.entity';
import * as fs from 'fs';
export interface IDataSpeak {
  speak: Speak;
}

function parseCSVWithHeader(text: string): Record<string, string>[] {
  // CSV parser (supports quoted fields with embedded newlines)
  const cells: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuote = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"') {
      if (inQuote && next === '"') {
        cell += '"';
        i++;
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === ',' && !inQuote) {
      row.push(cell);
      cell = '';
    } else if ((ch === '\r' || ch === '\n') && !inQuote) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell);
      cells.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell || row.length > 0) {
    row.push(cell);
    cells.push(row);
  }

  if (cells.length === 0) return [];

  const headerIndex = cells.findIndex(
    (r) =>
      r.some((c) => (c || '').includes('Lesson#')) &&
      (r.some((c) => (c || '').includes('Unit')) || r.some((c) => (c || '').includes('Unit#'))),
  );

  const idx = headerIndex >= 0 ? headerIndex : 0;
  const headers = cells[idx].map((h) => h.trim());

  return cells
    .slice(idx + 1)
    .filter((r) => r.some((c) => c.trim()))
    .map((r) => {
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = (r[i] ?? '').trim();
      });
      return obj;
    });
}

export function convertCsvToSpeakJson(filePath: string): IDataSpeak[] {
  const rows = parseCSVWithHeader(fs.readFileSync(filePath, 'utf-8'));
  const mapLevel = (value: string): number => {
    const key = value?.trim().toUpperCase();
    switch (key) {
      case 'A1':
        return Level.A1;
      case 'A2':
        return Level.A2;
      case 'B1':
        return Level.B1;
      case 'B2':
        return Level.B2;
      case 'C1':
        return Level.C1;
      case 'C2':
        return Level.C2;
      default:
        return Level.A1;
    }
  };

  const toStr = (value?: string) => value?.trim() || '';
  const pick = (row: Record<string, string>, keys: string[]) => {
    for (const key of keys) {
      const value = row[key];
      if (value && value.trim()) return value.trim();
    }
    return '';
  };

  const normalizeGoal = (value: string): TypeGoalSpeak | null => {
    const v = value?.trim();
    if (!v) return null;
    const goals = Object.values(TypeGoalSpeak);
    return (goals.find((g) => g === v) as TypeGoalSpeak) ?? null;
  };

  return rows.map((row) => {
    const ID = parseInt(pick(row, ['ID']), 10) || 1;
    const lessonOrder = parseInt(pick(row, ['Lesson #', 'Lesson#']), 10) || 0;
    const title = toStr(pick(row, ['Lesson Title', 'Lesson Name']));
    const topicName = toStr(pick(row, ['Topic Name', 'Topic']));
    const levelId = mapLevel(pick(row, ['Level']));
    const goal = normalizeGoal(pick(row, ['Goal']));
    const iconLesson = toStr(pick(row, ['Icon Lesson']));

    const items = [
      pick(row, ['Item 1']),
      pick(row, ['Item 2']),
      pick(row, ['Item 3']),
      pick(row, ['Item 4']),
      pick(row, ['Item 5']),
      pick(row, ['Item 6']),
      pick(row, ['Item 7']),
      pick(row, ['Item 8']),
      pick(row, ['Item 9']),
      pick(row, ['Item 10']),
      pick(row, ['Item 11']),
      pick(row, ['Item 12']),
      pick(row, ['Item 13']),
      pick(row, ['Item 14']),
      pick(row, ['Item 15']),
      pick(row, ['Item 16']),
      pick(row, ['Item 17']),
      pick(row, ['Item 18']),
      pick(row, ['Item 19']),
      pick(row, ['Item 20']),
    ]
      .map((v) => v?.trim())
      .filter(Boolean);

    const speak = new Speak();
    speak.title = title || topicName || `Speak ${lessonOrder}`;
    speak.description = topicName || speak.title;
    speak.typeLearning = TypeSpeak.SPEAK;
    speak.typeGoal = goal;
    speak.typeLevel = pick(row, ['Level']);
    speak.levelId = levelId;
    speak.duration = '';
    speak.thumbnail = '';
    speak.order = ID;
    speak.steps = [];
    speak.icon = iconLesson;

    let wordsCount = 0;
    let sentencesCount = 0;
    items.forEach((text, idx) => {
      const step = new SpeakStep();
      step.order = idx + 1;
      step.example = text;
      const content = new SpeakStepContents();
      content.language = 'en';
      content.content = text;
      content.isEvaluation = false;
      step.speakContents = [content];
      speak.steps.push(step);

      const t = inferFolderItemType(text);
      if (t === FolderItemType.WORD) {
        wordsCount += 1;
      } else {
        sentencesCount += 1;
      }
    });

    speak.words = wordsCount;
    speak.sentences = sentencesCount;

    return { speak };
  });
}
