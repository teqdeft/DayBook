'use client';
// One transition for the Daily reports toolbar (CONTRACT 30, Item 4, The page address): page.js
// wraps the top bar, the toolbar and the lists in it. A press (Group by, My projects, Blocked
// only) builds the new address from the shown state with dailyReportsHref and asks the server for
// it with router.replace inside one startTransition; the pressed state shows at once through
// useOptimistic and gives way to the server's `state` when the transition ends (no reset code, no
// timeout; a failed render goes to the error boundary). `press` remembers the viewer's own last
// press, so the live region (ReportsBusy) speaks only after it, never on load, a date change or
// the minute's refresh. The minute's refresh and the date links don't go through here.
import { createContext, useContext, useOptimistic, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { dailyReportsHref } from '@/modules/dashboard/dailyReportsKeys';

export const ReportsUrlContext = createContext(null);

/**
 * @param {{ state: { date: string, group: 'person' | 'project', mine: boolean,
 *   blocked: boolean }, today: string, children: import('react').ReactNode }} props state: the
 *   page's state as the server read it (DailyReportsData.state)
 */
export default function ReportsUrlProvider({ state, today, children }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(state);
  const [press, setPress] = useState(null);
  const serverHref = dailyReportsHref(state, today);

  const update = (patch) => {
    const next = { ...shown, ...patch };
    const href = dailyReportsHref(next, today);
    if (href === dailyReportsHref(shown, today)) return;
    setPress((last) => ({ id: (last?.id ?? 0) + 1, href }));
    startTransition(() => {
      setShown(next);
      router.replace(href, { scroll: false });
    });
  };

  const value = { state: shown, pending, update, press, serverHref };
  return <ReportsUrlContext.Provider value={value}>{children}</ReportsUrlContext.Provider>;
}

/**
 * The toolbar's view of the address.
 * @returns {{ state: { date: string, group: 'person' | 'project', mine: boolean,
 *   blocked: boolean }, pending: boolean, update: (patch: object) => void,
 *   press: { id: number, href: string } | null, serverHref: string }} state: as the controls
 *   show it (the press at once); pending: a press waits for the server; press: the viewer's own
 *   last press; serverHref: the address the lists on screen were read for
 */
export function useReportsUrl() {
  const value = useContext(ReportsUrlContext);
  if (!value) throw new Error('useReportsUrl() needs a ReportsUrlProvider around it.');
  return value;
}
