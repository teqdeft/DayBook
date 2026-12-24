// The size guide (CONTRACT 3; CONTRACT 30, Modules: every file under 300 lines and every function
// under 50) for the 1.15 leave-request code, where review found it broken on the screens: the Ask
// dialog at 143 lines, Sick today at 120, Decline leave at 102, Today's leave lines at 80, the
// Cancel dialog at 63, the tile's Decline and Approve at 56, and Mark leave's dialog grown from
// 145 to 167 by the approve mode. They are split into a shell, their fields and send hooks since
// (LeaveAskFields, SickTodayDialog, useLeaveDialog, useRefreshFocus, useFreshOnOpen). ESLint's own
// size rules measure them, as tests/unit/boardCodeSize.test.js does: every line from a function's
// first to its last. The server files and routes of the release are measured too. LeaveFields
// (116 lines before 1.15, 114 now) and CheckInCard (188 before, 191 now) are older and not here.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

const TODAY = 'src/app/(app)/today';
const ATTENDANCE = 'src/app/(app)/attendance';
const LEAVE = 'src/app/(app)/leave';
const MODULE = 'src/modules/attendance';
const ROUTES = 'src/app/api/leave-requests';

/** A file's text; '' for one that isn't there, so the checks below fail rather than throw. */
const text = (file) => (existsSync(file) ? readFileSync(file, 'utf8') : '');

