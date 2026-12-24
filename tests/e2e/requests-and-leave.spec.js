// CONTRACT 33 (Daybook 1.16): My leave and one Requests page, end to end on the demo data (Tests,
// E2e). The demo's views are db/demo/requestViews.js: Neha saw Harsh's hours request today at
// 10:12, Anjali the three waiting leave requests, Meera Ankit's report edit.
//
// 1. Harsh Vardhan (employee): My leave sits after My log; it shows the three numbers and, under
//    Waiting, his hours request with "Seen by HR, today at 10:12"; Enter on a Status pill keeps
//    the focus on it; last year shows "Taken in Y".
// 2. Anjali Bose (HR): Harsh's leave card says "Seen by Neha" and has no New tag.
// 3. Neha marks a day of leave for Harsh (API): his bell opens /leave?entry= with focus on the row
//    (the leave is taken away again). Harsh cancels his hours request: it moves to Earlier.
// 4. Sahil Khan asks to work from home (askWfh). Neha Gupta (HR): Requests has leave, work from
//    home and correction cards, soonest day first, and New on Sahil's card; once the page told the
//    server (POST /api/request-views), a reload has no New on it. She approves Pooja's leave and
//    focus goes to the next card's title; Pooja's bell opens /leave?request= with focus on the
//    row. Attendance shows the Requests line and no request cards; /attendance#leave-requests
//    lands on it.
// 5. Meera Pillai (Admin): five pills, and Handled with its own counts.
// 6. Q51: Sahil asks for a project from his report. The CEO's bell lists "Sahil Khan asked for a
//    project: …" and opens Requests with the card; the PM is told too. The PM's page is 1.15's plus
//    New, "Seen by Meera" and the Project request tag, and its HTML and RSC payload hold no
//    leave, work from home or correction request. The CEO's Pending requests opens Requests.
//
// It never asserts "Not seen yet" (the demo day isn't the release day). The afterAll puts back
// what a failed step may leave: Sahil's work from home request, the project request, Harsh's leave.
// Every /api/ai/** request is answered in the browser.
import { addDays, isoWeekday } from '../../src/lib/time.js';
import {
  closeDemoData,
  companyToday,
  demoAnchorDate,
  leaveRequestsFor,
  notificationsFor,
  projectIdByName,
  projectRequestsFor,
  userIdByEmail,
  wfhRequestsFor,
} from './support/demoData.js';
import {
  PEOPLE,
  expect,
  open,
  problemsOf,
  sendAs,
  sidebarLinks,
  test,
  toasts,
} from './support/fixtures.js';
import { stubAi } from './support/projectPlan.js';

test.describe.configure({ mode: 'serial' });

const WFH_REASON = 'The lift in my building is being fixed that day.';
const PROJECT = 'harbourline-kiosk';
const PROJECT_NOTE = 'A kiosk app for Harbourline. The client signed this week.';
const CLEAN_UP = 'Cleaning up after an end-to-end run.';
const ROHIT = 'Rohit Verma'; // the demo's correction of the anchor day (db/demo/requests.js)
const ANKIT = 'Ankit Rana'; // the demo's report edit Meera saw

const ids = { harshHours: null, pooja: null, rahul: null, wfh: null, entry: null, project: null };
let today;
let anchor;

test.beforeAll(async () => {
  today = await companyToday();
  anchor = await demoAnchorDate();
  const waiting = async (email) =>
    (await leaveRequestsFor(email)).find((row) => row.status === 'waiting');
  // Harsh's one waiting request is the demo's hours one (stored on its carrier half, H9).
  ids.harshHours = (await waiting(PEOPLE.harsh.email))?.id ?? null;
  ids.pooja = (await waiting(PEOPLE.pooja.email))?.id ?? null;
  ids.rahul = (await waiting('rahul@company.com'))?.id ?? null;
});

