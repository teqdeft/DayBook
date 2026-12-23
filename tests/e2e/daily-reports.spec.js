// CONTRACT 30, item 4 (Daybook 1.15): the Daily reports page, for PMs and Admins. End to end:
//
// 1. The PM opens the anchor date: the heading, the sidebar item, the reports by person A to Z,
//    no Admin anywhere (Meera Pillai's report and row are hidden from PMs), and Not in yet with
//    "Due 6:30 PM", "Draft" or "Missing" on each row (the clock decides which).
// 2. Two working days back (the demo's blocked lines, db/demo/todo.js): "Blocked only (N)" leaves
//    only Blocked lines, is pressed, writes `blocked=1` and the live region says "N blocked tasks
//    shown."; By project puts Ankit's line under acme-seo and says the same words again (a new
//    node in the live region); a reload keeps both.
// 3. "My projects": for the PM the projects of another PM (acme-app is pm2's) go; for pm2 they
//    stay.
// 4. Today: Tasks to watch lists Ankit's "Schema markup for the product pages", Blocked, with the
//    blocked lines first; a title linked to a task opens the board with its window.
// 5. The Admin sees Meera Pillai; HR and an employee have no sidebar item and no page.
// 6. The date picker keeps the grouping; the arrows move a day each way; on today there is no
//    later day.
// 7. From 1024 px the top bar keeps the title on one line: the actions wrap under it when both
//    don't fit on one row (as the prototype's top bar).
//
// Read only: the page changes nothing. Ankit's blocked line stays open (no spec closes it;
// todo.spec.js, later, closes Deepak's). Every /api/ai/** request is answered in the browser.
import { addDays, formatDay } from '../../src/lib/time.js';
import { closeDemoData, companyToday, demoAnchorDate, demoDayBefore } from './support/demoData.js';
import { PEOPLE, expect, open, problemsOf, sidebarLinks, test } from './support/fixtures.js';
import { stubAi } from './support/projectPlan.js';

test.describe.configure({ mode: 'serial' });
test.afterAll(closeDemoData);

const MEERA = 'Meera Pillai'; // an Admin who writes reports
const WATCHED = 'Schema markup for the product pages'; // Ankit's blocked line, acme-seo
// pm2's open projects (db/demo/projects.js): My projects hides them from the PM.
const PM2_PROJECTS = ['acme-app', 'greenleaf-shop', 'acme-portal', 'sunrise-crm'];
const PATH = '/daily-reports';

let today;
let anchor;
let twoBack;

/** The arrows' names: "Wednesday, 9 December", with the year outside today's year. */
const dayLong = (date) =>
  date.slice(0, 4) === today.slice(0, 4)
    ? formatDay(date)
    : `${formatDay(date)} ${date.slice(0, 4)}`;

test.beforeAll(async () => {
  today = await companyToday();
  anchor = await demoAnchorDate();
  twoBack = await demoDayBefore(anchor, 2);
});

/** Signs in with every AI request stubbed, and opens a path. */
async function openAs(signInAs, person, path) {
  const page = await signInAs(person);
  await stubAi(page);
  await open(page, path);
  return page;
}

const reportsCard = (page) => page.getByRole('region', { name: 'Reports' });
/** The groups' headings (a person's name, or a project's) in the Reports card, in order. */
const groupNames = (page) => reportsCard(page).getByRole('heading', { level: 3 }).allInnerTexts();
const blockedOnly = (page) => page.getByRole('button', { name: /^Blocked only \(\d+\)$/ });
const groupBy = (page, name) =>
  page.getByRole('group', { name: 'Group by' }).getByRole('button', { name, exact: true });
/** The toolbar's live region (ReportsBusy). */
const live = (page) => page.locator('p[role="status"][aria-live="polite"]');

/** Counts the nodes put into the live region from now on (what a screen reader is given). */
async function watchLive(page) {
  await live(page).evaluate((region) => {
    window.__liveAdded = 0;
    new MutationObserver((changes) => {
      for (const change of changes) window.__liveAdded += change.addedNodes.length;
    }).observe(region, { childList: true, subtree: true, characterData: true });
  });
  return () => page.evaluate(() => window.__liveAdded);
}

test('the PM reads the day by person, without Admins, and Not in yet', async ({ signInAs }) => {
  const pm = await openAs(signInAs, PEOPLE.pm, `${PATH}?date=${anchor}`);
  await expect(pm.getByRole('heading', { level: 1 })).toHaveText('Daily reports');
  await expect(pm.locator('nav[aria-label="Main"] [aria-current="page"]')).toHaveText(
    'Daily reports',
  );
  await expect(groupBy(pm, 'By person')).toHaveAttribute('aria-pressed', 'true');

  await test.step('by person, A to Z, and no Admin', async () => {
    const names = (await groupNames(pm)).map((name) => name.trim());
    expect(names.length).toBeGreaterThan(1);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'en')));
    await expect(pm.getByText(MEERA)).toHaveCount(0);
  });

  await test.step('Not in yet: checked in, no report sent', async () => {
    const card = pm.getByRole('region', { name: 'Not in yet' });
    await expect(card.getByRole('heading', { name: 'Not in yet' })).toBeVisible();
    const rows = await card.getByRole('listitem').allInnerTexts();
    for (const row of rows) {
      expect(row.replace(/\s+/g, ' ').trim()).toMatch(/(Due \d{1,2}:\d{2} [AP]M|Draft|Missing)$/);
    }
    if (!rows.length) {
      await expect(card).toContainText(/Everyone who checked in|Nobody has checked in yet/);
    }
  });
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});

