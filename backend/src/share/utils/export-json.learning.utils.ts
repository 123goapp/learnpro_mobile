import { LearningContent } from '@modules/learning/entities/content.entity';
import { LearningGrammarPoint } from '@modules/learning/entities/grammar-point.entity';
import { LearningLesson } from '@modules/learning/entities/lesson.entity';
import { LearningLevel } from '@modules/learning/entities/level.entity';
import { LearningUnit } from '@modules/learning/entities/unit.entity';
import { LearningWord } from '@modules/learning/entities/word.entity';
import { Roleplay } from '@modules/role-play-livekit/entities/roleplay.entity';
import { RoleplayTask } from '@modules/role-play-livekit/entities/task-roleplay.entity';
import { Speak } from '@modules/speaks/entities/speak.entity';
import { SpeakStep, SpeakStepContents } from '@modules/speaks/entities/step.entity';
import { Step, StepContent, StepType } from '@modules/step/entities/step.entity';
import * as fs from 'fs';
import { Level } from 'src/common/enums/level.enum';

export interface IDataLesson {
  learning: LearningLesson;
  roleplay: Roleplay;
  speak: Speak;
}

const toStr = (value?: string) => value?.trim() || '';

const pick = (row: Record<string, string>, keys: string[]) => {
  for (const key of keys) {
    const value = row[key];
    if (value && value.trim()) return value.trim();
  }
  return '';
};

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

