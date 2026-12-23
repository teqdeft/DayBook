// The hand-off flag (CONTRACT 31, U13): written by the old page right before its reload, taken by
// the new one; the launch script puts the landing on <html> before the first paint only for a
// fresh v1 flag for this address, and starts the failsafe.
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  HANDOFF_KEY,
  HANDOFF_LINE_KEY,
  HANDOFF_MAX_AGE_MS,
  HANDOFF_SCRIPT,
  LANDING_FAILSAFE_MS,
  takeHandoff,
  writeHandoff,
} from '@/components/update/handoff';
import { LAUNCH_SCRIPT } from '@/components/launchScript';

function fakeStorage(entries = {}) {
  const values = new Map(Object.entries(entries));
  return {
    values,
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

const AT = 1_766_400_000_000;
const FLAG = {
  from: 'abc123.1.1',
  to: 'def456.2.1',
  version: '1.16',
  kind: 'version',
  at: AT,
  path: '/team?tab=all#x',
  scrollY: 1200.4,
  slide: 1,
  toast: { title: 'Checked in at the office at 9:41 AM' },
};

describe('writeHandoff and takeHandoff', () => {
  it('round-trip the flag with v: 1, its toast and a rounded scroll', () => {
    const storage = fakeStorage();
    expect(writeHandoff(storage, FLAG)).toBe(true);
    expect(JSON.parse(storage.getItem(HANDOFF_KEY))).toMatchObject({ v: 1, scrollY: 1200 });
    const taken = takeHandoff(storage, { now: AT + 900, path: '/team?tab=all#x' });
    expect(taken).toEqual({
      ...FLAG,
      v: 1,
      scrollY: 1200,
      toast: { title: 'Checked in at the office at 9:41 AM', body: undefined },
    });
    expect(storage.getItem(HANDOFF_KEY)).toBeNull();
  });

  it('is stale after 30 s (30 001 ms) and removed either way', () => {
    const storage = fakeStorage();
    writeHandoff(storage, FLAG);
    expect(takeHandoff(storage, { now: AT + HANDOFF_MAX_AGE_MS, path: FLAG.path })).not.toBeNull();
    writeHandoff(storage, FLAG);
    expect(takeHandoff(storage, { now: AT + 30_001, path: FLAG.path })).toBeNull();
    expect(storage.values.has(HANDOFF_KEY)).toBe(false);
    writeHandoff(storage, FLAG);
    expect(takeHandoff(storage, { now: AT - 1, path: FLAG.path })).toBeNull();
  });

  it('ignores and removes a flag for another address, a v: 2 flag and junk', () => {
    const storage = fakeStorage();
    writeHandoff(storage, FLAG);
    expect(takeHandoff(storage, { now: AT, path: '/today' })).toBeNull();
    expect(storage.values.has(HANDOFF_KEY)).toBe(false);
    storage.setItem(HANDOFF_KEY, JSON.stringify({ ...FLAG, v: 2 }));
    expect(takeHandoff(storage, { now: AT, path: FLAG.path })).toBeNull();
    storage.setItem(HANDOFF_KEY, '{not json');
    expect(takeHandoff(storage, { now: AT, path: FLAG.path })).toBeNull();
    expect(storage.values.has(HANDOFF_KEY)).toBe(false);
  });

  it('keeps a null target, slide and toast, and never throws on full storage', () => {
    const storage = fakeStorage();
    writeHandoff(storage, {
      ...FLAG,
      to: null,
      version: null,
      kind: 'fix',
      slide: null,
      toast: null,
    });
    expect(takeHandoff(storage, { now: AT, path: FLAG.path })).toMatchObject({
      to: null,
      version: null,
      kind: 'fix',
      slide: null,
      toast: null,
    });
    const full = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(writeHandoff(full, FLAG)).toBe(false);
  });
});

/** Runs a script as the browser would, against a fake <html>, storage, clock and address. */
function run(source, { session = fakeStorage(), now = AT + 500, href = FLAG.path } = {}) {
  const attributes = new Map();
  const timers = [];
  const [pathname, rest = ''] = href.split('?');
  const [search, hash] = rest
    ? [`?${rest.split('#')[0]}`, rest.includes('#') ? `#${rest.split('#')[1]}` : '']
    : ['', ''];
  const window = { matchMedia: () => ({ matches: false }) };
  const context = {
    window,
    document: {
      documentElement: {
        setAttribute: (name, value) => attributes.set(name, String(value)),
        removeAttribute: (name) => attributes.delete(name),
      },
    },
    navigator: { webdriver: false },
    localStorage: fakeStorage(),
    sessionStorage: session,
    location: { pathname, search, hash },
    Date: { now: () => now },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
  };
  vm.runInNewContext(source, context);
  return { attributes, session, timers, window };
}

describe('the launch script with a hand-off flag', () => {
  it('puts the landing on <html> and starts the failsafe for a fresh flag', () => {
    const session = fakeStorage();
    writeHandoff(session, FLAG);
    const { attributes, timers } = run(LAUNCH_SCRIPT, { session });
    expect(attributes.get('data-update')).toBe('landing');
    expect(attributes.get('data-update-kind')).toBe('version');
    expect(attributes.get('data-launch')).toBe('skip');
    expect(timers).toHaveLength(1);
    expect(timers[0].ms).toBe(LANDING_FAILSAFE_MS);
    timers[0].fn();
    expect(attributes.has('data-update')).toBe(false);
    expect(session.values.has(HANDOFF_KEY)).toBe(true); // UpdateLanding takes it
  });

  it("puts the cover's line on <html> and takes the line key (U14)", () => {
    for (const line of ['button', 'anyway', 'saved', 'report']) {
      const session = fakeStorage();
      writeHandoff(session, FLAG, line);
      expect(session.values.get(HANDOFF_LINE_KEY)).toBe(line);
      const { attributes } = run(LAUNCH_SCRIPT, { session });
      expect(attributes.get('data-update-line')).toBe(line);
      expect(session.values.has(HANDOFF_LINE_KEY)).toBe(false);
      expect(session.values.has(HANDOFF_KEY)).toBe(true);
    }
  });

  it('puts no line on <html> without one or for an odd one (the landing shows the button line)', () => {
    for (const line of [null, 'other']) {
      const session = fakeStorage();
      writeHandoff(session, FLAG);
      if (line) session.setItem(HANDOFF_LINE_KEY, line);
      const { attributes } = run(HANDOFF_SCRIPT, { session });
      expect(attributes.get('data-update')).toBe('landing');
      expect(attributes.has('data-update-line')).toBe(false);
      expect(session.values.has(HANDOFF_LINE_KEY)).toBe(false);
    }
  });

  it('says fix for a fix', () => {
    const session = fakeStorage();
    writeHandoff(session, { ...FLAG, kind: 'fix' });
    expect(run(HANDOFF_SCRIPT, { session }).attributes.get('data-update-kind')).toBe('fix');
  });

  it('removes a stale flag, one for another address and a v: 2 one, and shows nothing', () => {
    const cases = [
      { now: AT + 30_001 },
      { href: '/today' },
      { flag: { ...FLAG, v: 2 } },
      { raw: '{broken' },
    ];
    for (const { flag, raw, ...where } of cases) {
      const session = fakeStorage();
      if (raw) session.setItem(HANDOFF_KEY, raw);
      else if (flag) session.setItem(HANDOFF_KEY, JSON.stringify(flag));
      else writeHandoff(session, FLAG);
      session.setItem(HANDOFF_LINE_KEY, 'saved');
      const { attributes, timers } = run(HANDOFF_SCRIPT, { session, ...where });
      expect(attributes.has('data-update')).toBe(false);
      expect(attributes.has('data-update-line')).toBe(false);
      expect(timers).toHaveLength(0);
      expect(session.values.has(HANDOFF_KEY)).toBe(false);
      expect(session.values.has(HANDOFF_LINE_KEY)).toBe(false);
    }
  });

  it('changes nothing without a flag', () => {
    const { attributes, timers } = run(HANDOFF_SCRIPT);
    expect([...attributes.keys()]).toEqual([]);
    expect(timers).toHaveLength(0);
  });
});
