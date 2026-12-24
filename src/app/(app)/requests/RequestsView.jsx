// The Requests screen (artboard 08, CONTRACT 33 Q29 to Q38): every request the viewer may decide,
// of their kinds only (requests.listFor), never their own. HR and Admins switch between Waiting
// (the cards, "Recently handled" and "How requests work") and Handled (the last 30 days); a PM
// keeps the 1.15 page: report edits and new projects, newest sent first, "Recently handled" (10)
// and "How edits work". The page refreshes every minute (AutoRefresh); the cards' Seen keys stay
// across a refresh because the list keeps its place in the tree.
import Button from '@/components/Button';
import Card, { CardHeader } from '@/components/Card';
import EmptyState from '@/components/EmptyState';
import FilterPills from '@/components/FilterPills';
import TopBar from '@/components/TopBar';
import { can } from '@/lib/permissions';
import { logger } from '@/lib/logger';
import { projects } from '@/modules/projects';
import { reports } from '@/modules/reports';
import { requests } from '@/modules/requests';
import { ATTENDANCE_KINDS, TYPE_FILTERS } from '@/modules/requests/kinds';
import { settings } from '@/modules/settings';
import ProjectEditorProvider from '../projects/ProjectEditorProvider';
import AutoRefresh from '../today/AutoRefresh';
import HandledList from './HandledList';
import RecentlyHandled from './RecentlyHandled';
import { clientItem, emptyWords } from './requestCards';
import { EMPTY_ID } from './focusAfter';
import RequestsList from './RequestsList';
import ViewSwitch, { requestsHref } from './ViewSwitch';
import styles from './page.module.css';

async function safely(promise, fallback, message, userId) {
  try {
    return (await promise) ?? fallback;
  } catch (error) {
    logger.warn({ err: error, userId }, message);
    return fallback;
  }
}

/** "Reports lock at 12:00 the day after." from the report_lock setting. */
export function lockSentence(reportLock) {
  const match = /^(same|next)_day_(\d{1,2}:\d{2})$/.exec(reportLock ?? '');
  if (!match) return 'Reports lock at 12:00 the day after.';
  return `Reports lock at ${match[2]} ${match[1] === 'next' ? 'the day after' : 'the same day'}.`;
}

/** The 1.15 lock paragraph (How edits work, and the Admin's last line). */
const lockText = (reportLock) =>
  `${lockSentence(reportLock)} Approving an edit unlocks that one report, and every change is saved in its history.`;

/** HR's lines of How requests work (Words, Requests). */
const ATTENDANCE_LINES = [
  'Approving leave marks it, as Mark leave does.',
  'On approved days they can check in as work from home.',
  'Your reason is saved with every correction you approve.',
];

/** The `?type=` key of a kind ('correction' → 'corrections'); null = All. */
function typeKeyOf(kind) {
  return Object.keys(TYPE_FILTERS).find((key) => TYPE_FILTERS[key].kind === kind) ?? null;
}

/** The pills (Q34): All, then the viewer's kinds in order, each with the view's count. */
function filterItems({ kinds, counts, view }) {
  const total = kinds.reduce((sum, kind) => sum + (counts[kind] ?? 0), 0);
  return [
    { value: 'all', label: `All (${total})`, href: requestsHref({ view, type: null }) },
    ...kinds.map((kind) => {
      const type = typeKeyOf(kind);
      const label = `${TYPE_FILTERS[type].label} (${counts[kind] ?? 0})`;
      return { value: type, label, href: requestsHref({ view, type }) };
    }),
  ];
}

/**
 * The New project drawer's reads, only when a waiting project request is on screen (Create
 * project), and the projects its hours may move to on Decline.
 */
async function editorReads(user, items) {
  const projectItems = items.filter((item) => item.kind === 'project');
  if (projectItems.length === 0) return { managers: [], people: [], moveTargets: [] };
  const withHours = projectItems.some((item) => item.detail?.hasEntries);
  const [managers, people, active] = await Promise.all([
    projects.listManagerOptions(user),
    projects.listPeopleOptions(),
    withHours ? projects.listActiveOptions() : [],
  ]);
  const moveTargets = active.map((project) => ({ value: project.id, label: project.name }));
  return { managers, people, moveTargets };
}

/** A PM's 1.15 Recently handled reads (10 each, newest first). */
async function pmRecentReads(user) {
  const [edits, projectRequests] = await Promise.all([
    can(user, 'report.approve_edit')
      ? safely(
          reports.listHandledEditRequestsFor(user, { limit: 10 }),
          [],
          'requests: handled edit requests',
          user.id,
        )
      : [],
    projects.listHandledRequestsFor(user, { limit: 10 }),
  ]);
  return { edits, projectRequests };
}

