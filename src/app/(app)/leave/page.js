// My leave (CONTRACT 33, Q1 to Q20): the signed-in person's own leave for one year: three numbers,
// the Status pills and every request they sent and every leave marked for them, with its steps;
// "Ask for leave" opens Today's dialog. For people who can ask (attendance.getLeavePage answers
// null otherwise). The page refreshes every 30 s while a request waits (a decision shows within
// about 30 s), else every minute; `?request=` and `?entry=` (the bell's links) open the row's
// year and show it. Seen (migration 024) is read for the waiting rows only; before 024 the
// page shows everything but Seen.
import { redirect } from 'next/navigation';
import Button from '@/components/Button';
import DateSwitcher from '@/components/DateSwitcher';
import TopBar from '@/components/TopBar';
import { logger } from '@/lib/logger';
import { can } from '@/lib/permissions';
import { requirePage } from '@/lib/session';
import { attendance } from '@/modules/attendance';
import { requests } from '@/modules/requests';
import AutoRefresh from '@/app/(app)/today/AutoRefresh';
import AskLeaveButton from './AskLeaveButton';
import LeaveList from './LeaveList';
import LeaveNumbers from './LeaveNumbers';
import { leaveSubtitle, refreshSeconds, wordsApprover, yearSwitch } from './leaveListView';
import styles from './page.module.css';

export const metadata = { title: 'My leave' };

const NO_SEEN = Object.freeze({ ready: false, byId: {} });

const param = (value) => (typeof value === 'string' ? value : undefined);

/** Q25 to Q27: the earliest approver view of each waiting request; nothing when it can't be read. */
async function seenOf(page, userId) {
  const ids = page.rows.filter((row) => row.status === 'waiting' && row.requestId);
  try {
    return await requests.seenForPerson({
      approverIds: page.approverIds,
      ids: ids.map((row) => row.requestId),
    });
  } catch (error) {
    logger.warn({ err: error, userId }, 'my leave: could not read seen');
    return NO_SEEN;
  }
}

/** The TopBar's actions: the year switch, then Ask for leave (or why there is none). */
function Actions({ page, isCurrent }) {
  return (
    <>
      <DateSwitcher {...yearSwitch(page)} />
      {isCurrent && page.ask && page.approver ? (
        <AskLeaveButton
          today={page.today}
          approver={page.approver}
          nextDay={page.ask.nextDay}
          split={page.ask.split}
        />
      ) : null}
      {isCurrent && !page.approver ? (
        <p className={styles.note}>No one else can approve your leave yet.</p>
      ) : null}
    </>
  );
}

/** Q19: HR and Admins decide their team's leave on Requests (a 44 px tap area on a phone). */
function TeamLine() {
  return (
    <p className={styles.team}>
      Leave requests from your team are on{' '}
      <Button variant="text" size="compact" href="/requests" className={styles.teamLink}>
        Requests
      </Button>
      .
    </p>
  );
}

export default async function MyLeavePage({ searchParams }) {
  const user = await requirePage('attendance.self');
  const params = await searchParams;
  const page = await attendance.getLeavePage({
    user,
    year: param(params?.year),
    status: param(params?.status),
    request: param(params?.request),
    entry: param(params?.entry),
  });
  if (!page) redirect('/no-access');
  const isCurrent = page.year >= page.currentYear;
  const seen = await seenOf(page, user.id);
  const approver = wordsApprover(page.approver, user);

  return (
    <>
      <TopBar
        title="My leave"
        subtitle={leaveSubtitle({ year: page.year, isCurrent })}
        actions={<Actions page={page} isCurrent={isCurrent} />}
        bell
      />
      <LeaveNumbers
        numbers={page.numbers}
        year={page.year}
        isCurrent={isCurrent}
        approver={approver}
      />
      {can(user, 'attendance.correct') ? <TeamLine /> : null}
      <LeaveList
        rows={page.rows}
        counts={page.counts}
        status={page.status}
        year={page.year}
        isCurrent={isCurrent}
        target={page.target}
        tz={page.tz}
        today={page.today}
        approver={approver}
        seen={{ ready: Boolean(seen?.ready), byId: seen?.byId ?? {} }}
        seenSince={requests.seenSinceOf()}
      />
      <AutoRefresh seconds={refreshSeconds(page.rows, page.counts)} tz={page.tz} />
    </>
  );
}
