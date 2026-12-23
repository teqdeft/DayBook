// Update now never loses work (CONTRACT 31, U10, U11): what isn't saved, in U10's order; typed
// text only when the person typed it; and the hold that keeps the leave questions quiet. The real
// hooks run through react-dom/server with their effects called by hand.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const effects = vi.hoisted(() => []);
vi.mock('react', async (original) => {
  const actual = await original();
  return { ...actual, useEffect: (effect) => effects.push(effect) };
});

const { createElement } = await import('react');
const { renderToString } = await import('react-dom/server');
const unsaved = await import('@/components/update/unsavedWork');
const {
  findUnsaved,
  holdUpdating,
  isTextEntry,
  isUpdating,
  labelOf,
  registerUnsaved,
  watchTyping,
} = unsaved;
const { noteBuild, resetUpdateForTests, writeEnded, writeStarted } =
  await import('@/components/update/updateStore');
const { useUnsavedChangesWarning } = await import('@/components/useUnsavedChangesWarning');
const { holdLeaveGuard } = await import('@/components/files/leaveGuard');
const { refreshUnlessUpdating, reportState, useReportUnsaved } =
  await import('@/app/(app)/report/useReportUnsaved');

/** A text field of the small fake DOM. */
function field({ tag = 'textarea', type, value = '', label, aria, ...extra } = {}) {
  const attributes = { 'aria-label': aria ?? null };
  return {
    tagName: tag.toUpperCase(),
    type: type ?? (tag === 'textarea' ? 'textarea' : 'text'),
    value,
    defaultValue: '',
    isConnected: true,
    offsetParent: {},
    labels: label ? [{ textContent: label }] : [],
    getAttribute: (name) => attributes[name] ?? null,
    closest: (selector) => (selector === '#main' ? {} : null),
    focus: vi.fn(),
    ...extra,
  };
}

/** A document whose #main holds these fields, and a trusted input on each typed one. */
function page(fields, { typed = fields } = {}) {
  const listeners = {};
  const doc = {
    getElementById: (id) =>
      id === 'main' ? { querySelectorAll: () => fields } : (doc.byId?.[id] ?? null),
    addEventListener: (type, fn) => (listeners[type] = [...(listeners[type] ?? []), fn]),
    removeEventListener: vi.fn(),
  };
  const fire = (type, event) => (listeners[type] ?? []).forEach((fn) => fn(event));
  const stop = watchTyping(doc);
  // The person focuses the field (it holds `before`), then types its value in.
  typed.forEach((one) => {
    const after = one.value;
    one.value = one.before ?? '';
    fire('focusin', { isTrusted: true, target: one });
    fire('beforeinput', { isTrusted: true, target: one });
    one.value = after;
    if (one.react) one.defaultValue = after; // React keeps a controlled field's defaultValue in step
    fire('input', { isTrusted: true, target: one });
  });
  return { doc, stop, input: (event) => fire('input', event) };
}

let cleanups = [];
const keep = (fn) => cleanups.push(fn);
beforeEach(() => {
  resetUpdateForTests();
  effects.length = 0;
});
afterEach(() => {
  cleanups
    .splice(0)
    .reverse()
    .forEach((fn) => fn());
  vi.unstubAllGlobals();
});

describe('isTextEntry and labelOf', () => {
  it('knows text entries', () => {
    expect(isTextEntry(field())).toBe(true);
    expect(isTextEntry(field({ tag: 'input', type: 'email' }))).toBe(true);
    expect(isTextEntry(field({ tag: 'input', type: 'checkbox' }))).toBe(false);
    expect(isTextEntry(field({ tag: 'div', isContentEditable: true }))).toBe(true);
    expect(isTextEntry(null)).toBe(false);
  });

  it('reads the label, then aria-label, then aria-labelledby; drops (optional); cuts at 40', () => {
    expect(labelOf(field({ label: 'Note for your PM (optional)' }))).toBe('Note for your PM');
    expect(labelOf(field({ aria: 'Task name' }))).toBe('Task name');
    const doc = { getElementById: (id) => ({ textContent: id === 'a' ? 'Comment' : 'on task' }) };
    const labelled = field({ getAttribute: (n) => (n === 'aria-labelledby' ? 'a b' : null) });
    expect(labelOf(labelled, doc)).toBe('Comment on task');
    expect(labelOf(field({ label: 'x'.repeat(60) }))).toBe(`${'x'.repeat(39)}…`);
    expect(labelOf(field())).toBeNull();
  });
});

