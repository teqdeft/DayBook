// "Marked done." and its Undo (CONTRACT 29, TaskUndoProvider and TaskCheck), run with the hookTree
// helpers as taskReopened.test.js (no browser): an untick while the task's toast shows is that
// toast's Undo, `{ status: 'open', undo: true }`, and closes the toast (the box holds unticked
// until the answer); an untick after the toast ended, of another task, or outside a provider is a
// Reopen, `{ status: 'open' }`; `offer` takes the title ("Marked complete.") and the body, with the
// provider's `undoBody` when `offer` gives none (none on the board); `useTaskUndo()` still answers
// `offer`; a refused Undo toasts "Couldn't reopen the task" and unticks nothing. An untick while
// the tick is still saving is never dropped (CONTRACT 29, Motion, Holds): the box and the motion
// take it at once, and once the tick has its answer its Undo follows, with no toast; nothing more
// when the tick failed. The motion hears whether an untick is the Undo (`undo`), and a Reopen's
// `saved` gives the server's answer (My tasks places it by its workStatus); a keyboard Undo tells
// TASK_REOPENED where it put the focus, so My tasks can give it to the box once the row is back.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { findAll, render, resetHooks } from '../helpers/hookTree.js';

const page = vi.hoisted(() => ({
  calls: [],
  toasts: [],
  fail: null,
  gate: null,
  answer: null,
  running: 0,
  contexts: new Map(),
}));

vi.mock('react', async (original) => {
  const actual = await original();
  const react = (await import('../helpers/hookTree.js')).reactWithHooks(actual);
  return {
    ...react,
    // The page's providers, as the test hands them over (`page.contexts`).
    useContext: (context) =>
      page.contexts.has(context) ? page.contexts.get(context) : context._currentValue,
    // The box's shown state: the new value until the transition is over, then `done` again.
    // Busy while an async transition runs, as React's isPending.
    useTransition() {
      const start = (fn) => {
        const out = fn();
        if (!out?.then) return;
        page.running += 1;
        out.then(() => (page.running -= 1));
      };
      return [page.running > 0, start];
    },
    useOptimistic(value) {
      const [shown, setShown] = react.useState({ on: false });
      return [shown.on ? shown.value : value, (next) => setShown({ on: true, value: next })];
    },
  };
});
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
      const gate = page.gate;
      page.gate = null;
      if (gate) {
        const error = await gate;
        if (error) throw error;
      } else if (page.fail) throw page.fail;
      return { data: page.answer ?? {} };
    },
  },
}));
vi.mock('@/app/(app)/projects/[id]/taskEvents', () => ({
  sayReopened: (taskId, { focus = null } = {}) => {
    page.calls.push(['reopened', taskId]);
    page.focus = focus;
  },
}));
vi.mock('@/components/task/useTaskDetails', () => ({
  forgetTaskDetails: (taskId) => page.calls.push(['forget', taskId]),
}));
vi.mock('@/app/(app)/projects/[id]/tickFocus', () => ({ placeAfterTick: () => null }));
vi.mock('@/app/(app)/projects/[id]/UndoToast', () => ({ default: 'undo-toast' }));

const undo = await import('@/app/(app)/projects/[id]/TaskUndoProvider.jsx');
const { default: TaskCheck } = await import('@/app/(app)/projects/[id]/TaskCheck.jsx');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The next request waits for its answer: call the result (with an error to refuse it). */
function holdNextPost() {
  let answer;
  page.gate = new Promise((resolve) => (answer = resolve));
  return (error = null) => answer(error);
}

/** The page: the provider (unless `withProvider` is false) and the box of task #8 under it. */
function Page({ undoBody, withProvider = true, done = false, onChange }) {
  const box = createElement(TaskCheck, { taskId: 8, title: 'Go live', done, onChange });
  return withProvider ? createElement(undo.TaskUndoProvider, { undoBody }, box) : box;
}

/**
 * Draws the page twice, so the box reads what the provider gives now (the test's useContext
 * reads the values the provider's elements carried in the draw before).
 */
function mount(props = {}) {
  let shown = { ...props };
  const once = () => {
    const tree = render(Page, shown);
    page.contexts.clear();
    for (const element of findAll(tree, (one) => typeof one.value === 'function')) {
      page.contexts.set(element.type._context ?? element.type, element.props.value);
    }
    return tree;
  };
  return (more = {}) => {
    shown = { ...shown, ...more };
    once();
    return once();
  };
}
const toastOf = (tree) => findAll(tree, (props) => 'pending' in props)[0]?.props.pending ?? null;
const input = (tree) => findAll(tree, (props) => props.type === 'checkbox')[0];
const change = (tree, checked) =>
  input(tree).props.onChange({ target: { checked }, nativeEvent: { detail: 1 } });

beforeEach(() => {
  resetHooks();
  Object.assign(page, {
    calls: [],
    toasts: [],
    fail: null,
    gate: null,
    answer: null,
    running: 0,
    focus: undefined,
  });
  page.contexts.clear();
});

