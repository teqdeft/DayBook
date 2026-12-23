// Leave requests never go to Slack or the AI (CONTRACT 30, Rules, Nothing to Slack or AI, "Leave
// requests"), a scan of the source, sentence by sentence: no leave-request file imports Slack,
// queueDm or the AI; the table's two spellings appear only in the allowed files; the pattern of
// the leave-request names matches none of the scanned files (the ai*, slack and worker/jobs
// folders, hrSummary*, every file importing Slack or the AI, every attendance file importing
// ./reminders or ./reminderMessages, found by reading the imports); the two exceptions by file
// name, with only their allowed words removed; and the scan reads at least the ten attendance files
// of 4d78ca2, so it can't silently find nothing. Leave by hours (CONTRACT 32 H39): the PM's team
// board tag (H44) and history carry the times but never the type, pay, reason or note; the HR
// morning summary's Slack text names hours as H39 says (plain spaces) and nothing more; and
// migration023.js doesn't name a leave table. (The PM's Leave and holidays card, listOnLeave and
// listUpcomingLeave, reads the database: tests/services/leaveHours.test.js checks it.)
import fs from 'node:fs';
import path from 'node:path';
import dayjs from 'dayjs';
import { describe, expect, it } from 'vitest';
import { personDay } from '@/modules/attendance/calendar';
import { morningFacts } from '@/modules/attendance/hrSummaryData';
import { morningMessage } from '@/modules/attendance/hrSummaryText';
import { buildHistory } from '@/modules/dashboard/history';
import { leaveTag, offTagOf } from '@/modules/dashboard/teamBoard';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PATTERN =
  /leave_?[Rr]equest|LeaveRequest|leaveAsk|listWaitingLeave|waitingAskUserIds|countWaitingLeave|leaveApproverOf/;
const TABLE_WORDS = /leave_requests|leaveRequests/;
const IMPORTS_SLACK = /['"]@\/modules\/slack(?:\/[^'"]*)?['"]|['"]\.\.\/slack(?:\/[^'"]*)?['"]/;
const IMPORTS_AI =
  /['"]@\/modules\/ai[A-Za-z]*(?:\/[^'"]*)?['"]|['"]\.\.\/ai[A-Za-z]*(?:\/[^'"]*)?['"]/;
