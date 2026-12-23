// POST /api/leave-requests/:id/cancel (attendance.self), no fields → LeaveRequest: the person
// cancels their own request while it waits (CONTRACT 30, L9). NOT_FOUND "That request no longer
// exists." (also someone else's, or an id that isn't plain digits), REQUEST_ALREADY_HANDLED,
// UPDATE_NEEDED. Counts as one of the 60 writes a minute.
import { withRoute } from '@/lib/route';
import { attendance } from '@/modules/attendance';
import { leaveAskActionSchema } from '@/modules/attendance/leaveAskSchemas';
import { countWrite, idFrom } from '../../../holidays/calendarRoute';

const GONE = 'That request no longer exists.';

export const POST = withRoute(
  { permission: 'attendance.self', body: leaveAskActionSchema },
  async ({ user, params, ip }) => {
    countWrite(user);
    return attendance.cancelLeaveRequest({ user, id: idFrom(params, GONE), ip });
  },
);
