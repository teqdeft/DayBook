'use client';
// The first-open window (CONTRACT 31, W6, Look): "What's new in Daybook X" once per person per
// version, the first time they open Daybook after an update (useFirstOpen), or on purpose
// (openWhatsNew: the landing toast's "See what's new", the test hook). The slides with their dots
// and count; Skip (left) and Next in the footer, Done on the last slide. Skip, Done, X and Escape
// save "seen" (W4); "seen" in another tab closes it. Described by the current slide's words. Its
// buttons ignore presses for 600 ms after it opens; closed with nothing focused before it, focus
// goes to #main.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import { useFirstOpen } from './useFirstOpen';
import { ARM_MS, useArmed } from './useSlides';
import WhatsNewSlides from './WhatsNewSlides';
import { fetchWhatsNew, markWhatsNewSeen, onOpenWhatsNew, onSeenElsewhere } from './whatsNewClient';
import styles from './WhatsNewWindow.module.css';

const CLOSED = { open: false, deck: null, index: 0 };

/** The window's state: open with a deck at a slide, or closed (the deck kept for the exit). */
function useWindowState(userId) {
  const [state, setState] = useState(CLOSED);
  const current = useRef(state);
  useEffect(() => {
    current.current = state;
  }, [state]);
  const show = useCallback((deck, slide) => {
    const index = Math.max(0, Math.min(deck.slides.length - 1, slide));
    const next = { open: true, deck, index };
    current.current = next;
    setState(next);
  }, []);
  const close = useCallback(
    ({ seen }) => {
      const { open, deck } = current.current;
      if (!open) return;
      if (seen) markWhatsNewSeen({ userId, version: deck.version });
      current.current = { ...current.current, open: false };
      setState((now) => ({ ...now, open: false }));
    },
    [userId],
  );
  const setIndex = useCallback((index) => setState((now) => ({ ...now, index })), []);
  return { state, show, close, setIndex };
}

/** Opens on purpose (openWhatsNew), stopping the automatic attempt; closes on "seen" elsewhere. */
function useOpeners({ userId, show, close, running }) {
  useEffect(
    () =>
      onOpenWhatsNew(async ({ slide }) => {
        running.current?.abort();
        const deck = await fetchWhatsNew();
        if (!deck) return;
        if (deck.slides.length > 0) show(deck, slide);
        else if (deck.unseen) markWhatsNewSeen({ userId, version: deck.version });
      }),
    [userId, show, running],
  );
  useEffect(() => onSeenElsewhere(userId, () => close({ seen: false })), [userId, close]);
}

/** Described by the current slide's words (Dialog's description slot stays empty), and #main
 *  takes focus when nothing had it before the window. */
function useWindowFocus({ open, textId }) {
  const panel = useRef(null);
  useEffect(() => {
    if (open) {
      panel.current = document.getElementById(textId)?.closest('[role="dialog"]') ?? null;
      panel.current?.setAttribute('aria-describedby', textId);
      return;
    }
    if (!panel.current) return;
    // The Dialog gave focus back to what had it; with nothing before, it is still in the fading
    // window (or on the page's body).
    const active = document.activeElement;
    if (!active || active === document.body || panel.current.contains(active)) {
      document.getElementById('main')?.focus({ preventScroll: true });
    }
    panel.current = null;
  }, [open, textId]);
}

function Footer({ last, armed, onSkip, onNext, onDone }) {
  return (
    <>
      {last ? null : (
        <Button key="skip" variant="secondary" className={styles.skip} onClick={armed(onSkip)}>
          Skip
        </Button>
      )}
      <Button key="go" className={styles.next} onClick={armed(last ? onDone : onNext)}>
        {last ? 'Done' : 'Next'}
      </Button>
    </>
  );
}

/**
 * @param {{ userId: number, version: string, seen: string }} props  `version` is APP_VERSION,
 *   `seen` the person's `whatsNewSeen` preference ('' or a version).
 */
export default function WhatsNewWindow({ userId, version, seen }) {
  const { state, show, close, setIndex } = useWindowState(userId);
  const running = useFirstOpen({ userId, version, seen, show });
  useOpeners({ userId, show, close, running });
  const textId = `${useId()}-words`;
  useWindowFocus({ open: state.open, textId });
  const slidesRef = useRef(null);
  const armed = useArmed(ARM_MS, state.open);
  if (!state.deck) return null;
  const { deck, index, open } = state;
  const seenAndClose = () => close({ seen: true });
  return (
    <Dialog
      open={open}
      onClose={seenAndClose}
      className={styles.window}
      title={
        <span className={styles.titleText} tabIndex={-1} data-autofocus>
          {deck.title}
        </span>
      }
      footer={
        <Footer
          last={index >= deck.slides.length - 1}
          armed={armed}
          onSkip={seenAndClose}
          onNext={() => slidesRef.current?.step(1)}
          onDone={seenAndClose}
        />
      }
    >
      <WhatsNewSlides
        ref={slidesRef}
        slides={deck.slides}
        index={index}
        onIndex={setIndex}
        controls="footer"
        textId={textId}
      />
    </Dialog>
  );
}
