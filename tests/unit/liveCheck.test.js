// The live check carries the build headers (CONTRACT 31, U3): build and version pass through, a
// missing header gives nulls, and an answer whose headers don't count carries no build.
import { describe, expect, it } from 'vitest';
import { checkOnce } from '@/components/live/liveCheck';

const DATA = { data: { userId: 4, items: [], more: false, unreadCount: 0, latestId: 100 } };

function answer(headers, { status = 200, body = DATA } = {}) {
  return async () => ({
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers({ 'content-type': 'application/json', ...headers }),
    json: async () => body,
  });
}

describe('checkOnce and the build headers', () => {
  it('passes build and version through', async () => {
    const result = await checkOnce({
      fetch: answer({ 'x-daybook-build': 'def456.2.1', 'x-daybook-version': '1.16' }),
      after: 100,
    });
    expect(result.ok).toBe(true);
    expect(result.answer).toMatchObject({ build: 'def456.2.1', version: '1.16', latestId: 100 });
  });

  it('gives nulls for a missing header (a server older than 1.15)', async () => {
    const result = await checkOnce({ fetch: answer({}), after: 100 });
    expect(result.answer.build).toBeNull();
    expect(result.answer.version).toBeNull();
    expect(Object.hasOwn(result.answer, 'build')).toBe(true);
  });

  it('carries no build for an invalid header, and keeps an invalid version out', async () => {
    const bad = await checkOnce({ fetch: answer({ 'x-daybook-build': 'not ok' }), after: 100 });
    expect(bad.ok).toBe(true);
    expect(Object.hasOwn(bad.answer, 'build')).toBe(false);
    const odd = await checkOnce({
      fetch: answer({ 'x-daybook-build': 'abc', 'x-daybook-version': '1.2.3' }),
      after: 100,
    });
    expect(odd.answer).toMatchObject({ build: 'abc', version: null });
  });

  it('changes nothing else: a 503 is a retry and a 401 a stop', async () => {
    expect(
      await checkOnce({ fetch: answer({ 'x-daybook-build': 'abc' }, { status: 503 }), after: 1 }),
    ).toEqual({
      retry: true,
    });
    expect(await checkOnce({ fetch: answer({}, { status: 401 }), after: 1 })).toEqual({
      stop: true,
    });
  });
});
