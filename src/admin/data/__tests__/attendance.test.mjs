// Room attendance (spec room-attendance.md §5): check-ins feed the same pipeline as the old
// NFC history. One test per new rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDataset } from '../buildDataset.js';
import { resolvePeriod } from '../period.js';
import { subtractSegments } from '../intervals.js';
import { allOrNothing, fetchSoft } from '../query.js';
import { computeVisitors } from '../metrics/visitors.js';
import { computeStudents } from '../metrics/students.js';
import { computeClasses } from '../metrics/classes.js';
import { computeSimulators } from '../metrics/simulators.js';
import { computeGuests } from '../metrics/guests.js';
import { computeRooms } from '../metrics/rooms.js';
import { computeLive } from '../metrics/live.js';
import { computeFeedback } from '../metrics/feedback.js';
import { computeOverview } from '../metrics/overview.js';
import { buildReference } from '../buildReference.js';
import { makeDemoLive, makeDemoRaw, makeDemoReferenceRows } from '../../dev/demoData.js';
import {
  makeRef, makeRaw, centerSession, simSession, schedule, eventCode, guestReg, attendanceRow,
  feedbackRating, localMs, localIso, ALL_DAYS,
} from './fixtures.mjs';

const ref = makeRef();
const NOW = localMs('2026-06-20 12:00'); // Saturday
const june = resolvePeriod('custom', NOW, { ...ALL_DAYS, custom: { from: '2026-06-01', to: '2026-06-30' } });
const week = resolvePeriod('custom', NOW, { ...ALL_DAYS, custom: { from: '2026-06-15', to: '2026-06-21' } });
const build = (fields) => buildDataset(makeRaw(fields), ref, NOW, ALL_DAYS);
const sum = (rows, key) => rows.reduce((total, row) => total + (row[key] ?? 0), 0);
const plainText = (value) => value.replace(/ /g, ' ');

// Pinned class: Mon 15 Jun 10:00–12:00, room A2-06, simulators 2 and 3.
const pinnedClass = (fields = {}) => schedule({ id: 'class-1', rooms: ['A2-06'], ...fields });
const longEvent = () =>
  eventCode({ id: 'ev-long', starts: '2026-06-16 09:00', ends: '2026-06-17 15:00', allowed_simulators: ['4'] });

test('a visit = one check-in; hours = booking length capped at 8 h; role from the role tables, else person_role', () => {
  const ds = build({
    schedules: [pinnedClass()],
    events: [longEvent()],
    attendance: [
      attendanceRow('s1', { id: 'a1' }),
      attendanceRow('s2', { id: 'a2' }),
      attendanceRow('t1', { id: 'a3', person_role: 'teacher', method: 'manual' }),
      attendanceRow('gone-user', { id: 'a4', person_role: 'resident' }), // account deleted since
      attendanceRow('s3', {
        id: 'a5', source_kind: 'event', source_id: 'ev-long', simulators: ['4'],
        starts: '2026-06-16 09:00', ends: '2026-06-17 15:00', // 30 h
      }),
      attendanceRow('x', { id: 'a6', source_kind: 'room' }), // not a booking kind
      attendanceRow('stranger', { id: 'a7', person_role: 'boss' }), // no known role
    ],
  });

  assert.deepEqual(ds.quality.attendance, { raw: 7, invalid: 2, capped: 1, manual: 1, unknownSimRefs: 0 });
  assert.deepEqual(
    ds.visits.map((v) => [v.id, v.userId, v.role, v.durationMin, v.capped, v.source]),
    [
      ['a1', 's1', 'student', 120, false, 'attendance'],
      ['a2', 's2', 'student', 120, false, 'attendance'],
      ['a3', 't1', 'teacher', 120, false, 'attendance'],
      ['a4', 'gone-user', 'resident', 120, false, 'attendance'],
      ['a5', 's3', 'student', 480, true, 'attendance'],
    ]
  );

  const visitors = computeVisitors(ds, ref, june);
  assert.equal(visitors.totals.visits, 5);
  assert.equal(visitors.totals.personHours, 16); // 4 × 2 h + 8 h (not 30 h)
  assert.deepEqual(
    visitors.byRole.filter((row) => row.visits > 0).map((row) => [row.role, row.visits, row.hours]),
    [['student', 3, 12], ['teacher', 1, 2], ['resident', 1, 2]]
  );
  assert.deepEqual(visitors.unattributed, { visits: 0, people: 0 }, 'a deleted account keeps its check-in');
  assert.ok(visitors.dataNotes.map(plainText).includes('1 visit lasted longer than 8 h; it is counted as 8 h.'));

  const students = computeStudents(ds, ref, june);
  assert.deepEqual([students.totals.visits, students.totals.uniqueStudents, students.totals.trainingHours], [3, 3, 12]);
});

