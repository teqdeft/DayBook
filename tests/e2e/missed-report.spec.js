// CONTRACT 30, item 5 (Daybook 1.15): the missed-report strip on Today. Yesterday's report that
// isn't in yet, while it can still be submitted, shows at the top of Today with "Write it now";
// the strip goes once the report is submitted. PMs have no Today, so no strip.
//
// The demo's reports lock at 12:00 the next day, so this spec has the Admin set Settings' report
// lock to 23:59 the next day (and puts it back), and turns Vishal Saini's submitted report of
// yesterday back into a draft that locks today at 23:59 (support/demoData.js setReportState; put
// back afterwards). Vishal opens it from the strip and submits it, and the strip is gone.
//
// The morning bell and the Slack DM come from the worker's job, which has no route: its rules are
// in tests/services/missedReportNudge.test.js and missingReportNudgeJob.test.js. Here the bell
// shows a notice of that type as the job writes it, and it opens the report. Skipped when
// yesterday isn't a company working day (the nudge only looks at yesterday). Every /api/ai/**
// request is answered in the browser.
import { addDays, localToUtc } from '../../src/lib/time.js';
import {
  addNotification,
  closeDemoData,
  companyTimeZone,
  companyToday,
  demoDayBefore,
  restoreReportState,
  setReportState,
} from './support/demoData.js';
import {
  PEOPLE,
  dayShort,
  expect,
  expectTapSize,
  open,
  problemsOf,
  signIn,
  test,
  toasts,
} from './support/fixtures.js';
import { stubAi, write } from './support/projectPlan.js';

test.describe.configure({ mode: 'serial' });

const LOCK = 'next_day_23:59';

let today;
let yesterday;
let savedLock = null;
let savedReport = null;

/** A page signed in as the Admin, for Settings. */
async function adminPage(browser, baseURL) {
  const context = await browser.newContext({ baseURL });
  await signIn(context, PEOPLE.ceo.email, baseURL);
  return context.newPage();
}

test.beforeAll(async ({ browser, baseURL }) => {
  today = await companyToday();
  yesterday = addDays(today, -1);
  if ((await demoDayBefore(today, 1)) !== yesterday) return;
  const admin = await adminPage(browser, baseURL);
  const current = await admin.request.get('/api/settings');
  expect(current.ok()).toBe(true);
  savedLock = (await current.json()).data.reportLock;
  const changed = await write(admin, baseURL, 'put', '/api/settings', { reportLock: LOCK });
  expect(changed.status()).toBe(200);
  await admin.context().close();
  const locksAt = localToUtc(today, '23:59', await companyTimeZone()).toDate();
  savedReport = await setReportState(PEOPLE.vishal.email, yesterday, {
    status: 'draft',
    locksAt,
  });
});

test.afterAll(async ({ browser, baseURL }) => {
  if (savedReport) await restoreReportState(PEOPLE.vishal.email, yesterday, savedReport);
  if (savedLock) {
    const admin = await adminPage(browser, baseURL);
    await write(admin, baseURL, 'put', '/api/settings', { reportLock: savedLock });
    await admin.context().close();
  }
  await closeDemoData();
});

const strip = (page) => page.getByRole('status').filter({ hasText: /^Your report for / });

test("yesterday's draft shows on Today until it is submitted", async ({ signInAs }) => {
  test.skip(!savedReport, 'Yesterday is not a company working day.');
  const vishal = await signInAs(PEOPLE.vishal);
  await stubAi(vishal);
  const day = dayShort(yesterday);
  const writeNow = vishal.getByRole('link', { name: `Write it now: your report for ${day}` });

  await test.step('the strip, at the top of Today', async () => {
    await open(vishal, '/today');
    await expect(strip(vishal)).toContainText(
      `Your report for ${day} isn't in. It locks at 11:59 PM.`,
    );
    await expect(writeNow).toHaveAttribute('href', `/report?date=${yesterday}`);
  });

  await test.step('on a phone it fits and the button is 44 px', async () => {
    await vishal.setViewportSize({ width: 390, height: 844 });
    await expectTapSize(writeNow, 'Write it now');
    const sizes = await vishal.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(sizes.scroll, 'no sideways scroll at 390 px').toBeLessThanOrEqual(sizes.client);
    await vishal.setViewportSize({ width: 1440, height: 1000 });
  });

  await test.step('Write it now opens the report, and submitting it ends the strip', async () => {
    await writeNow.click();
    await expect(vishal).toHaveURL(new RegExp(`/report\\?date=${yesterday}$`));
    await expect(vishal.getByRole('heading', { level: 1 })).toHaveText('Daily report');
    const submitted = vishal.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        /\/api\/reports\/\d+\/submit$/.test(new URL(response.url()).pathname),
      { timeout: 60_000 },
    );
    await vishal.getByRole('button', { name: 'Submit report' }).click();
    expect((await submitted).ok()).toBe(true);
    await expect(toasts(vishal)).toContainText('Report submitted');
    await open(vishal, '/today');
    await expect(vishal.getByRole('heading', { level: 1 })).toContainText('Vishal');
    await expect(strip(vishal)).toHaveCount(0);
  });

  await test.step('the bell shows the notice and it opens the report', async () => {
    const title = `Your report for ${day} isn't in. It locks at 11:59 PM.`;
    await addNotification(PEOPLE.vishal.email, {
      type: 'report.missing_yesterday',
      title,
      link: `/report?date=${yesterday}`,
    });
    await open(vishal, '/today');
    await vishal.getByRole('button', { name: /^Notifications/ }).click();
    const item = vishal
      .getByRole('dialog', { name: 'Notifications' })
      .getByRole('link', { name: new RegExp(`^Your report for ${day} isn't in`) })
      .first();
    await expect(item).toBeVisible();
    await item.click();
    await expect(vishal).toHaveURL(new RegExp(`/report\\?date=${yesterday}$`));
  });
  expect(problemsOf(vishal), 'console and page errors').toEqual([]);
});

test('a PM has no Today, so no strip', async ({ signInAs }) => {
  const pm = await signInAs(PEOPLE.pm);
  await open(pm, '/today');
  await expect(pm).toHaveURL(/\/no-access$/);
  await expect(pm.getByRole('heading', { level: 1 })).toHaveText('No access');
  await expect(strip(pm)).toHaveCount(0);
});
