// Priority task API: GET/POST /api/projects/:id/tasks, PATCH/DELETE /api/project-tasks/:id and
// POST /api/project-tasks/:id/status — permissions, ids, validation and response shapes; CONTRACT
// 28: told, toldName and toldEarlierName, "Nothing to change." for the confirm fields alone, and
// Assign to me for an Admin who isn't a member; CONTRACT 29: POST /api/project-tasks/:id/work-status
// (who, the answer, 400, 403, 404, 409 and 429 after 60 a minute) and the status route's `undo`.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/lib/db';
import { resetRateLimitsForTests } from '@/lib/route';
import { setNowForTests } from '@/lib/time';
import { createUser, resetDatabase } from '../helpers/db.js';
import { addMembers, createProject } from './dashboardKit.js';

const jar = new Map();
const store = {
  get: (name) => (jar.has(name) ? { name, value: jar.get(name).value } : undefined),
  set: (name, value, options) => jar.set(name, { value, options }),
  delete: ({ name }) => jar.delete(name),
};
let sessionUser = null;

vi.mock('next/headers', () => ({ cookies: async () => store, headers: async () => new Headers() }));
vi.mock('@/modules/auth', () => ({ auth: { resolveSession: async () => sessionUser } }));
vi.mock('@/modules/reports', () => ({ reports: {} }));

const { encodeSessionCookie } = await import('@/lib/session');
const { env } = await import('@/lib/env');
const tasksRoute = await import('@/app/api/projects/[id]/tasks/route.js');
const taskRoute = await import('@/app/api/project-tasks/[id]/route.js');
const statusRoute = await import('@/app/api/project-tasks/[id]/status/route.js');
const workStatusRoute = await import('@/app/api/project-tasks/[id]/work-status/route.js');

const EXPIRES = new Date('2026-10-26T04:00:00Z');
let admin;
let pm;
let otherPm;
let hr;
let member;
let outsider;
let project;

function signInAs(user) {
  sessionUser = user && { ...user, status: user.status ?? 'active', sessionExpiresAt: EXPIRES };
  jar.set(env.SESSION_COOKIE_NAME, { value: encodeSessionCookie('tok', EXPIRES) });
}

