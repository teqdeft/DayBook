// The view switch keeps the focus on its button (CONTRACT 29, Focus: "a view switch on its
// button"), run with the hookTree helpers (no browser): the TopBar's "Whose tasks" group carries
// `data-mine-views` with Mine then Given by me; focusView puts the focus on the button of a view;
// and the empty state's "Given by me" text button, which goes away with the Mine view, switches
// the view and gives the focus to the TopBar's "Given by me" button (it fell to the body before).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findAll, render, resetHooks, textOf } from '../helpers/hookTree.js';

vi.mock('react', async (original) =>
  (await import('../helpers/hookTree.js')).reactWithHooks(await original()),
);

const page = vi.hoisted(() => ({ calls: [] }));
vi.mock('@/app/(app)/my-tasks/useMineUrl', () => ({
  useMineUrl: () => ({
    view: 'mine',
    tab: 'all',
    group: 'when',
    pending: false,
    busy: false,
    setView: (view) => page.calls.push(['view', view]),
    setTab: () => {},
  }),
}));
vi.mock('@/app/(app)/projects/[id]/TaskUndoProvider', () => ({
  TaskUndoProvider: ({ children }) => children,
}));
vi.mock('@/components/task/TaskWindowProvider', () => ({
  TaskWindowProvider: ({ children }) => children,
}));
vi.mock('@/app/(app)/my-tasks/MyTasksTabs', () => ({
  default: () => null,
  tabId: (tab) => `mt-tab-${tab}`,
}));
vi.mock('@/app/(app)/my-tasks/MyTasksToolbar', () => ({ default: () => null }));
vi.mock('@/app/(app)/my-tasks/MyTasksTable', () => ({ default: () => null }));
vi.mock('@/app/(app)/my-tasks/MyTasksStack', () => ({ default: () => null }));
vi.mock('@/app/(app)/my-tasks/useMineTick', () => ({
  useMineTick: ({ rows, counts }) => ({ rows, counts, stamp: 0 }),
}));
vi.mock('@/lib/motion/animate', () => ({ crossfade: () => {} }));

const { default: MineViewSwitch, focusView } =
  await import('@/app/(app)/my-tasks/MineViewSwitch.jsx');
const { default: MyTasksView } = await import('@/app/(app)/my-tasks/MyTasksView.jsx');

const ZERO = {
  all: 0,
  pending: 0,
  'in-progress': 0,
  blocked: 0,
  'reported-done': 0,
  completed: 0,
};

/** The TopBar's two buttons, as `document` finds them under `[data-mine-views]`. */
function topBar() {
  const buttons = [{ focus: vi.fn() }, { focus: vi.fn() }];
  vi.stubGlobal('document', {
    querySelectorAll: (selector) => (selector === '[data-mine-views] button' ? buttons : []),
  });
  return buttons;
}

beforeEach(() => {
  resetHooks();
  page.calls = [];
});

describe('the view switch', () => {
  it('is the "Whose tasks" group with data-mine-views: Mine, then Given by me', () => {
    const tree = render(MineViewSwitch);
    const [group] = findAll(tree, (props) => props.role === 'group');
    expect(group.props['aria-label']).toBe('Whose tasks');
    expect(group.props['data-mine-views']).toBe('');
    const buttons = findAll(group, (props) => props.type === 'button');
    expect(buttons.map((button) => textOf(button))).toEqual(['Mine', 'Given by me']);
  });

  it("focusView puts the focus on that view's button", () => {
    const buttons = topBar();
    focusView('given');
    expect(buttons[1].focus).toHaveBeenCalledTimes(1);
    focusView('mine');
    expect(buttons[0].focus).toHaveBeenCalledTimes(1);
  });
});

describe('the empty state', () => {
  it('"Given by me" switches the view and gives the focus to the TopBar\'s button', () => {
    const buttons = topBar();
    const mine = {
      view: 'mine',
      rows: [],
      counts: ZERO,
      countsAllProjects: ZERO,
      projects: [],
      projectId: null,
      completedMore: false,
      today: '2026-12-08',
      viewerId: 7,
      state: { period: '30d' },
    };
    const tree = render(MyTasksView, { mine });
    const [given] = findAll(
      tree,
      (props) => props.type === 'button' && textOf({ props }) === 'Given by me',
    );
    given.props.onClick();
    expect(page.calls).toEqual([['view', 'given']]);
    expect(buttons[1].focus).toHaveBeenCalledTimes(1);
    expect(buttons[0].focus).not.toHaveBeenCalled();
  });
});
