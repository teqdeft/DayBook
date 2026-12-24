// The npm scripts the cPanel host runs (README "Deploying on cPanel"). Shared hosting caps processes
// and threads and refuses Node's WebAssembly memory reservation, so each one starts Node itself with
// the trap handler off and a small V8 pool. A bare `knex migrate:latest` printed only "Aborted" on
// the live server. The README's cPanel steps run migrations, seeds, doctor and reset the same way,
// without npm, one command per code block (CONTRACT 28, 29, 30 and 33, README).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../', import.meta.url);
const { scripts } = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8'));
const readme = readFileSync(new URL('README.md', ROOT), 'utf8');
const LEAN = 'node --disable-wasm-trap-handler --v8-pool-size=2 ';
const KNEX = 'node_modules/knex/bin/cli.js';
const lean = (command) => `NODE_ENV=production UV_THREADPOOL_SIZE=2 ${LEAN}${KNEX} ${command}`;
/** A file of scripts/ as the host runs it: through the worker's alias loader, no npm. */
const leanScript = (file) =>
  `NODE_ENV=production UV_THREADPOOL_SIZE=2 ${LEAN}--import ./src/worker/alias.js scripts/${file}`;
const DOCTOR = leanScript('doctor.js');

/** The README's cPanel part: from its heading to the next "##" heading. */
const cpanel = readme.slice(readme.indexOf('## Deploying on cPanel')).split(/\n## /)[0];

/**
 * One release's steps in the cPanel part: from its "For 1.xx (…)" line to the first of the next
 * release's, a "To go back to" paragraph or **Checking** (the last release has no next one).
 */
const stepsFor = (version) =>
  cpanel
    .slice(cpanel.indexOf(`For ${version} (`))
    .split(/\n(?:For 1\.|To go back to|\*\*Checking\*\*)/)[0];

/**
 * A "To go back to" part of the cPanel text: from `start` to the first of the next "To go back
 * to", the next release's "For 1.xx (…)" line or **Checking** (CONTRACT 29: the 1.14 steps sit
 * between the 1.12 rollback and **Checking**).
 */
const backSlice = (start) => {
  const from = cpanel.indexOf(start);
  return cpanel.slice(from).split(/\n(?:To go back to|For 1\.|\*\*Checking\*\*)/)[0];
};

/** The commands of each ```bash block in `text`, in order. */
const blocksOf = (text) => [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map(([, block]) => block);

describe('the scripts the host runs', () => {
  it('start one lean Node process each', () => {
    for (const name of ['migrate', 'seed', 'worker:cron', 'doctor', 'reset']) {
      expect(scripts[name], name).toMatch(new RegExp(`^${LEAN}`));
    }
  });

  it('run migrations and seeds through the Knex CLI file, not its npm shim', () => {
    expect(existsSync(new URL(KNEX, ROOT))).toBe(true);
    expect(scripts.migrate).toBe(`${LEAN}${KNEX} migrate:latest`);
    expect(scripts.seed).toBe(`${LEAN}${KNEX} seed:run`);
  });

  it('are what the cPanel steps run, with small thread pools and no npm', () => {
    expect(cpanel).toContain(lean('migrate:latest'));
    expect(cpanel).toContain(lean('seed:run'));
    const commands = blocksOf(cpanel);
    expect(commands.length).toBeGreaterThan(0);
    for (const block of commands) expect(block).not.toMatch(/npm run (migrate|seed)\b/);
  });

  it('give the 1.10 steps the unlock line, then the migrate line again, after an Aborted run', () => {
    // A stopped run leaves the migration table locked: the same line alone does nothing.
    expect(cpanel).toContain('For 1.10 (HR tools), step by step:');
    expect(blocksOf(stepsFor('1.10')).map((block) => block.trim())).toEqual([
      'cd ~/daybook && git pull',
      'npm ci --omit=dev',
      lean('migrate:latest'),
      lean('migrate:unlock'),
      lean('migrate:latest'),
    ]);
  });

  it('give the 1.11 steps only the pull of the deploy branch: no migrate line, nothing to install', () => {
    // CONTRACT 26: no migration and no new npm dependency, so the update is a pull and a Restart.
    expect(cpanel).toContain('For 1.11 (bell sound and preview), step by step:');
    expect(blocksOf(stepsFor('1.11')).map((block) => block.trim())).toEqual([
      'git pull origin deploy',
    ]);
  });

  it('give the 1.12 steps the files folder, then the pull, the migrate line and doctor', () => {
    // CONTRACT 27: one migration (019), no new npm dependency, and FILES_DIR in .env.local (the
    // worker cron reads that file, not Setup Node.js App's variables).
    expect(cpanel).toContain('For 1.12 (project board and files), step by step:');
    const steps = stepsFor('1.12');
    expect(blocksOf(steps).map((block) => block.trim())).toEqual([
      'git pull origin deploy',
      lean('migrate:latest'),
      lean('migrate:unlock'),
      lean('migrate:latest'),
      DOCTOR,
    ]);
    expect(steps).toContain('FILES_DIR=');
    expect(steps).toContain('.env.local');
    expect(steps).toContain('a new, empty folder');
  });

  it('keep the 1.12 database update file when going back to 1.11', () => {
    // Knex refuses a migrations folder without a migration the database has run, so after a
    // plain revert doctor and the migrate line would stop with "The migration directory is
    // corrupt".
    const back = cpanel.slice(cpanel.indexOf('To go back to 1.11:')).split('\n\n')[0];
    expect(back).toContain('git revert --no-commit <the 1.12 commit>');
    expect(back).toContain('git checkout <the 1.12 commit> -- db/migrations/019_project_files.js');
    expect(back.indexOf('019_project_files.js')).toBeLessThan(back.indexOf('push'));
    expect(existsSync(new URL('db/migrations/019_project_files.js', ROOT))).toBe(true);
  });

  it('give the 1.13 steps the pull, the migrate line, the unlock line and the doctor line', () => {
    // CONTRACT 28: one migration (020), no new npm dependency and no new setting.
    expect(cpanel).toContain('For 1.13 (task board and My tasks), step by step:');
    const steps = stepsFor('1.13');
    expect(blocksOf(steps).map((block) => block.trim())).toEqual([
      'git pull origin deploy',
      lean('migrate:latest'),
      lean('migrate:unlock'),
      lean('migrate:latest'),
      DOCTOR,
    ]);
    expect(steps).toContain('Lock wait timeout exceeded');
    expect(steps).toContain('020_task_file_links.js');
  });

  it('keep the 1.13 database update file when going back to 1.12, before the push', () => {
    // 1.12 never reads task_file_links, but Knex refuses a folder without a migration it has run.
    const back = backSlice('To go back to 1.12, step by step:');
    expect(blocksOf(back).map((block) => block.trim())).toEqual([
      'git revert --no-commit <the 1.13 commit>',
      'git checkout <the 1.13 commit> -- db/migrations/020_task_file_links.js',
      'git commit -m "Back to 1.12"',
      'git push',
      'git pull origin deploy',
    ]);
    expect(back.indexOf('020_task_file_links.js')).toBeLessThan(back.indexOf('git push'));
    expect(existsSync(new URL('db/migrations/020_task_file_links.js', ROOT))).toBe(true);
  });

  it('give the 1.14 steps the pull, the migrate line, the unlock line and the doctor line', () => {
    // CONTRACT 29: one migration (021), no new npm dependency and no new setting.
    expect(cpanel).toContain('For 1.14 (My tasks with status), step by step:');
    const steps = stepsFor('1.14');
    expect(blocksOf(steps).map((block) => block.trim())).toEqual([
      'git pull origin deploy',
      lean('migrate:latest'),
      lean('migrate:unlock'),
      lean('migrate:latest'),
      DOCTOR,
    ]);
    expect(steps).toContain('Lock wait timeout exceeded');
    expect(steps).toContain('021_task_work_status.js');
    expect(steps).toContain('"Migration check"');
  });

  it('keep the 1.14 database update file when going back to 1.13, before the push', () => {
    // 1.13 never reads the work status columns, but Knex refuses a folder without a migration it
    // has run.
    const back = backSlice('To go back to 1.13, step by step:');
    expect(blocksOf(back).map((block) => block.trim())).toEqual([
      'git revert --no-commit <the 1.14 commit>',
      'git checkout <the 1.14 commit> -- db/migrations/021_task_work_status.js',
      'git commit -m "Back to 1.13"',
      'git push',
      'git pull origin deploy',
    ]);
    expect(back.indexOf('021_task_work_status.js')).toBeLessThan(back.indexOf('git push'));
    expect(existsSync(new URL('db/migrations/021_task_work_status.js', ROOT))).toBe(true);
  });

  it('give the 1.15 steps the pull, the migrate line, the unlock line and the doctor line', () => {
    // CONTRACT 30: one migration (022), no new npm dependency and no new setting; CONTRACT 32 adds
    // a second (023, the times of leave by hours) to the same steps.
    expect(cpanel).toContain(
      'For 1.15 (leave requests, blocked and due notices, Daily reports), step by step:',
    );
    const steps = stepsFor('1.15');
    expect(blocksOf(steps).map((block) => block.trim())).toEqual([
      'git pull origin deploy',
      lean('migrate:latest'),
      lean('migrate:unlock'),
      lean('migrate:latest'),
      DOCTOR,
    ]);
    expect(steps).toContain('Lock wait timeout exceeded');
    expect(steps).toContain('022_leave_requests.js');
    expect(steps).toContain('023_leave_hours.js');
    expect(steps).toContain('"Migration check"');
  });

  it('keep the 1.15 database update files when going back to 1.14, before the push', () => {
    // 1.14 never reads leave_requests or the leave times, but Knex refuses a folder without a
    // migration it has run: both files (022 and 023, CONTRACT 32) in one checkout line. Waiting
    // requests are answered first: 1.14 has no screen that shows them.
    const back = backSlice('To go back to 1.14, step by step:');
    const files = ['db/migrations/022_leave_requests.js', 'db/migrations/023_leave_hours.js'];
    expect(blocksOf(back).map((block) => block.trim())).toEqual([
      'git revert --no-commit <the 1.15 commit>',
      `git checkout <the 1.15 commit> -- ${files.join(' ')}`,
      'git commit -m "Back to 1.14"',
      'git push',
      'git pull origin deploy',
    ]);
    for (const file of files) {
      expect(back.indexOf(file), file).toBeLessThan(back.indexOf('git push'));
      expect(existsSync(new URL(file, ROOT)), file).toBe(true);
    }
    const flat = back.replace(/\s+/g, ' ');
    const clear = flat.indexOf('approve or decline every request on the Leave requests card');
    expect(clear).toBeGreaterThan(-1);
    expect(clear).toBeLessThan(flat.indexOf('1. On your computer'));
  });

  it('give the 1.16 steps the pull, the migrate line, the unlock line and the doctor line', () => {
    // CONTRACT 33: one migration (024), no new npm dependency and no new setting; the release day
    // of "Not seen yet" (the 1.16 What's new since) is set before the push when it slips.
    expect(cpanel).toContain('For 1.16 (My leave, one Requests page, Seen), step by step:');
    const steps = stepsFor('1.16');
    expect(blocksOf(steps).map((block) => block.trim())).toEqual([
      'git pull origin deploy',
      lean('migrate:latest'),
      lean('migrate:unlock'),
      lean('migrate:latest'),
      DOCTOR,
    ]);
    expect(steps).toContain('Lock wait timeout exceeded');
    expect(steps).toContain('024_request_views.js');
    expect(steps).toContain('"Migration check"');
    expect(steps).toContain('one database update: 024');
    const flat = steps.replace(/\s+/g, ' ');
    expect(flat).toContain('set `since` to that day first');
    expect(flat.indexOf('set `since`')).toBeLessThan(flat.indexOf('1. phpMyAdmin'));
    expect(flat).toContain('As the PM, Requests looks as before.');
  });

  it('keep the 1.16 database update file when going back to 1.15, before the push', () => {
    // 1.15 never reads request_views, but Knex refuses a folder without a migration it has run.
    // Waiting requests are decided first: bells sent by 1.16 link to pages 1.15 doesn't have.
    const back = backSlice('To go back to 1.15, step by step:');
    expect(blocksOf(back).map((block) => block.trim())).toEqual([
      'git revert --no-commit <the 1.16 commit>',
      'git checkout <the 1.16 commit> -- db/migrations/024_request_views.js',
      'git commit -m "Back to 1.15"',
      'git push',
      'git pull origin deploy',
    ]);
    expect(back.indexOf('024_request_views.js')).toBeLessThan(back.indexOf('git push'));
    expect(existsSync(new URL('db/migrations/024_request_views.js', ROOT))).toBe(true);
    const flat = back.replace(/\s+/g, ' ');
    const clear = flat.indexOf('open Requests and approve or decline every waiting request');
    expect(clear).toBeGreaterThan(-1);
    expect(clear).toBeLessThan(flat.indexOf('1. On your computer'));
  });

  it('run no host command through npm run, and npm ci only to install', () => {
    // npm commands abort on the host. Local development (Getting started, Scripts) keeps npm run.
    const commands = blocksOf(cpanel);
    for (const block of commands) expect(block).not.toContain('npm run');
    const installs = commands.filter((block) => block.includes('npm ci'));
    expect(installs).toHaveLength(3);
    for (const block of installs) {
      const lines = block.split('\n').filter((line) => line.includes('npm ci'));
      expect(lines.map((line) => line.trim())).toEqual(['npm ci --omit=dev']);
    }
    // Step 6 (install and database), the Updating paragraph and the 1.10 steps, as they were.
    expect(installs[0]).toContain('source /home/cpuser/nodevenv/daybook/20/bin/activate');
    expect(installs[1].trim().split('\n')[0]).toBe('cd ~/daybook && git pull');
    expect(blocksOf(stepsFor('1.10'))).toContain(installs[2]);
  });

  it('give Checking and Fresh start the lean lines, each in its own block', () => {
    const checking = cpanel.slice(cpanel.indexOf('**Checking**'), cpanel.indexOf('**Backups**'));
    expect(blocksOf(checking).map((block) => block.trim())).toEqual([
      DOCTOR,
      `${DOCTOR} --notify=person@company.com`,
      leanScript('reset.js'),
      `${leanScript('reset.js')} --confirm=<DB_NAME>`,
    ]);
    const notes = readme.slice(readme.indexOf('## Deployment notes'), readme.indexOf(cpanel));
    expect(notes).toContain('- Deploy after 7 PM: the migrate line (Updating), then restart');
    expect(notes).not.toContain('npm run');
    expect(notes).toContain(
      'one database update (migration 020 adds one table, `task_file_links`)',
    );
    expect(notes.replace(/\s+/g, ' ')).toContain(
      'one database update (migration 021 adds three columns and two indexes to `project_tasks`)',
    );
    expect(notes.replace(/\s+/g, ' ')).toContain(
      'two database updates (migration 022 adds the `leave_requests` table, migration 023 adds two time columns to `leave_entries` and `leave_requests`)',
    );
    expect(notes.replace(/\s+/g, ' ')).toContain(
      'My leave for everyone who checks in, one Requests page for HR and Admins with Seen, one badge; one database update (024).',
    );
  });

  it('list leave by hours in Changes from the build guide (CONTRACT 32)', () => {
    const changes = readme.slice(readme.indexOf('Changes from the build guide'));
    expect(changes).toContain('**Leave by hours** (company request, CONTRACT 32, Daybook 1.15)');
  });

  it('list My leave and one Requests page in Changes from the build guide (CONTRACT 33)', () => {
    const changes = readme.slice(readme.indexOf('Changes from the build guide'));
    expect(changes).toContain(
      '**My leave and one Requests page** (company request, CONTRACT 33, Daybook 1.16)',
    );
  });
});
