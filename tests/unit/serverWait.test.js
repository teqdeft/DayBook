// Update now never reloads into a server that isn't up (CONTRACT 31, U12): one ask at a time, 2 s
// plus or minus 0.5 s after each answer, the waiting line at 8 s, offline at once, give up after 45
// asks or 90 s of visible time; and the warm cache. Fake timers and a fake clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WAIT, staticFilesOf, waitForServer, warmCache } from '@/components/update/serverWait';

const OWN = 'abc123.1.1';
const NEW = 'def456.2.1';
const json = (status, body) => ({ status, json: async () => body });

/** A fetch whose answers come from `answers` in turn (the last one repeats). */
function fetchOf(answers, { delayMs = 0, log = [] } = {}) {
  let i = 0;
  return vi.fn((path, options) => {
    const answer = answers[Math.min(i, answers.length - 1)];
    i += 1;
    log.push({ path, at: Date.now() });
    if (answer === 'hang') {
      return new Promise((_, reject) =>
        options.signal?.addEventListener('abort', () =>
          reject(new DOMException('x', 'AbortError')),
        ),
      );
    }
    if (answer === 'network') return Promise.reject(new TypeError('Failed to fetch'));
    if (!delayMs) return Promise.resolve(answer);
    return new Promise((resolve) => setTimeout(() => resolve(answer), delayMs));
  });
}