describe('findUnsaved', () => {
  it('finds typed text and names its field', () => {
    const note = field({ value: 'Working on the invoices', label: 'Note for your PM (optional)' });
    const { doc, stop } = page([note]);
    keep(stop);
    expect(findUnsaved(doc)).toEqual({ kind: 'typing', label: 'Note for your PM', field: note });
  });

  it('ignores text the page put there, untrusted input, and fields that do not count', () => {
    const cases = [
      field({ value: 'x', type: 'search', tag: 'input' }),
      field({ value: 'secret', type: 'password', tag: 'input' }),
      field({ value: 'x', readOnly: true }),
      field({ value: 'x', disabled: true }),
      field({ value: 'x', isConnected: false }),
      field({ value: 'x', offsetParent: null, getClientRects: () => [] }),
      field({ value: '   ' }),
      field({ value: 'as it came', before: 'as it came', react: true }),
    ];
    for (const one of cases) {
      const { doc, stop } = page([one]);
      expect(findUnsaved(doc)).toBeNull();
      stop();
    }
    const untouched = field({ value: 'filled by the page' });
    const { doc, input, stop } = page([untouched], { typed: [] });
    keep(stop);
    input({ isTrusted: false, target: untouched });
    expect(findUnsaved(doc)).toBeNull();
  });

  it('counts a React field, whose defaultValue follows its value, by its value at focus', () => {
    const note = field({
      value: 'Leaving early',
      label: 'Note for your PM (optional)',
      react: true,
    });
    const { doc, stop } = page([note]);
    keep(stop);
    expect(note.defaultValue).toBe('Leaving early');
    expect(findUnsaved(doc)).toMatchObject({ kind: 'typing', label: 'Note for your PM' });
    const kept = field({ value: 'Old title', before: 'Old title', react: true });
    const second = page([kept]);
    keep(second.stop);
    expect(findUnsaved(second.doc)).toBeNull();
  });

  it('watches from the moment the module loads in a browser, before the shell hydrates', async () => {
    const added = [];
    globalThis.document = { addEventListener: (type, fn, capture) => added.push([type, capture]) };
    try {
      vi.resetModules();
      await import('@/components/update/unsavedWork');
    } finally {
      delete globalThis.document;
    }
    expect(added).toEqual([
      ['focusin', true],
      ['beforeinput', true],
      ['input', true],
    ]);
  });

  it('leaves typing to a page that owns its form (the report, Settings)', () => {
    const { doc, stop } = page([field({ value: 'typed' })]);
    keep(stop);
    keep(registerUnsaved({ kind: 'owner' }));
    expect(findUnsaved(doc)).toBeNull();
  });

  it("goes in U10's order: saving, upload, report, changes, typing", () => {
    const { doc, stop } = page([field({ value: 'typed', label: 'Comment' })]);
    keep(stop);
    const report = { kind: 'report', state: () => 'waiting', flush: vi.fn(), focus: vi.fn() };
    const dirty = { kind: 'form', dirty: () => true };
    const offs = [
      registerUnsaved(dirty),
      registerUnsaved(report),
      registerUnsaved({ kind: 'upload' }),
    ];
    writeStarted();
    expect(findUnsaved(doc)).toEqual({ kind: 'saving' });
    writeEnded();
    expect(findUnsaved(doc)).toEqual({ kind: 'upload' });
    offs[2]();
    expect(findUnsaved(doc)).toEqual({ kind: 'report', state: 'waiting', entry: report });
    report.state = () => 'saved';
    expect(findUnsaved(doc)).toEqual({ kind: 'changes' });
    offs[0]();
    offs[1]();
    expect(findUnsaved(doc)).toMatchObject({ kind: 'typing', label: 'Comment' });
  });
});

