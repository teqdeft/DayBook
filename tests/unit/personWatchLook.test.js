// The person page's Tasks to watch matches the 1.15 prototype (CONTRACT 30, key `person`): the
// project label over each task title hugs its name (.tw-it's align-items: flex-start) instead of
// stretching to the title's width, and a long name still truncates inside the text column, in the
// row and once the row stacks on a phone. Vite can't read JSX in page.js, so the label's place is
// checked in its source.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const PAGE = 'src/app/(app)/team/[userId]';
const css = (file) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of `selector`'s rule, at the top level or inside `media` (its condition). */
function rule(text, selector, media) {
  let scope = text;
  if (media) {
    const start = text.indexOf(`@media ${media}`);
    if (start < 0) return null;
    scope = text.slice(text.indexOf('{', start) + 1);
  } else {
    scope = text.replace(/@media[^{]*\{(?:[^{}]*\{[^}]*\})*[^{}]*\}/g, '');
  }
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = scope.match(new RegExp(`(?:^|[}\\s])${escaped}\\s*\\{([^}]*)\\}`));
  return found ? found[1].replace(/\s+/g, ' ').trim() : null;
}

describe("the person page's Tasks to watch", () => {
  const page = css(`${PAGE}/page.module.css`);

  it('puts the project label straight inside the text column, above the title', () => {
    const source = readFileSync(`${PAGE}/page.js`, 'utf8');
    expect(source).toMatch(
      /<div className=\{styles\.taskText\}>\s*<ProjectLabel project=\{task\.project\} \/>\s*<p className=\{styles\.taskTitle\}>/,
    );
  });

  it('lets the label hug its name instead of stretching to the title', () => {
    const taskText = rule(page, '.taskText');
    expect(taskText).toContain('flex-direction: column;');
    expect(taskText).toContain('align-items: flex-start;');
    expect(taskText).not.toContain('stretch');
  });

  it('keeps a long project name inside the column, in the row and in the stacked phone row', () => {
    // min-width lets the column shrink in the row; max-width keeps it inside the phone's stacked
    // row, where the label's nowrap name would otherwise push it (and the page) wider.
    const taskText = rule(page, '.taskText');
    expect(taskText).toContain('min-width: 0;');
    expect(taskText).toContain('max-width: 100%;');
    expect(rule(page, '.task', '(max-width: 639px)')).toBe(
      'flex-direction: column; align-items: flex-start;',
    );
    const label = css('src/components/ProjectLabel.module.css');
    expect(rule(label, '.label')).toContain('max-width: 100%;');
    expect(rule(label, '.label')).toContain('white-space: nowrap;');
    expect(rule(label, '.name')).toContain('text-overflow: ellipsis;');
  });
});