test.afterAll(async ({ browser, baseURL }) => {
  const send = (email, method, path, data) => sendAs(browser, baseURL, email, method, path, data);
  const [wfh] = await wfhRequestsFor(PEOPLE.sahil.email);
  if (wfh && wfh.id === ids.wfh && wfh.status === 'pending') {
    await send(PEOPLE.sahil.email, 'POST', `/api/wfh-requests/${wfh.id}/cancel`, {});
  }
  const [project] = await projectRequestsFor(PEOPLE.sahil.email);
  if (project && project.name === PROJECT && project.status === 'pending') {
    const path = `/api/project-requests/${project.id}/decline`;
    const answer = await send(PEOPLE.pm.email, 'POST', path, { reason: CLEAN_UP });
    if (answer.status === 400) {
      const moveEntriesToProjectId = await projectIdByName('acme-store');
      await send(PEOPLE.pm.email, 'POST', path, { reason: CLEAN_UP, moveEntriesToProjectId });
    }
  }
  if (ids.entry) {
    await send(PEOPLE.neha.email, 'DELETE', `/api/leave/${ids.entry}`, { reason: CLEAN_UP });
  }
  await closeDemoData();
});

/** Signs in with every AI request stubbed. */
async function pageOf(signInAs, person) {
  const page = await signInAs(person);
  await stubAi(page);
  return page;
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

/** Opens the bell and its notice whose title starts with `title`. */
async function noticeInBell(page, title) {
  await page.getByRole('button', { name: /^Notifications/ }).click();
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return page
    .getByRole('dialog', { name: 'Notifications' })
    .getByRole('link', { name: new RegExp(`^${escaped}`) })
    .first();
}

/** The `data-request-key` of every card on Requests, in order. */
const cardKeys = (page) =>
  page
    .locator('article[data-request-key]')
    .evaluateAll((cards) => cards.map((card) => card.dataset.requestKey));

/** A My leave group (Waiting, Coming up, Earlier) by its heading id. */
const groupOf = (page, group) => page.locator(`section[aria-labelledby="leave-group-${group}"]`);

/** The labels and counts of the Request type pills: [['All', 8], ['Leave', 3], …]. */
async function pillCounts(page) {
  const names = await page
    .getByRole('group', { name: 'Request type' })
    .getByRole('link')
    .allInnerTexts();
  return names.map((name) => {
    const [, label, count] = /^(.+) \((\d+)\)$/.exec(name.trim()) ?? [];
    return [label, Number(count)];
  });
}

/** A weekday at least `days` after `from`. */
function weekdayAfter(from, days) {
  let day = addDays(from, days);
  while (isoWeekday(day) > 5) day = addDays(day, 1);
  return day;
}

test('Harsh: My leave after My log, the numbers, the steps and last year', async ({ signInAs }) => {
  test.skip(!ids.harshHours, "needs the demo's waiting hours request of Harsh");
  const harsh = await pageOf(signInAs, PEOPLE.harsh);
  await open(harsh, '/leave');

  await test.step('the sidebar has My leave after My log', async () => {
    const labels = (await sidebarLinks(harsh).allInnerTexts()).map((text) => text.trim());
    expect(labels.indexOf('My leave')).toBe(labels.indexOf('My log') + 1);
    await expect(harsh.locator('nav[aria-label="Main"] [aria-current="page"]')).toHaveText(
      'My leave',
    );
  });

  await test.step('the three numbers', async () => {
    await expect(harsh.getByRole('heading', { level: 1 })).toHaveText('My leave');
    const footer = (text) => harsh.getByText(text, { exact: true }).locator('..');
    await expect(footer('Since 1 Jan')).toContainText('Taken this year');
    await expect(harsh.getByText('Coming up', { exact: true }).first()).toBeVisible();
    // His one waiting request: 2:00 to 4:00 PM on the next working day.
    await expect(footer('1 request waiting for HR')).toContainText('2h');
    await expect(harsh.getByRole('button', { name: 'Ask for leave' })).toBeVisible();
  });

  await test.step('under Waiting, the hours request and its steps', async () => {
    const row = groupOf(harsh, 'waiting').locator(`[data-leave-key="r${ids.harshHours}"]`);
    await expect(row).toBeVisible();
    await expect(row).toContainText('Bank visit to sign my home loan papers.');
    const steps = row.getByRole('list', { name: 'Steps' });
    await expect(steps.getByRole('listitem').first()).toHaveText(/^Sent /);
    // The demo's view is at 10:12 on the anchor day; on a weekend the anchor is the Friday.
    const seen = anchor === today ? 'Seen by HR, today at 10:12' : /^Seen by HR, /;
    await expect(steps.getByRole('listitem').nth(1)).toHaveText(seen);
    await expect(steps.getByRole('listitem').last()).toHaveText('Waiting for HR');
    await expect(
      row.getByRole('button', { name: /^Cancel your leave request for / }),
    ).toBeVisible();
  });

  await test.step('Enter on a Status pill keeps the focus on it, as on Requests', async () => {
    const pills = harsh.getByRole('group', { name: 'Status' });
    const waiting = pills.getByRole('link', { name: /^Waiting \(\d+\)$/ });
    await waiting.focus();
    await harsh.keyboard.press('Enter');
    await expect(harsh).toHaveURL(/\/leave\?status=waiting$/);
    await expect(waiting).toHaveAttribute('aria-current', 'page');
    await expect(waiting).toBeFocused();
    const all = pills.getByRole('link', { name: /^All \(\d+\)$/ });
    await all.focus();
    await harsh.keyboard.press('Enter');
    await expect(harsh).toHaveURL(/\/leave$/);
    await expect(all).toHaveAttribute('aria-current', 'page');
    await expect(all).toBeFocused();
  });

  await test.step('last year shows one number', async () => {
    const year = Number(today.slice(0, 4)) - 1;
    await open(harsh, `/leave?year=${year}`);
    await expect(harsh.getByText(`Taken in ${year}`, { exact: true })).toBeVisible();
    await expect(harsh.getByText(`1 Jan – 31 Dec ${year}`, { exact: true })).toBeVisible();
    await expect(harsh.getByText('Taken this year', { exact: true })).toHaveCount(0);
    await expect(groupOf(harsh, 'waiting')).toHaveCount(0);
  });
  expect(problemsOf(harsh), 'console and page errors').toEqual([]);
});

test("Anjali: Harsh's card says Seen by Neha, and has no New tag", async ({ signInAs }) => {
  test.skip(!ids.harshHours, "needs the demo's waiting hours request of Harsh");
  const anjali = await pageOf(signInAs, PEOPLE.anjali);
  await open(anjali, '/requests?type=leave');
  const card = anjali.locator(`#request-leave-${ids.harshHours}`);
  await expect(card).toContainText(PEOPLE.harsh.name);
  await expect(card).toContainText(/Seen by Neha/);
  await expect(card.getByText('New', { exact: true })).toHaveCount(0);
  expect(problemsOf(anjali), 'console and page errors').toEqual([]);
});

test('Harsh: a bell opens My leave on its row, and Cancel moves the request to Earlier', async ({
  signInAs,
}) => {
  test.skip(!ids.harshHours, "needs the demo's waiting hours request of Harsh");
  const harsh = await pageOf(signInAs, PEOPLE.harsh);

  await test.step('Neha marks a day for him: the bell opens /leave?entry=', async () => {
    const userId = await userIdByEmail(PEOPLE.harsh.email);
    const neha = await pageOf(signInAs, PEOPLE.neha);
    await open(neha, '/attendance');
    const origin = new URL(neha.url()).origin;
    // A weekday three weeks ahead; a holiday or someone's leave there moves it a week on.
    for (let tries = 0; tries < 4 && !ids.entry; tries += 1) {
      const fromDate = weekdayAfter(today, 21 + tries * 7);
      const data = { userId, fromDate, part: 'full', paid: true, leaveType: 'casual' };
      const answer = await neha.request.post('/api/leave', { data, headers: { Origin: origin } });
      if (answer.status() === 201) ids.entry = (await answer.json()).data.id;
    }
    expect(ids.entry, 'Neha marked a day of leave for Harsh').toBeTruthy();
    const [notice] = await notificationsFor(PEOPLE.harsh.email, { type: 'leave.marked' });
    expect(notice.link).toBe(`/leave?entry=${ids.entry}`);
    await open(harsh, '/today');
    await (await noticeInBell(harsh, notice.title)).click();
    await expect(harsh).toHaveURL(new RegExp(`/leave\\?entry=${ids.entry}$`));
    await expect(harsh.locator(`#leave-e${ids.entry}-title`)).toBeFocused();
    await expect(groupOf(harsh, 'coming')).toContainText('Marked by Neha');
    const removed = await neha.request.delete(`/api/leave/${ids.entry}`, {
      data: { reason: CLEAN_UP },
      headers: { Origin: origin },
    });
    expect(removed.status()).toBe(200);
    ids.entry = null;
  });

  await test.step('Cancel: the request moves to Earlier as Cancelled', async () => {
    await open(harsh, '/leave');
    const waiting = groupOf(harsh, 'waiting');
    await waiting.getByRole('button', { name: /^Cancel your leave request for / }).click();
    const dialog = harsh.getByRole('dialog', { name: 'Cancel this request?' });
    await expect(dialog.getByRole('button', { name: 'Keep it' })).toBeFocused();
    const cancelled = posted(harsh, /^\/api\/leave-requests\/\d+\/cancel$/);
    await dialog.getByRole('button', { name: 'Cancel request' }).click();
    expect((await cancelled).status()).toBe(200);
    await expect(toasts(harsh)).toContainText('Request cancelled');
    await expect(dialog).toBeHidden();
    await expect(waiting).toHaveCount(0);
    const row = groupOf(harsh, 'earlier').locator(`[data-leave-key="r${ids.harshHours}"]`);
    await expect(row).toContainText('Cancelled');
    await expect(row.getByRole('list', { name: 'Steps' })).toContainText(
      /Cancelled by you, today at \d{1,2}:\d{2}/,
    );
    await expect(harsh.getByText('Nothing waiting', { exact: true })).toBeVisible();
  });
  expect(problemsOf(harsh), 'console and page errors').toEqual([]);
});

test('Neha: the cards soonest first, New until seen, Approve moves the focus on', async ({
  signInAs,
  askWfh,
}) => {
  test.skip(!ids.pooja || !ids.rahul, "needs the demo's waiting leave of Pooja and Rahul");
  const pooja = (await leaveRequestsFor(PEOPLE.pooja.email)).find((row) => row.id === ids.pooja);
  const asked = await askWfh(PEOPLE.sahil.email, {
    fromDate: weekdayAfter(pooja.toDate, 1),
    reason: WFH_REASON,
  });
  expect(asked.status, JSON.stringify(asked.body)).toBe(201);
  ids.wfh = asked.body.data.id;
  const neha = await pageOf(signInAs, PEOPLE.neha);
  await open(neha, '/requests');
  const wfhCard = neha.locator(`#request-wfh-${ids.wfh}`);

  await test.step('leave, work from home and correction cards, soonest day first', async () => {
    for (const kind of ['leave', 'wfh', 'correction']) {
      await expect(neha.locator(`article[data-request-key^="${kind}-"]`).first()).toBeVisible();
    }
    for (const kind of ['edit', 'project']) {
      await expect(neha.locator(`article[data-request-key^="${kind}-"]`)).toHaveCount(0);
    }
    const rohit = await neha
      .locator('article[data-request-key^="correction-"]')
      .filter({ hasText: ROHIT })
      .getAttribute('data-request-key');
    const keys = await cardKeys(neha);
    // Rohit's correction is of the anchor day, Rahul's leave the next working day, Pooja's next
    // week and Sahil's work from home the weekday after it.
    const order = [rohit, `leave-${ids.rahul}`, `leave-${ids.pooja}`, `wfh-${ids.wfh}`];
    const places = order.map((key) => keys.indexOf(key));
    expect(
      places.every((place) => place >= 0),
      `${order} in ${keys}`,
    ).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });

  await test.step("New on Sahil's card until the page tells the server", async () => {
    await expect(wfhCard.getByText('New', { exact: true })).toBeVisible();
    await expect(wfhCard).toContainText(WFH_REASON);
    const told = neha.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === '/api/request-views' &&
        (response.request().postDataJSON()?.items ?? []).some(
          (item) => item.kind === 'wfh' && item.id === ids.wfh,
        ),
      { timeout: 30_000 },
    );
    await wfhCard.scrollIntoViewIfNeeded();
    expect((await told).status()).toBe(200);
    await open(neha, '/requests');
    await expect(wfhCard).toBeVisible();
    await expect(wfhCard.getByText('New', { exact: true })).toHaveCount(0);
  });

  await test.step("Approve Pooja's leave: focus on the next card's title", async () => {
    const keys = await cardKeys(neha);
    const at = keys.indexOf(`leave-${ids.pooja}`);
    const next = keys[at + 1] ?? keys[at - 1];
    const card = neha.locator(`#request-leave-${ids.pooja}`);
    await card.getByRole('button', { name: /^Approve leave for Pooja Iyer, / }).click();
    const dialog = neha.getByRole('dialog', { name: 'Approve leave' });
    const approved = posted(neha, /^\/api\/leave-requests\/\d+\/approve$/);
    await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
    expect((await approved).status()).toBe(200);
    await expect(toasts(neha)).toContainText('Leave approved');
    await expect(card).toHaveCount(0);
    await expect(neha.locator(`#request-${next}-title`)).toBeFocused();
  });

  await test.step('Attendance has the Requests line and no request cards', async () => {
    await open(neha, '/attendance');
    const line = neha.locator('#leave-requests');
    await expect(line).toContainText(/requests? (is|are) waiting for you\./);
    await expect(line.getByRole('link', { name: 'Open Requests' })).toHaveAttribute(
      'href',
      '/requests',
    );
    await expect(neha.locator('article[data-request-key]')).toHaveCount(0);
    for (const name of ['Leave requests', 'Work from home requests', 'Correction requests']) {
      await expect(neha.getByRole('region', { name, exact: true })).toHaveCount(0);
    }
    // A 1.15 bell's link still lands on the line (Q44).
    await open(neha, '/attendance#leave-requests');
    await expect(neha.locator('#leave-requests:target')).toBeInViewport();
  });
  expect(problemsOf(neha), 'console and page errors').toEqual([]);

  const poojaPage = await pageOf(signInAs, PEOPLE.pooja);
  await test.step("Pooja's bell opens My leave with focus on the request", async () => {
    const [notice] = await notificationsFor(PEOPLE.pooja.email, {
      type: 'leave_request.approved',
    });
    expect(notice.link).toBe(`/leave?request=${ids.pooja}`);
    await open(poojaPage, '/today');
    await (await noticeInBell(poojaPage, notice.title)).click();
    await expect(poojaPage).toHaveURL(new RegExp(`/leave\\?request=${ids.pooja}$`));
    await expect(poojaPage.locator(`#leave-r${ids.pooja}-title`)).toBeFocused();
    await expect(poojaPage.locator(`#leave-r${ids.pooja}`)).toContainText('Approved by Neha');
  });
  expect(problemsOf(poojaPage), 'console and page errors').toEqual([]);
});