describe('the toast', () => {
  it('is offered by useTaskUndo, "Marked done." with the provider body, or the title given', () => {
    const draw = mount({ undoBody: 'Find it in the Completed tab.', done: true });
    draw();
    const offer = undo.useTaskUndo();
    expect(typeof offer).toBe('function');
    offer({ taskId: 8 });
    expect(toastOf(draw())).toMatchObject({
      taskId: 8,
      title: 'Marked done.',
      body: 'Find it in the Completed tab.',
    });
    undo.useTaskUndo()({ taskId: 8, title: 'Marked complete.' });
    expect(toastOf(draw())).toMatchObject({
      title: 'Marked complete.',
      body: 'Find it in the Completed tab.',
    });
    undo.useTaskUndo()({ taskId: 8, body: 'Find it in My tasks, in the Completed tab.' });
    expect(toastOf(draw()).body).toBe('Find it in My tasks, in the Completed tab.');
  });

  it('has no body on the board (no undoBody)', () => {
    const draw = mount();
    draw();
    undo.useTaskUndo()({ taskId: 8 });
    expect(toastOf(draw())).toMatchObject({ title: 'Marked done.', body: null });
  });

  it("answers false for another task's untick, and without a toast", () => {
    const draw = mount();
    draw();
    expect(undo.usePendingUndo()(8)).toBe(false);
    undo.useTaskUndo()({ taskId: 8 });
    draw();
    expect(undo.usePendingUndo()(9)).toBe(false);
    expect(page.calls).toEqual([]);
  });
});

describe('the box', () => {
  it('marks done and offers the Undo', async () => {
    const draw = mount();
    change(draw(), true);
    await settle();
    expect(page.calls).toEqual([
      ['post', '/api/project-tasks/8/status', { status: 'done' }],
      ['refresh'],
    ]);
    expect(toastOf(draw())).toMatchObject({ taskId: 8, title: 'Marked done.' });
  });

  it("is the toast's Undo when unticked while it shows: undo: true, and the toast closes", async () => {
    const saved = [];
    const onChange = (next, promise) => promise.then((ok) => saved.push([next, ok]));
    const draw = mount({ undoBody: 'Find it in the Completed tab.', done: true, onChange });
    draw();
    undo.useTaskUndo()({ taskId: 8 });
    const ticked = draw();
    expect(toastOf(ticked)).toMatchObject({ taskId: 8 });
    expect(input(ticked).props.checked).toBe(true);
    change(ticked, false);
    // Unticked at once and the toast gone, before the answer; the motion hears once it is saved.
    const now = draw();
    expect(input(now).props.checked).toBe(false);
    expect(toastOf(now)).toBeNull();
    expect(saved).toEqual([]);
    await settle();
    expect(page.calls).toEqual([
      ['post', '/api/project-tasks/8/status', { status: 'open', undo: true }],
      ['reopened', 8],
      ['forget', 8],
      ['refresh'],
    ]);
    expect(saved).toEqual([[false, true]]);
  });

  it('is a Reopen after the toast ended', async () => {
    const draw = mount({ done: true });
    draw();
    undo.useTaskUndo()({ taskId: 8 });
    findAll(draw(), (props) => 'pending' in props)[0].props.onEnd();
    const ended = draw();
    expect(toastOf(ended)).toBeNull();
    change(ended, false);
    await settle();
    expect(page.calls).toEqual([
      ['post', '/api/project-tasks/8/status', { status: 'open' }],
      ['refresh'],
    ]);
  });

  it("is a Reopen while another task's toast shows, and outside a provider", async () => {
    const draw = mount({ done: true });
    draw();
    undo.useTaskUndo()({ taskId: 9 });
    change(draw(), false);
    await settle();
    expect(page.calls[0]).toEqual(['post', '/api/project-tasks/8/status', { status: 'open' }]);
    expect(toastOf(draw())).toMatchObject({ taskId: 9 });

    resetHooks();
    page.calls = [];
    const alone = mount({ done: true, withProvider: false });
    change(alone(), false);
    await settle();
    expect(page.calls[0]).toEqual(['post', '/api/project-tasks/8/status', { status: 'open' }]);
  });

  it('toasts that it could not reopen the task when the Undo is refused, and tells the motion', async () => {
    const saved = [];
    const onChange = (next, promise) => promise.then((ok) => saved.push(ok));
    const draw = mount({ done: true, onChange });
    draw();
    undo.useTaskUndo()({ taskId: 8 });
    page.fail = new Error('No connection.');
    change(draw(), false);
    await settle();
    expect(page.toasts).toEqual([
      { title: "Couldn't reopen the task", body: 'No connection.', tone: 'error' },
    ]);
    expect(saved).toEqual([false]);
    expect(page.calls.filter(([kind]) => kind === 'reopened')).toEqual([]);
  });
});

