// CONTRACT 29 (Daybook 1.14): My tasks keeps completed tasks under status tabs, PMs and Admins get
// Given by me, and a task has a work status its person sets in the task window or their daily
// report says. The owner's own scenarios, end to end:
//
// 1. The CEO (an Admin who doesn't track attendance) reads his tabs: each count is the rows it
//    shows, Left, Right, Home and End move between them, the period "Last 7 days" changes the
//    Completed count and the address, Group by Status, the project select and the search "#80",
//    and the address survives a reload.
// 2. He takes Simran Kaur's "Test on phones" with Assign to me and ticks it on My tasks: the row
//    turns Completed and stays, in the Completed group with "by you"; Undo brings it back, a second
//    tick and Reopen open it again. It goes back to Simran.
// 3. Simran picks Status In progress, Blocked, then Done for "Go live" in the task window on Today;
//    the PM sees each chip in Given by me, on Blocked (CONTRACT 30) and on Done the toast names the
//    PM (In progress tells nobody), and on Done his bell says
//    "Simran Kaur says a task is done". The notice opens Given by me, Reported done, with the
//    window open; he closes it, presses Mark complete (the row leaves, Completed counts one more)
//    and Undo brings it back. The PM then sets it back to Pending.
// 4. The CEO gives Ankit Rana a task on acme-seo. Ankit opens it from Today, adds it to his to-do
//    and ticks it: the chip stays Pending and nobody is told. He submits the daily report with that
//    line: the CEO's home card says "Reported done (1)", his bell has the notice, Given by me shows
//    it Reported done, and Mark complete in the window moves it to Completed. The task is deleted.
// 5. A phone (390 px) never scrolls sideways and the tabs scroll inside themselves; Given by me is
//    a stacked list at 1280 px and a table at 1440 px.
//
// Ankit is the person of scenario 4: the demo leaves him checked in today with a draft report, and
// my-settings.spec.js, the only other spec that uses him, runs before this one. "Test on phones"
// and "Go live" on acme-store have no report lines in the demo, so no line of today can outrank the
// statuses set here (db/demo/myTasks.js). Every /api/ai/** request is answered in the browser.
import {
  closeDemoData,
  companyToday,
  completedTask,
  notificationsFor,
  projectIdByName,
  taskByTitle,
  userIdByEmail,
} from './support/demoData.js';
import {
  PEOPLE,
  cellUnder,
  dayMonthShort,
  dayShort,
  expect,
  open,
  problemsOf,
  signIn,
  test,
  toasts,
} from './support/fixtures.js';
import { expectNoSidewaysScroll } from './support/board.js';
import { stubAi, write } from './support/projectPlan.js';

test.describe.configure({ mode: 'serial' });

const STORE = 'acme-store';
const SEO = 'acme-seo';
const TAKEN = 'Test on phones'; // Simran's on acme-store, open, Pending, no report lines
const SAID = 'Go live'; // Simran's on acme-store (iwilltillimwell has one too), added by the PM
const GIVEN = 'Send the SEO audit to Acme'; // added here by the CEO for Ankit, deleted at the end
const ANKIT = { email: 'ankit@company.com', name: 'Ankit Rana' };
const REPORTED = 'Approve the link building budget'; // the CEO's Reported done task on acme-seo
const REPORTED_DONE = 'project_task.reported_done';
const TABS = ['All', 'Pending', 'In progress', 'Blocked', 'Reported done', 'Completed'];
const HINT =
  "Pick Done when it's finished. A ticked to-do counts only when you submit your daily report.";

const ids = { store: null, seo: null, taken: null, said: null, given: null };
let today;

test.beforeAll(async () => {
  ids.store = await projectIdByName(STORE);
  ids.seo = await projectIdByName(SEO);
  ids.taken = (await taskByTitle(ids.store, TAKEN)).id;
  ids.said = (await taskByTitle(ids.store, SAID)).id;
  today = await companyToday();
});

test.afterAll(async ({ browser, baseURL }) => {
  // Scenario 4's task goes even when a step failed half way.
  if (ids.given) {
    const context = await browser.newContext({ baseURL });
    await signIn(context, PEOPLE.ceo.email, baseURL);
    await context.request.delete(`/api/project-tasks/${ids.given}`, {
      headers: { Origin: new URL(baseURL).origin },
    });
    await context.close();
  }
  await closeDemoData();
});

