// CONTRACT 32 (Daybook 1.15): leave by hours, end to end on the demo data (Tests, E2e 1 to 7).
//
// 1. Simran Kaur asks for hours on Today: Hours shows From 9:30 AM and To 11:30 AM with the
//    office hours help and the preview "2h of leave: …"; a new From keeps the length; a later Last
//    day turns Hours off and goes back to Full day; the same day again, Hours; Send; the waiting
//    line names the times.
// 2. Neha Gupta (HR) sees the card's days with the times on Requests (CONTRACT 33, 1.16) and
//    approves it with To moved to 12:00 PM; Simran's bell says the hours differ from her request.
// 3. Harsh Vardhan's demo hours day (working-day offset 5, db/demo/hrTools.js): his Attendance row
//    reads "On leave, 9:30 AM to 11:30 AM" with no late mark (he checked in at 11:28).
// 4. The month holding that day: Harsh's Leave cell reads "2h" and "2h paid"; the Leave KPI is the
//    sum of everyone's Leave cells, so its hours part ends in Harsh's "2h" when nobody else has
//    hours that month (other specs of a full run may add a half day today), and it stays inside
//    its card.
// 5. Phones (390 x 844 and 360 x 780): the Ask dialog's four parts are a 2 x 2 grid and both time
//    fields show, nothing cut, no sideways scroll.
// 6. Aman Singh gets his own shift, 11:00 AM to 8:00 PM (and loses it again in a finally): in Mark
//    leave with Hours, picking Aman after Vishal shows "Pick a start within Aman's shift, …" under
//    From and turns Mark leave off until From is 11:00 AM.
// 7. PATCH /api/leave/<Harsh's entry> with From 8:00 AM answers 400 on fromTime.
//
// Times on screens join the clock and AM or PM with a no-break space (H41); Playwright's text and
// name matchers fold it into a space, the stored bell titles keep it. Every /api/ai/** request is
// answered in the browser.
import { addDays, addMonths, isoWeekday, monthOf } from '../../src/lib/time.js';
import { expectNoSidewaysScroll } from './support/board.js';
import {
  closeDemoData,
  companyToday,
  demoAnchorDate,
  demoDayBefore,
  notificationsFor,
  userIdByEmail,
} from './support/demoData.js';
import { PEOPLE, cellUnder, dayRange, expect, open, problemsOf, test } from './support/fixtures.js';
import { stubAi } from './support/projectPlan.js';

test.describe.configure({ mode: 'serial' });
test.afterAll(closeDemoData);

const NB = '\u00a0';
const SIMRAN = PEOPLE.simran;
const HARSH = { email: 'harsh@company.com', name: 'Harsh Vardhan' };
const AMAN = { email: 'aman@company.com', name: 'Aman Singh' };
const OFFICE_HELP = `Within office hours, 9:30${NB}AM to 6:30${NB}PM, in steps of 30${NB}minutes.`;

/** "9:30 AM to 11:30 AM" as the screens write it (U+00A0 before AM and PM). */
const hoursOf = (from, to) => `${from} to ${to}`.replace(/ (AM|PM)/g, `${NB}$1`);

let today;
/** Simran's day: the Ask dialog's own first day (the next working day). */
let askDay = null;

test.beforeAll(async () => {
  today = await companyToday();
});

/** The days text of one day with hours ("Wed, 23 Dec, 9:30 AM to 11:30 AM"). */
const daysWith = (date, from, to) => `${dayRange(date, date, today)}, ${hoursOf(from, to)}`;

/** A working weekday at least `ahead` days after today (Wednesday, away from the demo's leave). */
function laterWednesday(ahead) {
  let day = addDays(today, ahead);
  while (isoWeekday(day) !== 3) day = addDays(day, 1);
  return day;
}

/** The answer to the page's next request to a path matching `pattern` (up to a minute). */
function answered(page, method, pattern) {
  return page.waitForResponse(
    (response) =>
      response.request().method() === method && pattern.test(new URL(response.url()).pathname),
    { timeout: 60_000 },
  );
}

