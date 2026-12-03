import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../lib/supabase';
import { CalendarDays, CalendarOff, Loader2, Pencil, Star, Trash2, Users, X } from 'lucide-react';
import moment from 'moment';
import { createClosedDaysApi } from '../lib/closedDaysApi';
import {
  closedDayMap,
  closedRefusalText,
  firstClosedDayTouched,
  localDayKey,
  refusalText,
  windowDayRange,
} from '../lib/closedDays';

// Event access codes are gone: a new event is inserted without a code and the database fills
// the column in (migration 046), so older app versions keep working.

const DEFAULT_START_TIME = '09:00';
const DEFAULT_DURATION_HOURS = 2;
const NO_UNIVERSITY_MESSAGE =
  'Your admin profile has no university, so events cannot be created';
// Migration 046: a booking that people have checked in to cannot be deleted from a client.
const HAS_ATTENDANCE = 'HAS_ATTENDANCE';
const DELETE_BLOCKED_BY_ATTENDANCE_MESSAGE =
  'People have already checked in to this event, so it cannot be deleted. Its attendance stays in the statistics.';
// Older events: guest accounts created for this event still point at it (guest_users.code_id).
const DELETE_BLOCKED_BY_GUESTS_MESSAGE =
  'Some app guest accounts are still linked to this event, so it cannot be deleted. You can still change it.';
const UPDATE_NOT_PERMITTED_MESSAGE =
  'Could not save — you may not have permission to edit this event.';
// The DB trigger (migration 031) rejects overlapping reservations with this message prefix.
const RESOURCE_BUSY_PREFIX = 'RESOURCE_BUSY';
const AVAILABILITY_DEBOUNCE_MS = 300;
const IDLE_AVAILABILITY = { status: 'idle', busy: {}, error: null };
// Closed days (section 19) the window touches: `closed` = { day, reason } of the first one, or null.
// `key` = `from|to` (UTC ISO) of the window the answer belongs to.
const IDLE_CLOSED_CHECK = { status: 'idle', closed: null, key: null };

const INPUT_CLASS =
  'w-full px-4 py-3 rounded-[16px] border border-transparent bg-[#DCDCDC]/40 text-[#414141] font-medium placeholder:text-[#414141]/40 focus:outline-none focus:ring-2 focus:ring-[#78003F] focus:bg-[#DCDCDC]/30 transition-all';
// Native date/time inputs need their intrinsic width inside a 2-column grid at 375px.
const DATE_INPUT_CLASS = `${INPUT_CLASS.replace('px-4', 'px-3')} min-w-0`;
const LABEL_CLASS = 'block text-sm font-bold text-[#414141] mb-1.5';
const CHIP_CLASS = 'px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors';
const CHIP_ACTIVE_CLASS =
  'bg-gradient-to-br from-[#78003F] to-[#E64164] text-white border-transparent';
const CHIP_IDLE_CLASS =
  'bg-[#FFFFFF] text-[#414141]/80 border-[#DCDCDC] hover:bg-[#DCDCDC]/20';
// ~30 rooms plus the simulators would push the footer off-screen; each chip group scrolls on its own.
const CHIP_BOX_CLASS = 'flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1';
const HINT_CLASS = 'text-[11px] font-medium text-[#414141]/50 mt-1.5';

const addHours = (dateStr, timeStr, hours) => {
  const m = moment(`${dateStr} ${timeStr}`, 'YYYY-MM-DD HH:mm');
  if (!dateStr || !timeStr || !m.isValid()) return { date: dateStr, time: timeStr };
  const shifted = m.add(hours, 'hours');
  return { date: shifted.format('YYYY-MM-DD'), time: shifted.format('HH:mm') };
};

const buildInitialForm = (defaultDate) => {
  const startDate = defaultDate || moment().format('YYYY-MM-DD');
  const end = addHours(startDate, DEFAULT_START_TIME, DEFAULT_DURATION_HOURS);
  return {
    name: '',
    startDate,
    startTime: DEFAULT_START_TIME,
    endDate: end.date,
    endTime: end.time,
    endEdited: false,
    selected: [],
    selectedRooms: [],
    selectedTeachers: [],
  };
};

// Prefills from the raw event_codes row (real starts_at/ends_at, never a day-clipped copy),
// so saving a multi-day event never shortens it.
const buildEditForm = (ev) => {
  const start = ev.starts_at ? moment(ev.starts_at) : null;
  const end = ev.ends_at ? moment(ev.ends_at) : null;
  return {
    name: ev.event_name || '',
    startDate: start ? start.format('YYYY-MM-DD') : '',
    startTime: start ? start.format('HH:mm') : '',
    endDate: end ? end.format('YYYY-MM-DD') : '',
    endTime: end ? end.format('HH:mm') : '',
    // Changing the start must not re-derive an end the admin chose earlier.
    endEdited: true,
    selected: (ev.allowed_simulators || []).map(String),
    selectedRooms: Array.isArray(ev.rooms) ? ev.rooms.filter(Boolean) : [],
    // Rows created before migration 032 come back with '{}' (never null), but stay defensive.
    selectedTeachers: Array.isArray(ev.teacher_ids) ? ev.teacher_ids.filter(Boolean).map(String) : [],
  };
};

