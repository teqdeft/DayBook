# Daybook

Phase 1 of Daybook: everyone checks in, logs their day and submits a daily report in one web app.
PMs, HR and the CEO see it live, and reports still post to Slack in the team's usual format.

- Spec: `docs/build-guide.txt` (text of "Daybook Phase 1 Build Guide").
- Design: `docs/design/` — the 13 approved artboards (3x) and `docs/design/1x/` (1x, 1440 px wide).
- Contract used to build it: `docs/CONTRACT.md` (module APIs, component APIs, conventions).

## Stack

Next.js 16 (App Router, plain JavaScript) · MySQL 8.4 through Knex + mysql2 · zod · dayjs ·
@slack/web-api · node-cron · exceljs · pino · lucide-react · CSS Modules with design tokens ·
Vitest and Playwright. Two processes: `web` (pages and `/api`) and `worker` (scheduled jobs and
Slack sending).

## Getting started

Requirements: Node.js 20.9 or newer (24 LTS recommended) and MySQL 8.4 (MariaDB 10.4+ also works for local development).

```bash
npm install
cp .env.example .env.local        # then fill in DB_*, SESSION_SECRET and the Slack values
npm run migrate                   # creates the tables
npm run seed                      # departments, the Internal client, default settings, first Admin
npm run dev                       # http://localhost:3000
npm run worker                    # in a second terminal: reminders, midnight jobs, Slack sending
```

Generate `SESSION_SECRET` with
`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

### Demo data and signing in locally

`npm run seed:demo` **wipes the database** and fills it with the people, projects, attendance and
reports from the design canvas (`npm run seed:demo -- --midday` gives the midday state of the
Today and Daily report artboards). It refuses to run in production. It also gives three projects
a plan for the project management screens: acme-store is off track (with a file, a note and an AI
summary written by hand, no AI asked), internal-tool is at risk and iwilltillimwell is on track;
the other projects have none (`db/demo/projectPlans.js`). greenleaf-shop has the yellow colour
label. acme-store also gets real files (`db/demo/projectFiles.js`, the small files in
`db/demo/files/`): a picture and a PDF on Simran's checkout task, a Word file on an Anyone task
and two Whole project files, one only for the PM and Admins. They go in the files folder
(`FILES_DIR`, in development `.daybook-files` by default), which `seed:demo` empties first (only
the files Daybook made). For the 1.13 board, the brand guide is also linked to the checkout task
(the PM and Admins file is left unlinked), three acme-store tasks have time from timers
(`db/demo/taskTimers.js`), and on internal-tool the CEO and Meera Pillai each took a task, so My
tasks has rows for the PM and the CEO.

Without Slack credentials, set `DEV_LOGIN_ENABLED=true` in `.env.local`: the sign-in page then shows
a "Development sign-in" list. It never exists when `NODE_ENV=production`. Demo accounts:
`vishal@company.com` (employee), `pm@company.com` (PM), `neha@company.com` (HR),
`ceo@company.com` (Admin).

## Scripts

| Script                            | Does                                                 |
| --------------------------------- | ---------------------------------------------------- |
| `dev`                             | Next.js in development mode                          |
| `build`, `start`                  | Production build (`output: 'standalone'`) and server |
| `worker`                          | Starts the worker process (cron jobs, Slack outbox)  |
| `migrate`, `migrate:make`, `seed` | Knex migrations and seeds                            |
| `seed:demo`                       | Demo data from the design canvas (development only)  |
| `lint`, `test`, `test:e2e`        | ESLint, Vitest, Playwright                           |

Tests use the database named in `.env.test.local` (for example `daybook_test`); each service test
file migrates it fresh.

### End-to-end tests (`npm run test:e2e`)

Playwright drives the real screens in the installed Google Chrome (no browser download): check in,
write and submit a report and the PM sees it; a report edit request approved; an HR attendance
correction; project management (the projects list, a project's tabs, tasks with Undo, a real PDF
and Word file read in the browser, a note, the deadline and a phase move, and another PM's view);
the Pending requests card and project colours (yellow, More colours, Escape in its panel, a colour
too light to see); today's to-do (the usual Slack list pasted, a tick, a suggested task marked done
already, the report with every line and a planned project submitted at 0 hours, the PM's popover
on the Team board); and every main screen per role with no console errors. The specs are in
`tests/e2e/`.

```bash
# Local: reuse the dev server that is already running (no second `next dev` is started)
E2E_BASE_URL=http://localhost:3000 npm run test:e2e

