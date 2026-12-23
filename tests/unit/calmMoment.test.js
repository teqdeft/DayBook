// The calm moment (CONTRACT 31, U6): the pop-up opens only when nothing is going on.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUIET_MS, isCalm, resetCalmForTests, watchActivity } from '@/components/update/calmMoment';
import { resetUpdateForTests, writeEnded, writeStarted } from '@/components/update/updateStore';

/** A page: visible, nothing open, nothing focused, launch splash skipped. */
function fakeDoc({ open = [], active = null, visible = true, launch = 'skip' } = {}) {
  const listeners = {};
  return {
    listeners,
    visibilityState: visible ? 'visible' : 'hidden',
    activeElement: active,
    documentElement: { getAttribute: (name) => (name === 'data-launch' ? launch : null) },
    querySelector: (selector) =>
      open.some((one) => selector.split(', ').includes(one)) ? { selector } : null,
    addEventListener: (type, fn) => (listeners[type] = [...(listeners[type] ?? []), fn]),
    removeEventListener: (type, fn) => (listeners[type] = listeners[type].filter((f) => f !== fn)),
  };
}
const field = (tagName, type, extra = {}) => ({
  tagName,
  type,
  getAttribute: () => null,
  ...extra,
});
const LATER = 60_000;

beforeEach(() => {
  resetCalmForTests();
  resetUpdateForTests();
});
afterEach(() => vi.restoreAllMocks());

describe('isCalm', () => {
  it('is calm on a quiet, visible page with nothing open', () => {
    expect(isCalm(fakeDoc(), { now: LATER })).toBe(true);
  });

  it('is not calm within 3 s of activity, and calm after', () => {
    const doc = fakeDoc();
    const stop = watchActivity(doc);
    vi.spyOn(performance, 'now').mockReturnValue(LATER);
    for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart']) {
      resetCalmForTests();
      doc.listeners[type].forEach((fn) => fn());
      expect([type, isCalm(doc, { now: LATER + QUIET_MS - 1 })]).toEqual([type, false]);
      expect([type, isCalm(doc, { now: LATER + QUIET_MS })]).toEqual([type, true]);
    }
    stop();
    expect(doc.listeners.keydown).toEqual([]);
  });

  it('two watchers each stop only their own listeners', () => {
    const doc = fakeDoc();
    const stopA = watchActivity(doc);
    watchActivity(doc);
    stopA();
    expect(doc.listeners.pointerdown).toHaveLength(1);
  });

  it('is not calm with a dialog, a modal, an open list of suggestions or a menu', () => {
    for (const open of [
      '[role="dialog"]',
      '[aria-modal="true"]',
      '[role="combobox"][aria-expanded="true"]',
      '[role="menu"]',
    ]) {
      expect([open, isCalm(fakeDoc({ open: [open] }), { now: LATER })]).toEqual([open, false]);
    }
  });

  it('is not calm with a text entry focused; a checkbox or a button focused is calm', () => {
    for (const active of [
      field('TEXTAREA'),
      field('INPUT', 'text'),
      field('INPUT', 'search'),
      field('INPUT', 'number'),
      field('INPUT', 'date'),
      field('DIV', undefined, { isContentEditable: true }),
    ]) {
      expect(isCalm(fakeDoc({ active }), { now: LATER })).toBe(false);
    }
    for (const active of [
      field('INPUT', 'checkbox'),
      field('INPUT', 'radio'),
      field('INPUT', 'range'),
      field('INPUT', 'file'),
      field('INPUT', 'color'),
      field('BUTTON', 'submit'),
    ]) {
      expect(isCalm(fakeDoc({ active }), { now: LATER })).toBe(true);
    }
  });

  it('is not calm with a non-GET request in flight', () => {
    writeStarted();
    expect(isCalm(fakeDoc(), { now: LATER })).toBe(false);
    writeEnded();
    expect(isCalm(fakeDoc(), { now: LATER })).toBe(true);
  });

  it('is not calm while hidden, or while the launch splash plays', () => {
    expect(isCalm(fakeDoc({ visible: false }), { now: LATER })).toBe(false);
    expect(isCalm(fakeDoc({ launch: null }), { now: 2999 })).toBe(false);
    expect(isCalm(fakeDoc({ launch: null }), { now: 3000 })).toBe(true);
    expect(isCalm(fakeDoc({ launch: 'skip' }), { now: 100 })).toBe(true);
  });
});