test('on a day with a check-in, that person\'s entrance taps of the same day are not counted', () => {
  const ds = build({
    schedules: [pinnedClass()],
    centerSessions: [
      centerSession('s1', '2026-06-15 09:30', '2026-06-15 12:30', 'cs-same-day'), // replaced
      centerSession('s1', '2026-06-16 09:00', '2026-06-16 10:00', 'cs-next-day'), // kept
      centerSession('s5', '2026-06-15 09:00', '2026-06-15 10:00', 'cs-other'), // kept: no check-in
    ],
    attendance: [attendanceRow('s1', { id: 'a1' })],
  });
  assert.deepEqual(ds.visits.map((v) => v.id), ['cs-other', 'a1', 'cs-next-day']);
  assert.deepEqual(ds.quality.replacedTapMs, [localMs('2026-06-15 09:30')]);

  const visitors = computeVisitors(ds, ref, june);
  assert.equal(visitors.totals.visits, 3);
  assert.equal(visitors.totals.personHours, 4); // 1 h + 2 h (the booking) + 1 h
  assert.deepEqual(visitors.dataNotes.map(plainText), [
    '1 entrance visit of people who also checked in at a session that day is not counted again.',
  ]);
  // The old evidence still sees the entrance tap (it is not counted, but it happened).
  assert.equal(ds.classes[0].evidence.students, true);
});

test('simulator use = merged time of attended bookings; sessions = check-ins × their simulators', () => {
  const ds = build({
    schedules: [
      pinnedClass(), // 10–12, simulators 2 + 3
      schedule({ id: 'class-2', start_time: '11:00:00', end_time: '13:00:00', simulators: ['2'] }),
      schedule({ id: 'class-3', start_time: '14:00:00', end_time: '16:00:00', simulators: ['4'] }), // nobody came
    ],
    attendance: [
      attendanceRow('s1', { id: 'a1' }),
      attendanceRow('s2', { id: 'a2' }),
      attendanceRow('s3', { id: 'a3', source_id: 'class-2', simulators: ['2'], starts: '2026-06-15 11:00', ends: '2026-06-15 13:00' }),
      attendanceRow('s4', { id: 'a4', source_kind: 'event', source_id: 'ev-9', simulators: ['9'] }), // no such simulator
    ],
    // An old NFC session (older app) overlaps the class on simulator 3 for 30 min.
    simSessions: [simSession('sim-3', 's5', '2026-06-15 11:30', '2026-06-15 12:30', 'ss-old')],
  });
  assert.equal(ds.quality.attendance.unknownSimRefs, 1);
  assert.deepEqual(
    ds.simUse.map((item) => [item.id, item.simNumber, item.people, item.durationMin]),
    [['class:class-1:2', '2', 2, 120], ['class:class-1:3', '3', 2, 120], ['class:class-2:2', '2', 1, 120]]
  );

  const out = computeSimulators(ds, ref, week);
  const row = (number) => out.perSimulator.find((item) => item.number === number);
  // Simulator 2: 10–12 and 11–13 merged to 3 h (a group counts once; nothing is cut).
  assert.deepEqual([row('2').sessions, row('2').hours, row('2').hoursInOpen], [3, 3, 3]);
  // Simulator 3: booking 10–12 plus the old session 11:30–12:30, the shared 30 min once.
  assert.deepEqual([row('3').sessions, row('3').hours, row('3').hoursInOpen], [3, 2.5, 2.5]);
  // Simulator 4: booked but nobody checked in → no use.
  assert.deepEqual([row('4').sessions, row('4').hours, row('4').bookedHours], [0, 0, 2]);
  assert.deepEqual([out.totals.sessions, out.totals.hours, out.totals.activeSimulators], [6, 5.5, 2]);
  assert.equal(sum(out.series, 'sessions'), out.totals.sessions);
  assert.equal(Math.round(sum(out.series, 'hours') * 10) / 10, out.totals.hours);
});