test('Blocked only and By project, two working days back, and a reload', async ({ signInAs }) => {
  const pm = await openAs(signInAs, PEOPLE.pm, `${PATH}?date=${twoBack}`);
  const pill = blockedOnly(pm);
  const count = Number(/\((\d+)\)/.exec(await pill.innerText())[1]);
  expect(count, 'the demo leaves two blocked lines on that day').toBeGreaterThanOrEqual(2);
  await expect(pill).toHaveAttribute('aria-pressed', 'false');

  await test.step('Blocked only leaves the blocked lines', async () => {
    await pill.click();
    await expect(pill).toHaveAttribute('aria-pressed', 'true');
    await expect(pm).toHaveURL(new RegExp(`\\?date=${twoBack}&blocked=1$`));
    await expect(live(pm)).toHaveText(`${count} blocked tasks shown.`);
    const card = reportsCard(pm);
    await expect(card.getByText('Blocked', { exact: true })).toHaveCount(count);
    await expect(card.getByText('In progress', { exact: true })).toHaveCount(0);
    await expect(card.getByText('Done', { exact: true })).toHaveCount(0);
    await expect(card).toContainText(WATCHED);
  });

  await test.step('By project puts it under acme-seo, and the same words are said again', async () => {
    const added = await watchLive(pm);
    await groupBy(pm, 'By project').click();
    await expect(groupBy(pm, 'By project')).toHaveAttribute('aria-pressed', 'true');
    await expect(pm).toHaveURL(new RegExp(`\\?date=${twoBack}&group=project&blocked=1$`));
    await expect(live(pm)).toHaveText(`${count} blocked tasks shown.`);
    await expect.poll(added, { message: 'a new node with the words' }).toBeGreaterThan(0);
    const seo = reportsCard(pm).getByRole('region', { name: 'acme-seo' });
    await expect(seo).toContainText(WATCHED);
  });

  await test.step('a reload keeps both', async () => {
    await pm.reload();
    await pm.waitForFunction(() =>
      Object.keys(document).some((key) => key.startsWith('_reactListening')),
    );
    await expect(pm).toHaveURL(new RegExp(`\\?date=${twoBack}&group=project&blocked=1$`));
    await expect(groupBy(pm, 'By project')).toHaveAttribute('aria-pressed', 'true');
    await expect(blockedOnly(pm)).toHaveAttribute('aria-pressed', 'true');
    await expect(reportsCard(pm).getByRole('region', { name: 'acme-seo' })).toContainText(WATCHED);
    // The live region speaks only after a press, never on load.
    await expect(live(pm)).toHaveText('');
  });
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});

test("My projects keeps the PM's own projects", async ({ signInAs }) => {
  const path = `${PATH}?date=${twoBack}&group=project`;
  const pm = await openAs(signInAs, PEOPLE.pm, path);
  const mine = (page) => page.getByRole('button', { name: 'My projects', exact: true });
  const before = await groupNames(pm);
  expect(before, 'acme-app (pm2’s) has reports that day').toContain('acme-app');

  await test.step('for the PM, acme-app goes', async () => {
    await expect(mine(pm)).toHaveAttribute('aria-pressed', 'false');
    await mine(pm).click();
    await expect(mine(pm)).toHaveAttribute('aria-pressed', 'true');
    await expect(pm).toHaveURL(new RegExp(`group=project&mine=1$`));
    await expect(reportsCard(pm).getByRole('heading', { name: 'acme-app' })).toHaveCount(0);
    for (const name of await groupNames(pm)) expect(PM2_PROJECTS).not.toContain(name.trim());
  });

  await test.step('for pm2, acme-app stays', async () => {
    const pm2 = await openAs(signInAs, PEOPLE.pm2, path);
    await mine(pm2).click();
    await expect(pm2).toHaveURL(new RegExp(`group=project&mine=1$`));
    await expect(
      reportsCard(pm2).getByRole('heading', { name: 'acme-app', exact: true }),
    ).toBeVisible();
    expect(problemsOf(pm2), 'console and page errors').toEqual([]);
  });
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});

