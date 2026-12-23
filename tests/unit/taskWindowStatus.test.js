// The task window's Status (CONTRACT 29, Task window: the Status control), run with the hookTree
// helpers (no browser): the control per mode and per `canSetWorkStatus` / `workStatusReady`
// (four toggle buttons in a labelled group, or the chip alone, read only); "Done" posts the
// work-status route for every role (never the status route) and its name has no extra words;
// the pressed button carries the check (and the look gives it 600 weight and the strong border);
// a press shows busy on that button and aria-disabled on the others, then forgets the details,
// refreshes the page and toasts ("Status changed to Blocked.", "Reported as done." with who was
// told), or toasts the API's words and goes back; pressing the pressed one does nothing; the
// source lines word for word; "Waiting for the PM or an Admin to complete it."; the hint only
// for the person who isn't a manager and only while not done; the Anyone read-only line;
// Completed with "by you" and with the year outside the current year; after a press the source
// line crossfades (the old one, hidden from screen readers, fades out over the new one; only a
// fade in for a first line; no motion when it reads as before or on load), outliving the details
// reload until its fade ends. The footer's "Mark complete" is in taskWindow.test.js and
// taskReopened.test.js.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Check, LoaderCircle } from 'lucide-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { elementsOf, findAll, render, resetHooks, textOf } from '../helpers/hookTree.js';

vi.mock('react', async (original) =>
  (await import('../helpers/hookTree.js')).reactWithHooks(await original()),
);

const page = vi.hoisted(() => ({ calls: [], toasts: [], answer: null, fail: null }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => page.calls.push(['refresh']) }),
}));
vi.mock('@/components/ToastProvider', () => ({
  useToast: () => (toast) => page.toasts.push(toast),
  useToastSlot: () => null,
}));
vi.mock('@/lib/apiClient', () => ({
  api: {
    post: async (url, body) => {
      page.calls.push(['post', url, body]);
      if (page.fail) throw page.fail;
      return page.answer;
    },
  },
}));
vi.mock('@/components/task/useTaskDetails', () => ({
  forgetTaskDetails: (id) => page.calls.push(['forget', id]),
}));
// My tasks' count crossfade hears a change on `window`; none in node (`page.said` records it).
vi.mock('@/app/(app)/projects/[id]/taskEvents', () => ({
  sayStatusChanged: (id) => page.said?.push(id),
}));

const { default: TaskWindowStatus } = await import('@/components/task/TaskWindowStatus.jsx');
const view = await import('@/components/task/workStatusView.js');

const TODAY = '2026-12-08';
const SIMRAN = { id: 11, name: 'Simran Kaur' };
const WORDS = ['Pending', 'In progress', 'Blocked', 'Done'];

const work = (status, more = {}) => ({
  status,
  source: 'hand',
  on: '2026-12-07',
  byId: 11,
  byName: 'Simran Kaur',
  ...more,
});
const task = (more = {}) => ({
  id: 40,
  status: 'open',
  assignee: SIMRAN,
  canManage: false,
  canSetWorkStatus: true,
  workStatusReady: true,
  workStatus: null,
  done: null,
  ...more,
});
const AS_SIMRAN = { mode: 'today', viewerId: 11 };
const AS_PM = { mode: 'manage', viewerId: 7 };

/** Draws the item again with the hooks as they are (after a press). */
const again = (shown, props) =>
  render(TaskWindowStatus, { task: shown, today: TODAY, ...AS_SIMRAN, ...props });