function start(fetch, extra = {}) {
  const controller = new AbortController();
  const calls = { slow: 0, offline: 0 };
  const page = { visible: true, online: true, ...extra.page };
  const result = waitForServer({
    target: NEW,
    own: OWN,
    fetch,
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (timer) => clearTimeout(timer),
    random: extra.random ?? (() => 0.5),
    signal: controller.signal,
    visible: () => page.visible,
    online: () => page.online,
    onSlow: () => (calls.slow += 1),
    onOffline: () => (calls.offline += 1),
    ...extra.options,
  });
  let settled = null;
  result.then((value) => (settled = value));
  return { result, controller, calls, page, settled: () => settled };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T09:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('waitForServer', () => {
  it('is ready at once when the new build answers', async () => {
    const fetch = fetchOf([json(200, { build: NEW, version: '1.16' })]);
    const run = start(fetch);
    await vi.advanceTimersByTimeAsync(0);
    expect(run.settled()).toBe('ready');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/version');
    expect(fetch.mock.calls[0][1]).toMatchObject({ cache: 'no-store', credentials: 'same-origin' });
  });

  it('is ready on the 3rd ask, 2 s after each answer', async () => {
    const log = [];
    const fetch = fetchOf([json(503, null), json(200, { build: OWN }), json(200, { build: NEW })], {
      log,
    });
    const run = start(fetch);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.settled()).toBe('ready');
    expect(log.map((call) => call.at - log[0].at)).toEqual([0, 2000, 4000]);
  });

  it('asks one at a time, 2 s plus or minus 0.5 s after each answer', async () => {
    const log = [];
    const answered = [];
    let inFlight = 0;
    let most = 0;
    const fetch = vi.fn(() => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      log.push(Date.now());
      return new Promise((resolve) =>
        setTimeout(() => {
          inFlight -= 1;
          answered.push(Date.now());
          resolve(json(503, null));
        }, 1200),
      );
    });
    let turn = 0;
    const randoms = [0, 1, 0.25, 0.75, 0.5];
    start(fetch, { random: () => randoms[turn++ % randoms.length] });
    await vi.advanceTimersByTimeAsync(30000);
    expect(most).toBe(1);
    const gaps = log.slice(1).map((at, i) => at - answered[i]);
    expect(gaps.length).toBeGreaterThan(5);
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(WAIT.everyMs - WAIT.jitterMs);
      expect(gap).toBeLessThanOrEqual(WAIT.everyMs + WAIT.jitterMs);
    }
    expect(new Set(gaps).size).toBeGreaterThan(1);
  });

  it('says it is slow at 8 s, once', async () => {
    const run = start(fetchOf([json(503, null)]));
    await vi.advanceTimersByTimeAsync(7900);
    expect(run.calls.slow).toBe(0);
    await vi.advanceTimersByTimeAsync(400);
    expect(run.calls.slow).toBe(1);
    await vi.advanceTimersByTimeAsync(20000);
    expect(run.calls.slow).toBe(1);
  });

  it('says offline at once without asking, and asks once more when back online', async () => {
    const fetch = fetchOf([json(200, { build: NEW })]);
    const run = start(fetch, { page: { online: false } });
    await vi.advanceTimersByTimeAsync(0);
    expect(run.calls.offline).toBe(1);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60000);
    expect(fetch).not.toHaveBeenCalled();
    expect(run.settled()).toBeNull(); // offline time never gives up
    run.page.online = true;
    await vi.advanceTimersByTimeAsync(2500);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(run.settled()).toBe('ready');
  });

  it('says offline when an ask fails while offline', async () => {
    const run = start(fetchOf(['network']));
    run.page.online = true;
    await vi.advanceTimersByTimeAsync(0);
    expect(run.calls.offline).toBe(0);
    run.page.online = false;
    await vi.advanceTimersByTimeAsync(2500);
    expect(run.calls.offline).toBe(1);
  });

  it('gives up after 45 asks', async () => {
    const fetch = fetchOf([json(503, null)]);
    const run = start(fetch);
    await vi.advanceTimersByTimeAsync(44 * 2000);
    expect(fetch).toHaveBeenCalledTimes(45);
    expect(run.settled()).toBeNull();
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.settled()).toBe('gave-up');
    expect(fetch).toHaveBeenCalledTimes(45);
  });

  it('gives up after 90 s of visible time; hidden time does not count', async () => {
    const fetch = fetchOf([json(503, null)], { delayMs: 4000 }); // 6 s a turn: 15 asks in 90 s
    const run = start(fetch);
    await vi.advanceTimersByTimeAsync(30000);
    run.page.visible = false;
    await vi.advanceTimersByTimeAsync(60000);
    run.page.visible = true;
    await vi.advanceTimersByTimeAsync(55000);
    expect(run.settled()).toBeNull(); // 145 s since the start, about 85 s of them visible
    await vi.advanceTimersByTimeAsync(20000);
    expect(run.settled()).toBe('gave-up');
    expect(fetch.mock.calls.length).toBeLessThan(45);
  });

  it('asks once more after the device wakes before giving up', async () => {
    const answers = Array.from({ length: 45 }, () => json(503, null));
    const fetch = fetchOf([...answers, json(200, { build: NEW })]);
    const run = start(fetch);
    await vi.advanceTimersByTimeAsync(44 * 2000 + 1000);
    vi.setSystemTime(Date.now() + 10 * 60 * 1000); // the laptop slept 10 minutes
    await vi.advanceTimersByTimeAsync(1000);
    expect(fetch).toHaveBeenCalledTimes(46);
    expect(run.settled()).toBe('ready');
  });

  it('aborts each ask at 5 s and goes on', async () => {
    const fetch = fetchOf(['hang', json(200, { build: NEW })]);
    const run = start(fetch);
    await vi.advanceTimersByTimeAsync(4999);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.settled()).toBe('ready');
  });

  it('stops when Keep working aborts it', async () => {
    const fetch = fetchOf([json(503, null)]);
    const run = start(fetch);
    await vi.advanceTimersByTimeAsync(3000);
    run.controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(run.settled()).toBe('stopped');
    const calls = fetch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(20000);
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it("takes a newer build than the target, never 'local' or its own", async () => {
    const newer = start(fetchOf([json(200, { build: 'fff999.3.1' })]));
    await vi.advanceTimersByTimeAsync(0);
    expect(newer.settled()).toBe('ready');
    const notYet = start(
      fetchOf([
        json(200, { build: 'local' }),
        json(200, { build: OWN }),
        json(200, { build: 'bad id' }),
      ]),
    );
    await vi.advanceTimersByTimeAsync(5000);
    expect(notYet.settled()).toBeNull();
  });

  it('a newer build answers: ready with that build, told before it resolves (U3)', async () => {
    const heard = [];
    const fetch = fetchOf([
      json(200, { build: OWN, version: '1.15' }),
      json(200, { build: 'fff999.3.1', version: '1.17' }),
    ]);
    const run = start(fetch, {
      options: { onReady: (answer) => heard.push({ answer, settled: run.settled() }) },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(heard).toEqual([]); // the own build's answer is never told (U4's count)
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.settled()).toBe('ready');
    expect(heard).toEqual([{ answer: { build: 'fff999.3.1', version: '1.17' }, settled: null }]);
    const plain = start(fetchOf([json(200, { build: NEW, version: 7 })]), {
      options: { onReady: (answer) => heard.push(answer) },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(plain.settled()).toBe('ready');
    expect(heard.at(-1)).toEqual({ build: NEW, version: null });
  });

  it('with no target (a rollback) waits for /api/version 404 and /api/health 200', async () => {
    const answers = {
      '/api/version': [json(200, { build: OWN }), json(404, null), json(404, null)],
      '/api/health': [json(503, null), json(200, null)],
    };
    const fetch = vi.fn(async (path) => answers[path].shift() ?? json(404, null));
    const onReady = vi.fn();
    const run = start(fetch, { options: { target: null, onReady } });
    await vi.advanceTimersByTimeAsync(0);
    expect(run.settled()).toBeNull();
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.settled()).toBeNull(); // 404, but health 503
    await vi.advanceTimersByTimeAsync(2000);
    expect(run.settled()).toBe('ready');
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      '/api/version',
      '/api/version',
      '/api/health',
      '/api/version',
      '/api/health',
    ]);
    expect(onReady).not.toHaveBeenCalled(); // no build answered
  });
});

