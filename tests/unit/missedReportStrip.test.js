// Today's missed-report strip (CONTRACT 30, Today: the missed-report strip; Tests,
// missedReportStrip): the words, "Write it now" linking to that day's report with the hidden
// ": your report for Wed, 9 Dec" after the visible words, role="status", the marigold FileClock
// icon at 18 px and stroke 1.8, and its module's look (tokens only; on a phone the button goes
// full width at 44 px).
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MissedReportStrip from '@/app/(app)/today/MissedReportStrip.jsx';

const MISSED = {
  date: '2026-12-09',
  locksAt: new Date('2026-12-10T06:30:00Z'),
  text: "Your report for Wed, 9 Dec isn't in. It locks at 12:00 PM.",
  href: '/report?date=2026-12-09',
  hiddenText: ': your report for Wed, 9 Dec',
};

const render = (missed) => renderToStaticMarkup(createElement(MissedReportStrip, { missed }));
const css = readFileSync('src/app/(app)/today/MissedReportStrip.module.css', 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

describe('MissedReportStrip', () => {
  it('shows the words in a status card', () => {
    const html = render(MISSED);
    expect(html).toMatch(/^<div class="[^"]*" role="status">/);
    expect(html).toContain('Your report for Wed, 9 Dec isn&#x27;t in. It locks at 12:00 PM.');
  });

  it("links Write it now to that day's report, with the hidden words after the visible ones", () => {
    const html = render(MISSED);
    const link = html.match(/<a [^>]*>/)[0];
    expect(link).toContain('href="/report?date=2026-12-09"');
    expect(html).toContain(
      'Write it now<span class="visually-hidden">: your report for Wed, 9 Dec</span>',
    );
    // The name is exact, visible words first (the hidden span alone would read "now : your").
    expect(link).toContain('aria-label="Write it now: your report for Wed, 9 Dec"');
    const text = html
      .match(/<a [^>]*>([\s\S]*?)<\/a>/)[1]
      .replace(/<[^>]+>/g, '')
      .trim();
    expect(text).toBe('Write it now: your report for Wed, 9 Dec');
  });

  it("shows another day's lock as given", () => {
    const text = "Your report for Wed, 9 Dec isn't in. It locks at 6:00 PM on Fri, 11 Dec.";
    expect(render({ ...MISSED, text })).toContain('It locks at 6:00 PM on Fri, 11 Dec.');
  });

  it('has the FileClock icon at 18 px, stroke 1.8, hidden from screen readers', () => {
    const html = render(MISSED);
    expect(html).toMatch(/<svg[^>]*lucide-file-clock[^>]*>/);
    const svg = html.match(/<svg[^>]*>/)[0];
    expect(svg).toContain('width="18"');
    expect(svg).toContain('stroke-width="1.8"');
    expect(svg).toContain('aria-hidden="true"');
  });

  it('renders nothing without a missed report', () => {
    expect(render(null)).toBe('');
  });

  it('uses tokens for colours and goes full width at 44 px on a phone', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
    expect(css).toMatch(/\.icon\s*\{[^}]*color: var\(--marigold-text\)/);
    expect(css).toMatch(/\.text\s*\{[^}]*color: var\(--ink\)/);
    const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
    expect(phone).toMatch(/\.button\s*\{[^}]*flex: 1 1 100%;[^}]*height: var\(--control-height\)/);
  });
});