/** Signs in with every AI request stubbed, and opens a path. */
async function openAs(signInAs, person, path) {
  const page = await signInAs(person);
  await stubAi(page);
  await open(page, path);
  return page;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Simran" from "Simran Kaur", as the rows write the person (myTasksWords.firstName). */
const firstName = (name) => name.trim().split(/\s+/)[0];

const tablist = (page) => page.getByRole('tablist', { name: 'Task status' });
/** A status tab by its word ("Pending, 8 tasks" to screen readers). */
const tab = (page, word) => tablist(page).getByRole('tab', { name: new RegExp(`^${word}\\b`) });
/** The number a tab shows, from its words (", 8 tasks", ", 1 task", ", no tasks"). */
async function countOf(page, word) {
  const text = (await tab(page, word).textContent()) ?? '';
  const match = /, (\d+|no) tasks?/.exec(text);
  if (!match) throw new Error(`No count in the ${word} tab: "${text}"`);
  return match[1] === 'no' ? 0 : Number(match[1]);
}
/** The panel's table (Mine or Given by me). */
const list = (page, name = 'My tasks') => page.locator('#mt-panel').getByRole('table', { name });
/** A task's row in the table, by its id. */
const rowOf = (table, id) => table.locator(`[data-flip="mine:${id}"]`);
/** The rows the table shows (not its group rows). */
const rowsIn = (table) => table.locator('[data-flip^="mine:"]');
/** A row's Status cell (its chip and the day of the status). */
const statusIn = (table, row) => cellUnder(table, row, 'Status');
/** The group each task's row sits under, by id: { 38: 'Completed' }. */
const groupsOf = (table) =>
  table.evaluate((element) => {
    const groups = {};
    for (const body of element.tBodies) {
      const words = body.querySelector('th[scope="rowgroup"] > span')?.textContent.trim() ?? '';
      for (const row of body.querySelectorAll('[data-flip^="mine:"]')) {
        groups[row.getAttribute('data-flip').slice('mine:'.length)] = words;
      }
    }
    return groups;
  });
/** The group labels of the table, in order. */
const groupLabels = (table) =>
  table
    .locator('th[scope="rowgroup"]')
    .evaluateAll((heads) => heads.map((head) => head.querySelector('span')?.textContent.trim()));

/** The When group a due date falls in (CONTRACT 28, whenOf), for the company today. */
function whenGroup(due) {
  if (!due) return 'No date';
  if (due < today) return 'Overdue';
  if (due === today) return 'Today';
  const at = new Date(`${today}T00:00:00Z`);
  const sunday = new Date(at.getTime() + ((7 - at.getUTCDay()) % 7) * 86_400_000);
  return due <= sunday.toISOString().slice(0, 10) ? 'This week' : 'Later';
}

/** The answer of a status change of one task (`POST /api/project-tasks/<id>/status`). */
const statusSent = (page, id) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `/api/project-tasks/${id}/status`,
  );
/** The answer of a work status press (`POST /api/project-tasks/<id>/work-status`). */
const workStatusSent = (page, id) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `/api/project-tasks/${id}/work-status`,
  );

/** Opens the bell and its notice about a task, by the notice's title. */
async function noticeInBell(page, title) {
  await page.getByRole('button', { name: /^Notifications/ }).click();
  return page
    .getByRole('dialog', { name: 'Notifications' })
    .getByRole('link', { name: new RegExp(`^${escape(title)}`) })
    .first();
}

