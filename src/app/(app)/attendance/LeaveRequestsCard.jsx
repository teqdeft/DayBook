// "Leave requests" on Attendance (CONTRACT 30, item 1), for HR and Admins: the waiting requests as
// the WFH card's tiles (the person, a Today or Past tag, the days, the kind, their reason, when
// it was sent) with Decline and Approve, the viewer's own with a note instead; then the ones
// handled in the last 7 days. The page leaves the card out when both are empty. The request
// notification links to `/attendance#leave-requests`; after a decision the focus comes back to
// the card (tabIndex -1), as the decided tile goes away. A server component.
import Avatar from '@/components/Avatar';
import Badge from '@/components/Badge';
import Card, { CardHeader } from '@/components/Card';
import StatusCell from '@/components/StatusCell';
import Tag from '@/components/Tag';
import LeaveRequestActions from './LeaveRequestActions';
import WfhReason from './WfhReason';
import styles from './LeaveRequestsCard.module.css';
import wfh from './WfhRequestsCard.module.css';

const STATUS_LABEL = { approved: 'Approved', declined: 'Declined', cancelled: 'Cancelled' };

function WaitingRequest({ tile, today }) {
  return (
    <li className={wfh.request}>
      <span className={wfh.person}>
        <Avatar user={tile.user} size={30} />
        <span className={wfh.name}>{tile.user.name}</span>
        {tile.tag ? (
          <Tag tone={tile.tag.tone} className={wfh.today}>
            {tile.tag.label}
          </Tag>
        ) : null}
      </span>
      <p className={wfh.days}>{tile.days}</p>
      <p className={styles.kind}>{tile.kind}</p>
      {tile.reason ? <WfhReason text={tile.reason} /> : null}
      <p className={wfh.sent}>{tile.sent}</p>
      {tile.own ? (
        <p className={wfh.own}>{tile.ownNote}</p>
      ) : (
        <LeaveRequestActions request={tile.request} days={tile.days} today={today} />
      )}
    </li>
  );
}

function HandledRequest({ row }) {
  return (
    <li className={wfh.handled}>
      <Avatar user={row.user} size={30} />
      <span className={wfh.handledText}>
        <span className={wfh.handledName}>{row.user.name}</span>
        <span className={wfh.handledDays}>{row.days}</span>
        <span className={wfh.handledLine} title={row.line}>
          {row.line}
        </span>
      </span>
      <StatusCell
        status={row.status}
        label={STATUS_LABEL[row.status]}
        size="pill"
        className={wfh.status}
      />
    </li>
  );
}

/**
 * @param {{ card: { waiting: number, pending: object[], handled: object[], more: number,
 *   today: string } }} props card: leaveRequestsCard() in leaveRequestsCard.js
 */
export default function LeaveRequestsCard({ card }) {
  const { waiting, pending, handled, more, today } = card;
  return (
    <Card
      as="section"
      id="leave-requests"
      aria-labelledby="leave-requests-title"
      tabIndex={-1}
      className={wfh.card}
    >
      <CardHeader
        title={<span id="leave-requests-title">Leave requests</span>}
        actions={waiting > 0 ? <Badge label={`${waiting} waiting`}>{waiting}</Badge> : null}
      />
      {pending.length > 0 ? (
        <ul className={`${wfh.requests} ${styles.requests}`}>
          {pending.map((tile) => (
            <WaitingRequest key={tile.id} tile={tile} today={today} />
          ))}
        </ul>
      ) : (
        <p className={wfh.empty}>No requests waiting. People ask from their Today page.</p>
      )}
      {handled.length > 0 ? (
        <>
          <h3 className={wfh.subhead}>Handled in the last 7 days</h3>
          <ul className={wfh.handledList}>
            {handled.map((row) => (
              <HandledRequest key={row.id} row={row} />
            ))}
          </ul>
        </>
      ) : null}
      {more > 0 ? <p className={wfh.more}>{more} more after these.</p> : null}
      <p className={wfh.foot}>Approving marks the leave, as Mark leave does.</p>
    </Card>
  );
}
