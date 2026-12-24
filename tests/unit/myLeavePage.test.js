// My leave's fixes after review (CONTRACT 33, As built "My leave after review"): the Status pills
// sit outside the list's key, so a pressed pill survives its navigation and keeps the focus (as on
// Requests), while a new year, filter or deep link still starts the list afresh; an Admin with no
// other active Admin (approver null) reads "another Admin" on the waiting row, the Waiting number
// and the Cancel dialog, never askWords' HR default, while the header keeps "No one else can
// approve your leave yet." and no Ask button; the HR team line's Requests link has a 44 px tap
// area on a phone and on touch without moving. LeaveList and LeaveNumbers run here; page.js (JSX
// in a .js file, which the test runner can't load) is read as text, as reportsToolbar.test.js
// does; requests-and-leave.spec.js presses a pill in a browser.
import { readFileSync } from 'node:fs';
import { Fragment, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {}, replace: () => {}, push: () => {} }),
  usePathname: () => '/leave',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/ToastProvider', () => ({
  useToast: () => () => {},
  useToastSlot: () => null,
}));

const { default: LeaveList } = await import('@/app/(app)/leave/LeaveList.jsx');
const { default: LeaveNumbers } = await import('@/app/(app)/leave/LeaveNumbers.jsx');
const { default: FilterPills } = await import('@/components/FilterPills');
const { leaveRowView } = await import('@/app/(app)/leave/leaveRowView');
const { listKey, wordsApprover } = await import('@/app/(app)/leave/leaveListView');

const LEAVE = 'src/app/(app)/leave';
const TZ = 'Asia/Kolkata';
const TODAY = '2026-12-23';
const ZERO = { days: 0, minutes: 0 };
const COUNTS = { all: 2, waiting: 1, approved: 0, declined: 1, cancelled: 0, removed: 0 };
const MEERA = { id: 9, role: 'admin', status: 'active', tracksAttendance: true };
const HARSH = { id: 4, role: 'employee', status: 'active', tracksAttendance: true };
const NEHA = { id: 3, role: 'hr', status: 'active', tracksAttendance: true };

const WAITING = {
  key: 'r7',
  status: 'waiting',
  requestId: 7,
  entryId: null,
  days: { fromDate: '2026-12-28', toDate: '2026-12-28', part: 'full' },
  asked: { days: { fromDate: '2026-12-28', toDate: '2026-12-28', part: 'full' } },
  entry: null,
  amount: { days: 1, minutes: 0 },
  createdAt: new Date('2026-12-22T04:00:00Z'),
  group: 'waiting',
  canCancel: true,
};

/** LeaveList's props as the page passes them. */
const listProps = (fields = {}) => ({
  rows: [WAITING],
  counts: COUNTS,
  status: 'all',
  year: 2026,
  isCurrent: true,
  target: null,
  tz: TZ,
  today: TODAY,
  approver: 'hr',
  seen: { ready: true, byId: {} },
  seenSince: null,
  ...fields,
});

/** page.js's text, and one JSX element of it from `<Name` to its `/>`. */
const pageText = readFileSync(`${LEAVE}/page.js`, 'utf8');
const elementText = (name) => pageText.match(new RegExp(`<${name}\\b[\\s\\S]*?/>`))?.[0] ?? '';

describe('the Status pills keep the focus [review: focus dropped to the body]', () => {
  it('LeaveList puts the pills before a keyed list, the pills themselves unkeyed', () => {
    const all = LeaveList(listProps());
    const declined = LeaveList(listProps({ status: 'declined', rows: [] }));
    for (const tree of [all, declined]) {
      expect(tree.type).toBe(Fragment);
      const [pills, body] = tree.props.children;
      expect(pills.type).toBe(FilterPills);
      expect(pills.key).toBeNull();
      expect(typeof body.type).toBe('function');
      expect(body.type).not.toBe(FilterPills);
    }
    // The same pills element in the same place (React keeps the pressed link); a new list below.
    expect(declined.props.children[0].type).toBe(all.props.children[0].type);
    expect(declined.props.children[0].props.value).toBe('declined');
    expect(all.props.children[1].key).toBe('2026-all-');
    expect(declined.props.children[1].key).toBe('2026-declined-');
  });

  it('a new year or deep link still starts the list afresh', () => {
    const past = LeaveList(listProps({ year: 2025, isCurrent: false, rows: [] }));
    expect(past.props.children[1].key).toBe('2025-all-');
    const linked = LeaveList(listProps({ target: 'r7' }));
    expect(linked.props.children[1].key).toBe('2026-all-r7');
    expect(listKey({ year: 2026, status: 'waiting', target: null })).toBe('2026-waiting-');
    // Waiting in a past year reads as All (Q11), in the key too.
    const pastWaiting = LeaveList(listProps({ year: 2025, isCurrent: false, status: 'waiting' }));
    expect(pastWaiting.props.children[1].key).toBe('2025-all-');
  });

  it('a year with no leave at all still shows only the empty state, with no pills', () => {
    const tree = LeaveList(listProps({ rows: [], counts: { ...COUNTS, all: 0, waiting: 0 } }));
    expect(tree.type).not.toBe(Fragment);
    const html = renderToStaticMarkup(tree);
    expect(html).toContain('No leave yet');
    expect(html).not.toContain('role="group"');
  });

  it('the page gives LeaveList no key, so a new filter never remounts the pills', () => {
    const list = elementText('LeaveList');
    expect(list).toContain('rows={page.rows}');
    expect(list).not.toMatch(/\bkey=/);
  });
});

