// Reading the build headers of an answer (CONTRACT 31, U3) and the kind of update (U5). Plain
// module: the live check, apiFetch, AutoRefresh and the server wait all read answers through it.
import { BUILD_PATTERN } from '@/config/buildId';
import { BUILD_HEADER, VERSION_HEADER } from '@/config/build';
import { compareVersions, isVersion } from '@/lib/versions';

/**
 * The build and version an answer carries. Only a 2xx JSON answer counts (an HTML error page of
 * the host, a 304 or a 503 never does); a missing build header gives nulls (a server older than
 * 1.15); an invalid one doesn't count.
 * @param {Response} response
 * @returns {{ build: string | null, version: string | null } | null} null: the answer doesn't
 *   count (not 2xx JSON, or an invalid build)
 */
export function readBuildHeaders(response) {
  const status = Number(response?.status);
  if (!(status >= 200 && status < 300)) return null;
  const headers = response.headers;
  const type = headers?.get?.('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/json')) return null;
  const build = headers.get(BUILD_HEADER);
  if (build === null || build === undefined) return { build: null, version: null };
  if (!BUILD_PATTERN.test(build)) return null;
  const version = headers.get(VERSION_HEADER);
  return { build, version: isVersion(version) ? version : null };
}

/**
 * U5: a higher version label brings its slides; the same, a lower or an unknown one is a fix.
 * @param {{ version: string | null, ownVersion: string }} input
 * @returns {'version' | 'fix'}
 */
export function updateKind({ version, ownVersion }) {
  return compareVersions(version, ownVersion) > 0 ? 'version' : 'fix';
}
