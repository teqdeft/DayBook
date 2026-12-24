// Focus after a decision on Requests (CONTRACT 33, Q36), on a small fake document (no browser
// needed): the next card's title, else the previous card's, else the empty state; it waits for
// the card to leave (a MutationObserver) and moves nothing when the person moved the focus
// elsewhere meanwhile, or after 5 s.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_ID, focusAfterDecision, focusTargetAfter } from '@/app/(app)/requests/focusAfter';

/** A page with the cards of `keys` in order, each with a focusable title, and an empty state. */
function page(keys) {
  const elements = new Map();
  const doc = {
    body: { id: 'body' },
    activeElement: null,
    cards: [],
    getElementById: (id) => elements.get(id) ?? null,
    querySelectorAll: () => doc.cards.filter((card) => card.isConnected),
    querySelector: (selector) => {
      const key = /data-request-key="([^"]+)"/.exec(selector)?.[1];
      return doc.cards.find((card) => card.isConnected && card.key === key) ?? null;
    },
  };
  doc.activeElement = doc.body;
  const focusable = (id) => {
    const element = {
      id,
      focus: vi.fn(() => {
        doc.activeElement = element;
      }),
    };
    elements.set(id, element);
    return element;
  };
  for (const key of keys) {
    const title = focusable(`request-${key}-title`);
    const button = { id: `${key}-approve` };
    const card = {
      key,
      isConnected: true,
      title,
      button,
      getAttribute: (name) => (name === 'data-request-key' ? key : null),
      contains: (element) => element === title || element === button,
      closest: () => list,
    };
    doc.cards.push(card);
  }
  const list = { id: 'list' };
  focusable(EMPTY_ID);
  /** The refresh takes these cards away (their titles go too). */
  doc.remove = (...gone) => {
    for (const card of doc.cards.filter((each) => gone.includes(each.key))) {
      card.isConnected = false;
      elements.delete(card.title.id);
      if (card.contains(doc.activeElement)) doc.activeElement = doc.body;
    }
  };
  doc.list = list;
  return doc;
}

describe('focusTargetAfter', () => {
  it("is the next card's title, else the previous card's, else the empty state", () => {
    const doc = page(['correction-56', 'leave-41', 'wfh-12']);
    expect(focusTargetAfter('leave-41', doc)).toBe('request-wfh-12-title');
    expect(focusTargetAfter('wfh-12', doc)).toBe('request-leave-41-title');
    expect(focusTargetAfter('correction-56', doc)).toBe('request-leave-41-title');
    expect(focusTargetAfter('leave-1', page(['leave-1']))).toBe(EMPTY_ID);
  });
});

describe('focusAfterDecision', () => {
  let observers;

  beforeEach(() => {
    vi.useFakeTimers();
    observers = [];
    vi.stubGlobal(
      'MutationObserver',
      class {
        constructor(callback) {
          this.callback = callback;
          this.target = null;
          observers.push(this);
        }
        observe(target) {
          this.target = target;
        }
        disconnect() {
          this.target = null;
        }
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** The refresh: cards go and the list's observers hear about it. */
  const refresh = (doc, ...gone) => {
    doc.remove(...gone);
    for (const observer of observers) if (observer.target) observer.callback([]);
  };

  it('moves to the next card once the decided one is gone, watching the list', () => {
    const doc = page(['correction-56', 'leave-41', 'wfh-12']);
    doc.activeElement = doc.cards[1].button;
    focusAfterDecision('leave-41', doc);
    expect(observers[0].target).toBe(doc.list);
    refresh(doc);
    expect(doc.getElementById('request-wfh-12-title').focus).not.toHaveBeenCalled();
    refresh(doc, 'leave-41');
    expect(doc.activeElement.id).toBe('request-wfh-12-title');
    expect(observers[0].target).toBeNull();
  });

  it('goes to the previous card when the last one leaves, and to the empty state at the end', () => {
    const doc = page(['leave-40', 'leave-41']);
    focusAfterDecision('leave-41', doc);
    refresh(doc, 'leave-41');
    expect(doc.activeElement.id).toBe('request-leave-40-title');
    const single = page(['wfh-12']);
    focusAfterDecision('wfh-12', single);
    refresh(single, 'wfh-12');
    expect(single.activeElement.id).toBe(EMPTY_ID);
  });

  it('skips a neighbour that left in the same refresh', () => {
    const doc = page(['leave-40', 'leave-41', 'wfh-12']);
    focusAfterDecision('leave-41', doc);
    refresh(doc, 'leave-41', 'wfh-12');
    expect(doc.activeElement.id).toBe('request-leave-40-title');
  });

  it('moves nothing when the person moved the focus elsewhere meanwhile', () => {
    const doc = page(['leave-40', 'leave-41']);
    focusAfterDecision('leave-41', doc);
    const search = { id: 'search' };
    doc.activeElement = search;
    refresh(doc, 'leave-41');
    expect(doc.activeElement).toBe(search);
    expect(doc.getElementById('request-leave-40-title').focus).not.toHaveBeenCalled();
  });

  it('gives up after 5 s when the card stays (the decision failed)', () => {
    const doc = page(['leave-40', 'leave-41']);
    focusAfterDecision('leave-41', doc);
    vi.advanceTimersByTime(5000);
    expect(observers[0].target).toBeNull();
    refresh(doc, 'leave-41');
    expect(doc.activeElement).toBe(doc.body);
  });

  it('does nothing for a card that is not there', () => {
    const doc = page(['leave-40']);
    const stop = focusAfterDecision('leave-99', doc);
    expect(observers).toEqual([]);
    expect(() => stop()).not.toThrow();
  });
});
