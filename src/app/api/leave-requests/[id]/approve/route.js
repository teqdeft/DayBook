// POST /api/leave-requests/:id/approve (attendance.correct), body { fromDate, toDate?, part, paid,
// leaveType, note?, fromTime?, toTime? } (Mark leave's fields without the person; the times of
// leave by hours, CONTRACT 32) → { request, entry }: HR or an Admin approves with their own days,
// type and pay; the leave is marked as Mark leave does (CONTRACT 30, L7). NOT_FOUND "That request
// no longer exists.", FORBIDDEN (their own), REQUEST_ALREADY_HANDLED, CONFLICT (their leave,
// another waiting request, not tracked), VALIDATION_FAILED, UPDATE_NEEDED. Counts as one of the 60
// writes a minute.
import { withRoute } from '@/lib/route';
import { attendance } from '@/modules/attendance';
import { leaveAskApproveSchema } from '@/modules/attendance/leaveAskSchemas';
import { countWrite, idFrom } from '../../../holidays/calendarRoute';

const GONE = 'That request no longer exists.';

export const POST = withRoute(
  { permission: 'attendance.correct', body: leaveAskApproveSchema },
  async ({ user, body, params, ip }) => {
    countWrite(user);
    return attendance.approveLeaveRequest({ actor: user, id: idFrom(params, GONE), ...body, ip });
  },
);
