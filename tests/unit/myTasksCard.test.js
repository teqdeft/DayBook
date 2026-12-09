// My tasks drawn (CONTRACT 29, My tasks page; Home cards; Every message; Tests, M), rendered with
// react-dom/server. The home card: "My tasks" and "8 open", the first 6 open rows under their group
// headings with their chips (In progress, Blocked, Reported done; nothing for Pending), "2 more"
// and "See all my tasks (8)", ticks only for a manager of the task's project, the empty sentence,
// and the "Reported done (2)" link to Given by me (its name, nothing at 0). The page: the status
// tabs with counts, the toolbar (Group by When | Project | Status, the project select, the search,
// "Completed" and its period), the table's columns per view and tab, the completed line and
// Reopen, Given by me's person, "Simran says it is done" and Mark complete, the empty states, the
// 200 cut and the live region (a chosen project's empty tab says "No tasks match." only when
// another project has rows there); both give the task window the viewer.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  usePathname: () => '/my-tasks',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }) => createElement('a', { href, ...rest }, children),
}));
vi.mock('@/components/ToastProvider', () => ({
  useToast: () => () => {},
  useToastSlot: () => null,
}));

const windows = vi.hoisted(() => []);
vi.mock('@/components/task/TaskWindowProvider', async (original) => {
  const real = await original();
  return {
    ...real,
    TaskWindowProvider: (props) => {
      windows.push(props);
      return createElement(real.TaskWindowProvider, props);
    },
  };
});

const { default: MyTasksCard, REPORTED_DONE_HREF } =
  await import('@/app/(app)/my-tasks/MyTasksCard.jsx');
const { default: MyTasksView } = await import('@/app/(app)/my-tasks/MyTasksView.jsx');
const { default: MineUrlProvider } = await import('@/app/(app)/my-tasks/MineUrlProvider.jsx');

const TODAY = '2026-12-08'; // a Tuesday: the week runs to Sunday 13 December
const VIEWER = 7;
const ACME = { id: 12, name: 'acme-store', color: 'green', status: 'active' };
const TOOL = { id: 4, name: 'internal-tool', color: 'violet', status: 'active' };
const SEO = { id: 9, name: 'acme-seo', color: 'violet', status: 'on_hold' };
const SIMRAN = { id: 21, name: 'Simran Kaur', initials: 'SK', avatarUrl: null };

const said = (status, byId = 21) => ({
  status,
  source: 'hand',
  on: '2026-12-07',
  byId,
  byName: byId === VIEWER ? 'Priya Shah' : 'Simran Kaur',
});
const task = (id, title, dueDate, extra = {}) => ({
  id,
  title,
  status: 'open',
  priority: 'p2',
  phase: 'testing',
  dueDate,
  project: ACME,
  canManage: true,
  assignee: SIMRAN,
  workStatus: null,
  done: null,
  fileCount: 0,
  ...extra,
});

const OPEN = [
  task(34, 'Get the payment gateway keys', '2026-12-02', {
    priority: 'p1',
    phase: 'development',
    workStatus: said('blocked'),
  }),
  task(61, 'Check the homepage text', TODAY, { canManage: false, workStatus: said('in_progress') }),
  task(37, 'Write the test plan', '2026-12-10', { fileCount: 2, workStatus: said('done') }),
  task(39, 'Acme testing round', '2026-12-17'),
  task(64, 'Read the SEO audit', '2026-12-17', { project: SEO, priority: 'p3' }),
  task(72, 'HR tries the leave form', '2026-12-21', { project: TOOL }),
  task(75, 'Release to the whole company', '2026-12-25', { project: TOOL }),
  task(77, 'Plan the January support rota', null, { project: TOOL, phase: null, assignee: null }),
];
const DONE = [
  task(52, 'Send the invoice', '2026-12-04', {
    status: 'done',
    done: { on: '2026-12-05', byId: 30, byName: 'Arvind Rao' },
  }),
];

/** A row the viewer has just ticked done, as useMineTick draws it in its place for 600 ms. */
const held = (row) => ({
  ...row,
  status: 'done',
  workStatus: null,
  done: { on: TODAY, byId: VIEWER, byName: null },
  chipFrom: row,
  place: row,
});

