// Reading an answer's build headers (CONTRACT 31, U3) and the kind of update (U5).
import { describe, expect, it } from 'vitest';
import { readBuildHeaders, updateKind } from '@/components/update/buildHeaders';

/** A Response-like answer with these headers. */
function answer({ status = 200, type = 'application/json; charset=utf-8', build, version } = {}) {
  const headers = new Headers();
  if (type) headers.set('content-type', type);
  if (build !== undefined) headers.set('x-daybook-build', build);
  if (version !== undefined) headers.set('x-daybook-version', version);
  return { status, headers };
}

describe('readBuildHeaders', () => {
  it('reads the build and version of a 2xx JSON answer', () => {
    expect(readBuildHeaders(answer({ build: 'abc123.9.1', version: '1.16' }))).toEqual({
      build: 'abc123.9.1',
      version: '1.16',
    });
    expect(readBuildHeaders(answer({ status: 201, build: 'local', version: '1.15' }))).toEqual({
      build: 'local',
      version: '1.15',
    });
    expect(readBuildHeaders(answer({ build: 'abc', version: 'nope' }))).toEqual({
      build: 'abc',
      version: null,
    });
  });

  it('gives nulls when the build header is missing (a server older than 1.15)', () => {
    expect(readBuildHeaders(answer({}))).toEqual({ build: null, version: null });
    expect(readBuildHeaders(answer({ version: '1.14' }))).toEqual({ build: null, version: null });
  });

  it("doesn't count HTML, a 304, a 503, a bad build or an over-long one", () => {
    expect(readBuildHeaders(answer({ type: 'text/html', build: 'abc' }))).toBeNull();
    expect(readBuildHeaders(answer({ type: null, build: 'abc' }))).toBeNull();
    expect(readBuildHeaders(answer({ status: 304, build: 'abc' }))).toBeNull();
    expect(readBuildHeaders(answer({ status: 503, build: 'abc' }))).toBeNull();
    expect(readBuildHeaders(answer({ status: 404, build: 'abc' }))).toBeNull();
    expect(readBuildHeaders(answer({ build: 'a b' }))).toBeNull();
    expect(readBuildHeaders(answer({ build: '<x>' }))).toBeNull();
    expect(readBuildHeaders(answer({ build: 'x'.repeat(41) }))).toBeNull();
    expect(readBuildHeaders(answer({ build: 'x'.repeat(40) }))?.build).toBe('x'.repeat(40));
    expect(readBuildHeaders(null)).toBeNull();
  });
});

describe('updateKind', () => {
  it('is a version only for a higher label', () => {
    expect(updateKind({ version: '1.16', ownVersion: '1.15' })).toBe('version');
    expect(updateKind({ version: '1.10', ownVersion: '1.09' })).toBe('version');
    expect(updateKind({ version: '2.00', ownVersion: '1.99' })).toBe('version');
  });

  it('is a fix for the same, a lower or an unknown label', () => {
    expect(updateKind({ version: '1.15', ownVersion: '1.15' })).toBe('fix');
    expect(updateKind({ version: '1.14', ownVersion: '1.15' })).toBe('fix');
    expect(updateKind({ version: null, ownVersion: '1.15' })).toBe('fix');
    expect(updateKind({ version: 'x', ownVersion: '1.15' })).toBe('fix');
  });
});