test('held = at least one check-in; bookings without one keep the old evidence rules', () => {
  const ds = build({
    schedules: [
      pinnedClass({ simulators: [] }), // nothing to see on NFC, but s1 checked in
      schedule({ id: 'class-quiet', session_date: '2026-06-16', simulators: [] }),
      schedule({ id: 'class-old', session_date: '2026-06-17', simulators: ['4'] }), // NFC session only
      schedule({ id: 'class-soon', session_date: '2026-06-20', start_time: '12:20:00', end_time: '13:20:00' }),
    ],
    events: [
      eventCode({ id: 'ev-a', starts: '2026-06-18 09:00', ends: '2026-06-18 12:00' }),
      eventCode({ id: 'ev-b', starts: '2026-06-19 09:00', ends: '2026-06-19 12:00' }),
    ],
    simSessions: [simSession('sim-4', 's5', '2026-06-17 10:30', '2026-06-17 11:00')],
    attendance: [
      attendanceRow('s1', { id: 'a1', simulators: [] }),
      attendanceRow('s2', { id: 'a2', source_kind: 'event', source_id: 'ev-a', starts: '2026-06-18 09:00', ends: '2026-06-18 12:00' }),
      // Checked in early (the window opens 30 min before): the class has not started yet.
      attendanceRow('s3', { id: 'a3', source_id: 'class-soon', starts: '2026-06-20 12:20', ends: '2026-06-20 13:20', checkedIn: '2026-06-20 11:55' }),
    ],
  });
  const status = (list) => Object.fromEntries(list.map((item) => [item.id, [item.status, item.attendees]]));
  assert.deepEqual(status(ds.classes), {
    'class-1': ['held', 1],
    'class-quiet': ['no_activity', 0],
    'class-old': ['held', 0],
    'class-soon': ['upcoming', 1],
  });
  assert.deepEqual(status(ds.events), { 'ev-a': ['held', 1], 'ev-b': ['past', 0] });
  const held = ds.classes.find((item) => item.id === 'class-1');
  assert.deepEqual(held.evidence, { simulator: false, teacher: false, students: false, studentsOnSite: 0, attendees: 1 });
  assert.deepEqual(held.attendeesByRole, { student: 1, teacher: 0, resident: 0, guest: 0, admin: 0 });

  const classes = computeClasses(ds, ref, june);
  assert.deepEqual([classes.totals.held, classes.totals.noActivity, classes.totals.upcoming], [2, 1, 1]);
  assert.equal(classes.totals.guestEventsHeld, 1);
  assert.equal(classes.totals.avgStudentsOnSite, 1, 'checked-in students of the held class');
  assert.equal(classes.list.find((item) => item.id === 'class-1').attendees, 1);
});

test('website sign-ups are visitors of their own: one person each, no hours', () => {
  const ds = build({
    schedules: [pinnedClass()],
    attendance: [attendanceRow('s1', { id: 'a1' })],
    guests: [
      guestReg('Lithuania', 'VU', '2026-06-15 09:00', 'gr-1'),
      guestReg('Poland', 'Jagiellonian University', '2026-06-16 09:00', 'gr-2'),
    ],
  });
  const visitors = computeVisitors(ds, ref, june);
  assert.deepEqual(visitors.byRole.find((row) => row.role === 'webGuest'), {
    role: 'webGuest', label: 'Guests (website)', visits: 2, unique: 2, hours: null,
  });
  assert.deepEqual(
    [visitors.totals.visits, visitors.totals.uniqueVisitors, visitors.totals.personHours, visitors.totals.medianVisitMin],
    [3, 3, 2, 120]
  );
  assert.equal(sum(visitors.byRole, 'visits'), visitors.totals.visits);
  assert.equal(sum(visitors.byRole, 'unique'), visitors.totals.uniqueVisitors);
  assert.equal(sum(visitors.series, 'visits'), visitors.totals.visits);
  assert.equal(sum(visitors.byWeekday, 'visits'), visitors.totals.visits);
  assert.equal(computeSimulators(ds, ref, june).totals.sessions, 2, 'sign-ups never use a simulator');
});

