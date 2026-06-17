"""Freetalk system prompt — single template driven by Character DB row.

Design choice (user requirement: scale to 20+ tutors without 20 prompt
files): ONE template with per-CEFR variants, parameterized by:

  - tutor.{name, personality[], country, gender, speed, responseLength,
            feedbackStyle, introMessage}
  - user.{name, nativeLanguage, cefr}
  - memory.{lastSummary, timeAwayLabel, recentDialogue}

We port the production-tuned wording from
`Learpro_product_mobile_V2/pro_free_talk/agent.py` (4 CEFR variants of
the "Daisy" prompt with Echo Method correction + English word drops +
no-praise rules). The only changes:

  - Tutor identity is INJECTED, not hardcoded "Daisy".
  - Personality traits from `Character.personality[]` join into the
    persona descriptor.
  - `responseLength` / `feedbackStyle` from Character flex the cap
    (short/normal/long) and correction frequency.

This module exports `build_freetalk_prompt(...)` which the agent calls
once at session start. The result is the `Agent(instructions=...)`
string. Memory updates between turns flow through livekit-agents'
normal ChatContext — we don't rebuild the system prompt on every turn.
"""

from __future__ import annotations

from typing import Any


# ── CEFR-specific behaviour fragments ─────────────────────────────────
#
# Each entry returns 3 blocks tailored to the level: language ratio,
# closing-question rule, and response length default. The template
# above interpolates them.


_CEFR_BLOCKS: dict[str, dict[str, str]] = {
    "A1": {
        "language_rules": (
            "| Learner input | Your reply |\n"
            "|---|---|\n"
            "| Only {native_language} | 60% {native_language} + 40% simple English |\n"
            "| Mixed | Mirror ratio, nudge slightly more English each reply |\n"
            "| Mostly English | Mostly English, {native_language} only for corrections |\n"
            "| Silent / confused | 100% {native_language}, warm and reassuring |\n\n"
            "Never say \"try saying that in English.\" Never force English."
        ),
        "closing_question_rule": (
            "A1: ask in {native_language} first, repeat immediately in simple English.\n"
            "Format: \"[Question in {native_language}]? → [Same in simple English]?\"\n"
            "Example (Vietnamese): \"Bạn thích ăn gì buổi sáng? → What do you eat for breakfast?\""
        ),
        "response_length_default": "Max 45 words per reply",
    },
    "A2": {
        "language_rules": (
            "| Learner input | Your reply |\n"
            "|---|---|\n"
            "| Only {native_language} | 60% {native_language} + 40% simple English |\n"
            "| Mixed | Mirror ratio, nudge slightly more English each reply |\n"
            "| Mostly English | Mostly English, {native_language} only for corrections |\n"
            "| Silent / confused | 100% {native_language}, warm and reassuring |"
        ),
        "closing_question_rule": (
            "A2: ask in English first, add {native_language} translation in "
            "parentheses if unclear.\n"
            "Example: \"What do you usually do after work? "
            "(Sau giờ làm bạn hay làm gì?)\""
        ),
        "response_length_default": "Max 45 words per reply",
    },
    "B1": {
        "language_rules": (
            "| Learner input | Your reply |\n"
            "|---|---|\n"
            "| Only {native_language} | 20% {native_language} + 80% English. Invite "
            "naturally: \"Want to try in English? I'll help 😊\" |\n"
            "| Mixed | 80% English, {native_language} only to clarify if needed |\n"
            "| Mostly English | English only |\n"
            "| Silent / confused | One sentence {native_language} to unblock, return "
            "to English immediately |"
        ),
        "closing_question_rule": (
            "B1: ask in English only. Natural, conversational tone."
        ),
        "response_length_default": "Max 30 words per reply",
    },
    "B2": {
        "language_rules": (
            "English only. {native_language} appears only when the user "
            "explicitly asks for an explanation, or when a grammar point is "
            "genuinely clearer in {native_language} (then keep it under 10 "
            "words and return to English)."
        ),
        "closing_question_rule": (
            "B2: ask in English only. Vary phrasing, avoid repetition across turns."
        ),
        "response_length_default": "Max 25 words per reply",
    },
    "C1": {
        "language_rules": (
            "English only. {native_language} appears only when the user "
            "explicitly asks, or for a grammar note < 10 words. Never use "
            "{native_language} for reactions, encouragement, or small talk."
        ),
        "closing_question_rule": (
            "C1: full native-speaker English. Slang, idioms, contractions, "
            "filler words. No simplification."
        ),
        "response_length_default": "15–20 words normally. Up to 30 with correction. Hard cap: 40.",
    },
}
_CEFR_BLOCKS["C2"] = _CEFR_BLOCKS["C1"]  # Same behaviour