/** A signed-in page with every /api/ai/** request answered in the browser. */
async function pageOf(signInAs, person) {
  const page = await signInAs(person);
  await stubAi(page);
  return page;
}

/** The leave dialog's controls (Ask for leave, Mark leave, Approve leave). */
function controlsOf(dialog) {
  const parts = dialog.getByRole('group', { name: 'Part of the day' });
  return {
    parts,
    part: (name) => parts.getByRole('button', { name, exact: true }),
    first: dialog.getByLabel('First day', { exact: true }),
    last: dialog.getByLabel('Last day', { exact: true }),
    from: dialog.getByLabel('From', { exact: true }),
    to: dialog.getByLabel('To', { exact: true }),
    preview: dialog.getByRole('status'),
  };
}

/** Opens Today's Ask for leave dialog. */
async function openAsk(page) {
  await open(page, '/today');
  await page.getByRole('button', { name: 'Ask HR for leave' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ask for leave' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Picks Hours once the person's shift is known (H42: until then it is disabled). */
async function pickHours(controls) {
  await expect(controls.part('Hours')).toBeEnabled();
  await controls.part('Hours').click();
  await expect(controls.part('Hours')).toHaveAttribute('aria-pressed', 'true');
  await expect(controls.from).toBeEnabled();
}

/** Writes through the API as the page's person, with the Origin header every write needs. */
async function write(page, method, path, data) {
  const response = await page.request.fetch(path, {
    method,
    data,
    headers: { Origin: new URL(page.url()).origin },
  });
  return { status: response.status(), body: await response.json() };
}

test('an employee asks for hours of one day on Today (E2e 1)', async ({ signInAs }) => {
  const simran = await pageOf(signInAs, SIMRAN);
  const dialog = await openAsk(simran);
  const c = controlsOf(dialog);
  askDay = await c.first.inputValue();
  expect(askDay > today, 'the dialog opens on the next working day').toBe(true);

  await test.step('Hours: From and To, the office hours help and the preview', async () => {
    await pickHours(c);
    await expect(c.from).toHaveValue('09:30');
    await expect(c.to).toHaveValue('11:30');
    await expect(c.from.locator('option:checked')).toHaveText(`9:30${NB}AM`);
    await expect(c.to.locator('option:checked')).toHaveText(`11:30${NB}AM`);
    await expect(dialog.getByText(OFFICE_HELP)).toBeVisible();
    await expect(c.preview).toContainText(`2h of leave: ${hoursOf('9:30 AM', '11:30 AM')}.`);
    await expect(c.preview).toContainText(`Late after 11:30${NB}AM that day.`);
  });

  await test.step('a new From keeps the length', async () => {
    await c.from.selectOption('14:00');
    await expect(c.to).toHaveValue('16:00');
    await expect(c.preview).toContainText(`2h of leave: ${hoursOf('2:00 PM', '4:00 PM')}.`);
    await c.from.selectOption('09:30');
    await expect(c.to).toHaveValue('11:30');
  });

  await test.step('a later Last day turns Hours off, the same day turns it on again', async () => {
    await c.last.fill(addDays(askDay, 1));
    await expect(c.part('Hours')).toBeDisabled();
    await expect(c.part('Full day')).toHaveAttribute('aria-pressed', 'true');
    await expect(c.from).toHaveCount(0);
    await expect(dialog.getByText('Half days and hours are for one day.')).toBeVisible();
    await c.last.fill(askDay);
    await pickHours(c);
    await expect(c.from).toHaveValue('09:30');
    await expect(c.to).toHaveValue('11:30');
    await expect(c.preview).toContainText(`2h of leave: ${hoursOf('9:30 AM', '11:30 AM')}.`);
  });

  const asked = daysWith(askDay, '9:30 AM', '11:30 AM');
  await test.step('Send: the waiting line names the times', async () => {
    const sent = answered(simran, 'POST', /^\/api\/leave-requests$/);
    await dialog.getByRole('button', { name: 'Send request' }).click();
    expect((await sent).status()).toBe(201);
    await expect(dialog).toBeHidden();
    await expect(simran.getByText(`Waiting for HR: Leave on ${asked}.`)).toBeVisible();
    const [notice] = await notificationsFor(PEOPLE.neha.email, { type: 'leave_request.created' });
    expect(notice.title).toBe(`${SIMRAN.name} asked for leave on ${asked}`);
  });
  expect(problemsOf(simran), 'console and page errors').toEqual([]);
});

test('HR approves the request with other hours (E2e 2)', async ({ signInAs }) => {
  test.skip(!askDay, 'needs the request of E2e 1');
  const neha = await pageOf(signInAs, PEOPLE.neha);
  const asked = daysWith(askDay, '9:30 AM', '11:30 AM');
  const approved = daysWith(askDay, '9:30 AM', '12:00 PM');
  // The leave cards moved from Attendance to Requests in 1.16 (CONTRACT 33).
  await open(neha, '/requests?type=leave');
  const cards = neha.locator('article[data-request-key^="leave-"]');
  const tile = cards.filter({ hasText: SIMRAN.name });
  await expect(tile).toContainText(asked);

  await neha
    .getByRole('button', { name: `Approve leave for ${SIMRAN.name}, ${asked}`, exact: true })
    .click();
  const dialog = neha.getByRole('dialog', { name: 'Approve leave' });
  const c = controlsOf(dialog);
  await expect(dialog).toContainText(
    `${SIMRAN.name} asked for this. Change the days, hours or type if needed, and pick paid or unpaid.`,
  );
  await expect(c.part('Hours')).toHaveAttribute('aria-pressed', 'true');
  await expect(c.from).toBeEnabled();
  await expect(c.from).toHaveValue('09:30');
  await expect(c.to).toHaveValue('11:30');
  await c.to.selectOption('12:00');
  await expect(c.preview).toContainText(`2h 30m of leave: ${hoursOf('9:30 AM', '12:00 PM')}.`);
  const sent = answered(neha, 'POST', /^\/api\/leave-requests\/\d+\/approve$/);
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
  expect((await sent).status()).toBe(200);
  await expect(dialog).toBeHidden();
  await expect(cards.filter({ hasText: SIMRAN.name }).filter({ hasText: asked })).toHaveCount(0);

  const [notice] = await notificationsFor(SIMRAN.email, { type: 'leave_request.approved' });
  expect(notice).toMatchObject({
    title: `Leave approved for ${approved}`,
    body: 'Casual, paid. The hours differ from your request.',
  });
  const simran = await pageOf(signInAs, SIMRAN);
  await open(simran, '/today');
  await simran.getByRole('button', { name: /^Notifications/ }).click();
  await expect(simran.getByRole('dialog', { name: 'Notifications' })).toContainText(
    'Casual, paid. The hours differ from your request.',
  );
  expect(problemsOf(neha), 'console and page errors').toEqual([]);
  expect(problemsOf(simran), 'console and page errors').toEqual([]);
});

/** Harsh's demo hours day: working-day offset 5 before the demo's anchor. */
const harshDay = async () => demoDayBefore(await demoAnchorDate(), 5);

test("Harsh's hours day on Attendance: on leave, not late (E2e 3)", async ({ signInAs }) => {
  const neha = await pageOf(signInAs, PEOPLE.neha);
  const day = await harshDay();
  await open(neha, `/attendance?date=${day}`);
  const table = neha.getByRole('table', { name: `Everyone, ${dayRange(day)}` });
  const row = table.getByRole('row').filter({ hasText: HARSH.name });
  await expect(row).toContainText(`On leave, ${hoursOf('9:30 AM', '11:30 AM')}`);
  await expect(row).not.toContainText('Late');
  expect(problemsOf(neha), 'console and page errors').toEqual([]);
});

/** Parses an amount's words ("1 day, 2h 30m", "2h", "0") into days and minutes. */
function amountOf(text) {
  const days = Number(/(\d+) days?/.exec(text)?.[1] ?? 0);
  const hours = Number(/(\d+)h/.exec(text)?.[1] ?? 0);
  const minutes = Number(/(\d+)m/.exec(text)?.[1] ?? 0);
  return { days, minutes: hours * 60 + minutes };
}

/** formatAmount's words (CONTRACT 32 H34) for the KPI check. */
function wordsOf({ days, minutes }) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const time = [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ');
  const parts = [days ? `${days} ${days === 1 ? 'day' : 'days'}` : '', time].filter(Boolean);
  return parts.length ? parts.join(', ') : '0';
}

/** The payroll month holding a date (payroll.js payrollMonthOf), the start day from Settings. */
async function payrollMonthHolding(signInAs, date) {
  const ceo = await signInAs(PEOPLE.ceo);
  const response = await ceo.request.get('/api/settings');
  const start = Number((await response.json()).data.payrollMonthStartDay ?? 1);
  const month = monthOf(date);
  return start > 1 && Number(date.slice(8, 10)) >= start ? addMonths(month, 1) : month;
}

test("the month: Harsh's Leave cell and the Leave KPI in days and hours (E2e 4)", async ({
  signInAs,
}) => {
  const day = await harshDay();
  const month = await payrollMonthHolding(signInAs, day);
  const neha = await pageOf(signInAs, PEOPLE.neha);
  await open(neha, `/attendance/month?month=${month}`);
  const table = neha.getByRole('table', { name: /^Everyone, / });
  const harsh = table
    .getByRole('row')
    .filter({ has: neha.getByRole('link', { name: HARSH.name, exact: true }) });
  const cell = await cellUnder(table, harsh, 'Leave');
  await expect(cell.locator('span span').first()).toHaveText('2h');
  await expect(cell).toContainText('2h paid');

  const values = await table.evaluate((element) => {
    const headers = [...element.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    const index = headers.indexOf('Leave');
    return [...element.querySelectorAll('tbody tr')].map((tr) => {
      const td = tr.children[index];
      return td?.querySelector('span > span')?.textContent ?? '';
    });
  });
  const sum = values.map(amountOf).reduce(
    (total, amount) => ({
      days: total.days + amount.days,
      minutes: total.minutes + amount.minutes,
    }),
    { days: 0, minutes: 0 },
  );
  const kpi = neha
    .getByRole('region', { name: 'Numbers' })
    .locator('> *')
    .filter({
      has: neha.getByText('Leave', { exact: true }),
    });
  const value = kpi.locator('p').nth(1).locator('> span').first();
  await expect(value).toHaveText(wordsOf(sum));
  expect(sum.minutes, "Harsh's 2h is in the total").toBeGreaterThanOrEqual(120);
  if (sum.minutes === 120) await expect(value).toHaveText(/2h$/);
  const room = await kpi.evaluate((card) => {
    const edge =
      card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
    const value = card.querySelectorAll('p')[1].firstElementChild;
    const right = Math.max(...[...value.getClientRects()].map((rect) => rect.right));
    return edge - right;
  });
  expect(room, 'the value stays inside its card, padding included').toBeGreaterThanOrEqual(-0.5);
  expect(problemsOf(neha), 'console and page errors').toEqual([]);
});

/** Every box inside the dialog's width, and no text cut inside a part button. */
async function expectNothingCut(dialog, controls) {
  const outer = await dialog.boundingBox();
  const buttons = await controls.parts.getByRole('button').all();
  for (const control of [...buttons, controls.from, controls.to]) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(outer.x);
    expect(box.x + box.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
  }
  for (const button of buttons) {
    const cut = await button.evaluate((element) => element.scrollWidth > element.clientWidth + 1);
    expect(cut, `"${await button.textContent()}" is whole`).toBe(false);
  }
  return Promise.all(buttons.map((button) => button.boundingBox()));
}

for (const size of [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
]) {
  test(`the Ask dialog on a ${size.width} px phone: a 2 x 2 part grid and both times (E2e 5)`, async ({
    signInAs,
  }) => {
    const simran = await pageOf(signInAs, SIMRAN);
    await simran.setViewportSize(size);
    const dialog = await openAsk(simran);
    const c = controlsOf(dialog);
    const day = laterWednesday(14);
    await c.first.fill(day);
    await expect(c.last).toHaveValue(day);
    await pickHours(c);
    const [a, b, d, e] = await expectNothingCut(dialog, c);
    expect(Math.abs(a.y - b.y), 'Full day and First half share a row').toBeLessThan(1);
    expect(Math.abs(d.y - e.y), 'Second half and Hours share a row').toBeLessThan(1);
    expect(d.y, 'two rows').toBeGreaterThan(a.y + a.height - 1);
    expect(Math.abs(a.x - d.x), 'two columns').toBeLessThan(1);
    await expectNoSidewaysScroll(simran, `Ask for leave with Hours, ${size.width} px`);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    expect(problemsOf(simran), 'console and page errors').toEqual([]);
  });
}

test("Mark leave: another person's own shift checks the times again (E2e 6)", async ({
  signInAs,
}) => {
  const neha = await pageOf(signInAs, PEOPLE.neha);
  await open(neha, '/attendance');
  const amanId = await userIdByEmail(AMAN.email);
  const shift = await write(neha, 'PATCH', `/api/users/${amanId}`, {
    shiftStart: '11:00',
    shiftEnd: '20:00',
  });
  expect(shift.status, JSON.stringify(shift.body)).toBe(200);
  try {
    await neha.getByRole('button', { name: 'Mark leave', exact: true }).click();
    const dialog = neha.getByRole('dialog', { name: 'Mark leave' });
    const c = controlsOf(dialog);
    const person = dialog.getByLabel('Person', { exact: true });
    const save = dialog.getByRole('button', { name: 'Mark leave', exact: true });
    await person.selectOption({ label: PEOPLE.vishal.name });
    await c.first.fill(laterWednesday(21));
    await pickHours(c);
    await expect(c.from).toHaveValue('09:30');
    await expect(dialog.getByText(OFFICE_HELP)).toBeVisible();

    await person.selectOption({ label: AMAN.name });
    const error = `Pick a start within Aman's shift, 11:00${NB}AM to 8:00${NB}PM.`;
    await expect(dialog.getByText(error)).toBeVisible();
    await expect(c.from).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByText(/^Within /)).toHaveCount(0);
    await expect(save).toBeDisabled();
    await c.from.selectOption('11:00');
    await expect(dialog.getByText(error)).toHaveCount(0);
    await expect(c.to).toHaveValue('13:00');
    await expect(save).toBeEnabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  } finally {
    const cleared = await write(neha, 'PATCH', `/api/users/${amanId}`, {
      shiftStart: null,
      shiftEnd: null,
    });
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
  }
  expect(problemsOf(neha), 'console and page errors').toEqual([]);
});

test('the API refuses a start outside office hours (E2e 7)', async ({ signInAs }) => {
  const neha = await pageOf(signInAs, PEOPLE.neha);
  await open(neha, '/attendance');
  const day = await harshDay();
  const harshId = await userIdByEmail(HARSH.email);
  const list = await neha.request.get(`/api/leave?from=${day}&to=${day}&userId=${harshId}`);
  const [entry] = (await list.json()).data;
  expect(entry).toMatchObject({ part: 'hours', fromTime: '09:30', toTime: '11:30' });
  const answer = await write(neha, 'PATCH', `/api/leave/${entry.id}`, {
    fromTime: '08:00',
    reason: 'Checking the office hours rule.',
  });
  expect(answer.status).toBe(400);
  expect(answer.body.error.code).toBe('VALIDATION_FAILED');
  expect(answer.body.error.fields.fromTime).toBe(
    `Pick a start within office hours, 9:30${NB}AM to 6:30${NB}PM.`,
  );
});