// 'Pavardenis Vardenis' — surname first so the chips read like a class list.
const teacherLabel = (t) => [t.surname, t.name].filter(Boolean).join(' ') || 'Unnamed teacher';

// Keys of the busy map, matching `${resource_type}:${resource_key}` from the RPC.
const simKey = (number) => `simulator:${number}`;
const roomKey = (name) => `room:${name}`;

// Local wall-clock window from the form, or null unless both ends are complete and end > start.
const windowFromForm = (form) => {
  if (!form.startDate || !form.startTime || !form.endDate || !form.endTime) return null;
  const start = moment(`${form.startDate} ${form.startTime}`, 'YYYY-MM-DD HH:mm');
  const end = moment(`${form.endDate} ${form.endTime}`, 'YYYY-MM-DD HH:mm');
  if (!start.isValid() || !end.isValid() || !end.isAfter(start)) return null;
  return { start, end };
};

// Same local day as the window start → "HH:mm", otherwise "D MMM HH:mm" (like the mobile app).
const formatFreeFrom = (freeFrom, windowStart) =>
  freeFrom.format(freeFrom.isSame(windowStart, 'day') ? 'HH:mm' : 'D MMM HH:mm');

// One entry per resource: free from the latest busy_until (parsed into local time), labelled
// with whoever holds that last reservation.
const aggregateBusy = (rows) => {
  const busy = {};
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const freeFrom = moment(row.busy_until);
    if (!freeFrom.isValid()) return;
    const key = `${row.resource_type}:${row.resource_key}`;
    if (!busy[key] || freeFrom.isAfter(busy[key].freeFrom)) {
      busy[key] = { freeFrom, label: row.label || '' };
    }
  });
  return busy;
};

const busyMessage = (list) =>
  `Busy at this time: ${list}. Choose another time, simulator or room.`;

const ROLE_LABELS = { student: 'Student', resident: 'Resident', guest: 'Guest', teacher: 'Teacher', admin: 'Admin' };
const text = (value) => (typeof value === 'string' ? value.trim() : '');

// 'Year 3 · group 5' · a resident's specialty · a guest's own institution.
const attendeeDetail = (a) => {
  if (a.role === 'student') {
    const course = text(a.course);
    const group = text(a.group_name);
    return [course && `Year ${course}`, group && `group ${group}`].filter(Boolean).join(' · ');
  }
  if (a.role === 'resident') return text(a.specialty);
  if (a.role === 'guest') return text(a.organization);
  return '';
};

// 'Surname Name', like the teacher chips; null name = the account was deleted since.
const attendeeName = (a) => {
  const full = [text(a.surname), text(a.name)].filter(Boolean).join(' ');
  return full || null;
};

const IDLE_REMOTE = { status: 'idle', data: null, error: null };

// One rpc call for the edit view; resolves to { status: 'ready', data } or { status: 'error', error }.
const callRpc = async (client, name, args) => {
  try {
    const { data, error } = await client.rpc(name, args);
    if (error) throw error;
    return { status: 'ready', data, error: null };
  } catch (err) {
    console.error(err);
    return { status: 'error', data: null, error: err?.message || 'Something went wrong' };
  }
};

const BLOCK_CLASS = 'rounded-[16px] border border-[#DCDCDC]/60 p-4';
const BLOCK_TITLE_CLASS = 'flex items-center gap-2 text-sm font-bold text-[#414141]';
const BLOCK_NOTE_CLASS = 'text-xs font-medium text-[#414141]/60 mt-2';
const BLOCK_ERROR_CLASS = 'text-xs font-medium text-[#E64164]/80 mt-2';

