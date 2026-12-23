// The update pop-up, tab and cover as drawn (CONTRACT 31, Words, Look, Accessibility), rendered
// with react-dom/server: the pop-up in each mode with its words and its buttons in order, the tab
// with its hidden name (and the pause words on a page that refreshes itself), and the cover with
// role="status", no aria-busy, Keep working hidden until the wait and described by the line.
import { describe, expect, it, vi } from 'vitest';

// Dialog draws only in the browser; this stand-in keeps its order: title, description, body, footer.
vi.mock('@/components/Dialog', async () => {
  const { createElement: h } = await import('react');
  return {
    default: ({ open, title, description, children, footer, className }) =>
      open
        ? h('div', { role: 'dialog', 'aria-modal': 'true', className }, [
            h('h2', { key: 't' }, title),
            h('p', { key: 'd', 'data-description': '' }, description),
            h('div', { key: 'b' }, children),
            h('footer', { key: 'f' }, footer),
          ])
        : null,
  };
});
vi.mock('react-dom', async (original) => ({
  ...(await original()),
  createPortal: (children) => children,
}));

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { default: UpdateDialog } = await import('@/components/update/UpdateDialog');
const { default: UpdateTab } = await import('@/components/update/UpdateTab');
const { default: UpdateCover } = await import('@/components/update/UpdateCover');
const { default: UpdateLanding } = await import('@/components/update/UpdateLanding');
const { UPDATE_WORDS: W } = await import('@/components/update/updateWords');

const VERSION = { kind: 'version', version: '1.16', refreshes: false };
const FIX = { kind: 'fix', version: null, refreshes: false };
const DECK = {
  version: '1.16',
  title: "What's new",
  unseen: true,
  slides: [1, 2, 3, 4].map((n) => ({
    id: `s${n}`,
    title: `Slide ${n}`,
    lines: [`Line ${n}a`, `Line ${n}b`],
    picture: { src: `/whats-new/s${n}.png`, alt: `Picture ${n}`, width: 840, height: 480 },
  })),
};

