#!/usr/bin/env python3
"""
Replace the Server B (demo) standalone Speak-tab material with the full,
authoritative Speak material pulled from the SOURCE prod DB (153.75.226.165).

Context
-------
The Speak tab (iOS) is served by LearningService/SpeaksService directly from the
`speak` table filtered to `typeLearning = 'SPEAK'` (My Vocab folders are
`typeLearning='FOLDER'`; per-lesson LearnPath speak is `typeLearning='LEARNING'`).
The FE buckets the Speak tab by LEVEL (Beginner..Expert), not by typeGoal.

Server B currently has only 50 old by-goal SPEAK rows (3-ish steps each), whereas
the SOURCE DB holds the complete, Excel-matching Speak material as 363 code-tagged
rows (`code` like A1-SC-01 / A1-SE-G1-01), each with 13 steps = 5 vocab + 8
sentences. This script:

  1. DELETEs Server B `speak WHERE typeLearning='SPEAK'` (cascade steps/contents;
     lesson_bundle.speakId is ON DELETE SET NULL but none of these are linked).
     KEEPS typeLearning='LEARNING' (per-lesson CORE, user deferred) and
     typeLearning='FOLDER' (My Vocab — USER DATA). progress_speak /
     speak_word_history have NO FK to speak, so user progress is untouched.
  2. INSERTs the 363 SOURCE material rows (SC + SE, typeLearning='SPEAK', 13 steps)
     into Server B, remapping levelId by learning_level.name and deriving typeGoal
     for SE rows from the code's G-number (SC stays NULL). Per-step contents
     (language/voices/isEvaluation/content/meaning) are copied verbatim.
  3. FLUSHDB redis cache (optional; via --flush) — done by caller.

Dry-run by default. Pass --apply to write.

Env: SRC_DSN, DST_DSN (libpq DSN strings).
"""
import os
import re
import sys
import argparse

import psycopg

SC_RE = re.compile(r"^[ABC][12]-SC-\d+$")
SE_RE = re.compile(r"^[ABC][12]-SE-(G\d+)-\d+$")
MATERIAL_RE = re.compile(r"^[ABC][12]-S[CE]-")

# CEFR string -> learning_level.name (ordinal as text)
TYPELEVEL_TO_ORDINAL = {"A1": "1", "A2": "2", "B1": "3", "B2": "4", "C1": "5", "C2": "6"}

# SE code G-number -> typeGoal enum (user-chosen mapping)
GOAL_MAP = {
    "G1": "Career & Work",
    "G2": "Daily Conversation",
    "G3": "Travel & Living Abroad",
    "G4": "Exams & Academic",
    "G5": "Confidence & Fluency",
}


