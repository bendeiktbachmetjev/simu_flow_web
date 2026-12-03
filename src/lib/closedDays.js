// Pure rules and texts for closed days (contract: specs/room-attendance.md section 19.3).
// No React, no browser globals and no Supabase, so `node --test` can run them.
// The database (migration 053) is the judge: it refuses a reservation on a closed day whatever
// the website shows. The website compares calendar days as local 'YYYY-MM-DD' strings (the
// administrators sit in Vilnius, the database's day is the Vilnius day).
// Screens: src/components/ClosedDaysDialog.jsx, SimulatorTimeline.jsx, EventModal.jsx;
// backend calls: ./closedDaysApi.js.

// ---------------------------------------------------------------------------
// Texts (English, like the whole admin area)
// ---------------------------------------------------------------------------
export const TEXT = {
  title: 'Closed days',
  intro:
    'On a closed day nobody can make a reservation — neither teachers nor administrators. Reservations that already exist stay in the calendar.',
  dateLabel: 'Date',
  reasonLabel: 'Reason (optional)',
  closeButton: 'Close this day',
  listTitle: 'Upcoming closed days',
  listEmpty: 'No closed days.',
  listError: 'Could not load the closed days.',
  reopen: 'Reopen',
  reopenConfirm: 'Reopen this day? Reservations will be possible again.',
  cancel: 'Cancel',
  mark: 'Closed',
  dayBanner: 'The centre is closed on this day.',
  dayInPast: 'This day has already passed.',
  notAllowed: 'Only administrators can close or reopen a day.',
  saveError: 'Could not save. Check your internet connection and try again.',
};

// The database keeps at most this many characters of a reason.
export const REASON_MAX = 200;

// The hint of the database's refusal (19.2). Its message also starts with RESOURCE_BUSY.
export const DAY_CLOSED_HINT = 'day_closed';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const DAY_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n) => String(n).padStart(2, '0');

// ---------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------

/** Local 'YYYY-MM-DD' of a Date (or a millisecond time); null for anything invalid. */
export function localDayKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (value == null || Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** True for a real calendar day written as 'YYYY-MM-DD'. */
export function isDayKey(value) {
  if (typeof value !== 'string') return false;
  const m = DAY_KEY_RE.exec(value);
  if (!m) return false;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return localDayKey(date) === value;
}

// Noon of the local day, so adding days never trips over a clock change.
const dateOfKey = (key) => {
  const m = DAY_KEY_RE.exec(key);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
};

/** The day `n` calendar days after `key` (n may be negative). */
export function addDays(key, n) {
  const date = dateOfKey(key);
  date.setDate(date.getDate() + n);
  return localDayKey(date);
}

/**
 * First and last local day a window touches: { from, to } as 'YYYY-MM-DD'.
 * An end exactly at midnight does not touch the day it starts; a window of zero length (or one
 * whose end is not after its start) is its own start day. Null when the start is invalid.
 */
export function windowDayRange(start, end) {
  const startDate = start instanceof Date ? start : new Date(start);
  const endDate = end instanceof Date ? end : new Date(end);
  const from = localDayKey(startDate);
  if (!from) return null;
  if (Number.isNaN(endDate.getTime()) || endDate.getTime() <= startDate.getTime()) {
    return { from, to: from };
  }
  // The last instant inside the window decides the last day.
  return { from, to: localDayKey(new Date(endDate.getTime() - 1)) };
}

/** Every local day a window touches, in order (see windowDayRange). */
export function daysTouched(start, end) {
  const range = windowDayRange(start, end);
  if (!range) return [];
  const days = [];
  for (let key = range.from; key <= range.to; key = addDays(key, 1)) days.push(key);
  return days;
}

/**
 * The closed days as a Map day → reason (null when none), from the rows of `closed_days`.
 * Rows without a valid day are skipped; anything that is not a list gives an empty map.
 */
export function closedDayMap(rows) {
  const map = new Map();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const day = typeof row?.day === 'string' ? row.day.slice(0, 10) : null;
    if (!isDayKey(day)) return;
    map.set(day, cleanReason(row.reason) || null);
  });
  return map;
}

