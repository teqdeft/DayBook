// The status tabs of My tasks (CONTRACT 29, My tasks page; Look and accessibility; Tests, M): the
// tablist's markup (roles, `aria-selected`, `aria-controls`, the hidden count words, Completed's
// period words, roving `tabIndex`, the pills hidden from screen readers), Left, Right, Home and End
// (around the ends, focus following), and the selected tab brought into view through the
// tablist's own `scrollLeft`, never `scrollIntoView`. Rendered with react-dom/server; the hooks
// stand in for React's in call order so the test runs the effects itself.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const hooks = vi.hoisted(() => ({ states: [], index: 0, effects: [] }));
vi.mock('react', async (original) => ({
  ...(await original()),
  useState(initial) {
    const at = hooks.index++;
    if (!(at in hooks.states))
      hooks.states[at] = typeof initial === 'function' ? initial() : initial;
    return [hooks.states[at], (next) => (hooks.states[at] = next)];
  },
  useRef(initial) {
    const at = hooks.index++;
    if (!(at in hooks.states)) hooks.states[at] = { current: initial };
    return hooks.states[at];
  },
  useEffect: (effect) => hooks.effects.push(effect),
}));

const {
  TABS,
  default: MyTasksTabs,
  scrollToTab,
  tabAfterKey,
  tabId,
} = await import('@/app/(app)/my-tasks/MyTasksTabs.jsx');

const COUNTS = {
  all: 12,
  pending: 5,
  'in-progress': 1,
  blocked: 1,
  'reported-done': 0,
  completed: 4,
};

beforeEach(() => Object.assign(hooks, { states: [], index: 0, effects: [] }));

const draw = (props = {}) =>
  renderToStaticMarkup(
    createElement(MyTasksTabs, {
      tab: 'completed',
      counts: COUNTS,
      period: '30d',
      onPick: () => {},
      ...props,
    }),
  );
const buttons = (html) => [...html.matchAll(/<button[^>]*>.*?<\/button>/g)].map((m) => m[0]);
const text = (html) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();

describe('the tablist', () => {
  it('is a "Task status" tablist of six tabs that control the panel', () => {
    const html = draw();
    expect(html).toContain('role="tablist" aria-label="Task status"');
    const tabs = buttons(html);
    expect(tabs).toHaveLength(6);
    for (const tab of tabs) {
      expect(tab).toContain('role="tab"');
      expect(tab).toContain('aria-controls="mt-panel"');
      expect(tab).toContain('type="button"');
    }
    expect(tabs.map((tab) => /id="([^"]+)"/.exec(tab)[1])).toEqual(TABS.map((t) => tabId(t.key)));
  });

  it('marks the selected tab, the only one in the Tab order', () => {
    const tabs = buttons(draw({ tab: 'blocked' }));
    expect(tabs.map((tab) => /aria-selected="(\w+)"/.exec(tab)[1])).toEqual([
      'false',
      'false',
      'false',
      'true',
      'false',
      'false',
    ]);
    expect(tabs.map((tab) => /tabindex="(-?\d)"/i.exec(tab)[1])).toEqual([
      '-1',
      '-1',
      '-1',
      '0',
      '-1',
      '-1',
    ]);
  });

  it('names each tab with its count; Completed also with the period', () => {
    const names = buttons(draw()).map((tab) =>
      text(tab.replace(/<span[^>]*aria-hidden="true"[^>]*>.*?<\/span><\/span>/g, '')),
    );
    expect(names).toEqual([
      'All, 12 tasks',
      'Pending, 5 tasks',
      'In progress, 1 task',
      'Blocked, 1 task',
      'Reported done, no tasks',
      'Completed, 4 tasks in the last 30 days',
    ]);
    expect(text(buttons(draw({ period: 'all' }))[5])).toContain('Completed, 4 tasks');
    expect(text(buttons(draw({ period: 'all' }))[5])).not.toContain('in the last');
  });

  it('shows the count in a pill hidden from screen readers', () => {
    const tab = buttons(draw())[1];
    expect(tab).toMatch(/<span class="[^"]*" aria-hidden="true"><span>5<\/span><\/span>/);
  });
});

describe('keys', () => {
  it('Left and Right go around the ends; Home and End to the first and last', () => {
    expect(tabAfterKey('ArrowRight', 'all')).toBe('pending');
    expect(tabAfterKey('ArrowRight', 'completed')).toBe('all');
    expect(tabAfterKey('ArrowLeft', 'all')).toBe('completed');
    expect(tabAfterKey('ArrowLeft', 'blocked')).toBe('in-progress');
    expect(tabAfterKey('Home', 'blocked')).toBe('all');
    expect(tabAfterKey('End', 'pending')).toBe('completed');
    expect(tabAfterKey('ArrowDown', 'pending')).toBeNull();
    expect(tabAfterKey('Enter', 'pending')).toBeNull();
  });
});

/** The tablist as the browser lays it out on a phone: 375 px wide, the tabs 110 px apart. */
function fakeList() {
  const byId = Object.fromEntries(
    TABS.map((tab, at) => [
      `#${tabId(tab.key)}`,
      { offsetLeft: 16 + at * 126, offsetWidth: 110, focus: vi.fn(), scrollIntoView: vi.fn() },
    ]),
  );
  return {
    byId,
    scrollLeft: 0,
    clientWidth: 375,
    scrollWidth: 772,
    querySelector: (selector) => byId[selector] ?? null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

/** Calls the component as a function with the list and wrapper refs set, and runs its effects. */
function mount(props) {
  const list = fakeList();
  const wrap = { dataset: { more: '' } };
  hooks.index = 0;
  hooks.states[0] = { current: list };
  hooks.states[1] = { current: wrap };
  const tree = MyTasksTabs({ counts: COUNTS, period: '30d', ...props });
  hooks.effects.splice(0).forEach((effect) => effect());
  const tablist = tree.props.children;
  return { list, wrap, tablist };
}

describe('the selected tab in view', () => {
  it('scrolls as little as it can, with 24 px to spare', () => {
    const list = { scrollLeft: 0, clientWidth: 375 };
    expect(scrollToTab({ offsetLeft: 16, width: 110 }, list)).toBe(0);
    expect(scrollToTab({ offsetLeft: 646, width: 110 }, list)).toBe(405);
    expect(scrollToTab({ offsetLeft: 142, width: 110 }, { ...list, scrollLeft: 405 })).toBe(118);
    expect(scrollToTab({ offsetLeft: 520, width: 110 }, { ...list, scrollLeft: 405 })).toBe(405);
  });

  it("moves the tablist's scrollLeft, never scrollIntoView, and marks the side with more", () => {
    const { list, wrap } = mount({ tab: 'completed', onPick: () => {} });
    expect(list.scrollLeft).toBe(405);
    expect(wrap.dataset.more).toBe('left');
    for (const button of Object.values(list.byId)) expect(button.scrollIntoView).not.toBeCalled();
    expect(list.addEventListener).toBeCalledWith('scroll', expect.any(Function), {
      passive: true,
    });
  });

  it('a key picks the tab at once and moves the focus to it', () => {
    const onPick = vi.fn();
    const { list, tablist } = mount({ tab: 'completed', onPick });
    const event = { key: 'ArrowRight', preventDefault: vi.fn() };
    tablist.props.onKeyDown(event);
    expect(onPick).toBeCalledWith('all');
    expect(event.preventDefault).toBeCalled();
    expect(list.byId['#mt-tab-all'].focus).toBeCalled();
    const other = { key: 'a', preventDefault: vi.fn() };
    tablist.props.onKeyDown(other);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(other.preventDefault).not.toBeCalled();
  });
});