describe("an Admin's waiting words with no other Admin [review: Waiting for HR]", () => {
  it('wordsApprover keeps another Admin for an Admin, and passes every approver through', () => {
    expect(wordsApprover(null, MEERA)).toBe('other-admin');
    expect(wordsApprover('other-admin', MEERA)).toBe('other-admin');
    expect(wordsApprover('hr', HARSH)).toBe('hr');
    expect(wordsApprover('admin', NEHA)).toBe('admin');
    expect(wordsApprover(null, HARSH)).toBeNull();
    expect(wordsApprover(null, null)).toBeNull();
  });

  it('the waiting row and the Waiting number name another Admin, never HR', () => {
    const ctx = { tz: TZ, today: TODAY, seen: null, seenReady: true, seenSince: null };
    const approver = wordsApprover(null, MEERA);
    expect(leaveRowView(WAITING, { ...ctx, approver }).decision.text).toBe(
      'Waiting for another Admin',
    );
    const html = renderToStaticMarkup(
      createElement(LeaveNumbers, {
        numbers: { taken: ZERO, comingUp: ZERO, waiting: WAITING.amount, waitingCount: 1 },
        year: 2026,
        isCurrent: true,
        approver,
      }),
    );
    expect(html).toContain('1 request waiting for another Admin');
    expect(html).not.toContain('waiting for HR');
  });

  it("the page passes it to the numbers and the list; the header keeps getLeavePage's", () => {
    expect(pageText).toContain('const approver = wordsApprover(page.approver, user);');
    expect(elementText('LeaveNumbers')).toContain('approver={approver}');
    expect(elementText('LeaveList')).toContain('approver={approver}');
    // The Ask button and "No one else can approve your leave yet." still read the real approver.
    const actions = pageText.slice(pageText.indexOf('function Actions'));
    expect(actions.slice(0, actions.indexOf('\n}\n'))).toMatch(
      /page\.ask && page\.approver[\s\S]*approver=\{page\.approver\}[\s\S]*!page\.approver/,
    );
  });
});

describe("the team line's Requests link [review: a 20 px tap target on a phone]", () => {
  const css = readFileSync(`${LEAVE}/page.module.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

  it('the link carries the tap-area class', () => {
    const line = pageText.slice(pageText.indexOf('function TeamLine'));
    expect(line.slice(0, line.indexOf('\n}\n'))).toMatch(
      /<Button variant="text" size="compact" href="\/requests" className=\{styles\.teamLink\}>/,
    );
  });

  it('reaches 44 px on a phone and on touch (20 px line + 12 px each side) without moving', () => {
    expect(css).toMatch(/\.teamLink\s*\{\s*position:\s*relative;\s*\}/);
    const media = css.indexOf('@media (max-width: 640px), (pointer: coarse)');
    expect(media).toBeGreaterThan(-1);
    const after = css.slice(media).match(/\.teamLink::after\s*\{([^}]*)\}/);
    expect(after?.[1].replace(/\s+/g, ' ').trim()).toBe(
      "content: ''; position: absolute; inset: -12px 0;",
    );
    // The line itself stays 20 px high, as the mock.
    expect(css).toMatch(/\.team\s*\{[^}]*line-height:\s*20px;/);
    expect(css).not.toMatch(/\.teamLink\s*\{[^}]*min-height/);
  });
});
