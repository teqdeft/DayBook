// What's new rules (CONTRACT 31, W2 and W3): each person of W2's list gets exactly their deck in
// that order (demo-like users), the approver's words and pictures, no leave slide without an
// approver or before migration 022, the unseen versions, the 6-slide cut newest first, the
// title, and the version labels. CONTRACT 33: the rules `handlesRequests` and `admin`, the fact
// `handles` (checked before the approver for pictures), each person's 1.16 deck, and 1.15's
// "Leave requests come to Attendance" retired from 1.16 on (`retiredIn`).
import { describe, expect, it } from 'vitest';
import { WHATS_NEW } from '@/config/whatsNew';
import { compareVersions, isVersion } from '@/lib/versions';
import {
  MAX_SLIDES,
  deckTitle,
  factsOf,
  isRetired,
  leaveRulesIn,
  slidesFor,
  unseenVersions,
} from '@/modules/whatsNew/rules';

const SIMRAN = { id: 1, name: 'Simran Kaur', role: 'employee', tracksAttendance: true };
const KAVYA = { id: 2, name: 'Kavya Reddy', role: 'employee', tracksAttendance: false };
const NEHA = { id: 3, name: 'Neha Gupta', role: 'hr', tracksAttendance: true };
const RIYA = { id: 4, name: 'Riya Kapoor', role: 'pm', tracksAttendance: false };
const ARVIND = { id: 5, name: 'Arvind Rao', role: 'admin', tracksAttendance: false };
const MEERA = { id: 6, name: 'Meera Pillai', role: 'admin', tracksAttendance: true };

/** The approver attendance.leaveApproverOf gives each of them in a company with HR. */
const APPROVER = { 1: 'hr', 2: 'hr', 3: 'admin', 4: 'hr', 5: 'other-admin', 6: 'other-admin' };

/** A deck as the running version `current` gives it: by default the deck's newest version. */
const deckOf = (
  user,
  {
    approver = APPROVER[user.id],
    leaveReady = true,
    versions = ['1.15'],
    current = versions[0],
  } = {},
) =>
  slidesFor({
    entries: WHATS_NEW,
    versions,
    facts: factsOf(user, approver, { leaveReady }),
    current,
  });
const idsOf = (user, options) => deckOf(user, options).map((slide) => slide.id);

