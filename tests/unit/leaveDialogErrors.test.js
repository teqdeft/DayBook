// Mark leave's save errors on From and To (CONTRACT 32 H42): the save's VALIDATION_FAILED shows
// under its field until the form changes; then the dialog's own check, and the help under the row,
// take over again, as in Ask for leave. useLeaveForm and useLeaveSave really run, on a small
// stand-in for React's useState (no browser); the From and To row is hoursFieldsOf, as
// LeaveDialog builds it from the preview's and the save's errors, drawn by LeaveTimes.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LeaveTimes from '@/app/(app)/attendance/LeaveTimes';
import { hoursFieldsOf } from '@/app/(app)/attendance/leaveHoursForm';
import { useLeaveForm, useLeaveSave } from '@/app/(app)/attendance/useLeaveDialog';

const R = vi.hoisted(() => ({ cells: [], index: 0 }));
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
const toasts = vi.hoisted(() => []);

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useState: (initial) => {
      const at = R.index++;
      R.cells[at] ??= { value: typeof initial === 'function' ? initial() : initial };
      const cell = R.cells[at];
      const set = (next) => {
        cell.value = typeof next === 'function' ? next(cell.value) : next;
      };
      return [cell.value, set];
    },
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/apiClient', () => ({ api }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => (item) => toasts.push(item) }));
vi.mock('@/app/(app)/attendance/useLeavePreview', () => ({
  useLeaveContext: () => ({ people: null, today: null }),
}));

const NBSP = '\u00a0';
const DAY = '2026-12-10';
const AMAN = { id: 7, name: 'Aman Singh' };
const SHIFT = { start: '11:00', end: '20:00', own: true }; // Aman's own shift
const OUTSIDE = `Pick a start within Aman's shift, 11:00${NBSP}AM to 8:00${NBSP}PM.`;
const HELP = `Within Aman's shift, 11:00${NBSP}AM to 8:00${NBSP}PM, in steps of 30${NBSP}minutes.`;
const props = { open: true, entry: null, person: AMAN, date: DAY, today: DAY, request: null };

/** One render of the dialog's state and save, as LeaveDialog calls them. */
function DialogState() {
  R.index = 0;
  const state = useLeaveForm(props);
  const save = useLeaveSave({ state, entry: null, request: null, onClose: () => {} });
  return { state, save };
}

/** The From and To row as LeaveDialog shows it (the preview's own `invalid` is empty here). */
const rowOf = (state) =>
  hoursFieldsOf({
    form: state.form,
    shift: SHIFT,
    self: false,
    name: AMAN.name,
    invalid: state.errors,
  });

/** The row's markup, as LeaveTimes draws it (React writes an apostrophe as &#x27;). */
const markupOf = (state) =>
  renderToStaticMarkup(
    createElement(LeaveTimes, {
      fields: rowOf(state),
      form: state.form,
      onChange() {},
      idPrefix: 'l',
    }),
  );
const escaped = (text) => text.replaceAll("'", '&#x27;');

beforeEach(() => {
  R.cells = [];
  toasts.length = 0;
  api.post.mockReset();
});

describe('Mark leave, a save error on From (H42)', () => {
  it('goes once the time changes, and the help shows again', async () => {
    DialogState().state.update((form) => ({
      ...form,
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
    }));
    const refused = Object.assign(new Error('Check the fields.'), {
      code: 'VALIDATION_FAILED',
      fields: { fromTime: OUTSIDE },
    });
    api.post.mockRejectedValue(refused);
    await DialogState().save.submit({ preventDefault: () => {} });
    const failed = DialogState().state;
    expect(failed.errors).toEqual({ fromTime: OUTSIDE });
    expect(toasts).toEqual([]);

    failed.update((form) => ({ ...form, fromTime: '11:00', toTime: '13:00' }));
    const fixed = DialogState().state;
    expect(fixed.errors).toEqual({});
    expect(rowOf(fixed)).toMatchObject({ ok: true, errors: {}, help: HELP });
    const html = markupOf(fixed);
    expect(html).not.toContain('aria-invalid="true"');
    expect(html).not.toContain('Pick a start');
    expect(html).toContain(escaped(HELP));
  });

  it("keeps the dialog's own check while the time is still outside the shift", () => {
    DialogState().state.update((form) => ({
      ...form,
      part: 'hours',
      fromTime: '09:30',
      toTime: '11:30',
    }));
    const outside = DialogState().state;
    expect(rowOf(outside)).toMatchObject({ ok: false, errors: { fromTime: OUTSIDE }, help: null });
    const html = markupOf(outside);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain(escaped(OUTSIDE));
    expect(html).not.toContain(escaped(HELP));
  });
});
