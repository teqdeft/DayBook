// POST /api/project-tasks/:id/work-status { status: 'pending' | 'in_progress' | 'blocked' | 'done' }
// (CONTRACT 29, Who may set it, and the route): the Status control of the task window. Signed in;
// the service checks who may change it (the task's person, the project's PM or an Admin), then the
// task's state. Answers 200 { data: { id, status, workStatus, changed, toldNames } }. 60 a minute
// per person (per person, not per IP: behind the office network everyone shares one address).
import { AppError } from '@/lib/errors';
import { checkRateLimit, withRoute } from '@/lib/route';
import { projectTasks } from '@/modules/projectTasks';
import { projectTaskWorkStatusSchema, routeId } from '@/modules/projectTasks/schemas';

const PER_PERSON = { key: 'project-task-work-status', limit: 60, windowMs: 60_000 };
const ROUTE = '/api/project-tasks/[id]/work-status';

export const POST = withRoute(
  { permission: 'signed_in', body: projectTaskWorkStatusSchema },
  async ({ user, params, body, ip }) => {
    checkRateLimit(PER_PERSON, ROUTE, `user:${user.id}`);
    const id = routeId(params);
    if (!id) throw new AppError('NOT_FOUND', { message: "We couldn't find that task." });
    return projectTasks.setWorkStatus({ user, id, status: body.status, ip });
  },
);
