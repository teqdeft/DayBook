// Every word of the update (CONTRACT 31, Words): equal to the contract, no dashes as punctuation,
// sentence case.
import { describe, expect, it } from 'vitest';
import { UPDATE_WORDS as W } from '@/components/update/updateWords';

/** Every string of the words, the functions called with a version or a label. */
function allStrings(value = W) {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') {
    const out = value('1.16');
    return typeof out === 'string' ? [out, value(null)].filter(Boolean) : allStrings(out);
  }
  return Object.values(value).flatMap((item) => allStrings(item));
}

describe('the update words', () => {
  it('are the words of the contract', () => {
    expect(W.titleVersion('1.16')).toBe('Daybook 1.16 is ready');
    expect(W.titleFix).toBe('A small fix is ready');
    expect(W.description).toBe(
      'Updating keeps your work and brings you back to this page. It takes a few seconds.',
    );
    expect(W.noticeDescription).toBe('One thing first, so nothing is lost.');
    expect(W.paused).toBe("Until you update, this page won't refresh by itself.");
    expect([W.later, W.updateNow, W.slidesLabel]).toEqual([
      'Later',
      'Update now',
      "What's new for you",
    ]);
    expect(W.notices.saving).toEqual([
      'A change is still saving.',
      "Daybook updates as soon as it's saved.",
    ]);
    expect(W.notices.upload).toEqual([
      "An upload isn't finished yet.",
      "Daybook updates as soon as it's done.",
    ]);
    expect([W.busySaving, W.busyUpload, W.busyReport]).toEqual([
      'Saving…',
      'Waiting for the upload…',
      'Saving your report…',
    ]);
    expect(W.notices['report-failed']).toEqual([
      "Your report couldn't be saved just now.",
      'Check your connection and try again. Your report is still here.',
    ]);
    expect(W.notices['report-invalid']).toEqual([
      'Your report has a field to fix first.',
      'Fix it, then update. Your report is still here.',
    ]);
    expect(W.notices.held).toEqual([
      "Your report has changes that aren't sent yet.",
      'Press Update report, then update.',
    ]);
    expect(W.notices.changes).toEqual([
      "Your changes on this page aren't saved yet.",
      'Save them, then update.',
    ]);
    expect(W.typing('Note for your PM')).toBe(
      "You've typed something that isn't saved yet: Note for your PM.",
    );
    expect(W.typing(null)).toBe("You've typed something on this page that isn't saved yet.");
    expect(W.typingLine).toBe('Save it or clear it, then update.');
    expect([W.anyway, W.goBack, W.goBackToIt, W.saveAndUpdate]).toEqual([
      'Update Daybook anyway',
      'Go back',
      'Go back to it',
      'Save and update',
    ]);
  });

  it('are the tab, cover and toast words of the contract', () => {
    expect(W.tab + W.tabVersion('1.16')).toBe('Update ready: Daybook 1.16');
    expect(W.tab + W.tabFix).toBe('Update ready: a small fix');
    expect(W.tabPaused).toBe(". This page won't refresh by itself until you update");
    expect(W.coverVersion('1.16')).toBe('Updating to Daybook 1.16');
    expect(W.coverFix).toBe('Updating Daybook');
    expect(W.coverLines).toEqual({
      button: "Your work is safe. You'll be back on this page in a moment.",
      anyway: "You'll be back on this page in a moment.",
      saved: "Your change is saved. You'll be back on this page in a moment.",
      report: "Your report is saved. You'll be back on this page in a moment.",
    });
    expect(W.coverRestarting).toBe(
      'Daybook is restarting on the server. This usually takes under a minute.',
    );
    expect(W.coverOffline).toBe("You're offline. Daybook updates when you're back online.");
    expect(W.keepWorking).toBe('Keep working');
    expect(W.gaveUp).toEqual({
      title: "Couldn't update yet",
      body: 'Daybook is taking longer than usual to restart. Try again in a minute.',
    });
    expect(W.updated('1.16')).toEqual({
      title: 'Updated to Daybook 1.16',
      body: "You're back where you were.",
    });
    expect(W.seeWhatsNew).toBe("See what's new");
    expect(W.upToDate).toEqual({
      title: 'Daybook is up to date',
      body: "You're back where you were.",
    });
  });

  it('use no dashes as punctuation and start with a capital (sentence case)', () => {
    const strings = allStrings();
    expect(strings.length).toBeGreaterThan(30);
    for (const text of strings) {
      expect([text, / - |–|—/.test(text)]).toEqual([text, false]);
      const first = text.replace(/^[.:\s]+/, '')[0];
      if (text.startsWith(':') || text.startsWith('.')) continue; // the tab's hidden tails
      expect([text, first === first.toUpperCase()]).toEqual([text, true]);
    }
    // Sentence case: no capital after the first word, except names (Daybook, PM, Update report).
    const allowed = new Set([
      'Daybook',
      'PM',
      'Update',
      'Update now',
      'You',
      "You'll",
      "You're",
      "You've",
      'Your',
      'Press',
      'Fix',
      'Save',
      'Check',
      'Try',
      'One',
    ]);
    for (const text of strings) {
      const words = text.split(/\s+/).slice(1);
      const capitals = words.filter(
        (word, i) => /^[A-Z]/.test(word) && !/[.:]$/.test(words[i - 1] ?? '.'),
      );
      expect([text, capitals.filter((word) => !allowed.has(word.replace(/[.,:]$/, '')))]).toEqual([
        text,
        [],
      ]);
    }
  });

  it('is frozen', () => {
    expect(Object.isFrozen(W)).toBe(true);
    expect(Object.isFrozen(W.notices)).toBe(true);
    expect(Object.isFrozen(W.coverLines)).toBe(true);
  });
});
