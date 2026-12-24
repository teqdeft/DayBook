// Sidebar items per role, in the order the design canvas shows them. Items are also filtered by
// permission, so a role never sees a link it can't open. Later phases add items here. My settings
// (CONTRACT 21) closes every role's list.
import { can } from '@/lib/permissions';

/**
 * Icons are lucide-react component names. `matches` lists other paths that light the item up: the
 * Daily report is opened from Today, so Today stays active there (artboard 02).
 */
export const NAV_ITEMS = {
  overview: {
    label: 'Overview',
    href: '/overview',
    icon: 'LayoutDashboard',
    permission: 'overview.view',
  },
  today: {
    label: 'Today',
    href: '/today',
    icon: 'House',
    permission: 'attendance.self',
    tracksAttendance: true,
    matches: ['/report'],
  },
  log: {
    label: 'My log',
    href: '/log',
    icon: 'FileText',
    permission: 'report.self',
    tracksAttendance: true,
  },
  // My leave (CONTRACT 33): the person's own leave and leave requests, for everyone who can ask for
  // leave (`features.leave` from attendance.hasLeavePage, passed by the app frame). HR's and the
  // Admins' Leave page stays under Attendance (/attendance/leave).
  leave: {
    label: 'My leave',
    href: '/leave',
    icon: 'CalendarCheck',
    permission: 'attendance.self',
    feature: 'leave',
  },
  projects: { label: 'Projects', href: '/projects', icon: 'Folder', permission: 'project.request' },
  team: { label: 'Team', href: '/team', icon: 'Users', permission: 'team.view' },
  // Daily reports (CONTRACT 30): every submitted report of a date for PMs and Admins; no badge.
  dailyReports: {
    label: 'Daily reports',
    href: '/daily-reports',
    icon: 'ClipboardList',
    permission: 'team.view',
  },
  // My tasks (CONTRACT 28): the open tasks a PM or Admin took or was given, on all their projects.
  // The badge counts the overdue ones and those due today, so it reads "due now", not "waiting".
  myTasks: {
    label: 'My tasks',
    href: '/my-tasks',
    icon: 'ListChecks',
    permission: 'project.manage',
    badge: 'myTasks',
    badgeRoles: ['pm', 'admin'],
    badgeLabel: 'due now',
  },
  screenTime: {
    label: 'Screen time',
    href: '/screen-time',
    icon: 'Monitor',
    permission: 'activity.view_all',
  },
  // Attendance has no badge since 1.16 (CONTRACT 33, Q41): its leave, WFH and correction requests
  // moved to Requests, which carries the one badge.
  attendance: {
    label: 'Attendance',
    href: '/attendance',
    icon: 'CalendarDays',
    permission: 'attendance.view_all',
  },
  // Requests (CONTRACT 33, Q29, Q30): every request the person may decide, each with their kinds
  // (a PM report edits and new projects, HR leave, WFH and corrections, an Admin all five). The one
  // badge (Q41) counts them all for PMs, HR and Admins.
  requests: {
    label: 'Requests',
    href: '/requests',
    icon: 'Inbox',
    anyPermission: ['project_request.handle', 'attendance.correct'],
    badge: 'requests',
    badgeRoles: ['pm', 'hr', 'admin'],
  },
  // Ask Daybook (CONTRACT 20): Admin, PM and HR, only while AI and Ask Daybook are on (the
  // `features.ask` flag from aiAsk.isAvailableFor, passed by the app frame).
  ask: {
    label: 'Ask Daybook',
    href: '/ask',
    icon: 'Sparkles',
    anyPermission: ['team.view', 'attendance.view_all'],
    feature: 'ask',
  },
  // AI summaries (CONTRACT 20): a PM's daily summaries, HR's weekly notes. Shown once the person
  // has one their role opens (`features.summaries`), so they find it again after deleting its
  // bell notification.
  summaries: {
    label: 'Summaries',
    href: '/summaries',
    icon: 'Newspaper',
    anyPermission: ['team.view', 'attendance.view_all'],
    feature: 'summaries',
  },
  people: { label: 'People', href: '/people', icon: 'SquareUser', permission: 'people.manage' },
  roles: { label: 'Roles', href: '/settings/roles', icon: 'Shield', permission: 'roles.manage' },
  settings: {
    label: 'Settings',
    href: '/settings',
    icon: 'SlidersHorizontal',
    permission: 'settings.manage',
  },
  // My settings (CONTRACT 21): every signed-in person's own choices, so no permission key.
  mySettings: { label: 'My settings', href: '/my-settings', icon: 'UserCog', signedIn: true },
};

