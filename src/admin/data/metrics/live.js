// "Right now": who is inside, which simulators are in use, what the calendar reserves at this
// minute and what is planned for today. Independent of the period.
//   inside  = people checked in to a booking that has not ended yet, plus (older app versions)
//             people who tapped in at the entrance today and have not tapped out
//   booked  = a booking (class or event) covers this minute
//   in use  = a running booking that lists the simulator / room has at least one check-in
//             (simulators also: an open NFC session of an older app version); in use by a
//             booking is booked as well
//   free    = not booked (an old NFC session alone shows "in use" on a simulator nobody booked)
//   rooms: per room in use, the people checked in there (by the room tapped; a manual entry
//          counts for the booking's only room)
//   rawLive = { nowMs, centerSessionsToday, openSimSessions, attendanceNow, busyNow } — see loadLive.js
//   ds      = the cleaned dataset (today's classes and events come from it); may be null
// Labels never carry a teacher's name: a class reads "Year 3 class", an event its title.
import { SIM_MAX_MIN, VISIT_MAX_MIN, ROLE_ORDER } from '../constants.js';
import { dayKeyOf, toMs } from '../period.js';
import { COURSE_ORDER } from '../normalize.js';
import { wallMinuteOf } from './shared.js';
import { attendanceRole, makeRoomResolver, resolveRooms } from '../clean/attendance.js';

const MIN_MS = 60000;

// A row nobody closed counts as running only while that is plausible — the same limits the
// history uses before it treats a session as "forgot to tap out".
const stillOpen = (startMs, nowMs, maxMin) =>
  Number.isFinite(startMs) && startMs <= nowMs + MIN_MS && nowMs - startMs <= maxMin * MIN_MS;

