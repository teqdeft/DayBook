// The update store (CONTRACT 31, U3, U4, U8, U15): pending against the tab's own build, Later per
// build shared by the tabs of a browser, "shown" once per build per tab session.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LATER_PREFIX,
  SHOWN_PREFIX,
  askAgain,
  chooseLater,
  clearAgain,
  getUpdate,
  markShown,
  noteBuild,
  noteBuildFrom,
  resetUpdateForTests,
  startUpdateStore,
  subscribeUpdate,
  updatePending,
  writeEnded,
  writeStarted,
  writesInFlight,
  onWritesSettled,
} from '@/components/update/updateStore';
import { setNowForTests } from '@/lib/time';

function fakeStorage(entries = {}) {
  const values = new Map(Object.entries(entries));
  return {
    values,
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

/** A fetch answering /api/version and /api/health with these statuses. */
const statusFetch = (version, health) =>
  vi.fn(async (path) => ({ status: path === '/api/version' ? version : health }));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
let local;
let session;

function fresh({ own = 'abc123.1.1', fetch = statusFetch(200, 200) } = {}) {
  local = fakeStorage();
  session = fakeStorage();
  resetUpdateForTests({ fetch, local, session, own, ownVersion: '1.15' });
}

beforeEach(() => {
  setNowForTests('2026-12-22T09:00:00Z');
  fresh();
});

describe('pending', () => {
  it("never happens when the tab's own build is 'local'", () => {
    fresh({ own: 'local' });
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    noteBuild({ build: null, version: null });
    noteBuild({ build: null, version: null });
    expect(getUpdate().pending).toBe(false);
    expect(updatePending()).toBe(false);
  });

  it('starts at once for another valid build, with its kind', () => {
    const heard = vi.fn();
    subscribeUpdate(heard);
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    expect(getUpdate()).toMatchObject({
      pending: true,
      build: 'def456.2.1',
      version: '1.16',
      kind: 'version',
      later: false,
    });
    expect(heard).toHaveBeenCalled();
    noteBuild({ build: 'fff999.3.1', version: '1.15' }); // a second deploy: the newest wins
    expect(getUpdate()).toMatchObject({ build: 'fff999.3.1', kind: 'fix' });
  });

  it("is neither started nor cleared by a server 'local'", () => {
    noteBuild({ build: 'local', version: '1.15' });
    expect(getUpdate().pending).toBe(false);
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    for (let i = 0; i < 5; i += 1) noteBuild({ build: 'local', version: '1.15' });
    expect(getUpdate().pending).toBe(true);
  });

  it('ends after 3 own-build answers in a row (a rollback), removing its keys', () => {
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    chooseLater();
    markShown();
    noteBuild({ build: 'abc123.1.1', version: '1.15' });
    noteBuild({ build: 'abc123.1.1', version: '1.15' });
    noteBuild({ build: 'def456.2.1', version: '1.16' }); // the run breaks
    noteBuild({ build: 'abc123.1.1', version: '1.15' });
    noteBuild({ build: 'abc123.1.1', version: '1.15' });
    expect(getUpdate().pending).toBe(true);
    noteBuild({ build: 'abc123.1.1', version: '1.15' });
    expect(getUpdate()).toMatchObject({ pending: false, build: null, later: false });
    expect(local.values.has(`${LATER_PREFIX}def456.2.1`)).toBe(false);
    expect(session.values.has(`${SHOWN_PREFIX}def456.2.1`)).toBe(false);
  });

  it('counts a missing header only after 2 in a row, confirmed by a 404 and health 200', async () => {
    const fetch = statusFetch(404, 200);
    fresh({ fetch });
    noteBuild({ build: null, version: null });
    await flush();
    expect(getUpdate().pending).toBe(false);
    noteBuild({ build: 'abc123.1.1', version: '1.15' }); // the own build clears the count
    noteBuild({ build: null, version: null });
    await flush();
    expect(fetch).not.toHaveBeenCalled();
    noteBuild({ build: null, version: null });
    await flush();
    expect(fetch).toHaveBeenCalledWith('/api/version', expect.anything());
    expect(fetch).toHaveBeenCalledWith('/api/health', expect.anything());
    expect(getUpdate()).toMatchObject({ pending: true, build: null, version: null, kind: 'fix' });
  });

  it("isn't pending for a missing header when /api/version still answers or health fails", async () => {
    for (const fetch of [statusFetch(200, 200), statusFetch(404, 503), statusFetch(503, 200)]) {
      fresh({ fetch });
      noteBuild({ build: null, version: null });
      noteBuild({ build: null, version: null });
      await flush();
      expect(getUpdate().pending).toBe(false);
    }
  });

  it('reads the headers of an apiFetch answer and never throws', () => {
    const headers = new Headers({ 'content-type': 'application/json', 'x-daybook-build': 'def' });
    noteBuildFrom({ status: 200, headers });
    expect(getUpdate().build).toBe('def');
    expect(() => noteBuildFrom(null)).not.toThrow();
    expect(() =>
      noteBuildFrom({
        status: 200,
        headers: {
          get: () => {
            throw new Error('x');
          },
        },
      }),
    ).not.toThrow();
  });
});

describe('Later and shown', () => {
  it('Later writes the key of this build, and a storage event from another tab sets later', () => {
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    chooseLater();
    expect(local.getItem(`${LATER_PREFIX}def456.2.1`)).toBe('1');
    expect(getUpdate().later).toBe(true);

    fresh();
    const listeners = {};
    const win = {
      addEventListener: (type, fn) => (listeners[type] = fn),
      removeEventListener: vi.fn(),
    };
    const stop = startUpdateStore(win);
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    listeners.storage({ key: `${LATER_PREFIX}other`, newValue: '1' });
    expect(getUpdate().later).toBe(false);
    listeners.storage({ key: `${LATER_PREFIX}def456.2.1`, newValue: '1' });
    expect(getUpdate().later).toBe(true);
    stop();
    expect(win.removeEventListener).toHaveBeenCalledWith('storage', listeners.storage);
  });

  it('a build already put off in another tab starts with later; a newer build asks again', () => {
    local.setItem(`${LATER_PREFIX}def456.2.1`, '1');
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    expect(getUpdate().later).toBe(true);
    noteBuild({ build: 'fff999.3.1', version: '1.17' });
    expect(getUpdate()).toMatchObject({ build: 'fff999.3.1', later: false });
  });

  it('a missing header has the key "none"', () => {
    resetUpdateForTests({ fetch: statusFetch(404, 200), local, session, own: 'abc' });
    noteBuild({ build: null, version: null });
    noteBuild({ build: null, version: null });
    return flush().then(() => {
      chooseLater();
      expect(local.getItem(`${LATER_PREFIX}none`)).toBe('1');
    });
  });

  it('markShown says true once per build per tab session', () => {
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    expect(markShown()).toBe(true);
    expect(markShown()).toBe(false);
    expect(session.getItem(`${SHOWN_PREFIX}def456.2.1`)).toBe('1');
    noteBuild({ build: 'fff999.3.1', version: '1.17' });
    expect(markShown()).toBe(true);
  });

  it("removes other builds' keys when a page loads, keeping its own build's", () => {
    local.setItem(`${LATER_PREFIX}old1`, '1');
    local.setItem(`${LATER_PREFIX}abc123.1.1`, '1');
    local.setItem('daybook:theme', 'dark');
    session.setItem(`${SHOWN_PREFIX}old1`, '1');
    startUpdateStore({ addEventListener() {}, removeEventListener() {} });
    expect([...local.values.keys()].sort()).toEqual(['daybook:theme', `${LATER_PREFIX}abc123.1.1`]);
    expect(session.values.size).toBe(0);
  });

  it("forgets nothing on a 'local' page (next dev, where only a test simulates)", () => {
    fresh({ own: 'local' });
    local.setItem(`${LATER_PREFIX}e2e-next`, '1');
    startUpdateStore({ addEventListener() {}, removeEventListener() {} });
    expect(local.getItem(`${LATER_PREFIX}e2e-next`)).toBe('1');
  });

  it('asks again at most once an hour (U8)', () => {
    askAgain();
    expect(getUpdate().again).toBe(false); // nothing pending
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    askAgain();
    expect(getUpdate().again).toBe(true);
    clearAgain();
    setNowForTests('2026-12-22T09:59:00Z');
    askAgain();
    expect(getUpdate().again).toBe(false);
    setNowForTests('2026-12-22T10:00:01Z');
    askAgain();
    expect(getUpdate().again).toBe(true);
  });
});

describe('writes in flight', () => {
  it('counts non-GET calls and tells when the last one settles', () => {
    const settled = vi.fn();
    onWritesSettled(settled);
    writeStarted();
    writeStarted();
    expect(writesInFlight()).toBe(2);
    writeEnded();
    expect(settled).not.toHaveBeenCalled();
    writeEnded();
    expect(writesInFlight()).toBe(0);
    expect(settled).toHaveBeenCalledTimes(1);
  });
});
