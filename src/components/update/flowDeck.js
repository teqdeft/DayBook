'use client';
// What's new in the update pop-up (CONTRACT 31, U7, U8, W5), split out of createFlow so
// useUpdateFlow.js stays under 300 lines: the person's deck from the new server once per page,
// Skip and Done (seen, the slides fold), See them, and slides that fold once they were seen here
// or in another tab (the higher of the server's value and this browser's key).
import { fetchWhatsNew, markWhatsNewSeen, seenValue } from '@/components/whatsNew/whatsNewClient';
import { compareVersions } from '@/lib/versions';
import { getUpdate } from './updateStore';

/**
 * @param {{ ctx: { flow: { current: object }, userId: number, seen: string }, r: object,
 *   set: (patch: object | ((flow: object) => object)) => void }} input createFlow's own
 */
export function createDeckActions({ ctx, r, set }) {
  /** W5: `{ folded: true }` when the deck in the flow was seen, else nothing to change. */
  const seenFold = (flow) =>
    flow.deck && compareVersions(seenValue(ctx.userId, ctx.seen), flow.deck.version) >= 0
      ? { folded: true }
      : {};

  /** U7: the person's deck from the new server, once per page (3 s limit). */
  function loadDeck() {
    if (getUpdate().kind !== 'version') return Promise.resolve(null);
    r.deck ??= fetchWhatsNew({ timeoutMs: 3000 }).then((deck) => {
      if (!deck?.slides?.length) return null;
      const seenBefore = compareVersions(seenValue(ctx.userId, ctx.seen), deck.version) >= 0;
      set((flow) => (flow.deck ? {} : { deck, folded: !deck.unseen || seenBefore, slide: 0 }));
      return deck;
    });
    return r.deck;
  }

  /** Skip or Done (W5): seen, and the slides fold. */
  function seenSlides() {
    const { deck } = ctx.flow.current;
    if (deck) markWhatsNewSeen({ userId: ctx.userId, version: deck.version });
    set({ folded: true });
  }

  function unfold() {
    set((flow) => ({
      folded: false,
      slide: flow.slide >= (flow.deck?.slides.length ?? 1) - 1 ? 0 : flow.slide,
    }));
  }

  /** "Seen" saved in another tab (Flow 6): open slides fold here too. */
  const foldIfSeen = () => set(seenFold);

  return { seenFold, loadDeck, seenSlides, unfold, foldIfSeen };
}