test('events: attendees by role instead of "app guests"', () => {
  const ds = build({
    events: [eventCode({ id: 'ev-a', starts: '2026-06-18 09:00', ends: '2026-06-18 12:00' })],
    attendance: [
      ['s1', 'student'], ['new-guest', 'guest'], ['r1', 'resident'], ['t2', 'teacher'],
    ].map(([userId, role], i) => attendanceRow(userId, {
      id: `ea-${i}`, person_role: role, source_kind: 'event', source_id: 'ev-a',
      starts: '2026-06-18 09:00', ends: '2026-06-18 12:00', simulators: [],
    })),
  });
  const guests = computeGuests(ds, ref, june);
  assert.equal(guests.totals.eventAttendees, 4);
  assert.deepEqual(guests.totals.eventAttendeesByRole, { student: 1, teacher: 1, resident: 1, guest: 1, admin: 0 });
  assert.deepEqual(
    guests.events.map((row) => [row.id, row.status, row.attendees, row.attendeesByRole.guest]),
    [['ev-a', 'held', 4, 1]]
  );
  // A guest who registered without a code is not in the Reference: the check-in's role counts.
  assert.equal(computeVisitors(ds, ref, june).byRole.find((row) => row.role === 'guest').visits, 1);
});

test('right now: people checked in to bookings that are still on; simulators of running bookings', () => {
  const at = (time) => localIso(`2026-06-20 ${time}`);
  const row = (id, userId, role, starts, ends, simulators, checkedIn = starts) => ({
    id, user_id: userId, person_role: role, source_kind: 'class', source_id: `b-${id}`,
    starts_at: at(starts), ends_at: at(ends), simulators, checked_in_at: at(checkedIn),
  });
  const rawLive = {
    nowMs: NOW,
    centerSessionsToday: [
      centerSession('s1', '2026-06-20 09:00', null, 'tap-s1'), // also checked in: counted once
      centerSession('s4', '2026-06-20 10:00', null, 'tap-s4'), // older app: still inside
    ],
    openSimSessions: [],
    attendanceNow: [
      row('n1', 's1', 'student', '11:00', '13:00', ['2']),
      row('n2', 's2', 'student', '12:20', '13:20', ['3'], '11:55'), // early: inside, simulator not yet
      row('n3', 't1', 'teacher', '10:00', '11:30', ['4']), // ended
      row('n4', 'gone', 'guest', '11:00', '13:00', []),
    ],
    busyNow: [],
  };
  const live = computeLive(rawLive, ref, NOW, null);
  assert.deepEqual(live.inCenter, { total: 4, byRole: { student: 3, teacher: 0, resident: 0, guest: 1, admin: 0 } });
  assert.equal(live.simulators.inUse, 1);
  // A running booking with check-ins is booked as well as in use (spec §9.5), even though the
  // calendar read (busyNow) is empty here.
  assert.deepEqual(
    live.simulators.items.filter((item) => item.state !== 'free').map((item) => [item.number, item.state, item.sinceMs, item.bookedUntilMs]),
    [['2', 'in_use_booked', localMs('2026-06-20 11:00'), localMs('2026-06-20 13:00')]]
  );
});

