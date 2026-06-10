-- Chuẩn hoá time_voice_learn / time_silient_learn theo Excel LearnPro_Voice_Tutor_V1.0
-- Map theo TÊN cột: time_voice_learn<-'Time voice learn', time_silient_learn<-'Time silent learn'
-- Lina: chỉnh khít mốc 05:02 (Excel gốc overlap). 12 tutor có data; 8 tutor COIN còn lại Excel rỗng -> giữ nguyên.
BEGIN;
CREATE TABLE IF NOT EXISTS _bak_char_timelearn_20260610 AS
  SELECT id, name, time_voice_learn, time_silient_learn FROM characters;
UPDATE characters SET time_silient_learn='00:00 - 05:02', time_voice_learn='05:02 - 10:06' WHERE name='Lina';
UPDATE characters SET time_silient_learn='00:00 - 05:02', time_voice_learn='05:02 - 10:06' WHERE name='Noah';
UPDATE characters SET time_silient_learn='00:00 - 08:00', time_voice_learn='08:00 - 15:22' WHERE name='Milo';
UPDATE characters SET time_silient_learn='00:00 - 03:26', time_voice_learn='03:26 - 11:22' WHERE name='Nova';
UPDATE characters SET time_silient_learn='00:00 - 05:20', time_voice_learn='05:20 - 11:10' WHERE name='Lily';
UPDATE characters SET time_silient_learn='00:00 - 03:26', time_voice_learn='03:26 - 09:21' WHERE name='Kira';
UPDATE characters SET time_silient_learn='00:00 - 07:17', time_voice_learn='07:17 - 15:07' WHERE name='Jay';
UPDATE characters SET time_silient_learn='00:00 - 03:25', time_voice_learn='03:25 - 09:17' WHERE name='Mira';
UPDATE characters SET time_silient_learn='00:00 - 03:26', time_voice_learn='03:26 - 09:21' WHERE name='Ava';
UPDATE characters SET time_silient_learn='00:00 - 07:22', time_voice_learn='07:22 - 14:23' WHERE name='Leo';
UPDATE characters SET time_silient_learn='00:00 - 06:07', time_voice_learn='06:07 - 11:29' WHERE name='Max';
UPDATE characters SET time_silient_learn='00:00 - 03:29', time_voice_learn='03:29 - 09:01' WHERE name='Ethan';
COMMIT;
