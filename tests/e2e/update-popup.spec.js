// CONTRACT 31, the Update ready pop-up (UP, U6 to U19). A `next dev` page is build 'local', so
// nothing shows by itself; each test simulates a new build through the test hook (U19), and calls
// `simulate` again in the page an update reloads into, so the landing's `to` counts as its own.
// The words come from the app's own file. Every /api/ai/** request is answered in the browser.
// Karan has no check-in today in the demo data (taken away again where a test needs Note for
// your PM); the teardown loads the demo data again.
import { PEOPLE, expect, open, problemsOf, test, toasts } from './support/fixtures.js';
import { stubAi } from './support/projectPlan.js';
import {
  ARMED_MS,
  NEXT,
  SLIDES,
  W,
  addTodoLine,
  coverOf,
  expectReload,
  notCheckedIn,
  popupOf,
  popupOpens,
  resetSeen,
  simulate,
  skeletonShows,
  tabOf,
  updateState,
} from './support/update.js';
import { closeDemoData } from './support/demoData.js';

const NOTE = 'Note for your PM (optional)';
const PROJECT = 'acme-app';
const TODO_LINE = 'Update e2e: tick me';

test.describe.configure({ mode: 'serial' });
test.afterAll(closeDemoData);

/** Signs in, puts "seen" back at '', answers AI requests in the browser and opens the page. */
async function start({ signInAs, baseURL }, person, path, setUp = null) {
  const page = await signInAs(person);
  await resetSeen(page, baseURL);
  await setUp?.(page);
  await stubAi(page);
  await open(page, path);
  await page.waitForFunction(() => Boolean(window.__daybookUpdate)); // the shell's effects ran
  return page;
}

test('nothing shows on a local build', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  await page.waitForFunction(() => typeof window.__daybookLive?.checkNow === 'function');
  await page.evaluate(() => window.__daybookLive.checkNow());
  await page.evaluate(() => window.__daybookLive.checkNow());
  await page.waitForTimeout(3000);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Update ready/ })).toHaveCount(0);
  expect(await updateState(page)).toMatchObject({ pending: false, popup: false, tab: false });
  expect(problemsOf(page)).toEqual([]);
});

test('the pop-up, Later and the tab', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  await simulate(page, { ready: 'now' });
  const popup = await popupOpens(page);
  await expect(popup).toHaveAccessibleDescription(new RegExp(W.description.slice(0, 40)));
  await expect(popup.getByText(`Daybook ${NEXT.version} is ready`)).toBeFocused();
  const slides = popup.locator('[data-update-body]');
  await expect(slides.getByText(`1 of ${SLIDES}`, { exact: true })).toBeVisible();
  await expect(popup.getByRole('button', { name: W.later })).toBeVisible();
  await expect(popup.getByRole('button', { name: W.updateNow })).toBeVisible();

  await popup.getByRole('button', { name: 'Next' }).click();
  await expect(slides.getByText(`2 of ${SLIDES}`, { exact: true })).toBeVisible();
  await popup.getByRole('button', { name: 'Skip' }).click();
  await expect(popup.getByText(`${SLIDES} things for you`)).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Next' })).toHaveCount(0);

  await popup.getByRole('button', { name: W.later }).click();
  await expect(popup).toHaveCount(0);
  const tab = tabOf(page);
  await expect(tab).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('daybook:update-later:e2e-next'))).toBe(
    '1',
  );

  await tab.click();
  const again = popupOf(page);
  await expect(again).toBeVisible();
  await expect(again.getByText(`${SLIDES} things for you`)).toBeVisible();
  await expect(tab).toHaveCount(0);
  expect(problemsOf(page)).toEqual([]);
});