/** A fresh window. */
const draw = (shown, props) => {
  resetHooks();
  return again(shown, props);
};
const buttons = (tree) => findAll(tree, (props) => props['data-status']);
const pressed = (tree) => buttons(tree).map((button) => button.props['aria-pressed']);
/** Text as a screen reader reads it: an aria-hidden part (the line fading out) left out. */
const heard = (node) => {
  if (Array.isArray(node)) return node.map(heard).join('');
  if (node?.props?.['aria-hidden'] === 'true') return '';
  return node?.props ? heard(node.props.children) : textOf(node);
};
const paragraphs = (tree) => elementsOf(tree).filter((element) => element.type === 'p');
const lines = (tree) => paragraphs(tree).map(heard);
/** The source line's crossfade: the line fading out (or null) and the one fading in. */
const swapOf = (tree) => {
  const [p] = paragraphs(tree);
  if (!/swap/.test(p?.props.className ?? '')) return null;
  const parts = elementsOf(p.props.children);
  const out = parts.find((part) => /lineOut/.test(part.props.className ?? '')) ?? null;
  const into = parts.find((part) => /lineIn/.test(part.props.className ?? ''));
  return { out, into, from: out ? textOf(out) : null, to: textOf(into) };
};
const icons = (node, type) => elementsOf(node).filter((element) => element.type === type);
const press = (tree, word) =>
  buttons(tree)
    .find((button) => textOf(button) === word)
    .props.onClick();
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  Object.assign(page, { calls: [], toasts: [], answer: null, fail: null });
});

describe('the control', () => {
  it('is four toggle buttons in a group named by the Status label, the current one pressed', () => {
    const tree = draw(task({ workStatus: work('in_progress') }));
    expect(findAll(tree, (props) => props.id === 'tw-status-label').map(textOf)).toEqual([
      'Status',
    ]);
    const [group] = findAll(tree, (props) => props.role === 'group');
    expect(group.props['aria-labelledby']).toBe('tw-status-label');
    expect(buttons(tree).map(textOf)).toEqual(WORDS);
    expect(buttons(tree).map((button) => button.props.type)).toEqual(Array(4).fill('button'));
    expect(pressed(tree)).toEqual([false, true, false, false]);
    // The pressed one never relies on its fill: the check, aria-hidden, 14 px at 1.8.
    const [check] = icons(buttons(tree)[1], Check);
    expect(check.props).toMatchObject({ size: 14, strokeWidth: 1.8, 'aria-hidden': 'true' });
    expect(icons(buttons(tree)[0], Check)).toEqual([]);
  });

  it('reads Pending pressed when nothing was said, and Done for Reported done', () => {
    expect(pressed(draw(task()))).toEqual([true, false, false, false]);
    expect(pressed(draw(task({ workStatus: work('done') }), AS_PM))).toEqual([
      false,
      false,
      false,
      true,
    ]);
  });

  it('is the chip alone, read only, when the server says no or before migration 021', () => {
    for (const more of [{ canSetWorkStatus: false }, { workStatusReady: false }]) {
      const tree = draw(task({ ...more, workStatus: work('blocked') }));
      expect(buttons(tree)).toEqual([]);
      expect(findAll(tree, (props) => props.role === 'group')).toEqual([]);
      expect(textOf(tree)).toContain('Blocked');
      expect(lines(tree)[0]).toBe('Set by you on Mon, 7 Dec');
    }
    // Pending as a neutral tag there.
    const pending = draw(task({ canSetWorkStatus: false }), { mode: 'team', viewerId: 7 });
    const tag = findAll(pending, (props) => /neutral/.test(props.className ?? ''));
    expect(tag.map(textOf)).toEqual(['Pending']);
  });

  it('places the control by the server alone: another PM reads it, a manager sets it', () => {
    const team = draw(task({ canSetWorkStatus: false, workStatus: work('in_progress') }), {
      mode: 'team',
      viewerId: 7,
    });
    expect(buttons(team)).toEqual([]);
    const manage = draw(task({ canManage: true, workStatus: work('in_progress') }), AS_PM);
    expect(buttons(manage).map(textOf)).toEqual(WORDS);
  });
});

