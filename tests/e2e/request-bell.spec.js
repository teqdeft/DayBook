// A bell's link to one card on Requests, opened from another page (CONTRACT 33, Q43, Q35, Q21;
// review r33). Sahil asks for leave two months ahead, so his card is the last one under Leave.
// Neha, on a phone, opens the bell on Today: Requests opens on his card in the middle of the
// screen with its title focused (before the fix Next.js dropped the hash while the loading
// skeleton was up and the page stayed at the top, the card a screen or more below, so its 2 s
// Seen dwell never started). Once it has been on screen for 2 s the page tells the server.
// Attendance's "Open Requests" is a 44 px target on a touch phone. The afterAll cancels Sahil's
// request, so later specs see the demo state. Every /api/ai/** request is answered in the browser.
import { addDays, isoWeekday } from '../../src/lib/time.js';
import { closeDemoData, companyToday } from './support/demoData.js';
import {
  PEOPLE,
  expect,
  expectTapSize,
  open,
  problemsOf,
  sendAs,
  test,
} from './support/fixtures.js';
import { stubAi } from './support/projectPlan.js';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const SAHIL = PEOPLE.sahil.email;
const WHY = 'A family wedding out of town.';
let requestId = null;

/** A weekday at least `days` after `from`. */
function weekdayAfter(from, days) {
  let day = addDays(from, days);
  while (isoWeekday(day) > 5) day = addDays(day, 1);
  return day;
}

test.afterAll(async ({ browser, baseURL }) => {
  if (requestId) {
    const path = `/api/leave-requests/${requestId}/cancel`;
    await sendAs(browser, baseURL, SAHIL, 'POST', path, {});
  }
  await closeDemoData();
});

test('a leave bell opened on Today lands on its card, and Open Requests is 44 px', async ({
  browser,
  baseURL,
  signInAs,
}) => {
  const today = await companyToday();
  // Two months ahead; a holiday or a clash with earlier leave moves it a week on.
  for (let tries = 0; tries < 4 && !requestId; tries += 1) {
    const fromDate = weekdayAfter(today, 60 + tries * 7);
    const data = { fromDate, toDate: fromDate, part: 'full', leaveType: 'casual', reason: WHY };
    const asked = await sendAs(browser, baseURL, SAHIL, 'POST', '/api/leave-requests', data);
    if (asked.status === 201) requestId = asked.body.data.id;
  }
  expect(requestId, 'Sahil asked for leave').toBeTruthy();

  const neha = await signInAs(PEOPLE.neha);
  await stubAi(neha);
  await open(neha, '/today');
  const card = neha.locator(`#request-leave-${requestId}`);

  await test.step('the bell opens Requests on the card, in view, its title focused', async () => {
    const seen = neha.waitForRequest(
      (request) =>
        request.method() === 'POST' &&
        new URL(request.url()).pathname === '/api/request-views' &&
        (request.postData() ?? '').includes(`"id":${requestId}`),
      { timeout: 60_000 },
    );
    await neha.getByRole('button', { name: /^Notifications/ }).click();
    await neha
      .getByRole('dialog', { name: 'Notifications' })
      .getByRole('link', { name: /^Sahil Khan asked for leave on / })
      .first()
      .click();
    await expect(neha).toHaveURL(new RegExp(`/requests\\?type=leave#request-leave-${requestId}$`));
    await expect(card).toBeVisible({ timeout: 60_000 });
    await expect(card).toBeInViewport({ ratio: 0.5 });
    await expect(neha.locator(`#request-leave-${requestId}-title`)).toBeFocused();
    await seen;
  });

  await test.step('Attendance: Open Requests is a 44 px target on a touch phone', async () => {
    await open(neha, '/attendance');
    await expectTapSize(neha.getByRole('link', { name: 'Open Requests' }), 'Open Requests');
  });

  expect(problemsOf(neha), 'console and page errors').toEqual([]);
});
