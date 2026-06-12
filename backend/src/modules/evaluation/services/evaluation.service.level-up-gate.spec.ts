/**
 * Regression lock (2026-06-12) — GATE auto qua level siết theo phản biện công thức.
 *
 * Điều kiện qua level (đồng thời):
 *  - (#5) điểm sang BAND kế: `mappedLevel > currentLevel` (bỏ vùng-chết biên điểm).
 *  - (#4) bài học mềm: `learningProgress.percent >= LEVEL_UP_LESSON_PERCENT` (mặc định 90,
 *    KHÔNG còn cứng 100) → 1 bài lỗi không khoá nâng level.
 *  - (#1+#2) SÀN từng kỹ năng: MỌI skill >= ratio×levelMax (skill=0/missing rớt →
 *    không skip kỹ năng; skill mạnh không gánh skill yếu).
 *
 * Source-lock (evaluation.service constructor rất nặng → khoá theo source).
 */
import * as fs from 'fs';
import * as path from 'path';

const SVC = fs.readFileSync(path.join(__dirname, 'evaluation.service.ts'), 'utf8');

describe('EvaluationService — gate auto qua level (siết công thức)', () => {
  it('#4 bài học mềm: dùng LEVEL_UP_LESSON_PERCENT (env, default 90), KHÔNG cứng 100', () => {
    expect(SVC).toContain('LEVEL_UP_LESSON_PERCENT');
    expect(SVC).toMatch(/LEVEL_UP_LESSON_PERCENT\s*=\s*Number\(process\.env\.LEVEL_UP_LESSON_PERCENT\s*\?\?\s*90\)/);
    expect(SVC).toContain('learningProgress.percent < LEVEL_UP_LESSON_PERCENT');
    // cascade cũng dùng ngưỡng mềm, không còn `< 100` cứng
    expect(SVC).toContain('updatedLearningProgress.percent < LEVEL_UP_LESSON_PERCENT');
  });

  it('dùng ĐÚNG nguồn PER-LEVEL (getLevelScopedSnapshot) — KHÔNG dùng dims global', () => {
    expect(SVC).toContain('getEvaluationSnapshot(userId, activeLearningLevel)');
    expect(SVC).toContain('perLevelSkills');
    expect(SVC).toMatch(/levelSnapshot\??\.averageSkillScores/);
  });

  it('#1+#2 sàn từng kỹ năng per-level: mọi skill >= ratio×levelMax', () => {
    expect(SVC).toContain('LEVEL_UP_MIN_SKILL_RATIO');
    expect(SVC).toContain('minSkillFloor');
    expect(SVC).toMatch(/getLevelMaxScore\(activeLearningLevel\)\s*\*\s*LEVEL_UP_MIN_SKILL_RATIO/);
    expect(SVC).toContain('skillsAtFloor');
    // every() trên skill PER-LEVEL (s.score), đủ 5 skill
    expect(SVC).toMatch(/perLevelSkills\.every\(\(s\)\s*=>\s*Number\(s\?\.score\s*\?\?\s*0\)\s*>=\s*minSkillFloor\)/);
    expect(SVC).toContain('perLevelSkills.length >= 5');
  });

  it('#5 điểm sang band kế: mappingLevel(per-level total) > currentLevel', () => {
    expect(SVC).toContain('scoreReachesNextBand');
    expect(SVC).toContain('perLevelMapped = mappingLevel(perLevelTotal)');
    expect(SVC).toMatch(/Number\(perLevelMapped\)\s*>\s*Number\(activeLearningLevel\)/);
    // nâng level dùng perLevelMapped (không phải mappedLevel global)
    expect(SVC).toMatch(/updateProfileLevelIfNeeded\(\s*userId,\s*perLevelMapped/);
  });

  it('gate hợp nhất 3 điều kiện trong 1 guard return false', () => {
    expect(SVC).toMatch(/!scoreReachesNextBand[\s\S]{0,120}LEVEL_UP_LESSON_PERCENT[\s\S]{0,60}!skillsAtFloor/);
  });
});