/** A window as a browser runs it at the target: capture listeners first, booleans as capture. */
function fakeTarget() {
  let list = [];
  const capture = (options) => (typeof options === 'boolean' ? options : Boolean(options?.capture));
  return {
    addEventListener(type, fn, options) {
      const one = { type, fn, capture: capture(options) };
      if (!list.some((l) => l.type === type && l.fn === fn && l.capture === one.capture))
        list.push(one);
    },
    removeEventListener(type, fn, options) {
      list = list.filter(
        (l) => !(l.type === type && l.fn === fn && l.capture === capture(options)),
      );
    },
    dispatch(type) {
      let stopped = false;
      const event = { type, stopImmediatePropagation: () => (stopped = true) };
      const order = [...list.filter((l) => l.capture), ...list.filter((l) => !l.capture)];
      for (const l of order.filter((one) => one.type === type)) {
        if (stopped) break;
        l.fn(event);
      }
    },
  };
}

describe('holdUpdating', () => {
  it('stops the other beforeunload listeners until the last hold is released', () => {
    const target = fakeTarget();
    const asked = vi.fn();
    target.addEventListener('beforeunload', asked);
    const release = holdUpdating(target);
    const second = holdUpdating(target);
    expect(isUpdating()).toBe(true);
    target.dispatch('beforeunload');
    expect(asked).not.toHaveBeenCalled();
    release();
    release(); // twice changes nothing
    expect(isUpdating()).toBe(true);
    target.dispatch('beforeunload');
    expect(asked).not.toHaveBeenCalled();
    second();
    expect(isUpdating()).toBe(false);
    target.dispatch('beforeunload');
    expect(asked).toHaveBeenCalledTimes(1);
  });
});

/** Renders a component calling the hook; returns its effects to run by hand. */
function renderHook(hook) {
  effects.length = 0;
  renderToString(
    createElement(function Probe() {
      hook();
      return null;
    }),
  );
  return effects.splice(0);
}

const runEffects = (list) => list.map((effect) => effect()).filter(Boolean);

function stubBrowser() {
  const listeners = { window: {}, document: {} };
  const on = (where) => (type, fn) => (listeners[where][type] = fn);
  vi.stubGlobal('window', {
    addEventListener: on('window'),
    removeEventListener: vi.fn(),
    location: { href: 'http://h/' },
  });
  vi.stubGlobal('document', { addEventListener: on('document'), removeEventListener: vi.fn() });
  return listeners;
}

