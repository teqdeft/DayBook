// A save in an old tab never reloads the page by surprise (CONTRACT 31, U9b): while an update is
// pending, Next's router.refresh() (a full page load across builds) hands over to the update.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardRouter, onGuardedRefresh, setPopupOpen } from '@/components/update/routerGuard';
import { holdUpdating } from '@/components/update/unsavedWork';
import { noteBuild, resetUpdateForTests } from '@/components/update/updateStore';

const require = createRequire(import.meta.url);

/** A window with Next's router and a document that may have an open dialog. */
function fakeWindow() {
  const refresh = vi.fn(function refresh() {
    return this === router ? 'refreshed' : 'wrong this';
  });
  const router = { refresh, push: vi.fn() };
  const doc = {
    dialog: false,
    querySelector: (s) => (s === '[role="dialog"]' && doc.dialog ? {} : null),
  };
  const win = {
    next: { router },
    document: doc,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    addEventListener() {},
    removeEventListener() {},
  };
  return { win, router, refresh, doc };
}

let stops = [];
beforeEach(() => {
  vi.useFakeTimers();
  resetUpdateForTests({ own: 'abc123.1.1' });
  setPopupOpen(false);
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.useRealTimers();
});

describe('guardRouter', () => {
  it('wraps refresh once and lets it through while nothing is pending', () => {
    const { win, router, refresh } = fakeWindow();
    expect(guardRouter(win)).toBe(true);
    const wrapped = router.refresh;
    expect(guardRouter(win)).toBe(true);
    expect(router.refresh).toBe(wrapped);
    stops.push(onGuardedRefresh(vi.fn()));
    expect(router.refresh()).toBe('refreshed');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("doesn't throw without a window or a router", () => {
    expect(guardRouter(undefined)).toBe(false);
    expect(guardRouter({})).toBe(false);
    expect(guardRouter({ next: { router: {} } })).toBe(false);
  });

  it('hands a refresh to the update while one is pending, instead of refreshing', () => {
    const { win, router, refresh } = fakeWindow();
    guardRouter(win);
    const heard = vi.fn();
    stops.push(onGuardedRefresh(heard));
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    expect(router.refresh()).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
    expect(heard).toHaveBeenCalledWith(
      expect.objectContaining({ pending: true, build: 'def456.2.1' }),
    );
  });

  it('refreshes as before when no engine listens', () => {
    const { win, router, refresh } = fakeWindow();
    guardRouter(win);
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    router.refresh();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('drops the refresh while the pop-up is open, and while the update reloads the page', () => {
    const { win, router, refresh } = fakeWindow();
    guardRouter(win);
    const heard = vi.fn();
    stops.push(onGuardedRefresh(heard));
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    setPopupOpen(true);
    router.refresh();
    expect(heard).not.toHaveBeenCalled();
    setPopupOpen(false);
    const release = holdUpdating({ addEventListener() {}, removeEventListener() {} });
    router.refresh();
    release();
    expect(heard).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('waits while a window is open, then hands it over', () => {
    const { win, router, refresh, doc } = fakeWindow();
    guardRouter(win);
    const heard = vi.fn();
    stops.push(onGuardedRefresh(heard));
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    doc.dialog = true;
    router.refresh();
    router.refresh(); // one wait only
    vi.advanceTimersByTime(1000);
    expect(heard).not.toHaveBeenCalled();
    doc.dialog = false;
    vi.advanceTimersByTime(200);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('refreshes after the window closes when the update ended meanwhile', () => {
    const { win, router, refresh, doc } = fakeWindow();
    guardRouter(win);
    stops.push(onGuardedRefresh(vi.fn()));
    noteBuild({ build: 'def456.2.1', version: '1.16' });
    doc.dialog = true;
    router.refresh();
    resetUpdateForTests({ own: 'abc123.1.1' });
    doc.dialog = false;
    vi.advanceTimersByTime(200);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});

describe("Next's router", () => {
  // The guard relies on these two lines of Next (Risks): if an upgrade moves them, this fails.
  it('is set on window.next.router and copied into useRouter() at its first render', () => {
    const instance = readFileSync(
      require.resolve('next/dist/client/components/app-router-instance.js'),
      'utf8',
    );
    expect(instance).toContain('window.next.router = publicAppRouterInstance;');
    const appRouter = readFileSync(
      require.resolve('next/dist/client/components/app-router.js'),
      'utf8',
    );
    expect(appRouter).toMatch(
      /AppRouterContext\.Provider, \{\s*value: _approuterinstance\.publicAppRouterInstance/,
    );
    const navigation = readFileSync(
      require.resolve('next/dist/client/components/navigation.js'),
      'utf8',
    );
    expect(navigation).toContain('refresh: router.refresh,');
  });
});
