// The Attendance badge counts waiting leave requests (CONTRACT 30, Screens "Sidebar badge and
// bell"): getNavBadges adds attendance.countWaitingLeave({ viewer }) to `corrections`, as its own
// read beside the single badge SELECT (dashboard/repo.countNavBadges), only for people who can
// correct attendance. A count that answers 0 (before migration 022) or fails leaves every other
// badge as it was. The badge SELECT and the counts are faked: no database.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/lib/logger';

const fakes = vi.hoisted(() => ({
  countNavBadges: vi.fn(),
  countWaitingLeave: vi.fn(),
}));

vi.mock('@/modules/dashboard/repo', async (importOriginal) => ({
  ...(await importOriginal()),
  countNavBadges: fakes.countNavBadges,
}));
vi.mock('@/modules/attendance', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    attendance: { ...original.attendance, countWaitingLeave: fakes.countWaitingLeave },
  };
});
vi.mock('@/modules/settings', async (importOriginal) => {
  const original = await importOriginal();
  const getAll = async () => ({ timezone: 'Asia/Kolkata' });
  return { ...original, settings: { ...original.settings, getAll } };
});
vi.mock('@/modules/projectTasks', async (importOriginal) => {
  const original = await importOriginal();
  const countMineDue = async () => 0;
  return { ...original, projectTasks: { ...original.projectTasks, countMineDue } };
});

const { dashboard } = await import('@/modules/dashboard');

const person = (id, role, tracksAttendance = true) => ({
  id,
  role,
  status: 'active',
  tracksAttendance,
});
const hr = person(8, 'hr');
const ceo = person(9, 'admin', false);

beforeEach(() => {
  vi.restoreAllMocks();
  fakes.countNavBadges.mockReset().mockImplementation(async (scope) => ({
    edits: scope.edits === false ? 0 : 1,
    projects: scope.projects ? 2 : 0,
    corrections: scope.corrections ? 3 : 0,
    wfh: scope.corrections ? 4 : 0,
  }));
  fakes.countWaitingLeave.mockReset().mockResolvedValue(5);
});

describe('getNavBadges: waiting leave requests (CONTRACT 30)', () => {
  it('adds them to the Attendance badge for HR and Admins, counted for the viewer', async () => {
    expect(await dashboard.getNavBadges(hr)).toEqual({ requests: 0, corrections: 12, myTasks: 0 });
    expect(await dashboard.getNavBadges(ceo)).toMatchObject({ requests: 3, corrections: 12 });
    expect(fakes.countWaitingLeave.mock.calls).toEqual([[{ viewer: hr }], [{ viewer: ceo }]]);
  });

  it('never counts them for people who cannot correct attendance', async () => {
    expect(await dashboard.getNavBadges(person(10, 'pm', false))).toMatchObject({
      requests: 3,
      corrections: 0,
    });
    expect(await dashboard.getNavBadges(person(7, 'employee'))).toMatchObject({
      requests: 0,
      corrections: 0,
    });
    expect(fakes.countWaitingLeave).not.toHaveBeenCalled();
  });

  it('keeps the other counts when there are none (before migration 022 the count is 0)', async () => {
    fakes.countWaitingLeave.mockResolvedValue(0);
    expect(await dashboard.getNavBadges(hr)).toMatchObject({ corrections: 7 });
  });

  it('keeps every other badge when the leave count fails, with one warning', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    fakes.countWaitingLeave.mockRejectedValue(new Error('no such table'));
    expect(await dashboard.getNavBadges(ceo)).toEqual({ requests: 3, corrections: 7, myTasks: 0 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][1]).toBe('badges: could not count leave requests');
  });

  it('reads the leave count beside the badge SELECT, not after it', async () => {
    let release;
    fakes.countNavBadges.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ edits: 0, projects: 0, corrections: 0, wfh: 0 });
        }),
    );
    const pending = dashboard.getNavBadges(hr);
    await vi.waitFor(() => expect(fakes.countWaitingLeave).toHaveBeenCalledTimes(1));
    release();
    expect(await pending).toMatchObject({ corrections: 5 });
  });
});
