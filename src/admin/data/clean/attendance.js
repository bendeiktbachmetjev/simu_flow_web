// attendance rows (room check-ins, migration 046) → cleaned attendance, the visits they stand
// for, and the simulator use they credit.
// The new model in one sentence: an event or a lesson books rooms for a time window and
// attaches simulators; whoever checks in at one of those rooms in that window is present at the
// booking and is credited with its simulators and its scheduled length. Nothing is measured on a
// device any more, so there are no tap-outs to guess and no sessions to cut.
// Each row is a self-contained snapshot (title, times, rooms, simulators): it survives the
// deletion of the booking and of the person's account.
import { ATTENDANCE_MAX_MIN, ROLE_ORDER } from '../constants.js';
import { dayKeyOf, monthKeyOf, toMs } from '../period.js';
import { msToSegments } from '../intervals.js';
import { compareIds, round1 } from './visits.js';

const MIN_MS = 60000;
const KINDS = new Set(['class', 'event']);

export const bookingKey = (kind, sourceId) => `${kind}:${sourceId}`;

const textList = (value) => {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  value.forEach((entry) => {
    if (entry === null || entry === undefined) return;
    const text = String(entry);
    if (text) seen.add(text);
  });
  return [...seen];
};

// Room names as the rest of the pipeline matches them: a listed room by its exact name, else by
// its trimmed name; a name that matches no current room is "unlisted" (kept, trimmed), like an
// old booking room. → (rawName) => { name, listed } | null (blank).
export const makeRoomResolver = (roomByName) => {
  const byTrimmed = new Map();
  (roomByName ? [...roomByName.keys()] : []).forEach((name) => {
    const key = name.trim();
    if (key && !byTrimmed.has(key)) byTrimmed.set(key, name);
  });
  return (raw) => {
    if (typeof raw !== 'string') return null;
    if (roomByName?.has(raw)) return { name: raw, listed: true };
    const key = raw.trim();
    if (!key) return null;
    const known = byTrimmed.get(key);
    return known ? { name: known, listed: true } : { name: key, listed: false };
  };
};

// The booking's rooms (resolved, no repeats) and the room a row is counted for: the room tapped;
// with no room recorded (a manual entry), the booking's room when it has exactly one, else null
// ("room not recorded").
export const resolveRooms = (row, resolveRoom) => {
  const seen = new Set();
  const bookingRooms = [];
  (Array.isArray(row.rooms) ? row.rooms : []).forEach((name) => {
    const room = resolveRoom(name);
    if (room && !seen.has(room.name)) {
      seen.add(room.name);
      bookingRooms.push(room);
    }
  });
  const tapped = resolveRoom(row.room_name);
  return { bookingRooms, room: tapped || (bookingRooms.length === 1 ? bookingRooms[0] : null) };
};

const emptyByRole = () => Object.fromEntries(ROLE_ORDER.map((role) => [role, 0]));

// The role tables decide (a student stays a student); a deleted account keeps the role it had
// when it checked in. Anything else is not a role we count.
export const attendanceRole = (row, roleByUserId) => {
  const known = roleByUserId?.get(row.user_id);
  if (known) return known;
  return ROLE_ORDER.includes(row.person_role) ? row.person_role : null;
};

/**
 * rows: [{ id, user_id, person_role, source_kind, source_id, title, starts_at, ends_at, rooms,
 *          simulators, room_name, checked_in_at, method }] (already scoped to the university).
 * → { items, byBooking, stats }
 *   item: one row, its credited window [startMs, creditEndMs) = the booking start plus its
 *         scheduled length, capped at ATTENDANCE_MAX_MIN; `room` = the room it counts for
 *         (see resolveRooms), `bookingRooms` = the booking's rooms.
 *   byBooking: Map bookingKey → { kind, sourceId, title, startMs, endMs, creditEndMs, attendees,
 *         byRole, simNumbers, perSimulator: Map number → rows credited with it }.
 */