test('Meera: five pills, and Handled with its own counts', async ({ signInAs }) => {
  const meera = await pageOf(signInAs, PEOPLE.meera);
  await open(meera, '/requests');
  const labels = ['All', 'Leave', 'Work from home', 'Corrections', 'Report edits', 'New projects'];
  const waiting = await pillCounts(meera);
  expect(waiting.map(([label]) => label)).toEqual(labels);
  expect(waiting.slice(1).reduce((sum, [, count]) => sum + count, 0)).toBe(waiting[0][1]);

  await meera.getByRole('group', { name: 'Show' }).getByRole('link', { name: 'Handled' }).click();
  await expect(meera).toHaveURL(/\/requests\?view=handled$/);
  await expect(meera.getByText('Handled in the last 30 days', { exact: true })).toBeVisible();
  const handled = await pillCounts(meera);
  expect(handled.map(([label]) => label)).toEqual(labels);
  const total = handled[0][1];
  expect(total).toBeGreaterThan(0);
  expect(handled.slice(1).reduce((sum, [, count]) => sum + count, 0)).toBe(total);
  const count = `${total} ${total === 1 ? 'request' : 'requests'}`;
  await expect(meera.getByText(count, { exact: true })).toBeVisible();
  expect(problemsOf(meera), 'console and page errors').toEqual([]);
});

