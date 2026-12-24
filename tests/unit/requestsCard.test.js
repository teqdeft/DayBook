// The Company overview's "Pending requests" card (CONTRACT 23, CONTRACT 33 Q42; was
// pendingRequestsCard.test.js): its sub text names at most two of the five kinds, the biggest first
// (ties in the order leave, work from home, fixes, edits, new projects), then " and N more
// requests"; it links to Requests for everyone who decides any kind, also when nothing waits;
// its value and bar count all five kinds. Also the Kpi with a trailing chevron as a whole-card link.
import Link from 'next/link';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ChevronRight } from 'lucide-react';
import Kpi from '@/components/Kpi';
import { requestsHref, requestsKpi, requestsSub } from '@/modules/dashboard/requestsCard';

const ADMIN = { id: 1, role: 'admin', status: 'active' };
const HR = { id: 2, role: 'hr', status: 'active' };
const PM = { id: 3, role: 'pm', status: 'active' };
const EMPLOYEE = { id: 4, role: 'employee', status: 'active' };

const NONE = { leave: 0, wfh: 0, corrections: 0, edits: 0, projects: 0 };
const counts = (values) => ({ ...NONE, ...values });
/** Visible text of some markup: tags and React's text separators dropped. */
const text = (html) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '');

describe('requestsSub [Q42]', () => {
  it('names one kind, singular and plural', () => {
    expect(requestsSub(counts({ wfh: 1 }))).toBe('1 work from home request');
    expect(requestsSub(counts({ wfh: 2 }))).toBe('2 work from home requests');
    expect(requestsSub(counts({ leave: 1 }))).toBe('1 leave request');
    expect(requestsSub(counts({ corrections: 3 }))).toBe('3 fixes');
    expect(requestsSub(counts({ edits: 1 }))).toBe('1 edit');
    expect(requestsSub(counts({ projects: 2 }))).toBe('2 new projects');
  });

  it('names two kinds, the biggest first, ties in the kinds order', () => {
    expect(requestsSub(counts({ edits: 2, projects: 1 }))).toBe('2 edits, 1 new project');
    expect(requestsSub(counts({ edits: 1, projects: 2 }))).toBe('2 new projects, 1 edit');
    expect(requestsSub(counts({ corrections: 2, leave: 2 }))).toBe('2 leave requests, 2 fixes');
  });

  it('names two of three kinds, then "and 1 more request" or "and N more requests"', () => {
    expect(requestsSub(counts({ leave: 3, corrections: 2, edits: 1 }))).toBe(
      '3 leave requests, 2 fixes and 1 more request',
    );
    expect(requestsSub(counts({ leave: 3, corrections: 2, edits: 3 }))).toBe(
      '3 leave requests, 3 edits and 2 more requests',
    );
  });

  it('names two of five kinds and counts the other three together', () => {
    const all = counts({ leave: 3, wfh: 1, corrections: 2, edits: 1, projects: 1 });
    expect(requestsSub(all)).toBe('3 leave requests, 2 fixes and 3 more requests');
  });

  it('says "Nothing waiting" at 0, and reads missing kinds as 0', () => {
    expect(requestsSub(NONE)).toBe('Nothing waiting');
    expect(requestsSub({ edits: 2 })).toBe('2 edits');
  });
});

describe('requestsHref [Q42]', () => {
  it('goes to /requests for everyone who decides a kind, whatever waits', () => {
    expect(requestsHref(counts({ corrections: 2 }), ADMIN)).toBe('/requests');
    expect(requestsHref(counts({ corrections: 1 }), HR)).toBe('/requests');
    expect(requestsHref(NONE, HR)).toBe('/requests');
    expect(requestsHref(NONE, ADMIN)).toBe('/requests');
    expect(requestsHref(counts({ edits: 1 }), PM)).toBe('/requests');
  });

  it('gives no link to someone with no kinds', () => {
    expect(requestsHref(counts({ edits: 1 }), EMPLOYEE)).toBeUndefined();
    expect(requestsHref(counts({ edits: 1 }), { ...ADMIN, status: 'deactivated' })).toBeUndefined();
    expect(requestsHref(counts({ edits: 1 }), undefined)).toBeUndefined();
  });
});

describe('requestsKpi [Q42]', () => {
  it('counts all five kinds; the bar is the share still waiting of those and the handled', () => {
    const kpi = requestsKpi(
      {
        ...counts({ leave: 3, wfh: 1, corrections: 2, edits: 1, projects: 1 }),
        leaveHandled: 4,
        wfhHandled: 2,
        correctionsHandled: 1,
        editsHandled: 4,
        projectsHandled: 1,
      },
      ADMIN,
    );
    expect(kpi).toEqual({
      key: 'requests',
      label: 'Pending requests',
      value: '8',
      sub: '3 leave requests, 2 fixes and 3 more requests',
      percent: 40,
      color: 'violet',
      href: '/requests',
    });
  });

  it('still links to /requests at 0, with an empty bar', () => {
    const kpi = requestsKpi(NONE, ADMIN);
    expect([kpi.value, kpi.sub, kpi.percent, kpi.href]).toEqual([
      '0',
      'Nothing waiting',
      0,
      '/requests',
    ]);
  });

  it("links HR's card to Requests, never to Attendance; no link without a kind", () => {
    expect(requestsKpi(counts({ corrections: 3 }), HR)).toMatchObject({
      sub: '3 fixes',
      href: '/requests',
    });
    expect(requestsKpi(counts({ corrections: 3 }), EMPLOYEE)).not.toHaveProperty('href');
  });
});

describe('Kpi with a trailing element', () => {
  const chevron = createElement(ChevronRight, { size: 18, strokeWidth: 1.8 });

  it('renders the whole card as the link, with the chevron hidden from screen readers', () => {
    const html = renderToStaticMarkup(
      createElement(Kpi, {
        as: Link,
        href: '/requests',
        className: 'kpiLink',
        trailing: chevron,
        label: 'Pending requests',
        value: '4',
        sub: '2 edits, 1 new project, 1 fix',
        percent: 30,
        color: 'violet',
      }),
    );
    expect(html.startsWith('<a ')).toBe(true);
    expect(html).toMatch(/^<a [^>]*href="\/requests"/);
    expect(html).toMatch(/^<a [^>]*class="[^"]*kpiLink/);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('lucide-chevron-right');
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    // The accessible name is the card's text.
    expect(text(html)).toBe('Pending requests42 edits, 1 new project, 1 fix');
  });

  it('puts the trailing element after the label and keeps a plain card without it', () => {
    const plain = renderToStaticMarkup(createElement(Kpi, { label: 'In today', value: '24' }));
    expect(plain.startsWith('<div ')).toBe(true);
    expect(plain).not.toContain('<svg');
    const html = renderToStaticMarkup(
      createElement(Kpi, { label: 'In today', value: '24', trailing: chevron }),
    );
    expect(html.indexOf('In today')).toBeLessThan(html.indexOf('<svg'));
    expect(html.indexOf('<svg')).toBeLessThan(html.indexOf('>24<'));
  });
});
