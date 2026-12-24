// What's new config (CONTRACT 31, W1, W2, W8, W9): every slide names a known rule and keeps the
// length limits and the house style; every picture is a real 840 by 480 WebP under 60 KB in
// public/whats-new/<version>/; no PM deck holds a leave slide; `since` is a date. CONTRACT 33: the
// 1.16 entry is the newest, its folder holds exactly its 8 pictures, each role's 1.16 deck, and
// only 1.15's leave-requests slide is retired (`retiredIn`), so no deck sends anyone to Attendance.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WHATS_NEW } from '@/config/whatsNew';
import { compareVersions, isVersion } from '@/lib/versions';
import { RULE_NAMES, factsOf, slidesFor } from '@/modules/whatsNew/rules';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DASHES = /\s-\s|[\u2013\u2014]/;
const LEAVE_SLIDES = [
  'ask-leave',
  'sick-today',
  'leave-requests',
  'approve-leave',
  'leave-page',
  'leave-steps',
  'requests-hr',
  'requests-admin',
  'decide-same',
];
const PICTURES_116 = [
  'decide-same.webp',
  'leave-page.webp',
  'leave-steps-plain.webp',
  'leave-steps.webp',
  'requests-admin.webp',
  'requests-hr.webp',
  'seen-by-attendance.webp',
  'seen-by-edits.webp',
];

/** Every value of a field that may be one value or one per approver or role. */
const valuesOf = (field) =>
  typeof field === 'string' || Array.isArray(field) ? [field] : Object.values(field ?? {});

