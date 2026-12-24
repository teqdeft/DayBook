'use client';
// The Waiting cards on Requests (CONTRACT 33, Q35, Q21): every waiting request the viewer may
// decide, in the server's order, each a RequestCard with its kind's 1.15 action buttons given the
// card's key (Seen on press, focus after the decision). The list lives in SeenTracker, which
// tells the server what the viewer has seen. When the list is empty it shows `empty` (the empty
// state, `id="requests-empty"`) in the same container, so a decision on the last card can hand
// the focus to it. A bell's `#request-<kind>-<id>` brings its card to the middle (useCardTarget).
import { formatDayShort } from '@/lib/time';
import { formatDayRange } from '@/modules/attendance/wording';
import CorrectionActions from '../attendance/CorrectionActions';
import { leaveDaysLabel } from '../attendance/leaveForm';
import LeaveRequestActions from '../attendance/LeaveRequestActions';
import WfhRequestActions from '../attendance/WfhRequestActions';
import ProjectRequestActions from './ProjectRequestActions';
import ReportEditActions from './ReportEditActions';
import RequestCard from './RequestCard';
import { requestCardView } from './requestCards';
import SeenTracker from './SeenTracker';
import { useCardTarget } from './useCardTarget';
import styles from './page.module.css';

/** A leave request's buttons (Approve opens Mark leave, which reads these fields). */
function LeaveActions({ item, today }) {
  const { detail, person } = item;
  const request = {
    id: item.id,
    user: { id: person.id, name: person.name },
    fromDate: detail.fromDate,
    toDate: detail.toDate,
    part: detail.part,
    fromTime: detail.fromTime ?? null,
    toTime: detail.toTime ?? null,
    leaveType: detail.leaveType,
    reason: detail.reason ?? null,
  };
  return (
    <LeaveRequestActions
      request={request}
      days={leaveDaysLabel(detail, today)}
      today={today}
      cardKey={item.key}
    />
  );
}

/** A work from home request's buttons. */
function WfhActions({ item, today }) {
  const { detail } = item;
  return (
    <WfhRequestActions
      id={item.id}
      name={item.person.name}
      days={formatDayRange(detail.fromDate, detail.toDate, today)}
      reason={detail.reason}
      cardKey={item.key}
    />
  );
}

/** A correction's buttons (the reason is the dialog's description). */
function FixActions({ item }) {
  return (
    <CorrectionActions
      id={item.id}
      name={item.person.name}
      title={item.detail.reason}
      cardKey={item.key}
    />
  );
}

/** A report edit request's buttons. */
function EditActions({ item }) {
  const request = {
    id: item.id,
    day: formatDayShort(item.detail.workDate),
    requesterName: item.person.name,
  };
  return <ReportEditActions request={request} cardKey={item.key} />;
}

/** A new project request's buttons (moveTargets only when it has hours to move). */
function ProjectActions({ item, moveTargets }) {
  const { detail } = item;
  const request = {
    id: item.id,
    name: detail.name,
    note: detail.note,
    hasEntries: Boolean(detail.hasEntries),
    requester: item.person,
  };
  return (
    <ProjectRequestActions
      request={request}
      moveTargets={detail.hasEntries ? moveTargets : []}
      cardKey={item.key}
    />
  );
}

/** Each kind's 1.15 action component, with the props it always took plus `cardKey`. */
const ACTIONS = Object.freeze({
  leave: LeaveActions,
  wfh: WfhActions,
  correction: FixActions,
  edit: EditActions,
  project: ProjectActions,
});

/** The buttons of one card (a kind without its own is a project request, as in 1.15). */
function Actions({ item, today, moveTargets }) {
  const KindActions = ACTIONS[item.kind] ?? ProjectActions;
  return <KindActions item={item} today={today} moveTargets={moveTargets} />;
}

/**
 * @param {{ items: object[], seen: { ready: boolean, byKey: object }, tz: string, today: string,
 *   viewer: { id: number, role: string }, moveTargets?: Array<{ value: number, label: string }>,
 *   empty: import('react').ReactNode }} props items = clientItem(RequestItem), waiting, in order;
 *   seen = listFor's; moveTargets for a project request with hours; empty = the empty card
 */
export default function RequestsList({ items, seen, tz, today, moveTargets = [], empty }) {
  useCardTarget();
  return (
    <SeenTracker enabled={Boolean(seen?.ready)} className={styles.main}>
      <section className={styles.list} aria-label="Waiting for you" data-request-list>
        {items.length > 0
          ? items.map((item) => (
              <RequestCard
                key={item.key}
                view={requestCardView(item, { tz, today, seen })}
                person={item.person}
              >
                <Actions item={item} today={today} moveTargets={moveTargets} />
              </RequestCard>
            ))
          : empty}
      </section>
    </SeenTracker>
  );
}
