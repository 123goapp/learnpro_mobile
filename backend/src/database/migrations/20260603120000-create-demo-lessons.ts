import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Demo Learning ("Học thử") content table + seed.
 *
 * ADD-only: a brand-new table — no existing contract touched. Holds exactly
 * 25 rows = 5 CEFR levels {A1,A2,B1,B2,C1} × 5 goals {Workplace Communication,
 * Travel, Academic, Self-Development, General / Other}, 1 row per pair, sourced
 * from `linaoi_demo_learning_content_EN.xlsx`. The Demo agent picks the single
 * row matching the user's (level, goal) chosen in the Survey.
 *
 * Both DDL and seed are idempotent (CREATE TABLE IF NOT EXISTS + INSERT ...
 * ON CONFLICT DO UPDATE) so this can be applied directly via psql on Server B
 * (which has no migrations tracking table) without harm if re-run.
 */
export class CreateDemoLessons20260603120000 implements MigrationInterface {
  name = 'CreateDemoLessons20260603120000';

  // [cefrLevel, goal, topic, title, phrase, meaning, situation, keywords,
  //  grammar, expansion, hook]
  private static readonly ROWS: ReadonlyArray<readonly string[]> = [
    ['A1', 'Workplace Communication', 'Hello & Greetings', 'Basic Greetings', 'Nice to meet you!', 'Pleased to meet you!', 'Use when meeting a new colleague or a partner for the first time', 'nice, meet, you', "Pronounce 'nice' = /naɪs/", "Reply with 'Nice to meet you too!'", '🤝 First day on the job, meeting your new boss — this line is a must!'],
    ['A2', 'Workplace Communication', 'Daily Work Routine', 'Describing Your Daily Work', 'I usually start my day by checking emails.', 'I usually start my workday by checking emails.', 'Use when describing your work schedule to a boss or international colleague', 'usually, start, checking', "'checking' = V-ing after the preposition 'by'", "Swap 'emails' for 'messages / reports / tasks'", '💡 The perfect opener for a 1-on-1 meeting with your manager!'],
    ['B1', 'Workplace Communication', 'Meetings', 'Making Suggestions in Meetings', 'I think we should focus on the key priorities first.', 'I think we should focus on the key priorities first.', 'Use to suggest a direction in a meeting without sounding pushy', 'think, should, focus, priorities', "The modal 'should' is more polite than 'must'", "Add 'before moving on' to sound more professional", '🔥 Say this in a meeting and your boss will see you think strategically!'],
    ['B2', 'Workplace Communication', 'Negotiation', 'Negotiating Tactfully', 'I understand your concern, but could we explore a middle ground?', 'I understand your concern, but can we find a middle ground?', 'Use when negotiating a contract, price, or deadline with an international partner', 'understand, concern, explore, middle ground', "'middle ground' = a compromise point (an important idiom)", "Start with 'I understand' to show empathy before proposing", '💼 This line lets you negotiate without making the other side feel rejected!'],
    ['C1', 'Workplace Communication', 'Leadership', 'Leading & Inspiring', "Let's leverage our team's strengths to tackle this challenge head-on.", "Let's use our team's strengths to face this challenge head-on.", 'Use when kicking off a tough project or motivating the team', 'leverage, strengths, tackle, head-on', "'head-on' = directly, without avoiding it (idiom)", "'leverage' = to make the most of — a word used by C-level executives", '🚀 Say this at an all-hands meeting — the team will feel inspired instantly!'],
    ['A1', 'Travel', 'At the Airport', 'At the Airport', 'Where is the check-in counter, please?', 'Where is the check-in counter?', 'Use right when you walk into a foreign airport and get lost', 'where, check-in, counter', "'counter' = a service desk", "Add 'Excuse me,' at the start to be more polite", '✈️ The first sentence you NEED when you land at an international airport!'],
    ['A2', 'Travel', 'At the Hotel', 'Checking Into a Hotel', 'I have a reservation under the name [name].', 'I have a reservation under the name [name].', 'Use when checking into a hotel — perfect as is', 'reservation, under, name', "'reservation' = a booking made in advance (more formal than 'booking')", "Add 'for two nights' / 'for tonight' if needed", '🏨 This line lets you check into a 5-star hotel as confidently as a native!'],
    ['B1', 'Travel', 'Asking for Help', 'Asking for Help Politely', 'Could you recommend a good local restaurant nearby?', 'Could you recommend a good local restaurant nearby?', 'Use with hotel staff, an Uber driver, or locals', 'recommend, local, nearby', "'Could you' is more polite than 'Can you'", "Add 'that's not too touristy' to sound like a foodie!", "🍜 The secret to finding great food abroad that isn't a tourist trap!"],
    ['B2', 'Travel', 'Handling Problems', 'Handling Unexpected Problems', "I'm afraid there seems to be a mix-up with my booking.", "I'm afraid there seems to be a mix-up with my booking.", 'Use when a hotel/airline reports a booking error — avoids conflict', 'afraid, mix-up, booking', "'mix-up' = a confusion or error (informal but very common)", "'I'm afraid' = a polite way to deliver bad news — it doesn't mean 'scared'", '😤 Don\'t lose your temper! This line solves problems while keeping good service!'],
    ['C1', 'Travel', 'Immersive Travel', 'Connecting With Local Culture', "I'd love to experience something truly off the beaten path — any hidden gems?", "I'd love to experience something truly off the beaten path — are there any hidden gems?", 'Use with a guide or locals to discover places not in the guidebook', 'off the beaten path, hidden gems', "'off the beaten path' = not a mainstream tourist spot", "'hidden gems' = little-known, special places", '💎 This line is the secret to an unforgettable trip instead of a boring tour!'],
    ['A1', 'Academic', 'Classroom Basics', 'In the Classroom', 'Could you repeat that, please?', 'Could you repeat that?', "Use when you don't catch what the teacher or a classmate says", 'repeat, please', 'Very polite — works anywhere', "Add 'more slowly' if needed: 'Could you repeat that more slowly?'", "📚 Don't pretend to understand! Teachers LOVE this line because it shows you're paying attention!"],
    ['A2', 'Academic', 'Asking Questions', 'Asking Questions in Class', 'I have a question about the homework assignment.', 'I have a question about the homework assignment.', 'Use to start a conversation with a professor after class', 'question, homework, assignment', "'assignment' = assigned work (more formal than 'homework')", "Add 'after class' to arrange to meet after the lesson", '✋ Professors always value students who dare to ask — this is the perfect opener!'],
    ['B1', 'Academic', 'Group Discussions', 'Group Discussions', "That's an interesting point — could you elaborate a bit more?", "That's an interesting point — could you explain a bit more?", 'Use in a seminar, group discussion, or scholarship interview', 'interesting, point, elaborate', "'elaborate' = to explain in more detail", "Starting with 'That's interesting' shows active-listening skills", "🎯 This line shows you listen and think analytically — something a GPA can't!"],
    ['B2', 'Academic', 'Academic Writing', 'Presenting an Argument', 'The evidence strongly suggests that this approach yields better outcomes.', 'The evidence clearly shows that this approach delivers better results.', 'Use when writing an essay or research report, or presenting a thesis', 'evidence, suggests, yields, outcomes', "'suggests' is softer than 'proves' — ideal for academic writing", "'yields' = to produce or deliver results (very academic)", "📝 This sentence structure is the 'backbone' of every IELTS/TOEFL 7.0+ essay!"],
    ['C1', 'Academic', 'Critical Analysis', 'Critical Analysis', 'While the argument has merit, it overlooks some critical nuances worth examining.', 'While the argument is well-founded, it overlooks some important nuances worth examining.', 'Use in academic debates, peer reviews, or a thesis defense', 'merit, overlooks, nuances', "'nuances' = subtle details — a C1-level word", "'has merit' = acknowledging some validity before countering", '🧠 An opener that counters WITHOUT offending — the #1 skill of international scholars!'],
    ['A1', 'Self-Development', 'Daily Habits', 'Daily Habits', 'I wake up early every day.', 'I wake up early every day.', 'Use to share your habits with international friends or to practice natural speaking', 'wake up, early, every day', "'wake up' = a phrasal verb, more common than 'get up'", "Extend it: 'I wake up early and meditate for 10 minutes.'", '🌅 A simple sentence — but if you REALLY do this, everything changes!'],
    ['A2', 'Self-Development', 'Describing Goals', 'Talking About Goals', 'I want to improve my English skills this year.', 'I want to improve my English skills this year.', 'Use when setting goals with a study buddy or mentor, or in a journal', 'want to, improve, skills', "'improve' + noun = to make something better — very common", "Be specific: 'by practicing 5 minutes every day'", '📈 Saying your goals out loud raises your chance of achieving them by 33%!'],
    ['B1', 'Self-Development', 'Overcoming Challenges', 'Overcoming Challenges', "I've been struggling with this, but I'm determined to push through.", "I've been struggling with this, but I'm determined to push through.", 'Use when sharing a difficult journey with friends, a mentor, or a community', 'struggling, determined, push through', "'push through' = to get past it (a motivating phrasal verb)", "'determined' is stronger than 'decided' — it shows willpower", "💪 This line isn't just English practice — it's a reminder to yourself every morning!"],
    ['B2', 'Self-Development', 'Growth Mindset', 'Growth Mindset', 'I see every setback as an opportunity to learn and grow stronger.', 'I see every setback as an opportunity to learn and grow stronger.', 'Use when sharing your philosophy, in a job interview, or while networking', 'setback, opportunity, grow stronger', "'setback' = a temporary failure (more positive than 'failure')", "This line reflects Carol Dweck's growth mindset", '🌱 This line can change how you see failure — not just your English!'],
    ['C1', 'Self-Development', 'Personal Philosophy', 'Personal Philosophy', 'The most meaningful growth happens when you step beyond your comfort zone deliberately.', 'The most meaningful growth happens when you deliberately step beyond your comfort zone.', 'Use in a speech, scholarship interview, or personal blog', 'meaningful, deliberately, comfort zone', "'deliberately' = on purpose — it elevates the sentence", "'comfort zone' is a global phrase — everyone understands it", '✨ This is a line you can quote in a cover letter for an overseas scholarship!'],
    ['A1', 'General / Other', 'Social Greetings', 'Casual Greetings', 'How are you doing today?', 'How are you today?', 'Use anytime — with neighbors, shopkeepers, or new friends', 'how, doing, today', "More natural than a plain 'How are you?'", "Reply: 'I'm doing well, thanks! And you?'", '😊 This question opens 99% of English conversations — use it a lot!'],
    ['A2', 'General / Other', 'Making Plans', 'Making Plans to Hang Out', "Are you free this weekend? Let's hang out!", "Are you free this weekend? Let's hang out!", 'Use with classmates, colleagues, or new acquaintances', 'free, weekend, hang out', "'hang out' = to spend time together (casual, very common)", "Add a suggestion: 'Maybe grab some coffee?'", "🎉 This line is the 'key' to making foreign friends — don't wait for them to ask first!"],
    ['B1', 'General / Other', 'Sharing Opinions', 'Sharing Opinions', 'Personally, I think it depends on the situation.', 'Personally, I think it depends on the situation.', "Use when you don't want to answer directly or need time to think", 'personally, depends, situation', "'Personally' signals that an opinion is coming", 'Extremely useful when asked a tough question in conversation', "🤔 This line means you'll never freeze up when asked for your opinion!"],
    ['B2', 'General / Other', 'Storytelling', 'Telling a Gripping Story', "You won't believe what happened to me yesterday — it was absolutely wild.", "You won't believe what happened to me yesterday — it was absolutely wild.", 'Use to kick off an exciting story with friends or on social media', "won't believe, absolutely wild", "'You won't believe' = a hook that pulls listeners in", "'absolutely wild' = emotionally strong (informal, C2)", "📖 Open a story with this line — people won't be able to stop listening!"],
    ['C1', 'General / Other', 'Thoughtful Conversation', 'Deep Conversation', "That's a nuanced topic — there's more to it than meets the eye.", "That's a multi-layered topic — there's more to it than meets the eye.", 'Use to elevate a casual chat into a deeper discussion', 'nuanced, more than meets the eye', "'more than meets the eye' = an idiom about hidden depth", "'nuanced' = having many perspectives — a hallmark of C1", '🌟 This line creates memorable conversations — not just small talk!'],
  ];

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "public"."demo_lessons" (
        "id" SERIAL PRIMARY KEY,
        "cefr_level" varchar(8) NOT NULL,
        "goal" varchar(64) NOT NULL,
        "topic" varchar(255),
        "title" varchar(255),
        "phrase" text NOT NULL,
        "meaning" text,
        "situation" text,
        "keywords" text,
        "grammar" text,
        "expansion" text,
        "hook" text,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_demo_lessons_level_goal"
      ON "public"."demo_lessons" ("cefr_level", "goal")
    `);

    for (const r of CreateDemoLessons20260603120000.ROWS) {
      await queryRunner.query(
        `
        INSERT INTO "public"."demo_lessons"
          ("cefr_level", "goal", "topic", "title", "phrase", "meaning",
           "situation", "keywords", "grammar", "expansion", "hook", "updated_at")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
        ON CONFLICT ("cefr_level", "goal") DO UPDATE SET
          "topic" = EXCLUDED."topic",
          "title" = EXCLUDED."title",
          "phrase" = EXCLUDED."phrase",
          "meaning" = EXCLUDED."meaning",
          "situation" = EXCLUDED."situation",
          "keywords" = EXCLUDED."keywords",
          "grammar" = EXCLUDED."grammar",
          "expansion" = EXCLUDED."expansion",
          "hook" = EXCLUDED."hook",
          "updated_at" = now()
        `,
        r as unknown as unknown[],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "public"."demo_lessons"`);
  }
}