test('the CEO’s tabs: counts, keys, the period and a reload', async ({ signInAs }) => {
  const page = await openAs(signInAs, PEOPLE.ceo, '/my-tasks');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('My tasks');
  await expect(page.getByRole('group', { name: 'Whose tasks' }).getByRole('button')).toHaveText([
    'Mine',
    'Given by me',
  ]);
  await expect(tablist(page).getByRole('tab')).toHaveCount(TABS.length);
  for (const [index, word] of TABS.entries()) {
    await expect(tablist(page).getByRole('tab').nth(index)).toHaveAccessibleName(
      new RegExp(`^${word}\\b`),
    );
  }
  await expect(tab(page, 'All')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'Completed')).toHaveAccessibleName(/in the last 30 days$/);

  await test.step('each tab shows as many rows as its count', async () => {
    const table = list(page);
    const counts = {};
    for (const word of TABS) {
      await tab(page, word).click();
      await expect(tab(page, word)).toHaveAttribute('aria-selected', 'true');
      counts[word] = await countOf(page, word);
      if (counts[word] > 0) await expect(rowsIn(table)).toHaveCount(counts[word]);
      else await expect(table).toHaveCount(0);
    }
    const open = counts.Pending + counts['In progress'] + counts.Blocked + counts['Reported done'];
    expect(counts.All, 'All is every open task plus the completed ones').toBe(
      open + counts.Completed,
    );
    // The demo's: one in each open tab, two completed in the last 30 days (2 and 12 days ago).
    expect(counts).toEqual({
      All: 6,
      Pending: 1,
      'In progress': 1,
      Blocked: 1,
      'Reported done': 1,
      Completed: 2,
    });
    await expect(page).toHaveURL(/\/my-tasks\?tab=completed$/);
    await expect(rowsIn(table).first()).toContainText(/Completed \d+ \w+ by you/);
  });

  await test.step('Left, Right, Home and End move between the tabs', async () => {
    await tab(page, 'Completed').focus();
    await page.keyboard.press('ArrowLeft');
    await expect(tab(page, 'Reported done')).toBeFocused();
    await expect(tab(page, 'Reported done')).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/\?tab=reported-done$/);
    await page.keyboard.press('Home');
    await expect(tab(page, 'All')).toBeFocused();
    await expect(page).toHaveURL(/\/my-tasks$/);
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'Pending')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('End');
    await expect(tab(page, 'Completed')).toBeFocused();
    await expect(tab(page, 'Completed')).toHaveAttribute('aria-selected', 'true');
    // Only the selected tab is in the Tab order.
    await expect(tablist(page).locator('[role="tab"][tabindex="0"]')).toHaveCount(1);
  });

  await test.step('?tab=completed survives a reload; Last 7 days changes the count', async () => {
    await open(page, '/my-tasks?tab=completed');
    await expect(tab(page, 'Completed')).toHaveAttribute('aria-selected', 'true');
    expect(await countOf(page, 'Completed')).toBe(2);
    const period = page.getByRole('combobox', { name: 'Completed' });
    await expect(period).toHaveValue('30d');
    await period.selectOption({ label: 'Last 7 days' });
    await expect(page).toHaveURL(/\?tab=completed&period=7d$/);
    await expect.poll(() => countOf(page, 'Completed')).toBe(1);
    await expect(tab(page, 'Completed')).toHaveAccessibleName(/in the last 7 days$/);
    await expect(rowsIn(list(page))).toHaveCount(1);

    await open(page, '/my-tasks?tab=completed&period=7d');
    await expect(tab(page, 'Completed')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('combobox', { name: 'Completed' })).toHaveValue('7d');
    expect(await countOf(page, 'Completed')).toBe(1);
    // All time lists every completed task.
    await page.getByRole('combobox', { name: 'Completed' }).selectOption('all');
    await expect(page).toHaveURL(/\?tab=completed&period=all$/);
    await expect.poll(() => countOf(page, 'Completed')).toBe(3);
  });
  expect(problemsOf(page), 'console and page errors').toEqual([]);
});

