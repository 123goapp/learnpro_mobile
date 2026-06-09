-- Seed unlock_type / code_elevenlab_voice / trial_first_time cho 20 tutor
-- theo data LearnPro_Voice_Tutor_V1.0. Idempotent: match theo name, chạy lại an toàn.
-- Chạy SAU migration 20260609030000-add-premium-trial-fields.
--   docker exec -i linaoi-postgres psql -U admin -d learn_pro < seed_premium_trial_tutors.sql

BEGIN;

-- 1) PREMIUM (mở sẵn trong phiên trial lần đầu) — TTS ElevenLabs
UPDATE characters SET unlock_type='PREMIUM', trial_first_time=true, code_elevenlab_voice='kdmDKE6EkgrWrrykO9Qt' WHERE name='Lina';
UPDATE characters SET unlock_type='PREMIUM', trial_first_time=true, code_elevenlab_voice='IsEXLHzSvLH9UMB6SLHj' WHERE name='Noah';
UPDATE characters SET unlock_type='PREMIUM', trial_first_time=true, code_elevenlab_voice='fBD19tfE58bkETeiwUoC' WHERE name='Milo';

-- 2) FREE default (revert về tutor này) — TTS OpenAI
UPDATE characters SET unlock_type='FREE',    trial_first_time=true, code_elevenlab_voice='OpenAI_TTS'           WHERE name='Ava';

-- 3) COIN (mua bằng xu) — TTS ElevenLabs theo voice riêng
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='Bn9xWp6PwkrqKRbq8cX2' WHERE name='Nova';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='qBDvhofpxp92JgXJxDjB' WHERE name='Lily';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='6u6JbqKdaQy89ENzLSju' WHERE name='Kira';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='4JVOFy4SLQs9my0OLhEw' WHERE name='Jay';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='aFueGIISJUmscc05ZNfD' WHERE name='Mira';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='N2lVS1w4EtoT3dr4eOWO' WHERE name='Arina';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='To5OCkzFL54ZOLSGA0HZ' WHERE name='Jeni';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='Xb7hH8MSUJpSbSDYk0k2' WHERE name='Aeri';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='pFZP5JQG7iQjIQuC4Bku' WHERE name='Sina';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='pqHfZKP75CvOlQylNhV4' WHERE name='Jack';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='IKne3meq5aSn9XLyUdCD' WHERE name='Leo';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='JBFqnCBsd6RMkjVDRZzb' WHERE name='Max';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='x0BWl0GyQOYZ4BTykkXW' WHERE name='Ethan';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='XB0fDUnXU5powFXDhCwa' WHERE name='Santa';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='onwK4e9ZLuTAKqWW03F9' WHERE name='Claus';
UPDATE characters SET unlock_type='COIN', trial_first_time=false, code_elevenlab_voice='nPczCjzI2devNBz1zQrb' WHERE name='Kian';

-- Kiểm tra: tutor nào CHƯA được map (sót tên / lệch tên)
-- SELECT name, unlock_type, trial_first_time, code_elevenlab_voice FROM characters ORDER BY name;

COMMIT;
