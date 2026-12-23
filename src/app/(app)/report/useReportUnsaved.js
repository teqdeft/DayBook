'use client';
// The report tells Update now what isn't saved yet (CONTRACT 31, U10): an owner of the page while
// it is mounted (typed text on it is the report's, not loose typing), and its state from the same
// facts as ReportProvider's `warnUnsaved`. A locked or stale report counts as nothing to save.
// And the page's own refresh after it shows a newer copy waits while an update is pending.
import { useEffect, useRef } from 'react';
import { registerUnsaved } from '@/components/update/unsavedWork';
import { updatePending } from '@/components/update/updateStore';
import { firstHoursError } from './reportHours';

const FLUSH_LIMIT_MS = 10000;

const hasFieldError = (errors) =>
  Boolean(errors) &&
  (errors.general?.length > 0 ||
    Object.keys(errors.entries ?? {}).length > 0 ||
    Object.keys(errors.tasks ?? {}).length > 0);

/**
 * 'saved' | 'waiting' | 'saving' | 'failed' | 'invalid' | 'held', from the provider's facts.
 * @param {{ live: object, autosave: object | null, errors: object }} facts
 */
export function reportState({ live, autosave, errors }) {
  if (live.blocked || !autosave || !live.reportId) return 'saved';
  if (live.status !== 'draft' && live.status !== 'submitted') return 'saved';
  if (autosave.isSaving()) return 'saving';
  const pending = live.status === 'draft' ? autosave.hasPending() : live.pending;
  if (live.status === 'draft' && pending && live.lastSave === 'offline') return 'failed';
  const refused = live.lastSave === 'failed' && pending;
  if (refused || hasFieldError(errors) || (pending && firstHoursError(live.entries))) {
    return 'invalid';
  }
  if (live.status === 'submitted') return pending ? 'held' : 'saved';
  return pending ? 'waiting' : 'saved';
}

/** Saves now and waits for it (10 s at most); true once nothing is left to save. */
async function flushReport(autosave, live) {
  if (!autosave || live.status !== 'draft') return false;
  let timer = null;
  const limit = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), FLUSH_LIMIT_MS);
  });
  const saved = (async () => {
    const ok = await autosave.saveNow();
    await autosave.idle();
    return ok && !autosave.hasPending();
  })();
  try {
    return await Promise.race([saved, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** The first field with an error, else the Update report button. */
function focusReport() {
  const main = document.getElementById('main');
  const field = main?.querySelector('[aria-invalid="true"]');
  const target = field ?? document.querySelector('[data-update-report]');
  target?.focus({ preventScroll: false });
}

/**
 * ReportProvider's `showLatest` (coming back to the tab): its refresh is skipped while an update
 * is pending, so it never meets the guard (U9b) and updates Daybook with no choice by the person
 * (Choice 3); the adopted copy already shows, and the update reloads the page anyway.
 * @param {{ refresh: () => void }} router
 */
export function refreshUnlessUpdating(router) {
  if (!updatePending()) router.refresh();
}

/**
 * ReportProvider's one call.
 * @param {{ live: { current: object }, autosaveRef: { current: object | null }, errors: object }} input
 */
export function useReportUnsaved({ live, autosaveRef, errors }) {
  const errorsRef = useRef(errors);
  useEffect(() => {
    errorsRef.current = errors;
  });
  useEffect(() => {
    const owner = registerUnsaved({ kind: 'owner' });
    const report = registerUnsaved({
      kind: 'report',
      state: () =>
        reportState({
          live: live.current,
          autosave: autosaveRef.current,
          errors: errorsRef.current,
        }),
      flush: () => flushReport(autosaveRef.current, live.current),
      focus: focusReport,
    });
    return () => {
      owner();
      report();
    };
  }, [live, autosaveRef]);
}