/** The empty Waiting card; its block takes the focus after the last decision (Q36). */
function EmptyCard({ data, isPm }) {
  const words = emptyWords({ view: 'waiting', kind: data.kind, role: isPm ? 'pm' : 'other' });
  let action = null;
  if (data.kind) {
    action = (
      <Button variant="secondary" href="/requests">
        See all requests
      </Button>
    );
  } else if (isPm) {
    action = (
      <Button variant="secondary" href="/projects">
        Open projects
      </Button>
    );
  }
  return (
    <Card className={styles.emptyCard}>
      <EmptyState
        id={EMPTY_ID}
        tabIndex={-1}
        title={words.title}
        body={words.body}
        action={action}
      />
    </Card>
  );
}

/** How requests work (HR, Admin) or How edits work (PM). */
function HowCard({ kinds, isPm, reportLock }) {
  // The PM's card is 1.15's How edits work, whatever their kinds.
  const lines = [
    ...(!isPm && kinds.some((kind) => ATTENDANCE_KINDS.includes(kind)) ? ATTENDANCE_LINES : []),
    ...(isPm || kinds.includes('edit') ? [lockText(reportLock)] : []),
  ];
  if (lines.length === 0) return null;
  return (
    <Card className={styles.howCard}>
      <CardHeader
        title={isPm ? 'How edits work' : 'How requests work'}
        className={styles.howHeader}
      />
      {lines.map((line) => (
        <p key={line} className={styles.howText}>
          {line}
        </p>
      ))}
    </Card>
  );
}

/** The left column: the Waiting cards or the Handled card. */
function Main({ data, user, isPm, moveTargets }) {
  const items = data.items.map(clientItem);
  if (data.view === 'handled') {
    const empty = emptyWords({ view: 'handled', kind: data.kind, role: 'other' });
    return (
      <HandledList
        items={items}
        total={items.length}
        tz={data.tz}
        today={data.today}
        viewerId={user.id}
        emptyText={empty.title}
      />
    );
  }
  return (
    <RequestsList
      items={items}
      seen={data.seen}
      tz={data.tz}
      today={data.today}
      viewer={{ id: user.id, role: user.role }}
      moveTargets={moveTargets}
      empty={<EmptyCard data={data} isPm={isPm} />}
    />
  );
}

/** Recently handled beside Waiting: the PM's 1.15 reads, or listFor's five newest. */
function Recent({ data, user, isPm, pmRecent }) {
  if (data.view !== 'waiting') return null;
  if (isPm) {
    return <RecentlyHandled edits={pmRecent.edits} projectRequests={pmRecent.projectRequests} />;
  }
  return (
    <RecentlyHandled
      recent={data.recent.map(clientItem)}
      tz={data.tz}
      today={data.today}
      viewerId={user.id}
    />
  );
}

/** The right column: Recently handled (Waiting) and the How card. */
function Side({ data, user, isPm, pmRecent, reportLock }) {
  return (
    <aside className={styles.side}>
      <Recent data={data} user={user} isPm={isPm} pmRecent={pmRecent} />
      <HowCard kinds={data.kinds} isPm={isPm} reportLock={reportLock} />
    </aside>
  );
}

/**
 * @param {{ user: object, params?: { view?: string, type?: string } }} props the session user
 *   (kindsFor not empty, page.js) and the address
 */
export default async function RequestsView({ user, params }) {
  const isPm = user.role === 'pm';
  const [data, config] = await Promise.all([
    requests.listFor(user, { view: params?.view, type: params?.type }),
    settings.getAll(),
  ]);
  const waiting = data.view === 'waiting';
  const hasProjects = data.kinds.includes('project');
  const [editor, pmRecent] = await Promise.all([
    hasProjects && waiting ? editorReads(user, data.items) : null,
    isPm ? pmRecentReads(user) : null,
  ]);
  const type = typeKeyOf(data.kind);
  const page = (
    <>
      <AutoRefresh tz={data.tz} />
      <TopBar
        title="Requests"
        subtitle={
          data.waitingTotal > 0 ? `${data.waitingTotal} waiting for you` : 'Nothing waiting for you'
        }
        actions={isPm ? null : <ViewSwitch view={data.view} type={type} />}
        bell
      />
      <div className={styles.filters}>
        <FilterPills label="Request type" value={type ?? 'all'} items={filterItems(data)} />
      </div>
      <div className={styles.layout}>
        <Main data={data} user={user} isPm={isPm} moveTargets={editor?.moveTargets ?? []} />
        <Side
          data={data}
          user={user}
          isPm={isPm}
          pmRecent={pmRecent}
          reportLock={config.reportLock}
        />
      </div>
    </>
  );
  if (!hasProjects) return page;
  return (
    <ProjectEditorProvider
      managers={editor?.managers ?? []}
      people={editor?.people ?? []}
      viewer={{ id: user.id, isAdmin: user.role === 'admin' }}
    >
      {page}
    </ProjectEditorProvider>
  );
}