/** The rows of `closed_days` as a sorted list of { day, reason }. */
export function closedDayList(rows) {
  return [...closedDayMap(rows)]
    .map(([day, reason]) => ({ day, reason }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * The first closed day a window touches: { day, reason } or null.
 * `closed` is a Map from closedDayMap (or its rows).
 */
export function firstClosedDayTouched(start, end, closed) {
  const range = windowDayRange(start, end);
  if (!range) return null;
  const map = closed instanceof Map ? closed : closedDayMap(closed);
  let first = null;
  map.forEach((reason, day) => {
    if (day >= range.from && day <= range.to && (first === null || day < first.day)) {
      first = { day, reason: reason || null };
    }
  });
  return first;
}

/** The day the dialog opens on: the calendar's day when it is not in the past, else today. */
export function defaultDialogDay(calendarDay, today) {
  return isDayKey(calendarDay) && calendarDay >= today ? calendarDay : today;
}

// ---------------------------------------------------------------------------
// Reason
// ---------------------------------------------------------------------------

/** Like the database: trimmed, runs of white space become one space, at most 200 characters. */
export function cleanReason(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, REASON_MAX).trim();
}

// ---------------------------------------------------------------------------
// Text builders
// ---------------------------------------------------------------------------

/** '4 March 2027'. */
export function formatDay(key) {
  if (!isDayKey(key)) return String(key ?? '');
  const date = dateOfKey(key);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** 'Thursday, 4 March 2027'. */
export function formatLongDay(key) {
  if (!isDayKey(key)) return String(key ?? '');
  return `${WEEKDAYS[dateOfKey(key).getDay()]}, ${formatDay(key)}`;
}

/** The success line after closing a day; `bookings` = reservations that stay. */
export function closedSuccessText(day, bookings) {
  const first = `${formatLongDay(day)} is now closed.`;
  const n = Math.max(0, Math.floor(Number(bookings) || 0));
  if (n === 0) return first;
  if (n === 1) {
    return `${first} 1 reservation already planned for that day stays in the calendar — move or cancel it yourself.`;
  }
  return `${first} ${n} reservations already planned for that day stay in the calendar — move or cancel them yourself.`;
}

/** The event form's banner and refusal. */
export function closedRefusalText(day, reason) {
  const why = cleanReason(reason);
  return `The centre is closed on ${formatDay(day)}${why ? ` (${why})` : ''}. No reservations can be made on that day.`;
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

const errorField = (err, key) => (typeof err?.[key] === 'string' ? err[key] : '');

/** True when an error is the database's closed-day refusal (hint, or the word anywhere). */
export function isDayClosedError(err) {
  if (!err) return false;
  return ['hint', 'message', 'details'].some((key) => errorField(err, key).includes(DAY_CLOSED_HINT));
}

// The reason inside the database's message: "… uždarytas (Remontas). Tą dieną rezervuoti negalima."
const REFUSAL_REASON_RE = /uždarytas \((.*)\)\. Tą dieną rezervuoti negalima\.?\s*$/s;

/**
 * { day, reason } of a closed-day refusal: the day from `details` (else `fallbackDay`), the
 * reason from the message when it carries one.
 */
export function refusalOf(err, fallbackDay = null) {
  const details = errorField(err, 'details').trim().slice(0, 10);
  const day = isDayKey(details) ? details : fallbackDay;
  const m = REFUSAL_REASON_RE.exec(errorField(err, 'message'));
  return { day, reason: m ? cleanReason(m[1]) || null : null };
}

/** The text for a refusal from the database, or null when the error is not one. */
export function refusalText(err, fallbackDay = null) {
  if (!isDayClosedError(err)) return null;
  const { day, reason } = refusalOf(err, fallbackDay);
  return closedRefusalText(day, reason);
}

/** The text for a failed close_day / reopen_day. */
export function writeErrorText(err) {
  const word = `${errorField(err, 'message')} ${errorField(err, 'hint')}`;
  if (word.includes('day_in_past')) return TEXT.dayInPast;
  if (word.includes('not_allowed') || word.includes('not_authenticated')) return TEXT.notAllowed;
  return TEXT.saveError;
}