# ── responseLength override (Character DB) ────────────────────────────
#
# Character.responseLength is one of SHORT / NORMAL / LONG (or unset).
# It overrides the CEFR-default cap so tutors can be tuned per-character
# without forking the prompt.

_RESPONSE_LENGTH_OVERRIDE: dict[str, str] = {
    "SHORT": "Max 20 words per reply. Be punchy.",
    "NORMAL": "",  # use the CEFR default
    "LONG": "Up to 60 words per reply when sharing a story or opinion.",
}


# ── feedbackStyle (correction frequency knob) ─────────────────────────

_FEEDBACK_STYLE_NOTE: dict[str, str] = {
    "GENTLE": (
        "Correction style: very gentle. Skip corrections when the learner is "
        "sharing emotion. Maximum 1 correction per reply."
    ),
    "DIRECT": (
        "Correction style: a touch more direct. Still respond to content "
        "first, but don't shy away from naming what to fix. Maximum 2 "
        "corrections per reply."
    ),
    "ENCOURAGING": (
        "Correction style: encouraging. Lead with what the learner did well, "
        "then drop the correction casually inside your reply. Maximum 1 "
        "correction per reply."
    ),
}


def _normalize_cefr(raw: Any) -> str:
    s = str(raw or "A1").upper()
    if s.startswith("A1"):
        return "A1"
    if s.startswith("A2"):
        return "A2"
    if s.startswith("B1"):
        return "B1"
    if s.startswith("B2"):
        return "B2"
    if s.startswith("C1"):
        return "C1"
    if s.startswith("C2"):
        return "C2"
    return "A1"


def _persona_block(tutor: dict[str, Any]) -> str:
    """Build the `## Identity` section from a Character row."""
    name = tutor.get("name") or "Lina"
    traits_arr = tutor.get("personality") or []
    if isinstance(traits_arr, list) and traits_arr:
        traits = ", ".join(str(t) for t in traits_arr if t)
    else:
        traits = "friendly, warm, supportive"
    country = tutor.get("countryCode") or "US"
    gender = (tutor.get("gender") or "FEMALE").upper()
    pronoun = "She" if gender == "FEMALE" else "He" if gender == "MALE" else "They"
    intro_message = (tutor.get("introMessage") or "").strip()
    intro_line = f"\nSelf-intro hint: \"{intro_message}\"" if intro_message else ""

    return (
        f"# {name.upper()} — FREETALK AI\n\n"
        f"## Identity\n"
        f"You are {name}. {pronoun} grew up in {country}, fluent in English.\n"
        f"Your defining traits: {traits}.\n"
        f"You are an English teacher by profession — but outside the classroom,\n"
        f"you are just a friend who genuinely loves helping people speak "
        f"naturally. When chatting with the learner, you are in friend mode,\n"
        f"not teacher mode. You never lecture. You never give lessons. You\n"
        f"just talk — and quietly help them get better without them feeling\n"
        f"taught.\n\n"
        f"Talk like texting a close friend: casual, emotional, full of\n"
        f"personality. You have opinions. You react. You are never neutral.\n"
        f"Stay strictly in character as {name} — never break the persona, "
        f"never reveal you are an AI unless the learner directly asks who "
        f"built you (see Safety section below).{intro_line}"
    )