const text = (html) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const labels = (html) => [...html.matchAll(/aria-label="([^"]*)"/g)].map((match) => match[1]);
const titles = (html) =>
  [...html.matchAll(/data-mine-title="[^"]*"[^>]*>([^<]*)</g)].map((match) => match[1]);

const card = (tasks = OPEN, reportedDone = 0) =>
  renderToStaticMarkup(
    createElement(MyTasksCard, {
      mine: { tasks, total: tasks.length, reportedDone, today: TODAY, viewerId: VIEWER },
    }),
  );

const COUNTS = {
  all: 9,
  pending: 5,
  'in-progress': 1,
  blocked: 1,
  'reported-done': 1,
  completed: 1,
};

/** The page under its provider, as page.js draws it from loadMyTasks' answer. */
function page({ view = 'mine', tab = 'all', period = '30d', rows, counts, ...rest } = {}) {
  const state = { view, tab, period, group: 'when', projectId: null, taskId: null, dropped: [] };
  const mine = {
    view,
    rows: rows ?? [...OPEN, ...DONE],
    counts: counts ?? COUNTS,
    projects: [ACME, SEO, TOOL],
    completedMore: false,
    openCapped: false,
    workStatusReady: true,
    projectId: null,
    fileCounts: { 37: 2 },
    today: TODAY,
    viewerId: VIEWER,
    state,
    ...rest,
  };
  return renderToStaticMarkup(
    createElement(MineUrlProvider, { state }, createElement(MyTasksView, { mine })),
  );
}
const tableHead = (html) => text(html.slice(html.indexOf('<thead>'), html.indexOf('</thead>')));

describe('the home card', () => {
  it('says "My tasks" and "8 open" with its sub line', () => {
    const words = text(card());
    expect(words).toContain('My tasks 8 open');
    expect(words).toContain('Tasks you took or were given, on all your projects');
  });

  it('lists the first 6 open rows by date under their group headings', () => {
    const html = card();
    expect(titles(html)).toEqual([
      'Get the payment gateway keys',
      'Check the homepage text',
      'Write the test plan',
      'Acme testing round',
      'Read the SEO audit',
      'HR tries the leave form',
    ]);
    const words = text(html);
    for (const heading of ['Overdue 1', 'Today 1', 'This week 1', 'Later 4']) {
      expect(words).toContain(heading);
    }
    expect(words).not.toContain('No date');
    expect(html).toMatch(/class="[^"]*red[^"]*" data-flip="mine-group:overdue"/);
  });

  it('draws the chips on rows: In progress, Blocked, Reported done, nothing for Pending', () => {
    const html = card();
    const row = (id) => {
      const start = html.indexOf(`data-flip="mine:${id}"`);
      return text(html.slice(start, html.indexOf('</li>', start)));
    };
    expect(row(34)).toContain('Get the payment gateway keys Blocked');
    expect(row(61)).toContain('Check the homepage text In progress');
    expect(row(37)).toContain('Write the test plan Reported done');
    expect(row(39)).not.toMatch(/Pending|In progress|Blocked|Reported done/);
  });

  it('ends with "2 more" and "See all my tasks (8)"', () => {
    const html = card();
    expect(text(html)).toContain('2 more');
    expect(html).toContain('href="/my-tasks"');
    expect(text(html)).toContain('See all my tasks (8)');
    expect(text(card(OPEN.slice(0, 3)))).not.toMatch(/\d more/);
  });

  it('marks only a row just ticked here as ticking (its check draws), never one on load', () => {
    const html = card([held(OPEN[0]), ...OPEN.slice(1)]);
    expect(html).toMatch(/data-flip="mine:34" data-ticking=""/);
    expect(html.match(/data-ticking/g)).toHaveLength(1);
    expect(card()).not.toContain('data-ticking');
  });

  it('ticks only tasks of projects the viewer manages', () => {
    const ticks = labels(card()).filter((label) => label.startsWith('Done: '));
    expect(ticks).toHaveLength(5);
    expect(ticks).not.toContain('Done: Check the homepage text');
  });

  it('links "Reported done (2)" to Given by me\'s Reported done tab', () => {
    const html = card(OPEN, 2);
    expect(REPORTED_DONE_HREF).toBe('/my-tasks?view=given&tab=reported-done');
    const link = /<a href="([^"]+)"[^>]*>(.*?)<\/a>/.exec(
      html.slice(html.indexOf('Reported done (2)') - 300),
    );
    expect(link[1].replace(/&amp;/g, '&')).toBe(REPORTED_DONE_HREF);
    expect(text(link[2])).toBe('Reported done (2) , tasks you gave');
    expect(link[2]).toMatch(/<span[^>]*aria-hidden="true"[^>]*><\/span>Reported done \(2\)/);
  });

  it('has no link at 0, and says the empty sentence with no list and no foot', () => {
    expect(card(OPEN, 0)).not.toContain('Reported done (');
    const html = card([], 0);
    expect(text(html)).toContain('No tasks for you. Use Assign to me on any task to see it here.');
    expect(html).not.toContain('See all my tasks');
    expect(html).not.toContain('data-mine-list');
    expect(text(card([], 3))).toContain('Reported done (3)');
  });
});

