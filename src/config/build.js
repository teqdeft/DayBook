// This build's id as code reads it (CONTRACT 31, U1): the literal `process.env.DAYBOOK_BUILD`,
// which `next build` inlines from next.config.mjs's `env`, so an open tab keeps the id of the build
// it was loaded from for its whole life. 'local' under `next dev`, in tests and in any build made
// without GITHUB_SHA or DAYBOOK_BUILD_ID: such a build never asks anyone to update.

export const BUILD_ID = process.env.DAYBOOK_BUILD || 'local';
export const IS_LOCAL_BUILD = BUILD_ID === 'local';

/** The headers every answer carries (next.config.mjs `headers()`). */
export const BUILD_HEADER = 'x-daybook-build';
export const VERSION_HEADER = 'x-daybook-version';