describe('W2: who sees which slide', () => {
  it('gives each person exactly their deck, in the config order', () => {
    expect(idsOf(SIMRAN)).toEqual(['ask-leave', 'sick-today', 'missed-report', 'due-today']);
    expect(idsOf(KAVYA)).toEqual(['due-today']);
    expect(idsOf(NEHA)).toEqual([
      'leave-requests',
      'approve-leave',
      'ask-leave',
      'sick-today',
      'missed-report',
    ]);
    expect(idsOf(RIYA)).toEqual([
      'daily-reports',
      'reports-filters',
      'not-in-yet',
      'manager-bells',
    ]);
    expect(idsOf(ARVIND)).toEqual([
      'daily-reports',
      'not-in-yet',
      'leave-requests',
      'manager-bells',
    ]);
    expect(idsOf(MEERA)).toEqual([
      'daily-reports',
      'leave-requests',
      'manager-bells',
      'ask-leave',
      'sick-today',
      'missed-report',
    ]);
  });

  it('picks the PM or Admin picture of Daily reports by role', () => {
    expect(deckOf(RIYA)[0].picture.src).toBe('/whats-new/1.15/daily-reports-pm.webp');
    expect(deckOf(ARVIND)[0].picture.src).toBe('/whats-new/1.15/daily-reports-admin.webp');
    expect(deckOf(MEERA)[0].picture.src).toBe('/whats-new/1.15/daily-reports-admin.webp');
  });

  it('words and pictures the leave slides by who decides', () => {
    const slide = (approver, id) =>
      deckOf(SIMRAN, { approver }).find((item) => item.id === id) ?? null;
    expect(slide('hr', 'ask-leave')).toMatchObject({
      lines: [
        'Send HR a leave request from the bottom of Today.',
        "Ask for days, half a day or a few hours. You'll hear when they decide.",
      ],
      picture: { src: '/whats-new/1.15/ask-leave.webp', width: 840, height: 480 },
    });
    expect(slide('hr', 'ask-leave').picture.alt).toBe(
      'The Ask for leave window: first and last day, then full day, a half or hours, here 9:30 AM to 11:30 AM.',
    );
    expect(slide('admin', 'ask-leave')).toMatchObject({
      lines: ['Send an Admin a leave request from the bottom of Today.', expect.any(String)],
      picture: {
        src: '/whats-new/1.15/ask-leave-plain.webp',
        alt: 'Leave request fields: first and last day, then full day, a half or hours.',
      },
    });
    expect(slide('other-admin', 'ask-leave').lines[0]).toBe(
      'Send another Admin a leave request from the bottom of Today.',
    );
    expect(slide('other-admin', 'ask-leave').picture.src).toBe(
      '/whats-new/1.15/ask-leave-plain.webp',
    );
    expect(slide('hr', 'sick-today').lines).toEqual([
      'Tap Sick today on the check-in card before you check in.',
      'HR is told at once. Add a note if you like.',
    ]);
    expect(slide('admin', 'sick-today').lines[1]).toBe(
      'An Admin is told at once. Add a note if you like.',
    );
    expect(slide('other-admin', 'sick-today').lines[1]).toBe(
      'Another Admin is told at once. Add a note if you like.',
    );
  });

  it('shows no leave slide to a person nobody decides for', () => {
    expect(idsOf(SIMRAN, { approver: null })).toEqual(['missed-report', 'due-today']);
    expect(idsOf(SIMRAN, { approver: 'someone' })).toEqual(['missed-report', 'due-today']);
  });

  it('drops the leave slides while migration 022 is not in (leaveReady false)', () => {
    expect(idsOf(SIMRAN, { leaveReady: false })).toEqual(['missed-report', 'due-today']);
    expect(idsOf(NEHA, { leaveReady: false })).toEqual(['missed-report']);
    expect(idsOf(MEERA, { leaveReady: false })).toEqual([
      'daily-reports',
      'manager-bells',
      'missed-report',
    ]);
  });

  it('never gives a PM a leave slide, whatever the approver answer', () => {
    for (const approver of ['hr', 'admin', 'other-admin', null]) {
      const ids = idsOf(RIYA, { approver });
      for (const id of ['ask-leave', 'sick-today', 'leave-requests', 'approve-leave']) {
        expect(ids).not.toContain(id);
      }
    }
  });

  it('gives an inactive person only what their permissions still allow', () => {
    const away = { ...SIMRAN, status: 'inactive' };
    expect(factsOf(away, 'hr')).toMatchObject({
      asksLeave: false,
      reports: false,
      employee: false,
    });
    expect(factsOf(null, null)).toMatchObject({ teamView: false, employee: false, approver: null });
  });

  it('reads attendance only for the leave rules a slide could pass', () => {
    const rules = (user) => [
      ...leaveRulesIn({ entries: WHATS_NEW, versions: ['1.15'], user, current: '1.15' }),
    ];
    expect(rules(SIMRAN)).toEqual(['asksLeave']);
    expect(rules(KAVYA)).toEqual([]);
    expect(rules(RIYA)).toEqual([]);
    expect(rules(ARVIND)).toEqual(['correctsAttendance']);
    expect(rules(NEHA).sort()).toEqual(['asksLeave', 'correctsAttendance', 'hr']);
    expect([...leaveRulesIn({ entries: WHATS_NEW, versions: [], user: NEHA })]).toEqual([]);
  });
});

