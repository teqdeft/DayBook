// Seen (CONTRACT 33, Q21 to Q23, Q27, Q46): the person had these waiting requests on screen. POST
// { items: [{ kind, id }] } (1 to 20) → { data: { ok: true } }, the same answer whether the views
// were stored, dropped (a request the person may not decide now) or migration 024 hasn't run, so
// it never tells whether a request exists. VALIDATION_FAILED (400, field items); RATE_LIMITED past
// 30 a minute for one person; a body over 1 KB is PAYLOAD_TOO_LARGE (413), refused before it is
// parsed (the whats-new/seen pattern).
import { AppError, validationError } from '@/lib/errors';
import { checkRateLimit, withRoute } from '@/lib/route';
import { requests } from '@/modules/requests';
import { viewsBody } from '@/modules/requests/schemas';

const PER_PERSON = { key: 'request-views', limit: 30, windowMs: 60_000 };
const ROUTE = '/api/request-views';
// 20 items of {"kind":"correction","id":123456789} are under 1 KB; anything bigger isn't Daybook.
const MAX_BODY_LENGTH = 1024;

function tooLarge() {
  return new AppError('PAYLOAD_TOO_LARGE', { status: 413, message: 'That request is too large.' });
}

/**
 * The body, read here rather than by withRoute: the rate limit counts the request first, and an
 * oversized body is refused before it is parsed.
 * @param {Request} request
 * @returns {Promise<unknown>} the parsed JSON ({} for an empty body)
 * @throws PAYLOAD_TOO_LARGE (413), BAD_REQUEST (not JSON)
 */
async function readSmallBody(request) {
  if (Number(request.headers.get('content-length')) > MAX_BODY_LENGTH) throw tooLarge();
  const text = await request.text();
  if (text.length > MAX_BODY_LENGTH) throw tooLarge();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError('BAD_REQUEST', { message: 'The request body must be JSON.' });
  }
}

/** viewsBody's answer, or VALIDATION_FAILED naming `items` with the first message (the API
 * table: the body has one field). */
function parseBody(body) {
  const result = viewsBody.safeParse(body);
  if (result.success) return result.data;
  const message = result.error.issues[0]?.message ?? 'Send at least one request.';
  throw validationError({ items: message }, message);
}

export const POST = withRoute({ permission: 'signed_in' }, async ({ user, request }) => {
  checkRateLimit(PER_PERSON, ROUTE, `user:${user.id}`);
  const { items } = parseBody(await readSmallBody(request));
  await requests.recordViews({ viewer: user, items });
  return { ok: true };
});
