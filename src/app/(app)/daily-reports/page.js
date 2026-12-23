// The Daily reports page (CONTRACT 30, Item 4): every submitted report of one date for PMs and
// Admins (`team.view`; HR and employees go to /no-access), By person or By project, with My
// projects (PMs) and Blocked only, Not in yet and, on today, Tasks to watch across the team. The
// address holds the state (dailyReportsKeys.js); the toolbar changes it through ReportsUrlProvider.
// Refreshes every minute while the date is today. No API: everything is read here, on the server.
// The top bar wraps its actions under the title whenever both don't fit on one row (as the
// prototype's), so the title never breaks onto two lines between 1024 and 1180 px.
import DateSwitcher from '@/components/DateSwitcher';
import TopBar from '@/components/TopBar';
import { requirePage } from '@/lib/session';
import { addDays, formatTimeAmPm, now } from '@/lib/time';
import { dashboard } from '@/modules/dashboard';
import {
  dayLongWords,
  dayShortWords,
  parseDailyReportsParams,
} from '@/modules/dashboard/dailyReportsKeys';
import { settings } from '@/modules/settings';
import AutoRefresh from '../today/AutoRefresh';
import DayPicker from './DayPicker';
import NotInYetCard from './NotInYetCard';
import ReportsBusy from './ReportsBusy';
import ReportsCard from './ReportsCard';
import ReportsToolbar from './ReportsToolbar';
import ReportsUrlProvider from './ReportsUrlProvider';
import WatchCard from './WatchCard';
import styles from './page.module.css';

export const metadata = { title: 'Daily reports' };

/** "Today", "Yesterday" or "Mon, 8 Dec" ("Wed, 31 Dec 2025" in another year). */
function dayName(date, today) {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return dayShortWords(date, today);
}

function Actions({ data }) {
  const { date, today, links } = data;
  const next = links.next ? addDays(date, 1) : null;
  return (
    <>
      <DateSwitcher
        label={dayName(date, today)}
        prevHref={links.prev}
        prevLabel={dayLongWords(addDays(date, -1), today)}
        nextHref={links.next ?? undefined}
        nextLabel={next ? dayLongWords(next, today) : 'No later days'}
        className={styles.switcher}
      />
      <DayPicker date={date} today={today} state={data.state} />
    </>
  );
}

export default async function DailyReportsPage({ searchParams }) {
  const user = await requirePage('team.view');
  const parsed = parseDailyReportsParams(await searchParams);
  const [data, all] = await Promise.all([
    dashboard.getDailyReports({ viewer: user, ...parsed }),
    settings.getAll(),
  ]);
  const day = dayLongWords(data.date, data.today);
  const subtitle = data.isToday ? `${day}, ${formatTimeAmPm(now(), all.timezone)}` : day;

  return (
    <div className={styles.page}>
      {data.isToday ? <AutoRefresh /> : null}
      <ReportsUrlProvider state={data.state} today={data.today}>
        <TopBar
          className={styles.topbar}
          title="Daily reports"
          subtitle={subtitle}
          actions={<Actions data={data} />}
          bell
          avatar
        />
        <ReportsToolbar canMine={data.canMine} blockedCount={data.counts.blocked} />
        <ReportsBusy liveText={data.liveText}>
          {data.watch ? <WatchCard watch={data.watch} /> : null}
          {/* Not in yet comes first in the DOM (Tab and reading order); from 1180 px the grid
              puts it in the side column. */}
          <div className={styles.grid}>
            <NotInYetCard notInYet={data.notInYet} className={styles.side} />
            <ReportsCard data={data} className={styles.reports} />
          </div>
        </ReportsBusy>
      </ReportsUrlProvider>
    </div>
  );
}