# CI: starts `next dev -p 3100` on its own database, daybook_e2e (created if missing)
npm run test:e2e
```

- The global setup migrates the server's database and runs `npm run seed:demo`; the global
  teardown runs it again, so the database ends in the normal demo state. **Both wipe that
  database.** Locally it is `DB_NAME` from `.env.local` (`daybook`), the one the dev server uses.
- The tests sign in through the development sign-in, so the server needs `DEV_LOGIN_ENABLED=true`
  (the CI mode sets it). That is also why CI runs `next dev` and not `next start`: the sign-in
  shortcut never exists in a production build.
- Next.js allows one `next dev` per project directory, so the CI mode runs on a clean checkout
  with no dev server running. CI needs `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` and
  `SESSION_SECRET` in the environment (no `.env.local` there).
- Tests run one at a time (`workers: 1`) because they share the demo data.
- `project-plan.spec.js` and `colors.spec.js` answer every `/api/ai/**` request in the browser, so
  the server never calls Google. The project-plan AI summary test needs the server to have a key:
  start the run with any value, for example `GEMINI_API_KEY=e2e-dummy-not-a-key npm run test:e2e`
  (never a real key, and never in a file); the test turns Project summaries on for itself and off
  again. Without a key it is skipped.
  `npx playwright show-trace test-results/<test>/trace.zip` opens the trace of a failed test.

## Changes from the build guide

- **Project managers don't check in, check out or write daily reports** (company decision). The
  PM role has no `attendance.self` or `report.self`, PMs are never tracked
  (`users.tracks_attendance = 0`, kept by the users service and migration 006), so they don't
  appear in attendance or report counts. Their sidebar is Projects, Team, Attendance, Requests and
  they start on the Team dashboard. They still approve report edits, manage their projects and
  handle project requests.
- **Check out always asks first** (company request). Checking out ends the day, so with the report
  submitted a "Check out now?" dialog opens (Cancel is focused); with the report pending it is the
  guide's "Your report isn't in yet" dialog, as before.
- **Project timers and breaks** (company request, CONTRACT 15). On Today, a "Working on" card
  starts and stops a timer per project (one at a time; switching stops the previous one), and a
  chip in the sidebar shows it on every page. The daily report's "Fill report from timers" turns
  the timers into hours per project (to the nearest 15 minutes) and task lines. Start break / End
  break pause and resume the timer; worked time (present minus breaks) drives the gap warning, and
  HR sees breaks and an over-allowance flag on Attendance. Admin chooses in Settings → Timers and
  breaks whether timers are off, optional (default) or required, and sets the daily break
  allowance. The worker stops timers left running at midnight and, in required mode, reminds
  people who have no timer running.
- **October 2026 requests** (CONTRACT 16): durations everywhere read as hours and minutes ("Late
  1h 37m", "1h 45m"); "Late after" in Settings gives a grace period (e.g. 9:35); the Team board
  shows "Due 6:30 PM" until the report time and "Missing" only after it; an Admin's attendance is
  hidden from Project managers and HR (lists, counts, detail pages, exports and notifications);
  employees can search their projects; the daily report has "Submit and check out"; the PM
  projects table shows each project's all-time hours under "Hours this week".
- **AI with Gemini, version label, notification center** (CONTRACT 20): see
  [AI with Gemini](#ai-with-gemini) below. The sidebar and sign-in page show the version, now
  "Daybook v1.16" (`src/config/version.js`, raised with each release). In the bell, clicking a
  notification marks it read; each one can be marked unread or deleted (swipe left on touch
  screens, with Undo), and the bell swings gently while there are unread ones.
- **My settings** (company request, CONTRACT 21): every person has a **My settings** page (last
  item in the sidebar, and in the account menu above Sign out). Changes save at once and affect
  only that person: which submit buttons the daily report shows (both, only Submit and check out,
  or only Submit report; a report can always be sent), whether new tasks start as In progress or
  Done, carrying unfinished tasks into the next report, the Slack preview, the three AI polish
  switches, the bell's swing, its sound and which sound plays, the preview cards (CONTRACT 26),
  and the theme (match the computer, light or dark). People who don't write reports (PMs, an Admin
  who isn't tracked) see only Notifications and Appearance.
  Stored in `user_preferences` (migration 013); until `npm run migrate` has run, everyone gets the
  defaults and changes can't be saved.
- **Timer lines remember their note** (fix, CONTRACT 21): a task line written by "Fill report from
  timers" keeps the timer note it came from (`report_tasks.timer_note`, migration 014), so a line
  reworded by Polish or by hand is no longer added again by the next Fill. Until
  `npm run migrate` has run, reports work as before and Fill matches by title only.
- **Hours range on the projects table** (company request, CONTRACT 16): PMs and Admins can pick
  This week, This month, All time or Custom on the Projects page, as inside a project. The hours
  column follows it; every project stays listed.
- **Project management** (company request, CONTRACT 22, Daybook 1.07): each project has a phase
  (Requirement gathering, Design, Development, Testing, Launch, Support), a deadline and planned
  dates per phase, and its priority tasks become the project's task list, each with a phase and a
  due date. From the tasks done in the last 3 full weeks Daybook works out whether the project is
  Off track, At risk or On track. The Projects list shows the health, phase, progress and deadline;
  the project page has tabs: Overview (health, progress, deadline, phase, critical tasks and the
  AI summary), Phases (the tasks, files and notes of each phase), Timeline and Hours (the project
  report as before). PMs add files (PDF, Word .docx, .txt or .md) and notes to a phase, and an AI
  summary can be written from them (see [AI with Gemini](#ai-with-gemini)). Only the project's PM
  and Admins change the plan or see its files, notes and summary; other PMs see the plan read only.
  Stored by migration 015; until `npm run migrate` has run, the screens work without phases or
  deadlines, and plans, files and notes can't be saved.
- **Pending requests card and project colours** (company request, CONTRACT 23, Daybook 1.08): on
  the Company overview, the **Pending requests** card is a link. It counts what waits for the
  person looking (report edits and new projects they may handle, and attendance fixes for those
  who correct attendance), says what that is ("2 edits, 1 new project, 1 fix" or "Nothing
  waiting") and opens Requests, or Attendance when only fixes wait. Requests says how many
  attendance fixes wait, with a link to Attendance. Projects get a **yellow** colour label, and a
  **More colours** button after the seven colours opens eight more and **Any colour** (the
  browser's colour picker); a colour too light or too dark to see in one of the themes is refused.
  Stored by migration 016; until `npm run migrate` has run, the first six colours keep working and
  yellow or a custom colour is refused with a clear message.
- **Today's to-do and unfinished-task suggestions** (company request, CONTRACT 24, Daybook 1.09):
  everyone who writes a daily report plans the day on Today under **Today's to-do**, by project,
  and ticks tasks off during the day. **Paste a list** takes the usual Slack post as it is
  ("Project: Pine Tree Lane" then "* task" lines) and matches each heading to a project. The to-do
  is the start of today's report: in the evening every project and task is already there (ticked
  ones Done), so only the hours and the statuses are left to check. PMs and Admins see it live on
  the Team board ("To-do: 2 of 5 done") and on the person's page; HR doesn't. Unfinished tasks
  are no longer copied into new reports: with "Suggest my unfinished tasks" on (My settings),
  picking a project shows its tasks still open from past reports, to add to today, mark done
  already or mark not needed. A project planned but not worked on can be submitted at 0 hours; it
  stays out of the Slack post and the hour totals, and its tasks are suggested again next time.
  **Post to Slack** sends the to-do, as the person, to a separate to-do channel that an Admin
  picks in Settings → Slack → **Post to-dos to** after adding the Daybook app to it; until one is
  picked the button stays hidden (reports still go to their own channel). Stored by migration
  017; until `npm run migrate` has run, the to-do and the suggestions work, but Post to Slack,
  Done already and Not needed answer "This needs the latest database update. Ask an Admin."
- **Update ready pop-up and What's new** (company request, CONTRACT 31, Daybook 1.15): when a new
  version is live, open pages say so and update only when the person chooses, keeping their work
  and bringing them back to the same page; each person sees what's new for them once, on whichever
  device they open first. No database update ("seen" is a preference).
- **Leave by hours** (company request, CONTRACT 32, Daybook 1.15): employees ask for, and HR marks,
  leave from one time to another on one day, in 30-minute steps inside office hours or the
  person's own shift. The hours come off the day's expected time and move the late mark when they
  start the day; totals show days plus hours ("2 days, 3h"). One database update (migration 023
  adds two time columns).
- **My leave and one Requests page** (company request, CONTRACT 33, Daybook 1.16): everyone who
  can ask for leave has **My leave** in the sidebar: what they took this year, what is coming up
  and what waits, then every request they sent and every leave marked for them, with its steps
  (sent, seen by HR, approved or declined with the reply), filters by status, earlier years and
  Cancel on a waiting one. PMs, HR and Admins decide every request on one **Requests** page: HR
  leave, work from home and corrections; Admins those plus report edits and new projects; PMs as
  before. HR and Admins switch between Waiting and Handled (the last 30 days). A **New** tag marks
  a request the person hasn't looked at yet, and "Seen by Neha" says who else has. Attendance keeps
  one line that opens Requests, the one badge is on Requests, and Overview's Pending requests
  counts all five kinds. Corrections say Declined, like every other request. A new project request
  now reaches the person's PM and every Admin. One database update (migration 024 adds one table,
  `request_views`); until it runs, everything works but Seen.

## Slack setup (one Slack app per environment)

1. Go to <https://api.slack.com/apps> → **Create New App** → **From scratch**. Name it `Daybook`
   and pick your company workspace.
2. **OAuth & Permissions**
   - **Redirect URLs** → add `APP_URL/api/auth/slack/callback`, for example
     `https://daybook.yourcompany.com/api/auth/slack/callback`. Slack only accepts HTTPS here; to
     test sign-in on your own computer, expose it through an HTTPS tunnel (for example Cloudflare
     Tunnel or ngrok), use that address as `APP_URL`, and open Daybook through it.
   - **Bot Token Scopes** → `chat:write`, `chat:write.customize`, `im:write`, `users:read`,
     `users:read.email`, `channels:read`.
   - **User Token Scopes** → `openid`, `email`, `profile` (Sign in with Slack).
3. **App Home** → set the bot's display name to `Daybook`.
4. **Install to Workspace** (OAuth & Permissions page) and approve. Copy the **Bot User OAuth
   Token** (`xoxb-...`).
5. **Basic Information → App Credentials** → copy the **Client ID**, **Client Secret** and
   **Signing Secret**.
6. Find the **workspace (team) ID**: it starts with `T`, for example in the browser address when
   Slack is open on the web (`app.slack.com/client/T0123ABCD/...`).
7. Put the values in `.env.local` (never commit them):

   ```bash
   APP_URL=https://daybook.yourcompany.com
   SLACK_CLIENT_ID=...
   SLACK_CLIENT_SECRET=...
   SLACK_TEAM_ID=T...
   SLACK_BOT_TOKEN=xoxb-...
   SLACK_SIGNING_SECRET=...
   ```

8. Restart `npm run dev` (or the web server) and `npm run worker` — the worker sends every Slack
   message from the outbox.
9. In Slack, invite the bot to the report channel: `/invite @Daybook` in `#daily-reports`, and to
   the to-do channel if people post their morning to-do (for example `#daily-todo`).
10. In Daybook as Admin: **Settings → Slack** shows **Connected**; pick the channel under **Post
    reports to** (and the to-do channel under **Post to-dos to**, or leave "Don't post to-dos"),
    check the switches, and **Save changes**.
11. Make sure everyone's Daybook email is their Slack email. Their Slack ID is saved at first
    sign-in, and the worker's hourly `slack-user-sync` job looks up anyone still missing.
12. Test: submit a daily report — it appears in the channel within about 10 seconds, under the
    person's name and photo. Submitting again updates the same message.

## Desktop notifications

Every bell notification can also pop up on the person's computer (the Windows notification
centre), even when Daybook is minimised. The browser's Web Push does the delivery; the worker's
`push-notifications` job sends new notifications every 10 seconds, and one that couldn't be
delivered within an hour is dropped rather than shown late.

1. Generate the VAPID keys once per environment and put them in `.env.local` (never commit them):

   ```bash
   npx web-push generate-vapid-keys
   ```

   ```bash
   VAPID_PUBLIC_KEY=B...            # "Public Key" from the command
   VAPID_PRIVATE_KEY=...            # "Private Key"; stays on the server
   VAPID_SUBJECT=mailto:it@yourcompany.com
   ```

   Restart `web` and `worker`. Keep the keys: new keys cut off every browser until each person
   opens Daybook again (it then renews the subscription by itself). Without keys nothing is sent.

2. Admin: **Settings → Notifications → Show Daybook notifications on people's computers** (on by
   default) is the switch for everyone. **Save changes**.
3. Each person, once in each browser: open the bell, turn on **Show on this computer**, then click
   **Allow** when the browser asks. "Blocked" means they said no earlier: allow notifications for
   the Daybook site in the browser's site settings (the lock icon in the address bar). Signing out
   turns it off for that browser; it comes back on by itself when the same person signs in there
   again, never for someone else. While Daybook is open, a new notification also lights the bell.
   While a Daybook window is in front and Show a preview is on (My settings), Daybook shows its
   own card instead of the pop-up (Safari still shows the pop-up). Until someone clicks in a
   Daybook window, the browser doesn't let it play a sound, so the pop-up still shows, with its
   sound.
4. To get notifications while every Daybook window is closed, Chrome or Edge must keep running in
   the background: Chrome → **Settings → System → Continue running background apps when Google
   Chrome is closed**; Edge → **Settings → System and performance → Continue running background
   extensions and apps when Microsoft Edge is closed**. Windows must also allow notifications from
   the browser (**Settings → System → Notifications**), and Do not disturb hides them.

Push needs HTTPS (or `localhost` in development). The worker needs outbound HTTPS to the browsers'
push services (`fcm.googleapis.com` for Chrome, `*.notify.windows.com` for Edge).

## AI with Gemini

Six features use Google Gemini: **Polish with AI** (the top-bar button for every task, a
sparkle on each task line for one task, and polishing after **Fill report from timers**; each
person can turn these off in My settings), a **daily summary for PMs** at 7 PM (bell + Slack
DM), **weekly HR notes** on the week's last working day, **Ask Daybook** (Admin, PMs, HR;
each sees only what their screens show) and **Project summaries** (on a project's Overview, from
its files and notes; the project page says "AI", never "Gemini"). Saved summaries are under
**Summaries**.

1. Create a key at [Google AI Studio](https://aistudio.google.com) → **Get API key** → **Create
   API key**. Keep it private (never in chat, Slack, email or git).
2. Add it to `.env.local` on the server and restart `web` and `worker`:

   ```bash
   GEMINI_API_KEY=AIza...
   ```

   Optional: `GEMINI_MODEL` (default `gemini-3.5-flash-lite`) and `GEMINI_SMART_MODEL` (default
   `gemini-3.5-flash`, used by Ask Daybook) when Google renames its models. On the free tier the
   newest models are often overloaded ("high demand") and slow; Ask Daybook then answers with
   `GEMINI_MODEL` instead.

3. Admin: **Settings → AI → Use AI (Gemini)**, choose the features and the daily limit (200
   requests for the whole company by default), **Save changes**. Each person also has their own
   daily caps: 40 polish requests (each sparkle press is one), 30 Ask Daybook questions and 15
   project summaries. With many people polishing line by line, raise the company limit to match.
   **Project summaries** starts off; turn it on only with the key on a paid plan (see below).

Privacy: people's names go to Gemini as "Person 1", "Person 2" in summaries and HR notes; emails,
phone numbers, IPs and Slack ids are never sent (Ask Daybook sends the names its answers need,
and its page says so). Prompts and answers are never logged; `ai_usage` keeps only counts. On the
free tier Google may use the data to improve its models. Without a key, or with AI switched off,
Daybook looks and works as before. The worker needs outbound HTTPS to
`generativelanguage.googleapis.com`.

Project files and notes: a PM adds a **PDF, Word .docx, .txt or .md** file (up to 20 MB; the
first 100 pages and 200,000 characters are kept) or types a note. The file is read in the PM's
browser and **only its text goes to the AI** (from 1.12 the file itself is kept too, in the
private files folder `FILES_DIR`, and only the PM, Admins and people on the project open it; task
files are never read for the AI). A scanned PDF has no text to
read: paste the key parts as a note instead (an old Word .doc must be saved as .docx or PDF
first). When a PM writes a summary, up to 50,000 characters of that text **go to Google**, with
contact details masked and people's names as tokens. Client documents are often confidential, so
keep the Gemini key on a **paid plan** (on the free tier Google may use the data to improve its
models) before an Admin turns on **Settings → AI → Project summaries**. Logs and audit rows never
hold the text of files and notes, and Ask Daybook never reads it.

## Deployment notes

- Run behind Caddy or Nginx with HTTPS and `TRUST_PROXY=true`, so the client IP (used for Office
  check-in) comes from `X-Forwarded-For`. Save the office's static public IP in Settings.
- Set `WORKER_CRON_ENABLED=false` on any extra web servers so jobs run once.
- Deploy after 7 PM: the migrate line (Updating), then restart `web` and `worker`. `/api/health` checks the
  database for uptime monitoring.
- Daybook 1.07 (project management): run the migrate line (Updating) before the restart (migration 015 adds
  the plan, files and summary tables). There is nothing new to install on the server: the PDF
  reader (`pdfjs-dist`, a dev dependency) is bundled into the build. **Project summaries** in
  Settings → AI starts off.
- Daybook 1.08 (Pending requests card, project colours): run the migrate line (Updating) before the restart
  (migration 016 changes `projects.color` so it can hold yellow and custom colours; until it runs,
  the first six colours keep working and yellow or a custom colour is refused with a clear
  message). There is nothing new to install.
- Daybook 1.09 (today's to-do, suggestions): run the migrate line (Updating) before the restart (migration
  017 adds the to-do's Slack columns to `daily_reports` and "Done already" / "Not needed" to
  `report_tasks`). There is nothing new to install. To-dos post to Slack only once an Admin picks
  a channel under Settings → Slack → **Post to-dos to**. Report saves and to-do writes run at the
  READ COMMITTED isolation level, so two people carrying a task at once never deadlock. A database
  whose binary log is in statement format can't log that: then the log shows one warning ("report
  writes run at the default isolation level") and writes work as before.
- Daybook 1.10 (HR tools): run the migrate line before the restart; nothing new to install.
  Migration 018 adds four tables, adds columns to attendance and attendance_breaks (each table is
  copied once: a few seconds in which check-ins wait), and rebuilds away breaks for timer Removes
  since 1 Nov 2026, so Breaks and Worked for those days change on Attendance and in the Excel
  files. Tell HR before payroll. If the line stops with Aborted, run the unlock line, then the
  migrate line again (Updating, 1.10 step 2); it continues where it stopped.
- Daybook 1.11 (bell sound and preview): no database update and nothing new to install. People
  choose the sound and the preview in My settings; the default is a chime for important
  notifications only (from 1.13 a chime for every notification: Sound is All for everyone who
  never chose, Off stays Off). Each person can also pick the sound: Chime, Soft bell, Ding or Pop.
- Daybook 1.12 (project board, task files and the Files tab): a database update (migration 019
  adds three tables and two columns to project documents) and a new setting, `FILES_DIR`, the
  private folder for files. Nothing new to install. Without `FILES_DIR` Daybook works, but files
  are off.
- Daybook 1.13 (task board and table, files from the project on tasks, Assign to me, My tasks, calm
  motion): one database update (migration 020 adds one table, `task_file_links`). Nothing new to
  install and no new setting.
- Daybook 1.14 (My tasks with status tabs, Completed tasks, Given by me, task status set by hand, a
  notice when someone says a task is done): one database update (migration 021 adds three columns
  and two indexes to `project_tasks`). Nothing new to install and no new setting.
- Daybook 1.15 (leave requests and Sick today, leave by hours, a notice when a task is blocked, a
  morning bell for tasks due today or overdue, the Daily reports page, a morning reminder for
  yesterday's missing report): two database updates (migration 022 adds the `leave_requests`
  table, migration 023 adds two time columns to `leave_entries` and `leave_requests`). Nothing new
  to install and no new setting. Open Daybook pages now say when a new version is live (after
  Restart) and update when the person chooses; everyone sees What's new once. Nothing to set up.
  A build made outside GitHub needs `DAYBOOK_BUILD_ID` for this. The month Excel's People sheet:
  "Paid leave days", "Unpaid leave days" and "Planned leave days" are now "… (whole days)" and
  count whole days only; half days and leave by hours are in three new columns at the end, "Paid
  leave (hours)", "Unpaid leave (hours)" and "Planned leave (hours)". A sheet or formula that
  reads these columns by name needs the new names.
- Daybook 1.16 (My leave, one Requests page, Seen): My leave for everyone who checks in, one
  Requests page for HR and Admins with Seen, one badge; one database update (024). Migration 024
  adds one table, `request_views`. Nothing new to install and no new setting. Bells about new
  leave, work from home and correction requests now open Requests; leave decisions open My leave.
  A new project request now also tells every Admin (the bell, and a Slack message when "Send
  requests to the PM on Slack" is on).

## Deploying on cPanel (Setup Node.js App)

Needs: cPanel with **Setup Node.js App**, Node.js **20.9 or newer** (24 recommended), MySQL 8 or MariaDB
10.4+, **Terminal** (or SSH), **Cron Jobs** and AutoSSL. Replace `cpuser` with your cPanel username
and `daybook.yourcompany.com` with your address.

1. **Domain and HTTPS** — Domains → create `daybook.yourcompany.com`, then SSL/TLS Status → Run
   AutoSSL.
2. **Database** — MySQL Databases → create a database and a user, add the user to the database
   with ALL PRIVILEGES.
3. **Code** — GitHub builds Daybook for you: `.github/workflows/build-for-cpanel.yml` runs on every
   push to `main` (Linux, Node 20) and publishes the finished app to the **`deploy`** branch
   (shared hosting can't run `next build`: it runs out of memory). Check GitHub → Actions shows a
   green "Build for cPanel" run. Then Git Version Control → Create → clone your repository into
   `/home/cpuser/daybook` (not inside `public_html`) and switch it to `deploy` in Terminal:
   `cd ~/daybook && rm -rf .next && git fetch origin && git checkout -B deploy origin/deploy`.
   A private repo needs a deploy key (cPanel → SSH Access → add the public key to your Git host).
4. **Settings file** — in File Manager create `/home/cpuser/daybook/.env.local` (never commit it)
   from `.env.example` with your live values: `APP_URL=https://daybook.yourcompany.com`,
   `DB_HOST=localhost`, `DB_NAME`/`DB_USER`/`DB_PASSWORD` from step 2, a new `SESSION_SECRET`,
   `SEED_ADMIN_EMAIL` = the CEO's Slack email, the production Slack values, new VAPID keys,
   `DEV_LOGIN_ENABLED=false`, `TRUST_PROXY=false` (checked in step 9).
5. **Node.js app** — Setup Node.js App → Create Application: Node.js version 20 or newer, Application mode
   **Production**, Application root `daybook`, Application URL `daybook.yourcompany.com` (the main address, not a path like `/api`),
   Application startup file **`server.cjs`** → Create. Copy the "Enter to the virtual environment"
   command shown at the top of the page.
6. **Install and database** — in Terminal (use your Node version folder, e.g. `20`):

   ```bash
   source /home/cpuser/nodevenv/daybook/20/bin/activate && cd /home/cpuser/daybook
   npm ci --omit=dev
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js seed:run
   ```

   The two database lines do what `npm run migrate` and `npm run seed` do, each as one lean Node
   process like the worker cron in step 8 (no npm, small thread pools): through npm, the host's
   process and thread limits can stop them with only `Aborted`. Don't run `npm run build` on the
   server; the `deploy` branch already contains the build. Never run `npm run seed:demo` on the
   live database.

7. **Start** — back in Setup Node.js App press **Restart**, then open
   `https://daybook.yourcompany.com`: the sign-in page appears; `/api/health` answers
   `{"ok":true}`.
8. **Worker** — Cron Jobs → add a job running **every minute** (`* * * * *`):

   ```bash
   /bin/bash -c 'source /home/cpuser/nodevenv/daybook/20/bin/activate && cd /home/cpuser/daybook && export NODE_ENV=production UV_THREADPOOL_SIZE=2 && exec node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js src/worker/cron.js' > /home/cpuser/worker-cron.log 2>&1
   ```

   It sends Slack messages and desktop notifications and runs the reminders and midnight jobs
   (`src/worker/cron.js`). On a VPS you can instead keep `npm run worker` running (PM2/systemd).
   The command is deliberately lean, because shared hosting limits processes and threads: it runs
   one Node process (no npm, no login shell) with small thread pools, and Node's WebAssembly
   memory reservation off (the host refuses it). `~/worker-cron.log` holds the last run's output.

9. **Office network** — sign in as Admin → Settings → Check-in → Add network. The IP filled in is
   the address Daybook sees for you. From the office it must be the office's public IP. If it
   shows `127.0.0.1` or the server's own address, set `TRUST_PROXY=true` in `.env.local`, press
   Restart and check again.
10. **Slack** — set the Slack app's redirect URL to
    `https://daybook.yourcompany.com/api/auth/slack/callback`, invite the bot to the report
    channel and pick it in Settings → Slack.
11. **People** — the CEO signs in with Slack; HR adds everyone else in People with their Slack
    emails.

**Updating** (after 7 PM): push to `main` and wait for the green "Build for cPanel" run on GitHub;
then in Terminal (after the `source` command):

```bash
cd ~/daybook && git pull
npm ci --omit=dev
NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
```

and press Restart in Setup Node.js App. The last line does what `npm run migrate` does, as one
lean Node process like the worker cron: run through npm on the host, it can stop with only
`Aborted`. It ends with "Batch … run" or "Already up to date". If it says the
migration table is already locked (a run was stopped part way), run the same line once with
`migrate:unlock` in place of `migrate:latest`, then the line again. For 1.07 the migrate step must
come before Restart (it adds the project plan tables); nothing new is installed on the server, and
Settings → AI → Project summaries starts off. For 1.08 too: migrate before Restart (migration 016
changes the project colour column), nothing new to install. For 1.09 too: migrate before Restart
(migration 017 adds the to-do columns), nothing new to install; then, to post to-dos to Slack, add
the Daybook app to the to-do channel and pick it in Settings → Slack → **Post to-dos to**.

For 1.10 (HR tools), step by step:

1. phpMyAdmin → your Daybook database → Export → Go: keep the file as a backup.
2. In Terminal, after the `source` command, the three lines as usual, one at a time:

   ```bash
   cd ~/daybook && git pull
   ```

   ```bash
   npm ci --omit=dev
   ```

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   The last one prints `018: rebuilt N away breaks (M skipped)`. If it stops with `Aborted` (or
   says the migration table is already locked), the stopped run left the lock on. Run this line
   once:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:unlock
   ```

   then the migrate line again; it continues where it stopped:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

3. Press Restart in Setup Node.js App right away.
4. As Admin, before the next working morning: Settings → Attendance marks (Payroll month starts
   on day), Settings → HR updates (the morning summary at 10:00 and check-in reminders after 30
   minutes are on by default), Settings → Slack (two new switches), Attendance → Holidays (add
   this year's).
5. Tell the team that check-in reminders start the next working day. HR's first late alerts come
   at office end of the next working day.

For 1.11 (bell sound and preview), step by step:

1. Wait for the green "Build for cPanel" run on GitHub. Then in Terminal, after the `source`
   command (it also goes to `~/daybook`):

   ```bash
   git pull origin deploy
   ```

2. Press Restart in Setup Node.js App. There is no migrate line this time, and nothing new to
   install.

Pages that are already open keep working as in 1.10 until they are loaded again.

For 1.12 (project board and files), step by step:

1. phpMyAdmin → your Daybook database → Export → Go: keep the file as a backup.
2. File Manager → your home folder (`/home/cpuser`, where `daybook` and `public_html` are) →
   \+ Folder → `daybook-files` (a new, empty folder: Daybook refuses a folder that already holds
   other files); right-click it → Change Permissions → 700. Never put it inside `daybook` or
   `public_html`.
3. File Manager → open `/home/cpuser/daybook/.env.local` (right-click → Edit) and add the line
   `FILES_DIR=/home/cpuser/daybook-files` → Save Changes. This file is read by the app and by the
   worker cron; a variable set only in Setup Node.js App isn't seen by the worker.
4. Wait for the green "Build for cPanel" run on GitHub. Then in Terminal, after the `source`
   command (it also goes to `~/daybook`):

   ```bash
   git pull origin deploy
   ```

   then the migrate line:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   It ends with "Batch … run". If it stops with `Aborted` (or says the migration table is already
   locked), run this line once:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:unlock
   ```

   then the migrate line again; it continues where it stopped:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

5. Press Restart in Setup Node.js App.
6. As Admin: Settings → Files shows "Space used: 0 KB of 10 GB" and no warning. Set Storage limit
   to about half of the free space under cPanel → Disk Usage, then Save.
7. Test: open a project → Files → Upload files → a small PDF → open it; then one 50 MB file; then
   check cPanel → Resource Usage for faults. In Terminal, after the `source` command, in
   `~/daybook`:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/doctor.js
   ```

   It shows "✓ File storage is ready".

To go back to 1.11: on your computer, revert the 1.12 commit on `main` but keep its database update
file: `git revert --no-commit <the 1.12 commit>`, then
`git checkout <the 1.12 commit> -- db/migrations/019_project_files.js`, then
`git commit -m "Back to 1.11"`, and push. Without that file, the doctor line and the migrate line
stop with "The migration directory is corrupt" (the database has run 019); 1.11 never reads it.
After the green build, `git pull origin deploy` and Restart. Leave the database as it is (1.11
ignores the new tables; Whole project notes don't show in 1.11 but are kept) and leave the files
folder; nothing reads it.

For 1.13 (task board and My tasks), step by step:

1. phpMyAdmin → your Daybook database → Export → Go: keep the file as a backup.
2. Wait for the green "Build for cPanel" run on GitHub. Then in Terminal, after the `source`
   command (it also goes to `~/daybook`):

   ```bash
   git pull origin deploy
   ```

   then the migrate line:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   It ends with "Batch … run". If it stops with `Aborted` (or says the migration table is already
   locked), run this line once:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:unlock
   ```

   then the migrate line again; it continues where it stopped:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   If it says `Lock wait timeout exceeded` instead, the database was busy for 30 seconds and
   nothing was changed. Wait a minute, then run the migrate line again (no unlock line needed).

3. Press Restart in Setup Node.js App.
4. Check, in Terminal after the `source` command:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/doctor.js
   ```

   It shows "✓ Database is up to date" (no "020_task_file_links.js" left to run).

5. Test: as the PM, open a project → Board → Add task → pick a person under Assign to → From
   project files → tick a file → Attach → Add task; the card shows the file. As an Admin, on any
   card press Assign to me; Overview shows it under My tasks.

To go back to 1.12, step by step:

1. On your computer, in the Daybook folder:

   ```bash
   git revert --no-commit <the 1.13 commit>
   ```

2. Put the database update file back. The live database has run it; without it, the doctor line
   and the migrate line stop with "The migration directory is corrupt" (1.12 never reads the new
   table):

   ```bash
   git checkout <the 1.13 commit> -- db/migrations/020_task_file_links.js
   ```

3. Save the change:

   ```bash
   git commit -m "Back to 1.12"
   ```

4. Send it to GitHub:

   ```bash
   git push
   ```

   GitHub's "Migration check" turns red for this commit (1.12's check undoes 019 while 020 is
   still there). That is expected. Only "Build for cPanel" must be green.

5. Wait for the green "Build for cPanel" run. Then in Terminal, after the `source` command:

   ```bash
   git pull origin deploy
   ```

6. Press Restart in Setup Node.js App. Leave the database as it is: files linked to tasks stay in
   Files; the tasks just stop showing them.

For 1.14 (My tasks with status), step by step:

1. phpMyAdmin → your Daybook database → Export → Go: keep the file as a backup.
2. Wait for the green "Build for cPanel" and "Migration check" runs on GitHub (the check tries this
   update on MySQL 8.4 first). Then in Terminal, after the `source` command (it also goes to
   `~/daybook`):

   ```bash
   git pull origin deploy
   ```

   then the migrate line:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   It ends with "Batch … run". If it stops with `Aborted` (or says the migration table is already
   locked), run this line once:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:unlock
   ```

   then the migrate line again; it continues where it stopped:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   If it says `Lock wait timeout exceeded` instead, the database was busy for 30 seconds and
   nothing was changed. Wait a minute, then run the migrate line again (no unlock line needed).

3. Press Restart in Setup Node.js App.
4. Check, in Terminal after the `source` command:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/doctor.js
   ```

   It shows "✓ Database is up to date" (no "021_task_work_status.js" left to run).

5. Test: as an employee, open Today → a task under Priority tasks → Status → Done; the row says
   "Reported done". As the PM, the bell shows "… says a task is done"; open it: My tasks opens on
   Given by me, Reported done. Press Mark complete; the task moves to Completed. As an Admin, tick
   a task on My tasks: it stays, under Completed.

To go back to 1.13, step by step:

1. On your computer, in the Daybook folder:

   ```bash
   git revert --no-commit <the 1.14 commit>
   ```

2. Put the database update file back. The live database has run it; without it, the doctor line
   and the migrate line stop with "The migration directory is corrupt" (1.13 never reads the new
   columns):

   ```bash
   git checkout <the 1.14 commit> -- db/migrations/021_task_work_status.js
   ```

3. Save the change:

   ```bash
   git commit -m "Back to 1.13"
   ```

4. Send it to GitHub:

   ```bash
   git push
   ```

   If GitHub's "Migration check" turns red for this commit, that is expected. Only "Build for
   cPanel" must be green.

5. Wait for the green "Build for cPanel" run. Then in Terminal, after the `source` command:

   ```bash
   git pull origin deploy
   ```

6. Press Restart in Setup Node.js App. Leave the database as it is: statuses set by hand stay in
   the database; 1.13 shows chips from daily reports only.

For 1.15 (leave requests, blocked and due notices, Daily reports), step by step:

1. phpMyAdmin → your Daybook database → Export → Go: keep the file as a backup.
2. Wait for the green "Build for cPanel" and "Migration check" runs on GitHub (the check tries this
   update on MySQL 8.4 first). Then in Terminal, after the `source` command (it also goes to
   `~/daybook`):

   ```bash
   git pull origin deploy
   ```

   then the migrate line:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   It runs two database updates: 022 (leave requests) and 023 (times for leave by hours). Both
   take seconds. It ends with "Batch … run". If it stops with `Aborted` (or says the migration
   table is already locked), run this line once:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:unlock
   ```

   then the migrate line again; it continues where it stopped:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   If it says `Lock wait timeout exceeded` instead, the database was busy for 30 seconds and
   nothing was changed. Wait a minute, then run the migrate line again (no unlock line needed).

3. Press Restart in Setup Node.js App. Pages already open stay on 1.14 until they move to another
   page; from the next update on, they show Update ready.
4. Check, in Terminal after the `source` command:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/doctor.js
   ```

   It shows "✓ Database is up to date" (no "022_leave_requests.js" or "023_leave_hours.js" left
   to run).

5. Test: as an employee, open Today → "Taking leave?" → Ask HR, pick a day next week, pick Hours,
   From 9:30 AM, To 11:30 AM, Send request; the line "Waiting for HR: …" shows. As HR, the bell
   shows "… asked for leave on …"; open it, press Approve on the Leave requests card, then Approve
   in the dialog. As the PM, open Daily reports in the sidebar: today's submitted reports and Tasks
   to watch show. As an employee, set a task's Status to Blocked; the PM's bell shows "… says a
   task is blocked".
6. On working days at office start, people with tasks due today or overdue get one bell, and
   people who checked in yesterday (a working day) without sending that report get one bell (and
   a Slack message when "Remind people who have not submitted" is on). The worker runs the new
   version from the `git pull` on. So if you update on a working morning after office start,
   these go out within a minute: the due bell until two hours after office start, the report
   bell until the report lock.

To go back to 1.14, step by step:

Before you start: as HR or an Admin, open Attendance and approve or decline every request on the
Leave requests card. 1.14 doesn't show leave requests, so a request still waiting when you go back
stays unseen until 1.15 is back.

1. On your computer, in the Daybook folder:

   ```bash
   git revert --no-commit <the 1.15 commit>
   ```

2. Put the database update files back. The live database has run it; without it, the doctor line
   and the migrate line stop with "The migration directory is corrupt" (1.14 never reads the new
   table or columns):

   ```bash
   git checkout <the 1.15 commit> -- db/migrations/022_leave_requests.js db/migrations/023_leave_hours.js
   ```

3. Save the change:

   ```bash
   git commit -m "Back to 1.14"
   ```

4. Send it to GitHub:

   ```bash
   git push
   ```

   If GitHub's "Migration check" turns red for this commit, that is expected. Only "Build for
   cPanel" must be green.

5. Wait for the green "Build for cPanel" run. Then in Terminal, after the `source` command:

   ```bash
   git pull origin deploy
   ```

6. Press Restart in Setup Node.js App. Leave the database as it is: the `leave_requests` table
   stays and 1.14 never reads it. Leave that HR approved stays as leave. A request still waiting
   shows again when 1.15 is back. Leave by hours shows in 1.14 as the half day that holds most of
   its hours; its times stay in the database and show again when 1.15 is back. In 1.14, to change
   such a leave, remove it and mark it again.

For 1.16 (My leave, one Requests page, Seen), step by step:

Before you push: "Not seen yet" on My leave starts on the 1.16 release day, the `since` of the
1.16 entry in `src/config/whatsNew.js`. If 1.16 goes live on a later day, set `since` to that day
first.

1. phpMyAdmin → your Daybook database → Export → Go: keep the file as a backup.
2. Wait for the green "Build for cPanel" and "Migration check" runs on GitHub (the check tries this
   update on MySQL 8.4 first). Then in Terminal, after the `source` command (it also goes to
   `~/daybook`):

   ```bash
   git pull origin deploy
   ```

   then the migrate line:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   It runs one database update: 024 (who has seen a request). It takes a second and ends with
   "Batch … run". If it stops with `Aborted` (or says the migration table is already locked), run
   this line once:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:unlock
   ```

   then the migrate line again; it continues where it stopped:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 node_modules/knex/bin/cli.js migrate:latest
   ```

   If it says `Lock wait timeout exceeded` instead, the database was busy for 30 seconds and
   nothing was changed. Wait a minute, then run the migrate line again (no unlock line needed).

3. Press Restart in Setup Node.js App.
4. Check, in Terminal after the `source` command:

   ```bash
   NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/doctor.js
   ```

   It shows "✓ Database is up to date" (no "024_request_views.js" left to run).

5. Test: as an employee, open My leave in the sidebar: your leave and its numbers show. As HR,
   open Requests: leave, work from home and correction requests show; Attendance shows "… are
   waiting for you. Open Requests". As the PM, Requests looks as before.

To go back to 1.15, step by step:

Before you start: as HR or an Admin, open Requests and approve or decline every waiting request.
1.15 shows them on Attendance again, but bells sent by 1.16 link to pages 1.15 doesn't have.

1. On your computer, in the Daybook folder:

   ```bash
   git revert --no-commit <the 1.16 commit>
   ```

2. Put the database update file back. The live database has run it; without it, the doctor line
   and the migrate line stop with "The migration directory is corrupt" (1.15 never reads the new
   table):

   ```bash
   git checkout <the 1.16 commit> -- db/migrations/024_request_views.js
   ```

3. Save the change:

   ```bash
   git commit -m "Back to 1.15"
   ```

4. Send it to GitHub:

   ```bash
   git push
   ```

   If GitHub's "Migration check" turns red for this commit, that is expected. Only "Build for
   cPanel" must be green.

5. Wait for the green "Build for cPanel" run. Then in Terminal, after the `source` command:

   ```bash
   git pull origin deploy
   ```

6. Press Restart in Setup Node.js App. Leave the database as it is: the `request_views` table
   stays and 1.15 never reads it. Who has seen a request shows again when 1.16 is back.

**Checking** — the doctor line (after the `source` command, in `~/daybook`):

```bash
NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/doctor.js
```

It shows whether every database update has run ("✓ Database is up to date"), whether the worker
cron is running, whether Slack works, whether file storage is ready ("✓ File storage is ready (1.2
GB of 10 GB used)") and who gets desktop notifications; it prints no secrets. With
`--notify=person@company.com` at the end it also sends that person a test notification:

```bash
NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/doctor.js --notify=person@company.com
```

**Fresh start** — this line shows what's in the database:

```bash
NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/reset.js
```

and this one empties every table (people, data, settings, sign-ins) and runs the base seeds again,
leaving only the Admin from `SEED_ADMIN_EMAIL`:

```bash
NODE_ENV=production UV_THREADPOOL_SIZE=2 node --disable-wasm-trap-handler --v8-pool-size=2 --import ./src/worker/alias.js scripts/reset.js --confirm=<DB_NAME>
```

It also empties the files folder (only when it holds Daybook's marker file, and only the files
Daybook made). It can't be undone: export a backup in phpMyAdmin first.

**Backups**: enable cPanel backups, or add a nightly cron with `mysqldump`, and test a restore once
a month. Files are not in the phpMyAdmin export. Once a month: File Manager →
`daybook-files/files/<year>/` → right-click last month's folder (for example `11`) → Compress →
Zip; right-click the zip → Download; then delete the zip on the server. Keep it with that month's
database export. If a month folder is over 2 GB, download the folder with an SFTP app (for example
FileZilla, with your cPanel login) instead of zipping it. cPanel backups (and JetBackup) include
the folder. To restore: put each month folder back under `daybook-files/files/<year>/` (File
Manager → Upload the zip → Extract), then import the database export in phpMyAdmin. Files that
aren't back show 'This file is missing.'
