// The viewer's own changes on My tasks (CONTRACT 29, Motion, Holds; Look and accessibility, Focus
// after a control goes away; Tests, M): a tick holds the row in its place for 600 ms with its new
// look (the counts change at once), then the row moves to its new group on All or leaves a
// one-status tab; an untick or the toast's Undo within the 600 ms puts it back where it is with no
// move, one after the move moves it back; a failed save goes back; the refresh ends a hold once
// the server agrees; focus goes to the next row's title after a tick, and to the next row's same
// button after Mark complete or Reopen. An untick that isn't the toast's Undo is a Reopen placed by
// the answer, with "Reopened."; a keyboard Undo gives the focus back to the row's box once it is
// back; a change in the task window crossfades the counts of the next refresh only. A row marked
// done here goes first in Completed (listMine's newest done_at), and a refresh that came during
// the 600 ms ends the hold as the row moves. The pure holds (mineHolds.js) first. React's hooks are stood in for by a store kept in call order, with their
// deps; the test runs the effects.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { el, flushPromises, installGlobals } from '../helpers/motionFakes';

const hooks = vi.hoisted(() => ({ states: [], index: 0, effects: [], dirty: false }));
vi.mock('react', async (original) => {
  const changed = (before, deps) =>
    !before || !deps || deps.some((dep, at) => !Object.is(dep, before[at]));
  return {
    ...(await original()),
    useState(initial) {
      const at = hooks.index++;
      if (!(at in hooks.states))
        hooks.states[at] = typeof initial === 'function' ? initial() : initial;
      const set = (next) => {
        const value = typeof next === 'function' ? next(hooks.states[at]) : next;
        if (!Object.is(value, hooks.states[at])) hooks.dirty = true;
        hooks.states[at] = value;
      };
      return [hooks.states[at], set];
    },
    useRef(initial) {
      const at = hooks.index++;
      if (!(at in hooks.states)) hooks.states[at] = { current: initial };
      return hooks.states[at];
    },
    useMemo(make, deps) {
      const at = hooks.index++;
      const slot = hooks.states[at];
      if (changed(slot?.deps, deps)) hooks.states[at] = { deps, value: make() };
      return hooks.states[at].value;
    },
    useEffect(effect, deps) {
      const at = hooks.index++;
      const slot = hooks.states[at] ?? { deps: undefined, cleanup: null, fresh: true };
      hooks.states[at] = slot;
      if (!slot.fresh && !changed(slot.deps, deps)) return;
      slot.fresh = false;
      slot.deps = deps;
      hooks.effects.push(() => {
        slot.cleanup?.();
        slot.cleanup = effect() ?? null;
      });
    },
  };
});
vi.mock('react-dom', () => ({ flushSync: (fn) => fn() }));
const toasts = vi.hoisted(() => []);
vi.mock('@/components/ToastProvider', () => ({ useToast: () => (toast) => toasts.push(toast) }));
const moved = vi.hoisted(() => []);
vi.mock('@/app/(app)/my-tasks/myTasksMotion.js', async (original) => ({
  ...(await original()),
  moveRow: vi.fn(async (root, id, commit, options) => {
    moved.push({ id, ...options });
    commit();
  }),
}));

const { useMineTick: runMineTick, nextFocus } = await import('@/app/(app)/my-tasks/useMineTick.js');
const holdsOf = await import('@/app/(app)/my-tasks/mineHolds.js');
const { sayReopened, sayStatusChanged } = await import('@/app/(app)/projects/[id]/taskEvents.js');

const TODAY = '2026-12-08';
const said = (status) => ({ status, source: 'hand', on: '2026-12-07', byId: 5, byName: 'Ravi' });
const task = (id, extra = {}) => ({
  id,
  title: `Task ${id}`,
  status: 'open',
  priority: 'p2',
  dueDate: '2026-12-09',
  project: { id: 1, name: 'acme', status: 'active' },
  canManage: true,
  workStatus: null,
  done: null,
  ...extra,
});
const ROWS = [
  task(1),
  task(2, { workStatus: said('in_progress') }),
  task(3, { dueDate: '2026-12-10' }),
  task(9, { status: 'done', done: { on: '2026-12-01', byId: 5, byName: 'Ravi' } }),
];
const COUNTS = {
  all: 4,
  pending: 2,
  'in-progress': 1,
  blocked: 0,
  'reported-done': 0,
  completed: 1,
};
const ids = (rows) => rows.map((row) => row.id);

