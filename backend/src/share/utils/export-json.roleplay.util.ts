import { CategoryRoleplay } from '@modules/role-play-livekit/entities/category-roleplay.entity';
import {
  Roleplay,
  TypeRoleplayLearning,
} from '@modules/role-play-livekit/entities/roleplay.entity';
import { RoleplayTask } from '@modules/role-play-livekit/entities/task-roleplay.entity';
import * as fs from 'fs';

// ─── CSV Parser (supports quoted fields with embedded newlines) ────────────────
export function parseCSV(text: string): Record<string, string>[] {
  const cells: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuote = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"') {
      if (inQuote && next === '"') {
        cell += '"'; // escaped quote ""
        i++;
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === ',' && !inQuote) {
      row.push(cell);
      cell = '';
    } else if ((ch === '\r' || ch === '\n') && !inQuote) {
      if (ch === '\r' && next === '\n') i++; // CRLF
      row.push(cell);
      cells.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  // last cell/row
  if (cell || row.length > 0) {
    row.push(cell);
    cells.push(row);
  }

  if (cells.length === 0) return [];

  const headers = cells[0].map((h) => h.trim());

  return cells
    .slice(1)
    .filter((r) => r.some((c) => c.trim())) // skip blank rows
    .map((r) => {
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = (r[i] ?? '').trim();
      });
      return obj;
    });
}

const toStr = (v?: string) => (v ?? '').trim();

const mapLevel = (value: string): number | null => {
  const key = value?.trim().toUpperCase();
  switch (key) {
    case 'A1':
      return 1;
    case 'A2':
      return 2;
    case 'B1':
      return 3;
    case 'B2':
      return 4;
    case 'C1':
      return 5;
    case 'C2':
      return 6;
    default:
      return null;
  }
};

export function convertCsvToRoleplayJson(filePath: string): CategoryRoleplay[] {
  const rows = parseCSV(fs.readFileSync(filePath, 'utf-8'));

  type CategoryWithRoleplays = CategoryRoleplay & { roleplays: Roleplay[] };
  const categoryMap = new Map<string, CategoryWithRoleplays>();

  for (const row of rows) {
    const goal = toStr(row['Goal']);
    if (!categoryMap.has(goal)) {
      const cat = new CategoryRoleplay() as CategoryWithRoleplays;
      cat.name = goal;
      cat.tag = goal;
      cat.icon = '';
      cat.roleplays = [] as Roleplay & Roleplay[];
      categoryMap.set(goal, cat);
    }
    const category = categoryMap.get(goal)!;

    const roomName = toStr(row['Room Name']);
    const scenario = toStr(row['Scenario']);
    const aiPersona = toStr(row['AI Persona']);
    const levelId = mapLevel(toStr(row['Level']));
    const subTheme = toStr(row['Subtheme']);
    const keyVocabulary = toStr(row['Key Vocabulary']);
    const keyVocabularies = keyVocabulary ? keyVocabulary.split(', ').map((v) => v.trim()) : [];

    const rp = new Roleplay();
    rp.name = roomName;
    rp.scenario = scenario;
    rp.description = scenario;
    rp.roleAI = aiPersona;
    rp.roleLearner = 'default';
    rp.typeLearning = TypeRoleplayLearning.ROLEPLAY;
    rp.isPremium = false;
    rp.levelId = levelId as any;
    rp.characterId = '1';
    rp.tasks = [];
    rp.subTheme = subTheme;
    rp.keyVocabularies = keyVocabularies;
    const taskRows = [
      {
        content: toStr(row['Task 1']),
        example: toStr(row['Example (Task 1)']),
      },
      {
        content: toStr(row['Task 2']),
        example: toStr(row['Example (Task 2)']),
      },
      {
        content: toStr(row['Task 3']),
        example: toStr(row['Example (Task 3)']),
      },
    ].filter((item) => item.content);

    rp.tasks = [];

    taskRows.forEach((item, idx) => {
      const task = new RoleplayTask();

      task.taskOrder = idx + 1;
      task.title = `Task ${idx + 1}`;
      task.content = item.content;
      task.example = item.example;

      rp.tasks.push(task);
    });
    category.roleplays.push(rp);
  }

  return [...categoryMap.values()];
}
