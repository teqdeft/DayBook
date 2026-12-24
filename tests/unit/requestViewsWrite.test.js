// Seen writes at the same moment (CONTRACT 33, Q21, Q23; review r33): one person's two tabs or two
// handlers sent their views in the order the cards arrived, so two multi-row inserts locked the
// unique key in different orders and InnoDB killed one (errno 1213), which the POST answered with
// a 500. insertViews now sends the rows in the unique key's order (request_type, request_id,
// viewer_id), and recordViews runs a deadlocked insert again (up to 3 times) and then stores
// nothing, so the POST answers 200 as for a dropped view. A missing 024 still stores nothing and
// any other error still throws.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repo = vi.hoisted(() => ({ insertViews: vi.fn(), listViews: vi.fn() }));
vi.mock('@/modules/requests/viewsRepo', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, listViews: repo.listViews, insertViews: repo.insertViews, real };
});
vi.mock('@/modules/settings', () => ({
  settings: { getAll: async () => ({ timezone: 'Asia/Kolkata' }) },
}));
vi.mock('@/modules/requests/waiting', () => ({
  waitingOf: async (kind) =>
    kind === 'leave' ? [{ id: 41 }, { id: 7 }, { id: 300 }] : [{ id: 2 }, { id: 9 }],
}));

const viewsRepo = await import('@/modules/requests/viewsRepo');
const { recordViews } = await import('@/modules/requests/views');
const { logger } = await import('@/lib/logger');

const NEHA = { id: 3, role: 'hr', status: 'active' };
const deadlock = () => Object.assign(new Error('Deadlock found'), { errno: 1213 });

/** A knex stand-in that records what insertViews sends. */
function fakeKnex() {
  const sent = [];
  const trx = () => ({
    insert(rows) {
      sent.push(rows);
      return this;
    },
    onConflict() {
      return this;
    },
    merge: async () => undefined,
  });
  trx.raw = (sql, bindings) => ({ sql, bindings });
  return { trx, sent };
}

describe('insertViews: the rows in the unique key order', () => {
  it('sorts by request_type, then request_id, then viewer_id', async () => {
    const { trx, sent } = fakeKnex();
    const row = (requestType, requestId, viewerId = 3) => ({ requestType, requestId, viewerId });
    await viewsRepo.real.insertViews(
      [row('leave', 41), row('correction', 9), row('leave', 7), row('leave', 7, 2), row('edit', 1)],
      trx,
    );
    expect(sent[0].map((r) => `${r.requestType}-${r.requestId}-${r.viewerId}`)).toEqual([
      'correction-9-3',
      'edit-1-3',
      'leave-7-2',
      'leave-7-3',
      'leave-41-3',
    ]);
  });

  it('gives the same order for two tabs that saw the cards in opposite orders', async () => {
    const { trx, sent } = fakeKnex();
    const rows = [41, 7, 300].map((requestId) => ({
      requestType: 'leave',
      requestId,
      viewerId: 3,
    }));
    await viewsRepo.real.insertViews(rows, trx);
    await viewsRepo.real.insertViews([...rows].reverse(), trx);
    expect(sent[0]).toEqual(sent[1]);
    expect(rows.map((r) => r.requestId)).toEqual([41, 7, 300]); // the caller's list is untouched
  });
});

describe('recordViews: a deadlocked insert', () => {
  beforeEach(() => {
    repo.insertViews.mockReset();
  });

  const items = [
    { kind: 'leave', id: 300 },
    { kind: 'leave', id: 41 },
    { kind: 'correction', id: 9 },
  ];

  it('runs again and stores the views', async () => {
    repo.insertViews.mockRejectedValueOnce(deadlock()).mockResolvedValueOnce(undefined);
    await expect(recordViews({ viewer: NEHA, items })).resolves.toEqual({ stored: 3 });
    expect(repo.insertViews).toHaveBeenCalledTimes(2);
  });

  it('stores nothing after the third deadlock, with one warning, and never throws', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    repo.insertViews.mockRejectedValue(deadlock());
    await expect(recordViews({ viewer: NEHA, items })).resolves.toEqual({ stored: 0 });
    expect(repo.insertViews).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('still stores nothing before 024, and still throws any other error', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const missing = Object.assign(new Error('x'), {
      errno: 1146,
      sqlMessage: "Table 'daybook.request_views' doesn't exist",
    });
    repo.insertViews.mockRejectedValueOnce(missing);
    await expect(recordViews({ viewer: NEHA, items })).resolves.toEqual({ stored: 0 });
    expect(repo.insertViews).toHaveBeenCalledTimes(1);
    repo.insertViews.mockRejectedValueOnce(Object.assign(new Error('gone'), { errno: 2013 }));
    await expect(recordViews({ viewer: NEHA, items })).rejects.toThrow('gone');
    warn.mockRestore();
  });
});
