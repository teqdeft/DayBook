// POST /api/leave-requests/sick-today (attendance.self), body { note? } → 201 LeaveRequest: a
// request for the company's today, full day, sick; the server picks the date (CONTRACT 30, L5).
// As POST /api/leave-requests, plus VALIDATION_FAILED "Today isn't a working day for you." and
// CONFLICT "You're already on leave today." / "You've checked in today. To go home sick, ask for
// the second half." Counts as one of the 60 writes a minute.
import { withRoute } from '@/lib/route';
import { attendance } from '@/modules/attendance';
import { sickTodaySchema } from '@/modules/attendance/leaveAskSchemas';
import { countWrite } from '../../holidays/calendarRoute';

export const POST = withRoute(
  { permission: 'attendance.self', body: sickTodaySchema, status: 201 },
  async ({ user, body, ip }) => {
    countWrite(user);
    return attendance.sickToday({ user, note: body.note, ip });
  },
);