test('Group by Status, the project select and the search "#80" stay in the address', async ({
  signInAs,
}) => {
  const page = await openAs(signInAs, PEOPLE.ceo, '/my-tasks?period=all');
  const table = list(page);
  const groupBy = page.getByRole('group', { name: 'Group by' });

  await groupBy.getByRole('button', { name: 'Status' }).click();
  await expect(groupBy.getByRole('button', { name: 'Status' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page).toHaveURL(/\?period=all&group=status$/);
  await expect
    .poll(() => groupLabels(table))
    .toEqual(['Pending', 'In progress', 'Blocked', 'Reported done', 'Completed']);

  const internal = await projectIdByName('internal-tool');
  const project = page.getByRole('combobox', { name: 'Project' });
  await project.selectOption({ label: 'internal-tool' });
  await expect(page).toHaveURL(new RegExp(`\\?period=all&group=status&project=${internal}$`));
  await expect(page.locator('#mt-panel')).not.toHaveAttribute('aria-busy', 'true');
  await expect(rowsIn(table)).toHaveCount(1);
  await expect(rowsIn(table)).toContainText('Approve the hosting invoice');
  expect(await countOf(page, 'All')).toBe(1);
  expect(await countOf(page, 'Completed')).toBe(0);

  await test.step('a reload draws the same view', async () => {
    await open(page, page.url());
    await expect(page.getByRole('combobox', { name: 'Project' })).toHaveValue(String(internal));
    await expect(groupBy.getByRole('button', { name: 'Status' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('combobox', { name: 'Completed' })).toHaveValue('all');
    await expect(rowsIn(table)).toHaveCount(1);
  });

  await test.step('"#80" finds the task by its number; the counts stay', async () => {
    // #80 in the demo; read, so a demo with more tasks before it still works.
    const { id } = await taskByTitle(ids.seo, REPORTED);
    await page.getByRole('combobox', { name: 'Project' }).selectOption({ label: 'All projects' });
    await expect(page).toHaveURL(/\?period=all&group=status$/);
    await expect(rowsIn(table)).toHaveCount(7);
    await page.getByRole('searchbox', { name: 'Search my tasks' }).fill(`#${id}`);
    await expect(rowsIn(table)).toHaveCount(1);
    await expect(rowOf(table, id)).toContainText(REPORTED);
    await expect(page.getByRole('status').filter({ hasText: 'shown.' })).toHaveText(
      '1 task shown.',
    );
    expect(await countOf(page, 'All')).toBe(7);
    await expect(page).toHaveURL(/\?period=all&group=status$/);
  });
  expect(problemsOf(page), 'console and page errors').toEqual([]);
});

test('the CEO takes a task, ticks it on My tasks: it stays Completed; Undo, then Reopen', async ({
  signInAs,
  baseURL,
}) => {
  const page = await openAs(signInAs, PEOPLE.ceo, `/projects/${ids.store}`);
  const card = page.locator('li[id^="board-card-"]').filter({
    has: page.getByRole('button', { name: TAKEN, exact: true }),
  });
  await card.hover();
  const taken = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      new URL(response.url()).pathname === `/api/project-tasks/${ids.taken}`,
  );
  await card.getByRole('button', { name: `Assign ${TAKEN} to me`, exact: true }).click();
  expect((await taken).status()).toBe(200);
  await expect(toasts(page).getByText(`${TAKEN} is now yours.`)).toBeVisible();

  await open(page, '/my-tasks');
  const table = list(page);
  const row = rowOf(table, ids.taken);
  const { dueDate } = await taskByTitle(ids.store, TAKEN);
  const home = whenGroup(dueDate);
  await expect(await statusIn(table, row)).toHaveText('Pending');
  expect((await groupsOf(table))[ids.taken]).toBe(home);
  const before = { all: await countOf(page, 'All'), pending: await countOf(page, 'Pending') };
  const completed = await countOf(page, 'Completed');

  await test.step('the tick: Completed, by you, in the Completed group', async () => {
    const done = statusSent(page, ids.taken);
    await row.getByRole('checkbox', { name: `Done: ${TAKEN}` }).click();
    expect((await done).status()).toBe(200);
    const toast = toasts(page).getByRole('status').filter({ hasText: 'Marked done.' });
    await expect(toast).toContainText('Find it in the Completed tab.');
    await expect(row).toContainText(`Completed ${dayMonthShort(today)} by you`);
    await expect(row.getByRole('checkbox', { name: `Done: ${TAKEN}` })).toBeChecked();
    await expect.poll(async () => (await groupsOf(table))[ids.taken]).toBe('Completed');
    await expect(await statusIn(table, row)).toHaveText(/^Completed/);
    await expect.poll(() => countOf(page, 'Completed')).toBe(completed + 1);
    expect(await countOf(page, 'Pending')).toBe(before.pending - 1);
    expect(await countOf(page, 'All')).toBe(before.all);
    expect((await completedTask(TAKEN, ids.store)).status).toBe('done');

    const undone = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === `/api/project-tasks/${ids.taken}/status` &&
        response.request().postDataJSON()?.undo === true,
    );
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await undone).request().postDataJSON()).toEqual({ status: 'open', undo: true });
    await expect.poll(async () => (await groupsOf(table))[ids.taken]).toBe(home);
    await expect(row.getByRole('checkbox', { name: `Done: ${TAKEN}` })).not.toBeChecked();
    await expect(await statusIn(table, row)).toHaveText('Pending');
    await expect.poll(() => countOf(page, 'Completed')).toBe(completed);
    expect((await completedTask(TAKEN, ids.store)).status).toBe('open');
  });

  await test.step('ticked again, Reopen opens it with its status', async () => {
    const done = statusSent(page, ids.taken);
    await row.getByRole('checkbox', { name: `Done: ${TAKEN}` }).click();
    expect((await done).status()).toBe(200);
    await expect.poll(async () => (await groupsOf(table))[ids.taken]).toBe('Completed');
    const reopened = statusSent(page, ids.taken);
    await row.getByRole('button', { name: `Reopen ${TAKEN}`, exact: true }).click();
    const answer = await reopened;
    expect(answer.request().postDataJSON()).toEqual({ status: 'open' });
    expect((await answer.json()).data.workStatus?.status ?? 'pending').toBe('pending');
    await expect(toasts(page).getByText('Reopened.', { exact: true })).toBeVisible();
    await expect.poll(async () => (await groupsOf(table))[ids.taken]).toBe(home);
    await expect(await statusIn(table, row)).toHaveText('Pending');
    await expect.poll(() => countOf(page, 'Completed')).toBe(completed);
    expect((await completedTask(TAKEN, ids.store)).status).toBe('open');
  });

  await test.step('the task goes back to Simran', async () => {
    const back = await write(page, baseURL, 'patch', `/api/project-tasks/${ids.taken}`, {
      assigneeId: await userIdByEmail(PEOPLE.simran.email),
    });
    expect(back.status()).toBe(200);
  });
  expect(problemsOf(page), 'console and page errors').toEqual([]);
});

