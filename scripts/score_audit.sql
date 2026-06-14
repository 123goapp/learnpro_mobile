-- Score-pipeline audit (DEV only). Run:
--   psql -v uid="<userId>" -v lvl="1" -f score_audit.sql
-- lvl = learning_level.name của level user (A1='1'..C2='6').
\pset border 2
\set ON_ERROR_STOP off

\echo '========== 0. PROFILE =========='
SELECT user_id, level, current_level, name, native_language
FROM profiles WHERE user_id = :'uid';

\echo '========== A1. RAW evaluation_histories (theo type + step) =========='
SELECT evaluation_type AS type, COALESCE(step_type::text,'(null)') AS step,
       count(*) AS rows,
       count(*) FILTER (WHERE (evaluation_result->>'correct')='true')  AS correct,
       count(*) FILTER (WHERE (evaluation_result->>'correct')='false') AS wrong,
       round(avg(NULLIF(pronunciation_score,0))) AS avg_pron,
       round(avg(NULLIF(fluency_score,0)))       AS avg_flu,
       count(*) FILTER (WHERE evaluation_result->'gpt_eval' IS NOT NULL) AS has_gpt
FROM evaluation_histories
WHERE user_id = :'uid'
GROUP BY evaluation_type, step_type
ORDER BY evaluation_type, step_type;

\echo '========== A2. RAW history_roleplay_livekit (summaryFeedback) =========='
SELECT "roleplayId" AS rp, "completionStatus" AS done, "completionPercentage" AS pct,
       "summaryFeedback"->>'comm_score'    AS comm,
       "summaryFeedback"->>'grammar_score' AS grammar,
       "summaryFeedback"->>'vocab_score'   AS vocab,
       "updatedAt"::timestamp(0) AS updated
FROM history_roleplay_livekit
WHERE "userId" = :'uid'::uuid
ORDER BY "updatedAt" DESC;

\echo '========== A3. RAW progress_speak =========='
SELECT "lessonId" AS lesson_id, "completionStatus" AS done, "completionPercentage" AS pct,
       cardinality("learnedWordIds") AS learned, attempt
FROM progress_speak WHERE "userId" = :'uid'::uuid ORDER BY "lessonId";

\echo '========== B. lesson_evaluation_summaries (per-lesson, resolved level theo >0) =========='
SELECT les.lesson_id,
       (les.dimensions->>'pronunciation')  AS pron,
       (les.dimensions->>'fluency')        AS flu,
       (les.dimensions->>'vocabulary')     AS vocab,
       (les.dimensions->>'grammar')        AS gram,
       (les.dimensions->>'communication')  AS comm,
       les.total_evaluation_score AS total, les.mapped_level AS mapped,
       les.learning_score AS ln, les.roleplay_score AS rp, les.speak_score AS sp,
       (les.dimensions->'trend'->'delta'->>'totalEvaluationScore') AS delta,
       CASE
         WHEN les.learning_score > 0 AND ll.id IS NOT NULL THEN 'LEARN:'||ll.level
         WHEN les.roleplay_score > 0 AND rp.id IS NOT NULL THEN 'RP:'||rp."levelId"
         WHEN les.speak_score   > 0 AND sp.id IS NOT NULL THEN 'SPEAK:'||sp."levelId"
         WHEN ll.id IS NOT NULL THEN 'LEARN:'||ll.level
         WHEN rp.id IS NOT NULL THEN 'RP:'||rp."levelId"
         WHEN sp.id IS NOT NULL THEN 'SPEAK:'||sp."levelId" END AS resolved
FROM lesson_evaluation_summaries les
LEFT JOIN learning_lesson ll ON ll.id = les.lesson_id
LEFT JOIN speak sp ON sp.id = les.lesson_id
LEFT JOIN roleplay rp ON rp.id = les.lesson_id
WHERE les.user_id = :'uid'
ORDER BY les.lesson_id;