test('Tasks to watch on today: the blocked lines first, and a task link', async ({ signInAs }) => {
  const pm = await openAs(signInAs, PEOPLE.pm, PATH);
  const watch = pm.getByRole('region', { name: 'Tasks to watch' });
  await expect(watch).toContainText('Blocked first, then in progress for 5 days or more.');
  await expect(watch).toContainText('Oldest first.');

  await test.step("Ankit's blocked line, and blocked before in progress", async () => {
    const row = watch.getByRole('listitem').filter({ hasText: WATCHED });
    await expect(row).toContainText('Blocked');
    await expect(row).toContainText('Ankit Rana');
    const tags = await watch
      .getByRole('listitem')
      .evaluateAll((rows) => rows.map((item) => item.innerText));
    const blocked = tags.map((text) => /^\s*Blocked/.test(text));
    expect(blocked, 'blocked rows come first').toEqual([...blocked].sort((a, b) => b - a));
  });

  await test.step('a linked title opens the board with the task window', async () => {
    const linked = watch.locator('a[href*="?task="]');
    test.skip((await linked.count()) === 0, 'No line on the list links a task today.');
    const title = (await linked.first().innerText()).trim();
    await linked.first().click();
    await expect(pm).toHaveURL(/\/projects\/\d+\?task=\d+$/);
    await expect(pm.getByRole('dialog', { name: title })).toBeVisible();
  });
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});

test('the Admin sees Admins; HR and an employee have no page', async ({ signInAs }) => {
  await test.step('the CEO sees Meera Pillai', async () => {
    const before = await demoDayBefore(anchor, 1);
    const ceo = await openAs(signInAs, PEOPLE.ceo, `${PATH}?date=${before}`);
    await expect(sidebarLinks(ceo).filter({ hasText: 'Daily reports' })).toHaveCount(1);
    await expect(
      reportsCard(ceo).getByRole('heading', { level: 3, name: MEERA, exact: true }),
    ).toBeVisible();
    await open(ceo, `${PATH}?date=${anchor}`);
    await expect(ceo.getByText(MEERA).first()).toBeVisible();
    await expect(ceo.getByRole('button', { name: 'My projects' })).toHaveCount(0);
    expect(problemsOf(ceo), 'console and page errors').toEqual([]);
  });

  for (const person of [PEOPLE.neha, PEOPLE.vishal]) {
    await test.step(`${person.name}: no item, no page`, async () => {
      const page = await openAs(signInAs, person, '/today');
      await expect(sidebarLinks(page).filter({ hasText: 'Daily reports' })).toHaveCount(0);
      await open(page, PATH);
      await expect(page).toHaveURL(/\/no-access$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('No access');
    });
  }
});

test('the date picker and the arrows', async ({ signInAs }) => {
  const pm = await openAs(signInAs, PEOPLE.pm, `${PATH}?group=project`);

  await test.step('on today there is no later day', async () => {
    const next = pm.getByRole('link', { name: 'No later days' });
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await expect(pm.getByLabel('Pick a date')).toHaveValue(today);
  });

  await test.step('Show opens the picked day and keeps By project', async () => {
    await pm.getByLabel('Pick a date').fill(twoBack);
    await pm.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(pm).toHaveURL(new RegExp(`\\?date=${twoBack}&group=project$`));
    await expect(pm.getByText(dayLong(twoBack), { exact: true })).toBeVisible();
    await expect(groupBy(pm, 'By project')).toHaveAttribute('aria-pressed', 'true');
  });

  await test.step('the arrows move one day each way', async () => {
    const before = addDays(twoBack, -1);
    await pm.getByRole('link', { name: dayLong(before), exact: true }).click();
    await expect(pm).toHaveURL(new RegExp(`\\?date=${before}&group=project$`));
    await expect(pm.getByLabel('Pick a date')).toHaveValue(before);
    await pm.getByRole('link', { name: dayLong(twoBack), exact: true }).click();
    await expect(pm).toHaveURL(new RegExp(`\\?date=${twoBack}&group=project$`));
    await expect(pm.getByLabel('Pick a date')).toHaveValue(twoBack);
  });
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});

test('the top bar keeps the title on one line from 1024 px', async ({ signInAs }) => {
  const pm = await openAs(signInAs, PEOPLE.pm, `${PATH}?date=${twoBack}`);
  const title = pm.getByRole('heading', { level: 1 });
  const subtitle = pm.locator('header p').filter({ hasText: dayLong(twoBack) });
  const switcher = pm.getByRole('link', { name: dayLong(addDays(twoBack, -1)), exact: true });
  for (const width of [1024, 1060, 1100, 1180, 1440]) {
    await test.step(`${width} px`, async () => {
      await pm.setViewportSize({ width, height: 900 });
      await expect(title).toHaveText('Daily reports');
      const head = await title.boundingBox();
      const sub = await subtitle.boundingBox();
      const arrow = await switcher.boundingBox();
      expect(head.height, 'the title on one line (36 px)').toBeLessThanOrEqual(40);
      expect(sub.height, 'the subtitle on one line (22 px)').toBeLessThanOrEqual(26);
      // the actions sit beside the title or wrap under it; never squeezing it
      expect(arrow.y >= head.y + head.height || arrow.x >= head.x + head.width).toBe(true);
      const wide = await pm.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(wide, 'no sideways scroll').toBe(false);
    });
  }
  expect(problemsOf(pm), 'console and page errors').toEqual([]);
});
