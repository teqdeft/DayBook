// CONTRACT 30, item 1 (Daybook 1.15): leave requests. The owner's stories, end to end:
//
// 1. An employee asks for leave from Today ("Taking leave? Ask HR") with a reason: three working
//    days over a weekend, which the preview counts and names. The waiting line shows. HR's bell
//    names the person and the days only and opens the card on Requests; the Requests badge counts
//    one more and Requests shows the card (CONTRACT 33, 1.16: the leave cards moved from
//    Attendance to Requests). HR approves it with fewer days, Sick and Unpaid, and a note.
//    The employee's Today says "Leave approved for …" and the bell's body says "Sick, unpaid. The
//    days differ from your request." and opens My leave; HR's note shows nowhere for them.
// 2. Sick today before check-in, on a phone in dark: the confirm, the toast, Sick today gone and
//    "You asked for leave today…" in its place. No check-in request was made and there is no
//    attendance row. HR's Everyone table says "Asked for leave" and Requests has the card; the
//    PM's Attendance shows neither the Requests line nor "Asked for leave". HR approves it: the person is on leave today, so the Not checked in
//    list (the people a reminder is for) leaves them out, and the PM sees only "On leave".
// 3. A decline with a reply the employee reads, a waiting request cancelled, and the refusals: an
//    overlapping ask (the API's sentences and the dialog's preview with Send disabled).
// 4. Keyboard only: open the dialog, write the reason, send, cancel the request, and the focus
//    comes back to "Ask HR" each time.
// 5. Phone 390 px in dark: Today and Requests never scroll sideways, their buttons are 44 px,
//    and a screenshot of each frame (Today, the Ask dialog, the HR card, Approve and Decline) is
//    attached to the run.
//
// Divya Menon asks (an employee HR decides for; no other spec uses her). Ritu Malhotra is the one
// off sick: the demo checks her in today and no other spec uses her, so this spec removes that
// check-in first (the teardown loads the demo data again). The demo's own requests (Pooja's and
// Rahul's, waiting) are only opened on the phone, never decided. The automatic check-in reminder
// has no route; its skip of a waiting request is in tests/services/attendance.checkinReminders.
import { addDays, isoWeekday } from '../../src/lib/time.js';
import { expectNoSidewaysScroll } from './support/board.js';
import {
  checkInToday,
  closeDemoData,
  companyToday,
  demoAnchorDate,
  leaveRequestsFor,
  notificationsFor,
  removeCheckInToday,
} from './support/demoData.js';
import {
  PEOPLE,
  dayRange,
  dayShort,
  expect,
  expectTapSize,
  open,
  problemsOf,
  test,
  toasts,
} from './support/fixtures.js';

test.describe.configure({ mode: 'serial' });
test.afterAll(closeDemoData);

const DIVYA = { email: 'divya@company.com', name: 'Divya Menon' };
const RITU = { email: 'ritu@company.com', name: 'Ritu Malhotra' };
const REASON = "My cousin's wedding in Kochi. I'm back on the Wednesday.";
const HR_NOTE = 'Doctor’s letter seen by HR.';
const SICK_NOTE = 'Fever since last night.';
const REPLY = 'We need you for the release that day. Could you take the week after?';
const CREATED = 'leave_request.created';

let today;
/** Story 1: a Friday at least 15 days ahead (past "Leave coming up"), to the Tuesday after. */
const ask = { from: null, to: null, approvedTo: null };
/** One day as the app writes it, its year when that isn't today's ("Fri, 1 Jan 2027"). */
const dayOf = (date) => dayRange(date, date, today);

test.beforeAll(async () => {
  today = await companyToday();
  let friday = addDays(today, 15);
  while (isoWeekday(friday) !== 5) friday = addDays(friday, 1);
  ask.from = friday;
  ask.to = addDays(friday, 4);
  ask.approvedTo = addDays(friday, 3);
});

/** The Requests item's badge in the sidebar ("Requests 3 waiting"), 0 without one (Q41). */
async function requestsBadge(page) {
  const text = await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: /^Requests/ })
    .textContent();
  return Number(/(\d+)/.exec(text ?? '')?.[1] ?? 0);
}

