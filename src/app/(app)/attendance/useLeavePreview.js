'use client';
// The Mark leave dialog's live preview (CONTRACT 25, item 9): GET /api/leave/preview 300 ms after
// the last change of the person, the days or the part; an older answer never replaces a newer
// one. While a query waits for its answer the status is 'waiting'; an error is 'error' (the
// dialog then says saving checks the dates again, and Save stays enabled), with the fields of a
// VALIDATION_FAILED kept as `invalid` (the Ask for leave dialog shows them under their fields,
// CONTRACT 30). The Ask dialog passes its own path (/api/leave-requests/preview). The person's
// split and shift (CONTRACT 32, H42) are kept from their last answer, so the "First half: until
// 2:00." help doesn't flicker and Hours stays known; a VALIDATION_FAILED carries no shift, so the
// last one stays. The query may depend on the shift (the times go only once it is known): pass a
// function of { shift, split }. Also the people and today's date when the dialog opens from the
// card (useLeaveContext).
import { useEffect, useState } from 'react';
import { api } from '@/lib/apiClient';

const DEBOUNCE_MS = 300;
const IDLE = { status: 'idle', preview: null, invalid: null };

/**
 * @param {{ query: string | null | ((known: { shift: object | null, split: string | null }) =>
 *   string | null), userId: string, path?: string }} input query from previewQuery() (null: the
 *   form can't be previewed yet), or a function of the person's known shift and split; userId =
 *   the form's person (the Ask dialog: its own id, or any fixed key); path = the preview route
 * @returns {{ status: 'idle' | 'waiting' | 'ready' | 'error', preview: object | null,
 *   split: string | null, shift: { start: string, end: string, own: boolean } | null,
 *   invalid: Record<string, string> | null }} invalid = the fields of a VALIDATION_FAILED answer
 *   (status 'error')
 */
export function useLeavePreview({ query: asked, userId, path = '/api/leave/preview' }) {
  const [answer, setAnswer] = useState({
    query: null,
    status: 'idle',
    preview: null,
    invalid: null,
  });
  const [splits, setSplits] = useState({});
  const [shifts, setShifts] = useState({});
  const split = splits[userId] ?? null;
  const shift = shifts[userId] ?? null;
  const query = typeof asked === 'function' ? asked({ shift, split }) : asked;

  useEffect(() => {
    if (!query) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { data } = await api.get(`${path}?${query}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setAnswer({ query, status: 'ready', preview: data, invalid: null });
        if (data?.split) setSplits((known) => ({ ...known, [userId]: data.split }));
        if (data?.shift) setShifts((known) => ({ ...known, [userId]: data.shift }));
      } catch (error) {
        if (controller.signal.aborted) return;
        const invalid = error?.code === 'VALIDATION_FAILED' ? (error.fields ?? null) : null;
        setAnswer({ query, status: 'error', preview: null, invalid });
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, userId, path]);

  if (!query) return { ...IDLE, split, shift };
  if (answer.query !== query) {
    return { status: 'waiting', preview: null, split, shift, invalid: null };
  }
  return { status: answer.status, preview: answer.preview, split, shift, invalid: answer.invalid };
}

/**
 * The people the viewer may mark leave for and today's company date, asked from
 * GET /api/leave/people each time the dialog opens without them (from the "Leave and holidays"
 * card). An error leaves the list empty: saving still names the problem.
 * @param {{ open: boolean, needed: boolean }} input
 * @returns {{ people: Array<{ id: number, name: string }> | null, today: string | null }}
 */
export function useLeaveContext({ open, needed }) {
  const [context, setContext] = useState({ people: null, today: null });
  useEffect(() => {
    if (!open || !needed) return undefined;
    let live = true;
    api
      .get('/api/leave/people')
      .then(({ data }) => {
        if (live) setContext({ people: data?.people ?? [], today: data?.today ?? null });
      })
      .catch(() => {
        if (live) setContext({ people: [], today: null });
      });
    return () => {
      live = false;
    };
  }, [open, needed]);
  return context;
}
