// Every string of the update (CONTRACT 31, Words), and nothing else: the pop-up, its notices, the
// Update ready tab, the cover and the toasts. Functions for the ones with a version (X) or a field
// label. Plain module. updateWords.test.js holds each one to the contract's words.

const LINE_END = " You'll be back on this page in a moment.";

export const UPDATE_WORDS = Object.freeze({
  titleVersion: (version) => `Daybook ${version} is ready`,
  titleFix: 'A small fix is ready',
  description: 'Updating keeps your work and brings you back to this page. It takes a few seconds.',
  noticeDescription: 'One thing first, so nothing is lost.',
  paused: "Until you update, this page won't refresh by itself.",
  slidesLabel: "What's new for you",

  later: 'Later',
  updateNow: 'Update now',
  anyway: 'Update Daybook anyway',
  goBack: 'Go back',
  goBackToIt: 'Go back to it',
  saveAndUpdate: 'Save and update',
  busySaving: 'Saving…',
  busyUpload: 'Waiting for the upload…',
  busyReport: 'Saving your report…',

  /** The notices that replace the slides: [bold line, second line]. */
  notices: Object.freeze({
    saving: Object.freeze(['A change is still saving.', "Daybook updates as soon as it's saved."]),
    upload: Object.freeze([
      "An upload isn't finished yet.",
      "Daybook updates as soon as it's done.",
    ]),
    'report-failed': Object.freeze([
      "Your report couldn't be saved just now.",
      'Check your connection and try again. Your report is still here.',
    ]),
    'report-invalid': Object.freeze([
      'Your report has a field to fix first.',
      'Fix it, then update. Your report is still here.',
    ]),
    held: Object.freeze([
      "Your report has changes that aren't sent yet.",
      'Press Update report, then update.',
    ]),
    changes: Object.freeze([
      "Your changes on this page aren't saved yet.",
      'Save them, then update.',
    ]),
  }),
  /** @param {string | null} label the field's label, or null */
  typing: (label) =>
    label
      ? `You've typed something that isn't saved yet: ${label}.`
      : "You've typed something on this page that isn't saved yet.",
  typingLine: 'Save it or clear it, then update.',

  tab: 'Update ready',
  tabVersion: (version) => `: Daybook ${version}`,
  tabFix: ': a small fix',
  tabPaused: ". This page won't refresh by itself until you update",

  coverVersion: (version) => `Updating to Daybook ${version}`,
  coverFix: 'Updating Daybook',
  /** The cover's line by what started the update. */
  coverLines: Object.freeze({
    button: `Your work is safe.${LINE_END}`,
    anyway: LINE_END.trim(),
    saved: `Your change is saved.${LINE_END}`,
    report: `Your report is saved.${LINE_END}`,
  }),
  coverRestarting: 'Daybook is restarting on the server. This usually takes under a minute.',
  coverOffline: "You're offline. Daybook updates when you're back online.",
  keepWorking: 'Keep working',

  gaveUp: Object.freeze({
    title: "Couldn't update yet",
    body: 'Daybook is taking longer than usual to restart. Try again in a minute.',
  }),
  updated: (version) => ({
    title: `Updated to Daybook ${version}`,
    body: "You're back where you were.",
  }),
  seeWhatsNew: "See what's new",
  upToDate: Object.freeze({ title: 'Daybook is up to date', body: "You're back where you were." }),
});
