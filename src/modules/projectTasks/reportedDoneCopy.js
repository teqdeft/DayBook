// The words and links of the task notices (CONTRACT 29, The reported-done notice; CONTRACT 30, The
// blocked notice): "Simran Kaur says a task is done" · "Login page · acme-store. Open it to
// complete it.", "Simran Kaur says a task is blocked" · "Stock sync · acme-store. Open it to
// help.", and per recipient the place they find the task: Given by me for its creator, Mine for
// its person (on the notice's tab), else the board with the window open. Pure.
import { fit } from './messages';

const TITLE_MAX = 200;
const BODY_MAX = 500;

/**
 * The reported-done notice's title and body, cut to the notifications table's sizes.
 * @param {{ name: string, taskTitle: string, projectName: string }} args name: the full name of
 *   the person behind the new status
 * @returns {{ title: string, body: string }}
 */
export function reportedDoneText({ name, taskTitle, projectName }) {
  return {
    title: fit(`${name} says a task is done`, TITLE_MAX),
    body: fit(`${taskTitle} · ${projectName}. Open it to complete it.`, BODY_MAX),
  };
}

/**
 * The blocked notice's title and body (CONTRACT 30), cut to the notifications table's sizes.
 * @param {{ name: string, taskTitle: string, projectName: string }} args name: the full name of
 *   the person behind the new status
 * @returns {{ title: string, body: string }}
 */
export function blockedText({ name, taskTitle, projectName }) {
  return {
    title: fit(`${name} says a task is blocked`, TITLE_MAX),
    body: fit(`${taskTitle} · ${projectName}. Open it to help.`, BODY_MAX),
  };
}

/**
 * Where one recipient's notice opens on `tab`: the task's person → their Mine; its creator (whose
 * task it isn't) → Given by me; anyone else (the PM who didn't create it) → the project board with
 * the window open.
 */
function linkFor(tab, { task, recipientId }) {
  const recipient = Number(recipientId);
  // An Anyone task (assigneeId null, Number 0) has no person to match.
  if (Number(task.assigneeId) === recipient) {
    return `/my-tasks?tab=${tab}&task=${task.id}`;
  }
  if (Number(task.createdBy) === recipient) {
    return `/my-tasks?view=given&tab=${tab}&task=${task.id}`;
  }
  return `/projects/${task.projectId}?task=${task.id}`;
}

/**
 * Where one recipient's reported-done notice opens (the Reported done tab).
 * @param {{ task: { id: number, projectId: number, assigneeId: number | null,
 *   createdBy: number | null }, recipientId: number }} args
 * @returns {string}
 */
export function reportedDoneLink(args) {
  return linkFor('reported-done', args);
}

/**
 * Where one recipient's blocked notice opens (the Blocked tab, CONTRACT 30).
 * @param {{ task: { id: number, projectId: number, assigneeId: number | null,
 *   createdBy: number | null }, recipientId: number }} args
 * @returns {string}
 */
export function blockedLink(args) {
  return linkFor('blocked', args);
}
