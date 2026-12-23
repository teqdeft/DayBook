// What's new (CONTRACT 31, W3): the signed-in person's slides. GET → { data: { version, title,
// unseen, slides } } (whatsNewShape): the versions they haven't seen, newest first, at most 6 of
// their own slides; once seen, the current version's own slides (See them). RATE_LIMITED past 30 a
// minute for one person. Called by the update pop-up and the first-open window, once per version.
import { checkRateLimit, withRoute } from '@/lib/route';
import { whatsNew } from '@/modules/whatsNew';

// Per person, not per IP: behind the office network everyone shares one address.
const PER_PERSON = { key: 'whats-new', limit: 30, windowMs: 60_000 };
const ROUTE = '/api/whats-new';

export const GET = withRoute({ permission: 'signed_in' }, async ({ user }) => {
  checkRateLimit(PER_PERSON, ROUTE, `user:${user.id}`);
  return whatsNew.listFor(user);
});
