// Dev-server-only stand-in for the calendar's backend, so closed days (specs/room-attendance.md
// section 19) can be looked at without Supabase: a small in-memory centre that answers the
// calendar's table reads and RPCs like the database would, including migration 053.
// It is loaded only through a dynamic import behind `import.meta.env.DEV` (AdminRoute), so it
// never reaches a production bundle. Nothing is remembered: reload the page to start again.
//
//   /admin?closedDaysDemo[=<scenario>][&view=day|week|month][&date=closed|past|YYYY-MM-DD][&open=closedDays|event]
//     (no value)   everything answers
//     list-error   closed_days always fails: no marks, the dialog's list cannot load
//     check-fails  closed_days fails only for short ranges (the event form's own check), so the
//                  form shows no banner and Save meets the database's refusal instead
//     write-fails  close_day and reopen_day fail like a lost connection
//
// Reasons typed in the dialog: "Past" → day_in_past, "Denied" → not_allowed (any case).
// The demo days are counted from today: `closed` = a weekday about a week ahead with three
// reservations, the day after it is closed too (no reason, nothing planned), another one two
// weeks later has a long reason, and a day two days ago was closed (a past mark).

import { addDays, localDayKey } from '../../lib/closedDays.js';

export const CLOSED_DAYS_DEMO_PARAM = 'closedDaysDemo';
export const CLOSED_DAYS_DEMO_SCENARIOS = ['ok', 'list-error', 'check-fails', 'write-fails'];

const DELAY_MS = 350;
const wait = () => new Promise((resolve) => setTimeout(resolve, DELAY_MS));

const UNIVERSITY = 'Vilnius University';
const USER = { id: 'demo-closed-days', email: 'closed.days@example.com' };

const dateOf = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const weekdayOf = (key) => dateOf(key).getDay();
const instant = (key, time) => {
  const [h, mi] = time.split(':').map(Number);
  const date = dateOf(key);
  date.setHours(h, mi, 0, 0);
  return date.toISOString();
};

/** The demo's days, counted from today. */
export function demoDays(now = new Date()) {
  const today = localDayKey(now);
  let closed = addDays(today, 7);
  while (weekdayOf(closed) === 0 || weekdayOf(closed) === 6) closed = addDays(closed, 1);
  return {
    today,
    closed,
    closedNoReason: addDays(closed, 1),
    closedLong: addDays(closed, 14),
    past: addDays(today, -2),
  };
}

/** The scenario named in the query string, or null when the stand-in is not asked for. */
export function readClosedDaysDemo(search) {
  if (!import.meta.env.DEV) return null;
  const params = new URLSearchParams(search);
  if (!params.has(CLOSED_DAYS_DEMO_PARAM)) return null;
  const value = params.get(CLOSED_DAYS_DEMO_PARAM);
  return CLOSED_DAYS_DEMO_SCENARIOS.includes(value) ? value : 'ok';
}

const pgError = (code, message, extra = {}) => ({ code, message, details: '', hint: '', ...extra });
const networkError = () => ({ code: '', message: 'TypeError: Failed to fetch', details: '', hint: '' });

// Value comparison for the filters: instants as times, everything else as text.
const comparable = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return Date.parse(value);
  return value;
};