const linter = new Linter({ configType: 'flat' });
const SIZE_RULES = [
  {
    files: ['**/*.js', '**/*.jsx'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: {
      'max-lines-per-function': ['error', { max: 50 }],
      'max-lines': ['error', { max: 300 }],
    },
  },
];

/** Every function over 50 lines, or file over 300, as "file:line message" (a parse error too). */
function sizeProblems(file) {
  const filename = file.endsWith('.jsx') ? 'check.jsx' : 'check.js';
  return linter
    .verify(text(file), SIZE_RULES, { filename })
    .map((message) => `${file}:${message.line} ${message.message}`);
}

describe("the leave screens' code (CONTRACT 30, item 1)", () => {
  const SCREENS = [
    `${TODAY}/LeaveAskDialog.jsx`,
    `${TODAY}/LeaveAskFields.jsx`,
    `${TODAY}/LeaveAskCancelDialog.jsx`,
    `${TODAY}/LeaveLinks.jsx`,
    `${TODAY}/SickToday.jsx`,
    `${TODAY}/SickTodayDialog.jsx`,
    `${TODAY}/useRefreshFocus.js`,
    `${TODAY}/useFreshOnOpen.js`,
    `${TODAY}/leaveAskForm.js`,
    `${TODAY}/leaveAskOptions.js`,
    `${TODAY}/todayLeave.js`,
    `${ATTENDANCE}/LeaveDeclineDialog.jsx`,
    `${ATTENDANCE}/LeaveRequestActions.jsx`,
    `${ATTENDANCE}/leaveRequestsCard.js`,
    `${ATTENDANCE}/LeaveDialog.jsx`,
    `${ATTENDANCE}/useLeaveDialog.js`,
    `${ATTENDANCE}/leaveForm.js`,
    `${ATTENDANCE}/useLeavePreview.js`,
    // My leave (CONTRACT 33): the page and its parts.
    `${LEAVE}/page.js`,
    `${LEAVE}/loading.js`,
    `${LEAVE}/LeaveSkeleton.jsx`,
    `${LEAVE}/LeaveNumbers.jsx`,
    `${LEAVE}/LeaveList.jsx`,
    `${LEAVE}/LeaveRow.jsx`,
    `${LEAVE}/AskLeaveButton.jsx`,
    `${LEAVE}/useLeaveFocus.js`,
    `${LEAVE}/leaveRowView.js`,
    `${LEAVE}/leaveListView.js`,
  ];

  it('are all there to measure', () => {
    expect(SCREENS.filter((file) => text(file) === '')).toEqual([]);
  });

  it('keep every function to 50 lines and every file to 300', () => {
    expect(SCREENS.flatMap(sizeProblems)).toEqual([]);
  });
});

describe("the leave requests' server code and routes", () => {
  const server = readdirSync(MODULE)
    .filter((name) => /^(?:leaveAsk[A-Za-z]*|migration022)\.js$/.test(name))
    .map((name) => `${MODULE}/${name}`);
  const routes = readdirSync(ROUTES, { recursive: true })
    .filter((name) => path.basename(name) === 'route.js')
    .map((name) => path.join(ROUTES, name));

  it('are all measured', () => {
    expect(server.length).toBeGreaterThanOrEqual(8);
    expect(routes.length).toBe(7);
  });

  it('keep every function to 50 lines and every file to 300', () => {
    expect([...server, ...routes].flatMap(sizeProblems)).toEqual([]);
  });
});

// Leave by hours (CONTRACT 32, Modules): its seven new files (LJ's model, LS's server helpers,
// LC's dialog model and fields) and every file it grows that was near the limit before it. LJ
// lists them all by name; LS and LC create theirs, and every one must be there by the join.
// LeaveFields.jsx (main function 114 lines, only gains <LeaveTimes>) is older and not here.
describe('the leave by hours code (CONTRACT 32, Modules)', () => {
  const NEW_FILES = [
    `${MODULE}/leaveHours.js`, // LJ
    `${MODULE}/calendarHours.js`, // LJ
    `${MODULE}/migration023.js`, // LS
    `${MODULE}/leaveHoursWrite.js`, // LS
    `${MODULE}/monthLeave.js`, // LS
    `${ATTENDANCE}/leaveHoursForm.js`, // LC
    `${ATTENDANCE}/LeaveTimes.jsx`, // LC
  ];
  const NEAR_LIMIT = [
    `${MODULE}/service.js`, // 301 before CONTRACT 32: LS brings it back to 300 or fewer
    `${MODULE}/breakFixes.js`,
    `${MODULE}/leave.js`,
    `${MODULE}/month.js`,
    `${MODULE}/monthExport.js`,
    'src/modules/reports/monthLog.js',
    `${MODULE}/calendar.js`,
    `${MODULE}/day.js`,
    'src/modules/dashboard/overview.js',
    `${MODULE}/breaks.js`,
    `${MODULE}/monthRules.js`,
    `${TODAY}/todayData.js`,
    `${ATTENDANCE}/dayRows.js`,
    `${ATTENDANCE}/leaveForm.js`,
    'src/app/(app)/log/logView.js',
  ];

  // Functions in those files already over 50 lines before CONTRACT 32 (22 Dec 2026), at their
  // size then: like LeaveFields and CheckInCard above they are older, so they may stay, but they
  // may not grow (the new code goes into helpers). Every file stays at 300 lines or fewer.
  const OLDER = {
    [`${MODULE}/service.js`]: { checkIn: 51 },
    'src/modules/reports/monthLog.js': { getMonthLog: 53 },
    'src/modules/dashboard/overview.js': { needsAttention: 56 },
    [`${MODULE}/monthRules.js`]: { classifyDay: 53 },
    [`${TODAY}/todayData.js`]: { loadToday: 114 },
    [`${ATTENDANCE}/dayRows.js`]: { kpis: 51 },
    'src/app/(app)/log/logView.js': { panelFooter: 51 },
  };
  /** A problem that counts: any file over 300, a function over 50 that isn't older, or grew. */
  const counts = (file, problem) => {
    const size = /'([^']+)' has too many lines \((\d+)\)/.exec(problem);
    return !size || Number(size[2]) > (OLDER[file]?.[size[1]] ?? 50);
  };
  const grownProblems = (file) => sizeProblems(file).filter((problem) => counts(file, problem));

  it('are all there to measure', () => {
    expect([...NEW_FILES, ...NEAR_LIMIT].filter((file) => text(file) === '')).toEqual([]);
  });

  it('keep every new function to 50 lines, the older ones from growing, every file to 300', () => {
    expect(NEW_FILES.flatMap(sizeProblems)).toEqual([]);
    expect(NEAR_LIMIT.flatMap(grownProblems)).toEqual([]);
  });

  it('still count an older function that grew, another over 50 and a file past 300', () => {
    const service = `${MODULE}/service.js`;
    const fn = (name, lines) => `x:1 Async function '${name}' has too many lines (${lines}).`;
    expect(counts(service, fn('checkIn', 51))).toBe(false);
    expect(counts(service, fn('checkIn', 52))).toBe(true);
    expect(counts(service, fn('checkOut', 51))).toBe(true);
    expect(counts(service, 'x:301 File has too many lines (301). Maximum allowed is 300.')).toBe(
      true,
    );
  });
});
