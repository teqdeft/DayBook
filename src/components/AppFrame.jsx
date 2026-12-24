// Server only: loads what the shell needs (company name, nav badges, the timer state for the
// sidebar's timer chip, the person's preferences, their newest notification id for the live bell)
// and renders the sidebar and main area around a page, with the update engine and the What's new
// window (CONTRACT 31). Used by src/app/(app)/layout.js and by the not-found page for signed-in
// people.
import { cache } from 'react';
import { homePathFor, navigationFor } from '@/config/navigation';
import { APP_VERSION } from '@/config/version';
import { logger } from '@/lib/logger';
import { can } from '@/lib/permissions';
import { aiAsk } from '@/modules/aiAsk';
import { aiSummaries } from '@/modules/aiSummaries';
import { attendance } from '@/modules/attendance';
import { dashboard } from '@/modules/dashboard';
import { notifications } from '@/modules/notifications';
import { preferences, preferencesFor } from '@/modules/preferences';
import { push } from '@/modules/push';
import { settings } from '@/modules/settings';
import { timers } from '@/modules/timers';
import ActivityTracker from './ActivityTracker';
import AppShell from './AppShell';
import LiveNotifications from './live/LiveNotifications';
import { PushSync } from './PushSwitch';
import Sidebar from './Sidebar';
import ThemeSync from './ThemeSync';
import TimerChip from './TimerChip';
import { ToastProvider } from './ToastProvider';
import UpdateEngine from './update/UpdateEngine';
import { UserPrefsProvider } from './UserPrefs';
import WhatsNewWindow from './whatsNew/WhatsNewWindow';

// React's cache lasts one server request: the layout and the page share these.
const timerStates = cache(() => new Map());

/**
 * timers.getState for the signed-in person, read once per request (CONTRACT 15): the sidebar's
 * chip and Today's Working on card render the same state.
 * @param {object} user the session user (one who can use timers)
 * @returns {Promise<object>}
 */
export function timerStateFor(user) {
  const states = timerStates();
  if (!states.has(user.id)) states.set(user.id, timers.getState({ user }));
  return states.get(user.id);
}

async function safely(promise, fallback, message, userId) {
  try {
    return await promise;
  } catch (error) {
    logger.warn({ err: error, userId }, message);
    return fallback;
  }
}

/**
 * @param {{ user: object, children: import('react').ReactNode }} props  `user` is the session user.
 */
export default async function AppFrame({ user, children }) {
  // Timers (CONTRACT 15): only for people who can use them; a failure just hides the chip. The
  // state is read even while timers are off: a timer left running then still shows, with Stop.
  // AI items (CONTRACT 20): Ask Daybook while it is available to them, Summaries once they have
  // one; a failure just hides the item. My leave (CONTRACT 33, Q1): for people who can ask for
  // leave and have someone to approve it; a failure hides it too. Preferences (CONTRACT 21): read
  // once per request (the page shares the read); a failure gives the defaults (the computer's
  // theme, a ringing bell).
  // The live bell (CONTRACT 26) starts from the newest notification id at this render; without it
  // the tab's first live check sets the starting point and alerts nothing. It is keyed by the
  // person: when someone else signs in on this browser, a refresh of an open page (Today's auto
  // refresh) mounts a fresh one for them, quiet, instead of reusing the last person's cursor.
  const [all, badges, timerState, ask, summaries, leave, prefs, latestId] = await Promise.all([
    safely(settings.getAll(), {}, 'shell: could not load settings', user.id),
    safely(dashboard.getNavBadges(user), {}, 'shell: could not load nav badges', user.id),
    timers.canUse(user)
      ? safely(timerStateFor(user), null, 'shell: could not load the timer', user.id)
      : null,
    safely(aiAsk.isAvailableFor(user), false, 'shell: could not check Ask Daybook', user.id),
    safely(aiSummaries.countMine(user), 0, 'shell: could not count AI summaries', user.id),
    safely(attendance.hasLeavePage(user), false, 'shell: could not check My leave', user.id),
    safely(
      preferencesFor(user),
      preferences.PREFERENCE_DEFAULTS,
      'shell: could not load preferences',
      user.id,
    ),
    safely(
      notifications.latestId(user.id),
      null,
      'shell: could not read the latest notification',
      user.id,
    ),
  ]);
  const timersOff = timerState?.mode === 'off' || all?.timersMode === 'off';
  const showTimer = Boolean(timerState?.canUse) && (!timersOff || Boolean(timerState.running));
  const items = navigationFor(user, badges ?? {}, { ask, summaries: summaries > 0, leave });
  // Screen time (CONTRACT 11): only tracked people with activity.self, while it's turned on.
  const tracksScreenTime =
    all?.activityTrackingEnabled === true && can(user, 'activity.self') && user.tracksAttendance;
  // Desktop notifications (CONTRACT 14): only the public key goes to the browser.
  const pushKey = all?.pushEnabled === true ? push.publicKey() : null;
  // What's new (CONTRACT 31, W5): "seen" comes from the preferences read above, no extra query.
  const updateProps = { userId: user.id, version: APP_VERSION, seen: prefs.whatsNewSeen ?? '' };

  return (
    <UserPrefsProvider prefs={prefs}>
      <ThemeSync theme={prefs.theme} />
      <ToastProvider>
        <LiveNotifications
          key={user.id}
          userId={user.id}
          latestId={latestId}
          tz={all?.timezone}
          push={Boolean(pushKey)}
        >
          <AppShell
            notice={<UpdateEngine {...updateProps} tz={all?.timezone} />}
            sidebar={
              <Sidebar
                items={items}
                companyName={all?.companyName}
                homeHref={homePathFor(user)}
                user={{
                  name: user.name,
                  email: user.email,
                  designation: user.designation ?? user.roleLabel,
                  initials: user.initials,
                  avatarUrl: user.avatarUrl,
                }}
                footer={showTimer ? <TimerChip initialState={timerState} /> : null}
              />
            }
          >
            {children}
          </AppShell>
        </LiveNotifications>
        <WhatsNewWindow {...updateProps} />
        {tracksScreenTime ? (
          <ActivityTracker userId={user.id} idleMinutes={all.activityIdleMinutes} />
        ) : null}
        {pushKey ? <PushSync push={{ publicKey: pushKey, userId: user.id }} /> : null}
      </ToastProvider>
    </UserPrefsProvider>
  );
}
