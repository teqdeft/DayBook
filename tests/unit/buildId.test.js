// The build id (CONTRACT 31, U1, U2): fixed when `next build` runs, from GITHUB_SHA (plus the run
// id and attempt) or DAYBOOK_BUILD_ID, 'local' otherwise; next.config.mjs puts the same value in
// `env.DAYBOOK_BUILD` and in every answer's headers, beside the three security headers.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUILD_PATTERN, buildIdFrom } from '@/config/buildId';
import { APP_VERSION } from '@/config/version';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const prod = (extra) => ({ NODE_ENV: 'production', ...extra });

describe('buildIdFrom', () => {
  it('takes 12 characters of the commit, the run id and the attempt in production', () => {
    const id = buildIdFrom(
      prod({ GITHUB_SHA: SHA, GITHUB_RUN_ID: '9876543210', GITHUB_RUN_ATTEMPT: '1' }),
    );
    expect(id).toBe('0123456789ab.9876543210.1');
    expect(BUILD_PATTERN.test(id)).toBe(true);
    const rerun = buildIdFrom(
      prod({ GITHUB_SHA: SHA, GITHUB_RUN_ID: '9876543210', GITHUB_RUN_ATTEMPT: '2' }),
    );
    expect(rerun).not.toBe(id);
    expect(buildIdFrom(prod({ GITHUB_SHA: SHA }))).toBe('0123456789ab');
    expect(buildIdFrom(prod({ GITHUB_SHA: 'abc1234' }))).toBe('abc1234');
    // the longest: 12 + 1 + 20 + 1 + 3
    const longest = buildIdFrom(
      prod({ GITHUB_SHA: SHA, GITHUB_RUN_ID: '9'.repeat(20), GITHUB_RUN_ATTEMPT: '999' }),
    );
    expect(longest).toHaveLength(37);
    expect(BUILD_PATTERN.test(longest)).toBe(true);
  });

  it('leaves out a run id or attempt that is not plain digits', () => {
    for (const [run, attempt] of [
      ['12a', '1'],
      ['12', 'x'],
      ['1'.repeat(21), '1'],
      ['12', '1000'],
    ]) {
      expect(
        buildIdFrom(prod({ GITHUB_SHA: SHA, GITHUB_RUN_ID: run, GITHUB_RUN_ATTEMPT: attempt })),
      ).toBe('0123456789ab');
    }
  });

  it('prefers a valid DAYBOOK_BUILD_ID and ignores a bad one', () => {
    expect(buildIdFrom(prod({ DAYBOOK_BUILD_ID: ' docker-42 ', GITHUB_SHA: SHA }))).toBe(
      'docker-42',
    );
    expect(buildIdFrom(prod({ DAYBOOK_BUILD_ID: 'has space', GITHUB_SHA: SHA }))).toBe(
      '0123456789ab',
    );
    expect(buildIdFrom(prod({ DAYBOOK_BUILD_ID: 'x'.repeat(41) }))).toBe('local');
    expect(buildIdFrom(prod({ DAYBOOK_BUILD_ID: '<script>' }))).toBe('local');
  });

  it("is 'local' without either, with a bad commit, and outside production", () => {
    expect(buildIdFrom(prod({}))).toBe('local');
    expect(buildIdFrom(prod({ GITHUB_SHA: 'xyz1234' }))).toBe('local');
    expect(buildIdFrom(prod({ GITHUB_SHA: 'abc12' }))).toBe('local');
    expect(buildIdFrom({ NODE_ENV: 'development', GITHUB_SHA: SHA })).toBe('local');
    expect(buildIdFrom({ NODE_ENV: 'test', DAYBOOK_BUILD_ID: 'x1' })).toBe('local');
    expect(buildIdFrom({})).toBe('local');
  });
});

describe('next.config.mjs', () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const key of [
      'NODE_ENV',
      'GITHUB_SHA',
      'GITHUB_RUN_ID',
      'GITHUB_RUN_ATTEMPT',
      'DAYBOOK_BUILD_ID',
    ]) {
      if (key in saved) process.env[key] = saved[key];
      else delete process.env[key];
    }
    vi.resetModules();
  });

  /** A fresh evaluation of the config with these variables. */
  async function configWith(env) {
    Object.assign(process.env, env);
    vi.resetModules();
    const { default: config } = await import('../../next.config.mjs');
    const [rule] = await config.headers();
    return { config, rule, headers: Object.fromEntries(rule.headers.map((h) => [h.key, h.value])) };
  }

  it('puts the same build in env.DAYBOOK_BUILD and in the headers of every answer', async () => {
    const { config, rule, headers } = await configWith({
      NODE_ENV: 'production',
      GITHUB_SHA: SHA,
      GITHUB_RUN_ID: '77',
      GITHUB_RUN_ATTEMPT: '3',
    });
    expect(config.env.DAYBOOK_BUILD).toBe('0123456789ab.77.3');
    expect(rule.source).toBe('/:path*');
    expect(headers['x-daybook-build']).toBe('0123456789ab.77.3');
    expect(headers['x-daybook-version']).toBe(APP_VERSION);
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(config.generateBuildId).toBeUndefined();
    expect(config.deploymentId).toBeUndefined();
  });

  it("is 'local' in development", async () => {
    const { config, headers } = await configWith({ NODE_ENV: 'development', GITHUB_SHA: SHA });
    expect(config.env.DAYBOOK_BUILD).toBe('local');
    expect(headers['x-daybook-build']).toBe('local');
  });
});