test('feedback: a period average is weighted by answers, not an average of booking averages', () => {
  const ds = build({
    schedules: [pinnedClass()],
    events: [eventCode({ id: 'ev-a', starts: '2026-06-16 09:00', ends: '2026-06-16 12:00' })],
    feedbackRatings: [
      feedbackRating({ responses: 2, answers: 12, rating_sum: 54 }), // class-1: 4.5
      feedbackRating({ source_kind: 'event', source_id: 'ev-a', starts: '2026-06-16 09:00', responses: 1, answers: 2, rating_sum: 4 }), // 2.0
      feedbackRating({ source_id: 'class-july', starts: '2026-07-20 10:00', answers: 6, rating_sum: 6 }), // other period
      feedbackRating({ source_id: 'broken', answers: -1 }), // not a count: ignored
    ],
  });
  const feedback = computeFeedback(ds, ref, june);
  // (54 + 4) / (12 + 2) = 4.14 → 4.1; the average of the two averages would be 3.3.
  assert.deepEqual(feedback.totals, { available: true, responses: 3, ratings: 14, avgRating: 4.1, bookingsRated: 2 });

  const classes = computeClasses(ds, ref, june);
  const rated = (id) => classes.list.find((item) => item.id === id);
  assert.deepEqual([rated('class-1').avgRating, rated('class-1').responses], [4.5, 2]);
  assert.deepEqual([rated('ev-a').avgRating, rated('ev-a').responses], [2, 1]);
  assert.deepEqual(computeGuests(ds, ref, june).events.map((row) => [row.id, row.avgRating, row.responses]), [['ev-a', 2, 1]]);

  const overview = computeOverview(ds, ref, june, null);
  assert.deepEqual(overview.feedback, feedback.totals);
  assert.equal(overview.summary.find((row) => row.metric === 'feedback_avg_rating').value, 4.1);
  assert.equal(overview.summary.find((row) => row.metric === 'feedback_responses').value, 3);
  assert.deepEqual(computeFeedback(build({}), ref, june).totals, {
    available: true, responses: 0, ratings: 0, avgRating: null, bookingsRated: 0,
  });
});

test('feedback fails soft: a failed feedback_ratings call leaves every other number and says "no data"', async () => {
  // The loader's soft call never rejects, so allOrNothing still resolves.
  const silence = console.error;
  console.error = () => {};
  try {
    const failed = fetchSoft(() => Promise.resolve({ data: null, error: { message: 'not_allowed', code: '42501' } }), { table: 'feedback_ratings' });
    const thrown = fetchSoft(() => { throw new Error('function feedback_ratings does not exist'); }, { table: 'feedback_ratings' });
    const ok = fetchSoft(() => Promise.resolve({ data: [feedbackRating()], error: null }), { table: 'feedback_ratings' });
    const [a, b, c, other] = await allOrNothing(null, () => [failed, thrown, ok, Promise.resolve('rest of the load')]);
    assert.deepEqual([a.data, Boolean(a.error), b.data, Boolean(b.error), c.data.length, c.error, other], [[], true, [], true, 1, null, 'rest of the load']);
  } finally {
    console.error = silence;
  }

  // loadHistory hands the dataset null for a failed call.
  const ds = build({ schedules: [pinnedClass()], attendance: [attendanceRow('s1', { id: 'a1' })], feedbackRatings: null });
  assert.equal(ds.feedback.available, false);
  assert.deepEqual(computeFeedback(ds, ref, june).totals, {
    available: false, responses: null, ratings: null, avgRating: null, bookingsRated: null,
  });
  const row = computeClasses(ds, ref, june).list.find((item) => item.id === 'class-1');
  assert.deepEqual([row.status, row.attendees, row.avgRating, row.responses], ['held', 1, null, null]);
  const overview = computeOverview(ds, ref, june, null);
  assert.equal(overview.feedback.available, false);
  assert.equal(overview.summary.find((item) => item.metric === 'feedback_avg_rating').value, null);
  assert.equal(computeVisitors(ds, ref, june).totals.visits, 1, 'the rest of the statistics is unaffected');
});

test('check-ins and feedback before 1 Sep 2026 are dropped with the other pilot rows', () => {
  const now = localMs('2026-09-22 11:00');
  const ds = buildDataset(
    makeRaw({
      attendance: [
        attendanceRow('s1', { id: 'at-aug', starts: '2026-08-31 10:00', ends: '2026-08-31 12:00' }),
        attendanceRow('s1', { id: 'at-sep', starts: '2026-09-01 10:00', ends: '2026-09-01 12:00' }),
      ],
      feedbackRatings: [
        feedbackRating({ source_id: 'cl-aug', starts: '2026-08-31 10:00', answers: 1, rating_sum: 1 }),
        feedbackRating({ source_id: 'cl-sep', starts: '2026-09-01 10:00', answers: 1, rating_sum: 5 }),
      ],
    }),
    ref,
    now
  );
  assert.deepEqual([ds.quality.beforeStart.attendance, ds.quality.beforeStart.feedbackRatings], [1, 1]);
  assert.deepEqual(ds.attendance.map((item) => item.id), ['at-sep']);
  assert.deepEqual(ds.feedback.items.map((item) => [item.sourceId, item.ratingSum]), [['cl-sep', 5]]);
  assert.equal(ds.firstActivityMs, localMs('2026-09-01 00:00'), 'recording had begun before the window');
});

