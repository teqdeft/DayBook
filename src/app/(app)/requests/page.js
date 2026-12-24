// /requests (artboard 08, CONTRACT 33 Q29, Q30): every request the viewer may decide, of their
// kinds: leave, work from home and corrections for HR and Admins, report edits and new projects
// for PMs and Admins. Anyone signed in may open it; someone with no kind goes to /no-access.
// loading.js shows the skeleton.
import { redirect } from 'next/navigation';
import { requirePage } from '@/lib/session';
import { requests } from '@/modules/requests';
import RequestsView from './RequestsView';

export const metadata = { title: 'Requests' };

export default async function RequestsPage({ searchParams }) {
  const user = await requirePage(null);
  if (requests.kindsFor(user).length === 0) redirect('/no-access');
  const params = await searchParams;
  return <RequestsView user={user} params={params} />;
}
