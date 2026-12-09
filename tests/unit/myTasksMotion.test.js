// The moves of My tasks (CONTRACT 29, Motion; Tests, M), on the hand-made DOM of motionFakes (node
// only, no jsdom): a row that stays on the tab glides from its old place to its new one while the
// rows between make room, then flashes; a row that leaves the tab fades out first, then the change
// commits and the rows below slide up; out of view, or with reduce motion, a picture of the row
// fades out where it was and the row fades in where it lands (no transform), showing the row as it
// last looked (its own crossfades ended); over 150 rows, or in a hidden tab, no movement at all
// (the change shows at once and the row flashes).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { el, flushPromises, installGlobals } from '../helpers/motionFakes';

vi.mock('react-dom', () => ({ flushSync: (fn) => fn() }));

const { ghostOf, moveRow, onScreen, tooManyRows } =
  await import('@/app/(app)/my-tasks/myTasksMotion.js');
const { resetAnimateForTests } = await import('@/lib/motion/animate');
const { DUR } = await import('@/lib/motion/tokens');

let page;
beforeEach(() => {
  vi.useFakeTimers();
  page = installGlobals();
  resetAnimateForTests();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ROW_H = 54;
const at = (index) => ({ left: 0, top: 100 + index * ROW_H, width: 1000, height: ROW_H });

/** A table: the "Today" group with the given rows, then "Completed" with one row (id 9). */
function drawTable(ids) {
  const heading = (key, index) =>
    el('tr', { attrs: { 'data-flip': `mine-group:${key}` }, rect: at(index) });
  const row = (id, index) =>
    el('tr', {
      attrs: { 'data-flip': `mine:${id}`, 'data-task-title': `Task ${id}` },
      rect: at(index),
      children: [el('td', { rect: { ...at(index), width: 600 } })],
    });
  const rows = ids.map((id, index) => row(id, index + 1));
  const completed = heading('completed', ids.length + 1);
  const done = row(9, ids.length + 2);
  const list = el('table', { attrs: { 'data-mine-list': '' } });
  list.append(heading('today', 0), ...rows, completed, done);
  const root = el('section', { attrs: { 'data-mine-root': '' } });
  root.append(list);
  page.body.append(root);
  const rowOf = (id) => root.querySelector(`[data-flip="mine:${id}"]`);
  return { root, list, rowOf, completed, done, row };
}

const moves = (node) =>
  node.animations.filter((animation) => JSON.stringify(animation.keyframes).includes('transform'));
const named = (node, id) => node.animations.filter((animation) => animation.options.id === id);

/** React's commit as the move asks for it: row `id` drawn again above the completed one. */
function commitToCompleted(table, id, { top } = {}) {
  return vi.fn(() => {
    const old = table.rowOf(id);
    const index = table.list.children.indexOf(old);
    old.remove();
    const moved = table.row(id, 0);
    table.list.children.splice(table.list.children.indexOf(table.done), 0, moved);
    moved.parentElement = table.list;
    moved.rect = { ...at(0), top: top ?? table.completed.rect.top };
    for (const other of table.list.children.slice(index)) {
      if (other !== moved && other.rect.top > old.rect.top) other.rect.top -= ROW_H;
    }
  });
}

describe('a row that stays on the tab', () => {
  it('glides from its old place to its new one while the others make room, then flashes', async () => {
    const table = drawTable([1, 2, 3]);
    const commit = commitToCompleted(table, 1);
    const moving = moveRow(table.root, 1, commit, { stays: true });
    expect(commit).toHaveBeenCalledTimes(1);
    const landed = table.rowOf(1);
    const [glide] = moves(landed);
    expect(glide.keyframes).toEqual([
      { transform: `translate(0px, ${at(1).top - at(4).top}px)` },
      { transform: 'none' },
    ]);
    expect(glide.options).toMatchObject({ id: 'flip', duration: DUR.glide });
    expect(landed.hasAttribute('data-gliding')).toBe(true);
    expect(moves(table.rowOf(2))[0].keyframes[0]).toEqual({
      transform: `translate(0px, ${ROW_H}px)`,
    });
    expect(named(landed, 'flash')).toHaveLength(0);
    glide.finish();
    await moving;
    expect(landed.hasAttribute('data-gliding')).toBe(false);
    expect(named(landed, 'flash')).toHaveLength(1);
    expect(page.body.children).toHaveLength(1); // no picture of the row
  });

  it('to a place out of view: the picture fades out, the row fades in there and flashes', async () => {
    const table = drawTable([1, 2, 3]);
    const commit = commitToCompleted(table, 1, { top: 2000 });
    const moving = moveRow(table.root, 1, commit, { stays: true });
    const landed = table.rowOf(1);
    expect(moves(landed)).toEqual([]);
    expect(named(landed, 'mine-appear')[0].keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(named(landed, 'mine-appear')[0].options).toMatchObject({ delay: DUR.out });
    expect(named(page.body.children[1], 'mine-ghost')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(DUR.out);
    await moving;
    expect(named(landed, 'flash')).toHaveLength(1);
    expect(onScreen({ top: 2000, bottom: 2054, height: 54 })).toBe(false);
  });

  it('from a place out of view: no picture, the row fades in at once and flashes', async () => {
    const table = drawTable([1, 2, 3]);
    table.rowOf(1).rect.top = -400;
    const commit = commitToCompleted(table, 1);
    await moveRow(table.root, 1, commit, { stays: true });
    const landed = table.rowOf(1);
    expect(moves(landed)).toEqual([]);
    expect(named(landed, 'mine-appear')[0].options).toMatchObject({ delay: 0 });
    expect(named(landed, 'flash')).toHaveLength(1);
    expect(page.body.children).toHaveLength(1);
  });

  it('with reduce motion: the picture fades out, the row fades in, nothing moves', async () => {
    page = installGlobals({ reduce: true });
    const table = drawTable([1, 2, 3]);
    const commit = commitToCompleted(table, 1);
    const moving = moveRow(table.root, 1, commit, { stays: true });
    const landed = table.rowOf(1);
    for (const row of [landed, table.rowOf(2), table.rowOf(3), table.done]) {
      expect(moves(row)).toEqual([]);
    }
    const ghost = page.body.children[1];
    expect(ghost.getAttribute('aria-hidden')).toBe('true');
    expect(ghost.hasAttribute('inert')).toBe(true);
    expect(named(ghost, 'mine-ghost')[0].keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(named(landed, 'mine-appear')[0].options).toMatchObject({ delay: DUR.fade });
    await vi.advanceTimersByTimeAsync(DUR.fade);
    await moving;
    expect(named(landed, 'flash')).toHaveLength(1);
    named(ghost, 'mine-ghost')[0].finish();
    await flushPromises();
    expect(page.body.children).toHaveLength(1);
  });
});

describe('a row that leaves the tab', () => {
  it('fades out, then the change commits and the rows below slide up', async () => {
    const table = drawTable([1, 2, 3]);
    const row = table.rowOf(1);
    const commit = vi.fn(() => {
      row.remove();
      for (const other of table.list.children)
        if (other.rect.top > at(1).top) other.rect.top -= ROW_H;
    });
    const moving = moveRow(table.root, 1, commit, { stays: false });
    const [out] = named(row, 'mine-leave');
    expect(out.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(commit).not.toBeCalled();
    out.finish();
    await moving;
    expect(commit).toHaveBeenCalledTimes(1);
    expect(moves(table.rowOf(2))[0].keyframes[0]).toEqual({
      transform: `translate(0px, ${ROW_H}px)`,
    });
    expect(named(table.rowOf(2), 'flash')).toEqual([]);
  });
});

describe('no movement', () => {
  it('past 150 rows: the change shows at once and the row flashes where it lands', async () => {
    const table = drawTable(Array.from({ length: 151 }, (_, index) => 100 + index));
    expect(tooManyRows(table.root)).toBe(true);
    const commit = commitToCompleted(table, 100);
    const moving = moveRow(table.root, 100, commit, { stays: true });
    expect(commit).toHaveBeenCalledTimes(1);
    await moving;
    const landed = table.rowOf(100);
    expect(named(landed, 'flash')).toHaveLength(1);
    for (const row of table.list.children) expect(moves(row)).toEqual([]);
  });

  it('at 150 rows the move still plays', () => {
    const table = drawTable(Array.from({ length: 149 }, (_, index) => 100 + index));
    expect(tooManyRows(table.root)).toBe(false);
  });

  it('in a hidden tab, or with no row drawn, the change commits at once', async () => {
    const table = drawTable([1, 2]);
    page.doc.hidden = true;
    const commit = vi.fn();
    await moveRow(table.root, 1, commit, { stays: false });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(table.rowOf(1).animations).toEqual([]);
    page.doc.hidden = false;
    const none = vi.fn();
    await moveRow(table.root, 77, none, { stays: true });
    expect(none).toHaveBeenCalledTimes(1);
  });
});

describe('the picture of a row', () => {
  it('copies a table row in a table, its cells as wide as now, without its keys', () => {
    const table = drawTable([1]);
    const show = ghostOf(table.rowOf(1));
    show();
    const wrap = page.body.children[1];
    expect(wrap.style.position).toBe('fixed');
    expect(wrap.style.transform).toBe(`translate(0px, ${at(1).top}px)`);
    const picture = wrap.children[0];
    expect(picture.tagName).toBe('TABLE');
    const copy = picture.querySelector('tr');
    expect(copy.getAttribute('data-flip')).toBeNull();
    expect(copy.getAttribute('data-task-title')).toBeNull();
    expect(copy.children[0].style.width).toBe('600px');
  });

  it("shows the row as it last looked: the copy's own crossfades end as it goes in the page", () => {
    const table = drawTable([1]);
    const row = table.rowOf(1);
    const copyOf = row.cloneNode;
    const replayed = [];
    // The copy keeps the chip's chipOut/chipIn and the line's lineIn: in the page their CSS
    // animations start again (the old chip at full opacity, "Completed" hidden).
    row.cloneNode = (deep) => {
      const copy = copyOf(deep);
      replayed.push(copy.children[0].animate([{ opacity: 1 }, { opacity: 0 }], { id: 'part-out' }));
      return copy;
    };
    const show = ghostOf(row);
    expect(replayed[0].finish).not.toHaveBeenCalled();
    show();
    expect(replayed[0].finish).toHaveBeenCalledTimes(1);
    const wrap = page.body.children[1];
    expect(named(wrap, 'mine-ghost')[0].playState).toBe('running'); // the picture still fades
  });
});