\echo '========== C1. HOME per-level: pron/flu/comm = AVG(NULLIF 0) các dòng resolve về level :lvl =========='
WITH scoped AS (
  SELECT les.dimensions,
    CASE
      WHEN les.learning_score > 0 AND ll.id IS NOT NULL THEN ll.level
      WHEN les.roleplay_score > 0 AND rp.id IS NOT NULL THEN rp."levelId"
      WHEN les.speak_score   > 0 AND sp.id IS NOT NULL THEN sp."levelId"
      WHEN ll.id IS NOT NULL THEN ll.level
      WHEN rp.id IS NOT NULL THEN rp."levelId"
      WHEN sp.id IS NOT NULL THEN sp."levelId" END AS lvl
  FROM lesson_evaluation_summaries les
  LEFT JOIN learning_lesson ll ON ll.id = les.lesson_id
  LEFT JOIN speak sp ON sp.id = les.lesson_id
  LEFT JOIN roleplay rp ON rp.id = les.lesson_id
  WHERE les.user_id = :'uid'
)
SELECT COALESCE(ROUND(AVG(NULLIF((dimensions->>'pronunciation')::numeric,0))),0) AS pron,
       COALESCE(ROUND(AVG(NULLIF((dimensions->>'fluency')::numeric,0))),0)       AS flu,
       COALESCE(ROUND(AVG(NULLIF((dimensions->>'communication')::numeric,0))),0) AS comm,
       count(*) AS n_rows
FROM scoped WHERE lvl = :'lvl'::int;

\echo '========== C2. HOME per-level: vocab/grammar = COVERAGE level :lvl =========='
SELECT
  (SELECT count(*) FROM learning_word w
     JOIN learning_content c ON c.id=w."contentId" JOIN learning_lesson l ON l.id=c."lessonId"
     JOIN learning_unit u ON u.id=l."unitId" JOIN learning_level lv ON lv.id=u."levelId"
   WHERE lv.name = :'lvl') AS total_words,
  (SELECT count(DISTINCT (eh.evaluation_result->>'word_id')) FROM evaluation_histories eh
   WHERE eh.user_id=:'uid' AND eh.evaluation_type='LEARNING' AND eh.step_type='vocabulary'
     AND (eh.evaluation_result->>'correct')='true' AND eh.evaluation_result->>'word_id' IS NOT NULL
     AND (eh.evaluation_result->>'word_id') IN (
       SELECT w.id::text FROM learning_word w JOIN learning_content c ON c.id=w."contentId"
       JOIN learning_lesson l ON l.id=c."lessonId" JOIN learning_unit u ON u.id=l."unitId"
       JOIN learning_level lv ON lv.id=u."levelId" WHERE lv.name=:'lvl')) AS correct_words,
  (SELECT count(*) FROM steps s JOIN learning_lesson l ON l.id=s."lessonId"
     JOIN learning_unit u ON u.id=l."unitId" JOIN learning_level lv ON lv.id=u."levelId"
   WHERE lv.name=:'lvl' AND s.type='blank') AS total_blanks,
  (SELECT count(DISTINCT ((eh.evaluation_result->>'lesson_id')||':'||(eh.evaluation_result->>'blank_index')))
   FROM evaluation_histories eh
   WHERE eh.user_id=:'uid' AND eh.evaluation_type='LEARNING' AND eh.step_type='blank'
     AND (eh.evaluation_result->>'correct')='true' AND eh.evaluation_result->>'blank_index' IS NOT NULL
     AND (eh.evaluation_result->>'lesson_id') IN (
       SELECT l.id::text FROM learning_lesson l JOIN learning_unit u ON u.id=l."unitId"
       JOIN learning_level lv ON lv.id=u."levelId" WHERE lv.name=:'lvl')) AS correct_blanks;

\echo '========== D. lesson_history_summary (% bài cho progresLevel + cờ Done) =========='
SELECT "lessonId" AS lesson_id, "completionPercentage" AS pct,
       "learningCompletionPercentage" AS learn_pct,
       "speakCompletionPercentage" AS speak_pct,
       "roleplayCompletionPercentage" AS rp_pct,
       "completionStatus" AS done, "everCompleted" AS ever
FROM lesson_history_summary WHERE "userId" = :'uid' ORDER BY "lessonId";
