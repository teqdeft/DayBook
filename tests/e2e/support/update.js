// Helpers for update-popup.spec.js (CONTRACT 31, UP): the test hook's simulate (U19), called in
// both pages around each reload, the update's words from the app's own file, a person's "seen"
// What's new put back at '', a check-in of today taken away (so Note for your PM shows) and a
// to-do line added through the API, both before the update is simulated.
import { expect } from './fixtures.js';
import { projectIdByName, removeCheckInToday } from './demoData.js';

export { UPDATE_WORDS as W } from '../../../src/components/update/updateWords.js';

/** The simulated new build and its version label (above APP_VERSION 1.16, so slides). */
export const NEXT = { build: 'e2e-next', version: '1.17' };
/**
 * Simran's slides with "seen" at '' (CONTRACT 33, What's new 1.16): 1.16's two (My leave) and
 * 1.15's four, newest first, at most six.
 */
export const SLIDES = 6;
/** The window's buttons ignore presses for 600 ms after it opens (U6), plus a little. */
export const ARMED_MS = 700;

/**
 * `window.__daybookUpdate.simulate(options)` once the page's engine has installed the hook.
 * @param {import('@playwright/test').Page} page
 * @param {{ build?: string, version?: string, ready?: 'now' | 'never' }} [options]
 */
export async function simulate(page, options = {}) {
  await page.waitForFunction(() => typeof window.__daybookUpdate?.simulate === 'function');
  await page.evaluate((input) => window.__daybookUpdate.simulate(input), { ...NEXT, ...options });
}

/** The engine's state (U19): `{ pending, build, version, kind, later, popup, mode, cover, tab }`. */
export const updateState = (page) => page.evaluate(() => window.__daybookUpdate?.state() ?? null);

/**
 * Puts the person's `whatsNewSeen` back at '' (the default) through the page's browser context,
 * before the page opens: the engine reads it from the page's first render.
 * @param {import('@playwright/test').Page} page
 * @param {string} baseURL
 */
export async function resetSeen(page, baseURL) {
  const response = await page.request.patch('/api/me/preferences', {
    data: { whatsNewSeen: '' },
    headers: { Origin: new URL(baseURL).origin },
  });
  expect(response.status()).toBe(200);
}

/** Takes away the person's check-in of today, if they have one, so Today shows Check in. */
export async function notCheckedIn(email) {
  try {
    await removeCheckInToday(email);
  } catch (error) {
    if (!/has no check-in today/.test(error.message)) throw error;
  }
}

/**
 * Adds a line to the person's to-do of today on a project, through the API from the page (plain
 * fetch, so the update store never hears of it).
 * @returns {Promise<void>}
 */
export async function addTodoLine(page, projectName, title) {
  const projectId = await projectIdByName(projectName);
  const status = await page.evaluate(
    async (body) => {
      const response = await fetch('/api/me/todo/lines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return response.status;
    },
    { projectId, title },
  );
  expect(status).toBeLessThan(300);
}

/** The pop-up, by its title. */
export const popupOf = (page, version = NEXT.version) =>
  page.getByRole('dialog', { name: `Daybook ${version} is ready` });

/** The tab after Later. */
export const tabOf = (page, version = NEXT.version) =>
  page.getByRole('button', { name: `Update ready: Daybook ${version}` });

/** The cover while Daybook updates. */
export const coverOf = (page) => page.locator('[data-update-cover]');

/**
 * Waits for the pop-up to open by itself at a calm moment, and for its buttons to take presses.
 * @returns {Promise<import('@playwright/test').Locator>}
 */
export async function popupOpens(page, version = NEXT.version) {
  const popup = popupOf(page, version);
  await expect(popup).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(ARMED_MS);
  return popup;
}

/**
 * Starts waiting for the reload Update now ends with; `landed()` then waits for the new page's
 * hook and simulates again, so the landing's `to` is this page's own build.
 * @returns {{ landed: (options?: object) => Promise<void> }}
 */
export function expectReload(page) {
  const loaded = page.waitForEvent('load', { timeout: 30_000 });
  return {
    async landed(options = {}) {
      await loaded;
      await simulate(page, options);
    },
  };
}

/** Whether any loading skeleton is on screen. */
export const skeletonShows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[class*="skeleton"]')].some((element) => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && getComputedStyle(element).visibility !== 'hidden';
    }),
  );