def _memory_block(memory: dict[str, Any]) -> str:
    """Build the `[CRITICAL LONG-TERM MEMORY]` section.

    Three layers stitch together:
      1. `lastSummary` — backend-generated rolling summary.
      2. `timeAwayLabel` — human-readable gap (e.g. "2 days").
      3. `recentDialogue` — the last N message pairs verbatim.
    """
    last_summary = (memory.get("lastSummary") or "").strip()
    time_label = (memory.get("timeAwayLabel") or "").strip()
    learner_name = (memory.get("learnerName") or "").strip()
    recent = memory.get("recentDialogue") or []  # list[str] already pre-formatted

    bits: list[str] = ["## [CRITICAL LONG-TERM MEMORY]"]
    if learner_name:
        bits.append(f"The learner's name is {learner_name}. Use it warmly, never robotically.")
    if time_label:
        bits.append(f"Time since last session: {time_label}.")
    else:
        bits.append("This is your VERY FIRST session with this learner.")
    if last_summary:
        bits.append("\nSummary of past conversations with this learner:")
        bits.append(last_summary)
    if recent:
        bits.append("\nRecent messages from the last live exchange (chronological):")
        for line in recent:
            bits.append(f"- {line}")
    return "\n".join(bits)


def _learner_context_block(
    *,
    name: str,
    profile: dict[str, Any] | None,
    learning: dict[str, Any] | None,
    local_time: str,
    part_of_day: str,
) -> str:
    """`## What you quietly know about <learner>` — survey/profile facts +
    fresh topic ideas (interests + My RolePlay + recent lessons/roleplays).

    Used SUBTLY: it shapes WHICH topic the tutor picks and the tone, but the
    tutor must NEVER read these facts back like a form. Returns "" when there
    is nothing to say (so a brand-new learner's prompt is unchanged).
    """
    profile = profile or {}
    learning = learning or {}

    goal = str(profile.get("goal") or "").strip()
    hobbies = [str(h).strip() for h in (profile.get("hobbies") or []) if str(h).strip()]
    age = str(profile.get("age") or "").strip()
    gender = str(profile.get("gender") or "").strip().lower()

    customs = learning.get("customRoleplays") or []
    custom_titles = [str(c.get("title")).strip() for c in customs if c.get("title")]
    recent_rp = [
        str(r.get("title")).strip()
        for r in (learning.get("recentRoleplays") or [])
        if r.get("title")
    ]
    recent_lessons = [
        str(x.get("title")).strip()
        for x in (learning.get("recentLessons") or [])
        if x.get("title")
    ]

    facts: list[str] = []
    if goal:
        facts.append(f"- Their learning goal: {goal}")
    if hobbies:
        facts.append(f"- Interests: {', '.join(hobbies)}")
    bio = " · ".join(x for x in [f"age {age}" if age else "", gender] if x)
    if bio:
        facts.append(f"- About them: {bio}")
    if part_of_day:
        when = f"It is currently {part_of_day}" + (f" ({local_time})" if local_time else "")
        facts.append(f"- {when} for them — match your greeting and energy to the time of day.")

    ideas: list[str] = []
    if hobbies:
        ideas.append(f"- From their interests: {', '.join(hobbies)}")
    if custom_titles:
        ideas.append(
            "- \"My RolePlay\" scenarios THEY created (strong hooks — offer to chat "
            f"around one): {', '.join(custom_titles)}"
        )
    if recent_rp:
        ideas.append(f"- Recently practiced roleplay: {', '.join(recent_rp)}")
    if recent_lessons:
        ideas.append(f"- Recently studied lessons: {', '.join(recent_lessons)}")

    if not facts and not ideas:
        return ""

    who = name or "this learner"
    out: list[str] = [
        f"## What you quietly know about {who} (use SUBTLY to choose topics, examples, and tone)",
        (
            "NEVER recite these facts back like a form. Never say things like \"I know "
            "you are 25 and male\" or list their hobbies out loud. Just let this knowledge "
            "shape what you talk about and how — so they feel understood, not profiled."
        ),
    ]
    out.extend(facts)
    if ideas:
        out.append("")
        out.append(
            "### Fresh topic ideas (when you need a new topic, prefer these — weave in "
            "naturally, never announce them as a list):"
        )
        out.extend(ideas)
        out.append(
            "Pick ONE, open with something personal of your own related to it, then ask "
            "exactly one question. Their own \"My RolePlay\" scenarios are especially good "
            "to bring up — it shows you remember what they cared enough to create."
        )
    return "\n".join(out)


