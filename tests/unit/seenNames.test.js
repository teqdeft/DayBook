// First names on Requests and My leave (CONTRACT 33, Words): "Seen by Neha", "Approved by Neha",
// "Marked by Neha". The demo's PM and CEO are named "[PM name]" and "[CEO name]"; their first
// word read "[PM" and "[CEO" with an open bracket (review r33). One helper (lib/text.js) now keeps
// a placeholder whole, as Today's firstName and initials() already did, and the three places that
// cut names use it: Seen by (requests/views.js), the Handled rows (requestCards.js) and My leave's
// steps (leavePageRows.js).
import { describe, expect, it } from 'vitest';
import { firstNameOf } from '@/lib/text';
import { firstNameOf as cardFirstName, handledRowView } from '@/app/(app)/requests/requestCards';
import { firstNameOf as seenFirstName } from '@/modules/requests/views';
import { mergeLeave } from '@/modules/attendance/leavePageRows';
import { repoRows } from '../helpers/myLeave.js';

const PLACEHOLDERS = { neha: '[CEO name]', anjali: '[PM name]', harsh: 'Harsh Vardhan' };

describe('firstNameOf (lib/text.js)', () => {
  it('gives the first word of a real name', () => {
    expect(firstNameOf('Neha Gupta')).toBe('Neha');
    expect(firstNameOf('  Meera  Pillai ')).toBe('Meera');
    expect(firstNameOf('Meera')).toBe('Meera');
  });

  it('keeps a placeholder name whole, never "[CEO" or "[PM"', () => {
    expect(firstNameOf('[CEO name]')).toBe('[CEO name]');
    expect(firstNameOf('[PM name]')).toBe('[PM name]');
    expect(firstNameOf(' [PM 2 name] ')).toBe('[PM 2 name]');
  });

  it('gives "" for no name', () => {
    expect(firstNameOf(null)).toBe('');
    expect(firstNameOf(undefined)).toBe('');
    expect(firstNameOf('   ')).toBe('');
  });

  it('is the one helper Seen by and the Handled rows use', () => {
    expect(seenFirstName).toBe(firstNameOf);
    expect(cardFirstName).toBe(firstNameOf);
  });
});

describe('the placeholder names on screen', () => {
  it('a Handled row reads "Approved by [CEO name]"', () => {
    const item = {
      kind: 'wfh',
      id: 4,
      key: 'wfh-4',
      person: { id: 11, name: 'Harsh Vardhan' },
      createdAt: new Date('2026-12-21T12:50:00Z'),
      status: 'approved',
      decidedAt: new Date('2026-12-22T06:05:00Z'),
      decidedBy: { id: 1, name: '[CEO name]' },
      detail: { fromDate: '2026-12-29', toDate: '2026-12-29', reason: 'A plumber is coming.' },
    };
    const row = handledRowView(item, { tz: 'Asia/Kolkata', today: '2026-12-23', viewerId: 3 });
    expect(row.line).toBe('Approved by [CEO name], yesterday at 11:35');
  });

  it("My leave's steps keep the placeholder whole (decided and marked)", () => {
    const { requests, entries } = repoRows();
    const named = (row, key) => (row[key] ? PLACEHOLDERS[row[key]] : null);
    const rows = mergeLeave({
      requests: requests.map((row) => ({
        ...row,
        deciderName: row.deciderName === 'Neha Gupta' ? '[CEO name]' : row.deciderName,
      })),
      entries: entries.map((row) => ({ ...row, createdByName: named(row, 'createdBy') })),
    });
    const firsts = rows.flatMap((row) => [row.decidedBy?.first, row.marked?.first]);
    expect(firsts).toContain('[CEO name]');
    expect(firsts.filter((first) => /^\[[^\]]*$/.test(first ?? ''))).toEqual([]);
  });
});