export function convertCsvToLearnJson(filePath: string): IDataLesson[] {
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

  const joinSpeaking = (row: Record<string, string>) => {
    const parts = [
      pick(row, ['Speaking Practice 1 (Tab2)', 'Luyện nói 1']),
      pick(row, ['Speaking Practice 2 (Tab2)', 'Luyện nói 2']),
      pick(row, ['Speaking Practice 3 (Tab2)', 'Luyện nói 3']),
    ]
      .map((v) => v?.trim())
      .filter(Boolean);
    return parts.join('\n');
  };
  const listSpeaking = (row: Record<string, string>) => {
    return [
      pick(row, ['Speaking Practice 1 (Tab2)', 'Luyện nói 1']),
      pick(row, ['Speaking Practice 2 (Tab2)', 'Luyện nói 2']),
      pick(row, ['Speaking Practice 3 (Tab2)', 'Luyện nói 3']),
    ]
      .map((v) => v?.trim())
      .filter(Boolean);
  };

  return rows.map((row) => {
    const levelId = mapLevel(pick(row, ['Level', 'Cấp']));
    const unitId = parseInt(pick(row, ['Unit#']), 10) || null;
    const duration = toStr(pick(row, ['Duration (min)', 'Thời gian (phút)']));

    const learning = new LearningLesson();
    const lessonOrder = parseInt(pick(row, ['Lesson#']), 10) || 0;

    const lessonDescription = toStr(pick(row, ['Lesson Description']));
    const icon = toStr(pick(row, ['Icon']));
    learning.title = toStr(pick(row, ['Lesson Name', 'Tên Lesson (EN)']));
    learning.level = levelId;
    learning.description = lessonDescription;
    learning.icon = icon;
    learning.type = toStr(pick(row, ['Unit Name', 'Tên Unit (EN)']));
    learning.order = lessonOrder;
    learning.unitId = unitId ?? undefined;
    learning.lesson_benchmark_time = parseInt(duration, 10) || undefined;
    learning.isActive = true;
    learning.steps = [];
    learning.contents = [];

    const level = new LearningLevel();
    level.name = levelId as unknown as string;

    const unit = new LearningUnit();
    unit.id = unitId ?? undefined;
    unit.title = toStr(pick(row, ['Unit Name', 'Tên Unit (EN)']));
    unit.totalLessons = 0;
    unit.order = unitId;
    unit.levelId = levelId;
    unit.level = level;
    learning.unit = unit;

    let stepOrder = 1;

    /**
     * Tạo một step và push vào learning.steps
     */
    const makeStep = (
      type: StepType,
      title: string,
      wordOrStructure: string,
      contents?: string[],
      userAction?: boolean,
    ) => {
      const step = new Step();
      step.title = title;
      step.type = type;
      step.order = stepOrder++;
      step.language = 'en';
      step.word_or_structure = wordOrStructure;
      step.maxAttempts = 3;
      const example = contents?.[0] ?? wordOrStructure;
      step.example = example;
      step.userAction = userAction;
      if (contents && contents.length > 0) {
        step.contents = contents.map((content, idx) => {
          const sc = new StepContent();
          sc.language = idx === 0 ? 'en' : `en-${idx + 1}`;
          sc.content = content;
          sc.voice_link = '';
          (sc as unknown as { example?: string }).example =
            type === StepType.BLANK ? example : content;
          return sc;
        });
      }
      learning.steps?.push(step);
    };

    /**
     * Đọc giá trị TRUE/FALSE từ CSV (cột action)
     * CSV lưu là chuỗi "TRUE" / "FALSE"
     */
    const isActionEnabled = (value: string | undefined): boolean =>
      (value ?? '').trim().toUpperCase() === 'TRUE';

    // ── GREETING ────────────────────────────────────────────────────────────────
    const greetingWord = toStr(row['Greeting']);
    if (greetingWord) {
      const greetingActions = [row['Action 1 greeting'], row['Action 2 greeting']];
      greetingActions.forEach((actionVal, idx) => {
        makeStep(
          StepType.GREETING,
          `Greeting action ${idx + 1}`,
          greetingWord,
          [greetingWord],
          isActionEnabled(actionVal),
        );
      });
    }

    const vocabActionKeys = [
      ['Action 1 từ vựng 1', 'Action 2 từ vựng 1', 'Action 3 từ vựng 1'],
      ['Action 1 từ vựng 2', 'Action 2 từ vựng 2', 'Action 3 từ vựng 2'],
      ['Action 1 từ vựng 3', 'Action 2 từ vựng 3', 'Action 3 từ vựng 3'],
      ['Action 1 từ vựng 4', 'Action 2 từ vựng 4', 'Action 3 từ vựng 4'],
      ['Action 1 từ vựng 5', 'Action 2 từ vựng 5', 'Action 3 từ vựng 5'],
    ];
    const vocabWordKeys = ['Từ vựng 1', 'Từ vựng 2', 'Từ vựng 3', 'Từ vựng 4', 'Từ vựng 5'];

    vocabWordKeys.forEach((wordKey, vocabIdx) => {
      const vocabWord = toStr(row[wordKey]);
      if (!vocabWord) return;

      vocabActionKeys[vocabIdx].forEach((actionKey) => {
        makeStep(
          StepType.VOCABULARY,
          vocabWord,
          vocabWord,
          [vocabWord],
          isActionEnabled(row[actionKey]),
        );
      });
    });

    // ── GRAMMAR ──────────────────────────────────────────────────────────────────
    const grammarPoint = toStr(pick(row, ['Grammar Point', 'Điểm ngữ pháp']));
    const grammarExample = toStr(pick(row, ['Grammar Example', 'Câu ví dụ ngữ pháp']));
    if (grammarPoint) {
      const grammarActions = [row['Action 1 ngữ pháp'], row['Action 2 ngữ pháp']];
      grammarActions.forEach((actionVal) => {
        makeStep(
          StepType.GRAMMAR,
          grammarPoint,
          grammarPoint,
          [grammarExample || grammarPoint],
          isActionEnabled(actionVal),
        );
      });
    }

    // ── FILL-IN-THE-BLANK ────────────────────────────────────────────────────────
    const fillBlankPairs: Array<{ actionKey: string; valueKey: string }> = [
      { actionKey: 'Action 1 Fill-blank 1', valueKey: 'Fill-blank 1' },
      { actionKey: 'Action 1 Fill-blank 2', valueKey: 'Fill-blank 2' },
      { actionKey: 'Action 1 Fill-blank 3', valueKey: 'Fill-blank 3' },
    ];

    fillBlankPairs.forEach(({ actionKey, valueKey }) => {
      const sentence = toStr(row[valueKey]);
      if (!sentence) return;
      makeStep(
        StepType.BLANK,
        'Fill in the blank',
        sentence,
        [sentence],
        isActionEnabled(row[actionKey]),
      );
    });
    const vocabValues = [
      row['Từ vựng 1'],
      row['Từ vựng 2'],
      row['Từ vựng 3'],
      row['Từ vựng 4'],
      row['Từ vựng 5'],
    ]
      .map((v) => v?.trim())
      .filter(Boolean);
    const fillBlankParts = [
      toStr(pick(row, ['Fill-blank 1'])),
      toStr(pick(row, ['Fill-blank 2'])),
      toStr(pick(row, ['Fill-blank 3'])),
    ].filter(Boolean);
    const fillBlankFallback = toStr(pick(row, ['Fill-in-the-blank Exercise']));
    const fillBlankContents = fillBlankParts.length
      ? fillBlankParts
      : [fillBlankFallback].filter(Boolean);

    const content = new LearningContent();
    content.title = learning.title;
    content.description = '';
    content.prompt = '';
    content.exerciseWordsCount = vocabValues.length;
    content.exerciseGrammarCount = grammarPoint ? 1 : 0;
    content.lectureAvailable = true;
    content.practiceAvailable = true;
    content.words = vocabValues.map((text) => {
      const w = new LearningWord();
      w.text = text;
      w.ipa = '';
      w.meaning = '';
      w.pronunciationAudioUrl = '';
      return w;
    });
    content.grammarPoints = grammarPoint
      ? [
          (() => {
            const g = new LearningGrammarPoint();
            g.grammarPoint = grammarPoint;
            g.example = grammarExample;
            return g;
          })(),
        ]
      : [];

    learning.contents.push(content);

    const roleplay = new Roleplay();
    roleplay.name = toStr(pick(row, ['Scenario (Tab3)', 'Tình huống Tab3']));
    roleplay.description = '';
    roleplay.levelId = levelId as unknown as Level;
    roleplay.scenarioTag = '';
    roleplay.isPremium = false;
    roleplay.roleLearner = toStr(pick(row, ['Role Learner']));
    roleplay.roleAI = toStr(pick(row, ['Role AI']));
    roleplay.tasks = [];

    const tasks = [row['Task 1'], row['Task 2'], row['Task 3']]
      .map((v) => v?.trim())
      .filter(Boolean);
    const taskExamples = [row['Task 1 Ví dụ'], row['Task 2 Ví dụ'], row['Task 3 Ví dụ']]
      .map((v) => v?.trim())
      .filter((v, idx) => tasks[idx]);

    tasks.forEach((content, idx) => {
      const task = new RoleplayTask();
      task.taskOrder = idx + 1;
      task.content = content;
      task.example = taskExamples[idx] || '';
      roleplay.tasks.push(task);
    });

    const speak = new Speak();
    speak.title = learning.title;
    speak.description = joinSpeaking(row) || learning.title;
    speak.levelId = levelId;
    speak.duration = duration;
    speak.thumbnail = '';
    speak.order = lessonOrder;
    speak.steps = [];

    listSpeaking(row).forEach((text, idx) => {
      const step = new SpeakStep();
      step.order = idx + 1;
      step.example = text;
      const content = new SpeakStepContents();
      content.language = 'en';
      content.content = text;
      step.speakContents = [content];
      speak.steps.push(step);
    });

    return {
      learning,
      roleplay,
      speak,
    };
  });
}
