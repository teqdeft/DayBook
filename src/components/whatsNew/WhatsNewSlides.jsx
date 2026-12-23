'use client';
// What's new slides (CONTRACT 31, W7, Look): a picture, a title and two lines per slide, dots and
// "N of M" when there are several. `controls="inline"` (the update pop-up): a head row with the
// label and the count, Skip and Next in the row under the text (the last slide: Done only).
// `controls="footer"` (the first-open window): the dots and the count under the text; the window
// draws Skip, Next and Done in its footer. The stage is the live region: a change reads "Slide N of
// M.", the new title and lines. The text box keeps the tallest slide's height (every slide's text
// sits hidden in the same grid cell), so the buttons never jump.
import { useId, useImperativeHandle, useRef } from 'react';
import Button from '@/components/Button';
import { useArmed, useArrowKeys, usePrefetch, useSlideSteps, useSwipe } from './useSlides';
import styles from './WhatsNewSlides.module.css';

export const SLIDES_LABEL = "What's new for you";

function SlideWords({ slide, id, hidden = false }) {
  return (
    <div
      id={id}
      className={hidden ? styles.sizer : styles.words}
      aria-hidden={hidden ? 'true' : undefined}
    >
      <h3 className={styles.title}>{slide.title}</h3>
      <p className={styles.line}>{slide.lines[0]}</p>
      <p className={styles.line}>{slide.lines[1]}</p>
    </div>
  );
}

/** The picture, the words and (hidden) every slide's words, which keep the box's height. */
function Stage({ slides, index, contentRef, textId, swipe }) {
  const slide = slides[index];
  const { picture } = slide;
  return (
    <div className={styles.stage} aria-live="polite">
      {slides.length > 1 ? (
        <span className="visually-hidden">{`Slide ${index + 1} of ${slides.length}. `}</span>
      ) : null}
      <div ref={contentRef} className={styles.content}>
        <figure className={styles.picture} {...swipe}>
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed 840 by 480 webp files; next/image is not used here (CONTRACT 31) */}
          <img
            src={picture.src}
            alt={picture.alt}
            width={picture.width}
            height={picture.height}
            loading="eager"
            decoding="async"
            draggable={false}
          />
        </figure>
        <div className={styles.textBox}>
          <SlideWords slide={slide} id={textId} />
          {slides.map((item) => (
            <SlideWords key={item.id} slide={item} hidden />
          ))}
        </div>
      </div>
    </div>
  );
}

function Dots({ count, index }) {
  if (count < 2) return <span />;
  return (
    <span className={styles.dots} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={i === index ? `${styles.dot} ${styles.dotOn}` : styles.dot} />
      ))}
    </span>
  );
}

const countText = (index, count) => `${index + 1} of ${count}`;

/** Skip and Next (Done on the last slide, the same button, so it keeps focus). */
function InlineButtons({ last, armed, onSkip, onNext, onDone }) {
  return (
    <span className={styles.buttons}>
      {last ? null : (
        <Button key="skip" variant="text" className={styles.skip} onClick={armed(onSkip)}>
          Skip
        </Button>
      )}
      <Button
        key="go"
        variant="secondary"
        size="compact"
        className={styles.go}
        onClick={armed(last ? onDone : onNext)}
        data-wn-go=""
      >
        {last ? 'Done' : 'Next'}
      </Button>
    </span>
  );
}

/** The inline head row: the label and "N of M". */
function SlidesHead({ label, labelId, at, count }) {
  return (
    <div className={styles.head}>
      <p className={styles.label} id={labelId}>
        {label}
      </p>
      {count > 1 ? (
        <span className={styles.count} aria-hidden="true">
          {countText(at, count)}
        </span>
      ) : null}
    </div>
  );
}

/** The row under the text: the dots, then the inline buttons or (the window) "N of M". */
function SlidesNav({ inline, at, count, armed, step, onSkip, onDone }) {
  return (
    <div className={styles.nav}>
      <Dots count={count} index={at} />
      {inline ? (
        <InlineButtons
          last={at === count - 1}
          armed={armed}
          onSkip={onSkip}
          onNext={() => step(1)}
          onDone={onDone}
        />
      ) : (
        <span className={styles.count} aria-hidden="true">
          {countText(at, count)}
        </span>
      )}
    </div>
  );
}

/**
 * @param {{ slides: Array<{ id: string, title: string, lines: [string, string],
 *   picture: { src: string, alt: string, width: number, height: number } }>, index: number,
 *   onIndex: (index: number) => void, controls: 'inline' | 'footer', onSkip?: () => void,
 *   onDone?: () => void, label?: string, textId?: string, ref?: object }} props  `textId`: the id
 *   of the current slide's words (the first-open window is described by them); `ref` gets
 *   `{ step(dir) }` for the window's footer buttons
 */
export default function WhatsNewSlides({
  slides,
  index,
  onIndex,
  controls,
  onSkip,
  onDone,
  label = SLIDES_LABEL,
  textId,
  ref,
}) {
  const rootRef = useRef(null);
  const contentRef = useRef(null);
  const ownId = useId();
  const labelId = `${ownId}-label`;
  const count = slides?.length ?? 0;
  const at = Math.max(0, Math.min(count - 1, index));
  const step = useSlideSteps({ index: at, count, onIndex, contentRef });
  const swipe = useSwipe(step);
  const armed = useArmed();
  useArrowKeys({ rootRef, step });
  useImperativeHandle(ref, () => ({ step }), [step]);
  usePrefetch(slides?.[at + 1]?.picture.src ?? null);
  if (count === 0) return null;
  const inline = controls === 'inline';
  return (
    <div
      ref={rootRef}
      className={styles.slides}
      role={inline ? 'group' : undefined}
      aria-labelledby={inline ? labelId : undefined}
    >
      {inline ? <SlidesHead label={label} labelId={labelId} at={at} count={count} /> : null}
      <Stage
        slides={slides}
        index={at}
        contentRef={contentRef}
        textId={textId ?? `${ownId}-text`}
        swipe={swipe}
      />
      {inline || count > 1 ? (
        <SlidesNav {...{ inline, at, count, armed, step, onSkip, onDone }} />
      ) : null}
    </div>
  );
}
