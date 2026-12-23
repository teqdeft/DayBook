'use client';
// The Update ready pop-up (CONTRACT 31, U6 to U10, Look, Accessibility): the Dialog, hung from a
// fixed top line, with What's new for a new version (open slides or the folded row) and Later and
// Update now; a notice takes the slides' place when something isn't saved yet (U10). Its buttons
// (not the X) ignore presses for 600 ms after it opens and after a notice comes. Focus goes to the
// title on open and to the notice's main button when one comes; the window is described by the
// notice then.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { TriangleAlert, Upload } from 'lucide-react';
import BusyButton from '@/app/(app)/projects/[id]/BusyButton';
import Button from '@/components/Button';
import Dialog from '@/components/Dialog';
import WhatsNewFolded from '@/components/whatsNew/WhatsNewFolded';
import WhatsNewSlides from '@/components/whatsNew/WhatsNewSlides';
import { crossfade } from '@/lib/motion/animate';
import { UPDATE_WORDS as W } from './updateWords';
import styles from './UpdateDialog.module.css';

export const ARM_MS = 600;
export const NOTICE_ID = 'pu-n';
const NOTICE_MODES = new Set([
  'saving',
  'upload',
  'report-failed',
  'report-invalid',
  'held',
  'changes',
  'typing',
]);
const BUSY = { saving: W.busySaving, upload: W.busyUpload, 'report-saving': W.busyReport };
const noticed = { 'aria-describedby': NOTICE_ID };

export const isNotice = (mode) => NOTICE_MODES.has(mode);

/** The pop-up's title by kind (Words). */
export const popupTitle = (update) =>
  update?.kind === 'version' && update.version ? W.titleVersion(update.version) : W.titleFix;

/** The bold line and the second line of a notice. */
export function noticeWords(mode, label) {
  return mode === 'typing' ? [W.typing(label), W.typingLine] : W.notices[mode];
}

function Notice({ mode, label }) {
  const info = mode === 'saving' || mode === 'upload';
  const Icon = info ? Upload : TriangleAlert;
  const [bold, line] = noticeWords(mode, label);
  return (
    <div
      className={info ? `${styles.notice} ${styles.info}` : styles.notice}
      id={NOTICE_ID}
      role="status"
    >
      <Icon className={styles.noticeIcon} size={18} strokeWidth={1.8} aria-hidden="true" />
      <div>
        <p className={styles.noticeBold}>{bold}</p>
        <p className={styles.noticeLine}>{line}</p>
      </div>
    </div>
  );
}

/**
 * The buttons of each mode, in their order (Words): [secondary, primary]. The main one is always
 * the same BusyButton, so the button that has focus stays in the page when it turns busy or a
 * stuck save makes it Update Daybook anyway; in a notice every button is described by it.
 */
function Footer({ mode, stuck, armed, actions }) {
  const described = isNotice(mode) ? noticed : null;
  const later = (
    <Button key="later" variant="secondary" onClick={armed(actions.onLater)} {...described}>
      {W.later}
    </Button>
  );
  const anyway = (
    <Button key="anyway" variant="secondary" onClick={armed(actions.onAnyway)} {...noticed}>
      {W.anyway}
    </Button>
  );
  const main = (label, onClick, extra = null) => (
    <BusyButton
      key="main"
      busy={false}
      onClick={armed(onClick)}
      data-update-main=""
      {...extra}
      {...described}
    >
      {label}
    </BusyButton>
  );
  const busy = { busy: true, onClick: () => {} };
  if (mode === 'saving' && stuck) {
    return [later, main(W.anyway, actions.onAnyway, { variant: 'secondary' })];
  }
  if (BUSY[mode]) return [later, main(BUSY[mode], null, busy)];
  if (mode === 'report-failed') return [later, main(W.saveAndUpdate, actions.onTryAgain)];
  if (mode === 'report-invalid') return [later, main(W.goBackToIt, actions.onGoBack)];
  if (mode === 'held' || mode === 'typing') return [anyway, main(W.goBackToIt, actions.onGoBack)];
  if (mode === 'changes') return [anyway, main(W.goBack, actions.onGoBack)];
  return [later, main(W.updateNow, actions.onUpdate)];
}

/** Presses count only 600 ms after the window opens or its mode changes (U6). */
function useArming(open, mode) {
  const since = useRef(Infinity);
  useEffect(() => {
    since.current = open ? performance.now() : Infinity;
  }, [open, mode]);
  return (handler) =>
    (...args) => {
      if (performance.now() - since.current < ARM_MS) return;
      handler?.(...args);
    };
}

