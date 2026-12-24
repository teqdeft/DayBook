// Waiting / Handled on Requests for HR and Admins (CONTRACT 33, Q33, Q34): a Segmented of links
// in the TopBar's actions, before the bell. The chosen type stays when the view changes. PMs have
// no switch (Q37).
import Segmented from '@/components/Segmented';

/** `/requests` with the view and the type of the address ('leave', 'corrections', …). */
export function requestsHref({ view, type }) {
  const params = new URLSearchParams();
  if (view === 'handled') params.set('view', 'handled');
  if (type) params.set('type', type);
  const query = params.toString();
  return query ? `/requests?${query}` : '/requests';
}

/** @param {{ view: 'waiting' | 'handled', type?: string | null }} props type = the `?type=` key */
export default function ViewSwitch({ view, type }) {
  return (
    <Segmented
      label="Show"
      value={view}
      items={[
        { value: 'waiting', label: 'Waiting', href: requestsHref({ view: 'waiting', type }) },
        { value: 'handled', label: 'Handled', href: requestsHref({ view: 'handled', type }) },
      ]}
    />
  );
}