describe('CONTRACT 33: the 1.16 deck', () => {
  /** The CEO: an Admin who doesn't check in; ONLY is an Admin who checks in with no other Admin. */
  const ONLY = { id: 7, name: 'Only Admin', role: 'admin', tracksAttendance: true };
  const v116 = (user, options) => idsOf(user, { versions: ['1.16'], ...options });
  const slideOf = (user, id, options) =>
    deckOf(user, { versions: ['1.16'], ...options }).find((item) => item.id === id) ?? null;

  it('knows who handles requests, who is an Admin and what they handle', () => {
    const facts = (user, approver = APPROVER[user.id]) => factsOf(user, approver);
    expect(facts(SIMRAN)).toMatchObject({ handlesRequests: false, admin: false, handles: null });
    expect(facts(KAVYA)).toMatchObject({ handlesRequests: false, admin: false, handles: null });
    expect(facts(NEHA)).toMatchObject({
      handlesRequests: true,
      admin: false,
      handles: 'attendance',
    });
    expect(facts(RIYA)).toMatchObject({ handlesRequests: true, admin: false, handles: 'edits' });
    expect(facts(ARVIND)).toMatchObject({
      handlesRequests: true,
      admin: true,
      handles: 'attendance',
    });
    expect(facts(MEERA)).toMatchObject({
      handlesRequests: true,
      admin: true,
      handles: 'attendance',
    });
    // Inactive: no rule passes, nothing handled.
    for (const user of [NEHA, RIYA, ARVIND]) {
      expect(facts({ ...user, status: 'inactive' })).toMatchObject({
        handlesRequests: false,
        admin: false,
        handles: null,
      });
    }
    expect(factsOf(null, null)).toMatchObject({ handlesRequests: false, handles: null });
  });

  it('gives each person exactly their 1.16 deck, in the config order', () => {
    expect(v116(SIMRAN)).toEqual(['leave-page', 'leave-steps']);
    expect(v116(KAVYA)).toEqual([]);
    expect(v116(NEHA)).toEqual([
      'leave-page',
      'leave-steps',
      'requests-hr',
      'decide-same',
      'seen-by',
    ]);
    expect(v116(RIYA)).toEqual(['seen-by']);
    expect(v116(MEERA)).toEqual(['leave-page', 'leave-steps', 'requests-admin', 'seen-by']);
    expect(v116(ARVIND)).toEqual(['requests-admin', 'seen-by']);
    expect(v116(ONLY, { approver: null })).toEqual(['requests-admin', 'seen-by']);
  });

  it('picks pictures by what the person handles before the approver', () => {
    const src = (user, id, options) => slideOf(user, id, options)?.picture.src ?? null;
    expect(src(NEHA, 'seen-by')).toBe('/whats-new/1.16/seen-by-attendance.webp');
    expect(src(ARVIND, 'seen-by')).toBe('/whats-new/1.16/seen-by-attendance.webp');
    expect(src(RIYA, 'seen-by')).toBe('/whats-new/1.16/seen-by-edits.webp');
    expect(slideOf(RIYA, 'seen-by').picture.alt).toBe(
      'A report edit card with a New tag and the words Seen by Meera.',
    );
    expect(slideOf(NEHA, 'seen-by').picture.alt).toBe(
      'A leave request card with a New tag and the words Seen by Neha.',
    );
    // Leave steps follow who decides the person's own leave: HR's goes to an Admin.
    expect(src(SIMRAN, 'leave-steps')).toBe('/whats-new/1.16/leave-steps.webp');
    expect(slideOf(SIMRAN, 'leave-steps').picture.alt).toBe(
      'A leave request with its steps: sent, seen by HR, then waiting, with a Cancel button.',
    );
    expect(src(NEHA, 'leave-steps')).toBe('/whats-new/1.16/leave-steps-plain.webp');
    expect(src(MEERA, 'leave-steps')).toBe('/whats-new/1.16/leave-steps-plain.webp');
    expect(src(SIMRAN, 'leave-steps', { approver: 'admin' })).toBe(
      '/whats-new/1.16/leave-steps-plain.webp',
    );
    expect(slideOf(MEERA, 'leave-steps').picture.alt).toBe(
      'A leave request with its steps: sent, then declined, with the reply.',
    );
    // The role pictures of 1.15 still go by role.
    expect(deckOf(RIYA)[0].picture.src).toBe('/whats-new/1.15/daily-reports-pm.webp');
  });

  it('words My leave by who decides', () => {
    const second = (user, options) => slideOf(user, 'leave-page', options).lines[1];
    expect(slideOf(SIMRAN, 'leave-page').lines[0]).toBe(
      'All your leave in one place: every request you sent, and leave marked for you.',
    );
    expect(second(SIMRAN)).toBe(
      'See when HR has seen a request. Ask for leave there too, or from Today.',
    );
    expect(second(NEHA)).toBe(
      'See when an Admin has seen a request. Ask for leave there too, or from Today.',
    );
    expect(second(MEERA)).toBe(
      'See when another Admin has seen a request. Ask for leave there too, or from Today.',
    );
  });

  it('drops the leave and HR slides without migration 022, keeps the others', () => {
    expect(v116(SIMRAN, { leaveReady: false })).toEqual([]);
    expect(v116(NEHA, { leaveReady: false })).toEqual(['seen-by']);
    expect(v116(MEERA, { leaveReady: false })).toEqual(['requests-admin', 'seen-by']);
    expect(v116(SIMRAN, { approver: null })).toEqual([]);
  });

  it('reads attendance only for the 1.16 leave rules a slide could pass', () => {
    const rules = (user) => [...leaveRulesIn({ entries: WHATS_NEW, versions: ['1.16'], user })];
    expect(rules(SIMRAN)).toEqual(['asksLeave']);
    expect(rules(NEHA).sort()).toEqual(['asksLeave', 'hr']);
    expect(rules(RIYA)).toEqual([]);
    expect(rules(ARVIND)).toEqual([]);
    expect(rules(MEERA)).toEqual(['asksLeave']);
  });

  it('cuts two unseen versions at 6, 1.16 first', () => {
    const both = (user) => idsOf(user, { versions: ['1.16', '1.15'] });
    expect(both(SIMRAN)).toEqual([
      'leave-page',
      'leave-steps',
      'ask-leave',
      'sick-today',
      'missed-report',
      'due-today',
    ]);
    expect(both(NEHA)).toEqual([
      'leave-page',
      'leave-steps',
      'requests-hr',
      'decide-same',
      'seen-by',
      'approve-leave',
    ]);
    expect(both(RIYA)).toEqual([
      'seen-by',
      'daily-reports',
      'reports-filters',
      'not-in-yet',
      'manager-bells',
    ]);
    expect(both(MEERA)).toEqual([
      'leave-page',
      'leave-steps',
      'requests-admin',
      'seen-by',
      'daily-reports',
      'manager-bells',
    ]);
    expect(both(ARVIND)).toEqual([
      'requests-admin',
      'seen-by',
      'daily-reports',
      'not-in-yet',
      'manager-bells',
    ]);
  });

  it('never sends HR or an Admin to Attendance for requests in a deck with 1.15', () => {
    const ATTENDANCE = /\b(?:on|to) Attendance\b/;
    const people = [
      [NEHA, 'admin'],
      [MEERA, 'other-admin'],
      [ARVIND, 'other-admin'],
      [ONLY, null],
    ];
    for (const [user, approver] of people) {
      for (const leaveReady of [true, false]) {
        const deck = deckOf(user, { approver, leaveReady, versions: ['1.16', '1.15'] });
        expect(deck.length).toBeGreaterThan(0);
        for (const slide of deck) {
          expect(slide.id, user.name).not.toBe('leave-requests');
          expect(`${slide.title} ${slide.lines.join(' ')}`, user.name).not.toMatch(ATTENDANCE);
          expect(slide.picture.src, user.name).not.toBe('/whats-new/1.15/leave-requests.webp');
        }
      }
    }
  });

  it('retires 1.15’s leave-requests slide in 1.16 and later, keeps it in 1.15 itself', () => {
    const slide = WHATS_NEW[0].slides.find((item) => item.id === 'leave-requests');
    expect(slide.retiredIn).toBe('1.16');
    expect(isRetired(slide, '1.15')).toBe(false);
    expect(isRetired(slide, '1.16')).toBe(true);
    expect(isRetired(slide, '1.17')).toBe(true);
    expect(isRetired(slide, '')).toBe(false);
    expect(isRetired({ retiredIn: 'soon' }, '1.16')).toBe(false);
    expect(isRetired({}, '1.16')).toBe(false);
    // On 1.15 the slide was true: its own deck still has it.
    expect(idsOf(NEHA, { current: '1.15' })).toContain('leave-requests');
    expect(deckOf(NEHA, { current: '1.15' })[0].lines[1]).toBe(
      'Approve or decline each request on Attendance.',
    );
    // Without `current`, slidesFor uses APP_VERSION (1.16): the slide is gone.
    const facts = factsOf(NEHA, 'admin');
    const ids = slidesFor({ entries: WHATS_NEW, versions: ['1.15'], facts }).map((s) => s.id);
    expect(ids).toEqual(['approve-leave', 'ask-leave', 'sick-today', 'missed-report']);
  });

  it('reads no attendance for the retired slide: the CEO’s deck with 1.15 needs none', () => {
    const rules = (user, current) => [
      ...leaveRulesIn({ entries: WHATS_NEW, versions: ['1.16', '1.15'], user, current }),
    ];
    expect(rules(ARVIND, '1.16')).toEqual([]);
    expect(rules(ARVIND)).toEqual([]); // APP_VERSION by default
    expect(rules(ARVIND, '1.15')).toEqual(['correctsAttendance']);
    expect(rules(NEHA, '1.16').sort()).toEqual(['asksLeave', 'hr']);
    expect(rules(MEERA, '1.16')).toEqual(['asksLeave']);
  });
});

