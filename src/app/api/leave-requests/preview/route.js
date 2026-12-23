// GET /api/leave-requests/preview?fromDate=&toDate=&part=&fromTime=&toTime= (attendance.self): the
// Ask for leave dialog's live line for the person's own days → { workingDays, split, offDays,
// checkedInToday, overlap, shift, hours } (CONTRACT 30, L10; the times and hours of leave by hours,
// CONTRACT 32); it never writes. FORBIDDEN, VALIDATION_FAILED (under fromDate, toDate or part),
// UPDATE_NEEDED. Counts as one of the 120 reads a minute.
import { withRoute } from '@/lib/route';
import { attendance } from '@/modules/attendance';
import { leaveAskPreviewSchema } from '@/modules/attendance/leaveAskSchemas';
import { countRead } from '../../holidays/calendarRoute';

export const GET = withRoute(
  { permission: 'attendance.self', query: leaveAskPreviewSchema },
  async ({ user, query }) => {
    countRead(user);
    return attendance.previewMyLeave({ user, ...query });
  },
);
