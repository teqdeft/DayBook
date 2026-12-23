// What's new (CONTRACT 31, API): the GET /api/whats-new answer, exported so the route tests parse
// the real answer with it. A contract between versions (an old tab reads a newer server's answer):
// fields are only ever added, never renamed or changed in meaning.
import { z } from 'zod';
import { VERSION_PATTERN } from '@/lib/versions';

export const slideShape = z.object({
  id: z.string(),
  title: z.string().max(40),
  lines: z.tuple([z.string().max(90), z.string().max(90)]),
  picture: z.object({
    src: z.string().regex(/^\/whats-new\/\d{1,2}\.\d{2}\/[a-z-]+\.webp$/),
    alt: z.string().max(120),
    width: z.literal(840),
    height: z.literal(480),
  }),
});

export const whatsNewShape = z.object({
  version: z.string().regex(VERSION_PATTERN),
  title: z.string(),
  unseen: z.boolean(),
  slides: z.array(slideShape).max(6),
});