test('typed text is never lost by accident', async ({ signInAs, baseURL }) => {
  await notCheckedIn(PEOPLE.karan.email);
  const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/today');
  const note = page.getByLabel(NOTE);
  await note.fill('Leaving early for the dentist');
  await note.blur();
  await simulate(page);
  const popup = await popupOpens(page);
  await popup.getByRole('button', { name: W.updateNow }).click();

  await expect(popup.getByText(W.typing('Note for your PM'))).toBeVisible();
  await expect(popup.getByText(W.typingLine)).toBeVisible();
  await expect(popup).toHaveAccessibleDescription(/One thing first|typed something/);
  await expect(popup.getByRole('button', { name: W.goBackToIt })).toBeFocused();
  await page.waitForTimeout(ARMED_MS);
  await popup.getByRole('button', { name: W.goBackToIt }).click();

  await expect(popup).toHaveCount(0);
  await expect(note).toBeFocused();
  await expect(note).toHaveValue('Leaving early for the dentist');
  await expect(tabOf(page)).toBeVisible();
  await expect(coverOf(page)).toHaveCount(0);
});

/** Update now on Team, scrolled to 1200: the cover, the reload, the same place, in time. */
async function updateLandsOnTeam(page, limitMs) {
  await page.evaluate(() => window.scrollTo(0, 1200));
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(600);
  await simulate(page);
  const popup = await popupOpens(page);
  const reload = expectReload(page);
  const started = Date.now();
  await popup.getByRole('button', { name: W.updateNow }).click();
  const cover = coverOf(page);
  await expect(cover).toHaveAttribute('role', 'status');
  await expect(cover).toContainText(W.coverVersion(NEXT.version));
  await reload.landed();

  await expect(page).toHaveURL(/\/team$/);
  expect(await skeletonShows(page)).toBe(false);
  await expect(page.locator('html[data-update="landing"]')).toHaveCount(0, { timeout: 6000 });
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThanOrEqual(10);
  await expect(page.getByText(W.updated(NEXT.version).title)).toBeVisible();
  expect(Date.now() - started).toBeLessThan(limitMs);
  expect(await skeletonShows(page)).toBe(false);
  expect(problemsOf(page)).toEqual([]);
}

test('update now lands on the same page', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.pm, '/team');
  await updateLandsOnTeam(page, 6000);
});

test('short screens', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  await page.setViewportSize({ width: 1366, height: 657 });
  await simulate(page);
  const popup = await popupOpens(page);
  const body = popup.locator('[data-modal-body]');
  for (let slide = 1; slide <= SLIDES; slide += 1) {
    await expect(popup.getByText(`${slide} of ${SLIDES}`, { exact: true })).toBeVisible();
    const button = popup.getByRole('button', { name: slide < SLIDES ? 'Next' : 'Done' });
    const [inner, outer] = [await button.boundingBox(), await body.boundingBox()];
    expect(inner.y).toBeGreaterThanOrEqual(outer.y);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 0.5);
    const scrolls = await body.evaluate((element) => element.scrollHeight > element.clientHeight);
    expect(scrolls, `slide ${slide} needs no scroll`).toBe(false);
    const box = await popup.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(657);
    if (slide < SLIDES) await button.click();
  }
});

test('reduce motion', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.pm, '/team', (fresh) =>
    fresh.emulateMedia({ reducedMotion: 'reduce' }),
  );
  await updateLandsOnTeam(page, 4000);
});

test('server still restarting', async ({ signInAs, baseURL }) => {
  await notCheckedIn(PEOPLE.karan.email);
  const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/today', (fresh) =>
    fresh.clock.install(),
  );
  await simulate(page, { ready: 'never' });
  const popup = await popupOpens(page);
  await popup.getByRole('button', { name: W.updateNow }).click();
  const cover = coverOf(page);
  await expect(cover).toContainText(W.coverLines.button);
  const keep = cover.getByRole('button', { name: W.keepWorking });
  await expect(keep).toBeHidden();

  await page.clock.runFor(8500);
  await expect(cover).toContainText(W.coverRestarting);
  await expect(keep).toBeVisible();
  await expect(keep).toBeFocused();
  await keep.click();
  await expect(cover).toHaveCount(0);
  await expect(tabOf(page)).toBeVisible();
  expect(await updateState(page)).toMatchObject({ pending: true, cover: null, tab: true });

  // The page still works: the check-in is saved (and its refresh starts the update again).
  const day = page.getByRole('region', { name: 'Your day' });
  await day.getByRole('button', { name: 'Check in' }).click();
  await expect(page.getByText(/^Checked in at the office at \d{1,2}:\d{2} [AP]M$/)).toBeAttached();
  await expect(coverOf(page)).toContainText(W.coverLines.saved);
});

