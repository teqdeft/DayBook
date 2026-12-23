// POST /api/leave-requests/:id/decline (attendance.correct), body { reply? } (at most 300
// characters, shown to the person) → LeaveRequest (CONTRACT 30, L9). NOT_FOUND "That request no
// longer exists.", FORBIDDEN (their own), REQUEST_ALREADY_HANDLED, VALIDATION_FAILED,
// UPDATE_NEEDED. Counts as one of the 60 writes a minute.
import { withRoute } from '@/lib/route';
import { attendance } from '@/modules/attendance';
import { leaveAskDeclineSchema } from '@/modules/attendance/leaveAskSchemas';
import { countWrite, idFrom } from '../../../holidays/calendarRoute';

const GONE = 'That request no longer exists.';

export const POST = withRoute(
  { permission: 'attendance.correct', body: leaveAskDeclineSchema },
  async ({ user, body, params, ip }) => {
    countWrite(user);
    const id = idFrom(params, GONE);
    return attendance.declineLeaveRequest({ actor: user, id, reply: body.reply, ip });
  },
);