test('Q51: a project request reaches the PM and the CEO; the PM page keeps to its kinds', async ({
  signInAs,
}) => {
  const sahil = await pageOf(signInAs, PEOPLE.sahil);
  await test.step('Sahil asks for a project from his report', async () => {
    await open(sahil, '/report');
    await sahil.getByRole('button', { name: /^Add (a|another) project$/ }).click();
    await sahil
      .getByRole('dialog', { name: 'Pick a project' })
      .getByRole('button', { name: 'Request a project' })
      .click();
    const dialog = sahil.getByRole('dialog', { name: 'Request a project' });
    await dialog.getByRole('textbox', { name: 'Project name' }).fill(PROJECT);
    await dialog.getByRole('textbox', { name: 'Note for your PM' }).fill(PROJECT_NOTE);
    const sent = posted(sahil, /^\/api\/project-requests$/);
    await dialog.getByRole('button', { name: 'Send request' }).click();
    expect((await sent).status()).toBe(201);
    await expect(toasts(sahil)).toContainText('Project request sent');
    const [request] = await projectRequestsFor(PEOPLE.sahil.email);
    expect(request).toMatchObject({ name: PROJECT, status: 'pending' });
    ids.project = request.id;
  });

  const title = `${PEOPLE.sahil.name} asked for a project: ${PROJECT}`;
  await test.step('the PM and every Admin get the bell, the requester never', async () => {
    for (const email of [PEOPLE.pm.email, PEOPLE.ceo.email, PEOPLE.meera.email]) {
      const [notice] = await notificationsFor(email, { type: 'project_request.created' });
      expect(notice, email).toMatchObject({ title, link: '/requests' });
    }
    const own = await notificationsFor(PEOPLE.sahil.email, { type: 'project_request.created' });
    expect(own.filter((notice) => notice.title === title)).toEqual([]);
  });

  const ceo = await pageOf(signInAs, PEOPLE.ceo);
  await test.step("the CEO's bell opens Requests with the card", async () => {
    await open(ceo, '/overview');
    await (await noticeInBell(ceo, title)).click();
    await expect(ceo).toHaveURL(/\/requests$/);
    await expect(ceo.locator(`#request-project-${ids.project}`)).toContainText(
      `Asked to add a project: ${PROJECT}`,
    );
  });

  await test.step("the CEO's Pending requests opens Requests", async () => {
    await open(ceo, '/overview');
    await ceo.getByRole('link', { name: /^Pending requests / }).click();
    await expect(ceo).toHaveURL(/\/requests$/);
    await expect(ceo.getByRole('heading', { level: 1 })).toHaveText('Requests');
  });

  const pm = await pageOf(signInAs, PEOPLE.pm);
  await test.step("the PM's page: 1.15's, plus New, Seen by and the Project request tag", async () => {
    await open(pm, '/requests');
    await expect(pm.getByRole('group', { name: 'Show' })).toHaveCount(0);
    expect((await pillCounts(pm)).map(([label]) => label)).toEqual([
      'All',
      'Report edits',
      'New projects',
    ]);
    const project = pm.locator(`#request-project-${ids.project}`);
    await expect(project.getByText('New', { exact: true })).toBeVisible();
    await expect(project.getByText('Project request', { exact: true })).toBeVisible();
    const edit = pm.locator('article[data-request-key^="edit-"]').filter({ hasText: ANKIT });
    await expect(edit).toContainText(/Seen by .*Meera/);
    await expect(pm.getByText('Recently handled', { exact: true })).toBeVisible();
    await expect(pm.getByText('How edits work', { exact: true })).toBeVisible();
    for (const kind of ['leave', 'wfh', 'correction']) {
      await expect(pm.locator(`article[data-request-key^="${kind}-"]`)).toHaveCount(0);
    }
  });

  await test.step("the PM's HTML and RSC payload hold no attendance request", async () => {
    const secrets = ['request-leave-', 'request-wfh-', 'request-correction-', WFH_REASON];
    secrets.push('Wrong check-in time'); // Rohit's correction (db/demo/requests.js)
    for (const email of [PEOPLE.pooja.email, 'rahul@company.com']) {
      const [request] = await leaveRequestsFor(email);
      if (request?.reason) secrets.push(request.reason);
    }
    const html = await (await pm.request.get('/requests')).text();
    const rsc = await (await pm.request.get('/requests', { headers: { RSC: '1' } })).text();
    expect(html).toContain(PROJECT);
    expect(rsc).toContain(PROJECT);
    for (const secret of secrets) {
      expect(html, `HTML: ${secret}`).not.toContain(secret);
      expect(rsc, `RSC: ${secret}`).not.toContain(secret);
    }
  });
  for (const page of [sahil, ceo, pm]) expect(problemsOf(page)).toEqual([]);
});
