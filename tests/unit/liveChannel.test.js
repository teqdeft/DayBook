// The live result message carries the build (CONTRACT 31, U3): copied as strings or null, and left
// out of an answer that has none, like the messages of a tab of 1.14.
import { describe, expect, it } from 'vitest';
import { resultMessage } from '@/components/live/liveChannel';

const ANSWER = { userId: 4, items: [], more: false, unreadCount: 2, latestId: 120 };

describe('resultMessage', () => {
  it('copies build and version', () => {
    const message = resultMessage({
      answer: { ...ANSWER, build: 'def456.2.1', version: '1.16' },
      checkedAt: 5,
      frontTabId: 'a',
      soundTabId: null,
    });
    expect(message).toEqual({
      type: 'result',
      userId: 4,
      items: [],
      more: false,
      unreadCount: 2,
      latestId: 120,
      build: 'def456.2.1',
      version: '1.16',
      checkedAt: 5,
      frontTabId: 'a',
      soundTabId: null,
    });
  });

  it('copies a missing header as nulls', () => {
    const message = resultMessage({
      answer: { ...ANSWER, build: null, version: undefined },
      checkedAt: 5,
    });
    expect(message.build).toBeNull();
    expect(message.version).toBeNull();
  });

  it('has no build key for an answer without one', () => {
    const message = resultMessage({ answer: ANSWER, checkedAt: 5 });
    expect(Object.hasOwn(message, 'build')).toBe(false);
    expect(Object.hasOwn(message, 'version')).toBe(false);
  });

  it('survives structured cloning between tabs', () => {
    const message = resultMessage({
      answer: { ...ANSWER, build: 'abc', version: null },
      checkedAt: 5,
    });
    expect(structuredClone(message)).toEqual(message);
  });
});