test('subtractSegments keeps only the time the second list does not cover', () => {
  const seg = (date, startMin, endMin) => ({ date, startMin, endMin });
  assert.deepEqual(
    subtractSegments(
      [seg('2026-06-15', 600, 720), seg('2026-06-15', 780, 840), seg('2026-06-16', 600, 660)],
      [seg('2026-06-15', 630, 660), seg('2026-06-15', 700, 800), seg('2026-06-17', 0, 1440)]
    ),
    [seg('2026-06-15', 600, 630), seg('2026-06-15', 660, 700), seg('2026-06-15', 800, 840), seg('2026-06-16', 600, 660)]
  );
  assert.deepEqual(subtractSegments([seg('2026-06-15', 600, 720)], [seg('2026-06-15', 500, 800)]), []);
  assert.deepEqual(subtractSegments([], [seg('2026-06-15', 600, 720)]), []);
});

test('demo data: check-ins and feedback in the shapes of the loaders (H6, H7 feedback_ratings, live)', () => {
  const now = localMs('2026-11-26 11:30');
  const demoRef = buildReference('Vilnius University', makeDemoReferenceRows(), now);
  const raw = makeDemoRaw(now);
  const keys = (rows) => Object.keys(rows[0]).sort();
  assert.deepEqual(keys(raw.attendance), [
    'checked_in_at', 'ends_at', 'id', 'method', 'person_role', 'room_name', 'rooms', 'simulators', 'source_id',
    'source_kind', 'starts_at', 'title', 'user_id',
  ]);
  assert.deepEqual(keys(raw.feedbackRatings), ['answers', 'rating_sum', 'responses', 'source_id', 'source_kind', 'starts_at']);
  const live = makeDemoLive(now);
  assert.ok(live.attendanceNow.length > 0, 'the demo day has people checked in right now');
  assert.deepEqual(keys(live.attendanceNow), [
    'checked_in_at', 'ends_at', 'id', 'person_role', 'room_name', 'rooms', 'simulators', 'source_id', 'source_kind',
    'starts_at', 'user_id',
  ]);
  // Rooms from check-ins and the live room states have something to show in the demo.
  const demoLive = computeLive({ nowMs: now, ...live }, demoRef, now, null);
  assert.ok(demoLive.rooms.inUseNow > 0 && demoLive.rooms.busy.some((room) => room.checkedIn > 0));

  const ds = buildDataset(raw, demoRef, now);
  assert.equal(ds.quality.attendance.invalid, 0);
  assert.ok(ds.attendance.length > 0 && ds.simUse.length > 0 && ds.feedback.items.length > 0);
  assert.ok(ds.quality.replacedTapMs.length > 0, 'the change-over weeks hold entrance taps on check-in days');
  const recent = resolvePeriod('custom', now, { custom: { from: '2026-11-09', to: '2026-11-26' } });
  const visitors = computeVisitors(ds, demoRef, recent);
  assert.equal(sum(visitors.byRole, 'visits'), visitors.totals.visits);
  assert.ok(computeFeedback(ds, demoRef, recent).totals.avgRating >= 1);
  const demoRooms = computeRooms(ds, demoRef, recent).attendance;
  assert.ok(demoRooms.ranking.length > 0 && demoRooms.notRecorded > 0, 'ranking and "room not recorded" both occur');
});

// ---------------------------------------------------------------------------
// Rooms from check-ins (spec §9.5)
// ---------------------------------------------------------------------------

