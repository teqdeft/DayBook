// The one badge (CONTRACT 33, Q41, Q42): getNavBadges answers { requests, myTasks } for every role,
// `requests` counting the five kinds the person may decide (HR leave, WFH and corrections; an
// Admin all five; a PM their people's report edits and the project requests; nobody their own),
// with no `corrections` key and no Attendance badge any more. Before migration 022 HR's
// `requests` is the WFH and correction count. Overview's Pending requests counts the same five
// kinds and links /requests, and Needs attention links each kind to its Requests filter.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/lib/db';
import { setNowForTests } from '@/lib/time';
import { resetMigration022WarningForTests } from '@/modules/attendance/migration022';
import { dashboard } from '@/modules/dashboard';
import { resetDatabase } from '../helpers/db.js';
import { rollBackTo } from '../helpers/migrations.js';
import {
  NOW,
  addCorrection,
  addEdit,
  addLeave,
  addProject,
  addWfh,
  clearRequests,
  makePeople,
} from './requestsKit.js';

let p;

beforeAll(async () => {
  await resetDatabase();
  p = await makePeople();
  setNowForTests(NOW);
  await clearRequests();
  // One of each kind from employees (two report edits, one per PM), plus each handler's own.
  await addLeave(p.harsh, '2026-12-24');
  await addWfh(p.harsh, '2026-12-29');
  await addCorrection(p.deepak, '2026-12-22');
  await addEdit(p.harsh, '2026-12-18');
  await addEdit(p.pooja, '2026-12-17');
  await addProject(p.deepak);
  await addLeave(p.neha, '2026-12-28'); // HR's own: for Anjali and the Admins
  await addWfh(p.meera, '2026-12-29'); // an Admin's: for the other Admin only
  await addProject(p.riya); // a PM's own: for the other PM and the Admins
});

afterAll(async () => {
  await clearRequests();
  setNowForTests(null);
});

describe('getNavBadges is { requests, myTasks } [Q41]', () => {
  it('counts each role its own kinds, never their own request', async () => {
    const badges = (user) => dashboard.getNavBadges(user);
    // Harsh's leave and WFH, Deepak's correction; not her own leave, not Meera's WFH.
    expect(await badges(p.neha)).toEqual({ requests: 3, myTasks: 0 });
    // Anjali: the same plus Neha's leave.
    expect(await badges(p.anjali)).toEqual({ requests: 4, myTasks: 0 });
    // Meera: 2 leave, 1 WFH, 1 correction, 2 edits, 2 projects; not her own WFH.
    expect(await badges(p.meera)).toEqual({ requests: 8, myTasks: 0 });
    // Vikram: Meera's WFH too.
    expect(await badges(p.vikram)).toEqual({ requests: 9, myTasks: 0 });
    // Riya: Harsh's edit and Deepak's project; not her own project.
    expect(await badges(p.riya)).toEqual({ requests: 2, myTasks: 0 });
    // Arjun: Pooja's edit and both projects.
    expect(await badges(p.arjun)).toEqual({ requests: 3, myTasks: 0 });
    expect(await badges(p.harsh)).toEqual({ requests: 0, myTasks: 0 });
    expect(await badges(null)).toEqual({ requests: 0, myTasks: 0 });
  });
});

describe("Overview's Pending requests [Q42]", () => {
  const cardOf = async (viewer) => {
    const overview = await dashboard.getOverview({ viewer });
    const pending = overview.needsAttention.filter((item) => item.status === 'pending');
    return { card: overview.kpis.at(-1), lines: pending.map((item) => [item.text, item.href]) };
  };

  it('counts the five kinds for an Admin and links /requests', async () => {
    const { card, lines } = await cardOf(p.meera);
    expect(card).toMatchObject({
      key: 'requests',
      value: '8',
      sub: '2 leave requests, 2 edits and 4 more requests',
      href: '/requests',
    });
    expect(lines).toEqual([
      ['2 report edit requests', '/requests'],
      ['2 new project requests', '/requests'],
      ['1 attendance correction request', '/requests?type=corrections'],
      ['2 leave requests', '/requests?type=leave'],
      ['1 work from home request', '/requests?type=wfh'],
    ]);
  });

  it("counts HR's three kinds, a PM's two, and links nothing for an employee", async () => {
    expect((await cardOf(p.neha)).card).toMatchObject({
      value: '3',
      sub: '1 leave request, 1 work from home request and 1 more request',
      href: '/requests',
    });
    expect((await cardOf(p.riya)).card).toMatchObject({
      value: '2',
      sub: '1 edit, 1 new project',
      href: '/requests',
    });
    const employee = (await cardOf(p.harsh)).card;
    expect(employee).toMatchObject({ value: '0', sub: 'Nothing waiting' });
    expect(employee).not.toHaveProperty('href');
  });
});

// Last: rolling 022 down drops the leave requests of the fixture.
describe('before migration 022 [Q41]', () => {
  it("gives HR's requests as the WFH and correction count, the other badges as they were", async () => {
    await rollBackTo(db, '022_leave_requests.js');
    resetMigration022WarningForTests();
    try {
      expect(await dashboard.getNavBadges(p.neha)).toEqual({ requests: 2, myTasks: 0 });
      expect(await dashboard.getNavBadges(p.vikram)).toEqual({ requests: 7, myTasks: 0 });
    } finally {
      await db.migrate.latest();
    }
  });
});
