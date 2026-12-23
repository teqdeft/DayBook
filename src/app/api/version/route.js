// Which build answers (CONTRACT 31, API): `{ build, version }`, public, not wrapped in { data }
// (as /api/health), never cached. An open tab's Update now asks it until the new build answers
// (U12), and AutoRefresh asks it before each refresh (U9). No database, no session read, no rate
// limit (a few bytes, no work), and a success logs at debug only.
import { BUILD_ID } from '@/config/build';
import { APP_VERSION } from '@/config/version';
import { withRoute } from '@/lib/route';

const NO_STORE = { 'Cache-Control': 'no-store' };

export const GET = withRoute({ permission: 'public', logLevel: 'debug' }, async () =>
  Response.json({ build: BUILD_ID, version: APP_VERSION }, { headers: NO_STORE }),
);