test('rooms: people checked in by the room tapped; manual entries; "room not recorded"; sessions and hours', () => {
  const ds = build({
    schedules: [pinnedClass()],
    attendance: [
      // class-1, one room (A2-06): two taps there, one manual entry → A2-06.
      attendanceRow('s1', { id: 'r1' }),
      attendanceRow('s2', { id: 'r2', room_name: ' A2-06 ' }), // trimmed like the rest of the pipeline
      attendanceRow('s3', { id: 'r3', room_name: null, method: 'manual' }),
      // ev-two: two rooms, 9:00–19:00 (10 h, credited 8 h).
      ...[['s4', 'A2-19'], ['s5', 'C2-04'], ['s6', null]].map(([userId, roomName], i) => attendanceRow(userId, {
        id: `e${i}`, source_kind: 'event', source_id: 'ev-two', rooms: ['A2-19', 'C2-04'], room_name: roomName,
        method: roomName ? 'nfc' : 'manual', starts: '2026-06-16 09:00', ends: '2026-06-16 19:00',
      })),
      // A room the centre no longer lists → "unlisted", like an old booking room.
      attendanceRow('t1', { id: 'u1', person_role: 'teacher', source_id: 'class-old', rooms: ['Debriefing'], room_name: 'Debriefing', starts: '2026-06-17 10:00', ends: '2026-06-17 11:00' }),
      // July: another period.
      attendanceRow('s1', { id: 'jul', source_id: 'class-jul', starts: '2026-07-01 10:00', ends: '2026-07-01 11:00' }),
    ],
  });
  const rooms = computeRooms(ds, ref, june);
  const row = (name) => rooms.perRoom.find((item) => item.name === name);
  const figures = (item) => [item.checkedIn, item.sessionsAttended, item.attendedHours];
  assert.deepEqual(figures(row('A2-06')), [3, 1, 2]);
  assert.deepEqual(figures(row('A2-19')), [1, 1, 8]);
  assert.deepEqual(figures(row('C2-04')), [1, 1, 8]);
  assert.deepEqual(rooms.attendance, {
    checkedIn: 7,
    sessionsAttended: 3,
    notRecorded: 1, // the manual entry of the two-room event
    roomsWithCheckIns: 3,
    ranking: [
      { id: 'room-a206', name: 'A2-06', checkedIn: 3, sessionsAttended: 1, attendedHours: 2 },
      { id: 'room-a219', name: 'A2-19', checkedIn: 1, sessionsAttended: 1, attendedHours: 8 },
      { id: 'room-c204', name: 'C2-04', checkedIn: 1, sessionsAttended: 1, attendedHours: 8 },
    ],
    unlisted: [{ name: 'Debriefing', checkedIn: 1, sessionsAttended: 1, attendedHours: 1 }],
    sinceMs: localMs('2026-06-15 10:00'),
  });
  // People per room + not recorded + unlisted = every check-in of the period.
  assert.equal(
    sum(rooms.perRoom, 'checkedIn') + rooms.attendance.notRecorded + sum(rooms.attendance.unlisted, 'checkedIn'),
    rooms.attendance.checkedIn
  );
  // The booking figures are untouched: class-1 still books A2-06 for 2 h.
  assert.equal(row('A2-06').bookedHours, 2);
  assert.deepEqual(computeRooms(build({}), ref, june).attendance.ranking, []);
});

test('right now, rooms and simulators: booked = a booking covers now; in use = a running booking with check-ins; free = not booked', () => {
  const at = (time) => localIso(`2026-06-20 ${time}`);
  const busy = (type, key, from, until, sourceId) => ({
    resource_type: type, resource_key: key, busy_from: at(from), busy_until: at(until), source: 'class', source_id: sourceId,
  });
  const checkIn = (id, userId, sourceId, rooms, roomName, simulators, starts = '11:00', ends = '13:00') => ({
    id, user_id: userId, person_role: 'student', source_kind: 'class', source_id: sourceId,
    starts_at: at(starts), ends_at: at(ends), rooms, room_name: roomName, simulators, checked_in_at: at(starts),
  });
  const live = computeLive({
    nowMs: NOW,
    centerSessionsToday: [],
    openSimSessions: [],
    busyNow: [
      busy('room', 'A2-06', '11:00', '13:00', 'b-attended'),
      busy('simulator', '2', '11:00', '13:00', 'b-attended'),
      busy('room', 'A2-19', '11:30', '12:30', 'b-empty'), // booked, nobody here yet
      busy('simulator', '3', '11:30', '12:30', 'b-empty'),
    ],
    attendanceNow: [
      checkIn('a', 's1', 'b-attended', ['A2-06'], 'A2-06', ['2']),
      checkIn('b', 's2', 'b-attended', ['A2-06'], null, ['2']), // manual: the booking's only room
      checkIn('c', 's3', 'b-attended', ['A2-06'], 'A2-06', ['2']),
      // Early check-in to a booking that has not started: in the centre, but no room in use.
      { ...checkIn('d', 's4', 'b-later', ['C2-04'], 'C2-04', ['4'], '12:20', '13:20'), checked_in_at: at('11:55') },
    ],
  }, ref, NOW, null);

  assert.deepEqual(
    live.rooms.busy.map((room) => [room.name, room.state, room.checkedIn]),
    [['A2-06', 'in_use', 3], ['A2-19', 'booked', 0]]
  );
  assert.deepEqual([live.rooms.bookedNow, live.rooms.inUseNow, live.rooms.freeNow], [2, 1, 1]);
  assert.deepEqual(
    live.simulators.items.map((item) => [item.number, item.state]),
    [['X1', 'free'], ['2', 'in_use_booked'], ['3', 'booked'], ['4', 'free']]
  );
  assert.deepEqual([live.simulators.inUse, live.simulators.bookedNow], [1, 2]);
  assert.equal(live.inCenter.total, 4);
});

