// What's new config (CONTRACT 31, W1, W2, W8, W9): every slide names a known rule and keeps the
// length limits and the house style; every picture is a real 840 by 480 WebP under 60 KB in
// public/whats-new/<version>/; no PM deck holds a leave slide; `since` is a date.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { WHATS_NEW } from '@/config/whatsNew';
import { isVersion } from '@/lib/versions';
import { RULE_NAMES, factsOf, slidesFor } from '@/modules/whatsNew/rules';

const ROOT = path.resolve(import.meta.dirname, '../..');
const DASHES = /\s-\s|[\u2013\u2014]/;
const LEAVE_SLIDES = ['ask-leave', 'sick-today', 'leave-requests', 'approve-leave'];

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
    expect(count).toBe(12);
    // Nothing in the folder that no slide shows.
    expect(fs.readdirSync(path.join(ROOT, 'public/whats-new/1.15')).length).toBe(12);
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
