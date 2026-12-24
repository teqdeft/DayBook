// The size guide (CONTRACT 3: files under ~300 lines, functions under ~50) for the 1.16 Requests
// code (CONTRACT 33), as tests/unit/leaveCodeSize.test.js measures the leave code: ESLint's own
// size rules, every line from a function's first to its last. Review r33 found the release had
// added or grown functions past 50: the Seen tracker (69), the list's Actions (62), Approve edit
// (60, 50 or fewer in 1.15), Create project (51) and the correction's buttons (98 in 1.15, 114).
// They are split since (createDwell and createWatch, one action component per kind, useApprove,
// useDeclining, useCorrectionDecision and CorrectionDeclineDialog). Functions over 50 before 1.16
// may stay at their size then, but they may not grow.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

const REQUESTS = 'src/app/(app)/requests';
const ATTENDANCE = 'src/app/(app)/attendance';
const MODULE = 'src/modules/requests';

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

/** Every script file of a folder (not its subfolders). */
const scriptsOf = (dir) =>
  readdirSync(dir)
    .filter((name) => /\.jsx?$/.test(name))
    .map((name) => `${dir}/${name}`);

const FILES = [
  ...scriptsOf(REQUESTS),
  ...scriptsOf(MODULE),
  `${ATTENDANCE}/RequestsLine.jsx`,
  `${ATTENDANCE}/CorrectionActions.jsx`,
  `${ATTENDANCE}/CorrectionDeclineDialog.jsx`,
  `${ATTENDANCE}/useCorrectionDecision.js`,
  `${ATTENDANCE}/WfhRequestActions.jsx`,
  `${ATTENDANCE}/attendanceData.js`,
  `${ATTENDANCE}/page.js`,
  'src/app/api/request-views/route.js',
  'src/modules/dashboard/requestCounts.js',
  'src/modules/dashboard/requestCountsRepo.js',
];

// Over 50 lines before 1.16 (HEAD 2c20f4e, measured the same way), at their size then.
const OLDER = {
  [`${REQUESTS}/DeclineDialog.jsx`]: { DeclineDialog: 103 },
  [`${REQUESTS}/RequestsSkeleton.jsx`]: { RequestsSkeleton: 59 },
  [`${ATTENDANCE}/WfhRequestActions.jsx`]: { WfhRequestActions: 143 },
  [`${ATTENDANCE}/attendanceData.js`]: { loadAttendance: 81 },
};

/** A problem that counts: any file over 300, a function over 50 that isn't older, or grew. */
const counts = (file, problem) => {
  const size = /'([^']+)' has too many lines \((\d+)\)/.exec(problem);
  return !size || Number(size[2]) > (OLDER[file]?.[size[1]] ?? 50);
};

describe('the 1.16 Requests code (CONTRACT 3, CONTRACT 33)', () => {
  it('is all there to measure', () => {
    expect(FILES.filter((file) => text(file) === '')).toEqual([]);
    expect(FILES.length).toBeGreaterThanOrEqual(39);
  });

  it('keeps every new function to 50 lines, the older ones from growing, every file to 300', () => {
    const problems = FILES.flatMap((file) =>
      sizeProblems(file).filter((problem) => counts(file, problem)),
    );
    expect(problems).toEqual([]);
  });

  it('still counts a function that grew, a new one over 50 and a file past 300', () => {
    const fn = (name, lines) => `x:1 Function '${name}' has too many lines (${lines}).`;
    const dialog = `${REQUESTS}/DeclineDialog.jsx`;
    expect(counts(dialog, fn('DeclineDialog', 103))).toBe(false);
    expect(counts(dialog, fn('DeclineDialog', 104))).toBe(true);
    expect(counts(`${REQUESTS}/useSeen.js`, fn('createSeenTracker', 69))).toBe(true);
    expect(counts(dialog, 'x:301 File has too many lines (301). Maximum allowed is 300.')).toBe(
      true,
    );
  });
});
