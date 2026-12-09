// Shared pieces for tests/services/migration021.test.js (CONTRACT 29, "Data"): what migration 021
// must add to project_tasks and what 1.13 had there, read back from information_schema in a way
// MySQL 8.4 and MariaDB 10.4 both answer alike, and the tasks the tests keep across up and down.
import { db } from '@/lib/db';
import { constraintsOf, foreignKeysOf, indexesOf } from './migration018Kit.js';
import { columnsOf } from './migration019Kit.js';

export const MIGRATION = '021_task_work_status.js';
export const TABLE = 'project_tasks';
export const STAMP = new Date('2026-12-07T09:30:00Z'); // when a hand status was set (UTC)

const BIG = 'bigint unsigned';

/** The three columns 021 adds: [type, nullable, default] as migration019Kit's columnsOf reads. */
export const COLUMNS = {
  work_status: ["enum('pending','in_progress','blocked','done')", 'YES', null],
  work_status_at: ['datetime', 'YES', null],
  work_status_by: [BIG, 'YES', null],
};
export const COLUMN_NAMES = Object.keys(COLUMNS);

// InnoDB generated it for 008's created_by foreign key; 021's first key takes its place.
export const CREATED_BY_KEY = 'project_tasks_created_by_foreign';

/** 1.13's keys of project_tasks (008 and 015), by name: [unique, columns]. */
export const KEYS_1_13 = {
  project_tasks_project_id_status_priority_index: [false, ['project_id', 'status', 'priority']],
  project_tasks_assignee_id_status_index: [false, ['assignee_id', 'status']],
  project_tasks_project_id_status_done_at_index: [false, ['project_id', 'status', 'done_at']],
  project_tasks_done_by_foreign: [false, ['done_by']],
  project_tasks_updated_by_foreign: [false, ['updated_by']],
  [CREATED_BY_KEY]: [false, ['created_by']],
};

/** The keys 021 adds (InnoDB adds the third, for the foreign key). */
export const NEW_KEYS = {
  project_tasks_created_by_status_done_at_index: [false, ['created_by', 'status', 'done_at']],
  project_tasks_assignee_id_status_done_at_index: [false, ['assignee_id', 'status', 'done_at']],
  project_tasks_work_status_by_foreign: [false, ['work_status_by']],
};

const RESTRICT = (column) => [column, 'users', 'RESTRICT'];

/** 1.13's foreign keys of project_tasks: [column, referenced table, ON DELETE]. */
export const FOREIGN_KEYS_1_13 = {
  project_tasks_project_id_foreign: ['project_id', 'projects', 'CASCADE'],
  project_tasks_assignee_id_foreign: RESTRICT('assignee_id'),
  project_tasks_done_by_foreign: RESTRICT('done_by'),
  project_tasks_created_by_foreign: RESTRICT('created_by'),
  project_tasks_updated_by_foreign: RESTRICT('updated_by'),
};
export const WORK_STATUS_BY_FK = 'project_tasks_work_status_by_foreign';

const withoutKey = (keys, name) =>
  Object.fromEntries(Object.entries(keys).filter(([k]) => k !== name));

/**
 * Every part of 021 is there (asserted with `expect`). `createdByKey`: whether the single-column
 * created_by key may still be there (a key down put back stays after the next up, see the test).
 */
export async function expectSchema(expect, { createdByKey = false } = {}) {
  expect(await columnsOf(TABLE, COLUMN_NAMES)).toEqual(COLUMNS);
  const keys = await indexesOf(TABLE);
  const legacy = createdByKey ? KEYS_1_13 : withoutKey(KEYS_1_13, CREATED_BY_KEY);
  expect(keys).toEqual({ ...legacy, ...NEW_KEYS });
  expect(await foreignKeysOf(TABLE)).toEqual({
    ...FOREIGN_KEYS_1_13,
    [WORK_STATUS_BY_FK]: RESTRICT('work_status_by'),
  });
  expect((await constraintsOf(TABLE))[WORK_STATUS_BY_FK]).toBe('FOREIGN KEY');
}

/** project_tasks as 1.13 made it: no 021 column or key, a key on created_by, every foreign key. */
export async function expectNoSchema(expect) {
  expect(await columnsOf(TABLE, COLUMN_NAMES)).toEqual({});
  expect(await indexesOf(TABLE)).toEqual(KEYS_1_13);
  expect(await foreignKeysOf(TABLE)).toEqual(FOREIGN_KEYS_1_13);
}

/** The keys of project_tasks whose first column is created_by. */
export async function createdByKeys() {
  const keys = await indexesOf(TABLE);
  return Object.keys(keys).filter((name) => keys[name][1][0] === 'created_by');
}

/** The tasks of one project in 1.13's columns (the hand statuses left out), in id order. */
export function tasksOf(projectId) {
  return db('projectTasks')
    .where({ projectId })
    .orderBy('id')
    .select(
      'id',
      'title',
      'priority',
      'assigneeId',
      'status',
      'doneAt',
      'doneBy',
      'createdBy',
      'dueDate',
      'updatedAt',
    );
}

/** The hand statuses of the given tasks, by id (021's columns). */
export async function handsOf(ids) {
  const rows = await db('projectTasks')
    .whereIn('id', ids)
    .orderBy('id')
    .select('id', 'workStatus', 'workStatusAt', 'workStatusBy');
  return Object.fromEntries(rows.map(({ id, ...hand }) => [id, hand]));
}
