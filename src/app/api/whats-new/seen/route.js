// What's new (CONTRACT 31, W4): the person has seen a version's slides. POST { version } →
// { data: { seen } }, the higher of what they had and `version` (never lower). VALIDATION_FAILED
// (400, field version) for anything but a listed version up to the current one; RATE_LIMITED past
// 30 a minute for one person; PREFERENCES_UNAVAILABLE (503) before the preferences table exists;
// a body over 1 KB is PAYLOAD_TOO_LARGE (413), refused before it is parsed.
import { AppError } from '@/lib/errors';
import { checkRateLimit, withRoute } from '@/lib/route';
import { whatsNew } from '@/modules/whatsNew';

const PER_PERSON = { key: 'whats-new-seen', limit: 30, windowMs: 60_000 };
const ROUTE = '/api/whats-new/seen';
// { "version": "1.15" } is under 20 characters; anything far bigger isn't from Daybook.
const MAX_BODY_LENGTH = 1024;

function tooLarge() {
  return new AppError('PAYLOAD_TOO_LARGE', { status: 413, message: 'That request is too large.' });
}

/**
 * The body, read here rather than by withRoute: the rate limit counts the request first, and an
 * oversized body is refused before it is parsed.
 * @param {Request} request
 * @returns {Promise<object>} the body's fields (a value that isn't an object is the version)
 * @throws PAYLOAD_TOO_LARGE (413), BAD_REQUEST (not JSON)
 */
async function readSmallBody(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY_LENGTH) throw tooLarge();
  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) throw tooLarge();
  if (!text) return {};
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new AppError('BAD_REQUEST', { message: 'The request body must be JSON.' });
  }
  return body && typeof body === 'object' && !Array.isArray(body) ? body : { version: body };
}

// whatsNew.markSeen validates the body (one key, `version`).
export const POST = withRoute({ permission: 'signed_in' }, async ({ user, request }) => {
  checkRateLimit(PER_PERSON, ROUTE, `user:${user.id}`);
  const body = await readSmallBody(request);
  return whatsNew.markSeen({ ...body, user });
});