const decode = (markup) =>
  markup
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
const strip = (markup) =>
  decode(markup.replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
/** The footer's buttons' visible names, in order. */
function footerButtons(markup) {
  const footer = markup.slice(markup.indexOf('<footer>'), markup.indexOf('</footer>'));
  return [...footer.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map((m) => strip(m[2]));
}
const popup = (props) =>
  decode(
    renderToStaticMarkup(
      createElement(UpdateDialog, {
        open: true,
        update: VERSION,
        mode: 'ask',
        deck: null,
        slide: 0,
        ...props,
      }),
    ),
  );

describe('UpdateDialog', () => {
  it('asks with the version title, the description, Later then Update now', () => {
    const markup = popup({});
    expect(markup).toContain('role="dialog"');
    expect(strip(markup)).toContain(W.titleVersion('1.16'));
    expect(markup).toContain('data-autofocus=""');
    expect(markup).toContain('tabindex="-1"');
    expect(strip(markup)).toContain(W.description);
    expect(strip(markup)).not.toContain(W.paused);
    expect(footerButtons(markup)).toEqual([W.later, W.updateNow]);
    expect(markup).not.toContain('data-update-body');
  });

  it('says a small fix, with no slides even when a deck is there', () => {
    const markup = popup({ update: FIX, deck: DECK });
    expect(strip(markup)).toContain(W.titleFix);
    expect(markup).not.toContain('Slide 1');
    expect(markup).not.toContain('data-update-body');
  });

  it('adds the pause line on a page that refreshes itself', () => {
    expect(strip(popup({ update: { ...VERSION, refreshes: true } }))).toContain(
      `${W.description} ${W.paused}`.replace(/\s+/g, ' '),
    );
  });

  it("shows the person's slides inline, or the folded row once seen", () => {
    const open = popup({ deck: DECK, slide: 1 });
    expect(open).toContain('data-update-body');
    expect(open).toMatch(/aria-labelledby="[^"]+-label"/);
    expect(strip(open)).toContain(W.slidesLabel);
    expect(open).toContain('Slide 2');
    expect(footerButtons(open)).toEqual([W.later, W.updateNow]);
    const folded = popup({ deck: DECK, folded: true });
    expect(folded).toContain('4 things');
    expect(strip(folded)).toContain("What's new in 1.16");
    expect(folded).not.toContain('Slide 1');
  });

  const NOTICES = [
    ['saving', W.notices.saving, [W.later, W.busySaving]],
    ['upload', W.notices.upload, [W.later, W.busyUpload]],
    ['report-saving', null, [W.later, W.busyReport]],
    ['report-failed', W.notices['report-failed'], [W.later, W.saveAndUpdate]],
    ['report-invalid', W.notices['report-invalid'], [W.later, W.goBackToIt]],
    ['held', W.notices.held, [W.anyway, W.goBackToIt]],
    ['changes', W.notices.changes, [W.anyway, W.goBack]],
    ['typing', [W.typing('Note for your PM'), W.typingLine], [W.anyway, W.goBackToIt]],
  ];

  for (const [mode, words, buttons] of NOTICES) {
    it(`in ${mode}: the notice words and ${buttons.join(', ')}`, () => {
      const markup = popup({ mode, deck: DECK, label: 'Note for your PM' });
      expect(footerButtons(markup)).toEqual(buttons);
      if (!words) return;
      expect(strip(markup)).toContain(W.noticeDescription);
      expect(markup).toContain('id="pu-n"');
      expect(markup).toContain('role="status"');
      expect(strip(markup)).toContain(words[0]);
      expect(strip(markup)).toContain(words[1]);
      expect(markup).not.toContain('Slide 1'); // the notice takes the slides' place
    });
  }

  it('marks busy buttons busy and the notice buttons described by the notice', () => {
    const saving = popup({ mode: 'saving' });
    expect(saving).toContain('aria-busy="true"');
    expect(saving).toContain('aria-disabled="true"');
    const typing = popup({ mode: 'typing', label: null });
    expect(strip(typing)).toContain(W.typing(null));
    expect(typing.match(/aria-describedby="pu-n"/g)).toHaveLength(2);
    expect(typing).toContain('data-update-main=""');
  });

  it('turns a save stuck for 10 s into Update Daybook anyway', () => {
    expect(footerButtons(popup({ mode: 'saving', stuck: true }))).toEqual([W.later, W.anyway]);
  });

  /** The footer's <button> tags, in order. */
  const footerTags = (markup) =>
    [
      ...markup
        .slice(markup.indexOf('<footer>'), markup.indexOf('</footer>'))
        .matchAll(/<button[^>]*>/g),
    ].map((m) => m[0]);

  it('describes every button of a notice by the notice, and none outside one', () => {
    const notices = ['saving', 'upload', 'report-failed', 'report-invalid', 'held', 'changes'];
    for (const mode of [...notices, 'typing']) {
      const tags = footerTags(popup({ mode, label: 'Note for your PM' }));
      expect(tags, mode).toHaveLength(2);
      for (const tag of tags) expect(tag, mode).toContain('aria-describedby="pu-n"');
    }
    const stuck = footerTags(popup({ mode: 'saving', stuck: true }));
    for (const tag of stuck) expect(tag).toContain('aria-describedby="pu-n"');
    for (const mode of ['ask', 'report-saving']) {
      for (const tag of footerTags(popup({ mode }))) expect(tag, mode).not.toContain('describedby');
    }
  });

  it('keeps the main button the one marked main when it is busy or stuck (focus stays on it)', () => {
    for (const props of [{ mode: 'saving' }, { mode: 'saving', stuck: true }, { mode: 'ask' }]) {
      const [, main] = footerTags(popup(props));
      expect(main, props.mode).toContain('data-update-main=""');
    }
    const [, stuck] = footerTags(popup({ mode: 'saving', stuck: true }));
    expect(stuck).not.toContain('aria-busy');
    expect(stuck).not.toContain('aria-disabled');
  });

  it('draws nothing when closed', () => {
    expect(popup({ open: false })).toBe('');
  });
});

describe('UpdateTab', () => {
  const tab = (update) =>
    renderToStaticMarkup(createElement(UpdateTab, { update, onOpen: () => {} }));

  it('is a button named Update ready with the version hidden', () => {
    const markup = tab(VERSION);
    expect(markup).toMatch(/^<button type="button"/);
    expect(strip(markup)).toBe(`${W.tab}${W.tabVersion('1.16')}`);
    expect(markup).toContain(`<span class="visually-hidden">${W.tabVersion('1.16')}</span>`);
    expect(markup).toContain('aria-hidden="true"'); // the icon
    expect(markup).toContain(`aria-label="${W.tab}${W.tabVersion('1.16')}"`);
  });

  it('says a small fix, and the pause on a page that refreshes itself', () => {
    expect(strip(tab(FIX))).toBe('Update ready: a small fix');
    expect(strip(tab({ ...VERSION, refreshes: true })).replace(/&#x27;/g, "'")).toBe(
      "Update ready: Daybook 1.16. This page won't refresh by itself until you update",
    );
  });
});

describe('UpdateLanding', () => {
  it('draws the four cover lines, so CSS shows the one the old page left (U14)', () => {
    const markup = decode(renderToStaticMarkup(createElement(UpdateLanding)));
    expect(markup).toContain('aria-hidden="true"');
    for (const key of ['button', 'anyway', 'saved', 'report']) {
      expect(markup).toContain(`data-line="${key}">${W.coverLines[key]}</span>`);
    }
  });
});

describe('UpdateCover', () => {
  const cover = (state) => {
    vi.stubGlobal('document', {});
    try {
      return renderToStaticMarkup(
        createElement(UpdateCover, {
          state,
          title: W.coverVersion('1.16'),
          line: W.coverLines.button,
          onKeepWorking: () => {},
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  };
  const keepOf = (markup) => markup.match(/<button[^>]*>/)[0];

  it('is a polite status with the title and the line, never aria-busy', () => {
    const markup = cover('departing').replace(/&#x27;/g, "'");
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-live="polite"');
    expect(markup).not.toContain('aria-busy');
    expect(strip(markup)).toContain(W.coverVersion('1.16'));
    expect(markup).toContain(`id="uc-line">${W.coverLines.button}</p>`);
  });

  it('keeps Keep working hidden and out of the tab order until the server takes long', () => {
    const departing = keepOf(cover('departing'));
    expect(departing).toContain('tabindex="-1"');
    expect(departing).toContain('aria-hidden="true"');
    expect(departing).toContain('aria-describedby="uc-line"');
    for (const state of ['waiting', 'offline']) {
      const markup = cover(state).replace(/&#x27;/g, "'");
      const keep = keepOf(markup);
      expect(keep).toContain('tabindex="0"');
      expect(keep).not.toContain('aria-hidden');
      expect(keep).toContain('aria-describedby="uc-line"');
      expect(markup).toContain(`data-state="${state}"`);
      expect(strip(markup)).toContain(state === 'waiting' ? W.coverRestarting : W.coverOffline);
      expect(strip(markup)).toContain(W.keepWorking);
    }
  });
});
