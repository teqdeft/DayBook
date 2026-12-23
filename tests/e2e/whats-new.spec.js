// CONTRACT 31, What's new (W2 to W7): the first-open window, opened through the test hook (U19's
// `showWhatsNew()`; it never opens by itself in an automated browser). An employee who tracks gets
// their four slides once: Next three times, Done, and "seen" is stored on the server, so a reload
// shows nothing. A PM gets the PM slides, Daily reports first, and no leave slide. On a phone the
// window is a bottom sheet and a swipe left on the picture moves to the next slide.
//
// Each test starts with the person's `whatsNewSeen` back at '' (My settings' own route, from the
// page) and a browser of its own (no local key). Every /api/ai/** request is answered in the
// browser.
import { PEOPLE, expect, open, problemsOf, signIn, test } from './support/fixtures.js';
import { stubAi } from './support/projectPlan.js';

const TITLE = "What's new in Daybook 1.15";
const ARMED_MS = 700; // the window's buttons ignore presses for 600 ms after it opens

/** The person's `whatsNewSeen`, read through GET /api/me/preferences from the page. */
const seenOf = (page) =>
  page.evaluate(async () => {
    const response = await fetch('/api/me/preferences', { cache: 'no-store' });
    return (await response.json()).data.whatsNewSeen;
  });

/** Puts the person's `whatsNewSeen` back at '' (the default). */
async function resetSeen(page) {
  const status = await page.evaluate(async () => {
    const response = await fetch('/api/me/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ whatsNewSeen: '' }),
    });
    return response.status;
  });
  expect(status).toBe(200);
}

/** Opens a page, resets "seen" and opens the window through the test hook. */
async function showWhatsNew(page, path) {
  await stubAi(page);
  await open(page, path);
  await resetSeen(page);
  await page.waitForFunction(() => typeof window.__daybookUpdate?.showWhatsNew === 'function');
  await page.evaluate(() => window.__daybookUpdate.showWhatsNew());
  const dialog = page.getByRole('dialog', { name: TITLE });
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(ARMED_MS);
  return dialog;
}

/** The current slide's title (the hidden copies that keep the box's height have no role). */
const titleOf = (dialog) => dialog.getByRole('heading', { level: 3 });
/** The current slide's words (the dialog is described by them). */
const wordsOf = (dialog) => dialog.locator('[id$="-words"]');

test.describe.configure({ mode: 'serial' });

test('an employee sees four slides once', async ({ signInAs }) => {
  const page = await signInAs(PEOPLE.simran);
  const dialog = await showWhatsNew(page, '/today');

  await expect(dialog.getByText('1 of 4', { exact: true })).toBeVisible();
  await expect(titleOf(dialog)).toHaveText('Ask for leave on Today');
  await expect(wordsOf(dialog)).toContainText('Send HR a leave request from the bottom of Today.');
  await expect(dialog.getByRole('img', { name: /^The Ask for leave window/ })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Skip' })).toBeVisible();
  // Focus starts on the title; the dialog is described by the current slide's words.
  await expect(dialog.getByText(TITLE, { exact: true })).toBeFocused();
  await expect(dialog).toHaveAccessibleDescription(/Ask for leave on Today/);

  const next = dialog.getByRole('button', { name: 'Next' });
  for (const [count, title] of [
    ['2 of 4', 'Sick today? Say so from Today'],
    ['3 of 4', 'A nudge for a missed report'],
    ['4 of 4', 'Late tasks come first'],
  ]) {
    await next.click();
    await expect(dialog.getByText(count, { exact: true })).toBeVisible();
    await expect(titleOf(dialog)).toHaveText(title);
  }
  // The last slide: Next became Done (the same button, focus kept) and Skip went.
  const done = dialog.getByRole('button', { name: 'Done' });
  await expect(done).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Skip' })).toHaveCount(0);
  await expect(dialog).toHaveAccessibleDescription(/Late tasks come first/);
  await done.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => seenOf(page)).toBe('1.15');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('main');

  // A reload shows nothing: seen on the server and in this browser.
  await open(page, '/today');
  await page.waitForTimeout(3000);
  await expect(page.getByRole('dialog', { name: TITLE })).toHaveCount(0);
  expect(await seenOf(page)).toBe('1.15');
  expect(
    await page.evaluate(() =>
      Object.entries(localStorage).filter(([key]) => key.startsWith('daybook:whats-new-seen:')),
    ),
  ).toEqual([[expect.stringMatching(/^daybook:whats-new-seen:\d+$/), '1.15']]);
  expect(problemsOf(page)).toEqual([]);
});

