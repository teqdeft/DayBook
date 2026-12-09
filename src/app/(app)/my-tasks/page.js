// /my-tasks (CONTRACT 29, My tasks page): for PMs and Admins, the tasks they took or were given
// ("Mine") or gave to other people ("Given by me"), in status tabs with counts, grouped by when
// they are due, by project or by status, with a project select, a search and the period of the
// completed ones. The address (`?view=given&tab=reported-done&…`) is read here so a reload, the
// minute's refresh and a notification link draw the right view, tab, group, period and project
// on the first paint. Refreshes every minute while visible (without motion).
import TopBar from '@/components/TopBar';
import { requirePage } from '@/lib/session';
import AutoRefresh from '../today/AutoRefresh';
import MineUrlProvider from './MineUrlProvider';
import MineViewSwitch from './MineViewSwitch';
import { loadMyTasks } from './myTasksData';
// With its extension: myTasksView.js (pure) sits beside it, and on a case-insensitive disk a
// resolver that tries .js first would take that file.
import MyTasksView from './MyTasksView.jsx';

export const metadata = { title: 'My tasks' };

const SUBTITLES = {
  mine: 'Tasks you took or were given, on all your projects',
  given: 'Tasks you gave to other people, on projects you manage',
};

export default async function MyTasksPage({ searchParams }) {
  const user = await requirePage('project.manage');
  const params = await searchParams;
  const mine = await loadMyTasks({ user, params });
  return (
    <MineUrlProvider state={mine.state}>
      <AutoRefresh />
      <TopBar title="My tasks" subtitle={SUBTITLES[mine.view]} actions={<MineViewSwitch />} />
      <MyTasksView mine={mine} />
    </MineUrlProvider>
  );
}