/** HR's leave cards on Requests (CONTRACT 33, Q35). */
const leaveCards = (page) => page.locator('article[data-request-key^="leave-"]');

/** A waiting leave card, by the person and (optionally) more of its text. */
function tileOf(page, name, text = null) {
  const tiles = leaveCards(page).filter({ hasText: name });
  return text ? tiles.filter({ hasText: text }) : tiles;
}

/** A row of the side card's Recently handled, by its first line. */
const handledRow = (page, text) =>
  page.getByRole('listitem').filter({ hasText: text }).filter({ hasNotText: 'Asked for' });

/** The Requests bell link of a leave request (Q43). */
const REQUEST_LINK = /^\/requests\?type=leave#request-leave-\d+$/;

/** Opens the bell and its notice by the notice's title. */
async function noticeInBell(page, title) {
  await page.getByRole('button', { name: /^Notifications/ }).click();
  return page
    .getByRole('dialog', { name: 'Notifications' })
    .getByRole('link', { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })
    .first();
}

/**
 * The answer to the page's next POST to a path matching `pattern`. Up to a minute: the dev server
 * compiles a route on its first call.
 */
function posted(page, pattern) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && pattern.test(new URL(response.url()).pathname),
    { timeout: 60_000 },
  );
}

/** Presses Tab until `target` has the focus (at most `max` times). */
async function tabTo(page, target, max = 15) {
  for (let step = 0; step < max; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

test('an employee asks for leave and HR approves it with other days, Sick and Unpaid', async ({
  signInAs,
}) => {
  const neha = await signInAs(PEOPLE.neha);
  await open(neha, '/requests?type=leave');
  const badgeBefore = await requestsBadge(neha);
  const divya = await signInAs(DIVYA);
  const asked = dayRange(ask.from, ask.to, today);

  await test.step('the employee asks from Today, and the preview counts the days', async () => {
    await open(divya, '/today');
    await expect(divya.getByText('Taking leave?')).toBeVisible();
    await divya.getByRole('button', { name: 'Ask HR for leave' }).click();
    const dialog = divya.getByRole('dialog', { name: 'Ask for leave' });
    await expect(dialog).toContainText(
      'HR approves or declines it. You get a notification either way.',
    );
    const from = dialog.getByLabel('First day', { exact: true });
    await expect(from).toBeFocused();
    await from.fill(ask.from);
    await dialog.getByLabel('Last day', { exact: true }).fill(ask.to);
    await expect(dialog.getByLabel('Type', { exact: true })).toHaveValue('casual');
    await dialog.getByRole('textbox', { name: /^Reason/ }).fill(REASON);
    await expect(dialog.getByText('Only HR and Admins see this.')).toBeVisible();

    const preview = dialog.getByRole('status');
    await expect(preview).toContainText(`3 working days: ${asked}.`);
    for (const off of [addDays(ask.from, 1), addDays(ask.from, 2)]) {
      await expect(preview).toContainText(`${dayOf(off)} isn't a working day and isn't counted.`);
    }
    const sent = posted(divya, /^\/api\/leave-requests$/);
    await dialog.getByRole('button', { name: 'Send request' }).click();
    expect((await sent).status()).toBe(201);
    await expect(toasts(divya)).toContainText('Request sent to HR');
    await expect(toasts(divya)).toContainText("You'll get a notification when they decide.");
    await expect(dialog).toBeHidden();
    await expect(divya.getByText(`Waiting for HR: Leave on ${asked}.`)).toBeVisible();
    await expect(
      divya.getByRole('button', { name: `Cancel your leave request for ${asked}` }),
    ).toBeVisible();
  });

  await test.step("HR's bell has the name and the days only", async () => {
    const [notice] = await notificationsFor(PEOPLE.neha.email, { type: CREATED });
    expect(notice).toMatchObject({
      title: `${DIVYA.name} asked for leave on ${asked}`,
      body: null,
      link: expect.stringMatching(REQUEST_LINK),
    });
    await open(neha, '/today');
    const item = await noticeInBell(neha, `${DIVYA.name} asked for leave on ${asked}`);
    await expect(item).not.toContainText('Casual');
    await expect(item).not.toContainText(REASON);
    await item.click();
    await expect(neha).toHaveURL(
      (url) => `${url.pathname}${url.search}${url.hash}` === notice.link,
    );
    await expect(neha.locator(notice.link.slice(notice.link.indexOf('#')))).toBeVisible();
  });

  await test.step('Requests: the badge counts it and the card shows it', async () => {
    await open(neha, '/requests?type=leave');
    expect(await requestsBadge(neha)).toBe(badgeBefore + 1);
    const tile = tileOf(neha, DIVYA.name, REASON);
    await expect(tile).toContainText(`Asked for casual leave on ${asked}`);
    await expect(tile).toContainText(/Sent today at \d{1,2}:\d{2}/);
  });

  await test.step('HR approves with fewer days, Sick, Unpaid and a note', async () => {
    await neha
      .getByRole('button', { name: `Approve leave for ${DIVYA.name}, ${asked}`, exact: true })
      .click();
    const dialog = neha.getByRole('dialog', { name: 'Approve leave' });
    await expect(dialog).toContainText(
      `${DIVYA.name} asked for this. Change the days, hours or type if needed, and pick paid or unpaid.`,
    );
    await expect(dialog).toContainText('Their reason');
    await expect(dialog).toContainText(REASON);
    await expect(dialog.getByLabel('First day', { exact: true })).toHaveValue(ask.from);
    await expect(dialog.getByLabel('Last day', { exact: true })).toHaveValue(ask.to);
    await dialog.getByLabel('Last day', { exact: true }).fill(ask.approvedTo);
    await dialog.getByLabel('Type', { exact: true }).selectOption({ label: 'Sick' });
    await dialog
      .getByRole('group', { name: 'Pay' })
      .getByRole('button', { name: 'Unpaid', exact: true })
      .click();
    await dialog.getByRole('textbox', { name: /^Note/ }).fill(HR_NOTE);
    const approvedNow = posted(neha, /^\/api\/leave-requests\/\d+\/approve$/);
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
    expect((await approvedNow).status()).toBe(200);
    await expect(toasts(neha)).toContainText('Leave approved');
    await expect(toasts(neha)).toContainText(
      `${DIVYA.name}, ${dayRange(ask.from, ask.approvedTo, today)}`,
    );
    await expect(dialog).toBeHidden();
    await expect(tileOf(neha, DIVYA.name, REASON)).toHaveCount(0);
    // Q36: focus goes to the next card's title, else the previous one's, else the empty heading.
    await expect(neha.locator(':focus')).toHaveAttribute(
      'id',
      /^(request-[a-z]+-\d+-title|requests-empty)$/,
    );
    await expect(handledRow(neha, `${DIVYA.name}, leave for`).first()).toContainText('Approved');
    await open(neha, '/requests?view=handled&type=leave');
    await expect(handledRow(neha, `${DIVYA.name}, leave for`).first()).toContainText(
      /Approved by you, today at \d{1,2}:\d{2}/,
    );
    expect(await requestsBadge(neha)).toBe(badgeBefore);
  });

  const approved = dayRange(ask.from, ask.approvedTo, today);

  await test.step("the employee's Today and bell say so, never HR's note", async () => {
    await open(divya, '/today');
    await expect(divya.getByText(`Leave approved for ${approved}.`)).toBeVisible();
    await expect(divya.getByText(/^Waiting for HR: Leave on/)).toHaveCount(0);
    await expect(divya.locator('body')).not.toContainText(HR_NOTE);
    const [notice] = await notificationsFor(DIVYA.email, { type: 'leave_request.approved' });
    const [request] = await leaveRequestsFor(DIVYA.email);
    expect(notice).toMatchObject({
      title: `Leave approved for ${approved}`,
      body: 'Sick, unpaid. The days differ from your request.',
      link: `/leave?request=${request.id}`,
    });
    const item = await noticeInBell(divya, `Leave approved for ${approved}`);
    await expect(item).toContainText('Sick, unpaid. The days differ from your request.');
    await expect(item).not.toContainText(HR_NOTE);
  });
  expect(problemsOf(divya), 'console and page errors').toEqual([]);
  expect(problemsOf(neha), 'console and page errors').toEqual([]);
});

test('Sick today on a phone: no check-in, HR sees it, the PM never does', async ({
  signInAs,
  decideLeave,
}) => {
  test.skip(
    (await demoAnchorDate()) !== today,
    'Sick today shows only on a working day, and today is not one.',
  );
  await removeCheckInToday(RITU.email);
  const ritu = await signInAs(RITU);
  await ritu.setViewportSize({ width: 390, height: 844 });
  await ritu.emulateMedia({ colorScheme: 'dark' });
  const checkIns = [];
  ritu.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/attendance/check-in') checkIns.push(request);
  });
  const day = ritu.getByRole('region', { name: 'Your day' });

  await test.step('Sick today, confirmed: the line takes its place', async () => {
    await open(ritu, '/today');
    await expect(day).toContainText('Not feeling well?');
    const sick = day.getByRole('button', { name: 'Sick today', exact: true });
    await expectTapSize(sick, 'Sick today');
    await sick.click();
    const dialog = ritu.getByRole('dialog', { name: 'Sick today?' });
    await expect(dialog).toContainText('HR will be told.');
    await expect(dialog.getByRole('button', { name: 'Tell HR' })).toBeFocused();
    await dialog.getByRole('textbox', { name: /^Note/ }).fill(SICK_NOTE);
    await test.info().attach('sick today, phone, dark', {
      body: await ritu.screenshot(),
      contentType: 'image/png',
    });
    const told = posted(ritu, /^\/api\/leave-requests\/sick-today$/);
    await dialog.getByRole('button', { name: 'Tell HR' }).click();
    expect((await told).status()).toBe(201);
    await expect(toasts(ritu)).toContainText('HR has been told');
    await expect(toasts(ritu)).toContainText(
      "Get well soon. You'll get a notification when they decide.",
    );
    await expect(dialog).toBeHidden();
    await expect(day.getByRole('button', { name: 'Sick today' })).toHaveCount(0);
    const line = ritu.locator('#leave-asked-today');
    await expect(line).toHaveText("You asked for leave today. Check in only if you're working.");
    await expect(line).toBeFocused();
    await expect(ritu.getByText(`Waiting for HR: Leave on ${dayShort(today)}.`)).toBeVisible();
    await expectNoSidewaysScroll(ritu, 'Today after Sick today, 390 px dark');
    expect(checkIns, 'no check-in request').toEqual([]);
    expect(await checkInToday(RITU.email), 'no attendance row today').toBeNull();
  });

  const [request] = await leaveRequestsFor(RITU.email);
  expect(request).toMatchObject({
    fromDate: today,
    toDate: today,
    part: 'full',
    leaveType: 'sick',
    status: 'waiting',
    reason: SICK_NOTE,
  });
  const neha = await signInAs(PEOPLE.neha);

  await test.step('HR: the Everyone table and the card', async () => {
    const [notice] = await notificationsFor(PEOPLE.neha.email, { type: CREATED });
    expect(notice.title).toBe(`${RITU.name} asked for leave on ${dayShort(today)}`);
    expect(notice.body).toBeNull();
    await open(neha, '/attendance');
    const row = neha
      .getByRole('table', { name: 'Everyone today' })
      .getByRole('row')
      .filter({ hasText: RITU.name });
    await expect(row).toContainText('Asked for leave');
    await open(neha, '/requests?type=leave');
    const tile = tileOf(neha, RITU.name);
    await expect(tile).toContainText('Today');
    await expect(tile).toContainText(`Asked for sick leave on ${dayShort(today)}`);
    await expect(tile).toContainText(SICK_NOTE);
  });

  const pm = await signInAs(PEOPLE.pm);

  await test.step("the PM's Attendance: no Requests line, no type", async () => {
    await open(pm, '/attendance');
    await expect(pm.getByRole('heading', { level: 1 })).toHaveText('Attendance');
    await expect(pm.locator('#leave-requests')).toHaveCount(0);
    await expect(pm.getByText('Asked for leave')).toHaveCount(0);
    await expect(pm.locator('body')).not.toContainText(SICK_NOTE);
  });

  await test.step('HR approves it: on leave, out of Not checked in', async () => {
    const answer = await decideLeave(PEOPLE.neha.email, request.id, 'approve', {
      fromDate: today,
      toDate: today,
      part: 'full',
      paid: true,
      leaveType: 'sick',
    });
    expect(answer.status).toBe(200);
    expect(answer.body.data.request).toMatchObject({ id: request.id, status: 'approved' });
    await open(neha, '/attendance?filter=not_checked_in');
    await expect(neha.getByRole('heading', { level: 1 })).toHaveText('Attendance');
    await expect(
      neha.getByRole('table', { name: 'Everyone today' }).getByRole('row').filter({
        hasText: RITU.name,
      }),
    ).toHaveCount(0);

    await open(ritu, '/today');
    await expect(
      ritu.getByText("You're on leave today. Check in only if you're working."),
    ).toBeVisible();
    await expect(day.getByRole('button', { name: 'Sick today' })).toHaveCount(0);
    await expect(ritu.locator('#leave-asked-today')).toHaveCount(0);

    await open(pm, '/attendance');
    // The card's heading, its box, the header, the card (CardHeader).
    const onLeaveCard = pm
      .getByRole('heading', { name: 'On leave today', exact: true })
      .locator('xpath=../../..');
    const onLeave = onLeaveCard.getByRole('listitem').filter({ hasText: RITU.name });
    await expect(onLeave).toHaveCount(1);
    for (const word of ['Sick', 'sick', 'paid', SICK_NOTE]) {
      await expect(onLeave).not.toContainText(word);
    }
    await expect(pm.locator('#leave-requests')).toHaveCount(0);
  });
  expect(problemsOf(ritu), 'console and page errors').toEqual([]);
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});

