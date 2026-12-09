// Page events between the project page's task pieces that don't share a React context
// (CONTRACT 28): sent on `window` as CustomEvents with `detail.taskId`.

/**
 * A task was opened again from outside its card or row, by the "Marked done." toast's Undo
 * (TaskUndoProvider) or the task window's Reopen (TaskWindowFooter). The tick holds of the board
 * (useTickLeave) and of My tasks (useMineTick) drop what they still show as done for it, so the
 * reopened task is back at once.
 */
export const TASK_REOPENED = 'daybook:task-reopened';

/**
 * Says a task was opened again (the server has it), before the page's refresh.
 * @param {number} taskId
 * @param {{ focus?: Element | null }} [options] focus: where a keyboard Undo put the focus while
 *   the task's box was away (CONTRACT 29, Focus): My tasks moves it to the box once the row is back
 */
export function sayReopened(taskId, { focus = null } = {}) {
  const detail = focus ? { taskId, focus } : { taskId };
  window.dispatchEvent(new CustomEvent(TASK_REOPENED, { detail }));
}

/**
 * A task's status or work status changed in its window: the Status control, or Mark done and Mark
 * complete in the footer (CONTRACT 29). My tasks crossfades the tab counts the page's refresh then
 * brings (Motion: "A tab count changes after the viewer's own action"); its rows just update.
 */
export const TASK_STATUS_CHANGED = 'daybook:task-status-changed';

/**
 * Says a task's status or work status changed in its window (the server has it), before the
 * page's refresh. Nothing to say without a window (the window's hooks run in tests without one).
 * @param {number} taskId
 */
export function sayStatusChanged(taskId) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(TASK_STATUS_CHANGED, { detail: { taskId } }));
}
