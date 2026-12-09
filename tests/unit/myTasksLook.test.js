// My tasks' look where review found it off the 1.14 prototype (CONTRACT 29, Screens; Look, phone
// and accessibility; docs/design/my-tasks-prototype.html): the stacked list's round tick is a 44 px
// target at every width (TaskTick's `label.tick`, 36 px from 641 px up for the board's cards, is
// on the same label, so the stacked list's rule must be more specific), and the table's Phase cell
// is the prototype's `td.ph-c.small`, 13 px on 18 px lines, wrapping inside its 112 px column
// ("Requirement gathering" on two lines) where it was cut. Browser checks: the review's
// measurements in a copy.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const MINE = 'src/app/(app)/my-tasks';
const css = (file) => readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of `selector`'s top-level rule (outside any @media or @container). */
function rule(text, selector) {
  const top = text.replace(/@(?:media|container)[^{]*\{(?:[^{}]*\{[^}]*\})*[^{}]*\}/g, '');
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = top.match(new RegExp(`(?:^|[}\\s,])${escaped}\\s*\\{([^}]*)\\}`));
  return found ? found[1].replace(/\s+/g, ' ').trim() : null;
}

/** A selector's specificity as [ids, classes, elements] (enough for these simple selectors). */
function specificity(selector) {
  const ids = (selector.match(/#[\w-]+/g) ?? []).length;
  const classes = (selector.match(/\.[\w-]+/g) ?? []).length;
  const elements = (selector.match(/(?:^|[\s>+~])[a-z][\w-]*/gi) ?? []).length;
  return [ids, classes, elements];
}
const beats = (a, b) => {
  const [x, y] = [specificity(a), specificity(b)];
  const at = x.findIndex((value, index) => value !== y[index]);
  return at >= 0 && x[at] > y[at];
};

describe('the stacked list', () => {
  const stack = css(`${MINE}/MyTasksStack.module.css`);
  const tick = css('src/app/(app)/projects/[id]/_board/TaskTick.module.css');

  it("makes the round tick a 44 px target at every width, over TaskTick's 36 px", () => {
    expect(rule(tick, 'label.tick')).toContain('width: 36px;');
    const own = rule(stack, '.line1 label.stackTick');
    expect(own).toContain('width: 44px;');
    expect(own).toContain('height: 44px;');
    expect(own).toContain('margin: -12px -8px -12px -12px;');
    expect(beats('.line1 label.stackTick', 'label.tick')).toBe(true);
    // A bare class would lose to `label.tick` (one class and one element).
    expect(beats('.stackTick', 'label.tick')).toBe(false);
  });
});

describe("the table's Phase cell", () => {
  const table = css(`${MINE}/MyTasks.module.css`);

  it('is 13 px on 18 px lines and wraps inside its column, never cut', () => {
    const phase = rule(table, '.table .phase');
    expect(phase).toContain('font-size: var(--text-small);');
    expect(phase).toContain('line-height: 18px;');
    expect(phase).toContain('white-space: normal;');
    expect(phase).not.toMatch(/font-size: 14px|text-overflow|nowrap/);
    // More specific than the row's own `.phase` (nowrap, for the card and the stacked list).
    expect(beats('.table .phase', '.phase')).toBe(true);
  });

  it('keeps the 112 px column from 1,120 px', () => {
    expect(table).toMatch(
      /@container mine-panel \(min-width: 1120px\)\s*\{\s*\.table col\.phaseCell\s*\{\s*width: 112px;/,
    );
  });
});