async function call(handler, { method = 'GET', path, id, body, query = '' }) {
  const request = new Request(`${env.appOrigin}${path}${query}`, {
    method,
    headers: { origin: env.appOrigin, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const response = await handler(request, { params: Promise.resolve({ id: String(id) }) });
  return { status: response.status, json: await response.json() };
}

const list = (id, query) => call(tasksRoute.GET, { path: `/api/projects/${id}/tasks`, id, query });
const create = (id, body) =>
  call(tasksRoute.POST, { method: 'POST', path: `/api/projects/${id}/tasks`, id, body });
const patch = (id, body) =>
  call(taskRoute.PATCH, { method: 'PATCH', path: `/api/project-tasks/${id}`, id, body });
const destroy = (id) =>
  call(taskRoute.DELETE, { method: 'DELETE', path: `/api/project-tasks/${id}`, id });
const setStatus = (id, body) =>
  call(statusRoute.POST, { method: 'POST', path: `/api/project-tasks/${id}/status`, id, body });
const setWork = (id, status) =>
  call(workStatusRoute.POST, {
    method: 'POST',
    path: `/api/project-tasks/${id}/work-status`,
    id,
    body: { status },
  });

beforeAll(async () => {
  await resetDatabase();
  setNowForTests('2026-09-30T05:00:00Z');
  admin = await createUser({ name: 'Ada Admin', role: 'admin', tracksAttendance: false });
  pm = await createUser({ name: 'Pat Manager', role: 'pm', tracksAttendance: false });
  otherPm = await createUser({ name: 'Other PM', role: 'pm', tracksAttendance: false });
  hr = await createUser({ name: 'Hana HR', role: 'hr' });
  member = await createUser({ name: 'Mia Member' });
  outsider = await createUser({ name: 'Otto Outsider' });
  project = await createProject(pm, { name: 'lyra' });
  await addMembers(project, [member]);
});

beforeEach(() => {
  jar.clear();
  sessionUser = null;
});

describe('POST /api/projects/:id/tasks', () => {
  it('needs a signed-in person', async () => {
    expect((await create(project.id, { title: 'Hello' })).status).toBe(401);
  });

  it('lets the project PM and Admin create, with 201', async () => {
    signInAs(pm);
    const made = await create(project.id, {
      title: 'Fix login timeout',
      priority: 'p1',
      assigneeId: String(member.id),
    });
    expect(made.status).toBe(201);
    expect(made.json.data).toMatchObject({
      title: 'Fix login timeout',
      priority: 'p1',
      assignee: { id: member.id, name: 'Mia Member' },
    });
    signInAs(admin);
    expect((await create(project.id, { title: 'From Admin' })).status).toBe(201);
  });

  it('is forbidden for another PM, HR and employees', async () => {
    for (const user of [otherPm, hr, member]) {
      signInAs(user);
      const result = await create(project.id, { title: 'Nope' });
      expect(result.status).toBe(403);
      expect(result.json.error.code).toBe('FORBIDDEN');
    }
  });

  it('validates the body and the id', async () => {
    signInAs(pm);
    const bad = await create(project.id, { title: 'x', details: 'd'.repeat(1001), priority: 'p9' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.json.error.fields).sort()).toEqual(['details', 'priority', 'title']);
    const outsiderTask = await create(project.id, { title: 'For Otto', assigneeId: outsider.id });
    expect(outsiderTask.status).toBe(400);
    expect(outsiderTask.json.error.fields.assigneeId).toBeTruthy();
    expect((await create('1e3', { title: 'Hello' })).status).toBe(404);
    expect((await create('007', { title: 'Hello' })).status).toBe(404);
    expect((await create(999999, { title: 'Hello' })).status).toBe(404);
  });
});

describe('GET /api/projects/:id/tasks', () => {
  it('lists for members, PMs and Admin with paging', async () => {
    for (const user of [member, otherPm, admin]) {
      signInAs(user);
      const result = await list(project.id, '?limit=1');
      expect(result.status).toBe(200);
      expect(result.json.data).toHaveLength(1);
      expect(result.json.data[0].title).toBe('Fix login timeout');
      expect(result.json.page).toEqual({ limit: 1, offset: 0, total: 2 });
    }
  });

  it('is forbidden for people outside the project and rejects big limits', async () => {
    signInAs(outsider);
    expect((await list(project.id)).status).toBe(403);
    signInAs(hr);
    expect((await list(project.id)).status).toBe(403);
    signInAs(pm);
    expect((await list(project.id, '?limit=500')).status).toBe(400);
    expect((await list(project.id, '?status=closed')).status).toBe(400);
  });
});

describe('PATCH, DELETE and status', () => {
  it('edits, marks done, reopens and deletes for the project PM only', async () => {
    signInAs(pm);
    const made = await create(project.id, { title: 'Ship it', priority: 'p3' });
    const id = made.json.data.id;

    signInAs(otherPm);
    expect((await patch(id, { priority: 'p1' })).status).toBe(403);
    expect((await setStatus(id, { status: 'done' })).status).toBe(403);
    expect((await destroy(id)).status).toBe(403);
    signInAs(member);
    expect((await patch(id, { priority: 'p1' })).status).toBe(403);

    signInAs(pm);
    expect((await patch(id, {})).status).toBe(400);
    const edited = await patch(id, { priority: 'p1', details: 'Today' });
    expect(edited.status).toBe(200);
    expect(edited.json.data).toMatchObject({ priority: 'p1', details: 'Today' });
    expect((await setStatus(id, { status: 'finished' })).status).toBe(400);
    const done = await setStatus(id, { status: 'done' });
    expect(done.json.data).toMatchObject({ status: 'done', doneBy: pm.id });
    const open = await setStatus(id, { status: 'open' });
    expect(open.json.data.status).toBe('open');
    expect((await destroy(id)).json.data).toEqual({ id, deleted: true });
    expect((await destroy(id)).status).toBe(404);
    expect((await patch('abc', { title: 'Hello' })).status).toBe(404);
  });
});

describe('CONTRACT 28 fields', () => {
  it('answers create and PATCH with told, toldName and toldEarlierName', async () => {
    signInAs(pm);
    const made = await create(project.id, { title: 'Told shape', assigneeId: member.id });
    expect(made.json.data).toMatchObject({
      told: 'person',
      toldName: 'Mia Member',
      toldEarlierName: null,
    });
    const taken = await patch(made.json.data.id, { assigneeId: pm.id });
    expect(taken.status).toBe(200);
    expect(taken.json.data).toMatchObject({
      assigneeId: pm.id,
      told: null,
      toldName: null,
      toldEarlierName: 'Mia Member',
    });
  });

  it('says "Nothing to change." for the confirm fields alone', async () => {
    signInAs(pm);
    const made = await create(project.id, { title: 'Confirm only' });
    for (const body of [
      { shareConfirmed: true },
      { shareWith: member.id },
      { shareConfirmed: true, shareWith: '' },
      { addLinkFileIds: [], removeLinkFileIds: [], shareConfirmed: false },
    ]) {
      const result = await patch(made.json.data.id, body);
      expect(result.status).toBe(400);
      expect(result.json.error.message).toBe('Nothing to change.');
    }
    const bad = await patch(made.json.data.id, { title: 'Still fine', shareConfirmed: 'yes' });
    expect(bad.status).toBe(400);
    expect(bad.json.error.fields.shareConfirmed).toBe('Send true or false.');
  });

  it('lets an Admin who is not a member take a task, refusing a PM giving it to them', async () => {
    signInAs(pm);
    const made = await create(project.id, { title: 'For the Admin' });
    const refused = await patch(made.json.data.id, { assigneeId: admin.id });
    expect(refused.status).toBe(400);
    expect(refused.json.error.fields.assigneeId).toBe(
      'Pick someone who is on this project, or anyone on the project.',
    );
    signInAs(admin);
    const taken = await patch(made.json.data.id, { assigneeId: String(admin.id) });
    expect(taken.status).toBe(200);
    expect(taken.json.data.assignee).toMatchObject({ id: admin.id, isMember: true });
  });
});

describe('POST /api/project-tasks/:id/work-status (CONTRACT 29)', () => {
  let forMia;
  let forAnyone;

  beforeAll(async () => {
    signInAs(pm);
    forMia = (await create(project.id, { title: 'Status for Mia', assigneeId: member.id })).json
      .data.id;
    forAnyone = (await create(project.id, { title: 'Status for anyone' })).json.data.id;
  });

  beforeEach(() => resetRateLimitsForTests());

  it("lets the task's person set it, and answers the task's new work status", async () => {
    signInAs(member);
    const set = await setWork(forMia, 'in_progress');
    expect(set.status).toBe(200);
    expect(set.json.data).toEqual({
      id: forMia,
      status: 'open',
      workStatus: {
        status: 'in_progress',
        source: 'hand',
        on: '2026-09-30',
        byId: member.id,
        byName: 'Mia Member',
      },
      changed: true,
      toldNames: [],
    });
    expect((await setWork(forMia, 'in_progress')).json.data.changed).toBe(false);
    expect((await setWork(forMia, 'done')).json.data.toldNames).toEqual(['Pat Manager']);
    signInAs(pm);
    expect((await setWork(forMia, 'blocked')).json.data.workStatus.byId).toBe(pm.id);
  });

  it('answers 400 for a bad status and 404 for a bad id or a task they cannot see', async () => {
    signInAs(member);
    const bad = await setWork(forMia, 'finished');
    expect(bad.status).toBe(400);
    expect(bad.json.error.fields.status).toBe(
      'Status must be Pending, In progress, Blocked or Done.',
    );
    for (const id of ['abc', '007', 999999]) {
      const missing = await setWork(id, 'done');
      expect(missing.status).toBe(404);
      expect(missing.json.error.message).toBe("We couldn't find that task.");
    }
    for (const user of [outsider, hr]) {
      signInAs(user);
      expect((await setWork(forMia, 'done')).status).toBe(404);
    }
  });

  it('answers 403 to another PM and to a member on an Anyone task', async () => {
    signInAs(otherPm);
    const other = await setWork(forMia, 'done');
    expect(other.status).toBe(403);
    expect(other.json.error.message).toBe(
      "Only the person this task is for, the project's PM or an Admin can change its status.",
    );
    signInAs(member);
    const anyone = await setWork(forAnyone, 'done');
    expect(anyone.status).toBe(403);
    expect(anyone.json.error.message).toBe(
      "Only the project's PM or an Admin can change the status of a task for anyone.",
    );
    signInAs(admin);
    expect((await setWork(forAnyone, 'done')).status).toBe(200);
  });

  it('answers 409 for a completed task and a Completed project', async () => {
    signInAs(pm);
    const made = (await create(project.id, { title: 'Soon done', assigneeId: member.id })).json
      .data;
    await setStatus(made.id, { status: 'done' });
    const done = await setWork(made.id, 'blocked');
    expect(done.status).toBe(409);
    expect(done.json.error).toMatchObject({
      code: 'TASK_COMPLETED',
      message: "This task is already completed, so its status can't change.",
    });
    await db('projects').where({ id: project.id }).update({ status: 'completed' });
    const closed = await setWork(forMia, 'done');
    await db('projects').where({ id: project.id }).update({ status: 'active' });
    expect(closed.status).toBe(409);
    expect(closed.json.error).toMatchObject({
      code: 'PROJECT_NOT_ACTIVE',
      message: "This project is completed, so task statuses can't change.",
    });
  });

  it('answers 429 after 60 a minute per person', async () => {
    signInAs(outsider);
    for (let count = 0; count < 60; count += 1) {
      expect((await setWork(999999, 'done')).status).toBe(404);
    }
    const limited = await setWork(999999, 'done');
    expect(limited.status).toBe(429);
    expect(limited.json.error.code).toBe('RATE_LIMITED');
    signInAs(member);
    expect((await setWork(forMia, 'pending')).status).toBe(200);
  });
});

describe("the status route's undo (CONTRACT 29)", () => {
  it('keeps Reported done on an Undo, and moves a plain Reopen to In progress', async () => {
    signInAs(pm);
    const id = (await create(project.id, { title: 'Undo me', assigneeId: member.id })).json.data.id;
    signInAs(member);
    await setWork(id, 'done');
    signInAs(pm);
    await setStatus(id, { status: 'done' });
    const undone = await setStatus(id, { status: 'open', undo: true });
    expect(undone.status).toBe(200);
    expect(undone.json.data).toMatchObject({ status: 'open', workStatus: { status: 'done' } });
    await setStatus(id, { status: 'done' });
    const reopened = await setStatus(id, { status: 'open' });
    expect(reopened.json.data.workStatus).toMatchObject({ status: 'in_progress', byId: pm.id });
    const bad = await setStatus(id, { status: 'done', undo: 'yes' });
    expect(bad.status).toBe(400);
    expect(bad.json.error.fields.undo).toBe('Send true or false.');
  });
});
