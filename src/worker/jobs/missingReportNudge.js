// missing-report-nudge: checked every minute; on company working days, from office start until
// yesterday's lock (by the setting), once a day (run key report_missing:<date>), people who
// checked in yesterday and haven't sent yesterday's report get a bell and, with the company's
// slack_remind on, a Slack DM with the date and a link (CONTRACT 30). Outside that window the tick
// claims nothing (no job_runs row): a worker down until 10:40 still sends at 10:40 while the
// report is open, a deploy at 15:00 sends nothing, and a Monday or a day after a holiday never
// sends (yesterday wasn't a working day, and the day before it has locked).
import { addDays, dayjs, locksAtFor, now } from '@/lib/time';
import { attendance } from '@/modules/attendance';
import { reports } from '@/modules/reports';
import { companyNow, isAtOrAfter } from '../clock';
import { runOnce } from '../runOnce';

export const missingReportNudgeJob = {
  name: 'missing-report-nudge',
  cron: '0 * * * * *',
  async tick() {
    const { settings, date, minutes, workingDay } = await companyNow();
    if (!workingDay || !isAtOrAfter(minutes, settings.officeStart)) return null;
    const yesterday = addDays(date, -1);
    const lock = locksAtFor(yesterday, settings.reportLock, settings.timezone);
    if (!now().isBefore(dayjs(lock))) return null;
    if (!(await attendance.companyDay(yesterday)).isWorkingDay) return null;
    return runOnce('missing-report-nudge', `report_missing:${date}`, () =>
      reports.sendMissedReportNudges(date),
    );
  },
};