/** Width and height of a lossy, lossless or extended WebP file. */
function webpSize(buffer) {
  const kind = buffer.toString('ascii', 12, 16);
  if (kind === 'VP8 ') {
    return { width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff };
  }
  if (kind === 'VP8L') {
    const bits = buffer.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (kind === 'VP8X') {
    return { width: buffer.readUIntLE(24, 3) + 1, height: buffer.readUIntLE(27, 3) + 1 };
  }
  return null;
}

describe("What's new config", () => {
  it('lists versions oldest first, each with a date and slides, frozen', () => {
    expect(WHATS_NEW.length).toBeGreaterThan(0);
    expect(Object.isFrozen(WHATS_NEW)).toBe(true);
    for (const [i, entry] of WHATS_NEW.entries()) {
      expect(isVersion(entry.version)).toBe(true);
      expect(entry.since).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(`${entry.since}T00:00:00Z`))).toBe(false);
      expect(entry.slides.length).toBeGreaterThan(0);
      expect(Object.isFrozen(entry.slides[0])).toBe(true);
      if (i > 0) expect(entry.since > WHATS_NEW[i - 1].since).toBe(true);
    }
  });

  it('keeps every slide to a known rule, the length limits and no dashes', () => {
    for (const entry of WHATS_NEW) {
      const ids = entry.slides.map((slide) => slide.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const slide of entry.slides) {
        expect(slide.id).toMatch(/^[a-z-]+$/);
        expect(RULE_NAMES).toContain(slide.show);
        expect(slide.title.length).toBeLessThanOrEqual(40);
        expect(slide.title).not.toMatch(DASHES);
        for (const lines of valuesOf(slide.lines)) {
          expect(lines).toHaveLength(2);
          for (const line of lines) {
            expect(line.length).toBeLessThanOrEqual(90);
            expect(line).not.toMatch(DASHES);
          }
        }
        for (const alt of valuesOf(slide.alt)) {
          expect(alt.length).toBeLessThanOrEqual(120);
          expect(alt).not.toMatch(DASHES);
        }
      }
    }
  });

  it('ships every picture as an 840 by 480 WebP under 60 KB', () => {
    let count = 0;
    for (const entry of WHATS_NEW) {
      const files = new Set(entry.slides.flatMap((slide) => valuesOf(slide.picture)));
      for (const file of files) {
        expect(file).toMatch(/^[a-z-]+\.webp$/);
        const buffer = fs.readFileSync(path.join(ROOT, 'public/whats-new', entry.version, file));
        expect(buffer.toString('ascii', 0, 4)).toBe('RIFF');
        expect(buffer.toString('ascii', 8, 12)).toBe('WEBP');
        expect(webpSize(buffer)).toEqual({ width: 840, height: 480 });
        expect(buffer.length).toBeLessThan(60 * 1024);
        count += 1;
      }
    }
    expect(count).toBe(20);
    // Nothing in the folder that no slide shows.
    expect(fs.readdirSync(path.join(ROOT, 'public/whats-new/1.15')).length).toBe(12);
    expect(fs.readdirSync(path.join(ROOT, 'public/whats-new/1.16')).sort()).toEqual(PICTURES_116);
  });

  it('lists 1.16 newest, out from its release day, decide-same the 1.15 picture', () => {
    expect(WHATS_NEW.at(-1)).toMatchObject({ version: '1.16', since: '2026-12-24' });
    expect(WHATS_NEW.at(-1).slides.map((slide) => slide.id)).toEqual([
      'leave-page',
      'leave-steps',
      'requests-hr',
      'requests-admin',
      'decide-same',
      'seen-by',
    ]);
    const read = (version, file) =>
      fs.readFileSync(path.join(ROOT, 'public/whats-new', version, file));
    expect(read('1.16', 'decide-same.webp').equals(read('1.15', 'approve-leave.webp'))).toBe(true);
  });

  it('gives each role its 1.16 deck: employee 2, HR 5, PM 1, Admin who checks in 4, CEO 2', () => {
    const deck = (user, approver) =>
      slidesFor({ entries: WHATS_NEW, versions: ['1.16'], facts: factsOf(user, approver) }).length;
    expect(deck({ role: 'employee', tracksAttendance: true }, 'hr')).toBe(2);
    expect(deck({ role: 'hr', tracksAttendance: true }, 'admin')).toBe(5);
    expect(deck({ role: 'pm', tracksAttendance: false }, null)).toBe(1);
    expect(deck({ role: 'admin', tracksAttendance: true }, 'other-admin')).toBe(4);
    expect(deck({ role: 'admin', tracksAttendance: false }, null)).toBe(2);
    expect(deck({ role: 'admin', tracksAttendance: true }, null)).toBe(2); // the only Admin
    expect(deck({ role: 'employee', tracksAttendance: false }, null)).toBe(0);
  });

  it('retires only 1.15’s leave-requests slide, and no deck sends anyone to Attendance', () => {
    const retired = [];
    for (const entry of WHATS_NEW) {
      for (const slide of entry.slides.filter((item) => item.retiredIn !== undefined)) {
        expect(isVersion(slide.retiredIn)).toBe(true);
        expect(compareVersions(slide.retiredIn, entry.version)).toBe(1);
        retired.push(`${entry.version} ${slide.id} ${slide.retiredIn}`);
      }
    }
    expect(retired).toEqual(['1.15 leave-requests 1.16']);
    // The decks of people who saw nothing: every version, newest first, as APP_VERSION gives them.
    const versions = WHATS_NEW.map((entry) => entry.version).reverse();
    const people = [
      [{ role: 'employee', tracksAttendance: true }, 'hr'],
      [{ role: 'hr', tracksAttendance: true }, 'admin'],
      [{ role: 'pm', tracksAttendance: false }, null],
      [{ role: 'admin', tracksAttendance: true }, 'other-admin'],
      [{ role: 'admin', tracksAttendance: false }, null],
      [{ role: 'admin', tracksAttendance: true }, null],
    ];
    for (const [user, approver] of people) {
      const slides = slidesFor({ entries: WHATS_NEW, versions, facts: factsOf(user, approver) });
      for (const slide of slides) {
        expect(`${slide.title} ${slide.lines.join(' ')}`, user.role).not.toMatch(
          /\b(?:on|to) Attendance\b/,
        );
      }
    }
  });

  it('gives no PM a leave slide, tracked or not, whoever decides', () => {
    for (const tracksAttendance of [true, false]) {
      for (const approver of ['hr', 'admin', 'other-admin', null]) {
        const facts = factsOf({ role: 'pm', tracksAttendance }, approver);
        const versions = WHATS_NEW.map((entry) => entry.version);
        const ids = slidesFor({ entries: WHATS_NEW, versions, facts }).map((slide) => slide.id);
        expect(ids.filter((id) => LEAVE_SLIDES.includes(id))).toEqual([]);
      }
    }
  });
});