let page;
beforeEach(() => {
  Object.assign(hooks, { states: [], index: 0, effects: [], dirty: false });
  moved.length = 0;
  toasts.length = 0;
  vi.useFakeTimers();
  page = installGlobals();
  page.win.dispatchEvent = (event) => page.win.listeners.run(page.win, event, false);
  vi.stubGlobal(
    'CustomEvent',
    class {
      constructor(type, { detail }) {
        Object.assign(this, { type, detail });
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The list as drawn: a row per task with its box, its title and (on completed rows) Reopen. */
function drawList(rows) {
  const row = (one) => {
    const kids = [
      el('input', { attrs: { type: 'checkbox', id: `box-${one.id}` }, rect: { height: 20 } }),
      el('button', {
        attrs: { 'data-mine-title': '', id: `title-${one.id}` },
        rect: { height: 20 },
      }),
    ];
    if (one.status === 'done') {
      const reopen = { 'data-mine-action': 'reopen', id: `reopen-${one.id}` };
      kids.push(el('button', { attrs: reopen, rect: { height: 20 } }));
    }
    return el('tr', {
      attrs: { 'data-flip': `mine:${one.id}` },
      rect: { height: 54 },
      children: kids,
    });
  };
  const list = el('table', { attrs: { 'data-mine-list': '', id: 'list' } });
  list.append(...rows.map(row));
  const root = el('section', { attrs: { 'data-mine-root': '', id: 'panel' } });
  root.append(list);
  page.body.append(root);
  return { root, list, find: (id) => page.doc.getElementById(id) };
}

/** Renders the hook until its state settles (React re-renders after a set in render), then runs its effects. */
function mount(props) {
  const rootRef = { current: drawList(props.rows ?? ROWS).root };
  let current = {
    rows: ROWS,
    counts: COUNTS,
    tab: 'all',
    today: TODAY,
    viewerId: 7,
    rootRef,
    ...props,
  };
  const draw = (next = {}) => {
    current = { ...current, ...next };
    let result;
    for (let round = 0; round < 5; round += 1) {
      hooks.dirty = false;
      hooks.index = 0;
      result = runMineTick(current); // the hook, run by hand
      if (!hooks.dirty) break;
    }
    hooks.effects.splice(0).forEach((effect) => effect());
    return result;
  };
  return { draw, rootRef };
}

describe('the holds', () => {
  it('a held row keeps its place with its new look; the counts change at once', () => {
    const before = ROWS[0];
    const hold = holdsOf.makeHold({
      kind: 'done',
      row: holdsOf.doneRow(before, { today: TODAY, viewerId: 7 }),
      before,
    });
    const holds = holdsOf.withHold(new Map(), hold);
    const shown = holdsOf.shownRows(ROWS, holds);
    expect(ids(shown)).toEqual([1, 2, 3, 9]);
    expect(shown[0]).toMatchObject({ status: 'done', place: before, chipFrom: before });
    expect(shown[0].done).toEqual({ on: TODAY, byId: 7, byName: null });
    expect(holdsOf.countsWith(COUNTS, holds, ROWS)).toMatchObject({ pending: 1, completed: 2 });
    const after = holdsOf.withHold(holds, holdsOf.movedHold(hold, 10));
    expect(ids(holdsOf.shownRows(ROWS, after))).toEqual([2, 3, 1, 9]);
  });

  it('the refresh ends a moved hold once the server agrees, and an old one after 15 s', () => {
    const done = holdsOf.doneRow(ROWS[0], { today: TODAY, viewerId: 7 });
    const hold = holdsOf.movedHold(
      holdsOf.makeHold({ kind: 'done', row: done, before: ROWS[0] }),
      0,
    );
    const holds = holdsOf.withHold(new Map(), hold);
    expect(holdsOf.settleHolds(holds, ROWS)).toBe(holds);
    expect(holdsOf.settleHolds(holds, [done, ...ROWS.slice(1)]).size).toBe(0);
    expect(holdsOf.settleHolds(holds, ROWS, holdsOf.FORGET_MS - 1)).toBe(holds);
    expect(holdsOf.settleHolds(holds, ROWS, holdsOf.FORGET_MS).size).toBe(0);
    const held = holdsOf.withHold(new Map(), { ...hold, phase: 'held' });
    expect(holdsOf.settleHolds(held, [done], holdsOf.FORGET_MS * 2)).toBe(held);
  });

  it('a row marked done here goes first in Completed, where listMine lists it (newest done_at)', () => {
    const earlier = task(12, { status: 'done', done: { on: TODAY, byId: 5, byName: 'Ravi' } });
    const older = task(14, { status: 'done', done: { on: '2026-12-07', byId: 5, byName: 'Ravi' } });
    const mark = (row, at) =>
      holdsOf.movedHold(
        holdsOf.makeHold({
          kind: 'done',
          row: holdsOf.doneRow(row, { today: TODAY, viewerId: 7, at }),
          before: row,
        }),
        at,
      );
    let holds = holdsOf.withHold(new Map(), mark(task(5), 1));
    expect(ids(holdsOf.shownRows([task(5), earlier, older], holds))).toEqual([5, 12, 14]);
    holds = holdsOf.withHold(holds, mark(task(3), 2)); // the latest first
    expect(ids(holdsOf.shownRows([task(3), task(5), earlier, older], holds))).toEqual([
      3, 5, 12, 14,
    ]);
  });
});

describe('a tick', () => {
  it('on All: the row keeps its place 600 ms, then moves to Completed', () => {
    const { draw } = mount({});
    const first = draw();
    first.tick(first.rows[0], true, Promise.resolve(true));
    let now = draw();
    expect(ids(now.rows)).toEqual([1, 2, 3, 9]);
    expect(now.rows[0].status).toBe('done');
    expect(now.counts).toMatchObject({ all: 4, pending: 1, completed: 2 });
    expect(now.stamp).toBe(1);
    vi.advanceTimersByTime(599);
    expect(moved).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(moved).toEqual([{ id: 1, stays: true }]);
    now = draw();
    expect(ids(now.rows)).toEqual([2, 3, 1, 9]);
    expect(now.rows[2].place).toBeUndefined();
  });

  it('on a one-status tab: the row leaves it after 600 ms', () => {
    const { draw } = mount({ tab: 'pending' });
    const first = draw();
    first.tick(first.rows[0], true, Promise.resolve(true));
    draw();
    vi.advanceTimersByTime(600);
    expect(moved).toEqual([{ id: 1, stays: false }]);
  });

  it('an untick within the 600 ms (the Undo) puts it back where it is, with no move', () => {
    const { draw } = mount({});
    const first = draw();
    first.tick(first.rows[0], true, Promise.resolve(true));
    const held = draw();
    held.tick(held.rows[0], false, Promise.resolve(true), { undo: true });
    const back = draw();
    expect(back.rows[0]).toMatchObject({ id: 1, status: 'open', done: null });
    expect(back.rows[0].chipFrom.status).toBe('done'); // the chip crossfades back
    expect(back.counts).toEqual(COUNTS);
    vi.advanceTimersByTime(600);
    expect(moved).toEqual([]);
    expect(ids(draw({ rows: [...ROWS] }).rows)).toEqual([1, 2, 3, 9]);
  });

  it("the toast's Undo within the 600 ms puts it back too; after the move it moves back", () => {
    const { draw } = mount({});
    let now = draw();
    now.tick(now.rows[0], true, Promise.resolve(true));
    draw();
    sayReopened(1);
    now = draw();
    expect(now.rows[0].status).toBe('open');
    vi.advanceTimersByTime(600);
    expect(moved).toEqual([]);

    now.tick(now.rows[0], true, Promise.resolve(true));
    draw();
    vi.advanceTimersByTime(600);
    draw();
    expect(moved).toEqual([{ id: 1, stays: true }]);
    sayReopened(1);
    now = draw();
    expect(moved).toEqual([
      { id: 1, stays: true },
      { id: 1, stays: true },
    ]);
    expect(ids(now.rows)).toEqual([1, 2, 3, 9]);
    expect(now.rows[0].status).toBe('open');
  });

  it('a save that failed puts the row back as the server has it', async () => {
    const { draw } = mount({});
    const first = draw();
    first.tick(first.rows[0], true, Promise.resolve(false));
    draw();
    await flushPromises();
    const now = draw();
    expect(now.rows[0]).toEqual(ROWS[0]);
    expect(now.counts).toEqual(COUNTS);
    vi.advanceTimersByTime(600);
    expect(moved).toEqual([]);
  });

  it("a refresh during the 600 ms: the row moves to the server's place and the hold ends", () => {
    const today = task(12, { status: 'done', done: { on: TODAY, byId: 5, byName: 'Ravi' } });
    const rows = [task(1), task(3), today];
    const counts = { ...COUNTS, all: 3, pending: 2, 'in-progress': 0, completed: 1 };
    const { draw } = mount({ rows, counts });
    let now = draw();
    now.tick(now.rows[0], true, Promise.resolve(true));
    draw();
    const done = { ...rows[0], status: 'done', done: { on: TODAY, byId: 7, byName: 'Priya' } };
    const server = [rows[1], done, today];
    now = draw({ rows: server, counts: { ...counts, pending: 1, completed: 2 } });
    expect(ids(now.rows)).toEqual([1, 3, 12]); // still in its place
    vi.advanceTimersByTime(600);
    expect(moved).toEqual([{ id: 1, stays: true }]);
    now = draw();
    expect(now.rows).toBe(server); // above #12, and the server's row at once
    expect(now.counts).toMatchObject({ pending: 1, completed: 2 });
  });

  it('another view, project or period drops the holds', () => {
    const { draw } = mount({ scope: 'mine|' });
    const first = draw();
    first.tick(first.rows[0], true, Promise.resolve(true));
    expect(draw().rows[0].status).toBe('done');
    expect(draw({ scope: 'given|', rows: [...ROWS] }).rows[0]).toEqual(ROWS[0]);
  });
});

describe('focus after the move', () => {
  it("a tick: the next row's title", async () => {
    const { draw } = mount({ tab: 'pending' });
    const first = draw();
    const box = page.doc.getElementById('box-1');
    box.focus();
    first.tick(first.rows[0], true, Promise.resolve(true), { el: box });
    draw();
    vi.advanceTimersByTime(600);
    await flushPromises();
    expect(page.doc.activeElement.getAttribute('id')).toBe('title-2');
  });

  it('a tick when the focus went elsewhere meanwhile: it stays there', async () => {
    const { draw } = mount({ tab: 'pending' });
    const first = draw();
    const box = page.doc.getElementById('box-1');
    first.tick(first.rows[0], true, Promise.resolve(true), { el: box });
    page.doc.getElementById('title-3').focus();
    draw();
    vi.advanceTimersByTime(600);
    await flushPromises();
    expect(page.doc.activeElement.getAttribute('id')).toBe('title-3');
  });

  it('Mark complete or Reopen: the same button on the next row that has one', () => {
    const rows = [
      task(9, { status: 'done', done: { on: '2026-12-01' } }),
      task(1),
      task(8, { status: 'done', done: { on: '2026-11-30' } }),
    ];
    drawList(rows);
    const to = nextFocus(page.doc.getElementById('reopen-9'), 'reopen');
    page.doc.getElementById('reopen-9').closest('tr').remove();
    expect(to().getAttribute('id')).toBe('reopen-8');
  });

  it("Reopen on the last one: the previous row's title", () => {
    drawList([task(1), task(9, { status: 'done', done: { on: '2026-12-01' } })]);
    const to = nextFocus(page.doc.getElementById('reopen-9'), 'reopen');
    page.doc.getElementById('reopen-9').closest('tr').remove();
    expect(to().getAttribute('id')).toBe('title-1');
  });

  it("after Mark complete's answer the focus waits on the row's title", () => {
    const { draw } = mount({ tab: 'all' });
    const first = draw();
    first.marked(first.rows[1]);
    expect(page.doc.activeElement.getAttribute('id')).toBe('title-2');
    expect(draw().rows[1]).toMatchObject({ id: 2, status: 'done' });
  });

  it('Reopen takes the work status the server answered', () => {
    const { draw } = mount({ tab: 'all' });
    const first = draw();
    first.reopened(first.rows[3], said('pending'));
    const now = draw();
    expect(now.rows[3]).toMatchObject({ id: 9, status: 'open', done: null });
    expect(now.counts).toMatchObject({ pending: 3, completed: 0 });
  });
});

describe('an untick after the toast, a keyboard Undo and the task window', () => {
  const REPORTED = [
    task(1),
    task(5, { workStatus: said('done') }),
    task(9, { status: 'done', done: { on: '2026-12-01', byId: 5, byName: 'Ravi' } }),
  ];
  const REPORTED_COUNTS = {
    all: 3,
    pending: 1,
    'in-progress': 0,
    blocked: 0,
    'reported-done': 1,
    completed: 1,
  };
  const five = (rows) => rows.find((row) => row.id === 5);

  it('an untick once the toast is gone is a Reopen: the answer\'s work status and "Reopened."', async () => {
    const { draw } = mount({ rows: REPORTED, counts: REPORTED_COUNTS });
    let now = draw();
    now.tick(now.rows[1], true, Promise.resolve(true));
    draw();
    vi.advanceTimersByTime(600);
    const done = { ...REPORTED[1], status: 'done', workStatus: null, done: { on: TODAY, byId: 7 } };
    const refreshed = { ...REPORTED_COUNTS, 'reported-done': 0, completed: 2 };
    now = draw({ rows: [REPORTED[0], REPORTED[2], done], counts: refreshed });
    vi.advanceTimersByTime(6900); // 7.5 s: the toast has gone, the row is still remembered
    const answer = { ...done, status: 'open', done: null, workStatus: said('in_progress') };
    now.tick(five(now.rows), false, Promise.resolve(answer), { undo: false });
    expect(five(draw().rows).status).toBe('done'); // never drawn as it was before the tick
    await flushPromises();
    now = draw();
    expect(five(now.rows)).toMatchObject({ status: 'open', workStatus: { status: 'in_progress' } });
    expect(now.counts).toMatchObject({ 'reported-done': 0, 'in-progress': 1, completed: 1 });
    expect(toasts).toEqual([{ title: 'Reopened.' }]);
    vi.advanceTimersByTime(600);
    expect(moved.at(-1)).toEqual({ id: 5, stays: true });
  });

  it("an untick's Reopen whose refresh came during the 600 ms ends on the server's rows", async () => {
    const done = task(5, { status: 'done', done: { on: '2026-12-01', byId: 5, byName: 'Ravi' } });
    const counts = { ...REPORTED_COUNTS, all: 2, 'reported-done': 0 };
    const { draw } = mount({ rows: [task(1), done], counts });
    let now = draw();
    const answer = { ...done, status: 'open', done: null, workStatus: said('in_progress') };
    now.tick(now.rows[1], false, Promise.resolve(answer), { undo: false });
    await flushPromises();
    draw();
    const server = [task(1), answer];
    now = draw({ rows: server, counts: { ...counts, 'in-progress': 1, completed: 0 } });
    expect(five(now.rows).place.status).toBe('done'); // still in its place for the 600 ms
    expect(now.counts).toMatchObject({ pending: 1, 'in-progress': 1, completed: 0 });
    vi.advanceTimersByTime(600);
    expect(draw().rows).toBe(server);
  });

  it('a Reopen that failed leaves the row as it was, with no toast', async () => {
    const { draw } = mount({});
    const now = draw();
    now.tick(now.rows[3], false, Promise.resolve(false), { undo: false });
    await flushPromises();
    expect(draw().rows[3]).toEqual(ROWS[3]);
    expect(toasts).toEqual([]);
  });

  it("a keyboard Undo after the move gives the focus back to the row's box", async () => {
    const { draw } = mount({ tab: 'all' });
    const first = draw();
    const box = page.doc.getElementById('box-1');
    box.focus();
    first.tick(first.rows[0], true, Promise.resolve(true), { el: box });
    draw();
    vi.advanceTimersByTime(600);
    await flushPromises();
    draw();
    // The toast's Undo put the focus on the next row's title, the box having gone with its row.
    const title = page.doc.getElementById('title-2');
    title.focus();
    sayReopened(1, { focus: title });
    draw();
    await flushPromises();
    expect(page.doc.activeElement.getAttribute('id')).toBe('box-1');
  });

  it('a keyboard Undo leaves the focus where the person moved it meanwhile', async () => {
    const { draw } = mount({ tab: 'all' });
    const first = draw();
    first.tick(first.rows[0], true, Promise.resolve(true));
    draw();
    vi.advanceTimersByTime(600);
    draw();
    page.doc.getElementById('title-3').focus();
    sayReopened(1, { focus: page.doc.getElementById('title-2') });
    draw();
    await flushPromises();
    expect(page.doc.activeElement.getAttribute('id')).toBe('title-3');
  });

  it('a change in the task window crossfades the counts of the next refresh only', () => {
    const { draw } = mount({});
    let now = draw({ rows: [...ROWS], counts: { ...COUNTS, pending: 1, blocked: 1 } });
    expect(now.stamp).toBe(0); // a refresh by itself: the numbers just change
    sayStatusChanged(2);
    expect(draw().stamp).toBe(0); // the refresh brings the counts
    now = draw({ rows: [...ROWS], counts: { ...COUNTS, 'in-progress': 0, blocked: 1 } });
    expect(now.stamp).toBe(1);
    expect(draw({ rows: [...ROWS] }).stamp).toBe(1);
    sayReopened(52); // the window's Reopen of a task not ticked here (or the Undo after its Mark complete)
    draw();
    expect(draw({ rows: [...ROWS] }).stamp).toBe(2);
  });
});
