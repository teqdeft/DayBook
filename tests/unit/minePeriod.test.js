// The period of My tasks' Completed part (CONTRACT 29, Tabs, counts and the period): 00:00 company
// time of today − (n − 1) days, as UTC, for Last 7, 30 and 90 days; All time has no start; unknown
// keys read Last 30 days.
import { describe, expect, it } from 'vitest';
import { periodKey, periodStart } from '@/modules/projectTasks/minePeriod';

const kolkata = { today: '2026-12-08', timeZone: 'Asia/Kolkata' };

describe('periodStart', () => {
  it('starts each period at midnight in the company zone (the CONTRACT example)', () => {
    expect(periodStart('7d', kolkata).toISOString()).toBe('2026-12-01T18:30:00.000Z');
    expect(periodStart('30d', kolkata).toISOString()).toBe('2026-11-08T18:30:00.000Z');
    expect(periodStart('90d', kolkata).toISOString()).toBe('2026-09-09T18:30:00.000Z');
  });

  it('follows daylight saving (Europe/London across 25 Oct)', () => {
    const london = { today: '2026-10-28', timeZone: 'Europe/London' };
    // 22 Oct is still summer time (BST, UTC+1): midnight is 23:00 UTC the day before.
    expect(periodStart('7d', london).toISOString()).toBe('2026-10-21T23:00:00.000Z');
    // From 25 Oct it is GMT: midnight is midnight UTC.
    const after = { today: '2026-11-02', timeZone: 'Europe/London' };
    expect(periodStart('7d', after).toISOString()).toBe('2026-10-27T00:00:00.000Z');
  });

  it('has no start for All time', () => {
    expect(periodStart('all', kolkata)).toBeNull();
  });

  it('reads an unknown key as Last 30 days', () => {
    expect(periodKey('1y')).toBe('30d');
    expect(periodKey(undefined)).toBe('30d');
    expect(periodKey('7d')).toBe('7d');
    expect(periodStart('nonsense', kolkata).toISOString()).toBe('2026-11-08T18:30:00.000Z');
  });
});
