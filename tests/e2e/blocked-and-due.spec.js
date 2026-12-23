// CONTRACT 30, items 2 and 3 (Daybook 1.15): the blocked notice, Tasks to watch's blocked lines
// and Today's Priority tasks order. End to end:
//
// 1. Simran Kaur opens "Shipping options at checkout" (acme-store, added by the PM) from Today's
//    Priority tasks and sets Status to Blocked: the answer names the PM in `toldNames`, and the
//    toast "Status changed to Blocked." says "<PM> gets a notification.".
// 2. The PM's notice: "Simran Kaur says a task is blocked", "Shipping options at checkout ·
//    acme-store. Open it to help.", linking Given by me on the Blocked tab with the task open. The
//    PM opens it from the bell and lands there. Simran and HR got no such notice.
// 3. Simran's Today: overdue rows first, then due today ("Fix the cart total" with "N days late",
//    then "Product page copy" with "Due today"); her Reported done overdue task isn't lifted.
//    `/today#priority-tasks`, where the due bell links, brings the card into view.
// 4. The PM on Ankit Rana's page: Tasks to watch lists his blocked line "Schema markup for the
//    product pages" first, tagged Blocked, under "Blocked first. In progress for 5 days or more
//    are flagged".
// 5. A phone (390 px): Ankit's page and Simran's Today never scroll sideways.
//
// The due bell itself comes from the worker's morning job, which has no route: its rules and words
// are in tests/services/dueReminders.test.js and taskDueRemindersJob.test.js. The demo's tasks are
// db/demo/dueTasks.js; Ankit's blocked line is db/demo/todo.js's and no spec closes it. The work
// status this spec sets is put back afterwards, as it was. Every /api/ai/** request is answered in
// the browser.
import { isoWeekday } from '../../src/lib/time.js';
import { expectNoSidewaysScroll } from './support/board.js';
import {
  closeDemoData,
  companyToday,
  notificationsFor,
  projectIdByName,
  restoreWorkStatus,
  taskByTitle,
  userIdByEmail,
  workStatusOf,
} from './support/demoData.js';
import { PEOPLE, cellUnder, expect, open, problemsOf, test, toasts } from './support/fixtures.js';
import { stubAi } from './support/projectPlan.js';

test.describe.configure({ mode: 'serial' });

const STORE = 'acme-store';
const BLOCKED = 'Shipping options at checkout'; // Simran's, open, added by the PM
const OVERDUE = 'Fix the cart total'; // Simran's, P3, due two working days ago
const DUE_TODAY = 'Product page copy'; // Simran's, P2, due today
const REPORTED = 'Order confirmation page'; // Simran's, overdue, Reported done
const WATCHED = 'Schema markup for the product pages'; // Ankit's blocked report line
const ANKIT = { email: 'ankit@company.com', name: 'Ankit Rana' };
const TYPE = 'project_task.blocked';

const ids = { store: null, task: null, ankit: null };
let today;
let savedStatus = null;

test.beforeAll(async () => {
  today = await companyToday();
  ids.store = await projectIdByName(STORE);
  ids.task = (await taskByTitle(ids.store, BLOCKED)).id;
  ids.ankit = await userIdByEmail(ANKIT.email);
  savedStatus = await workStatusOf(ids.task);
});

test.afterAll(async () => {
  if (savedStatus) await restoreWorkStatus(ids.task, savedStatus);
  await closeDemoData();
});

/** Signs in with every AI request stubbed, and opens a path. */
async function openAs(signInAs, person, path) {
  const page = await signInAs(person);
  await stubAi(page);
  await open(page, path);
  return page;
}

/** Today's Priority tasks table, with every row shown ("Show N more priority tasks" pressed). */
async function priorityTable(page) {
  const card = page.getByRole('region', { name: 'Priority tasks' });
  const more = card.getByRole('button', { name: /^Show \d+ more priority tasks?$/ });
  if ((await more.count()) > 0) await more.click();
  return card.getByRole('table', { name: 'Priority tasks' });
}

/** A Priority tasks row by its task's title. */
const rowOf = (page, table, title) =>
  table.getByRole('row').filter({ has: page.getByRole('button', { name: title, exact: true }) });

/** Calendar days from `from` to `to` ('YYYY-MM-DD'). */
const daysFrom = (from, to) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** A card by its title: the heading's Card (title, heading box, header, card). */
const cardOf = (page, title) =>
  page.getByRole('heading', { name: title, exact: true }).locator('xpath=../../..');