describe('the lines under it', () => {
  it('writes the source word for word', () => {
    const hand = task({ workStatus: work('blocked') });
    expect(lines(draw(hand, AS_PM))[0]).toBe('Set by Simran Kaur on Mon, 7 Dec');
    expect(lines(draw(hand))[0]).toBe('Set by you on Mon, 7 Dec');
    const report = task({ workStatus: work('in_progress', { source: 'report' }) });
    expect(lines(draw(report, AS_PM))[0]).toBe("From Simran Kaur's report for Mon, 7 Dec");
    expect(lines(draw(report))[0]).toBe('From your report for Mon, 7 Dec');
    const cut = work('in_progress', { source: 'report', on: null, byId: null, byName: null });
    expect(lines(draw(task({ workStatus: cut }), { mode: 'member', viewerId: 12 }))[0]).toBe(
      'From a daily report',
    );
    const old = work('blocked', { on: '2025-12-05' });
    expect(lines(draw(task({ workStatus: old }), AS_PM))[0]).toBe(
      'Set by Simran Kaur on Fri, 5 Dec 2025',
    );
  });

  it('gives the hint to the task person who is not a manager, only while it is not done', () => {
    expect(lines(draw(task()))).toEqual([view.HINT_LINE]);
    expect(view.HINT_LINE).toBe(
      "Pick Done when it's finished. A ticked to-do counts only when you submit your daily report.",
    );
    expect(lines(draw(task({ workStatus: work('blocked') })))).toEqual([
      'Set by you on Mon, 7 Dec',
      view.HINT_LINE,
    ]);
    // Not for a manager, not for someone else, not once it reads Reported done.
    expect(lines(draw(task({ canManage: true }), { mode: 'manage', viewerId: 11 }))).toEqual([]);
    expect(lines(draw(task(), AS_PM))).toEqual([]);
    expect(lines(draw(task({ workStatus: work('done') })))).not.toContain(view.HINT_LINE);
    // `member` and `today` without a viewer id: the task shown is the viewer's own.
    expect(lines(draw(task(), { mode: 'member', viewerId: null }))).toEqual([view.HINT_LINE]);
  });

  it('says it waits for a manager when it reads Reported done and the viewer is not one', () => {
    const reported = task({ workStatus: work('done', { source: 'report' }) });
    expect(lines(draw(reported))).toEqual([
      'From your report for Mon, 7 Dec',
      'Waiting for the PM or an Admin to complete it.',
    ]);
    const team = draw({ ...reported, canSetWorkStatus: false }, { mode: 'team', viewerId: 7 });
    expect(lines(team)).toContain('Waiting for the PM or an Admin to complete it.');
    const manager = draw({ ...reported, canManage: true }, AS_PM);
    expect(lines(manager)).toEqual(["From Simran Kaur's report for Mon, 7 Dec"]);
  });

  it('tells a member that their report sets the status of an Anyone task', () => {
    const anyone = task({ assignee: null, canSetWorkStatus: false });
    for (const mode of ['member', 'today']) {
      expect(lines(draw(anyone, { mode, viewerId: 11 }))).toEqual([
        'For a task for anyone, your daily report sets the status.',
      ]);
    }
    expect(lines(draw(anyone, { mode: 'team', viewerId: 7 }))).toEqual([]);
    expect(lines(draw({ ...anyone, canManage: true }, AS_PM))).toEqual([]);
  });
});

describe('a done task', () => {
  const done = (on, byId = 3) =>
    task({ status: 'done', done: { on, byId, byName: 'Arvind Menon' } });

  it('says Completed in green with its check, and when and by whom', () => {
    const tree = draw(done('2026-12-05'), AS_PM);
    expect(buttons(tree)).toEqual([]);
    const [tag] = findAll(tree, (props) => /green/.test(props.className ?? ''));
    expect(textOf(tag)).toBe('Completed');
    expect(icons(tag, Check)[0].props).toMatchObject({ size: 14, strokeWidth: 2.4 });
    expect(lines(tree)).toEqual(['Sat, 5 Dec by Arvind Menon']);
  });

  it('says "by you", and the year outside the current year', () => {
    expect(lines(draw(done('2026-12-05'), { mode: 'manage', viewerId: 3 }))).toEqual([
      'Sat, 5 Dec by you',
    ]);
    expect(lines(draw(done('2025-12-05'), AS_PM))).toEqual(['Fri, 5 Dec 2025 by Arvind Menon']);
  });
});