const IMPORTS_REMINDERS = /['"]\.\/(?:reminders|reminderMessages)(?:\.js)?['"]/;
const QUEUE_DM = /queueDm/;

/** The words each exception may hold, removed before matching (and nothing else). */
const EXCEPTIONS = {
  'src/modules/attendance/checkinReminders.js': ['waitingAskUserIds', './leaveAskReads'],
  'src/modules/reports/missedReport.js': ['listWaitingLeave'],
};

/** The files allowed to name the table (`leave_requests` or `leaveRequests`). */
const TABLE_FILES = [
  /^src\/modules\/attendance\/(?:leaveAsk[A-Za-z]*|migration022)\.js$/,
  /^src\/app\/api\/leave-requests\//,
  /^src\/app\/\(app\)\/today\/(?:todayLeave\.js|LeaveLinks\.jsx|leaveAskOptions\.js|leaveAskForm\.js|LeaveAskDialog\.jsx|LeaveAskCancelDialog\.jsx|SickToday\.jsx|CheckInCard\.jsx)$/,
  /^src\/app\/\(app\)\/attendance\/(?:page\.js|attendanceData\.js|dayRows\.js|LeaveDialog\.jsx|LeaveFields\.jsx|leaveForm\.js|useLeavePreview\.js|leaveRequestsCard\.js|LeaveRequestsCard\.jsx|LeaveRequestActions\.jsx|LeaveDeclineDialog\.jsx)$/,
];

/** The ten attendance files of 4d78ca2 that import Slack or the reminders. */
const TEN = [
  'checkinReminders',
  'corrections',
  'decisions',
  'hrSummary',
  'hrSummaryText',
  'reminderExports',
  'reminderMessages',
  'reminders',
  'wfh',
  'wfhDecisions',
].map((name) => `src/modules/attendance/${name}.js`);

/** Every .js and .jsx file under a folder of the project, as paths from the root. */
function sourceFiles(folder) {
  const found = [];
  for (const entry of fs.readdirSync(path.join(ROOT, folder), { withFileTypes: true })) {
    const relative = `${folder}/${entry.name}`;
    if (entry.isDirectory()) found.push(...sourceFiles(relative));
    else if (/\.jsx?$/.test(entry.name)) found.push(relative);
  }
  return found;
}

const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** The text matched against the pattern: an exception's allowed words removed, nothing more. */
function scanText(file, text = read(file)) {
  let result = text;
  for (const word of EXCEPTIONS[file] ?? []) result = result.split(word).join('');
  return result;
}

const ALL = sourceFiles('src');
const AI_FOLDERS = fs
  .readdirSync(path.join(ROOT, 'src/modules'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name.startsWith('ai'))
  .map((entry) => `src/modules/${entry.name}`);

/** The files the pattern must not match, found by folder, name and imports. */
function scannedFiles() {
  const byFolder = [...AI_FOLDERS, 'src/modules/slack', 'src/worker/jobs'].flatMap(sourceFiles);
  const byName = ALL.filter((file) => /^src\/modules\/attendance\/hrSummary[^/]*\.js$/.test(file));
  const byImport = ALL.filter((file) => {
    const text = read(file);
    if (IMPORTS_SLACK.test(text) || IMPORTS_AI.test(text)) return true;
    return file.startsWith('src/modules/attendance/') && IMPORTS_REMINDERS.test(text);
  });
  return [...new Set([...byFolder, ...byName, ...byImport])].sort();
}

describe('the scan reads what it should', () => {
  const scanned = scannedFiles();

  it('reads at least the ten attendance files of 4d78ca2, the ai*, slack and job folders', () => {
    for (const file of TEN) expect(scanned, file).toContain(file);
    expect(AI_FOLDERS).toEqual(
      expect.arrayContaining(['src/modules/ai', 'src/modules/aiAsk', 'src/modules/aiSummaries']),
    );
    for (const folder of [...AI_FOLDERS, 'src/modules/slack', 'src/worker/jobs']) {
      expect(sourceFiles(folder).length, folder).toBeGreaterThan(0);
      for (const file of sourceFiles(folder)) expect(scanned, file).toContain(file);
    }
    expect(scanned.length).toBeGreaterThan(40);
  });

  it('finds the importers by reading the imports (pages and routes included)', () => {
    expect(scanned).toContain('src/modules/attendance/checkinReminders.js');
    expect(scanned).toContain('src/app/api/slack/channels/route.js');
    expect(scanned).toContain('src/modules/users/slackSync.js');
    expect(scanned).toContain('src/modules/reports/submit.js');
  });

  it('removes only the allowed words of the two exceptions', () => {
    const file = 'src/modules/attendance/checkinReminders.js';
    expect(
      PATTERN.test(scanText(file, "import { waitingAskUserIds } from './leaveAskReads';")),
    ).toBe(false);
    expect(PATTERN.test(scanText(file, 'waitingAskUserIds(date); listWaitingLeave'))).toBe(true);
    expect(PATTERN.test(scanText(file, '// a leaveRequest'))).toBe(true);
    const missed = 'src/modules/reports/missedReport.js';
    expect(PATTERN.test(scanText(missed, 'attendance.listWaitingLeave({ date })'))).toBe(false);
    expect(PATTERN.test(scanText(missed, 'attendance.waitingAskUserIds(date)'))).toBe(true);
    // Elsewhere nothing is removed.
    expect(PATTERN.test(scanText('src/modules/attendance/wfh.js', 'waitingAskUserIds'))).toBe(true);
  });
});

describe('no leave request reaches Slack or the AI', () => {
  it('the pattern matches none of the scanned files', () => {
    const found = scannedFiles().filter((file) => PATTERN.test(scanText(file)));
    expect(found).toEqual([]);
  });

  it('no leave-request file imports Slack, queueDm or the AI', () => {
    const leaveFiles = ALL.filter(
      (file) =>
        file.startsWith('src/app/api/leave-requests/') ||
        PATTERN.test(scanText(file)) ||
        TABLE_WORDS.test(read(file)),
    );
    for (const file of [
      'src/modules/attendance/leaveAskRules.js',
      'src/modules/attendance/leaveAskRepo.js',
      'src/modules/attendance/leaveAskClose.js',
      'src/modules/attendance/leaveAsks.js',
      'src/modules/attendance/leaveAskDecisions.js',
      'src/modules/attendance/leaveAskReads.js',
      'src/modules/attendance/leaveAskSchemas.js',
      'src/modules/attendance/leaveAskExports.js',
      'src/app/api/leave-requests/route.js',
      'src/app/api/leave-requests/[id]/approve/route.js',
    ]) {
      expect(leaveFiles, file).toContain(file);
    }
    const bad = leaveFiles.filter((file) => {
      const text = read(file);
      return IMPORTS_SLACK.test(text) || IMPORTS_AI.test(text) || QUEUE_DM.test(text);
    });
    expect(bad).toEqual([]);
  });

  it('names the table only in the allowed files', () => {
    const found = ALL.filter((file) => TABLE_WORDS.test(read(file)));
    expect(found).toContain('src/modules/attendance/leaveAskRepo.js');
    const outside = found.filter((file) => !TABLE_FILES.some((allowed) => allowed.test(file)));
    expect(outside).toEqual([]);
  });

  it("checkinReminders' comments say leave request with a space", () => {
    const text = read('src/modules/attendance/checkinReminders.js');
    expect(text).toContain('waitingAskUserIds');
    expect(text).toMatch(/leave request/);
    expect(text).not.toMatch(/leave_?[Rr]equest|LeaveRequest/);
  });
});

describe('leave by hours stays private (CONTRACT 32 H39)', () => {
  const TZ = 'Asia/Kolkata';
  const DAY = '2026-12-14';
  const SETTINGS = {
    timezone: TZ,
    workingDays: [1, 2, 3, 4, 5],
    officeStart: '09:30',
    officeEnd: '18:30',
    lateAfter: '09:30',
  };
  const PERSON = { id: 7, role: 'employee', tracksAttendance: true };
  // What HR knows about the leave: the reader below must drop all of it but the times.
  const SECRET = { paid: false, leaveType: 'sick', note: 'Hospital visit', reason: 'Scan' };
  const SECRET_WORDS = /sick|Sick|paid|leaveType|Hospital|Scan|note|reason/;
  const dayWith = (fromTime, toTime) =>
    personDay({
      date: DAY,
      person: PERSON,
      settings: SETTINGS,
      leave: { id: 3, part: 'hours', fromTime, toTime, ...SECRET },
      leaveDetail: true,
    });
  const at = (clock) => dayjs(`${DAY}T${clock}:00+05:30`);

  it("the PM's team board tags carry the times only (H21, H44)", () => {
    const afternoon = leaveTag({ day: dayWith('14:00', '16:00'), at: at('14:30'), tz: TZ });
    expect(afternoon).toEqual({ label: 'On leave until 4:00\u00a0PM', tone: 'teal' });
    const morning = offTagOf({ presence: 'on_leave', day: dayWith('09:30', '11:30') });
    expect(morning).toEqual({ label: 'On leave until 11:30\u00a0AM', tone: 'teal' });
    expect(JSON.stringify([afternoon, morning])).not.toMatch(SECRET_WORDS);
  });

  it("the PM's history row says the times, never the type, pay or note", () => {
    const [row] = buildHistory({
      days: [DAY],
      attendance: [],
      reports: [],
      entries: [],
      revisions: [],
      profile: { tracksAttendance: true },
      ctx: { today: '2026-12-15', tz: TZ, settings: SETTINGS, due: null, now: new Date() },
      dayOf: () => dayWith('09:30', '11:30'),
    });
    expect(row).toMatchObject({ where: 'on_leave', whereNote: '9:30\u00a0AM to 11:30\u00a0AM' });
    expect(JSON.stringify(row)).not.toMatch(SECRET_WORDS);
  });

  it("the HR morning summary's Slack text names hours as H39 says, and nothing more", () => {
    const rohit = { id: 8, name: 'Rohit Verma', role: 'employee', tracksAttendance: true };
    const simran = { id: 9, name: 'Simran Kaur', role: 'employee', tracksAttendance: true };
    const day = { 8: dayWith('09:30', '11:30'), 9: dayWith('14:00', '16:00') };
    const leaveOf = (user, fromTime, toTime) => ({
      user,
      part: 'hours',
      fromTime,
      toTime,
      checkedIn: false,
      ...SECRET,
    });
    const data = {
      today: DAY,
      at: at('10:00').toDate(),
      settings: SETTINGS,
      items: [rohit, simran].map((user) => ({
        user,
        day: day[user.id],
        where: user.id === 8 ? 'on_leave' : 'not_checked_in',
        lateMinutes: 0,
        attendance: null,
      })),
      onLeave: [leaveOf(rohit, '09:30', '11:30'), leaveOf(simran, '14:00', '16:00')],
      missing: [],
    };
    const facts = morningFacts(data, { id: 1, role: 'hr' }, { corrections: 0, wfh: 0 });
    const { slack, body, title } = morningMessage(facts, { origin: 'https://daybook.test' });
    expect(slack).toContain(
      '*On leave (2):* Rohit Verma, until 11:30 AM, Simran Kaur, 2:00 PM to 4:00 PM',
    );
    expect(slack).not.toContain('\u00a0');
    expect(`${slack}${body}${title}`).not.toMatch(SECRET_WORDS);
  });

  it("migration023.js doesn't name a leave table", () => {
    const text = read('src/modules/attendance/migration023.js');
    expect(text).not.toMatch(/leave_entries|leaveEntries|leave_requests|leaveRequests/);
    expect(TABLE_WORDS.test(text)).toBe(false);
  });
});
