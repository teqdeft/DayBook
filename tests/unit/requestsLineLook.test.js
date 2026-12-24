// Attendance's Requests line (CONTRACT 33, Words, Attendance; CONTRACT 30, 44 px to tap on a phone
// and on touch): "Open Requests" is a text button, which has no height of its own (about 22 px).
// Review r33 measured it 104x22 on a 390 px touch phone; it now gets the 44 px hit area every
// other 1.15 and 1.16 text button has (Today's LeaveLinks .hit), and the desktop look stays.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { requestsLineText } from '@/app/(app)/attendance/RequestsLine';

const DIR = 'src/app/(app)/attendance';
const css = readFileSync(`${DIR}/RequestsLine.module.css`, 'utf8');
const jsx = readFileSync(`${DIR}/RequestsLine.jsx`, 'utf8');
const TOUCH = '@media (max-width: 640px), (pointer: coarse)';

/** The declarations of `selector` inside the media block, on one line. */
function touchRule(selector) {
  const start = css.indexOf(TOUCH);
  if (start < 0) return null;
  const block = css.slice(css.indexOf('{', start) + 1);
  const found = block.match(new RegExp(`\\${selector}\\s*\\{([^}]*)\\}`));
  return found ? found[1].replace(/\s+/g, ' ').trim() : null;
}

describe('the Requests line on Attendance', () => {
  it('gives Open Requests a 44 px hit area on a phone and on touch', () => {
    expect(touchRule('.link')).toBe('min-height: 44px; display: inline-flex; align-items: center;');
    expect(jsx).toMatch(/<Button variant="text" href="\/requests" className=\{styles\.link\}>/);
  });

  it('keeps the desktop look: no height of its own outside the touch rule', () => {
    const outside = css.slice(0, css.indexOf(TOUCH));
    expect(outside).not.toContain('.link');
  });

  it('keeps its words', () => {
    expect(requestsLineText(1)).toBe('1 request is waiting for you.');
    expect(requestsLineText(4)).toBe('4 requests are waiting for you.');
    expect(requestsLineText(0)).toBe(
      'Leave, work from home and correction requests are on Requests.',
    );
  });
});
