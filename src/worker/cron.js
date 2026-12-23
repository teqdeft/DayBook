// The worker for hosts that can't keep a process running (shared cPanel hosting): run it from a
// cron job every minute with `npm run worker:cron`. Each run does one pass of the minute jobs
// (reminders, the check-out reminder and auto check-out, forgotten timers, then missing
// check-outs, timer reminders, the check-in reminders, HR's morning summary and evening wrap-up,
// the late alerts, the missed-report nudge and the due bell (CONTRACT 30), cleanup, Slack user
// sync, health log — their run keys, or for timer and check-in reminders the notifications and
// reminder rows themselves, make them run once per day, hour or 5 minutes), then the AI summary
// jobs (once per day or week; they call Gemini, so each starts only in the first 15 seconds of a
// run, else the next run does it), then sends Slack messages and desktop pushes every 10 seconds
// until about 50 seconds after the run started, and exits. A MySQL named lock keeps two runs from
// overlapping.
// On a server that can keep a process running, use `npm run worker` (src/worker/index.js) instead.
import { env } from '@/lib/env';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { aiHrNotesJob } from './jobs/aiHrNotes';
import { aiPmSummaryJob } from './jobs/aiPmSummary';
import { autoCheckoutJob } from './jobs/autoCheckout';
import { checkinRemindersJob } from './jobs/checkinReminders';
import { checkoutReminderJob } from './jobs/checkoutReminder';
import { cleanupJob } from './jobs/cleanup';
import { closeOpenTimersJob } from './jobs/closeOpenTimers';
import { healthLogJob } from './jobs/healthLog';
import { hrEveningSummaryJob } from './jobs/hrEveningSummary';
import { hrSummaryJob } from './jobs/hrSummary';
import { lateAlertsJob } from './jobs/lateAlerts';
import { markMissingCheckoutsJob } from './jobs/markMissingCheckouts';
import { missingReportNudgeJob } from './jobs/missingReportNudge';
import { pushNotificationsJob } from './jobs/pushNotifications';
import { reportReminderJob } from './jobs/reportReminder';
import { slackOutboxJob } from './jobs/slackOutbox';
import { slackUserSyncJob } from './jobs/slackUserSync';
import { taskDueRemindersJob } from './jobs/taskDueReminders';
import { timerRemindersJob } from './jobs/timerReminders';

const LOCK_NAME = 'daybook_worker_cron';
// A run must never outlive its slot: on shared hosting every leftover process counts against the
// account's process limit, and a stuck run would keep the lock, so nothing else would be sent.
const OVERRUN_SECONDS = 30;
const EXIT_GRACE_MS = 2_000;
// In order: at 00:05 a timer still running from yesterday is closed before its row is marked as
// a missing check-out (CONTRACT 25). The two morning jobs of CONTRACT 30 (the missed-report nudge,
// then the due bell) share office start and come right after the late alerts.
const MINUTE_JOBS = [
  reportReminderJob,
  checkoutReminderJob,
  autoCheckoutJob,
  closeOpenTimersJob,
  markMissingCheckoutsJob,
  timerRemindersJob,
  checkinRemindersJob,
  hrSummaryJob,
  hrEveningSummaryJob,
  lateAlertsJob,
  missingReportNudgeJob,
  taskDueRemindersJob,
  cleanupJob,
  slackUserSyncJob,
  healthLogJob,
  aiPmSummaryJob,
  aiHrNotesJob,
];
// Jobs that wait on Gemini (the PM summaries stop starting requests after 25 s, and one request
// may take 30 s). Starting one late could push the run past its limit, so after this much of a
// run it is left for the next run.
const SLOW_JOBS = new Set([aiPmSummaryJob, aiHrNotesJob]);
const SLOW_START_LIMIT_MS = 15_000;
const FAST_JOBS = [slackOutboxJob, pushNotificationsJob];
const FAST_EVERY_MS = 10_000;

/** `--seconds=50` (default): how long this run keeps sending before it exits. */
function runSeconds() {
  const arg = process.argv.find((value) => value.startsWith('--seconds='));
  const seconds = arg ? Number(arg.split('=')[1]) : 50;
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds, 55) : 50;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runJob(job) {
  try {
    await job.tick();
  } catch (error) {
    logger.error({ err: error, job: job.name }, 'job tick failed');
  }
}

async function main() {
  const startedAt = Date.now();
  const limitSeconds = runSeconds() + OVERRUN_SECONDS;
  setTimeout(() => {
    logger.error({ limitSeconds }, 'worker cron run took too long and was stopped');
    process.exit(1);
  }, limitSeconds * 1000).unref();
  if (!env.WORKER_CRON_ENABLED) {
    logger.info('worker cron: WORKER_CRON_ENABLED=false, nothing to do');
    return;
  }
  // The lock lives on one connection (a transaction pins it); it is released when that connection
  // ends, so a crashed run never blocks the next one.
  await db.transaction(async (trx) => {
    const [rows] = await trx.raw('SELECT GET_LOCK(?, 0) AS got', [LOCK_NAME]);
    if (Number(rows[0]?.got) !== 1) {
      logger.info('worker cron: the previous run is still going; this run is skipped');
      return;
    }
    try {
      for (const job of MINUTE_JOBS) {
        if (SLOW_JOBS.has(job) && Date.now() - startedAt >= SLOW_START_LIMIT_MS) {
          logger.debug({ job: job.name }, 'worker cron: late in the run; left for the next run');
          continue;
        }
        await runJob(job);
      }
      // Counted from the start, so slow minute jobs (Gemini) shorten the sending instead of
      // pushing the run past its limit; the next run sends the rest a minute later.
      const endAt = startedAt + runSeconds() * 1000;
      do {
        const started = Date.now();
        for (const job of FAST_JOBS) await runJob(job);
        const pause = FAST_EVERY_MS - (Date.now() - started);
        if (Date.now() + pause >= endAt) break;
        if (pause > 0) await wait(pause);
      } while (Date.now() < endAt);
    } finally {
      await trx.raw('SELECT RELEASE_LOCK(?)', [LOCK_NAME]);
    }
  });
}

main()
  .catch((error) => {
    logger.fatal({ err: error }, 'worker cron run failed');
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.destroy();
    // Normally the process ends here by itself; if a library left something open, end it anyway.
    setTimeout(() => process.exit(), EXIT_GRACE_MS).unref();
  });
