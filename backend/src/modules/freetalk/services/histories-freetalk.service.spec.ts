/**
 * Regression lock for the 2026-06-01 "Freetalk history empty on FE re-entry" bug.
 *
 * What happened:
 *   iOS loads a Freetalk conversation's messages via
 *   `GET /freetalk/conversations/:id/messages` → `ConversationService.getMessages`.
 *   That method read ONLY from Redis (`getHistoriesFreetalk` →
 *   `chat_history:<userId>:<convId>`). But the Python `agent-freetalk`
 *   worker persists every turn DIRECTLY to the Postgres `progress_freetalk`
 *   table (`addMessage`), bypassing Redis. So for any agent-driven
 *   conversation Redis is empty → `getMessages` returned [] → re-entering
 *   the topic showed an EMPTY chat, even though the AI still "welcomed back"
 *   and referenced prior turns (agent-context reads Postgres directly).
 *
 * Fix (locked here):
 *   `getMessages` falls back to Postgres `progress_freetalk` when the Redis
 *   read is empty — mirroring the source-OR already present in
 *   `summarizeInitial`. This is the SAME class of bug as the summary path,
 *   which already had the fallback; getMessages was the one place left.
 *
 * Style note: this module's specs are source-pattern locks (read the .ts and
 * assert the fix-pattern survives a future refactor) — see
 * internal-freetalk.controller.spec.ts. This file follows that convention.
 */

import * as fs from 'fs';
import * as path from 'path';

describe('ConversationService.getMessages — Postgres fallback for agent-driven Freetalk', () => {
  const SVC_PATH = path.join(__dirname, 'histories-freetalk.service.ts');
  let source = '';
  let getMessagesBody = '';

  beforeAll(() => {
    source = fs.readFileSync(SVC_PATH, 'utf8');
    // Isolate the getMessages method body so assertions can't be satisfied
    // by the unrelated Postgres reads elsewhere (summarizeInitial,
    // syncOneChatHistoryKeyToDb, savedConversationToDb).
    const start = source.indexOf('async getMessages(');
    expect(start).toBeGreaterThan(-1);
    // Next method on the class begins the line after getMessages closes.
    const after = source.indexOf(
      'private mapRedisRoleToFreetalkUserType(',
      start,
    );
    expect(after).toBeGreaterThan(start);
    getMessagesBody = source.slice(start, after);
  });

  it('still reads Redis first (live iOS Talk traffic path preserved)', () => {
    // The Redis-first behavior must remain for legacy/live conversations.
    expect(getMessagesBody).toContain('getHistoriesFreetalk(');
  });

  it('falls back to Postgres progress_freetalk when Redis is empty', () => {
    // The guard: only hit Postgres when the Redis read returned nothing.
    expect(getMessagesBody).toMatch(/histories\.length\s*>\s*0/);
    // The fallback must query the agent-written table via the repo.
    expect(getMessagesBody).toContain('this.conversationRepository');
    expect(getMessagesBody).toContain("'p.historyId = :id'");
    // Must scope to THIS conversation and skip blank turns.
    expect(getMessagesBody).toContain("coalesce(trim(p.text), '') <> ''");
  });

  it('returns turns in chronological order (last N, re-sorted ASC)', () => {
    // Mirrors agent-context / Redis "most-recent N" semantics: pull newest
    // by sequence DESC under the limit, then re-sort ascending for display.
    expect(getMessagesBody).toMatch(/orderBy\(\s*'p\.sequence',\s*'DESC'\s*\)/);
    expect(getMessagesBody).toMatch(/\.sort\(/);
    // Honors the caller's limit (no hard-coded cap that truncates history).
    expect(getMessagesBody).toMatch(/query\.limit/);
  });

  it('maps the Postgres rows onto the same DTO shape the FE expects', () => {
    // historyId/userType/text/sequence/createdAt — identical keys to the
    // Redis branch so iOS renders both paths the same way.
    for (const key of ['historyId:', 'userType:', 'text:', 'sequence:', 'createdAt:']) {
      expect(getMessagesBody).toContain(key);
    }
  });
});
