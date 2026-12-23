// The browser side of What's new (CONTRACT 31, W4 to W6): fetch the person's deck, save "seen" on
// the server and in this browser, open the first-open window on purpose, and hear when another tab
// saved "seen". Plain fetch, never apiFetch, so these answers never count as a sign of a new build.
// The answer is read loosely (Between versions): unknown fields and lines past the second are
// ignored, and a slide that doesn't look like one is left out.
import { compareVersions, isVersion } from '@/lib/versions';

const PICTURE = /^\/whats-new\/\d{1,2}\.\d{2}\/[a-z-]+\.webp$/;
const OPEN_EVENT = 'daybook:whats-new-open';

/** localStorage['daybook:whats-new-seen:<userId>'] (a contract between versions). */
export const seenKey = (userId) => `daybook:whats-new-seen:${userId}`;

const text = (value) => (typeof value === 'string' ? value : null);

/** One slide of the answer, or null when it isn't one. */
function toSlide(raw) {
  const picture = raw?.picture;
  const lines = Array.isArray(raw?.lines) ? raw.lines.slice(0, 2).map(text) : [];
  if (!text(raw?.id) || !text(raw?.title) || lines.length < 2 || lines.includes(null)) return null;
  if (!text(picture?.src) || !PICTURE.test(picture.src) || !text(picture.alt)) return null;
  return {
    id: raw.id,
    title: raw.title,
    lines,
    picture: { src: picture.src, alt: picture.alt, width: 840, height: 480 },
  };
}

/**
 * The GET /api/whats-new answer's `data` as the slides use it, or null when it isn't one.
 * @param {unknown} data
 * @returns {{ version: string, title: string, unseen: boolean, slides: object[] } | null}
 */
export function toDeck(data) {
  if (!data || typeof data !== 'object') return null;
  if (!isVersion(data.version) || !text(data.title)) return null;
  const slides = (Array.isArray(data.slides) ? data.slides : []).map(toSlide).filter(Boolean);
  return {
    version: data.version,
    title: data.title,
    unseen: data.unseen === true,
    slides: slides.slice(0, 6),
  };
}

/**
 * @returns {Promise<{ version: string, title: string, unseen: boolean, slides: object[] } | null>}
 *  null on any failure or after timeoutMs
 */
export async function fetchWhatsNew({ timeoutMs = 3000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch('/api/whats-new', {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return toDeck((await response.json())?.data);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function storage() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null; // storage blocked
  }
}

/** @returns {string} the local key or '' */
export function seenHere(userId) {
  try {
    const value = storage()?.getItem(seenKey(userId)) ?? '';
    return isVersion(value) ? value : '';
  } catch {
    return '';
  }
}

const higher = (a, b) => (compareVersions(a, b) > 0 ? a : b);

/** W5: the higher of the server's value and this browser's key. */
export function seenValue(userId, serverSeen) {
  return higher(seenHere(userId), isVersion(serverSeen) ? serverSeen : '');
}

/**
 * W4: saves "seen" in this browser at once (other tabs hear the storage event), then on the
 * server. Never throws: a failed save keeps the local key, so this browser stays quiet, and the
 * window tries once more on the next page load.
 * @returns {Promise<boolean>} whether the server saved it
 */
export async function markWhatsNewSeen({ userId, version }) {
  if (!isVersion(version)) return false;
  try {
    const store = storage();
    if (store && higher(version, seenHere(userId)) === version) {
      store.setItem(seenKey(userId), version);
    }
  } catch {
    // storage full or blocked: the server still keeps it
  }
  try {
    const response = await fetch('/api/whats-new/seen', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version }),
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** W6, U14's "See what's new": opens the first-open window at that slide. */
export function openWhatsNew({ slide = 0 } = {}) {
  if (typeof window === 'undefined') return;
  const index = Number.isInteger(slide) && slide > 0 ? slide : 0;
  window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { slide: index } }));
}

/** WhatsNewWindow listens. @returns {() => void} unsubscribe */
export function onOpenWhatsNew(listener) {
  if (typeof window === 'undefined') return () => {};
  const handle = (event) => listener({ slide: event.detail?.slide ?? 0 });
  window.addEventListener(OPEN_EVENT, handle);
  return () => window.removeEventListener(OPEN_EVENT, handle);
}

/** The `storage` event of the local key. @returns {() => void} unsubscribe */
export function onSeenElsewhere(userId, listener) {
  if (typeof window === 'undefined') return () => {};
  const key = seenKey(userId);
  const handle = (event) => {
    if (event.key === key && isVersion(event.newValue)) listener(event.newValue);
  };
  window.addEventListener('storage', handle);
  return () => window.removeEventListener('storage', handle);
}
