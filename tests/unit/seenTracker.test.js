// Seen on Requests (CONTRACT 33, Q21, Q38): createSeenTracker (useSeen.js, the logic of
// SeenTracker.jsx) with a fake IntersectionObserver, a fake document and fake timers. 1.9 s in
// view sends nothing; 2 s sends once, 250 ms later; a hidden tab pauses the timer; a key is sent
// once, also after a re-render or a new tracker of the same page load; markSeen sends at once;
// 21 keys go in two POSTs; less than half in view doesn't count; errors are dropped.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BATCH, createSeenTracker, itemOfKey } from '@/app/(app)/requests/useSeen';

let observers;

class FakeObserver {
  constructor(callback, options) {
    this.callback = callback;
    this.options = options;
    this.targets = new Set();
    observers.push(this);
  }
  observe(element) {
    this.targets.add(element);
  }
  unobserve(element) {
    this.targets.delete(element);
  }
  disconnect() {
    this.targets.clear();
  }
}

function fakeDocument() {
  const listeners = new Set();
  return {
    visibilityState: 'visible',
    addEventListener: (type, listener) => type === 'visibilitychange' && listeners.add(listener),
    removeEventListener: (type, listener) => listeners.delete(listener),
    setVisibility(state) {
      this.visibilityState = state;
      for (const listener of listeners) listener();
    },
    listeners,
  };
}

const card = (key) => ({ key, getAttribute: (name) => (name === 'data-request-key' ? key : null) });

/** The observer reports these cards in view (ratio 1) or out of it (ratio 0). */
function report(element, ratio) {
  for (const observer of observers) {
    if (observer.targets.has(element)) {
      observer.callback([{ target: element, isIntersecting: ratio > 0, intersectionRatio: ratio }]);
    }
  }
}

describe('createSeenTracker', () => {
  let doc;
  let send;
  let sent;
  let tracker;

  beforeEach(() => {
    vi.useFakeTimers();
    observers = [];
    doc = fakeDocument();
    send = vi.fn(() => Promise.resolve());
    sent = new Set();
    tracker = createSeenTracker({ sent, send, Observer: FakeObserver, doc });
  });

  afterEach(() => {
    tracker.destroy();
    vi.useRealTimers();
  });

  it('observes at half in view', () => {
    expect(observers[0].options).toEqual({ threshold: 0.5 });
  });

  it('sends nothing at 1.9 s in view; at 2 s it sends once, 250 ms later', () => {
    const away = card('wfh-3');
    tracker.observe([away]);
    report(away, 1);
    vi.advanceTimersByTime(1900);
    report(away, 0);
    vi.advanceTimersByTime(5000);
    expect(send).not.toHaveBeenCalled();
    const leave = card('leave-41');
    tracker.observe([leave]);
    report(leave, 1);
    vi.advanceTimersByTime(1900);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(249);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith([{ kind: 'leave', id: 41 }], { keepalive: false });
    vi.advanceTimersByTime(10000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('restarts the 2 s when the card leaves the view, and less than half never counts', () => {
    const leave = card('leave-41');
    tracker.observe([leave]);
    report(leave, 1);
    vi.advanceTimersByTime(1500);
    report(leave, 0.4);
    vi.advanceTimersByTime(5000);
    expect(send).not.toHaveBeenCalled();
    report(leave, 0.5);
    vi.advanceTimersByTime(2250);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('pauses while the tab is hidden, then counts 2 s in a row from visible again', () => {
    const wfh = card('wfh-12');
    tracker.observe([wfh]);
    report(wfh, 1);
    vi.advanceTimersByTime(1500);
    doc.setVisibility('hidden');
    vi.advanceTimersByTime(10000);
    expect(send).not.toHaveBeenCalled();
    doc.setVisibility('visible');
    vi.advanceTimersByTime(1999);
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(251);
    expect(send).toHaveBeenCalledWith([{ kind: 'wfh', id: 12 }], { keepalive: false });
  });

  it('sends a key once per page load: a re-render or a new tracker sends nothing again [Q38]', () => {
    const leave = card('leave-41');
    tracker.observe([leave]);
    report(leave, 1);
    vi.advanceTimersByTime(2250);
    expect(send).toHaveBeenCalledTimes(1);
    tracker.observe([leave, card('leave-41')]);
    report(leave, 1);
    vi.advanceTimersByTime(5000);
    tracker.markSeen('leave-41');
    tracker.destroy();
    // The refresh gives the same sent keys to a new tracker (SeenTracker keeps them in state).
    tracker = createSeenTracker({ sent, send, Observer: FakeObserver, doc });
    const again = card('leave-41');
    tracker.observe([again]);
    report(again, 1);
    vi.advanceTimersByTime(5000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('markSeen sends at once, before any timer, without waiting for the view', () => {
    tracker.observe([card('edit-9')]);
    tracker.markSeen('edit-9');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith([{ kind: 'edit', id: 9 }], { keepalive: false });
    vi.advanceTimersByTime(5000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('markSeen takes what already waits in the queue along', () => {
    const leave = card('leave-41');
    tracker.observe([leave]);
    report(leave, 1);
    vi.advanceTimersByTime(2000);
    tracker.markSeen('correction-56');
    expect(send).toHaveBeenCalledWith(
      [
        { kind: 'leave', id: 41 },
        { kind: 'correction', id: 56 },
      ],
      { keepalive: false },
    );
  });

  it('sends 21 keys in two POSTs, at most 20 each', () => {
    const cards = Array.from({ length: 21 }, (_, index) => card(`correction-${index + 1}`));
    tracker.observe(cards);
    for (const each of cards) report(each, 1);
    vi.advanceTimersByTime(2250);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toHaveLength(BATCH);
    expect(send.mock.calls[1][0]).toEqual([{ kind: 'correction', id: 21 }]);
  });

  it('sends what waits with keepalive when the page is hidden', () => {
    const leave = card('leave-41');
    tracker.observe([leave]);
    report(leave, 1);
    vi.advanceTimersByTime(2100);
    doc.setVisibility('hidden');
    expect(send).toHaveBeenCalledWith([{ kind: 'leave', id: 41 }], { keepalive: true });
  });

  it('drops errors silently', async () => {
    send.mockImplementation(() => Promise.reject(new Error('offline')));
    tracker.markSeen('leave-41');
    await Promise.resolve();
    send.mockImplementation(() => {
      throw new Error('broken');
    });
    expect(() => tracker.markSeen('leave-42')).not.toThrow();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('destroy stops the observer and the visibility listener', () => {
    const leave = card('leave-41');
    tracker.observe([leave]);
    tracker.destroy();
    expect(observers[0].targets.size).toBe(0);
    expect(doc.listeners.size).toBe(0);
  });
});

describe('itemOfKey', () => {
  it('reads a card key', () => {
    expect(itemOfKey('project-5')).toEqual({ kind: 'project', id: 5 });
    expect(itemOfKey('leave')).toBeNull();
    expect(itemOfKey(null)).toBeNull();
  });
});