def build_level_map(dc):
    """learning_level.name (str) -> id, preferring the row that actually has units."""
    dc.execute(
        """SELECT l.id, l.name,
                  (SELECT count(*) FROM learning_unit u WHERE u."levelId"=l.id) AS units
           FROM learning_level l"""
    )
    best = {}  # name -> (id, units)
    for lid, name, units in dc.fetchall():
        key = str(name)
        if key not in best or units > best[key][1]:
            best[key] = (lid, units)
    return {k: v[0] for k, v in best.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="write changes (default: dry-run)")
    args = ap.parse_args()

    src_dsn = os.environ["SRC_DSN"]
    dst_dsn = os.environ["DST_DSN"]

    src = psycopg.connect(src_dsn)
    dst = psycopg.connect(dst_dsn)
    sc = src.cursor()
    sc2 = src.cursor()
    dc = dst.cursor()

    level_map = build_level_map(dc)
    print("Server B learning_level name->id:", level_map)
    for ordn in set(TYPELEVEL_TO_ORDINAL.values()):
        if ordn not in level_map:
            print(f"FATAL: Server B has no learning_level name={ordn!r}", file=sys.stderr)
            sys.exit(1)

    # Source material rows (SC + SE), curriculum only (userId NULL), in code order.
    sc.execute(
        """SELECT id, title, description, "typeLevel", icon, words, sentences, "order", code
           FROM speak
           WHERE code ~ '^[ABC][12]-S[CE]-' AND "userId" IS NULL
           ORDER BY code"""
    )
    mats = sc.fetchall()
    n_sc = sum(1 for r in mats if SC_RE.match(r[8]))
    n_se = sum(1 for r in mats if SE_RE.match(r[8]))
    print(f"SOURCE material rows: {len(mats)} (SC={n_sc}, SE={n_se})")

    dc.execute("""SELECT count(*) FROM speak WHERE "typeLearning"='SPEAK'""")
    to_delete = dc.fetchone()[0]
    dc.execute(
        """SELECT count(*) FROM speak WHERE "typeLearning"='FOLDER'"""
    )
    keep_folder = dc.fetchone()[0]
    dc.execute("""SELECT count(*) FROM speak WHERE "typeLearning"='LEARNING'""")
    keep_learning = dc.fetchone()[0]
    print(
        f"Server B BEFORE: SPEAK(to delete)={to_delete}  "
        f"LEARNING(keep)={keep_learning}  FOLDER/MyVocab(keep)={keep_folder}"
    )

    if not args.apply:
        print("\n--- DRY-RUN (no writes). Re-run with --apply to execute. ---")
        # Show planned typeGoal distribution
        from collections import Counter
        goals = Counter()
        for r in mats:
            m = SE_RE.match(r[8])
            goals[GOAL_MAP[m.group(1)] if m else "(NULL / SC core)"] += 1
        print("Planned typeGoal buckets for import:")
        for k, v in goals.items():
            print(f"   {k}: {v}")
        return

    # ---- APPLY ----
    dc.execute("""DELETE FROM speak WHERE "typeLearning"='SPEAK'""")
    print("DELETED old SPEAK rows:", dc.rowcount)

    inserted = 0
    steps_ins = 0
    contents_ins = 0
    for (sid, title, desc, type_level, icon, words, sentences, order_, code) in mats:
        ordinal = TYPELEVEL_TO_ORDINAL[type_level]
        level_id = level_map[ordinal]
        m = SE_RE.match(code)
        type_goal = GOAL_MAP[m.group(1)] if m else None

        dc.execute(
            """INSERT INTO speak
                 (title, description, "typeLearning", "typeLevel", "typeGoal", icon,
                  words, sentences, "userId", "levelId", duration, thumbnail, "order",
                  code, "createdAt", "updatedAt")
               VALUES (%s,%s,'SPEAK',%s,%s,%s,%s,%s,NULL,%s,'','',%s,%s,CURRENT_DATE,now())
               RETURNING id""",
            (title, desc, type_level, type_goal, icon, words, sentences, level_id, order_, code),
        )
        new_id = dc.fetchone()[0]
        inserted += 1

        sc.execute(
            """SELECT id, "order", example FROM speak_steps WHERE "speakId"=%s ORDER BY "order", id""",
            (sid,),
        )
        for (src_step_id, step_order, example) in sc.fetchall():
            dc.execute(
                """INSERT INTO speak_steps (id, "speakId", "order", example, "createdAt", "updatedAt")
                   VALUES (uuid_generate_v4(), %s, %s, %s, CURRENT_DATE, now()) RETURNING id""",
                (new_id, step_order, example),
            )
            new_step_id = dc.fetchone()[0]
            steps_ins += 1
            sc2.execute(
                """SELECT language, voices, "isEvaluation", content, meaning
                   FROM speak_step_contents WHERE "stepId"=%s ORDER BY id""",
                (src_step_id,),
            )
            for (language, voices, is_eval, content, meaning) in sc2.fetchall():
                dc.execute(
                    """INSERT INTO speak_step_contents
                         (language, voices, "isEvaluation", content, meaning, "stepId")
                       VALUES (%s,%s,%s,%s,%s,%s)""",
                    (
                        language,
                        psycopg.types.json.Json(voices) if voices is not None else None,
                        is_eval,
                        content,
                        meaning,
                        new_step_id,
                    ),
                )
                contents_ins += 1

    dst.commit()
    print(f"INSERTED speak={inserted}  steps={steps_ins}  step_contents={contents_ins}")

    # Verify
    dc.execute(
        """SELECT s."typeLevel", count(DISTINCT s.id),
                  min(sc.cnt), max(sc.cnt)
           FROM speak s
           LEFT JOIN (SELECT "speakId", count(*) cnt FROM speak_steps GROUP BY "speakId") sc
                  ON sc."speakId"=s.id
           WHERE s."typeLearning"='SPEAK'
           GROUP BY s."typeLevel" ORDER BY s."typeLevel\""""
    )
    print("\nServer B AFTER — SPEAK by typeLevel (count, steps min/max):")
    for r in dc.fetchall():
        print("  ", r)

    src.close()
    dst.close()


if __name__ == "__main__":
    main()
