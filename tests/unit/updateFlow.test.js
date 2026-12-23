// The update flow's steps (CONTRACT 31, U3, U8, U12 to U14, W5, Flow 6) on createFlow, with fake
// storage, a fake page and fake timers: the build that answered the server wait is the hand-off's
// `to` (a newer one than the target too, so the landing ends with its toast), the cover's line
// rides beside the v1 flag, and the pop-up opened again folds slides seen in another tab.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_FLOW, createFlow } from '@/components/update/useUpdateFlow';
import { HANDOFF_KEY, HANDOFF_LINE_KEY } from '@/components/update/handoff';
import { getUpdate, noteBuild, resetUpdateForTests } from '@/components/update/updateStore';
import { seenKey } from '@/components/whatsNew/whatsNewClient';

const OWN = 'aaa111.1.1';
const TARGET = 'bbb222.2.1';
const NEWER = 'ccc333.3.1';
const USER = 7;
const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const DECK = {
  data: {
    version: '1.16',
    title: "What's new in Daybook 1.16",
    unseen: true,
    slides: [1, 2, 3].map((n) => ({
      id: `s${n}`,
      title: `Slide ${n}`,
      lines: [`Line ${n}a`, `Line ${n}b`],
      picture: { src: '/whats-new/1.16/slide.webp', alt: `Picture ${n}` },
    })),
  },
};

function fakeStorage() {
  const values = new Map();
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

/** A page on /today with build OWN; TARGET (1.16) pending. */
function setUpPage() {
  const local = fakeStorage();
  const session = fakeStorage();
  const reload = vi.fn();
  const listeners = { addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal('window', {
    ...listeners,
    localStorage: local,
    sessionStorage: session,
    scrollY: 0,
    matchMedia: () => ({ matches: true }), // Reduce motion: the cover shows 600 ms
    fetch: async () => answer(null, 404), // the warm cache
  });
  vi.stubGlobal('document', { visibilityState: 'visible', getElementById: () => null, body: {} });
  vi.stubGlobal('location', {
    href: 'http://localhost/today',
    pathname: '/today',
    search: '',
    hash: '',
    reload,
  });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path) => (path === '/api/whats-new' ? answer(DECK) : answer(null, 404))),
  );
  resetUpdateForTests({ local, session, own: OWN, ownVersion: '1.15' });
  noteBuild({ build: TARGET, version: '1.16' });
  return { local, session, reload };
}

function flowOf() {
  const flow = {
    current: { ...INITIAL_FLOW, cover: null, inTab: false, deck: null, folded: false, slide: 0 },
  };
  const ctx = {
    setFlow: (change) => {
      flow.current = change(flow.current);
    },
    flow,
    toast: vi.fn(),
    userId: USER,
    seen: '',
    coverRef: { current: null },
    tabRef: { current: null },
  };
  return { flow, actions: createFlow(ctx) };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-22T09:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  resetUpdateForTests();
});

describe('Update now and the hand-off (U12 to U14)', () => {
  it('hands off to the build that answered the server wait, a newer one than the target too', async () => {
    const { session, reload } = setUpPage();
    const { actions } = flowOf();
    actions.r.serverFetch = vi.fn(async () => answer({ build: NEWER, version: '1.17' }));
    actions.updateNow();
    await vi.advanceTimersByTimeAsync(3000);
    expect(reload).toHaveBeenCalledTimes(1);
    const flag = JSON.parse(session.getItem(HANDOFF_KEY));
    expect(flag).toMatchObject({ v: 1, from: OWN, to: NEWER, version: '1.17', kind: 'version' });
    expect(getUpdate()).toMatchObject({ pending: true, build: NEWER, version: '1.17' });
  });

  it('hands off to the target when the target answers', async () => {
    const { session, reload } = setUpPage();
    const { actions } = flowOf();
    actions.r.serverFetch = vi.fn(async () => answer({ build: TARGET, version: '1.16' }));
    actions.updateNow();
    await vi.advanceTimersByTimeAsync(3000);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(JSON.parse(session.getItem(HANDOFF_KEY))).toMatchObject({ to: TARGET, version: '1.16' });
  });

  it("writes the cover's line beside the flag, so the landing keeps it", async () => {
    for (const [press, line] of [
      ['updateNow', 'button'],
      ['anyway', 'anyway'],
    ]) {
      const { session, reload } = setUpPage();
      const { actions } = flowOf();
      actions.r.serverFetch = vi.fn(async () => answer({ build: TARGET, version: '1.16' }));
      actions[press]();
      await vi.advanceTimersByTimeAsync(3000);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(session.getItem(HANDOFF_LINE_KEY)).toBe(line);
      expect(JSON.parse(session.getItem(HANDOFF_KEY))).not.toHaveProperty('line'); // v1 as it is
    }
  });
});

describe('the slides when the pop-up opens again (U8, W5, Flow 6)', () => {
  it('opens from the tab folded once the slides were seen in another tab', async () => {
    const { local } = setUpPage();
    const { flow, actions } = flowOf();
    actions.open();
    await vi.advanceTimersByTimeAsync(0);
    expect(flow.current).toMatchObject({ popup: true, folded: false, slide: 0 });
    expect(flow.current.deck?.version).toBe('1.16');
    actions.setSlide(1);
    actions.later();
    expect(flow.current.popup).toBe(false);

    local.setItem(seenKey(USER), '1.16'); // Skip in another tab
    actions.open();
    expect(flow.current).toMatchObject({ popup: true, folded: true });
  });

  it('opens at the slide they were on when not seen, or seen only for an older version', async () => {
    const { local } = setUpPage();
    const { flow, actions } = flowOf();
    actions.open();
    await vi.advanceTimersByTimeAsync(0);
    actions.setSlide(1);
    actions.later();
    local.setItem(seenKey(USER), '1.15');
    actions.open();
    expect(flow.current).toMatchObject({ popup: true, folded: false, slide: 1 });
  });

  it('folds open slides when "seen" comes from another tab', async () => {
    const { local } = setUpPage();
    const { flow, actions } = flowOf();
    actions.open();
    await vi.advanceTimersByTimeAsync(0);
    actions.foldIfSeen();
    expect(flow.current.folded).toBe(false);
    local.setItem(seenKey(USER), '1.16');
    actions.foldIfSeen();
    expect(flow.current).toMatchObject({ popup: true, folded: true });
  });
});
