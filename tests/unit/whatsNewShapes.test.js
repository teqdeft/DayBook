// What's new between versions (CONTRACT 31, API, Between versions): `slideShape` and
// `whatsNewShape` still accept every deck 1.15 and 1.16 give (CONTRACT 33); the client reads an answer loosely (unknown
// fields ignored, lines past the second dropped, a slide that isn't one left out) and never
// throws; and the client's small rules: which "seen" counts (W5), when the first open checks at
// all (W6) and the local key (W4).
import { describe, expect, it } from 'vitest';
import { WHATS_NEW } from '@/config/whatsNew';
import { factsOf, slidesFor } from '@/modules/whatsNew/rules';
import { slideShape, whatsNewShape } from '@/modules/whatsNew/schemas';
import { firstOpenOff, shouldCheck } from '@/components/whatsNew/useFirstOpen';
import { seenKey, seenValue, toDeck } from '@/components/whatsNew/whatsNewClient';

const PEOPLE = [
  [{ role: 'employee', tracksAttendance: true }, 'hr'],
  [{ role: 'employee', tracksAttendance: false }, null],
  [{ role: 'hr', tracksAttendance: true }, 'admin'],
  [{ role: 'pm', tracksAttendance: false }, null],
  [{ role: 'admin', tracksAttendance: false }, null],
  [{ role: 'admin', tracksAttendance: true }, 'other-admin'],
  [{ role: 'employee', tracksAttendance: true }, 'admin'],
];

const decks = (versions = ['1.15']) =>
  PEOPLE.map(([user, approver]) =>
    slidesFor({ entries: WHATS_NEW, versions, facts: factsOf(user, approver) }),
  );

describe('the answer shapes', () => {
  it('accept every 1.15 deck', () => {
    for (const slides of decks()) {
      expect(slides.length).toBeGreaterThan(0);
      for (const slide of slides) expect(slideShape.parse(slide)).toEqual(slide);
      const answer = { version: '1.15', title: "What's new in Daybook 1.15", unseen: true, slides };
      expect(whatsNewShape.parse(answer)).toEqual(answer);
    }
  });

  it('accept every 1.16 deck, alone and with 1.15 (CONTRACT 33)', () => {
    for (const versions of [['1.16'], ['1.16', '1.15']]) {
      for (const slides of decks(versions)) {
        for (const slide of slides) expect(slideShape.parse(slide)).toEqual(slide);
        const title =
          versions.length > 1 ? "What's new in your last 2 updates" : "What's new in Daybook 1.16";
        const answer = { version: '1.16', title, unseen: true, slides };
        expect(whatsNewShape.parse(answer)).toEqual(answer);
      }
    }
    // Everyone but an employee who doesn't check in has a 1.16 slide.
    expect(decks(['1.16']).map((slides) => slides.length)).toEqual([2, 0, 5, 1, 2, 4, 2]);
  });

  it('refuse a picture outside the What’s new folder and more than 6 slides', () => {
    const [slide] = decks()[0];
    const away = { ...slide, picture: { ...slide.picture, src: 'https://example.com/a.webp' } };
    expect(slideShape.safeParse(away).success).toBe(false);
    const many = { version: '1.15', title: 'x', unseen: true, slides: Array(7).fill(slide) };
    expect(whatsNewShape.safeParse(many).success).toBe(false);
  });
});

describe('the client reads an answer loosely', () => {
  const deck = decks()[0];
  const answer = {
    version: '1.15',
    title: "What's new in Daybook 1.15",
    unseen: true,
    slides: deck,
  };

  it('keeps a deck as it is', () => {
    expect(toDeck(answer)).toEqual(answer);
  });

  it('ignores unknown fields and lines past the second', () => {
    const newer = {
      ...answer,
      theme: 'spring',
      slides: deck.map((slide) => ({
        ...slide,
        video: '/x.mp4',
        lines: [...slide.lines, 'A third line from a later version.'],
        picture: { ...slide.picture, dark: '/whats-new/1.16/x-dark.webp' },
      })),
    };
    expect(toDeck(newer)).toEqual(answer);
  });

  it('leaves out a slide that is not one, and caps the deck at 6', () => {
    const broken = [
      { ...deck[0], picture: { ...deck[0].picture, src: 'javascript:alert(1)' } },
      { ...deck[1], lines: ['only one'] },
      { ...deck[2], title: 7 },
      deck[3],
    ];
    expect(toDeck({ ...answer, slides: broken }).slides).toEqual([deck[3]]);
    const many = Array.from({ length: 9 }, (_, i) => ({ ...deck[0], id: `s${i}` }));
    expect(toDeck({ ...answer, slides: many }).slides).toHaveLength(6);
    expect(toDeck({ ...answer, slides: 'none' }).slides).toEqual([]);
  });

  it('answers null for what is not a deck', () => {
    for (const data of [null, 'x', 5, {}, { ...answer, version: '1.5' }, { ...answer, title: 1 }]) {
      expect(toDeck(data)).toBeNull();
    }
    expect(toDeck({ ...answer, unseen: 'yes' }).unseen).toBe(false);
  });
});

describe('the client rules', () => {
  it('counts the higher of the server value and this browser (W5)', () => {
    // No window in node: this browser holds nothing, so the server value counts.
    expect(seenValue(7, '1.15')).toBe('1.15');
    expect(seenValue(7, '')).toBe('');
    expect(seenValue(7, 'junk')).toBe('');
    expect(seenKey(7)).toBe('daybook:whats-new-seen:7');
  });

  it('checks only when a listed version above seen is out (W6)', () => {
    expect(shouldCheck({ version: '1.15', seen: '' })).toBe(true);
    expect(shouldCheck({ version: '1.15', seen: '1.14' })).toBe(true);
    expect(shouldCheck({ version: '1.15', seen: '1.15' })).toBe(false);
    expect(shouldCheck({ version: '1.16', seen: '1.15' })).toBe(true); // CONTRACT 33's slides
    expect(shouldCheck({ version: '1.16', seen: '1.16' })).toBe(false);
    expect(shouldCheck({ version: '1.17', seen: '1.16' })).toBe(false); // 1.17 lists no slides
    expect(shouldCheck({ version: '1.14', seen: '' })).toBe(false); // 1.15 isn't out there
  });

  it('never opens by itself in an automated browser or on a landing (W6)', () => {
    const page = (webdriver, update = null) => ({
      navigator: { webdriver },
      document: {
        documentElement: { getAttribute: (name) => (name === 'data-update' ? update : null) },
      },
    });
    expect(firstOpenOff(page(true))).toBe(true);
    expect(firstOpenOff(page(false, 'landing'))).toBe(true);
    expect(firstOpenOff(page(false))).toBe(false);
    expect(firstOpenOff(page(undefined))).toBe(false);
  });
});