/** On a notice: focus to its main button, and the window described by the notice. */
function useNoticeFocus(open, mode) {
  useEffect(() => {
    const notice = open && isNotice(mode) ? document.getElementById(NOTICE_ID) : null;
    const panel = notice?.closest('[role="dialog"]');
    if (!panel) return undefined;
    const before = panel.getAttribute('aria-describedby');
    panel.setAttribute('aria-describedby', NOTICE_ID);
    panel.querySelector('[data-update-main]')?.focus();
    return () => {
      if (before) panel.setAttribute('aria-describedby', before);
      else panel.removeAttribute('aria-describedby');
    };
  }, [open, mode]);
}

/**
 * Skip, Done, See them or "seen" in another tab swap the slides and the folded row while the
 * pop-up is open: focus, lost with the button that had it, goes to See them or to the slides'
 * Next (the binding prototype's redraw). Focus somewhere else stays.
 */
function useFoldFocus(bodyRef, open, folded) {
  const before = useRef({ open, folded });
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { open, folded };
    if (!open || !was.open || was.folded === folded) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const target = folded ? '[data-wn-open]' : '[data-wn-go]';
    bodyRef.current?.querySelector(target)?.focus({ preventScroll: true });
  }, [bodyRef, open, folded]);
}

/** A new version with slides for this person (U5, U7): a fix, a failed fetch or none, no body. */
export const hasSlides = (update, deck) => update?.kind === 'version' && deck?.slides?.length > 0;

/** The open slides or the folded row; Skip, Done and See them cross-fade the body (Motion). */
function Slides({ update, deck, folded, slide, onSlide, onSeen, onUnfold, bodyRef }) {
  const fold = () =>
    crossfade(
      () => bodyRef.current,
      () => onSeen?.(),
    );
  const unfold = () =>
    crossfade(
      () => bodyRef.current,
      () => onUnfold?.(),
    );
  if (folded) {
    return (
      <WhatsNewFolded
        version={update.version ?? deck.version}
        slides={deck.slides}
        onOpen={unfold}
      />
    );
  }
  return (
    <WhatsNewSlides
      slides={deck.slides}
      index={slide}
      onIndex={onSlide}
      controls="inline"
      label={W.slidesLabel}
      onSkip={fold}
      onDone={fold}
    />
  );
}

/**
 * @param {{ open: boolean, update: { kind: 'version' | 'fix' | null, version: string | null,
 *   refreshes?: boolean }, mode: string, deck: object | null, slide: number,
 *   onSlide: (index: number) => void, onLater: () => void, onUpdate: () => void,
 *   onAnyway: () => void, onGoBack: () => void, onTryAgain: () => void, onSeen: () => void,
 *   folded?: boolean, onUnfold?: () => void, label?: string | null, stuck?: boolean }} props
 *   `folded`: the slides folded into one row (seen); `label`: the typed field's label;
 *   `stuck`: a save still on its way after 10 s (its busy button becomes Update Daybook anyway)
 */
export default function UpdateDialog(props) {
  const { open, update, mode, deck, slide, onSlide, onSeen, onUnfold } = props;
  const bodyRef = useRef(null);
  const armed = useArming(open, mode);
  useNoticeFocus(open, mode);
  useFoldFocus(bodyRef, open, Boolean(props.folded));
  const notice = isNotice(mode);
  const description = notice ? (
    W.noticeDescription
  ) : (
    <>
      {W.description}
      {update?.refreshes ? <span className={styles.second}> {W.paused}</span> : null}
    </>
  );
  return (
    <Dialog
      open={open}
      onClose={props.onLater}
      className={styles.popup}
      title={
        <span className={styles.titleText} tabIndex={-1} data-autofocus="">
          {popupTitle(update)}
        </span>
      }
      description={description}
      footer={<Footer mode={mode} stuck={props.stuck} armed={armed} actions={props} />}
    >
      {notice || hasSlides(update, deck) ? (
        <div ref={bodyRef} data-update-body="">
          {notice ? (
            <Notice mode={mode} label={props.label} />
          ) : (
            <Slides
              update={update}
              deck={deck}
              folded={props.folded}
              slide={slide}
              onSlide={onSlide}
              onSeen={onSeen}
              onUnfold={onUnfold}
              bodyRef={bodyRef}
            />
          )}
        </div>
      ) : null}
    </Dialog>
  );
}