test('two tabs', async ({ signInAs, baseURL }) => {
  const first = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  await simulate(first);
  const popup = await popupOpens(first);
  await popup.getByRole('button', { name: W.later }).click();
  await expect(tabOf(first)).toBeVisible();

  const second = await first.context().newPage();
  await open(second, '/today');
  await simulate(second);
  await expect(tabOf(second)).toBeVisible();
  await second.waitForTimeout(3500);
  await expect(second.getByRole('dialog')).toHaveCount(0);
  expect(await updateState(second)).toMatchObject({ pending: true, later: true, popup: false });
});

test.describe('a save after Later updates safely', () => {
  test('with typed text, a tick opens the pop-up with the typing notice', async ({
    signInAs,
    baseURL,
  }) => {
    await notCheckedIn(PEOPLE.karan.email);
    const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/today');
    await addTodoLine(page, 'acme-app', TODO_LINE);
    await open(page, '/today');
    const note = page.getByLabel(NOTE);
    await note.fill('Back at two');
    await note.blur();
    await simulate(page);
    const popup = await popupOpens(page);
    await popup.getByRole('button', { name: W.later }).click();
    await expect(tabOf(page)).toBeVisible();

    await page.getByRole('checkbox', { name: `Done: ${TODO_LINE}` }).check();
    const again = popupOf(page);
    await expect(again.getByText(W.typing('Note for your PM'))).toBeVisible();
    await expect(coverOf(page)).toHaveCount(0);
    await expect(note).toHaveValue('Back at two');
  });

  test('a check-in', async ({ signInAs, baseURL }) => {
    await notCheckedIn(PEOPLE.karan.email);
    const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/today');
    await simulate(page);
    const popup = await popupOpens(page);
    await popup.getByRole('button', { name: W.later }).click();
    await expect(tabOf(page)).toBeVisible();

    // A note typed and sent with the check-in is saved, not typing (Flow 8): the cover at once.
    const reload = expectReload(page);
    const day = page.getByRole('region', { name: 'Your day' });
    await day.getByLabel(NOTE).fill('Plumber visit, online by 11');
    await day.getByRole('button', { name: 'Check in' }).click();
    await expect(coverOf(page)).toContainText(W.coverLines.saved);
    await expect(page.getByText(W.typing('Note for your PM'))).toHaveCount(0);
    await reload.landed();
    await expect(toasts(page)).toContainText(/Checked in at the office at \d{1,2}:\d{2} [AP]M/);
    await expect(page.getByText(W.updated(NEXT.version).title)).toBeVisible();
    await expect(day.getByRole('heading', { name: 'Check in' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Check out' })).toBeVisible();
    expect(problemsOf(page)).toEqual([]);
  });

  test('a to-do tick', async ({ signInAs, baseURL }) => {
    const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/today');
    await simulate(page);
    const popup = await popupOpens(page);
    await popup.getByRole('button', { name: W.later }).click();

    const reload = expectReload(page);
    const tick = page.getByRole('checkbox', { name: `Done: ${TODO_LINE}` });
    await expect(tick).toBeChecked(); // ticked in the first test, saved before its pop-up
    await tick.uncheck();
    await expect(coverOf(page)).toContainText(W.coverLines.saved);
    await reload.landed();
    await expect(page.getByText(W.updated(NEXT.version).title)).toBeVisible();
    await expect(page.getByRole('checkbox', { name: `Done: ${TODO_LINE}` })).not.toBeChecked();
  });
});

test('a press at once is ignored', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  // Press Update now the moment it is in the page, as a double press would.
  await page.evaluate(() => {
    window.__pressedAfter = null;
    const observer = new MutationObserver(() => {
      const main = document.querySelector('[role="dialog"] [data-update-main]');
      if (!main) return;
      observer.disconnect();
      const at = performance.now();
      main.click();
      window.__pressedAfter = performance.now() - at;
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await simulate(page);
  const popup = popupOf(page);
  await expect(popup).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => window.__pressedAfter !== null);
  await page.waitForTimeout(300);
  await expect(coverOf(page)).toHaveCount(0);
  await expect(popup).toBeVisible();

  await page.waitForTimeout(ARMED_MS);
  await popup.getByRole('button', { name: W.updateNow }).click();
  await expect(coverOf(page)).toBeVisible();
});

test('unfinished slides', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  await simulate(page);
  const popup = await popupOpens(page);
  await popup.getByRole('button', { name: 'Next' }).click();
  await expect(popup.getByText(`2 of ${SLIDES}`, { exact: true })).toBeVisible();
  const reload = expectReload(page);
  await popup.getByRole('button', { name: W.updateNow }).click();
  await reload.landed();

  const landed = page.getByRole('status').filter({ hasText: W.updated(NEXT.version).title });
  await expect(landed).toBeVisible();
  await landed.getByRole('button', { name: W.seeWhatsNew }).click();
  const window = page.getByRole('dialog', { name: "What's new in your last 2 updates" });
  await expect(window).toBeVisible();
  await expect(window.getByText(`2 of ${SLIDES}`, { exact: true })).toBeVisible();
  expect(problemsOf(page)).toEqual([]);
});

test('Skip, Done and See them keep focus in the pop-up', async ({ signInAs, baseURL }) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  await simulate(page);
  const popup = await popupOpens(page);
  await popup.getByRole('button', { name: 'Skip' }).click();
  const see = popup.getByRole('button', { name: /^See them: what's new in / });
  await expect(see).toBeFocused();
  await see.click();
  const next = popup.getByRole('button', { name: 'Next' });
  await expect(next).toBeFocused();
  await page.waitForTimeout(ARMED_MS); // the slides' buttons, drawn again, take presses again
  for (let slide = 2; slide <= SLIDES; slide += 1) {
    await next.click();
    await expect(popup.getByText(`${slide} of ${SLIDES}`, { exact: true })).toBeVisible();
  }
  await popup.getByRole('button', { name: 'Done' }).click();
  await expect(see).toBeFocused();
  expect(problemsOf(page)).toEqual([]);
});

test('slides seen in another tab fold here', async ({ signInAs, baseURL }) => {
  const first = await start({ signInAs, baseURL }, PEOPLE.simran, '/today');
  await simulate(first);
  const popup = await popupOpens(first);
  await expect(popup.getByText(`1 of ${SLIDES}`, { exact: true })).toBeVisible();

  const second = await first.context().newPage();
  await stubAi(second);
  await open(second, '/today');
  await simulate(second);
  const there = await popupOpens(second);
  await there.getByRole('button', { name: 'Skip' }).click();
  await expect(there.getByText(`${SLIDES} things for you`)).toBeVisible();

  await expect(popup.getByText(`${SLIDES} things for you`)).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Next' })).toHaveCount(0);
});

test('a save stuck for 10 s keeps focus on its button, now Update Daybook anyway', async ({
  signInAs,
  baseURL,
}) => {
  await notCheckedIn(PEOPLE.karan.email);
  const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/today');
  let release = () => {};
  const held = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/attendance/check-in', async (route) => {
    await held;
    await route.continue();
  });
  await simulate(page);
  const popup = await popupOpens(page);
  await popup.getByRole('button', { name: W.later }).click();
  const day = page.getByRole('region', { name: 'Your day' });
  await day.getByRole('button', { name: 'Check in' }).click();
  await tabOf(page).click();
  const again = popupOf(page);
  await expect(again).toBeVisible();
  await page.waitForTimeout(ARMED_MS);
  await again.getByRole('button', { name: W.updateNow }).click();

  const busy = again.getByRole('button', { name: W.busySaving });
  await expect(busy).toBeFocused();
  await expect(busy).toHaveAttribute('aria-describedby', 'pu-n');
  await expect(again.getByRole('button', { name: W.later })).toHaveAttribute(
    'aria-describedby',
    'pu-n',
  );
  const anyway = again.getByRole('button', { name: W.anyway });
  await expect(anyway).toBeVisible({ timeout: 15_000 });
  await expect(anyway).toBeFocused();

  const reload = expectReload(page);
  release();
  await expect(coverOf(page)).toContainText(W.coverLines.saved);
  await reload.landed();
  await expect(page.getByRole('button', { name: 'Check out' })).toBeVisible();
});

test('Update Daybook anyway: the landing keeps the line the cover had', async ({
  signInAs,
  baseURL,
}) => {
  await notCheckedIn(PEOPLE.karan.email);
  const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/today');
  const note = page.getByLabel(NOTE);
  await note.fill('Leaving at four');
  await note.blur();
  await simulate(page);
  const popup = await popupOpens(page);
  await popup.getByRole('button', { name: W.updateNow }).click();
  await expect(popup.getByText(W.typing('Note for your PM'))).toBeVisible();
  await page.waitForTimeout(ARMED_MS);
  const reload = expectReload(page);
  await popup.getByRole('button', { name: W.anyway }).click();
  await expect(coverOf(page)).toContainText(W.coverLines.anyway);
  await reload.landed();

  // The launch script put the line on <html>; the landing showed that line only.
  const landing = await page.evaluate(() => ({
    line: document.documentElement.getAttribute('data-update-line'),
    shown: [...document.querySelectorAll('[data-update-landing] [data-line]')]
      .filter((el) => getComputedStyle(el).display !== 'none')
      .map((el) => el.textContent),
  }));
  expect(landing).toEqual({ line: 'anyway', shown: [W.coverLines.anyway] });
  expect(problemsOf(page)).toEqual([]);
});

test('a report saved in another tab never updates this one by itself', async ({
  signInAs,
  baseURL,
}) => {
  const page = await start({ signInAs, baseURL }, PEOPLE.karan, '/report');
  await simulate(page);
  const popup = await popupOpens(page);
  await popup.getByRole('button', { name: W.later }).click();
  await expect(tabOf(page)).toBeVisible();
  await page.evaluate(() => {
    window.__sameLoad = true; // gone if the page reloads
  });

  const other = await page.context().newPage();
  await stubAi(other);
  await open(other, '/report');
  const hoursIn = (where) => where.getByRole('textbox', { name: `Hours for ${PROJECT}` });
  if ((await hoursIn(other).count()) === 0) {
    await other.getByRole('button', { name: 'Add a project' }).click();
    const picker = other.getByRole('dialog', { name: 'Pick a project' });
    await picker.getByRole('combobox', { name: 'Find a project' }).fill(PROJECT);
    await picker.getByRole('option', { name: PROJECT, exact: true }).click();
  }
  const saved = other.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      /\/api\/reports\/\d+$/.test(new URL(response.url()).pathname),
  );
  await hoursIn(other).fill('3.25');
  await hoursIn(other).blur();
  expect((await saved).ok()).toBe(true);
  await other.close();

  // Back to the first tab: it shows the newer copy, and Daybook waits for the person's choice.
  await page.bringToFront();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(hoursIn(page)).toHaveValue('3h 15m');
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.__sameLoad)).toBe(true);
  expect(await updateState(page)).toMatchObject({ pending: true, cover: null, tab: true });
  await expect(coverOf(page)).toHaveCount(0);
});
