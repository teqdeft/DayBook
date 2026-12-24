// Guide 15.3: HR correction. In the demo data Deepak Joshi forgot to check out on the last working
// day (the midnight job marked it missing) and already asked HR to fix it. HR declines that
// request on Requests (a note is required; CONTRACT 33, 1.16: the correction cards moved from
// Attendance to Requests, and every no is "Declined"), Deepak asks again from Today, and HR
// approves it: the missing check-out is gone and the day shows his check-out time.
import { closeDemoData, missingCheckoutDay } from './support/demoData.js';
import { PEOPLE, cellUnder, dayShort, expect, open, test, toasts } from './support/fixtures.js';

const LEFT_AT = '18:40';
const REASON = 'Left at 6:40 PM and forgot to check out in the rush.';

test.describe.configure({ mode: 'serial' });
test.afterAll(closeDemoData);

/** A waiting correction request on Requests (the cards with Decline / Approve). */
function correctionRequest(page, text) {
  return page
    .locator('article[data-request-key^="correction-"]')
    .filter({ hasText: PEOPLE.deepak.name })
    .filter({ hasText: text })
    .filter({ has: page.getByRole('button', { name: 'Approve' }) });
}

/** Deepak's line in the "Missing check-outs" card. */
function missingCheckout(page, day) {
  const title = `${PEOPLE.deepak.name}, ${dayShort(day).replace(',', '')}`;
  return page.getByRole('listitem').filter({ hasText: title });
}

/**
 * The answer to the page's next POST to a path matching `pattern`. Up to a minute: the dev server
 * compiles a route on its first call, which can take over 15 s on a busy machine.
 */
function posted(page, pattern) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && pattern.test(new URL(response.url()).pathname),
    { timeout: 60_000 },
  );
}

let day;

test.beforeAll(async () => {
  day = await missingCheckoutDay(PEOPLE.deepak.email);
});

test('HR has to add a note to decline a correction request', async ({ signInAs }) => {
  const neha = await signInAs(PEOPLE.neha);
  await open(neha, '/attendance');
  await expect(missingCheckout(neha, day)).toBeVisible();

  await open(neha, '/requests?type=corrections');
  const request = correctionRequest(neha, `on ${dayShort(day)}`);
  await expect(request).toHaveCount(1);
  await request.getByRole('button', { name: 'Decline' }).click();

  const dialog = neha.getByRole('dialog', { name: 'Decline correction' });
  const refused = posted(neha, /^\/api\/attendance-corrections\/\d+\/reject$/);
  await dialog.getByRole('button', { name: 'Decline' }).click();
  expect((await refused).ok()).toBe(false);
  await expect(dialog.getByRole('alert')).toHaveText('Add a note for them.');
  await expect(dialog).toBeVisible();

  await dialog
    .getByRole('textbox', { name: 'Note for them' })
    .fill('Please send the exact time you left.');
  await dialog.getByRole('button', { name: 'Decline' }).click();

  await expect(toasts(neha)).toContainText('Correction declined');
  await expect(dialog).toBeHidden();
  await expect(request).toHaveCount(0);
  // Declining changes nothing: the check-out is still missing.
  await open(neha, '/attendance');
  await expect(missingCheckout(neha, day)).toBeVisible();
});

test('an employee asks HR to fix a forgotten check-out and HR approves it', async ({
  signInAs,
}) => {
  const deepak = await signInAs(PEOPLE.deepak);

  await test.step('the employee asks from Today', async () => {
    await open(deepak, '/today');
    // With no request waiting, Today's pop-up asks for the missing check-out by itself (CONTRACT
    // 25 B). This spec asks HR through "Request a correction", so it puts the pop-up off.
    const popUp = deepak.getByRole('dialog', { name: `You didn't check out on ${dayShort(day)}` });
    await popUp.getByRole('button', { name: 'Not now' }).click();
    await expect(popUp).toBeHidden();
    await deepak.getByRole('button', { name: 'Request a correction' }).click();
    const dialog = deepak.getByRole('dialog', { name: 'Request a correction' });
    await dialog
      .getByRole('combobox', { name: 'What needs fixing?' })
      .selectOption({ label: 'I forgot to check out' });
    await dialog.getByLabel('Day', { exact: true }).fill(day);
    await dialog.getByLabel('Left at', { exact: true }).fill(LEFT_AT);
    await dialog.getByRole('textbox', { name: 'Reason' }).fill(REASON);
    const sent = posted(deepak, /^\/api\/attendance-corrections$/);
    await dialog.getByRole('button', { name: 'Send to HR' }).click();
    expect((await sent).ok()).toBe(true);

    await expect(toasts(deepak)).toContainText('Sent to HR');
    await expect(dialog).toBeHidden();
    await expect(
      deepak.getByText(`Waiting for HR: Check-out time on ${dayShort(day)}.`),
    ).toBeVisible();
  });

  const neha = await signInAs(PEOPLE.neha);

  await test.step('HR approves it on Requests', async () => {
    await open(neha, '/requests?type=corrections');
    const request = correctionRequest(neha, REASON);
    await expect(request).toContainText(`Says they left at 6:40 PM on ${dayShort(day)}.`);
    const approved = posted(neha, /^\/api\/attendance-corrections\/\d+\/approve$/);
    await request.getByRole('button', { name: 'Approve' }).click();
    expect((await approved).ok()).toBe(true);

    await expect(toasts(neha)).toContainText('Correction approved');
    await expect(request).toHaveCount(0);
    await open(neha, '/attendance');
    await expect(missingCheckout(neha, day)).toHaveCount(0);
  });

  await test.step("the day's table shows the check-out", async () => {
    await open(neha, `/attendance?date=${day}`);
    const table = neha.getByRole('table', { name: `Everyone, ${dayShort(day)}` });
    const row = table.getByRole('row').filter({ hasText: PEOPLE.deepak.name });
    await expect(await cellUnder(table, row, 'Out')).toHaveText('6:40');
  });
});
