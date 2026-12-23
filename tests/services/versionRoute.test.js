// GET /api/version (CONTRACT 31, API): which build answers, public, never cached, no database and
// no session read, and a success logs at debug only.
import { describe, expect, it, vi } from 'vitest';

const touched = vi.hoisted(() => []);
vi.mock('@/lib/db', () => {
  // Any use of the database is recorded (destroy is the shared setup's, after the tests).
  const record = (path) =>
    new Proxy(function db() {}, {
      get: (_, key) => (key === 'destroy' ? async () => {} : record(`${path}.${String(key)}`)),
      apply: (_, __, args) => {
        touched.push({ path, args });
        return record(`${path}()`);
      },
    });
  return { db: record('db') };
});
vi.mock('@/lib/session', async (original) => ({
  ...(await original()),
  getSessionUser: vi.fn(async () => {
    touched.push({ path: 'getSessionUser' });
    return null;
  }),
}));

const { GET } = await import('@/app/api/version/route.js');
const { logger } = await import('@/lib/logger');
const { APP_VERSION } = await import('@/config/version');

describe('GET /api/version', () => {
  it("answers { build: 'local', version } without a session, never cached", async () => {
    const response = await GET(new Request('http://localhost:3000/api/version'), {
      params: Promise.resolve({}),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-type')).toMatch(/^application\/json/);
    expect(await response.json()).toEqual({ build: 'local', version: APP_VERSION });
  });

  it('never touches the database or the session', async () => {
    touched.length = 0;
    await GET(new Request('http://localhost:3000/api/version'), { params: Promise.resolve({}) });
    expect(touched).toEqual([]);
  });

  it('logs a success at debug, never at info', async () => {
    const info = vi.spyOn(logger, 'info');
    const debug = vi.spyOn(logger, 'debug');
    await GET(new Request('http://localhost:3000/api/version'), { params: Promise.resolve({}) });
    expect(info).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalledWith(
      expect.objectContaining({ route: '/api/version', method: 'GET', status: 200 }),
    );
    info.mockRestore();
    debug.mockRestore();
  });

  it('has only a GET handler', async () => {
    const route = await import('@/app/api/version/route.js');
    expect(Object.keys(route).sort()).toEqual(['GET']);
  });
});
