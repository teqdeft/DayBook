// apiFetch notes every answer's build (CONTRACT 31, U3) without changing the result, and counts
// the non-GET calls in flight (U6, U10).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api, apiFetch } from '@/lib/apiClient';
import {
  getUpdate,
  onWritesSettled,
  resetUpdateForTests,
  writesInFlight,
} from '@/components/update/updateStore';

function respond(status, body, headers = {}) {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: new Headers({ 'content-type': 'application/json', ...headers }),
    json: async () => body,
  };
}

beforeEach(() => resetUpdateForTests({ own: 'abc123.1.1', ownVersion: '1.15' }));
afterEach(() => vi.unstubAllGlobals());

describe('apiFetch and the build', () => {
  it('notes the build of the answer and returns the same result', async () => {
    const body = { data: { id: 3 } };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        respond(200, body, { 'x-daybook-build': 'def456.2.1', 'x-daybook-version': '1.16' }),
      ),
    );
    expect(await api.get('/api/today')).toEqual(body);
    expect(getUpdate()).toMatchObject({ pending: true, build: 'def456.2.1', version: '1.16' });
  });

  it('never notes an error answer, and still throws the same ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        respond(
          422,
          { error: { code: 'VALIDATION', message: 'Bad', fields: { a: 'x' } } },
          { 'x-daybook-build': 'def456.2.1' },
        ),
      ),
    );
    const error = await api.post('/api/x', {}).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: 'VALIDATION', status: 422, fields: { a: 'x' } });
    expect(getUpdate().pending).toBe(false);
  });

  it('never breaks the call on odd headers', async () => {
    const odd = {
      status: 200,
      ok: true,
      headers: {
        get: () => {
          throw new Error('odd');
        },
      },
      json: async () => ({ data: 1 }),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => odd),
    );
    expect(await apiFetch('/api/x')).toEqual({ data: 1 });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ status: 200, ok: true, json: async () => ({ data: 2 }) })),
    );
    expect(await apiFetch('/api/x')).toEqual({ data: 2 });
  });
});

describe('writes in flight', () => {
  it('counts a POST until it settles, ok or not; a GET is not counted', async () => {
    let finish;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise((resolve) => (finish = resolve))),
    );
    const settled = vi.fn();
    onWritesSettled(settled);
    const get = apiFetch('/api/x');
    expect(writesInFlight()).toBe(0);
    finish(respond(200, { data: null }));
    await get;
    const post = api.post('/api/check-in', {});
    expect(writesInFlight()).toBe(1);
    finish(respond(500, { error: { code: 'INTERNAL' } }));
    await post.catch(() => {});
    expect(writesInFlight()).toBe(0);
    expect(settled).toHaveBeenCalledTimes(1);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    const offline = await api.patch('/api/x', {}).catch((e) => e);
    expect(offline).toMatchObject({ code: 'NETWORK', status: 0 });
    expect(writesInFlight()).toBe(0);
  });
});