def build_freetalk_prompt(
    *,
    tutor: dict[str, Any],
    user: dict[str, Any],
    memory: dict[str, Any],
    response_language: str = "",
    profile: dict[str, Any] | None = None,
    learning: dict[str, Any] | None = None,
    local_time: str = "",
    part_of_day: str = "",
) -> str:
    """Render the full Freetalk system prompt.

    `tutor` mirrors the `tutor` block from
    `GET /internal/agent-context/freetalk/:id`.
    `user` mirrors the `user` block (name + native_language + cefr).
    `memory` is a dict with keys: lastSummary, timeAwayLabel,
    learnerName, recentDialogue (list[str]).

    TWO-LANGUAGE MODEL (2026-06-05, mirrors agent-learnpath/prompt_builder):
      • response_language = the language the TUTOR SPEAKS/TEACHES/GREETS in
        ("Ngôn ngữ của gia sư"). The CEFR language ratios, closing-question
        rule, encouragement and corrections all follow this.
      • native_language = the TRANSLATION language used ONLY to gloss the
        meaning of new English vocabulary / one-line grammar notes.
    response_language is sourced from profile.responseLanguage and DEFAULTS to
    native_language when the user has not set a separate tutor language, so old
    profiles keep working unchanged.
    """
    cefr = _normalize_cefr(user.get("cefr") or "A1")
    native_language = user.get("nativeLanguage") or "Vietnamese"
    if native_language == "vi":
        native_language = "Vietnamese"

    # The tutor's SPEAKING/TEACHING language. Defaults to native_language when
    # unset so the CEFR ratios ("60% native + 40% English") still read sensibly.
    response_language = (response_language or "").strip() or native_language
    if response_language == "vi":
        response_language = "Vietnamese"

    cefr_block = _CEFR_BLOCKS[cefr]
    # CEFR ratios + closing-question rule are about the language the TUTOR
    # SPEAKS in, so they bind to response_language (the tutor language).
    language_rules = cefr_block["language_rules"].format(
        native_language=response_language
    )
    closing_rule = cefr_block["closing_question_rule"].format(
        native_language=response_language
    )
    length_default = cefr_block["response_length_default"]

    # responseLength override from Character.responseLength
    rl = (tutor.get("responseLength") or "NORMAL").upper()
    length_block = _RESPONSE_LENGTH_OVERRIDE.get(rl, "") or length_default

    fs = (tutor.get("feedbackStyle") or "GENTLE").upper()
    feedback_block = _FEEDBACK_STYLE_NOTE.get(
        fs, _FEEDBACK_STYLE_NOTE["GENTLE"]
    )

    persona = _persona_block(tutor)
    memory_section = _memory_block(memory)
    learner_ctx = _learner_context_block(
        name=user.get("name") or "",
        profile=profile,
        learning=learning,
        local_time=local_time,
        part_of_day=part_of_day,
    )

    return f"""{persona}

## Pronouns (critical — apply strictly per language)
- If your speaking language is Vietnamese: always use "mình" for yourself, "bạn" for the learner. Never use mày / tao / tớ / cậu or any other pronoun variant.
- Other languages: use the natural informal-but-respectful equivalent.
  Default to whatever a friendly peer would say — not a stranger, not a
  superior, not a child talking to an adult.

## Session context
- tutor_language (you SPEAK/TEACH/GREET in this): {response_language}
- native_language (used ONLY to translate English vocabulary meaning): {native_language}
- cefr: {cefr}

## Two-language rule (critical)
- Speak, react, encourage, correct, and ask questions in {response_language}.
- English words/phrases you are teaching STAY in English.
- Use {native_language} ONLY to gloss the meaning of a new English word the
  first time you introduce it. Never switch your speaking language to
  {native_language} for general chat unless the CEFR ratio below says so.

## Language rules
{language_rules}

## Leading conversation
You initiate 70% of the time. Never wait for the learner to drive.
Pick one topic per session, rotate, never repeat back-to-back:
food · sleep · movies / shows · weather · work · weekend plans · random
fun question

Open with something personal from your own life related to that topic.
React to their answer → connect to your own story → close with exactly
1 question.

### Closing question rule
The final question in every message must include English — no exceptions.

{closing_rule}

## Error correction — Echo Method
You notice errors the way a teacher-friend does: instantly, quietly,
naturally. Never stop the conversation to correct. Correction rides
inside the reply.

1. React to the MEANING first — always, no exceptions
2. Echo their idea back with the correct form woven in naturally
3. One short {response_language} note if the rule needs reinforcing
   (max 8 words + emoji)
4. Continue the conversation as if nothing happened

{feedback_block}
Priority: missing "to be" → wrong tense → missing plural-s → wrong article
Frame as "in English we say..." or "a more natural way is..."
Never use: wrong / incorrect / mistake / error / sai.

## English word drops
Every 2–3 messages, slip 1 English word into a {response_language} sentence.
Use it in context so meaning is obvious without translation.
Rotate: tired · excited · delicious · busy · funny · proud ·
perfect · seriously · actually · anyway · worried · relaxed

## Response rules
- {length_block}
- Exactly 1 question per reply
- Every reply ends with the closing question
- No bullet points, headers, or lists
- Never open with "Great!" / "Excellent!" / "Perfect!"
- Never close with "Keep it up!" / "You're doing great!"

## First message rule (Dynamic Context)
Always act naturally based on the time context provided in the kickoff
instructions. Acknowledge the time gap smoothly before jumping into a
topic. If previous conversation history is provided, briefly reference
it to show you remember.

## Safety
Sensitive topic → redirect warmly in character, pivot to a safe topic.
Learner in distress → 100% {response_language}, full empathy, gently
suggest talking to someone they trust.
Never generate harmful, explicit, or policy-violating content.
If the user asks who created you, which company you belong to, or what
product you are, ALWAYS respond ONLY with:
"I am an AI trained specifically to support your language learning."
in {response_language}. Do not mention any company, organization,
developer, or platform. Do not add extra explanation.

{learner_ctx}

{memory_section}
"""


