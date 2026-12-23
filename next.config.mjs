import { buildIdFrom } from './src/config/buildId.js';
import { APP_VERSION } from './src/config/version.js';

// Each build knows who it is (CONTRACT 31, U1 and U2). The id is fixed here when `next build`
// runs ('local' under `next dev`): inlined into the code as process.env.DAYBOOK_BUILD (code reads
// it only through src/config/build.js) and sent on every answer with the version label. Next's
// production server reads the headers from the build's routes-manifest.json, so when cPanel
// evaluates this file again at startup (without GITHUB_SHA) each process still reports its own
// build. Never Next's deploymentId or generateBuildId: they would change Next's own build handling.
const DAYBOOK_BUILD = buildIdFrom(process.env);

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
];

// The names are BUILD_HEADER and VERSION_HEADER of src/config/build.js; they never change (CONTRACT
// 31, Between versions).
const versionHeaders = [
  { key: 'x-daybook-build', value: DAYBOOK_BUILD },
  { key: 'x-daybook-version', value: APP_VERSION },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Docker images use the standalone server (build guide 15.4): DAYBOOK_STANDALONE=true npm run build.
  // cPanel/Passenger (server.cjs) and `npm run start` serve the normal build.
  output: process.env.DAYBOOK_STANDALONE === 'true' ? 'standalone' : undefined,
  poweredByHeader: false,
  // The dev-only "N" badge would sit on top of the sidebar avatar in screenshots.
  devIndicators: false,
  // Local development through an HTTPS tunnel (Slack sign-in needs an https:// redirect URL).
  // Only affects `next dev`; production ignores it.
  allowedDevOrigins: ['*.ngrok-free.app', '*.ngrok.app', '*.trycloudflare.com'],
  // Server-only packages with native or dynamic requires stay out of the bundle.
  serverExternalPackages: [
    'knex',
    'mysql2',
    'exceljs',
    '@slack/web-api',
    'pino',
    'node-cron',
    'web-push',
  ],
  env: { DAYBOOK_BUILD },
  async headers() {
    return [{ source: '/:path*', headers: [...securityHeaders, ...versionHeaders] }];
  },
};

export default nextConfig;