test('Simran sets In progress, Blocked, then Done; the PM sees each and completes it', async ({
  signInAs,
  setWorkStatus,
}) => {
  const simran = await openAs(signInAs, PEOPLE.simran, '/today');
  const pm = await openAs(signInAs, PEOPLE.pm, `/my-tasks?view=given&tab=pending`);
  const given = list(pm, 'Tasks you gave');
  await expect(rowOf(given, ids.said)).toBeVisible();

  const priority = simran.getByRole('table', { name: 'Priority tasks' });
  const todayRow = priority
    .getByRole('row')
    .filter({ hasText: STORE })
    .filter({ has: simran.getByRole('button', { name: SAID, exact: true }) });
  const statusCell = await cellUnder(priority, todayRow, 'Status');
  await expect(statusCell).toHaveText('Pending');
  await todayRow.getByRole('button', { name: SAID, exact: true }).click();
  const window = simran.getByRole('dialog', { name: SAID });
  const buttons = window.getByRole('group', { name: 'Status' });
  await expect(buttons.getByRole('button')).toHaveText([
    'Pending',
    'In progress',
    'Blocked',
    'Done',
  ]);
  await expect(buttons.getByRole('button', { name: 'Pending' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(window.getByText(HINT)).toBeVisible();

  // CONTRACT 30: Blocked tells the task's creator and the project's PM (here both the PM).
  for (const [word, tabKey, tabWord, told] of [
    ['In progress', 'in-progress', 'In progress', []],
    ['Blocked', 'blocked', 'Blocked', [PEOPLE.pm.name]],
  ]) {
    await test.step(`${word}: the toast, and the PM's chip`, async () => {
      const sent = workStatusSent(simran, ids.said);
      await buttons.getByRole('button', { name: word }).click();
      const answer = await sent;
      expect(answer.status()).toBe(200);
      expect((await answer.json()).data).toMatchObject({ changed: true, toldNames: told });
      await expect(
        toasts(simran).getByText(`Status changed to ${word}.`, { exact: true }),
      ).toBeVisible();
      const toast = toasts(simran)
        .getByRole('listitem')
        .filter({ hasText: `Status changed to ${word}.` });
      if (told.length) await expect(toast).toContainText(`${told[0]} gets a notification.`);
      else await expect(toast).not.toContainText('gets a notification.');
      await expect(buttons.getByRole('button', { name: word })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(window).toContainText(`Set by you on ${dayShort(today)}`);

      await open(pm, `/my-tasks?view=given&tab=${tabKey}`);
      await expect(tab(pm, tabWord)).toHaveAttribute('aria-selected', 'true');
      await expect(await statusIn(given, rowOf(given, ids.said))).toHaveText(
        new RegExp(`^${word}`),
      );
    });
  }

  await test.step('Done: "Reported as done." names the PM, and Today keeps the row', async () => {
    const sent = workStatusSent(simran, ids.said);
    await buttons.getByRole('button', { name: 'Done' }).click();
    const answer = await sent;
    expect(answer.status()).toBe(200);
    expect((await answer.json()).data.toldNames).toEqual([PEOPLE.pm.name]);
    const toast = toasts(simran).getByRole('listitem').filter({ hasText: 'Reported as done.' });
    await expect(toast).toContainText(`${PEOPLE.pm.name} gets a notification.`);
    await expect(window.getByText('Waiting for the PM or an Admin to complete it.')).toBeVisible();
    await expect(window.getByText(HINT)).toHaveCount(0);
    await simran.keyboard.press('Escape');
    await expect(window).toHaveCount(0);
    await expect(statusCell).toHaveText(/^Reported done/);
  });

  await test.step('the PM’s bell opens Given by me, Reported done, with the window', async () => {
    const [notice] = await notificationsFor(PEOPLE.pm.email, { type: REPORTED_DONE });
    expect(notice).toMatchObject({
      title: `${PEOPLE.simran.name} says a task is done`,
      body: `${SAID} · ${STORE}. Open it to complete it.`,
      link: `/my-tasks?view=given&tab=reported-done&task=${ids.said}`,
    });
    // Never the person who said it.
    expect(await notificationsFor(PEOPLE.simran.email, { type: REPORTED_DONE })).toEqual([]);

    await open(pm, '/team');
    const item = await noticeInBell(pm, `${PEOPLE.simran.name} says a task is done`);
    await expect(item).toContainText(`${SAID} · ${STORE}. Open it to complete it.`);
    await item.click();
    await expect(pm).toHaveURL(
      new RegExp(`/my-tasks\\?view=given&tab=reported-done&task=${ids.said}$`),
    );
    const window = pm.getByRole('dialog', { name: SAID });
    await expect(window).toBeVisible();
    await expect(window.getByRole('button', { name: 'Mark complete' })).toBeVisible();
    await pm.keyboard.press('Escape');
    await expect(window).toHaveCount(0);
    await expect(pm).toHaveURL(/\/my-tasks\?view=given&tab=reported-done$/);
    await expect(tab(pm, 'Reported done')).toHaveAttribute('aria-selected', 'true');
    await expect(
      rowOf(given, ids.said).getByRole('button', { name: SAID, exact: true }),
    ).toBeFocused();
    await expect(rowOf(given, ids.said)).toContainText(
      `${firstName(PEOPLE.simran.name)} says it is done · ${dayShort(today)}`,
    );
  });

  await test.step('Mark complete: the row leaves the tab; Undo brings it back', async () => {
    const reported = await countOf(pm, 'Reported done');
    const completed = await countOf(pm, 'Completed');
    const done = statusSent(pm, ids.said);
    await rowOf(given, ids.said)
      .getByRole('button', { name: `Mark ${SAID} complete`, exact: true })
      .click();
    expect((await done).request().postDataJSON()).toEqual({ status: 'done' });
    const toast = toasts(pm).getByRole('status').filter({ hasText: 'Marked complete.' });
    await expect(toast).toContainText('Find it in the Completed tab.');
    await expect(rowOf(given, ids.said)).toHaveCount(0);
    await expect.poll(() => countOf(pm, 'Completed')).toBe(completed + 1);
    expect(await countOf(pm, 'Reported done')).toBe(reported - 1);
    expect(await completedTask(SAID, ids.store)).toMatchObject({
      status: 'done',
      doneBy: PEOPLE.pm.name,
    });

    const undone = statusSent(pm, ids.said);
    await toast.getByRole('button', { name: 'Undo' }).click();
    expect((await undone).request().postDataJSON()).toEqual({ status: 'open', undo: true });
    await expect(rowOf(given, ids.said)).toBeVisible();
    await expect(await statusIn(given, rowOf(given, ids.said))).toHaveText(/^Reported done/);
    await expect.poll(() => countOf(pm, 'Reported done')).toBe(reported);
    expect(await countOf(pm, 'Completed')).toBe(completed);
  });

  await test.step('the PM sets it back to Pending', async () => {
    const answer = await setWorkStatus(PEOPLE.pm.email, ids.said, 'pending');
    expect(answer.status).toBe(200);
    expect(answer.body.data.workStatus.status).toBe('pending');
  });
  for (const page of [simran, pm]) {
    expect(problemsOf(page), 'console and page errors').toEqual([]);
  }
});

test('a to-do tick tells no one; the submitted report does, and the CEO completes it', async ({
  signInAs,
  baseURL,
}) => {
  const ceo = await openAs(signInAs, PEOPLE.ceo, '/overview');
  const ankitId = await userIdByEmail(ANKIT.email);
  const added = await write(ceo, baseURL, 'post', `/api/projects/${ids.seo}/tasks`, {
    title: GIVEN,
    priority: 'p1',
    assigneeId: ankitId,
  });
  expect(added.status(), await added.text()).toBe(201);
  ids.given = (await added.json()).data.id;
  const told = async () =>
    (await notificationsFor(PEOPLE.ceo.email, { type: REPORTED_DONE })).filter((notice) =>
      notice.body?.startsWith(`${GIVEN} · `),
    );

  const ankit = await openAs(signInAs, ANKIT, '/today');
  const priority = ankit.getByRole('table', { name: 'Priority tasks' });
  const todayRow = priority
    .getByRole('row')
    .filter({ has: ankit.getByRole('button', { name: GIVEN, exact: true }) });
  const statusCell = await cellUnder(priority, todayRow, 'Status');

  await test.step('Ankit opens it from Today, adds it to the to-do and ticks it', async () => {
    await expect(statusCell).toHaveText('Pending');
    await todayRow.getByRole('button', { name: GIVEN, exact: true }).click();
    const window = ankit.getByRole('dialog', { name: GIVEN });
    await expect(window.getByRole('group', { name: 'Status' })).toBeVisible();
    await expect(window.getByText(HINT)).toBeVisible();
    await window.getByRole('button', { name: 'Add to to-do' }).click();
    await expect(window.getByText('In to-do')).toBeVisible();
    await ankit.keyboard.press('Escape');
    await expect(window).toHaveCount(0);

    const todo = ankit.getByRole('region', { name: "Today's to-do" });
    const tick = todo
      .getByRole('group', { name: SEO, exact: true })
      .getByRole('checkbox', { name: `Done: ${GIVEN}` });
    const saved = ankit.waitForResponse(
      (response) =>
        /^\/api\/me\/todo\/lines\/\d+$/.test(new URL(response.url()).pathname) &&
        response.request().method() === 'PATCH',
    );
    await tick.check();
    expect((await saved).status()).toBe(200);
    await expect(tick).toBeChecked();
  });

  await test.step('the tick changes no chip and tells nobody', async () => {
    await open(ankit, '/today');
    await expect(statusCell).toHaveText('Pending');
    expect(await told()).toEqual([]);
    expect((await completedTask(GIVEN)).status).toBe('open');
  });

  await test.step('Ankit submits the report with that line', async () => {
    await open(ankit, '/report');
    const card = ankit.getByRole('region', { name: SEO, exact: true });
    // Its box is "Task 5 for acme-seo, linked to the Priority 1 task …": found by its text.
    const titles = await card
      .locator('input[aria-label^="Task "]')
      .evaluateAll((boxes) => boxes.map((box) => box.value));
    const at = titles.indexOf(GIVEN);
    expect(at, `${GIVEN} is a line of ${SEO}`).toBeGreaterThanOrEqual(0);
    await expect(
      card.getByRole('combobox', { name: `Status of task ${at + 1} for ${SEO}` }),
    ).toHaveValue('done');
    const hours = card.getByLabel(`Hours for ${SEO}`);
    if (!(await hours.inputValue())) await hours.fill('1');
    const submitted = ankit.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/reports\/\d+\/submit$/.test(new URL(response.url()).pathname),
      { timeout: 60_000 },
    );
    await ankit.getByRole('button', { name: 'Submit report', exact: true }).click();
    expect((await submitted).ok()).toBe(true);
    await expect(toasts(ankit)).toContainText('Report submitted');
  });

  await test.step('the CEO and the PM are told once; Today says Reported done', async () => {
    const notices = await told();
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({
      title: `${ANKIT.name} says a task is done`,
      body: `${GIVEN} · ${SEO}. Open it to complete it.`,
      link: `/my-tasks?view=given&tab=reported-done&task=${ids.given}`,
    });
    const pm = (await notificationsFor(PEOPLE.pm.email, { type: REPORTED_DONE })).filter((notice) =>
      notice.body?.startsWith(`${GIVEN} · `),
    );
    expect(pm.map((notice) => notice.link)).toEqual([`/projects/${ids.seo}?task=${ids.given}`]);
    expect(await notificationsFor(ANKIT.email, { type: REPORTED_DONE })).toEqual([]);
    await open(ankit, '/today');
    await expect(statusCell).toHaveText(/^Reported done/);
  });

  await test.step('the CEO: "Reported done (1)", the bell, then Mark complete', async () => {
    await open(ceo, '/overview');
    const link = ceo.getByRole('link', { name: /^Reported done \(1\)\s*, tasks you gave$/ });
    await expect(link).toHaveAttribute('href', '/my-tasks?view=given&tab=reported-done');

    const item = await noticeInBell(ceo, `${ANKIT.name} says a task is done`);
    await item.click();
    await expect(ceo).toHaveURL(
      new RegExp(`/my-tasks\\?view=given&tab=reported-done&task=${ids.given}$`),
    );
    const given = list(ceo, 'Tasks you gave');
    await expect(rowOf(given, ids.given)).toContainText(
      `${firstName(ANKIT.name)} says it is done · ${dayShort(today)}`,
    );
    const completed = await countOf(ceo, 'Completed');
    const window = ceo.getByRole('dialog', { name: GIVEN });
    const done = statusSent(ceo, ids.given);
    await window.getByRole('button', { name: 'Mark complete' }).click();
    expect((await done).request().postDataJSON()).toEqual({ status: 'done' });
    await expect(
      toasts(ceo).getByRole('status').filter({ hasText: 'Marked complete.' }),
    ).toContainText('Find it in the Completed tab.');
    await expect(window.getByRole('button', { name: 'Reopen' })).toBeVisible();
    await ceo.keyboard.press('Escape');
    await expect(window).toHaveCount(0);
    await expect(rowOf(given, ids.given)).toHaveCount(0);
    await expect.poll(() => countOf(ceo, 'Completed')).toBe(completed + 1);

    await tab(ceo, 'Completed').click();
    await expect(rowOf(given, ids.given)).toContainText(`Completed ${dayMonthShort(today)} by you`);
    expect(await completedTask(GIVEN)).toMatchObject({ status: 'done', doneBy: PEOPLE.ceo.name });
  });

  await test.step('the task goes', async () => {
    const removed = await write(ceo, baseURL, 'delete', `/api/project-tasks/${ids.given}`);
    expect(removed.status()).toBe(200);
    ids.given = null;
  });
  for (const page of [ceo, ankit]) {
    expect(problemsOf(page), 'console and page errors').toEqual([]);
  }
});

test('no sideways scroll on a phone; Given by me stacks at 1280 px and is a table at 1440', async ({
  signInAs,
}) => {
  const page = await signInAs(PEOPLE.pm);
  await stubAi(page);

  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/my-tasks', '/my-tasks?view=given&tab=completed']) {
    await test.step(`${path} at 390 px`, async () => {
      await open(page, path);
      await expectNoSidewaysScroll(page, `${path} at 390 px`);
      const sizes = await tablist(page).evaluate((element) => {
        const selected = element.querySelector('[aria-selected="true"]').getBoundingClientRect();
        const box = element.getBoundingClientRect();
        return {
          scrolls: element.scrollWidth > element.clientWidth,
          inView: selected.left >= box.left - 1 && selected.right <= box.right + 1,
        };
      });
      expect(sizes.scrolls, 'the tabs scroll inside themselves').toBe(true);
      expect(sizes.inView, 'the selected tab is in view').toBe(true);
    });
  }

  for (const [width, table] of [
    [1280, false],
    [1440, true],
  ]) {
    await test.step(`Given by me at ${width} px`, async () => {
      await page.setViewportSize({ width, height: 1000 });
      await open(page, '/my-tasks?view=given');
      const panel = page.locator('#mt-panel');
      if (table) {
        await expect(panel.getByRole('table', { name: 'Tasks you gave' })).toBeVisible();
        await expect(panel.getByRole('heading', { level: 3 })).toHaveCount(0);
      } else {
        await expect(panel.getByRole('table', { name: 'Tasks you gave' })).toBeHidden();
        await expect(panel.getByRole('heading', { name: 'Completed', level: 3 })).toBeVisible();
      }
      await expectNoSidewaysScroll(page, `Given by me at ${width} px`);
    });
  }
  expect(problemsOf(page), 'console and page errors').toEqual([]);
});