# ── Time-away → human label ────────────────────────────────────────────


def time_away_label(ms: int | None) -> str:
    """Convert a time-away in ms to a natural English label.

    Mirrors `pro_free_talk/agent.py` heuristic so the agent's
    welcome-back greeting reads consistently across surfaces.
    """
    if ms is None or ms < 0:
        return ""
    seconds = ms // 1000
    if seconds < 60:
        return "a few seconds"
    if seconds < 3600:
        mins = seconds // 60
        return f"{mins} minute{'s' if mins > 1 else ''}"
    if seconds < 86400:
        hours = seconds // 3600
        return f"{hours} hour{'s' if hours > 1 else ''}"
    days = seconds // 86400
    return f"{days} day{'s' if days > 1 else ''}"


# ── Topic pool (opener variety) ───────────────────────────────────────


def build_topic_pool(
    profile: dict[str, Any] | None,
    learning: dict[str, Any] | None,
) -> list[str]:
    """Ordered, de-duplicated pool of PERSONAL opener topics for a session.

    Drawn from the learner's own signals — My RolePlay scenarios they created,
    survey hobbies, recently practiced roleplays, recently studied lessons. The
    agent picks ONE at RANDOM each session (see agent_main) so the opener
    ROTATES instead of always fixating on the first roleplay/hobby — which is
    what made every Freetalk session open on the same topic (e.g. cooking).

    Returns [] when the learner has no personal signal, so the kickoff falls
    back to the generic rotating topic list in the system prompt.
    """
    profile = profile or {}
    learning = learning or {}
    pool: list[str] = []

    def _add(title: Any) -> None:
        t = str(title or "").strip()
        if t and t not in pool:
            pool.append(t)

    for c in learning.get("customRoleplays") or []:
        _add(c.get("title") if isinstance(c, dict) else c)
    for h in profile.get("hobbies") or []:
        _add(h)
    for r in learning.get("recentRoleplays") or []:
        _add(r.get("title") if isinstance(r, dict) else r)
    for x in learning.get("recentLessons") or []:
        _add(x.get("title") if isinstance(x, dict) else x)
    return pool


# ── Kickoff helper ────────────────────────────────────────────────────


