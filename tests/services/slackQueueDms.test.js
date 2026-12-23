// slack.queueDms (CONTRACT 30, @/modules/slack; Tests, slackQueueDms): many direct messages in one
// statement with queueDm's rules. Nothing when Slack or the named setting is off (or the setting
// is unknown); people without a Slack user ID are skipped with one info log; the rows have the
// columns enqueue writes (a queueDm row side by side); 1,200 items are three INSERT statements;
// the rows belong to the caller's transaction (a rollback leaves none).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, parseJson } from '@/lib/db';
import { logger } from '@/lib/logger';
import { setNowForTests } from '@/lib/time';
import { slack } from '@/modules/slack';
import { resetDatabase, setSettings } from '../helpers/db.js';

const NOW = '2026-12-10T04:00:00Z';

const dm = (n, extra = {}) => ({
  slackUserId: `U${String(n).padStart(4, '0')}`,
  text: `Your report for Wed, 9 Dec isn't in yet. <https://daybook.example/report?date=2026-12-09|Write it now>`,
  relatedType: 'report_missing',
  relatedId: n,
  ...extra,
});

const outbox = () => db('slackOutbox').orderBy('id');

/** The SQL of every query `fn` sends, settings reads left out (cached outside tests). */
async function sqlOf(fn) {
  const queries = [];
  const listen = (query) => queries.push(query.sql);
  db.on('query', listen);
  try {
    await fn();
  } finally {
    db.removeListener('query', listen);
  }
  return queries.filter((sql) => !/from `settings`/.test(sql));
}

beforeAll(async () => {
  await resetDatabase();
  setNowForTests(NOW);
});

beforeEach(async () => {
  await db('slackOutbox').del();
  await setSettings({ slack_enabled: true, slack_remind: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('slack.queueDms', () => {
  it('queues one row per person with the columns enqueue writes', async () => {
    expect(await slack.queueDms([dm(1), dm(2)], { settingKey: 'slackRemind' })).toBe(2);
    await slack.queueDm({ ...dm(3), settingKey: 'slackRemind' });
    const rows = await outbox();
    expect(rows).toHaveLength(3);
    const [first, second, single] = rows;
    expect(Object.keys(first).sort()).toEqual(Object.keys(single).sort());
    for (const row of [first, second, single]) {
      expect(row).toMatchObject({
        kind: 'dm',
        status: 'pending',
        attempts: 0,
        relatedType: 'report_missing',
        createdAt: new Date(NOW),
        updatedAt: new Date(NOW),
        nextAttemptAt: new Date(NOW),
      });
      expect(parseJson(row.payload)).toEqual({ text: dm(1).text });
    }
    expect([first.channel, second.channel, single.channel]).toEqual(['U0001', 'U0002', 'U0003']);
    expect([first.relatedId, second.relatedId]).toEqual([1, 2]);
  });

  it('queues nothing when Slack is off', async () => {
    await setSettings({ slack_enabled: false });
    expect(await slack.queueDms([dm(1)], { settingKey: 'slackRemind' })).toBe(0);
    expect(await outbox()).toEqual([]);
  });

  it('queues nothing when the named setting is off, in either spelling', async () => {
    await setSettings({ slack_remind: false });
    expect(await slack.queueDms([dm(1)], { settingKey: 'slackRemind' })).toBe(0);
    expect(await slack.queueDms([dm(1)], { settingKey: 'slack_remind' })).toBe(0);
    expect(await outbox()).toEqual([]);
    // Without a setting key only slack_enabled counts.
    expect(await slack.queueDms([dm(1)])).toBe(1);
  });

  it('queues nothing for an unknown setting, with a warning', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    expect(await slack.queueDms([dm(1)], { settingKey: 'slackMadeUp' })).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await outbox()).toEqual([]);
  });

  it('skips people without a Slack user ID, with one info log for all of them', async () => {
    const info = vi.spyOn(logger, 'info').mockImplementation(() => {});
    const items = [dm(1), dm(2, { slackUserId: null }), dm(3, { slackUserId: '' }), dm(4)];
    items.push(dm(5, { slackUserId: '   ' }));
    expect(await slack.queueDms(items, { settingKey: 'slackRemind' })).toBe(2);
    expect(info).toHaveBeenCalledTimes(1);
    expect(info.mock.calls[0][0]).toEqual({ settingKey: 'slackRemind', skipped: 3 });
    expect((await outbox()).map((row) => row.channel)).toEqual(['U0001', 'U0004']);
  });

  it('sends no query for an empty list or a list with no Slack user IDs', async () => {
    vi.spyOn(logger, 'info').mockImplementation(() => {});
    expect(await sqlOf(() => slack.queueDms([], { settingKey: 'slackRemind' }))).toEqual([]);
    expect(await slack.queueDms(undefined)).toBe(0);
    const none = await sqlOf(() => slack.queueDms([dm(1, { slackUserId: null })]));
    expect(none).toEqual([]);
  });

  it('writes 1,200 messages in three INSERT statements', async () => {
    const items = Array.from({ length: 1200 }, (_, index) => dm(index + 1));
    const sql = await sqlOf(() => slack.queueDms(items, { settingKey: 'slackRemind' }));
    expect(sql).toHaveLength(3);
    expect(sql.every((text) => /^insert into `slack_outbox`/.test(text))).toBe(true);
    const counted = await db('slackOutbox').count({ n: '*' }).first();
    expect(Number(counted.n)).toBe(1200);
  });

  it("writes inside the caller's transaction: a rollback leaves no row", async () => {
    await expect(
      db.transaction(async (trx) => {
        expect(await slack.queueDms([dm(1), dm(2)], { settingKey: 'slackRemind' }, trx)).toBe(2);
        expect(await trx('slackOutbox').count({ n: '*' }).first()).toEqual({ n: 2 });
        throw new Error('the change failed');
      }),
    ).rejects.toThrow('the change failed');
    expect(await outbox()).toEqual([]);
  });

  it('refuses a malformed message before writing anything', async () => {
    const items = [dm(1), dm(2, { text: '' })];
    await expect(slack.queueDms(items, { settingKey: 'slackRemind' })).rejects.toThrow();
    expect(await outbox()).toEqual([]);
  });
});
