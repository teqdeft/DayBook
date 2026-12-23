// GET /api/leave-requests/mine (attendance.self): the person's own requests as Today shows them
// (waiting ones, then those decided in the last 3 days) → { items: LeaveRequest[] }; never the
// entry's pay or HR's note (CONTRACT 30, API). UPDATE_NEEDED before migration 022. Counts as one
// of the person's 120 holiday and leave reads a minute.
import { withRoute } from '@/lib/route';
import { attendance } from '@/modules/attendance';
import { updateNeededError } from '@/modules/attendance/migration022';
import { countRead } from '../../holidays/calendarRoute';

export const GET = withRoute({ permission: 'attendance.self' }, async ({ user }) => {
  countRead(user);
  const items = await attendance.listMyLeaveRequests({ user });
  if (!items) throw updateNeededError();
  return { items };
});