describe('W3: unseen versions, the cut and the title', () => {
  const ENTRIES = [
    { version: '1.15', since: '2026-12-22' },
    { version: '1.16', since: '2027-01-12' },
  ];

  it('lists the versions above seen and up to the current one, newest first', () => {
    const base = { entries: ENTRIES, current: '1.16', joinedOn: '2024-01-01' };
    expect(unseenVersions({ ...base, seen: '' })).toEqual(['1.16', '1.15']);
    expect(unseenVersions({ ...base, seen: '1.15' })).toEqual(['1.16']);
    expect(unseenVersions({ ...base, seen: '1.16' })).toEqual([]);
    expect(unseenVersions({ ...base, current: '1.15', seen: '' })).toEqual(['1.15']);
    expect(unseenVersions({ ...base, current: '1.14', seen: '' })).toEqual([]);
  });

  it('skips versions out before the account was created (joinedOn passed explicitly)', () => {
    const base = { entries: ENTRIES, current: '1.16', seen: '' };
    expect(unseenVersions({ ...base, joinedOn: '2026-12-21' })).toEqual(['1.16', '1.15']);
    expect(unseenVersions({ ...base, joinedOn: '2026-12-22' })).toEqual(['1.16']);
    expect(unseenVersions({ ...base, joinedOn: '2027-01-12' })).toEqual([]);
    expect(unseenVersions({ ...base, joinedOn: null })).toEqual(['1.16', '1.15']);
  });

  it('cuts at 6 slides, the newest version first', () => {
    const slide = (id) => ({
      id,
      show: 'employee',
      title: id,
      lines: ['a', 'b'],
      picture: 'x.webp',
      alt: 'x',
    });
    const entries = [
      { version: '1.15', since: '2026-12-22', slides: ['a1', 'a2', 'a3', 'a4'].map(slide) },
      { version: '1.16', since: '2027-01-12', slides: ['b1', 'b2', 'b3'].map(slide) },
    ];
    const ids = slidesFor({
      entries,
      versions: ['1.16', '1.15'],
      facts: factsOf(SIMRAN, 'hr'),
    }).map((item) => item.id);
    expect(MAX_SLIDES).toBe(6);
    expect(ids).toEqual(['b1', 'b2', 'b3', 'a1', 'a2', 'a3']);
    expect(
      slidesFor({ entries, versions: ['1.16'], facts: factsOf(SIMRAN, 'hr') })[0].picture.src,
    ).toBe('/whats-new/1.16/x.webp');
  });

  it('titles one version and several', () => {
    expect(deckTitle(['1.15'])).toBe("What's new in Daybook 1.15");
    expect(deckTitle(['1.17', '1.16', '1.15'])).toBe("What's new in your last 3 updates");
  });
});

describe('version labels', () => {
  it('reads M.mm labels only', () => {
    for (const value of ['1.15', '0.01', '12.99']) expect(isVersion(value)).toBe(true);
    for (const value of ['', '1.5', '1.150', 'x', '123.45', ' 1.15', 1.15, null, undefined]) {
      expect(isVersion(value)).toBe(false);
    }
  });

  it('compares by number, part by part, an invalid label first', () => {
    expect(compareVersions('1.10', '1.09')).toBe(1);
    expect(compareVersions('1.09', '1.10')).toBe(-1);
    expect(compareVersions('2.00', '1.99')).toBe(1);
    expect(compareVersions('1.15', '1.15')).toBe(0);
    expect(compareVersions('', '1.15')).toBe(-1);
    expect(compareVersions('1.15', 'x')).toBe(1);
    expect(compareVersions('', 'x')).toBe(0);
  });
});