export const cleanAttendance = (rows, { roleByUserId = null, roomByName = null } = {}) => {
  const stats = { raw: 0, invalid: 0, capped: 0, manual: 0 };
  const resolveRoom = makeRoomResolver(roomByName);
  const items = [];
  const seen = new Set();

  (rows || []).forEach((row) => {
    stats.raw += 1;
    if (!row || row.user_id == null || !KINDS.has(row.source_kind) || row.source_id == null) {
      stats.invalid += 1;
      return;
    }
    const startMs = toMs(row.starts_at);
    const endMs = toMs(row.ends_at);
    const role = attendanceRole(row, roleByUserId);
    // The database keeps one row per person and booking; a repeat here would be a paging glitch.
    const unique = `${row.user_id}|${bookingKey(row.source_kind, row.source_id)}`;
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || !role || seen.has(unique)) {
      stats.invalid += 1;
      return;
    }
    seen.add(unique);
    const rawMin = (endMs - startMs) / MIN_MS;
    const capped = rawMin > ATTENDANCE_MAX_MIN;
    const creditMin = Math.min(rawMin, ATTENDANCE_MAX_MIN);
    if (capped) stats.capped += 1;
    if (row.method === 'manual') stats.manual += 1;
    const checkedInMs = toMs(row.checked_in_at);
    const { bookingRooms, room } = resolveRooms(row, resolveRoom);
    items.push({
      id: row.id,
      userId: row.user_id,
      role,
      // The role stored at check-in (the database asks students, residents and guests for
      // feedback by it); `role` above is the one the statistics count with.
      personRole: ROLE_ORDER.includes(row.person_role) ? row.person_role : null,
      kind: row.source_kind,
      sourceId: row.source_id,
      key: bookingKey(row.source_kind, row.source_id),
      title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : null,
      startMs,
      endMs,
      creditEndMs: startMs + creditMin * MIN_MS,
      durationMin: round1(creditMin),
      capped,
      simNumbers: textList(row.simulators),
      rooms: textList(row.rooms),
      roomName: typeof row.room_name === 'string' ? row.room_name : null,
      // { name, listed } of the room this check-in counts for; null = room not recorded.
      room,
      bookingRooms,
      checkedInMs: Number.isFinite(checkedInMs) ? checkedInMs : null,
      method: row.method === 'manual' ? 'manual' : 'nfc',
      dayKey: dayKeyOf(startMs),
      monthKey: monthKeyOf(startMs),
    });
  });
  items.sort((a, b) => a.startMs - b.startMs || compareIds(a.id, b.id));

  const byBooking = new Map();
  items.forEach((item) => {
    let booking = byBooking.get(item.key);
    if (!booking) {
      booking = {
        kind: item.kind,
        sourceId: item.sourceId,
        title: item.title,
        startMs: item.startMs,
        endMs: item.endMs,
        creditEndMs: item.creditEndMs,
        attendees: 0,
        byRole: emptyByRole(),
        simNumbers: [],
        perSimulator: new Map(),
      };
      byBooking.set(item.key, booking);
    }
    booking.attendees += 1;
    booking.byRole[item.role] += 1;
    item.simNumbers.forEach((number) => {
      if (!booking.perSimulator.has(number)) {
        booking.perSimulator.set(number, 0);
        booking.simNumbers.push(number);
      }
      booking.perSimulator.set(number, booking.perSimulator.get(number) + 1);
    });
  });

  return { items, byBooking, stats };
};

// One visit per attendance row, in the shape cleanVisits gives, so every visitor and student
// metric reads old entrance taps and new check-ins the same way.
export const attendanceVisits = (items) =>
  (items || []).map((item) => ({
    id: item.id,
    userId: item.userId,
    role: item.role,
    entryMs: item.startMs,
    endMs: item.creditEndMs,
    durationMin: item.durationMin,
    closeKind: 'booking',
    imputed: false,
    capped: item.capped,
    rawCount: 1,
    dayKey: item.dayKey,
    monthKey: item.monthKey,
    source: 'attendance',
  }));

// Simulator use from attended bookings: one item per (booking with at least one attendee,
// credited simulator). Its time is the booking's credited window; `people` = the attendance rows
// credited with that simulator (person-sessions); `personMinutes` = people × that window. Numbers that match no current simulator are
// counted in `unknownSimRefs` and left out, like sessions of foreign simulators.
export const buildSimUse = (byBooking, ref) => {
  const simUse = [];
  let unknownSimRefs = 0;
  (byBooking ? [...byBooking.values()] : []).forEach((booking) => {
    booking.simNumbers.forEach((number) => {
      const simulator = ref?.simulatorByNumber?.get(number);
      if (!simulator) {
        unknownSimRefs += 1;
        return;
      }
      simUse.push({
        id: `${bookingKey(booking.kind, booking.sourceId)}:${number}`,
        kind: booking.kind,
        sourceId: booking.sourceId,
        simulatorId: simulator.id,
        simNumber: number,
        startMs: booking.startMs,
        endMs: booking.creditEndMs,
        durationMin: round1((booking.creditEndMs - booking.startMs) / MIN_MS),
        people: booking.perSimulator.get(number) || 0,
        // Person-hours (spec §9.10): every person credited with this simulator, the booking's
        // credited length each — 1 h with 3 people = 3 person-hours (but 1 device hour).
        personMinutes: (booking.perSimulator.get(number) || 0) * ((booking.creditEndMs - booking.startMs) / MIN_MS),
        dayKey: dayKeyOf(booking.startMs),
        segments: msToSegments(booking.startMs, booking.creditEndMs),
      });
    });
  });
  simUse.sort((a, b) => a.startMs - b.startMs || compareIds(a.id, b.id));
  return { simUse, unknownSimRefs };
};