describe('a press', () => {
  it.each([
    ['the task person', task(), AS_SIMRAN],
    ['the project PM', task({ canManage: true }), AS_PM],
    ['My tasks', task({ canManage: true }), { mode: 'mine', viewerId: 7 }],
  ])('of Done posts the work-status route for %s, never the status route', async (_, shown, as) => {
    page.answer = {
      data: { id: 40, status: 'open', workStatus: work('done'), changed: true, toldNames: [] },
    };
    const tree = draw(shown, as);
    expect(textOf(buttons(tree)[3])).toBe('Done');
    press(tree, 'Done');
    await settle();
    expect(page.calls).toEqual([
      ['post', '/api/project-tasks/40/work-status', { status: 'done' }],
      ['forget', 40],
      ['refresh'],
    ]);
    expect(page.toasts).toEqual([{ title: 'Reported as done.' }]);
  });

  it('shows busy on the pressed button and makes the others wait, then shows the answer', async () => {
    let answer;
    const waiting = new Promise((resolve) => (answer = resolve));
    page.answer = null;
    const shown = task({ workStatus: work('in_progress') });
    const tree = draw(shown);
    const api = await import('@/lib/apiClient');
    const post = vi.spyOn(api.api, 'post').mockImplementationOnce(async (url, body) => {
      page.calls.push(['post', url, body]);
      await waiting;
      return { data: { workStatus: work('blocked', { on: '2026-12-08' }), toldNames: [] } };
    });
    press(tree, 'Blocked');
    const busy = again(shown);
    expect(pressed(busy)).toEqual([false, false, true, false]);
    expect(buttons(busy).map((button) => button.props['aria-busy'])).toEqual([
      undefined,
      undefined,
      true,
      undefined,
    ]);
    // The others wait (aria-disabled); the pressed one is busy, not disabled.
    expect(buttons(busy).map((button) => button.props['aria-disabled'])).toEqual([
      true,
      true,
      undefined,
      true,
    ]);
    expect(icons(buttons(busy)[2], LoaderCircle)).toHaveLength(1);
    expect(textOf(buttons(busy)[2])).toBe('Blocked');
    // A second press while it waits sends nothing.
    press(busy, 'Pending');
    answer();
    await settle();
    post.mockRestore();
    expect(page.calls.filter(([kind]) => kind === 'post')).toHaveLength(1);
    expect(page.toasts).toEqual([{ title: 'Status changed to Blocked.' }]);
    // The answer shows until the details load again; its source line crossfades in.
    const after = again(shown);
    expect(pressed(after)).toEqual([false, false, true, false]);
    expect(lines(after)[0]).toBe('Set by you on Tue, 8 Dec');
    expect(swapOf(after)).toMatchObject({
      from: 'Set by you on Mon, 7 Dec',
      to: 'Set by you on Tue, 8 Dec',
    });
    // The details loaded again (a new workStatus object): the task's own.
    const reloaded = { ...shown, workStatus: work('blocked', { on: '2026-12-08' }) };
    expect(pressed(again(reloaded))).toEqual([false, false, true, false]);
    expect(lines(again(reloaded))[0]).toBe('Set by you on Tue, 8 Dec');
  });

  it('says the status changed once the server has it (My tasks crossfades the counts)', async () => {
    page.said = [];
    page.answer = { data: { workStatus: work('blocked'), toldNames: [] } };
    press(draw(task()), 'Blocked');
    expect(page.said).toEqual([]);
    await settle();
    expect(page.said).toEqual([40]);
    page.fail = new Error('No connection.');
    press(draw(task({ workStatus: work('blocked') })), 'Pending');
    await settle();
    expect(page.said).toEqual([40]);
    page.said = null;
  });

  it('names who was told when it reports done', async () => {
    page.answer = {
      data: { workStatus: work('done'), toldNames: ['Riya Kapoor', 'Arvind Menon'] },
    };
    press(draw(task()), 'Done');
    await settle();
    expect(page.toasts).toEqual([
      { title: 'Reported as done.', body: 'Riya Kapoor and Arvind Menon get a notification.' },
    ]);
  });

  it('does nothing on the pressed one', async () => {
    press(draw(task({ workStatus: work('blocked') })), 'Blocked');
    await settle();
    expect(page.calls).toEqual([]);
  });

  it("toasts the API's words and goes back when it fails", async () => {
    page.fail = Object.assign(new Error('This needs the latest database update. Ask an Admin.'), {
      code: 'UPDATE_NEEDED',
    });
    const shown = task({ workStatus: work('in_progress') });
    press(draw(shown), 'Done');
    await settle();
    expect(page.toasts).toEqual([
      {
        title: "Couldn't change the status",
        body: 'This needs the latest database update. Ask an Admin.',
        tone: 'error',
      },
    ]);
    expect(page.calls).toEqual([['post', '/api/project-tasks/40/work-status', { status: 'done' }]]);
    expect(pressed(again(shown))).toEqual([false, true, false, false]);
  });
});

