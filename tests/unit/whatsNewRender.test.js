// What's new as drawn (CONTRACT 31, W7, Look, Accessibility), rendered with react-dom/server:
// WhatsNewSlides shows the picture with its size and alt, the title and both lines, the dots and
// "N of M" hidden from screen readers and only for more than one slide, the live stage, and the
// two layouts (`inline` in the update pop-up, `footer` in the first-open window); the last slide's
// Next becomes Done (the same button) and Skip goes; WhatsNewFolded counts "1 thing" or "4 things"
// with See it or See them. The first-open window draws nothing before it has a deck.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WHATS_NEW } from '@/config/whatsNew';
import { factsOf, slidesFor } from '@/modules/whatsNew/rules';
import WhatsNewFolded, { thingsText } from '@/components/whatsNew/WhatsNewFolded';
import WhatsNewSlides, { SLIDES_LABEL } from '@/components/whatsNew/WhatsNewSlides';
import WhatsNewWindow from '@/components/whatsNew/WhatsNewWindow';

const SLIDES = slidesFor({
  entries: WHATS_NEW,
  versions: ['1.15'],
  facts: factsOf({ role: 'employee', tracksAttendance: true }, 'hr'),
});

const html = (props) =>
  renderToStaticMarkup(
    createElement(WhatsNewSlides, { slides: SLIDES, index: 0, onIndex: () => {}, ...props }),
  );
/** The buttons' visible names, in order. */
const buttonsOf = (markup) =>
  [...markup.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
const count = (markup, text) => markup.split(text).length - 1;
/** The text of the first element with this attribute, tags removed. */
const textOf = (markup, marker) => {
  const at = markup.indexOf(marker);
  if (at < 0) return null;
  const end = markup.indexOf('</', at);
  return markup.slice(markup.indexOf('>', at) + 1, end).replace(/<[^>]+>/g, '');
};

describe('WhatsNewSlides', () => {
  it('has the 4 slides of an employee who tracks', () => {
    expect(SLIDES.map((slide) => slide.id)).toEqual([
      'ask-leave',
      'sick-today',
      'missed-report',
      'due-today',
    ]);
  });

  it('draws the picture with its size and alt, the title and both lines', () => {
    const markup = html({ controls: 'inline', index: 1 });
    const slide = SLIDES[1];
    expect(markup).toContain(`src="${slide.picture.src}"`);
    expect(markup).toContain(`alt="${slide.picture.alt}"`);
    expect(markup).toContain('width="840"');
    expect(markup).toContain('height="480"');
    expect(markup).toContain('loading="eager"');
    expect(markup).toContain(`>${slide.title}</h3>`);
    expect(markup).toContain(`>${slide.lines[0]}</p>`);
    expect(markup).toContain(`>${slide.lines[1]}</p>`);
    // One picture only: the next one is fetched by script once the slides show (W7).
    expect(count(markup, '<img')).toBe(1);
  });

  it('keeps every slide words in the box, hidden, so its height is the tallest', () => {
    const markup = html({ controls: 'inline' });
    for (const slide of SLIDES) expect(markup).toContain(`>${slide.title}</h3>`);
    expect(count(markup, '<h3')).toBe(SLIDES.length + 1);
    expect(count(markup, 'aria-hidden="true"><h3')).toBe(SLIDES.length);
  });

  it('reads "Slide N of M." in the live stage and hides the dots and the count', () => {
    const markup = html({ controls: 'inline', index: 2 });
    expect(markup).toMatch(
      /aria-live="polite"><span class="visually-hidden">Slide 3 of 4\. <\/span>/,
    );
    expect(markup).toMatch(/<span class="[^"]*" aria-hidden="true">3 of 4<\/span>/);
    expect(markup).toMatch(
      /<span class="[^"]*" aria-hidden="true">(<span class="[^"]*"><\/span>){4}<\/span>/,
    );
  });

  it('inline: the label names the group, Skip and Next on the right', () => {
    const markup = html({ controls: 'inline' });
    expect(markup).toMatch(/role="group" aria-labelledby="([^"]+)"/);
    const id = markup.match(/aria-labelledby="([^"]+)"/)[1];
    expect(markup).toContain(`id="${id}">${SLIDES_LABEL.replace("'", '&#x27;')}</p>`);
    expect(SLIDES_LABEL).toBe("What's new for you");
    const buttons = buttonsOf(markup);
    expect(buttons).toEqual(['Skip', 'Next']);
  });

  it('inline, last slide: Done only', () => {
    const markup = html({ controls: 'inline', index: 3 });
    const buttons = buttonsOf(markup);
    expect(buttons).toEqual(['Done']);
    expect(markup).toContain('>4 of 4</span>');
  });

  it('footer: no label and no buttons, the dots and the count under the text', () => {
    const markup = html({ controls: 'footer', textId: 'words' });
    expect(markup).not.toContain(SLIDES_LABEL.replace("'", '&#x27;'));
    expect(markup).not.toContain('role="group"');
    expect(markup).not.toContain('<button');
    expect(markup).toContain('>1 of 4</span>');
    expect(textOf(markup, 'id="words"')).toBe(SLIDES[0].title);
  });

  it('one slide: no dots, no count, no "Slide 1 of 1."', () => {
    for (const controls of ['inline', 'footer']) {
      const markup = html({ controls, slides: SLIDES.slice(3) });
      expect(markup).not.toContain(' of 1');
      expect(markup).not.toContain('Slide 1');
      expect(markup).toContain(`>${SLIDES[3].title}</h3>`);
    }
    const inline = html({ controls: 'inline', slides: SLIDES.slice(3) });
    expect(buttonsOf(inline)).toEqual(['Done']);
  });

  it('draws nothing without slides', () => {
    expect(html({ controls: 'inline', slides: [] })).toBe('');
  });
});

describe('WhatsNewFolded', () => {
  const folded = (slides) =>
    renderToStaticMarkup(
      createElement(WhatsNewFolded, { version: '1.15', slides, onOpen: () => {} }),
    );

  it('counts the things and opens them with See them', () => {
    const markup = folded(SLIDES);
    expect(markup).toContain('>What&#x27;s new in 1.15</p>');
    expect(markup).toContain('>4 things for you</p>');
    expect(markup).toContain(
      'See them<span class="visually-hidden">: what&#x27;s new in 1.15</span></span></button>',
    );
    expect(markup).toContain('aria-label="See them: what&#x27;s new in 1.15"');
    expect(markup).toContain(`src="${SLIDES[0].picture.src}"`);
    expect(markup).toContain('alt=""');
  });

  it('says "1 thing for you" and See it for one', () => {
    const markup = folded(SLIDES.slice(0, 1));
    expect(markup).toContain('>1 thing for you</p>');
    expect(markup).toContain('See it<span class="visually-hidden">');
    expect(markup).toContain('aria-label="See it: what&#x27;s new in 1.15"');
    expect(thingsText(2)).toBe('2 things for you');
    expect(folded([])).toBe('');
  });
});

describe('WhatsNewWindow', () => {
  it('draws nothing until it has a deck to show', () => {
    const markup = renderToStaticMarkup(
      createElement(WhatsNewWindow, { userId: 7, version: '1.15', seen: '' }),
    );
    expect(markup).toBe('');
  });
});
