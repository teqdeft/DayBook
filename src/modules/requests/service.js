// The Requests page (CONTRACT 33, Q29 to Q38): every request a PM, HR person or Admin may decide,
// of their kinds only (kindsFor), never their own. HR and Admins switch between Waiting and
// Handled (the last 30 days); PMs keep 1.15's page (Waiting only, newest sent first). Each kind is
// read through its own module's service (waiting.js, handled.js), at most 100 a kind, and merged
// here; nothing calls the dashboard, so the two modules never import each other's services.
import { addDays, localToUtc, workDate } from '@/lib/time';
import { settings } from '@/modules/settings';
import { handledOf } from './handled';
import { HANDLED_DAYS, kindOfType, kindsFor } from './kinds';
import { orderHandled, orderWaiting } from './order';
import { seenForHandler } from './views';
import { waitingOf } from './waiting';

/** Recently handled beside Waiting (HR and Admin): the newest five, of ten read per kind (so a
 * dropped own request can't leave a gap). */
const RECENT = 5;
const RECENT_READ = 10;
/** Seen off (before 024, the Handled view, nothing on screen). */
const SEEN_OFF = Object.freeze({ ready: false, byKey: {} });

/** `{ kind: value }` for every kind, in order. */
const byKind = async (kinds, read) =>
  Object.fromEntries(await Promise.all(kinds.map(async (kind) => [kind, await read(kind)])));

/** The items of `kind`, or every kind's merged and ordered. */
function itemsOf(lists, kind, order) {
  if (kind) return lists[kind] ?? [];
  return order(Object.values(lists).flat());
}

/** New and Seen by for the kinds on screen, keyed `<kind>-<id>` (Q24, Q27). */
async function seenOf(viewer, lists, shownKinds) {
  if (shownKinds.every((kind) => lists[kind].length === 0)) return SEEN_OFF;
  const answers = await Promise.all(
    shownKinds.map(async (kind) => [
      kind,
      await seenForHandler({ viewer, kind, items: lists[kind] }),
    ]),
  );
  if (answers.some(([, answer]) => !answer.ready)) return SEEN_OFF;
  const byKey = {};
  for (const [kind, answer] of answers) {
    for (const [id, seen] of Object.entries(answer.byId)) byKey[`${kind}-${id}`] = seen;
  }
  return { ready: true, byKey };
}

/** The company's day, zone and Handled's start (00:00 on today minus HANDLED_DAYS). */
async function contextNow() {
  const current = await settings.getAll();
  const tz = current.timezone;
  const today = workDate(tz);
  const sinceDay = addDays(today, -HANDLED_DAYS);
  return { tz, today, sinceDay, since: localToUtc(sinceDay, '00:00', tz).toDate() };
}

/**
 * Requests (Q29 to Q38): the viewer's waiting (or handled) requests of one type or all.
 * @param {object} viewer the session user
 * @param {{ view?: 'waiting' | 'handled', type?: string }} [options] from the address
 * @returns {Promise<{ kinds: string[], kind: string | null, view: 'waiting' | 'handled',
 *   counts: Record<string, number>, waitingTotal: number, items: object[], recent: object[],
 *   seen: { ready: boolean, byKey: Record<string, { mine: boolean, others: string[] }> },
 *   today: string, tz: string }>} see CONTRACT 33 Modules (RequestItem)
 */
export async function listFor(viewer, options = {}) {
  const kinds = kindsFor(viewer);
  const kind = kindOfType(options.type, kinds);
  const isPm = viewer?.role === 'pm';
  const view = !isPm && options.view === 'handled' ? 'handled' : 'waiting';
  const ctx = await contextNow();
  const handledView = view === 'handled';
  const [waiting, handled] = await Promise.all([
    byKind(kinds, async (k) =>
      orderWaiting(await waitingOf(k, viewer, { ...ctx, light: handledView }), viewer),
    ),
    isPm
      ? {}
      : byKind(kinds, (k) =>
          handledOf(k, viewer, { ...ctx, limit: handledView ? undefined : RECENT_READ }),
        ),
  ]);
  const lists = handledView ? handled : waiting;
  const counts = Object.fromEntries(kinds.map((k) => [k, lists[k].length]));
  const waitingTotal = kinds.reduce((sum, k) => sum + waiting[k].length, 0);
  return {
    kinds,
    kind,
    view,
    counts,
    waitingTotal,
    items: itemsOf(lists, kind, handledView ? orderHandled : (all) => orderWaiting(all, viewer)),
    recent: isPm || handledView ? [] : orderHandled(Object.values(handled).flat()).slice(0, RECENT),
    seen: handledView ? SEEN_OFF : await seenOf(viewer, waiting, kind ? [kind] : kinds),
    today: ctx.today,
    tz: ctx.tz,
  };
}