export const NAVIGATION = {
  employee: ['today', 'log', 'leave', 'projects', 'mySettings'],
  // PMs don't check in or write reports, so no Today or My log.
  pm: [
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
  ],
  hr: [
    'today',
    'log',
    'leave',
    'attendance',
    'requests',
    'ask',
    'summaries',
    'people',
    'mySettings',
  ],
  // Today and My log appear for an Admin only when they track attendance (the CEO doesn't); My
  // leave only when someone else can approve their leave (`features.leave`).
  admin: [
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
  ],
};

/**
 * An item's permission: its one key, or any of `anyPermission`. `signedIn` items are open to every
 * active person (like can(), a deactivated one gets nothing); an item with none of these is
 * shown to no one.
 */
function allowed(user, item) {
  if (item.signedIn === true) return !user.status || user.status === 'active';
  if (item.anyPermission) return item.anyPermission.some((key) => can(user, key));
  return can(user, item.permission);
}

/**
 * The sidebar items for a user.
 * @param {{ role: string, tracksAttendance: boolean }} user
 * @param {{ requests?: number, myTasks?: number }} [badges] getNavBadges (CONTRACT 33, Q41);
 *   other keys are ignored
 * @param {{ ask?: boolean, summaries?: boolean, leave?: boolean }} [features] items that show
 *   only then (ask: Ask Daybook is available; summaries: the person has AI summaries, CONTRACT
 *   20; leave: the person has My leave, attendance.hasLeavePage, CONTRACT 33 Q1); a missing flag
 *   hides the item
 */
export function navigationFor(user, badges = {}, features = {}) {
  return (NAVIGATION[user.role] ?? [])
    .map((key) => ({ key, ...NAV_ITEMS[key] }))
    .filter((item) => allowed(user, item))
    .filter((item) => !item.feature || features?.[item.feature] === true)
    .filter((item) => !(item.tracksAttendance && user.role === 'admin' && !user.tracksAttendance))
    .map((item) => ({
      key: item.key,
      label: item.label,
      href: item.href,
      icon: item.icon,
      matches: item.matches ?? [],
      badge: item.badge && item.badgeRoles.includes(user.role) ? badges[item.badge] || 0 : 0,
      badgeLabel: item.badgeLabel ?? 'waiting', // the badge's visually hidden word
    }));
}

/**
 * The href of the item to highlight for a path: the longest item path (or `matches` path) that
 * is the path itself or a parent of it, so /settings/roles picks Roles, not Settings, and HR's
 * /attendance/leave stays on Attendance while /leave lights My leave (CONTRACT 33).
 * @param {{ href: string, matches?: string[] }[]} items
 * @param {string} pathname
 * @returns {string | null}
 */
export function activeNavHref(items, pathname) {
  let best = null;
  let bestLength = 0;
  for (const item of items) {
    for (const path of [item.href, ...(item.matches ?? [])]) {
      const hit = pathname === path || pathname.startsWith(`${path}/`);
      if (hit && path.length > bestLength) {
        best = item.href;
        bestLength = path.length;
      }
    }
  }
  return best;
}

/** Where "/" sends each role. */
export function homePathFor(user) {
  if (user.role === 'admin') return '/overview';
  if (user.role === 'pm') return '/team';
  return '/today';
}
