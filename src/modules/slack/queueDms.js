// Queueing many Slack direct messages in one statement (CONTRACT 30): the morning nudge tells
// everyone at once inside one transaction, so it writes the outbox rows together instead of one
// queueDm per person. The rules are queueDm's (service.js), which stays as it is.
import { db, toJson } from '@/lib/db';
import { logger } from '@/lib/logger';
import { nowDate } from '@/lib/time';
import { settings } from '@/modules/settings';
import { enqueueSchema } from './schemas';

/** Rows per INSERT, so one statement stays small whatever the company's size. */
const CHUNK_ROWS = 500;

const toCamel = (key) => String(key).replace(/_([a-z0-9])/g, (_, letter) => letter.toUpperCase());

/** True when Slack is on and the named setting (if any) is on, as queueDm decides. */
function switchedOn(current, settingKey) {
  if (!current.slackEnabled) return false;
  if (!settingKey) return true;
  const key = toCamel(settingKey);
  if (typeof current[key] !== 'boolean') {
    logger.warn({ settingKey }, 'unknown slack setting; direct messages not queued');
    return false;
  }
  return current[key];
}

/** One slack_outbox row, with the columns enqueue writes. */
function outboxRow(item, at) {
  const row = enqueueSchema.parse({
    kind: 'dm',
    channel: String(item.slackUserId).trim(),
    payload: { text: item.text },
    relatedType: item.relatedType,
    relatedId: item.relatedId,
  });
  return {
    kind: row.kind,
    channel: row.channel,
    payload: toJson(row.payload),
    status: 'pending',
    attempts: 0,
    nextAttemptAt: at,
    relatedType: row.relatedType,
    relatedId: row.relatedId,
    createdAt: at,
    updatedAt: at,
  };
}

/**
 * Queues many Slack direct messages in one statement (CONTRACT 30), with queueDm's rules: nothing
 * when Slack is off or the named setting is off; people without a Slack user ID are skipped (one
 * info log with the count); their in-app notification still arrives.
 * @param {Array<{ slackUserId?: string | null, text: string, relatedType?: string | null,
 *   relatedId?: number | null }>} items
 * @param {{ settingKey?: string }} [options]
 * @param {import('knex').Knex} [trx]
 * @returns {Promise<number>} how many rows were queued
 * @throws ZodError on a malformed message (a programming error), before anything is written
 */
export async function queueDms(items, { settingKey } = {}, trx = db) {
  const list = (items ?? []).filter(Boolean);
  if (list.length === 0) return 0;
  if (!switchedOn(await settings.getAll(), settingKey)) return 0;
  const withId = list.filter((item) => String(item.slackUserId ?? '').trim() !== '');
  const skipped = list.length - withId.length;
  if (skipped > 0) {
    logger.info(
      { settingKey: settingKey ?? null, skipped },
      'slack direct messages skipped: these people have no Slack user ID',
    );
  }
  if (withId.length === 0) return 0;
  const at = nowDate();
  const rows = withId.map((item) => outboxRow(item, at));
  for (let start = 0; start < rows.length; start += CHUNK_ROWS) {
    await trx('slack_outbox').insert(rows.slice(start, start + CHUNK_ROWS));
  }
  return rows.length;
}