describe('the source line after a press', () => {
  /** Presses `word` on `shown` and answers `answer`; the item drawn after the answer. */
  async function pressAndAnswer(shown, as, word, answer) {
    page.answer = { data: { workStatus: answer, toldNames: [] } };
    press(draw(shown, as), word);
    await settle();
    return again(shown, as);
  }

  it('is never moving on load', () => {
    expect(swapOf(draw(task({ workStatus: work('blocked') }), AS_PM))).toBeNull();
  });

  it('crossfades: the old line, hidden from screen readers, fades out over the new one', async () => {
    const shown = task({ canManage: true, workStatus: work('blocked') });
    const after = await pressAndAnswer(
      shown,
      AS_PM,
      'In progress',
      work('in_progress', { on: '2026-12-08', byId: 7, byName: 'Riya Kapoor' }),
    );
    const swap = swapOf(after);
    expect(swap).toMatchObject({
      from: 'Set by Simran Kaur on Mon, 7 Dec',
      to: 'Set by you on Tue, 8 Dec',
    });
    expect(swap.out.props['aria-hidden']).toBe('true');
    expect(swap.into.props['aria-hidden']).toBeUndefined();
    expect(lines(after)).toEqual(['Set by you on Tue, 8 Dec']);
  });

  it('outlives the details reload and ends with its fade', async () => {
    const shown = task({ canManage: true, workStatus: work('blocked') });
    const answer = work('in_progress', { on: '2026-12-08', byId: 7, byName: 'Riya Kapoor' });
    await pressAndAnswer(shown, AS_PM, 'In progress', answer);
    const reloaded = { ...shown, workStatus: { ...answer } };
    const playing = swapOf(again(reloaded, AS_PM));
    expect(playing?.to).toBe('Set by you on Tue, 8 Dec');
    playing.out.props.onAnimationEnd();
    expect(swapOf(again(reloaded, AS_PM))).toBeNull();
    expect(lines(again(reloaded, AS_PM))).toEqual(['Set by you on Tue, 8 Dec']);
  });

  it('only fades a first source line in, and leaves the other lines still', async () => {
    const after = await pressAndAnswer(
      task(),
      AS_SIMRAN,
      'In progress',
      work('in_progress', { on: '2026-12-08' }),
    );
    expect(swapOf(after)).toMatchObject({ out: null, to: 'Set by you on Tue, 8 Dec' });
    expect(lines(after)).toEqual(['Set by you on Tue, 8 Dec', view.HINT_LINE]);
    expect(paragraphs(after)[1].props.className).not.toMatch(/swap|line(In|Out)/);
    // Its fade ends on the line itself (there is nothing fading out).
    swapOf(after).into.props.onAnimationEnd();
    expect(swapOf(again(task(), AS_SIMRAN))).toBeNull();
  });

  it('does not move a line that reads as before', async () => {
    const shown = task({ workStatus: work('blocked', { on: '2026-12-08' }) });
    const after = await pressAndAnswer(
      shown,
      AS_SIMRAN,
      'In progress',
      work('in_progress', { on: '2026-12-08' }),
    );
    expect(lines(after)[0]).toBe('Set by you on Tue, 8 Dec');
    expect(swapOf(after)).toBeNull();
    expect(paragraphs(after)[0].props.className).not.toMatch(/fresh|swap|line(In|Out)/);
  });
});