// Reservations that cover this minute, per resource key: the latest end and its kind.
const busyByKey = (rows, resourceType, nowMs) => {
  const busy = new Map();
  (rows || []).forEach((row) => {
    if (!row || row.resource_type !== resourceType) return;
    const fromMs = toMs(row.busy_from);
    const untilMs = toMs(row.busy_until);
    if (!Number.isFinite(fromMs) || !Number.isFinite(untilMs)) return;
    if (fromMs >= nowMs + MIN_MS || untilMs <= nowMs) return;
    const key = String(row.resource_key);
    const known = busy.get(key);
    if (!known || untilMs > known.untilMs) {
      busy.set(key, { untilMs, kind: row.source === 'event' ? 'event' : 'class' });
    }
  });
  return busy;
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// One booking reads by its own label; several at once read as a count ("2 classes and 1 event").
const labelOf = (items) => {
  if (items.length === 1) return items[0].label;
  const classes = items.filter((item) => item.kind === 'class').length;
  const events = items.length - classes;
  return [
    classes > 0 ? plural(classes, 'class', 'classes') : null,
    events > 0 ? plural(events, 'event', 'events') : null,
  ]
    .filter(Boolean)
    .join(' and ');
};

const todayPlan = (ds, nowMs) => {
  const today = dayKeyOf(nowMs);
  const nowMin = wallMinuteOf(nowMs);
  const items = [];
  (ds?.classes || []).forEach((item) => {
    if (item.date !== today) return;
    items.push({
      kind: 'class',
      label: COURSE_ORDER.includes(item.course) ? `Year ${item.course} class` : 'Class',
      startMin: item.startMin,
      endMin: item.endMin,
    });
  });
  (ds?.events || []).forEach((event) => {
    const seg = (event.segments || []).find((part) => part.date === today);
    if (seg) items.push({ kind: 'event', label: event.title, startMin: seg.startMin, endMin: seg.endMin });
  });

  const running = items.filter((item) => item.startMin <= nowMin && item.endMin > nowMin);
  const later = items.filter((item) => item.startMin > nowMin);
  const nextStart = later.reduce((earliest, item) => Math.min(earliest, item.startMin), Infinity);
  const upNext = later.filter((item) => item.startMin === nextStart);

  return {
    classes: items.filter((item) => item.kind === 'class').length,
    events: items.filter((item) => item.kind === 'event').length,
    // Several bookings at once: "until" is when the last of them ends.
    now: running.length > 0
      ? { label: labelOf(running), untilMin: Math.max(...running.map((item) => item.endMin)) }
      : null,
    next: upNext.length > 0 ? { label: labelOf(upNext), startMin: nextStart } : null,
  };
};

export const computeLive = (rawLive, ref, nowMs, ds) => {
  // --- people inside: checked in to a booking that is still on, or tapped in with no tap-out ------
  const byRole = Object.fromEntries(ROLE_ORDER.map((role) => [role, 0]));
  const inside = new Set();
  // Running bookings with check-ins: simulator number / room name → { startMs, untilMs, kind }.
  const runningSims = new Map();
  const runningRooms = new Map();
  const peopleByRoom = new Map(); // room name → people checked in there
  const resolveRoom = makeRoomResolver(ref?.roomByName);
  const noteRunning = (map, key, startMs, endMs, kind) => {
    const known = map.get(key);
    if (!known) map.set(key, { startMs, untilMs: endMs, kind });
    else {
      if (startMs > known.startMs) known.startMs = startMs;
      if (endMs > known.untilMs) {
        known.untilMs = endMs;
        known.kind = kind;
      }
    }
  };
  (rawLive?.attendanceNow || []).forEach((row) => {
    if (!row) return;
    const startMs = toMs(row.starts_at);
    const endMs = toMs(row.ends_at);
    const checkedInMs = toMs(row.checked_in_at);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= nowMs) return;
    if (Number.isFinite(checkedInMs) && checkedInMs > nowMs + MIN_MS) return;
    const role = attendanceRole(row, ref?.roleByUserId);
    if (role && !inside.has(row.user_id)) {
      inside.add(row.user_id);
      byRole[role] += 1;
    }
    // Simulators and rooms are in use once the booking itself has started.
    if (startMs > nowMs) return;
    const kind = row.source_kind === 'event' ? 'event' : 'class';
    (Array.isArray(row.simulators) ? row.simulators : []).forEach((number) => {
      noteRunning(runningSims, String(number), startMs, endMs, kind);
    });
    const { bookingRooms, room } = resolveRooms(row, resolveRoom);
    bookingRooms.forEach((bookingRoom) => noteRunning(runningRooms, bookingRoom.name, startMs, endMs, kind));
    if (room) {
      if (!peopleByRoom.has(room.name)) peopleByRoom.set(room.name, new Set());
      peopleByRoom.get(room.name).add(row.user_id);
    }
  });
  (rawLive?.centerSessionsToday || []).forEach((row) => {
    if (!row || (row.exit_time !== null && row.exit_time !== undefined)) return;
    const role = ref?.roleByUserId?.get(row.user_id);
    if (!role || inside.has(row.user_id)) return;
    if (!stillOpen(toMs(row.entry_time), nowMs, VISIT_MAX_MIN)) return;
    inside.add(row.user_id);
    byRole[role] += 1;
  });

  // --- simulators: in use (check-ins, old NFC) and booked (calendar) -------------------------------
  const sinceBySimulator = new Map();
  (rawLive?.openSimSessions || []).forEach((row) => {
    if (!row || !ref?.simulatorById?.has(row.simulator_id)) return;
    const startMs = toMs(row.start_time);
    if (!stillOpen(startMs, nowMs, SIM_MAX_MIN)) return;
    const known = sinceBySimulator.get(row.simulator_id);
    if (known === undefined || startMs > known) sinceBySimulator.set(row.simulator_id, startMs);
  });
  runningSims.forEach(({ startMs }, number) => {
    const simulator = ref?.simulatorByNumber?.get(number);
    if (!simulator) return;
    const known = sinceBySimulator.get(simulator.id);
    if (known === undefined || startMs > known) sinceBySimulator.set(simulator.id, startMs);
  });
  // A running booking with check-ins is booked too, even when the calendar read missed it.
  const withRunning = (booked, running) => {
    running.forEach(({ untilMs, kind }, key) => {
      const known = booked.get(key);
      if (!known || untilMs > known.untilMs) booked.set(key, { untilMs, kind });
    });
    return booked;
  };
  const bookedSimulators = withRunning(busyByKey(rawLive?.busyNow, 'simulator', nowMs), runningSims);

  let inUse = 0;
  let bookedNow = 0;
  const items = (ref?.simulators || []).map((simulator) => {
    const sinceMs = sinceBySimulator.get(simulator.id) ?? null;
    const booking = bookedSimulators.get(simulator.number) || null;
    if (sinceMs !== null) inUse += 1;
    if (booking) bookedNow += 1;
    let state = 'free';
    if (sinceMs !== null) state = booking ? 'in_use_booked' : 'in_use';
    else if (booking) state = 'booked';
    return {
      id: simulator.id,
      number: simulator.number,
      label: simulator.label,
      state,
      sinceMs,
      bookedUntilMs: booking ? booking.untilMs : null,
    };
  });

  // --- rooms: booked from the calendar, in use from check-ins ----------------------------------
  const bookedRooms = withRunning(busyByKey(rawLive?.busyNow, 'room', nowMs), runningRooms);
  const busy = (ref?.rooms || [])
    .filter((room) => bookedRooms.has(room.name))
    .map((room) => ({
      name: room.name,
      ...bookedRooms.get(room.name),
      state: runningRooms.has(room.name) ? 'in_use' : 'booked',
      checkedIn: peopleByRoom.get(room.name)?.size ?? 0,
    }));
  const totalRooms = (ref?.rooms || []).length;
  const inUseRooms = busy.filter((room) => room.state === 'in_use').length;

  return {
    updatedAt: nowMs,
    inCenter: { total: inside.size, byRole },
    simulators: { total: items.length, inUse, bookedNow, items },
    rooms: { total: totalRooms, bookedNow: busy.length, inUseNow: inUseRooms, freeNow: totalRooms - busy.length, busy },
    today: todayPlan(ds, nowMs),
  };
};
