// A self-refreshing page never meets a new build (CONTRACT 31, U9): it pauses while an update is
// pending, asks GET /api/version for its own build first, and asks the pop-up again after 15
// minutes of skips or on a new company day.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const effects = vi.hoisted(() => []);
vi.mock('react', async (original) => ({
  ...(await original()),
  useEffect: (effect) => effects.push(effect),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const {
  default: AutoRefresh,
  companyDay,
  createRefreshGate,
} = await import('@/app/(app)/today/AutoRefresh');
const { setCompanyZone } = await import('@/components/update/companyZone');
const { setNowForTests } = await import('@/lib/time');
const store = await import('@/components/update/updateStore');
const { clearAgain, getUpdate, noteBuild, resetUpdateForTests } = store;

const OWN = 'abc123.1.1';
const answer = (status, body) => async () => ({ status, json: async () => body });

function gate({
  fetch = answer(200, { build: OWN, version: '1.15' }),
  own = OWN,
  day = '2026-12-22',
} = {}) {
  const clock = { at: 0, day };
  const refresh = vi.fn();
  const fetchFn = vi.fn(fetch);
  const timers = [];
  const made = createRefreshGate({
    refresh,
    fetch: fetchFn,
    own,
    clock: () => clock.at,
    day: () => clock.day,
    setTimer: (fn, ms) => timers.push({ fn, ms }) - 1,
    clearTimer: (i) => (timers[i] = null),
  });
  return { ...made, refresh, fetch: fetchFn, clock, timers };
}

beforeEach(() => {
  resetUpdateForTests({ own: OWN, ownVersion: '1.15' });
  effects.length = 0;
});

describe('createRefreshGate', () => {
  it("refreshes at once on a 'local' build, without asking", async () => {
    const g = gate({ own: 'local' });
    expect(await g.tick()).toBe('refreshed');
    expect(g.fetch).not.toHaveBeenCalled();
    expect(g.refresh).toHaveBeenCalledTimes(1);
  });

  it('asks /api/version first and refreshes when the build is its own', async () => {
    const g = gate();
    expect(await g.tick()).toBe('refreshed');
    expect(g.fetch).toHaveBeenCalledWith(
      '/api/version',
      expect.objectContaining({ cache: 'no-store' }),
    );
    expect(g.refresh).toHaveBeenCalledTimes(1);
  });

  it('skips and makes the update pending when another build answers', async () => {
    const g = gate({ fetch: answer(200, { build: 'def456.2.1', version: '1.16' }) });
    expect(await g.tick()).toBe('skipped');
    expect(g.refresh).not.toHaveBeenCalled();
    expect(getUpdate()).toMatchObject({ pending: true, build: 'def456.2.1', kind: 'version' });
    expect(await g.tick()).toBe('pending');
    expect(g.fetch).toHaveBeenCalledTimes(1);
  });

  it('skips on a 503, a 404, a network error, junk and an answer after 5 s', async () => {
    for (const fetch of [
      answer(503, null),
      answer(404, null),
      () => Promise.reject(new TypeError('Failed to fetch')),
      answer(200, { build: 'bad id' }),
      async () => ({
        status: 200,
        json: async () => {
          throw new SyntaxError('x');
        },
      }),
    ]) {
      const g = gate({ fetch });
      expect(await g.tick()).toBe('skipped');
      expect(g.refresh).not.toHaveBeenCalled();
      expect(getUpdate().pending).toBe(false);
    }
    const g = gate({ fetch: () => new Promise(() => {}) });
    const ticking = g.tick();
    expect(await g.tick()).toBe('busy'); // one at a time
    expect(g.timers[0].ms).toBe(5000);
    g.timers[0].fn();
    expect(await ticking).toBe('skipped');
  });

  it('never refreshes while pending, and asks again after 15 minutes of skips', async () => {
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    const g = gate();
    clearAgain();
    expect(await g.tick()).toBe('pending');
    g.clock.at = 14 * 60 * 1000;
    await g.tick();
    expect(getUpdate().again).toBe(false);
    g.clock.at = 15 * 60 * 1000;
    await g.tick();
    expect(getUpdate().again).toBe(true);
    expect(g.refresh).not.toHaveBeenCalled();
  });

  it('asks again on a new company day', async () => {
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    const g = gate();
    await g.tick();
    expect(getUpdate().again).toBe(false);
    g.clock.at = 60_000;
    g.clock.day = '2026-12-23';
    await g.tick();
    expect(getUpdate().again).toBe(true);
  });

  it('a refresh after the update ends starts the count again', async () => {
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    const g = gate();
    await g.tick();
    for (let i = 0; i < 3; i += 1) noteBuild({ build: OWN, version: '1.15' }); // rolled back
    g.clock.at = 10 * 60 * 1000;
    expect(await g.tick()).toBe('refreshed');
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    g.clock.at = 20 * 60 * 1000;
    await g.tick();
    expect(getUpdate().again).toBe(false);
  });
});

describe('companyDay', () => {
  it("uses the page's zone, else the zone the shell set, else the UTC day", () => {
    setNowForTests('2026-12-22T20:00:00Z'); // 1:30 AM on the 23rd in Kolkata
    try {
      setCompanyZone(null);
      expect(companyDay()).toBe('2026-12-22');
      setCompanyZone('Asia/Kolkata');
      expect(companyDay()).toBe('2026-12-23');
      expect(companyDay('America/New_York')).toBe('2026-12-22');
      setCompanyZone('');
      expect(companyDay()).toBe('2026-12-22');
    } finally {
      setCompanyZone(null);
      setNowForTests(null);
    }
  });
});

describe('AutoRefresh', () => {
  it('tells the store the page refreshes itself while mounted', () => {
    AutoRefresh({ seconds: 60 });
    const listeners = {};
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (type, fn) => (listeners[type] = fn),
      removeEventListener: vi.fn(),
    });
    const stop = effects[0]();
    expect(getUpdate().refreshes).toBe(true);
    stop();
    expect(getUpdate().refreshes).toBe(false);
    vi.unstubAllGlobals();
  });
});
