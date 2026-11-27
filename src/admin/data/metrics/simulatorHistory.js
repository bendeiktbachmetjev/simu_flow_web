// Where a simulator was last booked, and its history (spec room-attendance.md §11). A fact about
// the plan: the calendar says which rooms a session booked, not in which of them a simulator
// stood, and no tag sits on the device. "Last used" (people really checked in) is computed apart.
//   sessions of a simulator = classes and events that list its number and have started (start at
//     or before ds.nowMs), plus sessions that no longer exist but have check-ins whose stored
//     simulators list it (name and rooms from the check-ins' snapshot); future bookings are never
//     shown. With a period, only sessions that start in it; without one (the Simulators page's
//     "Where the simulators are" card), every started session of the loaded history
//   last booked in = the rooms of the latest of them (latest start; tie: later end, then the
//     larger id); several rooms: all of them; none: []
//   booked by = a class: its teacher's short name; an event: "Centre admin", plus its leaders;
//     a session known only from its check-ins: null
//   checked in = check-ins at the session, all roles (0 = none)
// No student, resident or guest name is ever read here.
//   running = the session has started and not ended yet (start <= now < end)
// → { [simulatorId]: { last: { key, rooms, startMs, endMs, running } | null, sessions: [newest first] } } for every
//   current simulator (numbers that match none are left out, as everywhere on the page).
import { bookingKey, makeRoomResolver } from '../clean/attendance.js';
import { inPeriod } from './shared.js';
import { makeSessionNamer } from './sessionNames.js';

export const CENTRE_ADMIN = 'Centre admin';

// Newest first: later start, then later end, then the larger key.
const newestFirst = (a, b) => b.startMs - a.startMs || b.endMs - a.endMs || (a.key < b.key ? 1 : a.key > b.key ? -1 : 0);

export const computeSimulatorHistory = (ds, ref, period = null) => {
  const nowMs = ds?.nowMs;
  const resolveRoom = makeRoomResolver(ref?.roomByName);
  const roomsOf = (names) => {
    const seen = new Set();
    (names || []).forEach((name) => {
      const room = resolveRoom(name);
      if (room) seen.add(room.name);
    });
    return [...seen];
  };
  const nameOf = makeSessionNamer(ds);

  // Check-ins per session (all roles), and the snapshot of sessions that are gone.
  const checkIns = new Map();
  const snapshots = new Map();
  (ds?.attendance || []).forEach((item) => {
    checkIns.set(item.key, (checkIns.get(item.key) || 0) + 1);
    if (!snapshots.has(item.key)) snapshots.set(item.key, item);
    else if (!snapshots.get(item.key).title && item.title) snapshots.set(item.key, item);
  });
  const storedTitle = (key) => snapshots.get(key)?.title || null;
  const detailsTitle = (key) => ds?.feedbackDetails?.bookings?.get?.(key)?.title || null;

  const sessions = [];
  const live = new Set();
  const add = (fields) => {
    if (!(fields.startMs <= nowMs) || (period && !inPeriod(fields.startMs, period))) return;
    sessions.push({
      ...fields,
      running: fields.endMs > nowMs,
      name: nameOf({ key: fields.key, kind: fields.kind, storedTitle: storedTitle(fields.key), detailsTitle: detailsTitle(fields.key) }),
      checkedIn: checkIns.get(fields.key) || 0,
    });
  };

  (ds?.classes || []).forEach((item) => {
    const key = bookingKey('class', item.id);
    live.add(key);
    add({
      key, kind: 'class', sourceId: item.id, startMs: item.startMs, endMs: item.endMs,
      simNumbers: item.simNumbers, rooms: roomsOf(item.roomNames), bookedBy: item.teacherShort || null,
    });
  });
  (ds?.events || []).forEach((event) => {
    const key = bookingKey('event', event.id);
    live.add(key);
    const leaders = (event.teacherIds || []).map((id) => ref?.teacherById?.get(id)?.shortName).filter(Boolean);
    add({
      key, kind: 'event', sourceId: event.id, startMs: event.startMs, endMs: event.endMs,
      simNumbers: event.simNumbers, rooms: roomsOf(event.roomNames),
      bookedBy: leaders.length > 0 ? `${CENTRE_ADMIN}, led by ${leaders.join(', ')}` : CENTRE_ADMIN,
    });
  });
  snapshots.forEach((item, key) => {
    if (live.has(key)) return;
    add({
      key, kind: item.kind, sourceId: item.sourceId, startMs: item.startMs, endMs: item.endMs,
      simNumbers: item.simNumbers, rooms: (item.bookingRooms || []).map((room) => room.name), bookedBy: null,
    });
  });
  sessions.sort(newestFirst);

  const history = {};
  (ref?.simulators || []).forEach((simulator) => {
    const own = sessions
      .filter((item) => item.simNumbers.includes(simulator.number))
      .map(({ simNumbers, ...item }) => item);
    history[simulator.id] = {
      last:
        own.length > 0
          ? { key: own[0].key, rooms: own[0].rooms, startMs: own[0].startMs, endMs: own[0].endMs, running: own[0].running }
          : null,
      sessions: own,
    };
  });
  return history;
};