test('a decline with a reply, a cancel, and the overlaps refused', async ({
  signInAs,
  askLeave,
}) => {
  const declined = addDays(ask.from, 7);
  const cancelled = addDays(ask.from, 14);

  await test.step('the API refuses an overlapping ask', async () => {
    const first = await askLeave(DIVYA.email, {
      fromDate: declined,
      leaveType: 'other',
      reason: 'Moving house.',
    });
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ fromDate: declined, status: 'waiting' });
    const again = await askLeave(DIVYA.email, { fromDate: declined, leaveType: 'casual' });
    expect(again.status).toBe(409);
    expect(again.body.error).toMatchObject({
      code: 'REQUEST_ALREADY_PENDING',
      message: `You already asked for leave on ${dayOf(declined)}.`,
    });
    const onLeave = await askLeave(DIVYA.email, {
      fromDate: addDays(ask.from, -1),
      toDate: ask.from,
      leaveType: 'casual',
    });
    expect(onLeave.status).toBe(409);
    expect(onLeave.body.error).toMatchObject({
      code: 'CONFLICT',
      message: `You already have leave on ${dayOf(ask.from)}.`,
    });
  });

  const neha = await signInAs(PEOPLE.neha);

  await test.step('HR declines it with a reply', async () => {
    await open(neha, '/requests?type=leave');
    const days = dayOf(declined);
    await tileOf(neha, DIVYA.name, days)
      .getByRole('button', { name: `Decline leave for ${DIVYA.name}, ${days}`, exact: true })
      .click();
    const dialog = neha.getByRole('dialog', { name: 'Decline leave?' });
    await expect(dialog).toContainText(`${DIVYA.name} asked for leave on ${days}.`);
    await expect(dialog).toContainText('Moving house.');
    await expect(dialog.getByText('Divya sees this.')).toBeVisible();
    await dialog.getByRole('textbox', { name: /^Reply/ }).fill(REPLY);
    const declinedNow = posted(neha, /^\/api\/leave-requests\/\d+\/decline$/);
    await dialog.getByRole('button', { name: 'Decline', exact: true }).click();
    expect((await declinedNow).status()).toBe(200);
    await expect(toasts(neha)).toContainText('Request declined');
    await expect(toasts(neha)).toContainText(`${DIVYA.name} gets a notification.`);
    await expect(dialog).toBeHidden();
    await expect(handledRow(neha, `${DIVYA.name}, leave for ${days}`)).toContainText('Declined');
  });

  const divya = await signInAs(DIVYA);

  await test.step('the employee reads the reply', async () => {
    await open(divya, '/today');
    await expect(
      divya.getByText(
        `Leave declined for ${dayOf(declined)}. ${PEOPLE.neha.name} said: “${REPLY}”`,
      ),
    ).toBeVisible();
    const [notice] = await notificationsFor(DIVYA.email, { type: 'leave_request.declined' });
    const [request] = await leaveRequestsFor(DIVYA.email);
    expect(notice).toMatchObject({
      title: `Leave declined for ${dayOf(declined)}`,
      body: REPLY,
      link: `/leave?request=${request.id}`,
    });
  });

  await test.step('a waiting request is cancelled', async () => {
    const sent = await askLeave(DIVYA.email, { fromDate: cancelled, leaveType: 'casual' });
    expect(sent.status).toBe(201);
    await open(divya, '/today');
    const days = dayOf(cancelled);
    await expect(divya.getByText(`Waiting for HR: Leave on ${days}.`)).toBeVisible();
    await divya
      .getByRole('button', { name: `Cancel your leave request for ${days}`, exact: true })
      .click();
    const dialog = divya.getByRole('dialog', { name: 'Cancel this request?' });
    await expect(dialog).toContainText(
      `You asked for leave on ${days}. HR won't need to decide on it.`,
    );
    await expect(dialog.getByRole('button', { name: 'Keep it' })).toBeFocused();
    const cancelledNow = posted(divya, /^\/api\/leave-requests\/\d+\/cancel$/);
    await dialog.getByRole('button', { name: 'Cancel request' }).click();
    expect((await cancelledNow).status()).toBe(200);
    await expect(toasts(divya)).toContainText('Request cancelled');
    await expect(divya.getByText(`Waiting for HR: Leave on ${days}.`)).toHaveCount(0);
    const [latest] = await leaveRequestsFor(DIVYA.email);
    expect(latest).toMatchObject({ fromDate: cancelled, status: 'cancelled' });
    await open(neha, '/requests?view=handled&type=leave');
    await expect(handledRow(neha, `${DIVYA.name}, leave for ${days}`)).toContainText(
      /Cancelled by Divya, today at \d{1,2}:\d{2}/,
    );
  });

  await test.step('the dialog refuses days on her leave before sending', async () => {
    await divya.getByRole('button', { name: 'Ask HR for leave' }).click();
    const dialog = divya.getByRole('dialog', { name: 'Ask for leave' });
    await dialog.getByLabel('First day', { exact: true }).fill(ask.from);
    await expect(dialog.getByRole('status')).toContainText(
      `You already have leave on ${dayOf(ask.from)}.`,
    );
    await expect(dialog.getByRole('button', { name: 'Send request' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toBeHidden();
  });
  expect(problemsOf(divya), 'console and page errors').toEqual([]);
  expect(problemsOf(neha), 'console and page errors').toEqual([]);
});

test('keyboard only: ask, send, cancel, and the focus comes back', async ({ signInAs }) => {
  const divya = await signInAs(DIVYA);
  await open(divya, '/today');
  const askButton = divya.getByRole('button', { name: 'Ask HR for leave' });
  const dialog = divya.getByRole('dialog', { name: 'Ask for leave' });
  let first;

  await test.step('Escape closes the dialog and gives the focus back', async () => {
    await askButton.focus();
    await divya.keyboard.press('Enter');
    await expect(dialog.getByLabel('First day', { exact: true })).toBeFocused();
    await divya.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(askButton).toBeFocused();
  });

  await test.step('open, write the reason, send', async () => {
    await divya.keyboard.press('Enter');
    const from = dialog.getByLabel('First day', { exact: true });
    await expect(from).toBeFocused();
    first = await from.inputValue();
    await expect(dialog.getByRole('status')).toContainText('1 working day.');
    await tabTo(divya, dialog.getByRole('textbox', { name: /^Reason/ }));
    await divya.keyboard.type('A parent-teacher meeting at school.');
    const send = dialog.getByRole('button', { name: 'Send request' });
    await tabTo(divya, send);
    await divya.keyboard.press('Enter');
    await expect(toasts(divya)).toContainText('Request sent to HR');
    await expect(dialog).toBeHidden();
    await expect(divya.getByText(`Waiting for HR: Leave on ${dayOf(first)}.`)).toBeVisible();
    await expect(askButton).toBeFocused();
  });

  await test.step('Tab to its Cancel, cancel it, and the focus is back on Ask HR', async () => {
    const cancel = divya.getByRole('button', {
      name: `Cancel your leave request for ${dayOf(first)}`,
      exact: true,
    });
    await tabTo(divya, cancel, 3);
    await divya.keyboard.press('Enter');
    const confirm = divya.getByRole('dialog', { name: 'Cancel this request?' });
    await expect(confirm.getByRole('button', { name: 'Keep it' })).toBeFocused();
    await tabTo(divya, confirm.getByRole('button', { name: 'Cancel request' }), 3);
    await divya.keyboard.press('Enter');
    await expect(toasts(divya)).toContainText('Request cancelled');
    await expect(divya.getByText(`Waiting for HR: Leave on ${dayOf(first)}.`)).toHaveCount(0);
    await expect(askButton).toBeFocused();
  });
  expect(problemsOf(divya), 'console and page errors').toEqual([]);
});

test('on a phone in dark: no sideways scroll, 44 px buttons, a screenshot of each frame', async ({
  signInAs,
}) => {
  const shot = async (page, name) =>
    test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  const divya = await signInAs(DIVYA);
  await divya.setViewportSize({ width: 390, height: 844 });
  await divya.emulateMedia({ colorScheme: 'dark' });

  await test.step('Today and the Ask dialog', async () => {
    await open(divya, '/today');
    await expectNoSidewaysScroll(divya, 'Today, 390 px dark');
    const askButton = divya.getByRole('button', { name: 'Ask HR for leave' });
    // A text button: its 44 px target is the line's height (LeaveLinks.module.css .line / .hit,
    // CONTRACT 30 Phone); "Ask HR" itself is narrower than 44 px.
    await expect
      .poll(async () => Math.round((await askButton.boundingBox())?.height ?? 0), {
        message: 'Ask HR: height',
      })
      .toBeGreaterThanOrEqual(44);
    await shot(divya, 'Today, 390 px dark');
    await askButton.click();
    const dialog = divya.getByRole('dialog', { name: 'Ask for leave' });
    await expect(dialog.getByRole('status')).toContainText('1 working day.');
    await expectNoSidewaysScroll(divya, 'the Ask dialog, 390 px dark');
    await shot(divya, 'Ask for leave, 390 px dark');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toBeHidden();
  });

  const neha = await signInAs(PEOPLE.neha);
  await neha.setViewportSize({ width: 390, height: 844 });
  await neha.emulateMedia({ colorScheme: 'dark' });

  await test.step("HR's card, Approve and Decline", async () => {
    await open(neha, '/requests?type=leave');
    const card = leaveCards(neha).first();
    await card.scrollIntoViewIfNeeded();
    await expectNoSidewaysScroll(neha, 'Requests, 390 px dark');
    const approve = card.getByRole('button', { name: /^Approve leave for / }).first();
    const decline = card.getByRole('button', { name: /^Decline leave for / }).first();
    await expectTapSize(approve, 'Approve');
    await expectTapSize(decline, 'Decline');
    await shot(neha, 'Leave requests, 390 px dark');

    await approve.click();
    const approving = neha.getByRole('dialog', { name: 'Approve leave' });
    await expect(approving.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    await expectNoSidewaysScroll(neha, 'Approve leave, 390 px dark');
    await shot(neha, 'Approve leave, 390 px dark');
    await approving.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(approving).toBeHidden();

    await decline.click();
    const declining = neha.getByRole('dialog', { name: 'Decline leave?' });
    await expect(declining.getByRole('textbox', { name: /^Reply/ })).toBeVisible();
    await expectNoSidewaysScroll(neha, 'Decline leave, 390 px dark');
    await shot(neha, 'Decline leave, 390 px dark');
    await declining.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(declining).toBeHidden();
  });
  expect(problemsOf(divya), 'console and page errors').toEqual([]);
  expect(problemsOf(neha), 'console and page errors').toEqual([]);
});
