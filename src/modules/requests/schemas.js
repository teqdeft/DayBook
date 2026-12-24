// The Seen body (CONTRACT 33, API): POST /api/request-views { items: [{ kind, id }] }, 1 to 20
// requests the person had on screen (Q21).
import { z } from 'zod';
import { REQUEST_KINDS } from './kinds';

/** POST /api/request-views. */
export const viewsBody = z.strictObject({
  items: z
    .array(z.strictObject({ kind: z.enum(REQUEST_KINDS), id: z.coerce.number().int().positive() }))
    .min(1, { error: 'Send at least one request.' })
    .max(20, { error: 'Send at most 20 requests.' }),
});
