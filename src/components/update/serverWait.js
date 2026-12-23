// Update now never reloads into a server that isn't up (CONTRACT 31, U12): ask GET /api/version
// (plain fetch, one ask at a time) until the new build answers, say so after 8 s, give up after
// 45 asks or 90 s of visible time. And warm the cache with the new page and its static files
// during the departure, so the reload comes from the browser's cache. Plain module: the timers,
// the clock and fetch come in, so the tests drive it with fakes.
import { BUILD_PATTERN } from '@/config/buildId';

export const WAIT = Object.freeze({
  everyMs: 2000,
  jitterMs: 500,
  slowMs: 8000,
  giveUpMs: 90000,
  maxAsks: 45,
  requestMs: 5000,
  minShownMs: 800,
  minShownReducedMs: 600,
});

// A longer gap between two looks at the clock means the device slept: it doesn't count.
const MAX_COUNTED_GAP_MS = WAIT.everyMs + WAIT.jitterMs + WAIT.requestMs + 1000;
const ASK = { cache: 'no-store', credentials: 'same-origin' };

/** One fetch with its own time limit; resolves `fallback` on a network error or the limit. */
function limited(fetchFn, path, { setTimer, clearTimer, signal }, read) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const abort = () => controller?.abort();
  signal?.addEventListener?.('abort', abort);
  let timer = null;
  const late = new Promise((resolve) => {
    timer = setTimer(() => {
      abort();
      resolve('late');
    }, WAIT.requestMs);
  });
  const asked = Promise.resolve()
    .then(() => fetchFn(path, { ...ASK, signal: controller?.signal }))
    .then(read, () => 'network');
  return Promise.race([asked, late]).finally(() => {
    clearTimer(timer);
    signal?.removeEventListener?.('abort', abort);
  });
}

/** 'ready' | 'not-yet' | 'network' | 'late' for one ask; `heard` gets the build that was ready. */
function askOnce({ target, own, fetch: fetchFn, ...timing }, heard) {
  if (target === null) {
    // U4's rollback: ready when /api/version is gone and Daybook answers.
    return limited(fetchFn, '/api/version', timing, (response) => response.status).then(
      (status) => {
        if (status !== 404) return typeof status === 'number' ? 'not-yet' : status;
        return limited(fetchFn, '/api/health', timing, (health) =>
          health.status === 200 ? 'ready' : 'not-yet',
        );
      },
    );
  }
  return limited(fetchFn, '/api/version', timing, async (response) => {
    if (response.status !== 200) return 'not-yet';
    const body = await response.json().catch(() => null);
    const build = body?.build;
    const fresh = typeof build === 'string' && BUILD_PATTERN.test(build);
    if (!fresh || build === 'local' || build === own) return 'not-yet';
    Object.assign(heard, {
      build,
      version: typeof body.version === 'string' ? body.version : null,
    });
    return 'ready';
  });
}

/**
 * One ask at a time; giveUpMs counts visible time only (U12).
 * @param {{ target: string | null, own: string, fetch: typeof fetch, now: () => number,
 *   setTimer: Function, clearTimer: Function, random?: () => number, signal: AbortSignal,
 *   visible: () => boolean, online: () => boolean, onSlow: () => void, onOffline: () => void,
 *   onReady?: (answer: { build: string, version: string | null }) => void }} options
 *   `onReady`: the build that answered ready (the target, or a newer one), before it resolves
 * @returns {Promise<'ready' | 'gave-up' | 'stopped'>}
 */
