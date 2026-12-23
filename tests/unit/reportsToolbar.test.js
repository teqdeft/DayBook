// The Daily reports page's controls and cards (CONTRACT 30, Daily reports page; Tests, R): the
// toolbar (Group by, the Filters group, "My projects" for PMs only, "Blocked only (3)", aria-pressed),
// the day picker (a GET form that keeps the group and filters), the busy wrapper on first draw and
// after an own press (its words in a node of their own), Tasks to watch ("Show N more", the empty
// state, the cap line), Not in yet and the Reports card, the pills' look and the wrapping top bar.
// Rendered to static markup; next/navigation is mocked.
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {} }),
  usePathname: () => '/daily-reports',
  useSearchParams: () => new URLSearchParams(),
}));

const DIR = '@/app/(app)/daily-reports';
const { default: ReportsUrlProvider, ReportsUrlContext } = await import(
  `${DIR}/ReportsUrlProvider.jsx`
);
const { default: ReportsToolbar } = await import(`${DIR}/ReportsToolbar.jsx`);
const { default: ReportsBusy } = await import(`${DIR}/ReportsBusy.jsx`);
const { default: DayPicker } = await import(`${DIR}/DayPicker.jsx`);
const { default: WatchCard } = await import(`${DIR}/WatchCard.jsx`);
const { default: NotInYetCard } = await import(`${DIR}/NotInYetCard.jsx`);
const { default: ReportsCard } = await import(`${DIR}/ReportsCard.jsx`);

const TODAY = '2026-12-10';
const STATE = { date: TODAY, group: 'person', mine: false, blocked: false };

function toolbar({ state = STATE, canMine = true, blockedCount = 3 } = {}) {
  return renderToStaticMarkup(
    h(ReportsUrlProvider, { state, today: TODAY }, h(ReportsToolbar, { canMine, blockedCount })),
  );
}

/** The opening tag of the button whose text is `text`. */
function buttonTag(html, text) {
  const at = html.indexOf(`>${text}</button>`);
  if (at < 0) return null;
  return html.slice(html.lastIndexOf('<button', at), at + 1);
}

