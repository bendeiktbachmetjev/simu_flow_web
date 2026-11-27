// Where a simulator was last, and its history (spec room-attendance.md §11).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDataset } from '../buildDataset.js';
import { resolvePeriod } from '../period.js';
import { computeSimulatorHistory } from '../metrics/simulatorHistory.js';
import { buildEvents } from '../clean/bookings.js';
import {
  makeRef, makeRaw, schedule, eventCode, attendanceRow, localMs, ALL_DAYS,
} from './fixtures.mjs';

const ref = makeRef(); // simulators 2, 3, 4, X1; rooms A2-06, A2-19, C2-04; teachers t1, t2
const NOW = localMs('2026-06-20 12:00');
const june = resolvePeriod('custom', NOW, { ...ALL_DAYS, custom: { from: '2026-06-01', to: '2026-06-30' } });
const build = (fields) => buildDataset(makeRaw(fields), ref, NOW, ALL_DAYS);
const ids = Object.fromEntries(ref.simulators.map((s) => [s.number, s.id]));

const scenario = () => ({
  schedules: [
    // Mon 15 Jun 10–12, two rooms, simulators 2 + 3, teacher t1.
    schedule({ id: 'class-a', simulators: ['2', '3'], rooms: ['A2-06', 'A2-19'] }),
    // Wed 17 Jun, simulator 3, no room.
    schedule({ id: 'class-c', session_date: '2026-06-17', simulators: ['3'], rooms: [] }),
    // Fri 19 Jun 10–11 on X1; ties with an event that starts at the same time but ends later.
    schedule({ id: 'class-t1', session_date: '2026-06-19', end_time: '11:00:00', simulators: ['X1'], rooms: ['A2-06'] }),
    // Next week: not started → never shown.
    schedule({ id: 'class-future', session_date: '2026-06-22', simulators: ['2'], rooms: ['A2-06'] }),
    // July: another period.
    schedule({ id: 'class-july', session_date: '2026-07-01', simulators: ['2'], rooms: ['A2-19'] }),
    // A simulator that no longer exists: no history for it.
    schedule({ id: 'class-removed', session_date: '2026-06-18', simulators: ['7'], rooms: ['A2-06'] }),
  ],
  events: [
    // Tue 16 Jun, simulator 2, a room name with a stray space, two leaders (one unknown).
    eventCode({ id: 'ev-b', starts: '2026-06-16 09:00', ends: '2026-06-16 12:00', allowed_simulators: ['2'], rooms: [' C2-04'], teacher_ids: ['t2', 'gone'] }),
    eventCode({ id: 'ev-t2', event_name: 'Tie event', starts: '2026-06-19 10:00', ends: '2026-06-19 12:00', allowed_simulators: ['X1'], rooms: ['C2-04'] }),
  ],
  attendance: [
    attendanceRow('s1', { id: 'a1', source_id: 'class-a' }),
    attendanceRow('t1', { id: 'a2', source_id: 'class-a', person_role: 'teacher' }),
    attendanceRow('s2', { id: 'c1', source_id: 'class-c', simulators: ['3'], rooms: [], room_name: null, starts: '2026-06-17 10:00', ends: '2026-06-17 12:00' }),
    // A lesson that was deleted: only its check-ins tell about it.
    attendanceRow('s3', { id: 'd1', source_id: 'class-deleted', title: 'Old lesson', simulators: ['4'], rooms: ['A2-19'], room_name: 'A2-19', starts: '2026-06-18 10:00', ends: '2026-06-18 11:00' }),
  ],
});

const line = (item) => [item.key, item.name, item.kind, item.rooms, item.bookedBy, item.checkedIn];

test('history: started classes and events that list the simulator, newest first, with room, booked by and check-ins', () => {
  const history = computeSimulatorHistory(build(scenario()), ref, june);
  assert.deepEqual(history[ids['2']].sessions.map(line), [
    ['event:ev-b', 'Airway workshop', 'event', ['C2-04'], 'Centre admin, led by J. Kazlauskas', 0],
    ['class:class-a', 'Year 3 class', 'class', ['A2-06', 'A2-19'], 'V. Petrauskienė', 2],
  ]);
  assert.deepEqual(history[ids['3']].sessions.map(line), [
    ['class:class-c', 'Year 3 class', 'class', [], 'V. Petrauskienė', 1],
    ['class:class-a', 'Year 3 class', 'class', ['A2-06', 'A2-19'], 'V. Petrauskienė', 2],
  ]);
  const first = history[ids['2']].sessions[0];
  assert.deepEqual([first.startMs, first.endMs], [localMs('2026-06-16 09:00'), localMs('2026-06-16 12:00')]);
});

