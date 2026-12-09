// The words and tones of the work status (CONTRACT 29, Board cards and the Table, Task window): one
// look per status ("Pending", "In progress", "Blocked", "Reported done") and "Completed" for a done
// task; the Status order (Blocked, In progress, Pending, Reported done, Completed); the day with its
// year outside the company's year; the task window's source lines word for word, the Completed
// line ("by you", the year), the Table's line under a title; and the chip itself (WorkStatusChip):
// Pending as muted text, a neutral tag or nothing, Completed green with its check, the day in the
// title and in hidden text, the word alone when the viewer may not see the day.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import WorkStatusChip from '@/components/task/WorkStatusChip';
import {
  COMPLETED_LOOK,
  STATUS_RANK,
  WORK_STATUS_LOOK,
  doneLine,
  lookOf,
  rankOf,
  sourceLine,
  statusDay,
  statusLine,
} from '@/components/task/workStatusLook';

const TODAY = '2026-12-08';
const open = (workStatus) => ({ status: 'open', workStatus });
const work = (status, more = {}) => ({
  status,
  source: 'report',
  on: '2026-12-07',
  byId: 11,
  byName: 'Simran Kaur',
  ...more,
});

describe('the looks', () => {
  it('has one word and tone per work status, and Completed for a done task', () => {
    expect(WORK_STATUS_LOOK).toEqual({
      pending: { word: 'Pending', tone: 'neutral' },
      in_progress: { word: 'In progress', tone: 'primary' },
      blocked: { word: 'Blocked', tone: 'red' },
      done: { word: 'Reported done', tone: 'marigold' },
    });
    expect(COMPLETED_LOOK).toEqual({ word: 'Completed', tone: 'green' });
    expect(lookOf({ status: 'done', workStatus: work('blocked') })).toBe(COMPLETED_LOOK);
    expect(lookOf(open(work('done'))).word).toBe('Reported done');
    expect(lookOf(open(null)).word).toBe('Pending');
    expect(lookOf(open({ status: 'odd' })).word).toBe('Pending');
    expect(lookOf(null).word).toBe('Pending');
  });

  it('orders Blocked, In progress, Pending, Reported done, then Completed', () => {
    expect(STATUS_RANK).toEqual({ blocked: 0, in_progress: 1, pending: 2, done: 3, completed: 4 });
    const tasks = [
      { status: 'done', workStatus: null },
      open(work('done')),
      open(null),
      open(work('in_progress')),
      open(work('blocked')),
    ];
    expect(tasks.map(rankOf)).toEqual([4, 3, 2, 1, 0]);
  });
});

describe('the days and the lines', () => {
  it('writes a day, with its year outside the company year', () => {
    expect(statusDay('2026-12-07', TODAY)).toBe('Mon, 7 Dec');
    expect(statusDay('2025-12-05', TODAY)).toBe('Fri, 5 Dec 2025');
    expect(statusDay('2025-12-05')).toBe('Fri, 5 Dec');
  });

  it('says who set it and when, word for word', () => {
    const hand = work('blocked', { source: 'hand' });
    expect(sourceLine(hand)).toBe('Set by Simran Kaur on Mon, 7 Dec');
    expect(sourceLine(hand, { viewerId: 11 })).toBe('Set by you on Mon, 7 Dec');
    expect(sourceLine(work('in_progress'))).toBe("From Simran Kaur's report for Mon, 7 Dec");
    expect(sourceLine(work('in_progress'), { viewerId: 11 })).toBe(
      'From your report for Mon, 7 Dec',
    );
    // The privacy cut: someone else's line, without the name and day.
    const cut = work('in_progress', { on: null, byId: null, byName: null });
    expect(sourceLine(cut, { viewerId: 4 })).toBe('From a daily report');
    // Pending never set says nothing; the year through formatDay.
    expect(sourceLine({ status: 'pending', source: 'none', on: null })).toBeNull();
    expect(sourceLine(null)).toBeNull();
    const old = work('blocked', { source: 'hand', on: '2025-12-05' });
    expect(sourceLine(old, { formatDay: (date) => statusDay(date, TODAY) })).toBe(
      'Set by Simran Kaur on Fri, 5 Dec 2025',
    );
  });

  it('says when a task was completed and by whom', () => {
    const done = { on: '2026-12-05', byId: 3, byName: 'Arvind Menon' };
    expect(doneLine(done, { today: TODAY })).toBe('Sat, 5 Dec by Arvind Menon');
    expect(doneLine(done, { viewerId: 3, today: TODAY })).toBe('Sat, 5 Dec by you');
    expect(doneLine({ ...done, on: '2025-12-05' }, { today: TODAY })).toBe(
      'Fri, 5 Dec 2025 by Arvind Menon',
    );
    expect(doneLine({ on: '2026-12-05', byId: null, byName: null }, { today: TODAY })).toBe(
      'Sat, 5 Dec',
    );
    expect(doneLine(null)).toBeNull();
  });

  it("writes the Table's line under an open task's title", () => {
    expect(statusLine(open(work('blocked', { on: '2026-11-19' })), TODAY)).toEqual({
      word: 'Blocked',
      tone: 'red',
      text: 'Blocked · Thu, 19 Nov',
    });
    expect(statusLine(open(work('done')), TODAY).tone).toBe('marigold');
    expect(statusLine(open(work('in_progress')), TODAY).tone).toBe('primary');
    expect(statusLine(open(work('pending')), TODAY)).toBeNull();
    expect(statusLine(open(work('blocked', { on: null })), TODAY)).toBeNull();
    expect(statusLine({ status: 'done', workStatus: work('blocked') }, TODAY)).toBeNull();
  });
});

describe('the chip', () => {
  const chip = (task, props = {}) =>
    renderToStaticMarkup(createElement(WorkStatusChip, { task, today: TODAY, ...props }));

  it('says Completed in green with its check on a done task, in every Pending mode', () => {
    for (const pending of ['text', 'tag', 'none']) {
      const html = chip({ status: 'done', workStatus: work('blocked') }, { pending });
      expect(html).toMatch(/<svg[^>]*stroke-width="2.4"[^>]*lucide-check/);
      expect(html).toMatch(/class="[^"]*green[^"]*"/);
      expect(html.replace(/<[^>]+>/g, '')).toBe('Completed');
    }
  });

  it('draws Pending as muted text, a neutral tag, or nothing', () => {
    expect(chip(open(null))).toMatch(/^<span class="_pending_[^"]*">Pending<\/span>$/);
    expect(chip(open(work('pending')), { pending: 'tag' })).toMatch(/neutral[^>]*>Pending</);
    expect(chip(open(null), { pending: 'none' })).toBe('');
  });

  it('puts the day in the title and in hidden text, the word alone without a day', () => {
    const html = chip(open(work('in_progress')));
    expect(html).toMatch(/title="Mon, 7 Dec"[^>]*>In progress<span class="visually-hidden">, /);
    expect(html).toContain('Mon, 7 Dec</span>');
    const other = chip(open(work('blocked', { on: '2025-12-05' })));
    expect(other).toContain('title="Fri, 5 Dec 2025"');
    const word = chip(open(work('done', { on: null })));
    expect(word).not.toContain('title=');
    expect(word).not.toContain('visually-hidden');
    expect(word).toMatch(/marigold[^>]*>Reported done</);
  });
});
