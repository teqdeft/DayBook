// GET /api/leave-requests?limit= (attendance.correct): HR's Leave requests card, waiting requests
// first, then those handled in the last 7 days → { items: LeaveRequest[] (with user), total,
// waiting }; an Admin's only for Admins (CONTRACT 30, API). POST /api/leave-requests
// (attendance.self), body { fromDate, toDate?, part?, fromTime?, toTime?, leaveType, reason? } →
// 201 LeaveRequest: a person asks HR for leave (part 'hours' needs both times, CONTRACT 32).
// FORBIDDEN, VALIDATION_FAILED, CONFLICT (their leave, no approver), REQUEST_ALREADY_PENDING,
// UPDATE_NEEDED (before migration 022). RATE_LIMITED past 120 reads or 60 writes a minute for one
// person (holidays and leave together).
import { withRoute } from '@/lib/route';
import { attendance } from '@/modules/attendance';
import { leaveAskListSchema, leaveAskSchema } from '@/modules/attendance/leaveAskSchemas';
import { updateNeededError } from '@/modules/attendance/migration022';
import { countRead, countWrite } from '../holidays/calendarRoute';

export const GET = withRoute(
  { permission: 'attendance.correct', query: leaveAskListSchema },
  async ({ user, query }) => {
    countRead(user);
    const list = await attendance.listLeaveRequests({ viewer: user, limit: query.limit });
    if (!list) throw updateNeededError();
    return list;
  },
);

export const POST = withRoute(
  { permission: 'attendance.self', body: leaveAskSchema, status: 201 },
  async ({ user, body, ip }) => {
    countWrite(user);
    return attendance.requestLeave({ user, ...body, ip });
  },
);
