// The reported-done notice's words and links (CONTRACT 29, The reported-done notice): the title
// names the person behind the new status in full, the body the task and its project, both cut to
// the notifications table's sizes; the link opens Mine for the task's person, Given by me for its
// creator, else the board with the window open.
import { describe, expect, it } from 'vitest';
import { reportedDoneLink, reportedDoneText } from '@/modules/projectTasks/reportedDoneCopy';

describe('reportedDoneText', () => {
  it('says who says it is done, and which task on which project', () => {
    expect(
      reportedDoneText({ name: 'Simran Kaur', taskTitle: 'Login page', projectName: 'acme-store' }),
    ).toEqual({
      title: 'Simran Kaur says a task is done',
      body: 'Login page · acme-store. Open it to complete it.',
    });
  });

  it('cuts the title at 200 and the body at 500, at a word, with an ellipsis', () => {
    const name = `${'Very long name '.repeat(20)}End`;
    const taskTitle = 'word '.repeat(120).trim();
    const { title, body } = reportedDoneText({ name, taskTitle, projectName: 'acme-store' });
    expect(title.length).toBeLessThanOrEqual(200);
    expect(title.endsWith('…')).toBe(true);
    expect(body.length).toBeLessThanOrEqual(500);
    expect(body.endsWith('…')).toBe(true);
    expect(body.startsWith('word word')).toBe(true);
  });

  it('keeps text that fits as it is', () => {
    const exact = 'x'.repeat(200 - ' says a task is done'.length);
    expect(reportedDoneText({ name: exact, taskTitle: 'A', projectName: 'B' }).title).toHaveLength(
      200,
    );
  });
});

describe('reportedDoneLink', () => {
  const task = { id: 88, projectId: 12, assigneeId: 3, createdBy: 1 };

  it("opens Given by me, Reported done, for the creator whose task it isn't", () => {
    expect(reportedDoneLink({ task, recipientId: 1 })).toBe(
      '/my-tasks?view=given&tab=reported-done&task=88',
    );
  });

  it("opens Mine, Reported done, for the task's person (also when they created it)", () => {
    expect(reportedDoneLink({ task, recipientId: 3 })).toBe('/my-tasks?tab=reported-done&task=88');
    const own = { ...task, createdBy: 3 };
    expect(reportedDoneLink({ task: own, recipientId: '3' })).toBe(
      '/my-tasks?tab=reported-done&task=88',
    );
  });

  it('opens the board with the window for anyone else (the PM who did not create it)', () => {
    expect(reportedDoneLink({ task, recipientId: 9 })).toBe('/projects/12?task=88');
  });

  it('never matches an Anyone task to a person', () => {
    const anyone = { ...task, assigneeId: null };
    expect(reportedDoneLink({ task: anyone, recipientId: 1 })).toBe(
      '/my-tasks?view=given&tab=reported-done&task=88',
    );
    expect(reportedDoneLink({ task: anyone, recipientId: 9 })).toBe('/projects/12?task=88');
  });
});