test('the arrow keys from Skip to the last slide keep focus in the window', async ({
  signInAs,
}) => {
  const page = await signInAs(PEOPLE.simran);
  const dialog = await showWhatsNew(page, '/today');
  await dialog.getByRole('button', { name: 'Skip' }).focus();
  for (const count of ['2 of 4', '3 of 4']) {
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByText(count, { exact: true })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Skip' })).toBeFocused();
  }
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByText('4 of 4', { exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Skip' })).toHaveCount(0);
  // Skip went with the step: focus is on the window's title, as the prototype does.
  await expect(dialog.getByText(TITLE, { exact: true })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.getByText('3 of 4', { exact: true })).toBeVisible();
  expect(problemsOf(page)).toEqual([]);
});

test('a PM sees PM slides', async ({ signInAs }) => {
  const page = await signInAs(PEOPLE.pm);
  const dialog = await showWhatsNew(page, '/team');

  await expect(dialog.getByText('1 of 4', { exact: true })).toBeVisible();
  await expect(titleOf(dialog)).toHaveText('New page: Daily reports');
  await expect(dialog.getByRole('img')).toHaveAttribute(
    'src',
    '/whats-new/1.15/daily-reports-pm.webp',
  );
  const titles = [await titleOf(dialog).textContent()];
  for (let i = 0; i < 3; i += 1) {
    await dialog.getByRole('button', { name: 'Next' }).click();
    await expect(dialog.getByText(`${i + 2} of 4`, { exact: true })).toBeVisible();
    titles.push(await titleOf(dialog).textContent());
  }
  expect(titles).toEqual([
    'New page: Daily reports',
    'By project, or blocked only',
    "See whose report isn't in",
    'New bells for blocked and late tasks',
  ]);
  expect(titles.join(' ')).not.toMatch(/leave|sick/i);

  // Escape closes it and saves seen, as Skip and Done do.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => seenOf(page)).toBe('1.15');
  expect(problemsOf(page)).toEqual([]);
});

test('phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  try {
    await signIn(context, PEOPLE.simran.email, baseURL);
    const page = await context.newPage();
    const dialog = await showWhatsNew(page, '/today');

    // A bottom sheet: full width, on the bottom edge; Next first and full width, Skip under it.
    const sheet = await dialog.boundingBox();
    expect(Math.round(sheet.width)).toBe(390);
    await expect
      .poll(async () => Math.round((await dialog.boundingBox()).y + sheet.height))
      .toBe(844);
    const next = await dialog.getByRole('button', { name: 'Next' }).boundingBox();
    const skip = await dialog.getByRole('button', { name: 'Skip' }).boundingBox();
    expect(skip.y).toBeGreaterThan(next.y);
    expect(next.height).toBeGreaterThanOrEqual(44);

    // Swipe left on the picture (a real touch through the DevTools protocol).
    const picture = await dialog.locator('figure').boundingBox();
    const y = picture.y + picture.height / 2;
    const cdp = await context.newCDPSession(page);
    const touch = (type, x) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    await touch('touchStart', picture.x + picture.width * 0.8);
    for (const step of [0.7, 0.55, 0.4, 0.25])
      await touch('touchMove', picture.x + picture.width * step);
    await touch('touchEnd');
    await expect(dialog.getByText('2 of 4', { exact: true })).toBeVisible();
    await expect(titleOf(dialog)).toHaveText('Sick today? Say so from Today');

    // A tiny move is not a swipe.
    await touch('touchStart', picture.x + 200);
    await touch('touchMove', picture.x + 180);
    await touch('touchEnd');
    await page.waitForTimeout(500);
    await expect(dialog.getByText('2 of 4', { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
