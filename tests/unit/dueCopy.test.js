// The due bell's words and links (CONTRACT 30, Rules, The due bell; Every message): one task named
// in the title, more counted, up to three titles per group in the body, the year when the due
// date isn't in today's year, cuts at 200 and 500.
import { describe, expect, it } from 'vitest';
import { DUE_LINKS, dueLink, dueText } from '@/modules/projectTasks/dueCopy';

const TODAY = '2026-12-10';
const task = (title, dueDate = TODAY, projectName = 'acme-store') => ({
  title,
  dueDate,
  projectName,
});

describe('dueText', () => {
  it('names one task due today', () => {
    expect(dueText({ overdue: [], dueToday: [task('Go live')], today: TODAY })).toEqual({
      title: 'Due today: Go live',
      body: 'On acme-store.',
    });
  });

  it('names one overdue task with the day it was due', () => {
    expect(
      dueText({ overdue: [task('Login page', '2026-12-07')], dueToday: [], today: TODAY }),
    ).toEqual({ title: 'Overdue: Login page', body: 'On acme-store. It was due Mon, 7 Dec.' });
  });

  it('adds the year when the due date is in another year', () => {
    expect(
      dueText({ overdue: [task('Login page', '2025-12-05')], dueToday: [], today: TODAY }).body,
    ).toBe('On acme-store. It was due Fri, 5 Dec 2025.');
    expect(
      dueText({ overdue: [task('Login page', '2025-12-31')], dueToday: [], today: '2026-01-02' })
        .body,
    ).toBe('On acme-store. It was due Wed, 31 Dec 2025.');
  });

  it('counts two or more due today', () => {
    const dueToday = [task('Go live'), task('Cart'), task('Order emails')];
    expect(dueText({ overdue: [], dueToday, today: TODAY })).toEqual({
      title: '3 tasks due today',
      body: 'Due today: Go live, Cart and Order emails.',
    });
  });

  it('counts two or more overdue', () => {
    const overdue = [task('Login page', '2026-12-07'), task('Stock sync', '2026-12-08')];
    expect(dueText({ overdue, dueToday: [], today: TODAY })).toEqual({
      title: '2 tasks overdue',
      body: 'Overdue: Login page and Stock sync.',
    });
  });

  it('says both groups', () => {
    const overdue = [task('Login page', '2026-12-07'), task('Stock sync', '2026-12-08')];
    expect(dueText({ overdue, dueToday: [task('Go live')], today: TODAY })).toEqual({
      title: '2 tasks overdue, 1 due today',
      body: 'Overdue: Login page and Stock sync. Due today: Go live.',
    });
    expect(
      dueText({
        overdue: [task('Login page', '2026-12-07')],
        dueToday: [task('Go live'), task('Cart')],
        today: TODAY,
      }),
    ).toEqual({
      title: '1 task overdue, 2 due today',
      body: 'Overdue: Login page. Due today: Go live and Cart.',
    });
    expect(
      dueText({
        overdue: [task('Login page', '2026-12-07')],
        dueToday: [task('Go live')],
        today: TODAY,
      }),
    ).toEqual({
      title: '1 task overdue, 1 due today',
      body: 'Overdue: Login page. Due today: Go live.',
    });
  });

  it('lists three titles per group, then "and 2 more"', () => {
    const overdue = ['A', 'B', 'C', 'D', 'E'].map((title) => task(title, '2026-12-01'));
    expect(dueText({ overdue, dueToday: [], today: TODAY })).toEqual({
      title: '5 tasks overdue',
      body: 'Overdue: A, B, C and 2 more.',
    });
    const dueToday = ['F', 'G', 'H', 'I'].map((title) => task(title));
    expect(dueText({ overdue, dueToday, today: TODAY }).body).toBe(
      'Overdue: A, B, C and 2 more. Due today: F, G, H and 1 more.',
    );
  });

  it('cuts the title at 200 and the body at 500', () => {
    const long = 'word '.repeat(150).trim();
    const one = dueText({ overdue: [], dueToday: [task(long)], today: TODAY });
    expect(one.title.length).toBeLessThanOrEqual(200);
    expect(one.title.endsWith('…')).toBe(true);
    const many = dueText({
      overdue: [task(long, '2026-12-01'), task(long, '2026-12-02')],
      dueToday: [task(long)],
      today: TODAY,
    });
    expect(many.title).toBe('2 tasks overdue, 1 due today');
    expect(many.body.length).toBeLessThanOrEqual(500);
    expect(many.body.endsWith('…')).toBe(true);
    const project = dueText({
      overdue: [],
      dueToday: [task('Go live', TODAY, long.repeat(4))],
      today: TODAY,
    });
    expect(project.body.length).toBeLessThanOrEqual(500);
  });

  it('never names anything but task titles and project names', () => {
    const text = dueText({
      overdue: [task('Login page', '2026-12-07')],
      dueToday: [],
      today: TODAY,
    });
    expect(Object.keys(text)).toEqual(['title', 'body']);
  });
});

describe('dueLink', () => {
  it('opens Today at the Priority tasks card, or My tasks', () => {
    expect(dueLink('today')).toBe('/today#priority-tasks');
    expect(dueLink('mine')).toBe('/my-tasks');
    expect(DUE_LINKS).toEqual({ today: '/today#priority-tasks', mine: '/my-tasks' });
  });
});
