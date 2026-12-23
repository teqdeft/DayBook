// task-due-reminders: checked every minute; on company working days, from office start for two
// hours, once a day (run key task_due:<date>), each person with open tasks due today or overdue
// gets one bell (CONTRACT 30). Never to Slack. Outside the window the tick claims nothing, so a
// worker that was down all morning, or a deploy after the window, sends no afternoon "due today".
import { clockToMinutes } from '@/lib/time';
import { projectTasks } from '@/modules/projectTasks';
import { companyNow } from '../clock';
import { runOnce } from '../runOnce';

/** How long after office start the due bell may still go out (CONTRACT 30, The due bell). */
export const DUE_WINDOW_MINUTES = 120;

export const taskDueRemindersJob = {
  name: 'task-due-reminders',
  cron: '0 * * * * *',
  async tick() {
    const { settings, date, minutes, workingDay } = await companyNow();
    const from = clockToMinutes(settings.officeStart);
    if (!workingDay || minutes < from || minutes >= Math.min(from + DUE_WINDOW_MINUTES, 1440)) {
      return null;
    }
    return runOnce('task-due-reminders', `task_due:${date}`, () =>
      projectTasks.sendDueReminders(date),
    );
  },
};