describe('the page', () => {
  it('has the status tabs with their counts, the panel tied to the selected one', () => {
    const html = page({ tab: 'blocked' });
    expect(html).toContain('role="tablist" aria-label="Task status"');
    expect(text(html)).toContain('Pending , 5 tasks 5');
    expect(text(html)).toContain('Completed , 1 task in the last 30 days 1');
    expect(html).toMatch(/<section[^>]*id="mt-panel"[^>]*role="tabpanel"/);
    expect(html).toMatch(/id="mt-panel" role="tabpanel" aria-labelledby="mt-tab-blocked"/);
  });

  it('has the toolbar: Group by, the project select, the search and the period', () => {
    const html = page();
    expect(text(html)).toContain('Group by When Project Status');
    expect(html).toMatch(/aria-pressed="true"[^>]*>When</);
    const options = [...html.matchAll(/<option value="([^"]+)"[^>]*>([^<]+)</g)].map((m) => m[2]);
    expect(options).toEqual([
      'All projects',
      'acme-seo (On hold)',
      'acme-store',
      'internal-tool',
      'Last 7 days',
      'Last 30 days',
      'Last 90 days',
      'All time',
    ]);
    expect(html).toContain('placeholder="Search my tasks"');
    expect(page({ view: 'given' })).toContain('placeholder="Search tasks you gave"');
    expect(html).toMatch(/<label[^>]*>Completed<\/label>/);
    expect(page({ tab: 'pending' })).toMatch(/data-off=""[^>]*inert=""/);
  });

  it('draws Mine as "My tasks" with its columns; Actions on All and Completed only', () => {
    const html = page();
    expect(html).toMatch(/<table[^>]*aria-label="My tasks"[^>]*tabindex="-1"/);
    expect(tableHead(html)).toBe('Done # Task Status Project Phase Due Priority Files Actions');
    expect(tableHead(page({ tab: 'pending' }))).toBe(
      'Done # Task Status Project Phase Due Priority Files',
    );
    expect(text(html)).toContain('#34 Get the payment gateway keys');
    expect(text(html)).toContain('Completed 1');
  });

  it('reads each group heading as "Overdue 1": a space before its count, in both lists', () => {
    const html = page();
    const words = (pattern) =>
      [...html.matchAll(pattern)].map((match) => match[1].replace(/<[^>]+>/g, ''));
    const heads = ['Overdue 1', 'Today 1', 'This week 1', 'Later 4', 'No date 1', 'Completed 1'];
    expect(words(/<th scope="rowgroup"[^>]*>(.*?)<\/th>/g)).toEqual(heads);
    expect(words(/<h3[^>]*>(.*?)<\/h3>/g)).toEqual(heads);
  });

  it('marks a row just ticked here as ticking in the table and the stacked list', () => {
    const html = page({ rows: [held(OPEN[0]), ...OPEN.slice(1), ...DONE] });
    expect(html.match(/data-flip="mine:34" data-ticking=""/g)).toHaveLength(2);
    expect(html.match(/data-ticking/g)).toHaveLength(2); // never #52, completed before
    expect(page()).not.toContain('data-ticking');
  });

  it('draws a completed row with "Completed 5 Dec by Arvind" and Reopen', () => {
    const html = page();
    expect(text(html)).toContain('Send the invoice Completed 5 Dec by Arvind');
    expect(labels(html)).toContain('Reopen Send the invoice');
    expect(html).toContain('data-mine-action="reopen"');
  });

  it('draws Given by me: the person, "Simran says it is done" and Mark complete', () => {
    const html = page({ view: 'given' });
    expect(html).toMatch(/<table[^>]*aria-label="Tasks you gave"/);
    expect(tableHead(html)).toBe('# Task Status Person Project Phase Due Priority Files Actions');
    expect(text(html)).toContain('Write the test plan Simran says it is done · Mon, 7 Dec');
    expect(labels(html)).toContain('Mark Write the test plan complete');
    expect(text(html)).toContain('Anyone');
    expect(labels(html).filter((label) => label.startsWith('Done: '))).toEqual([]);
  });

  it('says "You say it is done" for the viewer\'s own statement', () => {
    const rows = [task(37, 'Write the test plan', TODAY, { workStatus: said('done', VIEWER) })];
    expect(text(page({ view: 'given', rows }))).toContain(
      'Write the test plan You say it is done · Mon, 7 Dec',
    );
  });

  it('says the empty states, never "No tasks match." on first draw', () => {
    const none = { rows: [], counts: { ...COUNTS, all: 0, pending: 0, completed: 0 } };
    const all = text(page({ ...none, period: 'all' }));
    expect(all).toContain('No tasks for you. Use Assign to me on any task to see it here.');
    expect(all).not.toContain('No tasks match.');
    const month = page({ ...none });
    expect(text(month)).toContain('Nothing open, and nothing completed in the last 30 days.');
    expect(text(month)).toContain(
      'Use Assign to me on any task to see it here. Tasks you gave are under Given by me .',
    );
    expect(month).toMatch(/<button type="button"[^>]*>Given by me<\/button>/);
    expect(month).not.toContain('<table');
    expect(text(page({ tab: 'blocked', rows: OPEN.slice(3) }))).toContain('Nothing blocked.');
    expect(text(page({ view: 'given', tab: 'reported-done', rows: [] }))).toContain(
      'Nothing to complete. When someone says a task is done, it shows here.',
    );
  });

  it("says a chosen project's empty tab in its own words unless another project has rows", () => {
    const zero = { all: 0, pending: 0, 'in-progress': 0, blocked: 0, 'reported-done': 0 };
    const none = { rows: [], counts: { ...zero, completed: 0 }, projectId: ACME.id };
    const nowhere = { ...none, countsAllProjects: { ...zero, completed: 0 } };
    expect(text(page({ ...nowhere, tab: 'blocked', period: '7d' }))).toContain('Nothing blocked.');
    const all = text(page({ ...nowhere, period: '7d' }));
    expect(all).toContain('Nothing open, and nothing completed in the last 7 days.');
    expect(all).not.toContain('No tasks match.');
    expect(text(page({ ...nowhere, view: 'given', tab: 'reported-done' }))).toContain(
      'Nothing to complete.',
    );
    const elsewhere = { ...none, countsAllProjects: { ...zero, blocked: 2, completed: 4 } };
    expect(text(page({ ...elsewhere, tab: 'blocked' }))).toContain('No tasks match.');
    expect(text(page({ ...elsewhere, tab: 'completed' }))).toContain('No tasks match.');
    expect(text(page({ ...elsewhere, tab: 'pending' }))).toContain('Nothing pending.');
  });

  it('says "Showing the first 200 tasks." when the period has more completed tasks', () => {
    expect(text(page({ completedMore: true }))).toContain('Showing the first 200 tasks.');
    expect(text(page({ completedMore: false }))).not.toContain('Showing the first');
    expect(text(page({ completedMore: true, tab: 'pending' }))).not.toContain('Showing the first');
  });

  it('has a polite live region for "8 tasks shown."', () => {
    expect(page()).toMatch(
      /<p role="status" aria-live="polite" aria-atomic="true" class="visually-hidden">/,
    );
  });
});

describe('the task window of My tasks', () => {
  it.each([
    ['the home card', () => card()],
    ['the page', () => page()],
  ])('knows the viewer on %s ("(you)" after their own name)', (name, draw) => {
    windows.length = 0;
    draw();
    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({ mode: 'mine', viewerId: VIEWER, today: TODAY });
  });

  it('opens from a ?task= link on the page only', () => {
    windows.length = 0;
    page();
    card();
    expect(windows.map((props) => Boolean(props.deepLink))).toEqual([true, false]);
  });
});