// Who checked in (booking_roster): name, role, a short detail, the time, and a mark for people
// the organiser added by hand. Read-only here; adding and removing happen in the app.
function AttendeesBlock({ roster }) {
  const attendees = Array.isArray(roster.data?.attendees) ? roster.data.attendees : [];
  const sorted = [...attendees].sort((a, b) =>
    String(a.checked_in_at || '').localeCompare(String(b.checked_in_at || ''))
  );
  return (
    <section className={BLOCK_CLASS} aria-label="Attendees">
      <h4 className={BLOCK_TITLE_CLASS}>
        <Users className="w-4 h-4 text-[#78003F]" />
        {roster.status === 'ready' ? `Attendees (${attendees.length})` : 'Attendees'}
      </h4>
      {roster.status === 'loading' && (
        <p className={`${BLOCK_NOTE_CLASS} flex items-center gap-1`}>
          <Loader2 className="w-3 h-3 animate-spin" />
          Loading…
        </p>
      )}
      {roster.status === 'error' && (
        <p className={BLOCK_ERROR_CLASS}>Could not load the attendees ({roster.error}).</p>
      )}
      {roster.status === 'ready' && sorted.length === 0 && (
        <p className={BLOCK_NOTE_CLASS}>Nobody has checked in yet.</p>
      )}
      {roster.status === 'ready' && sorted.length > 0 && (
        <ul className="mt-2 max-h-56 overflow-y-auto pr-1 divide-y divide-[#DCDCDC]/50">
          {sorted.map((a) => {
            const name = attendeeName(a);
            const detail = attendeeDetail(a);
            const at = a.checked_in_at ? moment(a.checked_in_at) : null;
            return (
              <li key={a.attendance_id || a.user_id} className="flex items-start justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className={`text-sm font-semibold truncate ${name ? 'text-[#414141]' : 'text-[#414141]/50 italic'}`}>
                    {name || 'Account deleted'}
                  </p>
                  <p className="text-[11px] font-medium text-[#414141]/60 truncate">
                    {[ROLE_LABELS[a.role] || a.role, detail].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-xs font-semibold tabular-nums text-[#414141]/75">
                    {at && at.isValid() ? at.format('D MMM HH:mm') : '—'}
                  </p>
                  {a.method === 'manual' && (
                    <span
                      className="inline-block mt-0.5 px-1.5 rounded-full text-[10px] font-semibold bg-[#DCDCDC]/40 text-[#414141]/70"
                      title="Added by hand by the organiser"
                    >
                      added by hand
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const ratingText = (value) => {
  const n = Number(value);
  return value === null || value === undefined || !Number.isFinite(n) ? '—' : n.toFixed(1);
};

// Anonymous feedback (feedback_summary): number of responses, average per question, comments.
function FeedbackBlock({ feedback }) {
  const data = feedback.data || {};
  const responses = Number(data.responses) || 0;
  const questions = Array.isArray(data.questions) ? data.questions : [];
  const comments = Array.isArray(data.comments) ? data.comments.filter((c) => text(c)) : [];
  return (
    <section className={BLOCK_CLASS} aria-label="Feedback">
      <h4 className={BLOCK_TITLE_CLASS}>
        <Star className="w-4 h-4 text-[#78003F]" />
        Feedback
        {feedback.status === 'ready' && (
          <span className="font-semibold text-[#414141]/60">
            · {responses} {responses === 1 ? 'response' : 'responses'}
          </span>
        )}
      </h4>
      {feedback.status === 'loading' && (
        <p className={`${BLOCK_NOTE_CLASS} flex items-center gap-1`}>
          <Loader2 className="w-3 h-3 animate-spin" />
          Loading…
        </p>
      )}
      {feedback.status === 'error' && (
        <p className={BLOCK_ERROR_CLASS}>Could not load the feedback ({feedback.error}).</p>
      )}
      {feedback.status === 'ready' && responses === 0 && (
        <p className={BLOCK_NOTE_CLASS}>No feedback yet. People who checked in are asked after the event ends.</p>
      )}
      {feedback.status === 'ready' && responses > 0 && (
        <>
          <ul className="mt-2 space-y-1.5">
            {questions.map((q) => (
              <li key={q.id} className="flex items-start justify-between gap-3 text-xs">
                <span className="font-medium text-[#414141]/80">{q.text_en || q.text_lt}</span>
                <span className="shrink-0 font-bold tabular-nums text-[#414141]">
                  {ratingText(q.avg)} / 5
                  <span className="font-medium text-[#414141]/50"> ({Number(q.count) || 0})</span>
                </span>
              </li>
            ))}
          </ul>
          {comments.length > 0 && (
            <div className="mt-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#414141]/45">Comments</p>
              <ul className="mt-1 max-h-40 overflow-y-auto pr-1 space-y-1.5">
                {comments.map((comment, i) => (
                  <li key={i} className="text-xs font-medium text-[#414141]/80 bg-[#DCDCDC]/20 rounded-[10px] px-3 py-2 whitespace-pre-line">
                    {comment}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// `client` is the Supabase client; only the dev-server stand-in passes another one.
export default function EventModal({
  client = supabase,
  open,
  mode = 'create',
  event = null,
  onClose,
  onSaved,
  onDeleted,
  university,
  userId,
  simulators,
  rooms,
  teachers,
  defaultDate,
}) {
  const isEdit = mode === 'edit';

  const [form, setForm] = useState(() => buildInitialForm(defaultDate));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState(null);
  // Busy simulators/rooms for the current window: { status, busy: { [key]: { freeFrom, label } }, error }.
  const [availability, setAvailability] = useState(IDLE_AVAILABILITY);
  // Edit mode only: who checked in (booking_roster) and the feedback summary (feedback_summary).
  const [roster, setRoster] = useState(IDLE_REMOTE);
  const [feedback, setFeedback] = useState(IDLE_REMOTE);
  const [closedCheck, setClosedCheck] = useState(IDLE_CLOSED_CHECK);

  const defaultDateRef = useRef(defaultDate);
  defaultDateRef.current = defaultDate;
  // The reset effect runs on [open] only; refs carry the latest mode/event into it.
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const eventRef = useRef(event);
  eventRef.current = event;
  // True only while a press that began on the backdrop itself is in flight, so a
  // text drag that starts inside the card and ends on the backdrop cannot close it.
  const backdropPressRef = useRef(false);
  // Every check bumps the sequence; a response that comes back with a stale sequence is dropped.
  const availabilitySeqRef = useRef(0);
  // `from|to` (UTC ISO) of the window the current 'ready' busy map was computed for.
  const readyWindowRef = useRef(null);
  // The same two guards for the closed-day check.
  const closedSeqRef = useRef(0);
  const closedReadyWindowRef = useRef(null);

  const busy = saving || deleting;

  // Asks the DB which simulators/rooms overlap the window. Resolves to the busy map, or null
  // when the check did not run, failed, or was superseded by a newer one.
  const runAvailabilityCheck = async (timeWindow) => {
    availabilitySeqRef.current += 1;
    const seq = availabilitySeqRef.current;
    if (!timeWindow || !university) {
      readyWindowRef.current = null;
      setAvailability(IDLE_AVAILABILITY);
      return null;
    }
    // Local wall-clock → UTC instant, exactly like the payload written on save.
    const from = timeWindow.start.toISOString();
    const to = timeWindow.end.toISOString();
    setAvailability((a) => ({ ...a, status: 'checking', error: null }));
    let result;
    try {
      result = await client.rpc('resource_availability', {
        p_university: university,
        p_from: from,
        p_to: to,
        // The record being edited must not conflict with itself.
        p_exclude_event: isEdit ? (event?.id ?? null) : null,
        p_exclude_schedule: null,
      });
    } catch (err) {
      result = { data: null, error: err };
    }
    if (seq !== availabilitySeqRef.current) return null;
    if (result.error) {
      console.error(result.error);
      readyWindowRef.current = null;
      setAvailability({
        status: 'error',
        busy: {},
        error: result.error?.message || 'Something went wrong',
      });
      return null;
    }
    const busyMap = aggregateBusy(result.data);
    readyWindowRef.current = `${from}|${to}`;
    setAvailability({ status: 'ready', busy: busyMap, error: null });
    return busyMap;
  };
  // The debounced effect below calls through this ref so it always sees the latest props.
  const runAvailabilityCheckRef = useRef(runAvailabilityCheck);
  runAvailabilityCheckRef.current = runAvailabilityCheck;

  // An event that already sits on a closed day may be changed in everything but its time
  // (19.2), so the check runs only for a new event or a changed start or end.
  const timeUnchanged = (timeWindow) =>
    isEdit &&
    Boolean(event?.starts_at && event?.ends_at) &&
    moment(event.starts_at).valueOf() === timeWindow.start.valueOf() &&
    moment(event.ends_at).valueOf() === timeWindow.end.valueOf();

  // Asks the database for the closed days of the window's own dates. Resolves to the first one
  // the window touches ({ day, reason }), or null: none, the check did not run, failed (the
  // database still refuses on save) or was superseded.
  const runClosedCheck = async (timeWindow) => {
    closedSeqRef.current += 1;
    const seq = closedSeqRef.current;
    if (!timeWindow || !university || timeUnchanged(timeWindow)) {
      closedReadyWindowRef.current = null;
      setClosedCheck(IDLE_CLOSED_CHECK);
      return null;
    }
    const key = `${timeWindow.start.toISOString()}|${timeWindow.end.toISOString()}`;
    const range = windowDayRange(timeWindow.start.toDate(), timeWindow.end.toDate());
    setClosedCheck((c) => ({ ...c, status: 'checking' }));
    let closed = null;
    try {
      const rows = await createClosedDaysApi(client).list(range.from, range.to);
      closed = firstClosedDayTouched(timeWindow.start.toDate(), timeWindow.end.toDate(), closedDayMap(rows));
    } catch (err) {
      if (seq !== closedSeqRef.current) return null;
      console.error(err);
      closedReadyWindowRef.current = null;
      setClosedCheck({ status: 'error', closed: null, key: null });
      return null;
    }
    if (seq !== closedSeqRef.current) return null;
    closedReadyWindowRef.current = key;
    setClosedCheck({ status: 'ready', closed, key });
    return closed;
  };
  const runClosedCheckRef = useRef(runClosedCheck);
  runClosedCheckRef.current = runClosedCheck;

  useEffect(() => {
    if (!open) return;
    setForm(
      modeRef.current === 'edit' && eventRef.current
        ? buildEditForm(eventRef.current)
        : buildInitialForm(defaultDateRef.current)
    );
    setError(null);
    setSaving(false);
    setDeleting(false);
    setConfirmDelete(false);
    availabilitySeqRef.current += 1;
    readyWindowRef.current = null;
    setAvailability(IDLE_AVAILABILITY);
    closedSeqRef.current += 1;
    closedReadyWindowRef.current = null;
    setClosedCheck(IDLE_CLOSED_CHECK);
  }, [open]);

  // Both calls fail soft: the form stays usable and each block shows a short inline message.
  const editId = open && isEdit ? event?.id ?? null : null;
  useEffect(() => {
    setRoster(IDLE_REMOTE);
    setFeedback(IDLE_REMOTE);
    if (!editId) return undefined;
    let cancelled = false;
    setRoster({ status: 'loading', data: null, error: null });
    setFeedback({ status: 'loading', data: null, error: null });
    callRpc(client, 'booking_roster', { p_kind: 'event', p_id: editId }).then((result) => {
      if (!cancelled) setRoster(result);
    });
    callRpc(client, 'feedback_summary', { p_kind: 'event', p_id: editId }).then((result) => {
      if (!cancelled) setFeedback(result);
    });
    return () => {
      cancelled = true;
    };
  }, [editId, client]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  // Re-check busy resources whenever the window changes, debounced so editing a time does not
  // fire an RPC per keystroke. The DB trigger stays the safety net if a check is missed.
  useEffect(() => {
    if (!open) {
      availabilitySeqRef.current += 1;
      return undefined;
    }
    const timeWindow = windowFromForm(form);
    if (!timeWindow || !university) {
      // Incomplete window: drop stale hints and any in-flight response so nothing stays greyed out.
      availabilitySeqRef.current += 1;
      readyWindowRef.current = null;
      setAvailability(IDLE_AVAILABILITY);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) runAvailabilityCheckRef.current(timeWindow);
    }, AVAILABILITY_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, form.startDate, form.startTime, form.endDate, form.endTime, university]);

  // The closed-day check follows the window the same way, with the same debounce.
  useEffect(() => {
    if (!open) {
      closedSeqRef.current += 1;
      return undefined;
    }
    const timeWindow = windowFromForm(form);
    if (!timeWindow || !university) {
      closedSeqRef.current += 1;
      closedReadyWindowRef.current = null;
      setClosedCheck(IDLE_CLOSED_CHECK);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) runClosedCheckRef.current(timeWindow);
    }, AVAILABILITY_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, form.startDate, form.startTime, form.endDate, form.endTime, university]);

  if (!open) return null;

  const sims = Array.isArray(simulators) ? simulators : [];
  const roomList = Array.isArray(rooms) ? rooms.filter(Boolean) : [];
  const teacherList = Array.isArray(teachers) ? teachers.filter((t) => t && t.id) : [];
  const selectedCount = form.selected.length;
  const selectedRoomCount = form.selectedRooms.length;
  // Ids in the order of the teachers list, so the saved array never depends on click order.
  // An id with no chip (a teacher added since the page loaded) stays at the end, sorted, so a
  // save never silently drops a teacher — the same rule as the mobile app.
  const knownTeacherIds = teacherList.map((t) => String(t.id));
  const selectedTeacherIds = [
    ...knownTeacherIds.filter((id) => form.selectedTeachers.includes(id)),
    ...form.selectedTeachers.filter((id) => !knownTeacherIds.includes(id)).sort(),
  ];
  const selectedTeacherCount = selectedTeacherIds.length;

  const updateStart = (patch) =>
    setForm((f) => {
      const next = { ...f, ...patch };
      if (!f.endEdited) {
        const end = addHours(next.startDate, next.startTime, DEFAULT_DURATION_HOURS);
        next.endDate = end.date;
        next.endTime = end.time;
      }
      return next;
    });

  const updateEnd = (patch) => setForm((f) => ({ ...f, ...patch, endEdited: true }));

  const toggleSim = (number) =>
    setForm((f) => ({
      ...f,
      selected: f.selected.includes(number)
        ? f.selected.filter((n) => n !== number)
        : [...f.selected, number],
    }));

  const toggleRoom = (name) =>
    setForm((f) => ({
      ...f,
      selectedRooms: f.selectedRooms.includes(name)
        ? f.selectedRooms.filter((r) => r !== name)
        : [...f.selectedRooms, name],
    }));

  const toggleTeacher = (id) =>
    setForm((f) => ({
      ...f,
      selectedTeachers: f.selectedTeachers.includes(id)
        ? f.selectedTeachers.filter((t) => t !== id)
        : [...f.selectedTeachers, id],
    }));

  const requestClose = () => {
    if (!busy) onClose();
  };

  // "№ 2 (free from 11:00), Simuliacinė 1 (free from 12:00)" for the selected busy resources.
  const selectedConflicts = (busyMap, windowStart) => {
    if (!busyMap || !windowStart) return [];
    const parts = [];
    [...form.selected]
      .sort((a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0))
      .forEach((number) => {
        const hit = busyMap[simKey(number)];
        if (hit) parts.push(`№ ${number} (free from ${formatFreeFrom(hit.freeFrom, windowStart)})`);
      });
    [...form.selectedRooms]
      .sort((a, b) => a.localeCompare(b))
      .forEach((name) => {
        const hit = busyMap[roomKey(name)];
        if (hit) parts.push(`${name} (free from ${formatFreeFrom(hit.freeFrom, windowStart)})`);
      });
    return parts;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    const name = form.name.trim();
    const fail = (message) => setError(message);

    if (!name) return fail('Please enter an event name.');

    // An event is a booking: it always has a start and an end (an older undated event gets
    // them when it is saved) and at least one room, where people check in.
    if (!form.startDate || !form.startTime || !form.endDate || !form.endTime) {
      return fail('Please select event start and end.');
    }
    const start = moment(`${form.startDate} ${form.startTime}`, 'YYYY-MM-DD HH:mm');
    const end = moment(`${form.endDate} ${form.endTime}`, 'YYYY-MM-DD HH:mm');
    if (!start.isValid() || !end.isValid()) return fail('Please select event start and end.');
    if (!end.isAfter(start)) return fail('End must be after start.');
    // Local wall-clock → UTC instant; the timelines convert back to local when reading.
    const startsAt = start.toISOString();
    const endsAt = end.toISOString();
    const timeWindow = { start, end };
    if (form.selectedRooms.length === 0) {
      return fail('Please choose at least one room — people check in at the room’s NFC tag.');
    }
    if (!isEdit && !university) return fail(`${NO_UNIVERSITY_MESSAGE}.`);
    if (isEdit && !event?.id) return fail('This event can no longer be found. Close and try again.');

    const allowedSimulators = [...form.selected].sort(
      (a, b) => (parseInt(a, 10) || 0) - (parseInt(b, 10) || 0)
    );
    // Alphabetical like the mobile app, so the saved list does not depend on click order.
    // Names no longer present in `rooms` stay in the payload (same rule as simulators).
    const sortedRooms = [...form.selectedRooms].sort((a, b) => a.localeCompare(b));

    setSaving(true);
    try {
      // A closed day blocks the save before the database has to. Reuse the banner's answer when
      // it was computed for exactly this window; otherwise ask the database right now.
      const closed =
        closedCheck.status === 'ready' &&
        closedCheck.key === `${startsAt}|${endsAt}` &&
        closedReadyWindowRef.current === closedCheck.key
          ? closedCheck.closed
          : await runClosedCheck(timeWindow);
      if (closed) return fail(closedRefusalText(closed.day, closed.reason));

      // Busy resources block the save before the DB trigger has to. Reuse the hint map when it
      // was computed for exactly this window; otherwise (debounce pending, still checking, or an
      // earlier failure) ask the DB right now.
      const busyMap =
        availability.status === 'ready' && readyWindowRef.current === `${startsAt}|${endsAt}`
          ? availability.busy
          : await runAvailabilityCheck(timeWindow);
      const conflicts = selectedConflicts(busyMap, timeWindow.start);
      if (conflicts.length > 0) return fail(busyMessage(conflicts.join(', ')));

      if (isEdit) {
        const { data, error: updateError } = await client
          .from('event_codes')
          .update({
            event_name: name,
            allowed_simulators: allowedSimulators,
            rooms: sortedRooms,
            teacher_ids: selectedTeacherIds,
            starts_at: startsAt,
            ends_at: endsAt,
          })
          .eq('id', event.id)
          .select('id')
          .single();
        // No row back means RLS filtered the update away (PGRST116 from .single()).
        if (updateError?.code === 'PGRST116' || (!updateError && !data)) {
          return fail(UPDATE_NOT_PERMITTED_MESSAGE);
        }
        if (updateError) throw updateError;

        onSaved?.({
          id: event.id,
          starts_at: startsAt,
          ends_at: endsAt,
          mode: 'edit',
        });
        onClose();
      } else {
        const { data, error: insertError } = await client
          .from('event_codes')
          .insert([
            {
              event_name: name,
              university,
              allowed_simulators: allowedSimulators,
              rooms: sortedRooms,
              teacher_ids: selectedTeacherIds,
              created_by: userId,
              starts_at: startsAt,
              ends_at: endsAt,
            },
          ])
          .select('id')
          .single();
        if (insertError) throw insertError;

        onSaved?.({
          id: data?.id ?? null,
          starts_at: startsAt,
          ends_at: endsAt,
          mode: 'create',
        });
        onClose();
      }
    } catch (err) {
      console.error(err);
      const message = typeof err?.message === 'string' ? err.message : '';
      // The closed-day refusal also starts with RESOURCE_BUSY (19.2), so it is told apart first.
      const closedText = refusalText(err, localDayKey(timeWindow.start.toDate()));
      if (closedText) {
        setError(closedText);
        // Show the banner too (a race with another administrator, or a failed check).
        runClosedCheck(timeWindow);
      } else if (message.startsWith(RESOURCE_BUSY_PREFIX)) {
        // The trigger caught an overlap the pre-check missed (a race, or a failed check): refresh
        // the hints right away so the chips mark the conflict, then show the same banner.
        const busyMap = await runAvailabilityCheck(timeWindow);
        const conflicts = selectedConflicts(busyMap, timeWindow.start);
        const detail = message.slice(RESOURCE_BUSY_PREFIX.length).replace(/^:\s*/, '').trim();
        setError(
          busyMessage(
            conflicts.length > 0 ? conflicts.join(', ') : detail || 'a selected simulator or room'
          )
        );
      } else {
        setError(err?.message || 'Something went wrong. Please try again.');
      }
    } finally {
      setSaving(false);
    }
    return undefined;
  };

  const handleDelete = async () => {
    if (busy || !isEdit || !event?.id) return;
    setError(null);
    setDeleting(true);
    try {
      const { error: deleteError } = await client
        .from('event_codes')
        .delete()
        .eq('id', event.id);
      if (deleteError) throw deleteError;

      onDeleted?.({ id: event.id });
      onClose();
    } catch (err) {
      console.error(err);
      const message = typeof err?.message === 'string' ? err.message : '';
      if (message.startsWith(HAS_ATTENDANCE) || err?.hint === 'has_attendance') {
        setError(DELETE_BLOCKED_BY_ATTENDANCE_MESSAGE);
        setConfirmDelete(false);
      } else if (err?.code === '23503') {
        // guest_users.code_id references event_codes(id) without cascade (older guest accounts).
        setError(DELETE_BLOCKED_BY_GUESTS_MESSAGE);
        setConfirmDelete(false);
      } else {
        setError(err?.message || 'Something went wrong. Please try again.');
      }
    } finally {
      setDeleting(false);
    }
  };

  const timeWindow = windowFromForm(form);

  // Busy + unselected: greyed out and inert. Busy + selected (prefilled in edit, or picked before
  // the time was changed): stays checked with a red hint so the admin can uncheck it.
  const renderChip = (key, resourceKey, label, active, onToggle) => {
    const reservation = timeWindow ? availability.busy[resourceKey] : undefined;
    const blocked = Boolean(reservation) && !active;
    const flagged = Boolean(reservation) && active;
    return (
      <button
        key={key}
        type="button"
        onClick={blocked ? undefined : onToggle}
        disabled={busy || blocked}
        aria-pressed={active}
        aria-disabled={blocked || undefined}
        title={reservation?.label ? `Busy: ${reservation.label}` : undefined}
        className={`${CHIP_CLASS} ${active ? CHIP_ACTIVE_CLASS : CHIP_IDLE_CLASS}${
          blocked ? ' opacity-40 cursor-not-allowed' : ''
        }${flagged ? ' ring-2 ring-[#E64164]/60' : ''}`}
      >
        {label}
        {reservation && (
          <>
            {' '}
            <span
              className={
                // On the gradient chip plain #E64164 text would vanish into the #E64164 edge,
                // so the red hint sits on a small white pill.
                flagged
                  ? 'font-medium text-[#E64164] bg-[#FFFFFF] rounded-full px-1.5'
                  : 'font-medium opacity-70'
              }
            >
              (free from {formatFreeFrom(reservation.freeFrom, timeWindow.start)})
            </span>
          </>
        )}
      </button>
    );
  };

  const selectionHint = (() => {
    if (selectedRoomCount === 0) {
      return 'Choose at least one room — people check in at the room’s NFC tag.';
    }
    const simText = `${selectedCount} ${selectedCount === 1 ? 'simulator' : 'simulators'}`;
    const roomText = `${selectedRoomCount} ${selectedRoomCount === 1 ? 'room' : 'rooms'}`;
    return `${simText} · ${roomText} selected`;
  })();

  const teacherHint =
    selectedTeacherCount === 0
      ? 'No teachers selected — a teacher can add themselves as leader in the app'
      : `${selectedTeacherCount} ${selectedTeacherCount === 1 ? 'teacher' : 'teachers'} selected`;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#414141]/40 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      onMouseDown={(e) => {
        backdropPressRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const pressedBackdrop = backdropPressRef.current;
        backdropPressRef.current = false;
        // Close only when both the press and the release landed on the backdrop itself.
        if (pressedBackdrop && e.target === e.currentTarget) requestClose();
      }}
    >
      <div className="bg-[#FFFFFF] rounded-[24px] shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 p-6 sm:p-8 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <h3
              id="event-modal-title"
              className="text-lg font-extrabold text-[#414141] flex items-center gap-2"
            >
              {isEdit ? (
                <Pencil className="w-5 h-5 text-[#78003F]" />
              ) : (
                <CalendarDays className="w-5 h-5 text-[#78003F]" />
              )}
              {isEdit ? 'Edit event' : 'Create event'}
            </h3>
            <p className="text-xs font-semibold text-[#414141]/60 mt-1">
              {isEdit
                ? 'Change the name, teachers, dates, simulators and rooms.'
                : 'The event books the selected rooms and simulators. Whoever checks in at one of its rooms during the event is counted as present.'}
            </p>
          </div>
          <button
            type="button"
            onClick={requestClose}
            disabled={busy}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-full border border-[#DCDCDC] text-[#414141]/70 hover:bg-[#DCDCDC]/20 transition-colors disabled:opacity-70"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="bg-[#E64164]/10 text-[#E64164] text-sm font-semibold p-4 rounded-[16px] mb-6 border border-[#E64164]/20">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label htmlFor="event-modal-name" className={LABEL_CLASS}>
              Event name
            </label>
            <input
              id="event-modal-name"
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Cardiology Workshop 2026"
              autoFocus
              disabled={busy}
              className={INPUT_CLASS}
            />
          </div>

          {/* Directly under the name (Karolina: "po pavadinimu"). Teachers have no busy state,
              so these are plain toggles rather than renderChip. */}
          <div>
            <span className={LABEL_CLASS}>Teachers</span>
            {teacherList.length === 0 ? (
              <p className="text-xs font-medium text-[#414141]/50">
                No teachers found for your center.
              </p>
            ) : (
              <>
                <div className={CHIP_BOX_CLASS}>
                  {teacherList.map((t) => {
                    const id = String(t.id);
                    const active = form.selectedTeachers.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleTeacher(id)}
                        disabled={busy}
                        aria-pressed={active}
                        className={`${CHIP_CLASS} ${active ? CHIP_ACTIVE_CLASS : CHIP_IDLE_CLASS}`}
                      >
                        {teacherLabel(t)}
                      </button>
                    );
                  })}
                </div>
                <p className={HINT_CLASS}>{teacherHint}</p>
              </>
            )}
          </div>

          <div>
            <span className={LABEL_CLASS}>Start</span>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => updateStart({ startDate: e.target.value })}
                aria-label="Start date"
                disabled={busy}
                className={DATE_INPUT_CLASS}
              />
              <input
                type="time"
                step="300"
                value={form.startTime}
                onChange={(e) => updateStart({ startTime: e.target.value })}
                aria-label="Start time"
                disabled={busy}
                className={DATE_INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <span className={LABEL_CLASS}>End</span>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                value={form.endDate}
                min={form.startDate || undefined}
                onChange={(e) => updateEnd({ endDate: e.target.value })}
                aria-label="End date"
                disabled={busy}
                className={DATE_INPUT_CLASS}
              />
              <input
                type="time"
                step="300"
                value={form.endTime}
                onChange={(e) => updateEnd({ endTime: e.target.value })}
                aria-label="End time"
                disabled={busy}
                className={DATE_INPUT_CLASS}
              />
            </div>
            <p className={HINT_CLASS}>Times are in your local time zone.</p>
            {timeWindow &&
              closedCheck.status === 'ready' &&
              closedCheck.closed &&
              closedCheck.key === `${timeWindow.start.toISOString()}|${timeWindow.end.toISOString()}` && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 px-4 py-3 rounded-[16px] border border-[#E64164]/25 bg-[#E64164]/8 text-sm font-semibold text-[#E64164]"
              >
                <CalendarOff className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{closedRefusalText(closedCheck.closed.day, closedCheck.closed.reason)}</span>
              </div>
            )}
          </div>

          <div>
            <span className={LABEL_CLASS}>Simulators</span>
            {sims.length === 0 ? (
              <p className="text-xs font-medium text-[#414141]/50">
                No simulators found for your center.
              </p>
            ) : (
              <div className={CHIP_BOX_CLASS}>
                {sims.map((sim) => {
                  const number = String(sim.number);
                  return renderChip(
                    number,
                    simKey(number),
                    `№ ${number} · ${sim.name}`,
                    form.selected.includes(number),
                    () => toggleSim(number)
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <span className={LABEL_CLASS}>Rooms (at least one)</span>
            {roomList.length === 0 ? (
              <p className="text-xs font-medium text-[#414141]/50">
                No rooms found for your center.
              </p>
            ) : (
              <div className={CHIP_BOX_CLASS}>
                {roomList.map((name) =>
                  renderChip(
                    name,
                    roomKey(name),
                    name,
                    form.selectedRooms.includes(name),
                    () => toggleRoom(name)
                  )
                )}
              </div>
            )}
            <p className="text-[11px] font-medium text-[#414141]/50 mt-2">{selectionHint}</p>
            {availability.status === 'checking' && (
              <p className="flex items-center gap-1 text-[11px] font-medium text-[#414141]/50 mt-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                Checking availability…
              </p>
            )}
            {availability.status === 'error' && (
              <p className="text-[11px] font-medium text-[#E64164]/70 mt-1">
                Could not check availability ({availability.error}). Saving will still reject busy
                simulators and rooms.
              </p>
            )}
          </div>

          {isEdit && <AttendeesBlock roster={roster} />}
          {isEdit && <FeedbackBlock feedback={feedback} />}

          <div className="flex flex-col gap-3 pt-1">
            {isEdit && confirmDelete && (
              <div className="bg-[#E64164]/10 border border-[#E64164]/20 rounded-[16px] p-4 text-sm">
                <p className="font-semibold text-[#414141]">
                  Delete this event? It disappears from the calendar.
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={busy}
                    className="px-4 py-2 rounded-full text-xs font-semibold border border-[#DCDCDC] bg-[#FFFFFF] text-[#414141]/80 hover:bg-[#DCDCDC]/20 transition-colors disabled:opacity-70"
                  >
                    Keep
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#E64164] text-white hover:opacity-90 transition-opacity disabled:opacity-70"
                  >
                    {deleting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Deleting…
                      </>
                    ) : (
                      'Yes, delete'
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="flex gap-3">
              {isEdit && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  disabled={busy || confirmDelete}
                  className="inline-flex items-center gap-1.5 px-4 py-3.5 rounded-full text-sm font-bold border border-[#E64164]/40 text-[#E64164] hover:bg-[#E64164]/10 transition-colors disabled:opacity-70"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
              <button
                type="button"
                onClick={requestClose}
                disabled={busy}
                className="flex-1 bg-[#FFFFFF] border border-[#DCDCDC] hover:bg-[#DCDCDC]/20 text-[#414141] font-bold py-3.5 rounded-full transition-all shadow-sm flex items-center justify-center disabled:opacity-70"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold py-3.5 rounded-full transition-all shadow-[0_8px_20px_rgba(65,65,65,0.08)] flex items-center justify-center gap-2 disabled:opacity-70 active:scale-[0.98]"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    {isEdit ? 'Saving…' : 'Creating…'}
                  </>
                ) : isEdit ? (
                  'Save changes'
                ) : (
                  'Create event'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
