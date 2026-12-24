'use client';
// Wraps the Waiting cards on Requests and tells the server which ones the viewer has seen
// (CONTRACT 33, Q21): one IntersectionObserver (threshold 0.5) on `[data-request-key]`, a 2 s timer
// per card while it is in view and the tab is visible, and the 250 ms queue to POST
// /api/request-views. markSeen(key) from useSeen() (the action buttons) sends at once. The keys
// sent live in state that outlasts a refresh (Q38), so a card is sent once per page load. It adds
// no focus stop, live region or sound; with `enabled` false (Seen off before 024, or no Seen) it
// only renders its children.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/apiClient';
import { SeenContext, createSeenTracker } from './useSeen';

const PATH = '/api/request-views';

/** One POST; a hidden page sends with keepalive so it outlives the tab going away. */
function sendViews(items, { keepalive }) {
  if (!keepalive) return api.post(PATH, { items });
  return fetch(PATH, {
    method: 'POST',
    keepalive: true,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
}

/**
 * @param {{ enabled: boolean, className?: string, children: import('react').ReactNode }} props
 *   enabled = `seen.ready` on the Waiting view; className lays out the cards
 */
export default function SeenTracker({ enabled, className, children }) {
  const rootRef = useRef(null);
  const trackerRef = useRef(null);
  const [sent] = useState(() => new Set());

  useEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root || typeof IntersectionObserver === 'undefined') return undefined;
    const tracker = createSeenTracker({
      sent,
      send: sendViews,
      Observer: IntersectionObserver,
      doc: document,
    });
    trackerRef.current = tracker;
    const scan = () => tracker.observe(root.querySelectorAll('[data-request-key]'));
    scan();
    // A refresh brings new cards: watch them too (the sent ones are skipped).
    const cards = new MutationObserver(scan);
    cards.observe(root, { childList: true, subtree: true });
    return () => {
      cards.disconnect();
      tracker.destroy();
      trackerRef.current = null;
    };
  }, [enabled, sent]);

  const value = useMemo(() => ({ markSeen: (key) => trackerRef.current?.markSeen(key) }), []);

  return (
    <SeenContext.Provider value={value}>
      <div ref={rootRef} className={className}>
        {children}
      </div>
    </SeenContext.Provider>
  );
}