describe('the real hooks', () => {
  it('useUnsavedChangesWarning: an owner while mounted, changes while dirty, quiet while updating', () => {
    const listeners = stubBrowser();
    const { doc, stop } = page([field({ value: 'typed' })]);
    keep(stop);
    const clean = runEffects(renderHook(() => useUnsavedChangesWarning(false)));
    expect(findUnsaved(doc)).toBeNull(); // the owner hides loose typing
    clean.forEach((fn) => fn());
    expect(findUnsaved(doc)).toMatchObject({ kind: 'typing' });

    const dirty = runEffects(renderHook(() => useUnsavedChangesWarning(true)));
    expect(findUnsaved(doc)).toEqual({ kind: 'changes' });
    const event = { preventDefault: vi.fn() };
    listeners.window.beforeunload(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    const release = holdUpdating({ addEventListener() {}, removeEventListener() {} });
    listeners.window.beforeunload(event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    release();
    dirty.forEach((fn) => fn());
    expect(findUnsaved(doc)).toMatchObject({ kind: 'typing' });
  });

  it('holdLeaveGuard: an upload while held, quiet while updating', () => {
    const listeners = stubBrowser();
    const release = holdLeaveGuard('Leave?');
    expect(findUnsaved({ getElementById: () => null })).toEqual({ kind: 'upload' });
    const event = { preventDefault: vi.fn() };
    const hold = holdUpdating({ addEventListener() {}, removeEventListener() {} });
    listeners.window.beforeunload(event);
    expect(event.preventDefault).not.toHaveBeenCalled();
    hold();
    listeners.window.beforeunload(event);
    expect(event.preventDefault).toHaveBeenCalled();
    release();
    expect(findUnsaved({ getElementById: () => null })).toBeNull();
  });

  it('useReportUnsaved: an owner and the report state, unregistered on unmount', () => {
    const live = {
      current: { reportId: 7, status: 'draft', blocked: false, entries: [], lastSave: null },
    };
    const autosave = {
      isSaving: () => false,
      hasPending: () => true,
      saveNow: vi.fn(async () => true),
      idle: async () => {},
    };
    const autosaveRef = { current: autosave };
    const clean = runEffects(renderHook(() => useReportUnsaved({ live, autosaveRef, errors: {} })));
    const found = findUnsaved({ getElementById: () => null });
    expect(found).toMatchObject({ kind: 'report', state: 'waiting' });
    autosave.hasPending = () => false;
    expect(findUnsaved({ getElementById: () => null })).toBeNull();
    clean.forEach((fn) => fn());
    autosave.hasPending = () => true;
    expect(findUnsaved({ getElementById: () => null })).toBeNull();
  });
});

describe('reportState', () => {
  const autosave = (pending, saving = false) => ({
    isSaving: () => saving,
    hasPending: () => pending,
  });
  const live = (extra) => ({
    reportId: 7,
    status: 'draft',
    blocked: false,
    entries: [],
    lastSave: null,
    ...extra,
  });

  it('is saved for a locked, missing or stale report', () => {
    expect(
      reportState({ live: live({ blocked: true }), autosave: autosave(true), errors: {} }),
    ).toBe('saved');
    expect(
      reportState({ live: live({ reportId: null }), autosave: autosave(true), errors: {} }),
    ).toBe('saved');
    expect(reportState({ live: live(), autosave: null, errors: {} })).toBe('saved');
    expect(
      reportState({ live: live({ status: 'approved' }), autosave: autosave(true), errors: {} }),
    ).toBe('saved');
  });

  it('says waiting, saving, failed (offline), invalid and held', () => {
    expect(reportState({ live: live(), autosave: autosave(true), errors: {} })).toBe('waiting');
    expect(reportState({ live: live(), autosave: autosave(false), errors: {} })).toBe('saved');
    expect(reportState({ live: live(), autosave: autosave(true, true), errors: {} })).toBe(
      'saving',
    );
    expect(
      reportState({ live: live({ lastSave: 'offline' }), autosave: autosave(true), errors: {} }),
    ).toBe('failed');
    expect(
      reportState({ live: live({ lastSave: 'failed' }), autosave: autosave(true), errors: {} }),
    ).toBe('invalid');
    expect(
      reportState({ live: live(), autosave: autosave(false), errors: { entries: { 3: 'x' } } }),
    ).toBe('invalid');
    expect(
      reportState({
        live: live({ status: 'submitted', pending: true }),
        autosave: autosave(false),
        errors: {},
      }),
    ).toBe('held');
    expect(
      reportState({
        live: live({ status: 'submitted', pending: false }),
        autosave: autosave(false),
        errors: {},
      }),
    ).toBe('saved');
  });
});

describe("the report page's own refresh (U9b, Choice 3)", () => {
  it('refreshes after a newer copy shows, but not while an update is pending', () => {
    const router = { refresh: vi.fn() };
    resetUpdateForTests({ own: 'aaa111.1.1' });
    refreshUnlessUpdating(router);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    noteBuild({ build: 'bbb222.2.1', version: '1.16' });
    refreshUnlessUpdating(router);
    expect(router.refresh).toHaveBeenCalledTimes(1); // the update reloads the page anyway
  });
});