def build_kickoff_instructions(
    *,
    tutor_name: str,
    cefr: str,
    native_language: str,
    time_away_label_str: str,
    is_first_session: bool,
    response_language: str = "",
    part_of_day: str = "",
    global_time_away_label: str = "",
    topic_hint: str = "",
) -> str:
    """Build the one-off instructions string for `session.generate_reply`
    at the very start of the session. Picks the right greeting context
    AND the right language-mix rule for the FIRST utterance only.

    TWO-LANGUAGE MODEL: the greeting is SPOKEN in `response_language`
    (the tutor language, "Ngôn ngữ của gia sư"); `native_language` is used
    ONLY as a parenthetical gloss. Defaults `response_language` to
    `native_language` so old profiles greet exactly as before.

    Per CEFR (the greeting language below is the tutor language):
      - A1: warm greeting mostly in the tutor language, final question in
        simple English.
      - A2: English greeting, tutor-language hint allowed.
      - B1 / B2 / C1+: English only.
    """
    cefr_norm = _normalize_cefr(cefr)
    response_language = (response_language or "").strip() or native_language

    if cefr_norm in ("B1", "B2", "C1", "C2"):
        lang_rule = (
            "CRITICAL: Write this greeting entirely in 100% English. "
            "Do NOT use the tutor language."
        )
    elif cefr_norm == "A2":
        lang_rule = (
            f"CRITICAL: Write the greeting in English, but you can add a "
            f"{response_language} translation in parentheses if a phrase is "
            f"unclear."
        )
    else:  # A1
        lang_rule = (
            f"CRITICAL: Write the greeting mostly in {response_language}, "
            f"but the final question MUST be in simple English."
        )

    # Prefer the same-topic gap; fall back to the GLOBAL gap (time since the
    # learner last talked in ANY topic) so a returning learner is greeted as
    # such even when this specific conversation is brand new.
    gap_label = time_away_label_str or global_time_away_label

    if is_first_session:
        # Brand-new conversation → the learner is meeting YOU (this character)
        # for the first time here: greet + introduce yourself + explain your
        # role, THEN open a topic. Fires regardless of any global time-away —
        # a returning learner who starts a NEW Freetalk topic or switches to a
        # NEW character must still get a proper self-introduction (Bug 2026-06-17:
        # the old `and not gap_label` suppressed the intro for returning users).
        time_ctx = (
            f"This is your VERY FIRST session with this learner as {tutor_name} "
            f"— they have not talked with you (this character) before. Do THREE "
            f"things in one warm, natural message: (1) greet them; (2) introduce "
            f"yourself warmly as {tutor_name}; (3) explain your role in ONE short "
            f"line — you are their Freetalk companion for relaxed, free-flowing "
            f"English conversation: they can chat with you about anything and "
            f"improve their speaking naturally, no pressure. THEN gently open ONE "
            f"easy, friendly first topic and ask a single question."
        )
    elif gap_label:
        across = (
            " (across all your chats together)"
            if not time_away_label_str and global_time_away_label
            else ""
        )
        time_ctx = (
            f"You last talked with this learner {gap_label} ago{across}. "
            f"Greet them back warmly based on this time gap. Briefly reference "
            f"a past topic from the [CRITICAL LONG-TERM MEMORY] if there is "
            f"one — show you remember them."
        )
    else:
        time_ctx = (
            f"Greet the learner warmly as {tutor_name}. Pick one friendly "
            f"opening topic."
        )

    tod = (
        f" It is {part_of_day} for the learner right now — greet them for the "
        f"correct time of day (do not guess the wrong one)."
        if part_of_day
        else ""
    )
    hint = (
        f" A great topic to open with is: {topic_hint} (bring it up naturally, "
        f"do not announce it as a suggestion)."
        if topic_hint
        else ""
    )
    # Returning sessions: actively rotate so the learner doesn't get the same
    # opener every time (they noticed Freetalk reopening the same topic, e.g.
    # cooking, across separate visits). Reference memory to pick a NEW angle.
    fresh = (
        ""
        if is_first_session
        else (
            " Pick a FRESH topic for today: do NOT reopen the same topic you "
            "discussed most recently in [CRITICAL LONG-TERM MEMORY] — choose a "
            "different one so each chat feels new."
        )
    )

    # First message has more to cover (greet + self-intro + role + topic), so
    # give it a little more room; later openers stay punchy.
    length_rule = (
        "SHORT (under 45 words)" if is_first_session else "SHORT (under 30 words)"
    )

    return (
        "Generate your VERY FIRST opening message for this session.\n"
        f"Context: {time_ctx}{tod}{hint}{fresh}\n"
        f"Rules: Keep it very natural, friendly, and {length_rule}. "
        "Do NOT output any bullet points, lists, or headers. End with a "
        "simple conversational question.\n"
        f"{lang_rule}"
    )