describe('the words', () => {
  it('builds the toasts', () => {
    expect(view.statusToast('pending')).toEqual({ title: 'Status changed to Pending.' });
    expect(view.statusToast('in_progress')).toEqual({ title: 'Status changed to In progress.' });
    expect(view.statusToast('done', ['Riya Kapoor'])).toEqual({
      title: 'Reported as done.',
      body: 'Riya Kapoor gets a notification.',
    });
    expect(view.toldBody(['A B', 'C D', 'E F'])).toBe('A B, C D and E F get a notification.');
    expect(view.toldBody([])).toBeNull();
    expect(view.STATUS_BUTTONS).toEqual([
      { status: 'pending', word: 'Pending' },
      { status: 'in_progress', word: 'In progress' },
      { status: 'blocked', word: 'Blocked' },
      { status: 'done', word: 'Done' },
    ]);
  });

  it('names who the blocked notice reached (CONTRACT 30)', () => {
    expect(view.statusToast('blocked', ['Riya Kapoor'])).toEqual({
      title: 'Status changed to Blocked.',
      body: 'Riya Kapoor gets a notification.',
    });
    expect(view.statusToast('blocked', ['Riya Kapoor', 'Arvind Menon'])).toEqual({
      title: 'Status changed to Blocked.',
      body: 'Riya Kapoor and Arvind Menon get a notification.',
    });
    expect(view.statusToast('blocked', [])).toEqual({ title: 'Status changed to Blocked.' });
    expect(view.statusToast('blocked')).toEqual({ title: 'Status changed to Blocked.' });
    expect(view.statusToast('in_progress', ['Riya Kapoor'])).toEqual({
      title: 'Status changed to In progress.',
    });
    expect(view.statusToast('pending', ['Riya Kapoor'])).toEqual({
      title: 'Status changed to Pending.',
    });
  });
});

describe('the look', () => {
  const css = readFileSync(
    path.resolve('src/components/task/TaskWindowStatus.module.css'),
    'utf8',
  ).replace(/\/\*[\s\S]*?\*\//g, '');
  const block = (selector) => {
    const at = css.indexOf(`${selector} {`);
    return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
  };

  it('is a 2 by 2 grid of 36 px buttons, radius 10, 13 px 500; 44 px on a phone', () => {
    expect(block('.group')).toMatch(/grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\);/);
    expect(block('.group')).toContain('gap: 6px;');
    const button = block('.button');
    expect(button).toContain('height: 36px;');
    expect(button).toContain('border: 1px solid var(--line);');
    expect(button).toContain('border-radius: var(--radius-control);');
    expect(button).toContain('font-size: var(--text-small);');
    expect(button).toContain('font-weight: 500;');
    const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
    expect(phone).toMatch(/\.button \{\s*height: 44px;/);
  });

  it('gives the pressed one 600 weight and a 1.5 px border in its strong colour', () => {
    expect(block(".button[aria-pressed='true']")).toMatch(/border-width: 1.5px;[\s\S]*600/);
    const strong = {
      pending: 'var(--ink-2)',
      in_progress: 'var(--primary)',
      blocked: 'var(--red)',
      done: 'var(--marigold)',
    };
    for (const [status, colour] of Object.entries(strong)) {
      expect(block(`.button[data-status='${status}'][aria-pressed='true']`)).toContain(
        `border-color: ${colour};`,
      );
    }
  });

  it('animates only the press colours, the fade and the spinner, through the tokens', () => {
    expect(block('.button')).toMatch(
      /transition:\s*background-color var\(--dur-press\) var\(--ease-press\),\s*border-color var\(--dur-press\) var\(--ease-press\),\s*color var\(--dur-press\) var\(--ease-press\);/,
    );
    // The source line's crossfade: opacity only, the old line laid over the new one.
    expect(block('.lineIn')).toContain(
      'animation: line-in var(--dur-tag) var(--ease-out) backwards;',
    );
    expect(block('.lineOut')).toContain(
      'animation: line-out var(--dur-tag) var(--ease-out) forwards;',
    );
    expect(block('.lineOut')).toContain('position: absolute;');
    expect(block('p.swap')).toContain('position: relative;');
    for (const name of ['line-in', 'line-out']) {
      expect(block(`@keyframes ${name}`)).toMatch(/opacity: 0;/);
      expect(block(`@keyframes ${name}`)).not.toMatch(/height|width|margin|top|transform/);
    }
    // The spinner is BusyButton's (its own reduce block); none of its own here.
    expect(css).not.toContain('infinite');
    expect(css).not.toContain('@keyframes spin');
    const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduce).toMatch(/\.button \{\s*transition: none;/);
  });
});
