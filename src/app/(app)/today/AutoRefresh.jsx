'use client';
// Re-renders the page from the server every minute while it is visible, so "Now", present time
// and live attendance stay current without a reload. Client state (open dialogs, typed notes)
// survives a refresh. Since 1.15 (CONTRACT 31, U9) a refresh never meets a new build: Next turns
// that (or a 503, or a network error) into a full page load. So it pauses while an update is
// pending, and first asks GET /api/version for its own build; after 15 minutes of skips, or a new
// company day, the update pop-up asks again (U8, at most once an hour). `tz`: the company's time
// zone; without it the zone the shell's update engine set (companyZone.js), else the UTC day.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { BUILD_PATTERN } from '@/config/buildId';
import { BUILD_ID } from '@/config/build';
import { now, workDate } from '@/lib/time';
import { companyZone } from '@/components/update/companyZone';
import {
  askAgain,
  noteBuild,
  registerRefresher,
  updatePending,
} from '@/components/update/updateStore';

const CHECK_MS = 5000;
const ASK_AGAIN_AFTER_MS = 15 * 60 * 1000;

/** 'own' | 'new' | 'fail': what GET /api/version says about the build behind this page. */
async function askBuild({ fetch: fetchFn, own, setTimer, clearTimer }) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timer = null;
  const late = new Promise((resolve) => {
    timer = setTimer(() => {
      controller?.abort();
      resolve('fail');
    }, CHECK_MS);
  });
  const asked = Promise.resolve()
    .then(() =>
      fetchFn('/api/version', {
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller?.signal,
      }),
    )
    .then(async (response) => {
      if (response.status !== 200) return 'fail';
      const body = await response.json().catch(() => null);
      const build = body?.build;
      if (build === own || build === 'local') return 'own';
      if (typeof build !== 'string' || !BUILD_PATTERN.test(build)) return 'fail';
      noteBuild({ build, version: typeof body.version === 'string' ? body.version : null });
      return 'new';
    })
    .catch(() => 'fail');
  try {
    return await Promise.race([asked, late]);
  } finally {
    clearTimer(timer);
  }
}

/**
 * One refresh step (U9), without React: `tick()` refreshes or skips.
 * @param {{ refresh: () => void, fetch: typeof fetch, own?: string, clock?: () => number,
 *   day?: () => string, setTimer?: Function, clearTimer?: Function }} options
 * @returns {{ tick: () => Promise<'refreshed' | 'pending' | 'skipped' | 'busy'> }}
 */
export function createRefreshGate(options) {
  const { refresh, own = BUILD_ID, clock = () => now().valueOf() } = options;
  const day = options.day ?? (() => now().format('YYYY-MM-DD'));
  const timing = {
    fetch: options.fetch,
    own,
    setTimer: options.setTimer ?? setTimeout,
    clearTimer: options.clearTimer ?? clearTimeout,
  };
  let since = null; // the first skip of this run of skips
  let lastDay = day();
  let busy = false;

  function skipped() {
    const at = clock();
    since ??= at;
    const today = day();
    if (at - since >= ASK_AGAIN_AFTER_MS || today !== lastDay) {
      askAgain();
      since = at;
      lastDay = today;
    }
  }

  async function tick() {
    if (busy) return 'busy';
    if (updatePending()) {
      skipped();
      return 'pending';
    }
    if (own !== 'local') {
      busy = true;
      const answer = await askBuild(timing).finally(() => {
        busy = false;
      });
      if (answer !== 'own' || updatePending()) {
        skipped();
        return 'skipped';
      }
    }
    since = null;
    lastDay = day();
    refresh();
    return 'refreshed';
  }

  return { tick };
}

/** The company day: `tz`, else the shell's zone (read at each step), else the UTC day. */
export function companyDay(tz) {
  const zone = tz || companyZone();
  return zone ? workDate(zone) : now().format('YYYY-MM-DD');
}

/** @param {{ seconds?: number, tz?: string }} props */
export default function AutoRefresh({ seconds = 60, tz }) {
  const router = useRouter();
  useEffect(() => {
    const unregister = registerRefresher();
    const gate = createRefreshGate({
      refresh: () => router.refresh(),
      fetch: (...args) => window.fetch(...args),
      day: () => companyDay(tz),
    });
    const refresh = () => {
      if (document.visibilityState === 'visible') gate.tick();
    };
    const timer = setInterval(refresh, seconds * 1000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      unregister();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [router, seconds, tz]);
  return null;
}