export function createClosedDaysDemoClient(scenario = 'ok', now = new Date()) {
  const days = demoDays(now);
  const dayBefore = addDays(days.closed, -1);
  const otherDay = addDays(days.closed, 3);

  const closed = new Map([
    [days.past, 'Inventorizacija'],
    [days.closed, 'Patalpų remontas'],
    [days.closedNoReason, null],
    [days.closedLong, 'Simuliacijų centro patalpų remontas ir visos įrangos inventorizacija prieš pavasario semestrą'],
  ]);

  const db = {
    admins: [{ id: USER.id, university: UNIVERSITY }],
    simulators: [
      { id: 's1', number: '1', name: 'SimMan 3G', university: UNIVERSITY },
      { id: 's2', number: '2', name: 'Apollo', university: UNIVERSITY },
      { id: 's3', number: '3', name: 'Lucina', university: UNIVERSITY },
    ],
    rooms: [
      { name: 'Simuliacinė 1', university: UNIVERSITY },
      { name: 'Simuliacinė 2', university: UNIVERSITY },
      { name: 'Debriefing', university: UNIVERSITY },
    ],
    teachers: [
      { id: 't1', name: 'Rūta', surname: 'Kazlauskienė', university: UNIVERSITY },
      { id: 't2', name: 'Jonas', surname: 'Petraitis', university: UNIVERSITY },
      { id: 't3', name: 'Eglė', surname: 'Vaitkutė', university: UNIVERSITY },
    ],
    teacher_schedules: [
      { id: 'c1', teacher_id: 't1', title: 'Gaivinimas', session_date: days.closed, start_time: '09:00:00', end_time: '11:00:00', simulators: ['1'], rooms: ['Simuliacinė 1'], notes: '', course: '4', groups: ['2'], needs_assistance: true },
      { id: 'c2', teacher_id: 't2', title: 'Gimdymas', session_date: days.closed, start_time: '10:30:00', end_time: '12:30:00', simulators: ['3'], rooms: ['Simuliacinė 2'], notes: '', course: '5', groups: ['1'], needs_assistance: false },
      { id: 'c3', teacher_id: 't3', title: 'Kvėpavimo takai', session_date: dayBefore, start_time: '08:30:00', end_time: '10:00:00', simulators: ['2'], rooms: ['Simuliacinė 1'], notes: '', course: '3', groups: [], needs_assistance: false },
      { id: 'c4', teacher_id: 't1', title: 'Gaivinimas', session_date: otherDay, start_time: '13:00:00', end_time: '15:00:00', simulators: ['1', '2'], rooms: ['Simuliacinė 1'], notes: '', course: '4', groups: ['3'], needs_assistance: false },
      { id: 'c5', teacher_id: 't2', title: '', session_date: days.today, start_time: '11:00:00', end_time: '12:00:00', simulators: ['3'], rooms: ['Simuliacinė 2'], notes: '', course: '', groups: [], needs_assistance: false },
    ],
    event_codes: [
      { id: 'e1', event_name: 'Rezidentų mokymai', university: UNIVERSITY, allowed_simulators: ['2'], rooms: ['Debriefing'], starts_at: instant(days.closed, '13:00'), ends_at: instant(days.closed, '16:00'), teacher_ids: ['t3'], created_at: instant(days.today, '08:00') },
      { id: 'e2', event_name: 'Atvirų durų diena', university: UNIVERSITY, allowed_simulators: [], rooms: ['Simuliacinė 2'], starts_at: instant(otherDay, '10:00'), ends_at: instant(otherDay, '14:00'), teacher_ids: [], created_at: instant(days.today, '08:00') },
    ],
  };

  let nextId = 1;

  // The closed day a window touches (00:00 to 24:00 local), or null; like the trigger of 053.
  const closedDayTouched = (startsAt, endsAt) => {
    const start = Date.parse(startsAt);
    const end = Date.parse(endsAt);
    const hits = [...closed.keys()].sort().filter((day) => {
      const dayStart = dateOf(day).getTime();
      const dayEnd = dateOf(addDays(day, 1)).getTime();
      return start < dayEnd && end > dayStart;
    });
    return hits[0] ?? null;
  };

  const refusal = (day) => {
    const reason = closed.get(day);
    return pgError(
      'P0001',
      `RESOURCE_BUSY: Centras ${day} uždarytas${reason ? ` (${reason})` : ''}. Tą dieną rezervuoti negalima.`,
      { hint: 'day_closed', details: day }
    );
  };

  const bookingsOn = (day) => {
    const dayStart = dateOf(day).getTime();
    const dayEnd = dateOf(addDays(day, 1)).getTime();
    const classes = db.teacher_schedules.filter((s) => s.session_date === day).length;
    const events = db.event_codes.filter(
      (e) => e.starts_at && Date.parse(e.starts_at) < dayEnd && Date.parse(e.ends_at) > dayStart
    ).length;
    return classes + events;
  };

  // A chainable stand-in for supabase-js's query builder: filters, order, insert, update,
  // delete, single / maybeSingle, awaited like the real one.
  const from = (table) => {
    const filters = [];
    let op = 'select';
    let payload = null;
    let order = null;
    let one = null; // null | 'single' | 'maybe'

    const run = () => {
      const rows = db[table] || [];
      const match = (row) => filters.every((f) => f(row));
      let data;
      if (op === 'insert') {
        const row = { id: `new-${nextId++}`, created_at: new Date().toISOString(), ...payload[0] };
        if (table === 'event_codes' && row.starts_at) {
          const hit = closedDayTouched(row.starts_at, row.ends_at);
          if (hit) return { data: null, error: refusal(hit) };
        }
        rows.push(row);
        data = [row];
      } else if (op === 'update') {
        const targets = rows.filter(match);
        for (const row of targets) {
          const timeChanged = 'starts_at' in payload && (payload.starts_at !== row.starts_at || payload.ends_at !== row.ends_at);
          if (table === 'event_codes' && timeChanged && payload.starts_at) {
            const hit = closedDayTouched(payload.starts_at, payload.ends_at);
            if (hit) return { data: null, error: refusal(hit) };
          }
        }
        targets.forEach((row) => Object.assign(row, payload));
        data = targets;
      } else if (op === 'delete') {
        db[table] = rows.filter((row) => !match(row));
        return { data: null, error: null };
      } else {
        data = rows.filter(match);
        if (order) {
          const { column, ascending } = order;
          data = [...data].sort((a, b) => {
            const x = comparable(a[column]);
            const y = comparable(b[column]);
            return (x > y ? 1 : x < y ? -1 : 0) * (ascending ? 1 : -1);
          });
        }
      }
      data = data.map((row) => ({ ...row }));
      if (one === 'single') {
        return data.length === 1
          ? { data: data[0], error: null }
          : { data: null, error: pgError('PGRST116', 'JSON object requested, multiple (or no) rows returned') };
      }
      if (one === 'maybe') return { data: data[0] ?? null, error: null };
      return { data, error: null };
    };

    const builder = {
      select() { return builder; },
      insert(rows) { op = 'insert'; payload = rows; return builder; },
      update(patch) { op = 'update'; payload = patch; return builder; },
      delete() { op = 'delete'; return builder; },
      eq(column, value) { filters.push((r) => r[column] === value); return builder; },
      in(column, values) { filters.push((r) => values.includes(r[column])); return builder; },
      is(column, value) { filters.push((r) => (r[column] ?? null) === value); return builder; },
      gte(column, value) { filters.push((r) => r[column] != null && comparable(r[column]) >= comparable(value)); return builder; },
      lte(column, value) { filters.push((r) => r[column] != null && comparable(r[column]) <= comparable(value)); return builder; },
      gt(column, value) { filters.push((r) => r[column] != null && comparable(r[column]) > comparable(value)); return builder; },
      lt(column, value) { filters.push((r) => r[column] != null && comparable(r[column]) < comparable(value)); return builder; },
      order(column, options = {}) { order = { column, ascending: options.ascending !== false }; return builder; },
      single() { one = 'single'; return builder; },
      maybeSingle() { one = 'maybe'; return builder; },
      then(resolve, reject) {
        return wait().then(run).then(resolve, reject);
      },
    };
    return builder;
  };

  const rpcs = {
    booking_counts: () => ({ data: [{ kind: 'class', id: 'c5', attendees: 4 }], error: null }),
    resource_availability: () => ({ data: [], error: null }),
    booking_roster: () => ({ data: { attendees: [] }, error: null }),
    feedback_summary: () => ({ data: { responses: 0, questions: [], comments: [] }, error: null }),

    closed_days: ({ p_from = null, p_to = null } = {}) => {
      if (scenario === 'list-error') return { data: null, error: networkError() };
      if (scenario === 'check-fails' && p_from && p_to && Date.parse(p_to) - Date.parse(p_from) < 6 * 86400000) {
        return { data: null, error: networkError() };
      }
      const data = [...closed]
        .filter(([day]) => (!p_from || day >= p_from) && (!p_to || day <= p_to))
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, reason]) => ({ day, reason }));
      return { data, error: null };
    },

    close_day: ({ p_day, p_reason = null }) => {
      if (scenario === 'write-fails') return { data: null, error: networkError() };
      const reason = typeof p_reason === 'string' ? p_reason.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
      if (/^denied$/i.test(reason)) return { data: null, error: pgError('42501', 'not_allowed') };
      if (!p_day) return { data: null, error: pgError('22023', 'invalid_day') };
      if (/^past$/i.test(reason) || p_day < localDayKey(new Date())) {
        return { data: null, error: pgError('22023', 'day_in_past') };
      }
      closed.set(p_day, reason || null);
      return { data: { day: p_day, reason: reason || null, bookings: bookingsOn(p_day) }, error: null };
    },

    reopen_day: ({ p_day }) => {
      if (scenario === 'write-fails') return { data: null, error: networkError() };
      return { data: closed.delete(p_day), error: null };
    },
  };

  return {
    auth: {
      async getUser() {
        await wait();
        return { data: { user: USER }, error: null };
      },
    },
    from,
    async rpc(name, args) {
      await wait();
      const handler = rpcs[name];
      if (!handler) return { data: null, error: pgError('PGRST202', `demo: no function ${name}`) };
      return handler(args || {});
    },
  };
}
