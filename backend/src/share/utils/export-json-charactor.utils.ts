import { Character } from '@modules/character/entities/character.entity';
import { Gender } from 'src/common/enums/gender.enum';
import * as fs from 'fs';
export interface IDataCharacter {
  character: Partial<Character>;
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

  const headerIndex = cells.findIndex((r) => {
    const normalized = r.map((c) => (c || '').trim().toLowerCase());
    return normalized.includes('tutorname') && normalized.includes('nation');
  });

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

export function convertCsvToCharacterJson(filePath: string): IDataCharacter[] {
  const rows = parseCSVWithHeader(fs.readFileSync(filePath, 'utf-8'));

  return rows
    .filter((row) => row.TutorName?.trim())
    .map((row) => ({
      character: {
        name: row.TutorName,
        gender: resolveGender(row.Gender),
        price: row.Coin ?? '0',
        countryCode: row.Nation,
        personality: splitPersonality(row.Persionality),
        introMessage: row.Intro,
        timeVoiceLearn: row.Timevoicelearn,
        timeSilientLearn: row.Timesilentlearn,
      },
    }));
}

function splitPersonality(value?: string): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function resolveGender(value?: string): Gender {
  const normalized = (value ?? '').trim().toLowerCase();

  if (['male', 'nam', 'm'].includes(normalized)) {
    return Gender.MALE;
  }

  if (['female', 'nữ', 'nu', 'f'].includes(normalized)) {
    return Gender.FEMALE;
  }

  return Gender.UNSPECIFIED;
}