describe('warmCache', () => {
  const HTML = `<!DOCTYPE html><html><head>
    <link rel="stylesheet" href="/_next/static/css/app.css?v=1&amp;x=2">
    <script src="/_next/static/chunks/main.js" async></script>
    <script src="https://cdn.example.com/_next/static/chunks/evil.js"></script>
    <link rel="icon" href="/icons/icon.svg">
    <script src='/_next/static/chunks/main.js'></script>
  </head></html>`;

  it('fetches the page and only its same-origin /_next/static/ files', async () => {
    vi.useRealTimers();
    const fetch = vi.fn(async (url) =>
      url.endsWith('/team?x=1') ? { ok: true, text: async () => HTML } : { ok: true },
    );
    const count = await warmCache({ fetch, href: 'http://localhost:3100/team?x=1' });
    expect(count).toBe(2);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://localhost:3100/team?x=1',
      'http://localhost:3100/_next/static/css/app.css?v=1&x=2',
      'http://localhost:3100/_next/static/chunks/main.js',
    ]);
    expect(fetch.mock.calls[1][1]).toEqual({ credentials: 'same-origin' });
  });

  it('never throws', async () => {
    vi.useRealTimers();
    await expect(
      warmCache({ fetch: () => Promise.reject(new Error('x')), href: 'http://h/' }),
    ).resolves.toBe(0);
    await expect(
      warmCache({ fetch: async () => ({ ok: false }), href: 'http://h/' }),
    ).resolves.toBe(0);
    await expect(
      warmCache({
        fetch: async () => ({
          ok: true,
          text: async () => {
            throw new Error('x');
          },
        }),
        href: 'http://h/',
      }),
    ).resolves.toBe(0);
    const files = vi.fn(async (url) =>
      url === 'http://h/' ? { ok: true, text: async () => HTML } : Promise.reject(new Error('x')),
    );
    await expect(warmCache({ fetch: files, href: 'http://h/' })).resolves.toBe(2);
    expect(staticFilesOf('<script src="::bad">', 'http://h/')).toEqual([]);
  });
});