describe('what the motion hears', () => {
  /** Each change: its state, whether it is the Undo, and what `saved` resolved to. */
  function listen() {
    const heard = [];
    const onChange = (next, promise, { undo }) =>
      promise.then((ok) => heard.push([next, undo, ok]));
    return { heard, onChange };
  }

  it("a Reopen: undo false, and saved gives the server's answer", async () => {
    const { heard, onChange } = listen();
    page.answer = { id: 8, status: 'open', workStatus: { status: 'in_progress', source: 'hand' } };
    const draw = mount({ done: true, onChange });
    change(draw(), false);
    await settle();
    expect(heard).toEqual([[false, false, page.answer]]);
  });

  it("the toast's Undo: undo true; a tick: undo false and saved true", async () => {
    const { heard, onChange } = listen();
    page.answer = { id: 8, status: 'done', workStatus: null };
    const draw = mount({ onChange });
    change(draw(), true);
    await settle();
    change(draw(), false);
    await settle();
    expect(heard).toEqual([
      [true, false, true],
      [false, true, true],
    ]);
  });

  it('a keyboard Undo tells TASK_REOPENED where it put the focus; a click tells nothing', async () => {
    const draw = mount({ done: true });
    draw();
    const place = { focus: vi.fn(), getAttribute: () => '-1' };
    undo.useTaskUndo()({ taskId: 8, keyboard: true, origin: null, place: () => place });
    await findAll(draw(), (props) => 'pending' in props)[0].props.onUndo();
    expect(place.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(page.focus).toBe(place);
    undo.useTaskUndo()({ taskId: 8, origin: null, place: () => place });
    await findAll(draw(), (props) => 'pending' in props)[0].props.onUndo();
    expect(page.focus).toBeNull();
  });
});

describe('an untick while the tick is still saving', () => {
  /** The motion's view: what it heard at once, and each change's answer. */
  function motion() {
    const heard = [];
    const saved = [];
    const onChange = (next, promise) => {
      heard.push(next);
      promise.then((ok) => saved.push([next, ok]));
    };
    return { heard, saved, onChange };
  }

  it('is never dropped: unticked at once, then the Undo after the answer, with no toast', async () => {
    const { heard, saved, onChange } = motion();
    const draw = mount({ undoBody: 'Find it in the Completed tab.', onChange });
    const answer = holdNextPost();
    change(draw(), true);
    const saving = draw();
    expect(input(saving).props.checked).toBe(true);
    expect(input(saving).props['aria-busy']).toBe(true);
    change(saving, false);
    // The box and the motion take it at once; nothing more is sent before the answer.
    expect(input(draw()).props.checked).toBe(false);
    expect(heard).toEqual([true, false]);
    expect(page.calls).toEqual([['post', '/api/project-tasks/8/status', { status: 'done' }]]);
    answer();
    await settle();
    expect(page.calls).toEqual([
      ['post', '/api/project-tasks/8/status', { status: 'done' }],
      ['post', '/api/project-tasks/8/status', { status: 'open', undo: true }],
      ['reopened', 8],
      ['forget', 8],
      ['refresh'],
    ]);
    expect(toastOf(draw())).toBeNull();
    expect(page.toasts).toEqual([]);
    expect(saved).toEqual([
      [true, true],
      [false, true],
    ]);
  });

  it('sends nothing more when the tick failed: the task stayed open', async () => {
    const { saved, onChange } = motion();
    const draw = mount({ onChange });
    const answer = holdNextPost();
    change(draw(), true);
    change(draw(), false);
    answer(new Error('No connection.'));
    await settle();
    expect(page.calls).toEqual([['post', '/api/project-tasks/8/status', { status: 'done' }]]);
    expect(page.toasts).toEqual([
      { title: "Couldn't change the task", body: 'No connection.', tone: 'error' },
    ]);
    expect(saved).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  it('toasts that it could not reopen the task when the Undo is refused, and refreshes', async () => {
    const { saved, onChange } = motion();
    const draw = mount({ onChange });
    const answer = holdNextPost();
    change(draw(), true);
    change(draw(), false);
    page.fail = new Error('No connection.');
    answer();
    await settle();
    expect(page.calls).toEqual([
      ['post', '/api/project-tasks/8/status', { status: 'done' }],
      ['post', '/api/project-tasks/8/status', { status: 'open', undo: true }],
      ['refresh'],
    ]);
    expect(page.toasts).toEqual([
      { title: "Couldn't reopen the task", body: 'No connection.', tone: 'error' },
    ]);
    expect(saved).toEqual([
      [true, true],
      [false, false],
    ]);
  });

  it('still drops a second tick while a request runs', async () => {
    const draw = mount({ done: true });
    const answer = holdNextPost();
    change(draw(), false);
    change(draw(), true);
    answer();
    await settle();
    expect(page.calls).toEqual([
      ['post', '/api/project-tasks/8/status', { status: 'open' }],
      ['refresh'],
    ]);
  });
});
