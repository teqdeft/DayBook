// Which build this is (CONTRACT 31, U1): fixed when `next build` runs, from the build's own
// environment. next.config.mjs puts it in `env.DAYBOOK_BUILD` (inlined into the code) and in the
// `x-daybook-build` header; code reads it only as BUILD_ID from build.js. Plain ESM without `@/`
// imports, because next.config.mjs imports it. Never Next's deploymentId or generateBuildId: on
// cPanel next.config.mjs is evaluated again at startup without GITHUB_SHA.

/** Build ids: 1 to 40 of A-Za-z0-9._- ('local' included). */
export const BUILD_PATTERN = /^[A-Za-z0-9._-]{1,40}$/;

const SHA = /^[0-9a-fA-F]{7,40}$/;
const RUN_ID = /^\d{1,20}$/;
const RUN_ATTEMPT = /^\d{1,3}$/;

const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * `'local'` outside production; else DAYBOOK_BUILD_ID when it is a valid id, else the commit's
 * first 12 characters plus `.<GITHUB_RUN_ID>.<GITHUB_RUN_ATTEMPT>` when both are digits (a re-run
 * of the same commit is a new build), else `'local'`.
 * @param {{ NODE_ENV?: string, DAYBOOK_BUILD_ID?: string, GITHUB_SHA?: string,
 *   GITHUB_RUN_ID?: string, GITHUB_RUN_ATTEMPT?: string }} env
 * @returns {string} the build id, or 'local'
 */
export function buildIdFrom(env) {
  if (env?.NODE_ENV !== 'production') return 'local';
  const own = text(env.DAYBOOK_BUILD_ID);
  if (BUILD_PATTERN.test(own)) return own;
  const sha = text(env.GITHUB_SHA);
  if (!SHA.test(sha)) return 'local';
  const run = text(env.GITHUB_RUN_ID);
  const attempt = text(env.GITHUB_RUN_ATTEMPT);
  const tail = RUN_ID.test(run) && RUN_ATTEMPT.test(attempt) ? `.${run}.${attempt}` : '';
  return `${sha.slice(0, 12)}${tail}`;
}
