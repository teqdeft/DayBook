'use client';
// The Mark leave dialog's state and save (CONTRACT 25, item 9; Approve leave, CONTRACT 30), split
// from LeaveDialog: useLeaveForm holds the person (preset or picked), the form, its errors and the
// delete step, each opening fresh, with today arriving late from the card; useLeaveSave sends it.
// Mark leave and Edit leave toast other errors; approving a request shows them in the dialog, and
// a request someone handled meanwhile toasts the server's sentence, closes and refreshes.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from '@/components/ToastProvider';
import { api } from '@/lib/apiClient';
import { useFreshOnOpen } from '@/app/(app)/today/useFreshOnOpen';
import {
  LEAVE_FIELDS,
  approveBody,
  initialLeaveForm,
  isStaleDecision,
  leaveBody,
  leaveDaysLabel,
  withFromDate,
} from './leaveForm';
import { withHoursText } from './leaveHoursForm';
import { useLeaveContext } from './useLeavePreview';

/**
 * The form and what goes with it. The person is the entry's when editing, the request's when
 * approving, else `person` (an Attendance row); with none of them and no `people`, the dialog
 * asks GET /api/leave/people (useLeaveContext), and today arrives with it. The state's `today`
 * (the prop, else the asked one) writes the days with their year outside today's.
 * @param {{ open: boolean, entry: object | null, person?: object | null, date?: string | null,
 *   people?: Array<{ id: number, name: string }> | null, today?: string | null,
 *   request: object | null }} input LeaveDialog's props
 */
export function useLeaveForm({ open, entry, person, date, people, today, request }) {
  const editing = Boolean(entry);
  const preset = editing ? entry.user : (request?.user ?? person);
  const context = useLeaveContext({ open, needed: !preset && !people });
  const startDay = date ?? today ?? context.today ?? '';
  const start = () => initialLeaveForm({ entry, request, userId: preset?.id, date: startDay });
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const [deleting, setDeleting] = useState(false);
  const [seeded, setSeeded] = useState(Boolean(startDay));
  // Each opening starts fresh (the page refreshes every minute, so today can move on).
  useFreshOnOpen(open, () => {
    setForm(start());
    setErrors({});
    setDeleting(false);
    setSeeded(Boolean(startDay) || editing || Boolean(request));
  });
  // From the card, today arrives a moment after the dialog opens: both days start there.
  if (open && !seeded && startDay) {
    setSeeded(true);
    setForm((current) => (current.fromDate ? current : withFromDate(current, startDay)));
  }
  const choices = preset ? [preset] : (people ?? context.people ?? []);
  // A change clears the save's errors, as Ask for leave does: the own check and the next preview
  // answer judge the new form (CONTRACT 32 H42).
  const update = (change) => {
    setForm((current) => change(current));
    setErrors({});
  };
  const state = { form, update, errors, setErrors, deleting, setDeleting, editing, preset };
  return { ...state, choices, today: today ?? context.today ?? null };
}

/**
 * Saves the form: approves the request, or marks or edits the leave. Resolves to the toast, its
 * days with the times of an hours leave (CONTRACT 32; the entry's `days` is the range).
 * @returns {Promise<{ title: string, body: string }>}
 */
async function saveLeave({ form, entry, request, today }) {
  if (request) {
    const { data } = await api.post(`/api/leave-requests/${request.id}/approve`, approveBody(form));
    const saved = data?.entry;
    const days = saved?.days ? withHoursText(saved.days, saved) : leaveDaysLabel(form, today);
    return { title: 'Leave approved', body: `${request.user.name}, ${days}` };
  }
  const body = leaveBody(form, { editing: Boolean(entry) });
  const { data } = entry
    ? await api.patch(`/api/leave/${entry.id}`, body)
    : await api.post('/api/leave', body);
  return { title: 'Leave saved', body: `${data.user.name}, ${withHoursText(data.days, data)}` };
}

/** The API's errors of the dialog's own fields, by field. */
function fieldErrorsOf(error) {
  return Object.fromEntries(
    Object.entries(error.fields ?? {}).filter(([key]) => LEAVE_FIELDS.has(key)),
  );
}

/**
 * The save: toast, close, then `onDone` (or a refresh without it). Field errors go under their
 * fields; any other error is toasted, or shown in the dialog when approving.
 * @param {{ state: ReturnType<typeof useLeaveForm>, entry: object | null,
 *   request: object | null, onClose: () => void, onDone?: () => void }} input state: the form
 *   (`form`, `setErrors`) from useLeaveForm
 * @returns {{ busy: boolean, submit: (event: Event) => Promise<void> }}
 */
export function useLeaveSave({ state, entry, request, onClose, onDone }) {
  const { form, setErrors } = state;
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const finish = () => {
    onClose();
    if (onDone) onDone();
    else router.refresh();
  };
  const failed = (error) => {
    const fields = fieldErrorsOf(error);
    if (Object.keys(fields).length > 0) setErrors(fields);
    else if (request) setErrors({ _: error.message });
    else toast({ title: "Couldn't save the leave", body: error.message, tone: 'error' });
  };

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors({});
    try {
      toast(await saveLeave({ form, entry, request, today: state.today }));
      setBusy(false);
      finish();
    } catch (error) {
      setBusy(false);
      if (request && isStaleDecision(error)) {
        toast({ title: error.message });
        finish();
      } else failed(error);
    }
  }
  return { busy, submit };
}