// ---------------------------------------------------------------------------
// Person-hours per simulator (spec §9.10)
// ---------------------------------------------------------------------------

test('person-hours: 1 h with 3 people on one simulator = 1 device hour, 3 sessions, 3 person-hours', () => {
  const oneHour = { simulators: ['2'], starts: '2026-06-15 10:00', ends: '2026-06-15 11:00' };
  const ds = build({
    schedules: [pinnedClass({ start_time: '10:00:00', end_time: '11:00:00', simulators: ['2'] })],
    attendance: ['s1', 's2', 's3'].map((userId, i) => attendanceRow(userId, { id: `p${i}`, ...oneHour })),
  });
  const out = computeSimulators(ds, ref, week);
  const row = out.perSimulator.find((item) => item.number === '2');
  assert.deepEqual([row.hours, row.sessions, row.personHours], [1, 3, 3]);
  // The use % stays device time: 1 h of the week's 60 open hours, not 3 h.
  assert.deepEqual([row.hoursInOpen, row.utilisationPct], [1, 1.7]);
  assert.deepEqual([out.totals.hours, out.totals.sessions, out.totals.personHours], [1, 3, 3]);
});

test('person-hours: two simulators each get the full time, the 8 h cap, old NFC sessions, unknown numbers left out', () => {
  const ds = build({
    schedules: [pinnedClass()], // 10–12, simulators 2 + 3
    attendance: [
      attendanceRow('s1', { id: 'two-a' }),
      attendanceRow('s2', { id: 'two-b' }),
      // A 30-hour event on simulator 4: each person is credited 8 h.
      attendanceRow('s3', { id: 'long', source_kind: 'event', source_id: 'ev-long', simulators: ['4', '9'], starts: '2026-06-16 09:00', ends: '2026-06-17 15:00' }),
    ],
    // Old NFC session (older app): its own cleaned length, one person.
    simSessions: [simSession('sim-x1', 's5', '2026-06-17 10:00', '2026-06-17 10:45', 'ss-old')],
  });
  const out = computeSimulators(ds, ref, week);
  const byNumber = Object.fromEntries(out.perSimulator.map((item) => [item.number, item]));
  assert.deepEqual([byNumber['2'].hours, byNumber['2'].personHours], [2, 4]); // 2 people × 2 h
  assert.deepEqual([byNumber['3'].hours, byNumber['3'].personHours], [2, 4]);
  assert.deepEqual([byNumber['4'].hours, byNumber['4'].personHours], [8, 8]); // capped at 8 h
  assert.deepEqual([byNumber.X1.sessions, byNumber.X1.personHours], [1, 0.8]); // 45 min
  assert.equal(byNumber['9'], undefined, 'simulator 9 does not exist: left out');
  assert.equal(out.totals.personHours, 16.8);
  assert.equal(
    Math.round(out.perSimulator.reduce((total, item) => total + item.personHours, 0) * 10) / 10,
    out.totals.personHours
  );
  assert.equal(Math.round(out.series.reduce((total, item) => total + (item.personHours ?? 0), 0) * 10) / 10, out.totals.personHours);
});
