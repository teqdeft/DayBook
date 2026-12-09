// The words and links of the reported-done notice (CONTRACT 29, The reported-done notice): "Simran
// Kaur says a task is done" · "Login page · acme-store. Open it to complete it.", and per recipient
// the place they find the task: Given by me for its creator, Mine for its person, else the board
// with the window open. Pure.
import { fit } from './messages';

const TITLE_MAX = 200;
const BODY_MAX = 500;

/**
 * The notice's title and body, cut to the notifications table's sizes.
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
 * Where one recipient's notice opens: the task's person → their Mine, Reported done; its creator
 * (whose task it isn't) → Given by me, Reported done; anyone else (the PM who didn't create it) →
 * the project board with the window open.
 * @param {{ task: { id: number, projectId: number, assigneeId: number | null,
 *   createdBy: number | null }, recipientId: number }} args
 * @returns {string}
 */
export function reportedDoneLink({ task, recipientId }) {
  const recipient = Number(recipientId);
  // An Anyone task (assigneeId null, Number 0) has no person to match.
  if (Number(task.assigneeId) === recipient) {
    return `/my-tasks?tab=reported-done&task=${task.id}`;
  }
  if (Number(task.createdBy) === recipient) {
    return `/my-tasks?view=given&tab=reported-done&task=${task.id}`;
  }
  return `/projects/${task.projectId}?task=${task.id}`;
}