test('a deleted session is known from its check-ins: name and rooms from their snapshot, booked by "—"', () => {
  const history = computeSimulatorHistory(build(scenario()), ref, june);
  assert.deepEqual(history[ids['4']].sessions.map(line), [
    ['class:class-deleted', 'Old lesson', 'class', ['A2-19'], null, 1],
  ]);
  assert.deepEqual(history[ids['4']].last, {
    key: 'class:class-deleted', rooms: ['A2-19'], startMs: localMs('2026-06-18 10:00'), endMs: localMs('2026-06-18 11:00'), running: false,
  });
});

test('last booked in: the latest started session of the period (tie: later end, then id); all its rooms; [] for none', () => {
  const history = computeSimulatorHistory(build(scenario()), ref, june);
  const last = (id) => (({ key, rooms, startMs }) => ({ key, rooms, startMs }))(history[id].last);
  assert.deepEqual(last(ids['2']), { key: 'event:ev-b', rooms: ['C2-04'], startMs: localMs('2026-06-16 09:00') });
  assert.deepEqual(last(ids['3']), { key: 'class:class-c', rooms: [], startMs: localMs('2026-06-17 10:00') });
  // Same start on X1: the event ends later, so it is the last one.
  assert.deepEqual(last(ids.X1), { key: 'event:ev-t2', rooms: ['C2-04'], startMs: localMs('2026-06-19 10:00') });
  assert.deepEqual(history[ids.X1].sessions.map((item) => item.key), ['event:ev-t2', 'class:class-t1']);

  // Same start and end: the larger id wins, so the answer never depends on input order.
  const twins = computeSimulatorHistory(build({
    schedules: [
      schedule({ id: 'b-id', simulators: ['4'], rooms: ['A2-19'] }),
      schedule({ id: 'a-id', simulators: ['4'], rooms: ['A2-06'] }),
    ],
  }), ref, june);
  assert.deepEqual(twins[ids['4']].last.rooms, ['A2-19']);
});

test('no session in the period: no last room and an empty history; removed simulators get none', () => {
  const july = resolvePeriod('custom', NOW, { ...ALL_DAYS, custom: { from: '2026-07-01', to: '2026-07-31' } });
  const history = computeSimulatorHistory(build(scenario()), ref, july);
  // class-july has not started yet ("now" is 20 Jun): nothing to show.
  assert.deepEqual(history[ids['2']], { last: null, sessions: [] });
  assert.deepEqual(Object.keys(computeSimulatorHistory(build(scenario()), ref, june)).sort(), Object.values(ids).sort());
});

test('no period (the "Where the simulators are" card): every started session of the loaded history; running = now inside it', () => {
  const ds = build({
    schedules: [
      schedule({ id: 'may', session_date: '2026-05-20', simulators: ['2'], rooms: ['A2-06'] }),
      // Sat 20 Jun 11:00–13:00 and "now" is 12:00: running.
      schedule({ id: 'running', session_date: '2026-06-20', start_time: '11:00:00', end_time: '13:00:00', simulators: ['3'], rooms: ['A2-19'] }),
      schedule({ id: 'later-today', session_date: '2026-06-20', start_time: '14:00:00', end_time: '15:00:00', simulators: ['3'], rooms: ['C2-04'] }),
    ],
  });
  const all = computeSimulatorHistory(ds, ref);
  assert.deepEqual(all[ids['2']].sessions.map((item) => item.key), ['class:may'], 'May counts without a period');
  assert.deepEqual(computeSimulatorHistory(ds, ref, june)[ids['2']], { last: null, sessions: [] }, 'but not in June');
  assert.deepEqual(all[ids['3']].last, {
    key: 'class:running', rooms: ['A2-19'], startMs: localMs('2026-06-20 11:00'), endMs: localMs('2026-06-20 13:00'), running: true,
  });
  assert.equal(all[ids['2']].last.running, false);
  assert.deepEqual(all[ids['4']], { last: null, sessions: [] }, 'never booked');
});

test('buildEvents keeps the event leaders', () => {
  const [event] = buildEvents([eventCode({ id: 'e1', teacher_ids: ['t1', 't2', null] })]);
  assert.deepEqual(event.teacherIds, ['t1', 't2']);
});