export function waitForServer(options) {
  const { now, setTimer, clearTimer, visible, online, signal } = options;
  const random = options.random ?? Math.random;
  return new Promise((resolve) => {
    const clock = { elapsed: 0, mark: now(), visible: visible() };
    const run = { done: false, timer: null, slowTimer: null, asks: 0, slow: false, offline: false };

    const finish = (result) => {
      if (run.done) return;
      run.done = true;
      clearTimer(run.timer);
      clearTimer(run.slowTimer);
      signal?.removeEventListener?.('abort', stop);
      resolve(result);
    };
    const stop = () => finish('stopped');

    /** Adds the visible, awake, online time since the last look; true when the tab just woke. */
    function look() {
      const at = now();
      const isVisible = visible();
      const gap = at - clock.mark;
      const counted = clock.visible && isVisible && gap > 0 && gap <= MAX_COUNTED_GAP_MS;
      if (counted && !run.offline) clock.elapsed += gap;
      const woke = (!clock.visible && isVisible) || gap > MAX_COUNTED_GAP_MS;
      clock.mark = at;
      clock.visible = isVisible;
      return woke;
    }

    function armSlow() {
      run.slowTimer = setTimer(
        () => {
          look();
          if (run.done || run.slow) return;
          if (clock.elapsed >= WAIT.slowMs && !run.offline) {
            run.slow = true;
            options.onSlow();
          } else armSlow();
        },
        Math.max(250, WAIT.slowMs - clock.elapsed),
      );
    }

    function goOffline() {
      if (run.offline) return;
      run.offline = true;
      options.onOffline();
    }

    function schedule() {
      if (run.done) return;
      const delay = WAIT.everyMs + (random() * 2 - 1) * WAIT.jitterMs;
      run.timer = setTimer(step, Math.max(0, delay));
    }

    async function step() {
      if (run.done) return;
      const woke = look();
      if (!online()) {
        goOffline();
        schedule();
        return;
      }
      if (run.offline) {
        // Back online: one more ask now, and the waiting line again.
        run.offline = false;
        run.slow = true;
        options.onSlow();
      } else if (!woke && (clock.elapsed >= WAIT.giveUpMs || run.asks >= WAIT.maxAsks)) {
        finish('gave-up');
        return;
      }
      if (clock.visible) run.asks += 1;
      const heard = {};
      const answer = await askOnce({ ...options, signal, setTimer, clearTimer }, heard);
      if (run.done) return;
      look();
      if (answer === 'ready') {
        if (heard.build) options.onReady?.(heard);
        finish('ready');
        return;
      }
      if (answer === 'network' && !online()) goOffline();
      schedule();
    }

    if (signal?.aborted) {
      finish('stopped');
      return;
    }
    signal?.addEventListener?.('abort', stop);
    armSlow();
    step();
  });
}

const STATIC_PREFIX = '/_next/static/';
const MAX_FILES = 40;

/**
 * The same-origin /_next/static/ scripts and styles a page's HTML points at.
 * @param {string} html
 * @param {string} href the page's address
 * @returns {string[]} absolute addresses, each once
 */
export function staticFilesOf(html, href) {
  const origin = new URL(href).origin;
  const found = new Set();
  for (const [, raw] of String(html).matchAll(/\s(?:src|href)=["']([^"']+)["']/g)) {
    let url;
    try {
      url = new URL(raw.replaceAll('&amp;', '&'), href);
    } catch {
      continue;
    }
    if (url.origin === origin && url.pathname.startsWith(STATIC_PREFIX)) found.add(url.href);
  }
  return [...found].slice(0, MAX_FILES);
}

/**
 * U12: fetch the page and its same-origin /_next/static/ files into the cache. Never throws.
 * @param {{ fetch: typeof fetch, href: string, doc?: Document }} options `doc`: the current page,
 *   whose address resolves a relative `href`
 * @returns {Promise<number>} how many static files were asked for
 */
export async function warmCache({ fetch: fetchFn, href, doc }) {
  try {
    const page = new URL(href, doc?.location?.href ?? undefined).href;
    const response = await fetchFn(page, { credentials: 'same-origin', cache: 'no-store' });
    if (!response?.ok) return 0;
    const files = staticFilesOf(await response.text(), page);
    await Promise.allSettled(files.map((file) => fetchFn(file, { credentials: 'same-origin' })));
    return files.length;
  } catch {
    return 0;
  }
}