test('Simran sets Blocked: the PM is told and the bell opens Given by me, Blocked', async ({
  signInAs,
}) => {
  const simran = await openAs(signInAs, PEOPLE.simran, '/today');

  await test.step('the Status control sends it and the toast names the PM', async () => {
    const table = await priorityTable(simran);
    await rowOf(simran, table, BLOCKED).getByRole('button', { name: BLOCKED, exact: true }).click();
    const window = simran.getByRole('dialog', { name: BLOCKED });
    const status = window.getByRole('group', { name: 'Status' });
    const sent = simran.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/api/project-tasks/${ids.task}/work-status`,
    );
    await status.getByRole('button', { name: 'Blocked', exact: true }).click();
    const answer = await sent;
    expect(answer.status()).toBe(200);
    expect((await answer.json()).data).toMatchObject({
      workStatus: { status: 'blocked', byName: PEOPLE.simran.name },
      changed: true,
      toldNames: [PEOPLE.pm.name],
    });
    const toast = toasts(simran)
      .getByRole('listitem')
      .filter({ hasText: 'Status changed to Blocked.' });
    await expect(toast).toContainText(`${PEOPLE.pm.name} gets a notification.`);
    await expect(status.getByRole('button', { name: 'Blocked', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await simran.keyboard.press('Escape');
    await expect(window).toHaveCount(0);
  });

  const link = `/my-tasks?view=given&tab=blocked&task=${ids.task}`;

  await test.step("the PM's notice, and nobody else's", async () => {
    const [notice] = await notificationsFor(PEOPLE.pm.email, { type: TYPE });
    expect(notice).toMatchObject({
      title: `${PEOPLE.simran.name} says a task is blocked`,
      body: `${BLOCKED} · ${STORE}. Open it to help.`,
      link,
    });
    expect(await notificationsFor(PEOPLE.simran.email, { type: TYPE })).toEqual([]);
    expect(await notificationsFor(PEOPLE.neha.email, { type: TYPE })).toEqual([]);
  });

  await test.step('the bell opens Given by me on the Blocked tab with the window', async () => {
    const pm = await openAs(signInAs, PEOPLE.pm, '/team');
    await pm.getByRole('button', { name: /^Notifications/ }).click();
    const item = pm
      .getByRole('dialog', { name: 'Notifications' })
      .getByRole('link', { name: new RegExp(`^${PEOPLE.simran.name} says a task is blocked`) })
      .first();
    await expect(item).toContainText(`${BLOCKED} · ${STORE}. Open it to help.`);
    await item.click();
    await expect(pm).toHaveURL(new RegExp(`${link.replace(/[?]/g, '\\?')}$`));
    await expect(
      pm.getByRole('tablist', { name: 'Task status' }).getByRole('tab', { name: /^Blocked\b/ }),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(pm.getByRole('dialog', { name: BLOCKED })).toBeVisible();
    expect(problemsOf(pm), 'console and page errors').toEqual([]);
  });
  expect(problemsOf(simran), 'console and page errors').toEqual([]);
});

test("Simran's Today puts overdue first, then due today", async ({ signInAs }) => {
  const simran = await openAs(signInAs, PEOPLE.simran, '/today');
  const table = await priorityTable(simran);
  const overdue = await taskByTitle(ids.store, OVERDUE);
  const late = daysFrom(overdue.dueDate, today);
  expect(late, `${OVERDUE} is overdue`).toBeGreaterThan(1);

  await test.step('the tags', async () => {
    await expect(rowOf(simran, table, OVERDUE)).toContainText(`${late} days late`);
    await expect(rowOf(simran, table, DUE_TODAY)).toContainText('Due today');
  });

  await test.step('the bands: overdue, due today, the rest; Reported done not lifted', async () => {
    const rows = table.locator('tbody tr');
    const titles = [];
    const bands = [];
    for (const row of await rows.all()) {
      const text = await row.innerText();
      const status = (await (await cellUnder(table, row, 'Status')).innerText()).trim();
      titles.push(text);
      if (status.startsWith('Reported done')) bands.push(2);
      else if (/\d+ days? late/.test(text)) bands.push(0);
      else if (text.includes('Due today')) bands.push(1);
      else bands.push(2);
    }
    expect(bands, `the bands of ${titles.length} rows`).toEqual([...bands].sort((a, b) => a - b));
    const at = (title) => titles.findIndex((text) => text.includes(title));
    expect(at(OVERDUE)).toBeLessThan(at(DUE_TODAY));
    expect(titles[0]).not.toContain(REPORTED);
    // Monday to Thursday nothing else is due by today ("Checkout fix before client demo", P1, is
    // due on Friday): the two demo tasks lead.
    if (isoWeekday(today) <= 4) {
      expect(titles[0]).toContain(OVERDUE);
      expect(titles[1]).toContain(DUE_TODAY);
    }
  });

  await test.step('/today#priority-tasks brings the card into view', async () => {
    await simran.setViewportSize({ width: 1440, height: 600 });
    await open(simran, '/today#priority-tasks');
    await expect(simran.locator('#priority-tasks')).toBeInViewport();
  });
  expect(problemsOf(simran), 'console and page errors').toEqual([]);
});

test("the PM sees Ankit's blocked line first in Tasks to watch", async ({ signInAs }) => {
  const pm = await openAs(signInAs, PEOPLE.pm, `/team/${ids.ankit}`);
  await expect(pm.getByRole('heading', { level: 1 })).toHaveText(ANKIT.name);
  const card = cardOf(pm, 'Tasks to watch');
  await expect(card).toContainText('Blocked first. In progress for 5 days or more are flagged');
  const first = card.getByRole('listitem').first();
  await expect(first).toContainText(WATCHED);
  await expect(first).toContainText('Blocked');
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});

test('on a phone neither page scrolls sideways', async ({ signInAs }) => {
  const pm = await signInAs(PEOPLE.pm);
  await stubAi(pm);
  await pm.setViewportSize({ width: 390, height: 844 });
  await open(pm, `/team/${ids.ankit}`);
  await expect(cardOf(pm, 'Tasks to watch')).toContainText(WATCHED);
  await expectNoSidewaysScroll(pm, "Ankit's page at 390 px");

  const simran = await signInAs(PEOPLE.simran);
  await stubAi(simran);
  await simran.setViewportSize({ width: 390, height: 844 });
  await open(simran, '/today');
  await expect(simran.getByRole('region', { name: 'Priority tasks' })).toContainText(OVERDUE);
  await expectNoSidewaysScroll(simran, "Simran's Today at 390 px");
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
  expect(problemsOf(simran), 'console and page errors').toEqual([]);
});
