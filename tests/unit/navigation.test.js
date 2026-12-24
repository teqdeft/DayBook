import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { activeNavHref, homePathFor, NAV_ITEMS, navigationFor } from '@/config/navigation';

vi.mock('next/navigation', () => ({ usePathname: () => '/my-tasks' }));
vi.mock('@/components/UserMenu', () => ({ default: () => null }));

const { default: Sidebar } = await import('@/components/Sidebar.jsx');

const employee = { role: 'employee', status: 'active', tracksAttendance: true };
const pm = { role: 'pm', status: 'active', tracksAttendance: false };
const ceo = { role: 'admin', status: 'active', tracksAttendance: false };
const hr = { role: 'hr', status: 'active', tracksAttendance: true };

describe('navigation', () => {
  it('highlights Today on the Daily report (artboard 02)', () => {
    const items = navigationFor(employee);
    expect(activeNavHref(items, '/report')).toBe('/today');
    expect(activeNavHref(items, '/report/2026-09-30')).toBe('/today');
    expect(activeNavHref(items, '/today')).toBe('/today');
    expect(activeNavHref(items, '/log')).toBe('/log');
    expect(activeNavHref(items, '/reports')).toBeNull();
  });

  it('picks the longest matching item (/settings/roles is Roles, not Settings)', () => {
    const items = navigationFor(ceo);
    expect(activeNavHref(items, '/settings/roles')).toBe('/settings/roles');
    expect(activeNavHref(items, '/settings')).toBe('/settings');
    expect(activeNavHref(items, '/team/2')).toBe('/team');
  });

  it('gives PMs no Today or My log and starts them on the Team dashboard', () => {
    const items = navigationFor(pm);
    expect(items.map((item) => item.key)).toEqual([
      'projects',
      'team',
      'dailyReports',
      'myTasks',
      'screenTime',
      'attendance',
      'requests',
      'mySettings',
    ]);
    expect(activeNavHref(items, '/report')).toBeNull();
    expect(homePathFor(pm)).toBe('/team');
  });

  it('gives PMs and Admins Daily reports after Team, never HR or employees (CONTRACT 30)', () => {
    const keys = (user) =>
      navigationFor(user, {}, { ask: true, summaries: true }).map((i) => i.key);
    expect(keys(pm).slice(0, 4)).toEqual(['projects', 'team', 'dailyReports', 'myTasks']);
    expect(keys(ceo).indexOf('dailyReports')).toBe(keys(ceo).indexOf('team') + 1);
    expect(keys(hr)).not.toContain('dailyReports');
    expect(keys(employee)).not.toContain('dailyReports');
    expect(NAV_ITEMS.dailyReports).toEqual({
      label: 'Daily reports',
      href: '/daily-reports',
      icon: 'ClipboardList',
      permission: 'team.view',
    });
    const item = navigationFor(pm).find((entry) => entry.key === 'dailyReports');
    expect(item).toMatchObject({ label: 'Daily reports', href: '/daily-reports', badge: 0 });
    // /daily-reports lights only its own item; /reports lights nothing.
    expect(activeNavHref(navigationFor(pm), '/daily-reports')).toBe('/daily-reports');
    expect(activeNavHref(navigationFor(ceo), '/daily-reports')).toBe('/daily-reports');
    expect(activeNavHref(navigationFor({ ...ceo, tracksAttendance: true }), '/daily-reports')).toBe(
      '/daily-reports',
    );
    expect(activeNavHref(navigationFor(employee), '/reports')).toBeNull();
  });

  it('puts the one badge on Requests for PMs, HR and Admins, none on Attendance (Q41)', () => {
    const badge = (user, key, badges) =>
      navigationFor(user, badges).find((item) => item.key === key)?.badge;
    for (const user of [pm, hr, ceo, { ...ceo, tracksAttendance: true }]) {
      expect(badge(user, 'requests', { requests: 5, myTasks: 0 })).toBe(5);
      expect(badge(user, 'attendance', { requests: 5, myTasks: 0 })).toBe(0);
      // The 1.15 object still works: its corrections count is ignored.
      expect(badge(user, 'requests', { requests: 2, corrections: 3 })).toBe(2);
      expect(badge(user, 'attendance', { requests: 2, corrections: 3 })).toBe(0);
      expect(badge(user, 'requests')).toBe(0);
    }
    expect(NAV_ITEMS.attendance).toEqual({
      label: 'Attendance',
      href: '/attendance',
      icon: 'CalendarDays',
      permission: 'attendance.view_all',
    });
  });

  it('shows Summaries to PM, HR and Admin once they have one, with a drawn icon', () => {
    const keys = (user, features) => navigationFor(user, {}, features).map((item) => item.key);
    expect(keys(pm, { summaries: true })).toEqual([
      'projects',
      'team',
      'dailyReports',
      'myTasks',
      'screenTime',
      'attendance',
      'requests',
      'summaries',
      'mySettings',
    ]);
    expect(keys(hr, { ask: true, summaries: true })).toEqual([
      'today',
      'log',
      'attendance',
      'requests',
      'ask',
      'summaries',
      'people',
      'mySettings',
    ]);
    expect(keys(ceo, { summaries: true })).toContain('summaries');
    expect(keys(employee, { ask: true, summaries: true })).toEqual([
      'today',
      'log',
      'projects',
      'mySettings',
    ]);
    expect(keys(hr, {})).not.toContain('summaries');
    const item = navigationFor(hr, {}, { summaries: true }).find((i) => i.key === 'summaries');
    expect(item).toMatchObject({ label: 'Summaries', href: '/summaries', icon: 'Newspaper' });
    const ask = navigationFor(hr, {}, { ask: true }).find((i) => i.key === 'ask');
    expect(ask.icon).toBe('Sparkles');
  });

  it('has a drawn icon for every item (NavIcon shows a plain circle for a missing one)', () => {
    const source = readFileSync(path.resolve('src/components/NavIcon.jsx'), 'utf8');
    const missing = Object.values(NAV_ITEMS)
      .map((item) => item.icon)
      .filter((icon) => !source.includes(`\n  ${icon}: {`));
    expect(missing).toEqual([]);
  });

  it('ends every role with My settings, open to anyone signed in (CONTRACT 21)', () => {
    for (const user of [employee, pm, hr, ceo, { ...ceo, tracksAttendance: true }]) {
      const items = navigationFor(user, {}, { ask: true, summaries: true });
      expect(items.at(-1)).toEqual({
        key: 'mySettings',
        label: 'My settings',
        href: '/my-settings',
        icon: 'UserCog',
        matches: [],
        badge: 0,
        badgeLabel: 'waiting',
      });
    }
    // An employee sees Today, My log, Projects, My settings.
    expect(navigationFor(employee).map((item) => item.label)).toEqual([
      'Today',
      'My log',
      'Projects',
      'My settings',
    ]);
    // /my-settings lights up My settings, not Settings.
    const items = navigationFor(ceo);
    expect(activeNavHref(items, '/my-settings')).toBe('/my-settings');
    expect(activeNavHref(items, '/settings')).toBe('/settings');
  });

  it('shows a deactivated person nothing, My settings included', () => {
    expect(navigationFor({ ...employee, status: 'deactivated' })).toEqual([]);
  });

  it('lists My tasks for PMs after Team and for Admins after Overview (CONTRACT 28)', () => {
    const keys = (user) => navigationFor(user).map((item) => item.key);
    expect(keys(ceo)).toEqual([
      'overview',
      'myTasks',
      'team',
      'dailyReports',
      'screenTime',
      'projects',
      'attendance',
      'requests',
      'people',
      'roles',
      'settings',
      'mySettings',
    ]);
    expect(keys({ ...ceo, tracksAttendance: true }).slice(0, 5)).toEqual([
      'overview',
      'myTasks',
      'today',
      'log',
      'team',
    ]);
    expect(keys(employee)).not.toContain('myTasks');
    expect(keys(hr)).not.toContain('myTasks');
    expect(NAV_ITEMS.myTasks).toEqual({
      label: 'My tasks',
      href: '/my-tasks',
      icon: 'ListChecks',
      permission: 'project.manage',
      badge: 'myTasks',
      badgeRoles: ['pm', 'admin'],
      badgeLabel: 'due now',
    });
    expect(activeNavHref(navigationFor(pm), '/my-tasks')).toBe('/my-tasks');
  });

  it('counts My tasks due now for PMs and Admins only; other badges keep "waiting"', () => {
    const badges = { myTasks: 4, requests: 2, corrections: 3 };
    const itemOf = (user, key) => navigationFor(user, badges).find((item) => item.key === key);
    expect(itemOf(pm, 'myTasks')).toMatchObject({ badge: 4, badgeLabel: 'due now' });
    expect(itemOf(ceo, 'myTasks')).toMatchObject({ badge: 4, badgeLabel: 'due now' });
    expect(itemOf(pm, 'requests')).toMatchObject({ badge: 2, badgeLabel: 'waiting' });
    expect(itemOf(ceo, 'requests')).toMatchObject({ badge: 2, badgeLabel: 'waiting' });
    expect(itemOf(hr, 'requests')).toMatchObject({ badge: 2, badgeLabel: 'waiting' });
    expect(navigationFor(pm).find((item) => item.key === 'myTasks').badge).toBe(0);
  });

  it('writes the badge word for screen readers: " due now" on My tasks, 99+ past 99', () => {
    const render = (badges) =>
      renderToStaticMarkup(
        createElement(Sidebar, { items: navigationFor(pm, badges), user: { name: 'Riya Kapoor' } }),
      );
    const html = render({ myTasks: 3, requests: 2 });
    expect(html).toContain('My tasks</span><span class="');
    expect(html).toMatch(/>3<span class="visually-hidden"> due now<\/span>/);
    expect(html).toMatch(/>2<span class="visually-hidden"> waiting<\/span>/);
    expect(html).toContain('aria-current="page" href="/my-tasks"');
    expect(render({ myTasks: 120 })).toMatch(/>99\+<span class="visually-hidden"> due now/);
    // Nothing at 0.
    expect(render({ myTasks: 0 })).not.toContain('due now');
  });

  it('hides Today and My log from an Admin who is not tracked', () => {
    const keys = navigationFor(ceo).map((item) => item.key);
    expect(keys).not.toContain('today');
    expect(keys).not.toContain('log');
    expect(navigationFor({ ...ceo, tracksAttendance: true }).map((item) => item.key)).toContain(
      'today',
    );
  });

  describe('1.16: My leave and one Requests page (CONTRACT 33)', () => {
    const all = { ask: true, summaries: true, leave: true };
    const keys = (user, features = all) => navigationFor(user, {}, features).map((i) => i.key);
    const admin = { ...ceo, tracksAttendance: true };

    it('lists the four orders', () => {
      expect(keys(employee)).toEqual(['today', 'log', 'leave', 'projects', 'mySettings']);
      expect(keys(hr)).toEqual([
        'today',
        'log',
        'leave',
        'attendance',
        'requests',
        'ask',
        'summaries',
        'people',
        'mySettings',
      ]);
      expect(keys(admin)).toEqual([
        'overview',
        'myTasks',
        'today',
        'log',
        'leave',
        'team',
        'dailyReports',
        'screenTime',
        'projects',
        'attendance',
        'requests',
        'ask',
        'summaries',
        'people',
        'roles',
        'settings',
        'mySettings',
      ]);
      // PMs keep their 1.15 list (no attendance.self, so never My leave).
      expect(keys(pm)).toEqual([
        'projects',
        'team',
        'dailyReports',
        'myTasks',
        'screenTime',
        'attendance',
        'requests',
        'ask',
        'summaries',
        'mySettings',
      ]);
    });

    it('shows My leave only with features.leave (Q1)', () => {
      expect(NAV_ITEMS.leave).toEqual({
        label: 'My leave',
        href: '/leave',
        icon: 'CalendarCheck',
        permission: 'attendance.self',
        feature: 'leave',
      });
      for (const user of [employee, hr, admin]) {
        expect(keys(user)).toContain('leave');
        expect(keys(user, { ask: true, summaries: true })).not.toContain('leave');
        expect(keys(user, { ...all, leave: false })).not.toContain('leave');
        expect(navigationFor(user).map((i) => i.key)).not.toContain('leave');
      }
      // The only Admin who checks in, and the CEO: hasLeavePage is false, so no item.
      expect(keys(admin, { ...all, leave: false })).not.toContain('leave');
      expect(keys(ceo, { ...all, leave: false })).not.toContain('leave');
      expect(keys({ ...employee, status: 'deactivated' })).toEqual([]);
      const item = navigationFor(employee, {}, all).find((i) => i.key === 'leave');
      expect(item).toEqual({
        key: 'leave',
        label: 'My leave',
        href: '/leave',
        icon: 'CalendarCheck',
        matches: [],
        badge: 0,
        badgeLabel: 'waiting',
      });
    });

    it('gives Requests to PMs, HR and Admins, never employees (Q30)', () => {
      expect(NAV_ITEMS.requests).toEqual({
        label: 'Requests',
        href: '/requests',
        icon: 'Inbox',
        anyPermission: ['project_request.handle', 'attendance.correct'],
        badge: 'requests',
        badgeRoles: ['pm', 'hr', 'admin'],
      });
      for (const user of [pm, hr, ceo, admin]) expect(keys(user)).toContain('requests');
      expect(keys(employee)).not.toContain('requests');
      expect(keys({ ...hr, status: 'deactivated' })).toEqual([]);
    });

    it('lights Attendance on /attendance/leave and My leave on /leave', () => {
      for (const user of [hr, admin]) {
        const items = navigationFor(user, {}, all);
        expect(activeNavHref(items, '/attendance/leave')).toBe('/attendance');
        expect(activeNavHref(items, '/attendance')).toBe('/attendance');
        expect(activeNavHref(items, '/leave')).toBe('/leave');
        expect(activeNavHref(items, '/requests')).toBe('/requests');
      }
      expect(activeNavHref(navigationFor(employee, {}, all), '/leave')).toBe('/leave');
      expect(activeNavHref(navigationFor(employee), '/leave')).toBeNull();
    });

    it('writes " waiting" on the Requests badge for HR', () => {
      const html = renderToStaticMarkup(
        createElement(Sidebar, {
          items: navigationFor(hr, { requests: 4, myTasks: 0 }, all),
          user: { name: 'Neha Sharma' },
        }),
      );
      expect(html).toMatch(
        /Requests<\/span><span class="[^"]*">4<span class="visually-hidden"> waiting<\/span>/,
      );
      expect(html).toContain('My leave');
      expect(html.match(/visually-hidden"> waiting/g)).toHaveLength(1);
    });
  });
});
