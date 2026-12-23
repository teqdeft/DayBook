// The live tab hands every result's build to the update store (CONTRACT 31, U3): its own checks'
// and the leader's results heard by the other tabs; never for old-format messages.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { liveName, resultMessage } from '@/components/live/liveChannel';
import { createLiveStore } from '@/components/live/liveStore';
import { createLiveTab } from '@/components/live/liveTab';
import { fakeBus, fakeLocks, settle, USER } from '../helpers/liveFakes';

const DATA = { data: { userId: USER, items: [], more: false, unreadCount: 0, latestId: 100 } };
let headers;
let bus;
let locks;
let tabs;

const fetch = vi.fn(async () => ({
  status: 200,
  ok: true,
  headers: new Headers({ 'content-type': 'application/json', ...headers }),
  json: async () => DATA,
}));

function open(name) {
  const builds = [];
  const live = createLiveTab({
    tabId: name,
    userId: USER,
    store: createLiveStore({ userId: USER, cursor: 100 }),
    fetch,
    locks,
    channelFactory: bus.factory(),
    now: () => Date.now(),
    random: () => 0.5,
    self: () => ({ visible: true, front: name === 'a', audio: false }),
    prefs: () => ({ choice: 'all', preview: true }),
    alerted: () => new Set(),
    stackIds: () => [],
    onBatch: () => {},
    onStop: () => {},
    onBuild: (build) => builds.push(build),
  });
  const tab = { name, live, builds };
  tabs.push(tab);
  return tab;
}

beforeEach(() => {
  vi.useFakeTimers();
  bus = fakeBus();
  locks = fakeLocks();
  tabs = [];
  headers = { 'x-daybook-build': 'def456.2.1', 'x-daybook-version': '1.16' };
  fetch.mockClear();
});
afterEach(() => {
  tabs.forEach((tab) => tab.live.stop());
  vi.useRealTimers();
});

describe('onBuild', () => {
  it("is called with the leader's build, in the leader and in the other tabs", async () => {
    const a = open('a');
    const b = open('b');
    await settle();
    expect(a.live.isLeader()).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(a.builds).toEqual([{ build: 'def456.2.1', version: '1.16' }]);
    expect(b.builds).toEqual([{ build: 'def456.2.1', version: '1.16' }]);
  });

  it('gets nulls for a missing header', async () => {
    headers = {};
    const a = open('a');
    await settle();
    expect(a.builds).toEqual([{ build: null, version: null }]);
  });

  it('is not called for a result whose headers do not count', async () => {
    headers = { 'x-daybook-build': 'not a build' };
    const a = open('a');
    const b = open('b');
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(a.builds).toEqual([]);
    expect(b.builds).toEqual([]);
  });

  it('is not called for an old-format result (a tab of 1.14 leading)', async () => {
    const b = open('b');
    await settle();
    b.builds.length = 0;
    const old = bus.factory()(liveName(USER)); // the old tab's channel
    const {
      build: _b,
      version: _v,
      ...oldResult
    } = resultMessage({
      answer: { userId: USER, items: [], more: false, unreadCount: 0, latestId: 101 },
      checkedAt: Date.now(),
    });
    old.postMessage(oldResult);
    await settle();
    expect(b.builds).toEqual([]);
    old.postMessage({ ...oldResult, latestId: 102, build: 'fff999.3.1', version: '1.17' });
    await settle();
    expect(b.builds).toEqual([{ build: 'fff999.3.1', version: '1.17' }]);
  });
});
