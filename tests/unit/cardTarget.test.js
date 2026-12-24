// A bell's link to one card on Requests (CONTRACT 33, Q43, Q35, Q21): `?type=leave#request-leave-40`
// opened from another page landed at the top with the card a screen below (review r33: Next.js
// tried the hash while the loading skeleton was up, found no card and dropped it), so the 2 s
// Seen dwell never started. The list now brings the card the hash names to the middle and focuses
// its title without a scroll of its own: on mount and on hashchange, once per hash, and never for
// a hash that names no card (or something that isn't a card, such as its title).
import { describe, expect, it, vi } from 'vitest';
import { cardKeyOfHash, showCardOfHash, watchCardHash } from '@/app/(app)/requests/useCardTarget';

/** A document with these cards ('leave-40') and their titles. */
function fakeDoc(keys) {
  const elements = new Map();
  for (const key of keys) {
    elements.set(`request-${key}`, { scrollIntoView: vi.fn() });
    elements.set(`request-${key}-title`, { focus: vi.fn() });
  }
  return { elements, getElementById: (id) => elements.get(id) ?? null };
}

/** A window whose hash the test sets, with its hashchange listeners. */
function fakeWin(hash) {
  const listeners = new Set();
  return {
    location: { hash },
    addEventListener: (type, fn) => type === 'hashchange' && listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    go(next) {
      this.location.hash = next;
      for (const fn of listeners) fn();
    },
    listeners,
  };
}

describe('cardKeyOfHash', () => {
  it("reads a card's key from the bell links of Q43", () => {
    expect(cardKeyOfHash('#request-leave-40')).toBe('leave-40');
    expect(cardKeyOfHash('#request-wfh-7')).toBe('wfh-7');
    expect(cardKeyOfHash('#request-correction-12')).toBe('correction-12');
  });

  it('gives null for anything else', () => {
    expect(cardKeyOfHash('')).toBeNull();
    expect(cardKeyOfHash('#leave-requests')).toBeNull();
    expect(cardKeyOfHash('#request-leave-40-title')).toBeNull();
    expect(cardKeyOfHash('#requests-empty')).toBeNull();
    expect(cardKeyOfHash(null)).toBeNull();
  });
});

describe('showCardOfHash', () => {
  it('scrolls the card to the middle and focuses its title without a scroll of its own', () => {
    const doc = fakeDoc(['leave-36', 'leave-40']);
    expect(showCardOfHash('#request-leave-40', doc)).toBe(true);
    expect(doc.elements.get('request-leave-40').scrollIntoView).toHaveBeenCalledWith({
      block: 'center',
    });
    expect(doc.elements.get('request-leave-40-title').focus).toHaveBeenCalledWith({
      preventScroll: true,
    });
    expect(doc.elements.get('request-leave-36').scrollIntoView).not.toHaveBeenCalled();
  });

  it('does nothing when the card is not on the page (decided, or another filter)', () => {
    const doc = fakeDoc(['leave-36']);
    expect(showCardOfHash('#request-leave-40', doc)).toBe(false);
    expect(showCardOfHash('#leave-requests', doc)).toBe(false);
    expect(doc.elements.get('request-leave-36').scrollIntoView).not.toHaveBeenCalled();
  });
});

describe('watchCardHash', () => {
  it('shows the card on mount, once per hash, and again when the hash changes', () => {
    const doc = fakeDoc(['leave-36', 'leave-40']);
    const win = fakeWin('#request-leave-40');
    const stop = watchCardHash({ win, doc });
    const card40 = doc.elements.get('request-leave-40').scrollIntoView;
    const card36 = doc.elements.get('request-leave-36').scrollIntoView;
    expect(card40).toHaveBeenCalledTimes(1);

    win.go('#request-leave-40'); // the same hash: no second scroll
    expect(card40).toHaveBeenCalledTimes(1);
    win.go('#request-leave-36');
    expect(card36).toHaveBeenCalledTimes(1);

    stop();
    expect(win.listeners.size).toBe(0);
    win.go('#request-leave-40');
    expect(card40).toHaveBeenCalledTimes(1);
  });

  it('does nothing without a card hash', () => {
    const doc = fakeDoc(['leave-40']);
    const stop = watchCardHash({ win: fakeWin(''), doc });
    expect(doc.elements.get('request-leave-40').scrollIntoView).not.toHaveBeenCalled();
    stop();
  });
});