describe('the toolbar', () => {
  it('shows a PM "Group by", My projects and Blocked only with its count, none pressed', () => {
    const html = toolbar();
    expect(html).toContain('aria-hidden="true">Group by</span>');
    expect(html).toMatch(/role="group" aria-label="Group by"/);
    expect(buttonTag(html, 'By person')).toContain('aria-pressed="true"');
    expect(buttonTag(html, 'By project')).toContain('aria-pressed="false"');
    expect(html).toMatch(/role="group" aria-label="Filters"/);
    expect(buttonTag(html, 'My projects')).toContain('aria-pressed="false"');
    expect(buttonTag(html, 'Blocked only (3)')).toContain('aria-pressed="false"');
    expect(buttonTag(html, 'Blocked only (3)')).toContain('type="button"');
  });

  it('gives Admins no My projects', () => {
    const html = toolbar({ canMine: false, blockedCount: 0 });
    expect(html).not.toContain('My projects');
    expect(buttonTag(html, 'Blocked only (0)')).toContain('aria-pressed="false"');
  });

  it('presses what the address holds', () => {
    const html = toolbar({ state: { ...STATE, group: 'project', mine: true, blocked: true } });
    expect(buttonTag(html, 'By person')).toContain('aria-pressed="false"');
    expect(buttonTag(html, 'By project')).toContain('aria-pressed="true"');
    expect(buttonTag(html, 'My projects')).toContain('aria-pressed="true"');
    expect(buttonTag(html, 'Blocked only (3)')).toContain('aria-pressed="true"');
  });

  it('puts My projects before Blocked only, after Group by', () => {
    const html = toolbar();
    const order = ['By project', 'My projects', 'Blocked only (3)'].map((t) => html.indexOf(t));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe('the day picker', () => {
  it('is a GET form to /daily-reports with a named date input up to today', () => {
    const html = renderToStaticMarkup(
      h(DayPicker, { date: '2026-12-08', today: TODAY, state: STATE }),
    );
    expect(html).toMatch(/<form [^>]*action="\/daily-reports" method="get"/);
    expect(html).toContain('class="visually-hidden">Pick a date</label>');
    expect(html).toMatch(/type="date"[^>]*name="date"/);
    expect(html).toContain('value="2026-12-08"');
    expect(html).toContain(`max="${TODAY}"`);
    expect(html).toMatch(/type="submit"[^>]*>(<span[^>]*>)?Show</);
    expect(html).not.toContain('type="hidden"');
  });

  it('keeps a non-default group and the filters as hidden inputs', () => {
    const state = { ...STATE, group: 'project', mine: true, blocked: true };
    const html = renderToStaticMarkup(h(DayPicker, { date: TODAY, today: TODAY, state }));
    expect(html).toContain('<input type="hidden" name="group" value="project"/>');
    expect(html).toContain('<input type="hidden" name="mine" value="1"/>');
    expect(html).toContain('<input type="hidden" name="blocked" value="1"/>');
  });
});

describe('the busy wrapper', () => {
  it('is not busy on first draw and its live region says nothing', () => {
    const html = renderToStaticMarkup(
      h(
        ReportsUrlProvider,
        { state: STATE, today: TODAY },
        h(ReportsBusy, { liveText: '3 reports shown.' }, h('p', null, 'lists')),
      ),
    );
    expect(html).not.toContain('aria-busy');
    expect(html).toContain('<p>lists</p>');
    expect(html).toContain('role="status" aria-live="polite" aria-atomic="true"');
    expect(html).not.toContain('3 reports shown.');
  });

  /** ReportsBusy drawn as the page is once the viewer's own press has arrived. */
  function afterPress({ press, serverHref, liveText = '2 blocked tasks shown.' }) {
    const value = { state: STATE, pending: false, update: () => {}, press, serverHref };
    return renderToStaticMarkup(
      h(ReportsUrlContext.Provider, { value }, h(ReportsBusy, { liveText }, h('p', null, 'lists'))),
    );
  }

  it('puts the words of an own press in a node of their own, so the same words are said again', () => {
    const href = '/daily-reports?group=project&blocked=1';
    const html = afterPress({ press: { id: 2, href }, serverHref: href });
    expect(html).toMatch(
      /<p role="status" aria-live="polite" aria-atomic="true" class="visually-hidden"><span>2 blocked tasks shown\.<\/span><\/p>/,
    );
  });

  it('says nothing for a page the viewer did not press for', () => {
    const html = afterPress({
      press: { id: 2, href: '/daily-reports?blocked=1' },
      serverHref: '/daily-reports?date=2026-12-08&blocked=1',
    });
    expect(html).toContain('class="visually-hidden"></p>');
    expect(html).not.toContain('blocked tasks shown');
  });
});

const watchItem = (id, extra = {}) => ({
  id,
  status: 'blocked',
  tag: { label: 'Blocked', tone: 'red' },
  title: `Task ${id}`,
  href: `/projects/11?task=${id}`,
  meta: 'Blocked since Mon, 7 Dec',
  person: {
    id: 12,
    name: 'Ankit Verma',
    initials: 'AV',
    avatarUrl: null,
    href: '/team/12',
    linked: true,
  },
  project: { name: 'acme-store', color: 'green', requested: false },
  ...extra,
});
const WATCH = {
  subtitle: 'Blocked first, then in progress for 5 days or more. Oldest first.',
  emptyBody: 'Nothing is blocked, and no task has been in progress for 5 days or more.',
  capped: false,
};

describe('Tasks to watch', () => {
  it('shows 8 rows and "Show 2 more" for 10, controlling the list', () => {
    const items = Array.from({ length: 10 }, (_, i) => watchItem(i + 1));
    const html = renderToStaticMarkup(
      h(WatchCard, { watch: { ...WATCH, items, countText: '10 tasks' } }),
    );
    expect(html).toContain('aria-label="Tasks to watch"');
    expect(html).toContain(WATCH.subtitle);
    expect(html).toContain('10 tasks');
    expect(html.match(/<li /g)).toHaveLength(8);
    expect(html).toMatch(
      /aria-expanded="false"[^>]*aria-controls="([^"]+)"[^>]*>(<span[^>]*>)?Show 2 more</,
    );
    const controls = html.match(/aria-controls="([^"]+)"/)[1];
    expect(html).toContain(`<ul id="${controls}"`);
    expect(html).not.toContain('Showing the oldest 500.');
  });

  it('links the person only when the title links to the task', () => {
    const items = [
      watchItem(1),
      watchItem(2, {
        href: '/team/13',
        person: {
          id: 13,
          name: 'Zoe Das',
          initials: 'ZD',
          avatarUrl: null,
          href: '/team/13',
          linked: false,
        },
        project: { name: 'Logo refresh', color: null, requested: true },
      }),
    ];
    const html = renderToStaticMarkup(
      h(WatchCard, { watch: { ...WATCH, items, countText: '2 tasks' } }),
    );
    expect(html).toContain('href="/team/12"');
    expect(html.match(/href="\/team\/13"/g)).toHaveLength(1);
    expect(html).toContain('Logo refresh (requested)');
    expect(html).not.toContain('Show ');
  });

  it('says "Nothing to watch." with the rule when empty, and no count', () => {
    const html = renderToStaticMarkup(
      h(WatchCard, { watch: { ...WATCH, items: [], countText: '' } }),
    );
    expect(html).toContain('Nothing to watch.');
    expect(html).toContain(WATCH.emptyBody);
    expect(html).not.toContain('<ul');
  });

  it('shows the cap line when every row shows and the read was capped', () => {
    const items = [watchItem(1)];
    const html = renderToStaticMarkup(
      h(WatchCard, { watch: { ...WATCH, items, countText: '1 task', capped: true } }),
    );
    expect(html).toContain('Showing the oldest 500.');
  });
});

describe('Not in yet', () => {
  it('lists people with their tags and the count', () => {
    const items = [
      {
        id: 5,
        name: 'Ankit Verma',
        initials: 'AV',
        avatarUrl: null,
        href: '/team/5',
        tag: { label: 'Draft', tone: 'neutral' },
      },
      {
        id: 6,
        name: 'Zoe Das',
        initials: 'ZD',
        avatarUrl: null,
        href: '/team/6',
        tag: { label: 'Due 6:30 PM', tone: 'neutral' },
      },
    ];
    const notInYet = {
      subtitle: 'Checked in, report not sent yet. Due at 6:30 PM.',
      count: '2 people',
      items,
      emptyText: 'Everyone who checked in has sent a report.',
    };
    const html = renderToStaticMarkup(h(NotInYetCard, { notInYet }));
    expect(html).toContain('aria-label="Not in yet"');
    expect(html).toContain(notInYet.subtitle);
    expect(html).toContain('2 people');
    expect(html).toContain('href="/team/5"');
    expect(html).toContain('Due 6:30 PM');
    expect(html).not.toContain(notInYet.emptyText);
  });

  it('shows its empty line and no count when nobody is missing', () => {
    const notInYet = { subtitle: '', count: null, items: [], emptyText: 'Nobody checked in.' };
    const html = renderToStaticMarkup(h(NotInYetCard, { notInYet }));
    expect(html).toContain('Nobody checked in.');
    expect(html).not.toContain('<ul');
  });
});

const lineView = (id, extra = {}) => ({
  id,
  title: `Line ${id}`,
  status: 'blocked',
  extras: ['First reported Mon, 7 Dec'],
  project: { id: 11, name: 'acme-store', color: 'green', requested: false, href: '/projects/11' },
  person: { id: 12, name: 'Ankit Verma', initials: 'AV', avatarUrl: null, href: '/team/12' },
  task: {
    priority: 'p1',
    title: 'Checkout',
    href: '/projects/11?task=4',
    label: 'Open the P1 task Checkout',
  },
  ...extra,
});

describe('the Reports card', () => {
  const personGroup = {
    key: 'report-9',
    kind: 'person',
    title: 'Ankit Verma',
    href: '/team/12',
    person: {
      id: 12,
      name: 'Ankit Verma',
      initials: 'AV',
      avatarUrl: null,
      designation: 'Developer',
      inactive: true,
    },
    project: null,
    total: '7h 45m',
    meta: 'Submitted 6:42 PM',
    edited: true,
    parts: [
      {
        key: 'entry-1',
        label: { name: 'Logo refresh', color: null, requested: true },
        hours: 'no hours',
      },
    ],
    lines: [lineView(1), lineView(2, { task: null, extras: [] })],
    noLines: false,
  };

  it('draws a person head, hours, lines and the task link', () => {
    const data = {
      subtitle: '1 report · 1 blocked task',
      groups: [personGroup],
      capped: false,
      empty: null,
    };
    const html = renderToStaticMarkup(h(ReportsCard, { data }));
    expect(html).toContain('aria-label="Reports"');
    expect(html).toContain('1 report · 1 blocked task');
    expect(html).toMatch(/<section aria-labelledby="daily-report-9"/);
    expect(html).toMatch(/<h3[^>]*id="daily-report-9"><a href="\/team\/12">Ankit Verma<\/a>/);
    expect(html).toContain('Deactivated');
    expect(html).toContain('Edited');
    expect(html).toContain('Submitted 6:42 PM');
    expect(html).toContain('Logo refresh (requested)');
    expect(html).toContain('no hours');
    expect(html).toContain('aria-label="Open the P1 task Checkout"');
    expect(html).toContain('First reported Mon, 7 Dec');
    expect(html).not.toContain('No tasks in this report.');
  });

  it('says "No tasks in this report." and shows the empty state with its button', () => {
    const empty = {
      title: 'No reports in yet today.',
      body: 'Reports show here as people submit them.',
      action: { label: 'Show Wed, 9 Dec', href: '/daily-reports?date=2026-12-09' },
    };
    const lonely = { ...personGroup, lines: [], noLines: true };
    const html = renderToStaticMarkup(
      h(ReportsCard, { data: { subtitle: '0 reports', groups: [lonely], capped: true, empty } }),
    );
    expect(html).toContain('No tasks in this report.');
    expect(html).toContain('No reports in yet today.');
    expect(html).toContain('href="/daily-reports?date=2026-12-09"');
    expect(html).toContain('Show Wed, 9 Dec');
    expect(html).toContain('Showing the first 3,000 tasks of this day.');
  });

  it('draws a project head with its link and people', () => {
    const group = {
      key: 'project-p11',
      kind: 'project',
      title: 'acme-store',
      href: '/projects/11',
      person: null,
      project: { id: 11, name: 'acme-store', color: 'green', requested: false },
      total: '9h 15m',
      meta: '2 people',
      edited: false,
      parts: [
        {
          key: 'person-12',
          label: { name: 'Ankit Verma', initials: 'AV', avatarUrl: null },
          hours: '4h 30m',
        },
      ],
      lines: [lineView(3)],
      noLines: false,
    };
    const html = renderToStaticMarkup(
      h(ReportsCard, {
        data: { subtitle: '1 report', groups: [group], capped: false, empty: null },
      }),
    );
    expect(html).toMatch(/<h3[^>]*id="daily-project-p11"><a [^>]*href="\/projects\/11"/);
    expect(html).toContain('2 people');
    expect(html).toContain('4h 30m');
    expect(html).toContain('href="/team/12"');
    expect(html).not.toContain('Edited');
  });
});

const css = (name) =>
  readFileSync(`src/app/(app)/daily-reports/${name}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the look', () => {
  it('lets the top bar wrap its actions under the title, as the prototype does', () => {
    const page = readFileSync('src/app/(app)/daily-reports/page.js', 'utf8');
    expect(page).toMatch(/<TopBar\s+className=\{styles\.topbar\}/);
    expect(css('page.module.css')).toMatch(/\.topbar \{\s*flex-wrap: wrap;\s*\}/);
  });

  it('draws the pills 36 px with a pill radius and the pressed ink fill, 44 px on a phone', () => {
    const text = css('FilterToggle.module.css');
    expect(text).toMatch(
      /\.pill \{[^}]*height: var\(--pill-height\);[^}]*border: 1px solid var\(--line-strong\);[^}]*border-radius: var\(--radius-pill\);/,
    );
    expect(text).toMatch(
      /\.pill\[aria-pressed='true'\][^{]*\{[^}]*background: var\(--ink\);[^}]*color: var\(--surface\);[^}]*font-weight: 600;/,
    );
    expect(text).toMatch(/@media \(max-width: 640px\) \{\s*\.pill \{\s*min-height: 44px;/);
  });

  it('places Not in yet in the side column only from 1180 px, never with order', () => {
    const text = css('page.module.css');
    expect(text).toContain('grid-template-columns: minmax(0, 1fr) 340px;');
    expect(text).toMatch(/\.side \{\s*grid-column: 2;\s*grid-row: 1;/);
    expect(text).toMatch(/@media \(max-width: 1179px\)/);
    expect(text).not.toMatch(/\border:/);
  });

  it('animates only opacity: the busy fade', () => {
    for (const name of [
      'page.module.css',
      'WatchCard.module.css',
      'ReportsCard.module.css',
      'NotInYetCard.module.css',
    ]) {
      const text = css(name);
      for (const found of text.matchAll(/transition:\s*([^;]+);/g)) {
        expect(found[1]).toMatch(/^opacity /);
      }
      expect(text).not.toContain('animation');
    }
  });
});
