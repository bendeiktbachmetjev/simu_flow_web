// Feedback section (spec room-attendance.md §10): feedback_details → cleaning → metrics.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDataset } from '../buildDataset.js';
import { buildReference } from '../buildReference.js';
import { resolvePeriod } from '../period.js';
import { buildFeedbackDetails } from '../clean/feedbackDetails.js';
import { computeFeedbackDetails } from '../metrics/feedbackDetails.js';
import { computeFeedback } from '../metrics/feedback.js';
import { computeVisitors } from '../metrics/visitors.js';
import { toCsv } from '../../export/csv.js';
import { chart } from '../../charts/theme.js';
import { fmt } from '../../format.js';
import { makeDelta } from '../metrics/shared.js';
import { allOrNothing, fetchSoft } from '../query.js';
import { makeDemoRaw, makeDemoReferenceRows } from '../../dev/demoData.js';
import {
  makeRef, makeRaw, schedule, eventCode, attendanceRow, localMs, localIso, ALL_DAYS,
} from './fixtures.mjs';

const ref = makeRef();
const NOW = localMs('2026-06-20 12:00');
const june = resolvePeriod('custom', NOW, { ...ALL_DAYS, custom: { from: '2026-06-01', to: '2026-06-30' } });
const build = (fields, options = ALL_DAYS) => buildDataset(makeRaw(fields), ref, NOW, options);

// --- raw feedback_details pieces ---------------------------------------------------------------
const question = (id, position, current = true) => ({
  id, text_en: `Question ${id}?`, text_lt: `Klausimas ${id}?`, position, current,
});
const booking = (sourceId, starts, fields = {}) => ({
  source_kind: 'class', source_id: sourceId, title: null, starts_at: localIso(starts), responses: 1, comments: 0, ...fields,
});
const rating = (sourceId, questionId, count, ratingSum, kind = 'class') => ({
  source_kind: kind, source_id: sourceId, question_id: questionId, count, rating_sum: ratingSum,
});
const comment = (sourceId, text, kind = 'class') => ({ source_kind: kind, source_id: sourceId, comment: text });

const QUESTIONS = [question('q1', 1), question('q2', 2), question('q4', 3), question('q3', 4, false), question('q5', 5, false)];

// One June with every rule once. "Now" = Sat 20 Jun 12:00.
const scenario = () => ({
  schedules: [
    schedule({ id: 'class-1', title: 'Airway basics', rooms: ['A2-06'] }), // Mon 15 Jun 10–12
    schedule({ id: 'class-quiet', session_date: '2026-06-18', start_time: '09:00:00', end_time: '10:00:00' }),
    schedule({ id: 'class-noresp', session_date: '2026-06-18', start_time: '13:00:00', end_time: '14:00:00' }),
    schedule({ id: 'class-running', session_date: '2026-06-20', start_time: '11:00:00', end_time: '13:00:00' }),
  ],
  events: [eventCode({ id: 'ev-a', starts: '2026-06-16 09:00', ends: '2026-06-16 12:00' })],
  attendance: [
    // class-1: asked = s1, s2 and a guest; t1 is a teacher; s3 checked in as a teacher (stored
    // role counts, not today's role tables).
    attendanceRow('s1', { id: 'c1-s1', title: 'Old stored title' }),
    attendanceRow('s2', { id: 'c1-s2' }),
    attendanceRow('t1', { id: 'c1-t1', person_role: 'teacher' }),
    attendanceRow('new-guest', { id: 'c1-g', person_role: 'guest' }),
    attendanceRow('s3', { id: 'c1-s3', person_role: 'teacher' }),
    // ev-a: four students asked.
    ...['s1', 's2', 's4', 's5'].map((userId) => attendanceRow(userId, {
      id: `ev-${userId}`, source_kind: 'event', source_id: 'ev-a', starts: '2026-06-16 09:00', ends: '2026-06-16 12:00',
    })),
    // class-quiet: only its teacher came → nobody asked.
    attendanceRow('t2', { id: 'q-t2', person_role: 'teacher', source_id: 'class-quiet', starts: '2026-06-18 09:00', ends: '2026-06-18 10:00' }),
    // class-noresp: one student asked, no answer.
    attendanceRow('s6', { id: 'nr-s6', source_id: 'class-noresp', title: 'Stored lesson title', starts: '2026-06-18 13:00', ends: '2026-06-18 14:00' }),
    // class-running: not ended yet → nobody asked yet.
    attendanceRow('s1', { id: 'run-s1', source_id: 'class-running', starts: '2026-06-20 11:00', ends: '2026-06-20 13:00' }),
  ],
  feedbackDetails: {
    questions: QUESTIONS,
    bookings: [
      booking('class-1', '2026-06-15 10:00', { responses: 2, comments: 2 }),
      booking('ev-a', '2026-06-16 09:00', { source_kind: 'event', responses: 1, comments: 1 }),
      // A session whose check-ins are gone: listed through its responses.
      booking('class-gone', '2026-06-17 10:00', { title: 'Suturing basics', responses: 1 }),
      booking('class-july', '2026-07-20 10:00', { responses: 1, comments: 1 }),
    ],
    ratings: [
      rating('class-1', 'q1', 2, 9),
      rating('class-1', 'q2', 2, 6),
      rating('ev-a', 'q1', 1, 5, 'event'),
      rating('class-gone', 'q3', 1, 2),
      rating('class-july', 'q5', 1, 4),
    ],
    comments: [
      comment('class-1', 'Zebra first'),
      comment('ev-a', 'Labai gerai\nAčiū', 'event'),
      comment('class-july', 'later'),
      comment('class-1', 'apple second'),
    ],
  },
});

// ---------------------------------------------------------------------------
// Cleaning
// ---------------------------------------------------------------------------

test('cleaning: not an object → not available; junk rows are dropped; repeats are added', () => {
  [null, undefined, 'oops', 42, [1, 2]].forEach((raw) => {
    assert.equal(buildFeedbackDetails(raw).available, false, String(raw));
  });
  const clean = buildFeedbackDetails({
    questions: [question('q1', 1), { text_en: 'no id' }, question('q1', 9), question('q2', 2, 'yes')],
    bookings: [
      booking('b1', '2026-06-15 10:00', { responses: 2, comments: 1 }),
      booking('b2', '2026-06-15 10:00', { source_kind: 'room' }), // not a booking kind
      { ...booking('b3', '2026-06-15 10:00'), starts_at: 'not a date' },
      { ...booking('b4', '2026-06-15 10:00'), responses: -1 },
      null,
    ],
    ratings: [
      rating('b1', 'q1', 1, 4),
      rating('b1', 'q1', 1, 5), // repeat of one booking and question: added
      rating('b1', 'q-unknown', 1, 3),
      rating('b-unknown', 'q1', 1, 3),
      rating('b1', 'q2', -2, 3),
    ],
    comments: [comment('b1', 'Fine'), comment('b1', '   '), comment('b1', 7), comment('b-unknown', 'lost')],
  });
  assert.equal(clean.available, true);
  assert.deepEqual(clean.questions.map((q) => [q.id, q.position, q.current]), [['q1', 1, true], ['q2', 2, false]]);
  assert.deepEqual([...clean.bookings.keys()], ['class:b1']);
  assert.deepEqual(clean.ratings.get('class:b1').get('q1'), { count: 2, ratingSum: 9 });
  assert.equal(clean.ratings.get('class:b1').size, 1);
  assert.deepEqual(clean.comments.get('class:b1'), ['Fine']);
  // Lists that are missing or not arrays read as empty.
  assert.deepEqual(buildFeedbackDetails({}).bookings.size, 0);
  assert.equal(buildFeedbackDetails({ bookings: 'x' }).available, true);
});

test('cleaning in buildDataset: sessions before 1 Sep 2026 are dropped like every pilot row; null = not available', () => {
  const now = localMs('2026-09-22 11:00');
  const ds = buildDataset(makeRaw({
    feedbackDetails: {
      questions: [question('q1', 1)],
      bookings: [booking('b-aug', '2026-08-31 10:00'), booking('b-sep', '2026-09-01 10:00')],
      ratings: [rating('b-aug', 'q1', 1, 1), rating('b-sep', 'q1', 1, 5)],
      comments: [comment('b-aug', 'pilot'), comment('b-sep', 'counted')],
    },
  }), ref, now);
  assert.deepEqual([...ds.feedbackDetails.bookings.keys()], ['class:b-sep']);
  assert.deepEqual([...ds.feedbackDetails.comments.keys()], ['class:b-sep']);
  assert.equal(build({ feedbackDetails: null }).feedbackDetails.available, false);
  // Older raw bundles without the key load as "not available" too.
  assert.equal(buildDataset({ centerSessions: [] }, ref, NOW, ALL_DAYS).feedbackDetails.available, false);
});

test('cleaning keeps the stored role and the booking end on every check-in, without changing other numbers', () => {
  const ds = build(scenario());
  const item = ds.attendance.find((row) => row.id === 'c1-s3');
  assert.deepEqual([item.role, item.personRole, item.endMs], ['student', 'teacher', localMs('2026-06-15 12:00')]);
  assert.equal(computeVisitors(ds, ref, june).byRole.find((row) => row.role === 'student').visits, 9);
});

// ---------------------------------------------------------------------------
// Rules of counting
// ---------------------------------------------------------------------------

test('tiles: responses, weighted average, response rate over the listed sessions, sessions with feedback', () => {
  const out = computeFeedbackDetails(build(scenario()), ref, june);
  assert.equal(out.available, true);
  // Listed: class-1 (3 asked), ev-a (4), class-gone (0 asked, 1 response), class-noresp (1).
  // Not listed: class-quiet (nobody asked), class-running (not ended), class-july (July).
  // Stars (9 + 6 + 5 + 2) ÷ 6 answers = 3.7; the average of the session averages would be 3.6.
  assert.deepEqual(out.totals, {
    responses: 4,
    answers: 6,
    avgRating: 3.7,
    peopleAsked: 8,
    responseRate: 50,
    sessions: 4,
    sessionsWithFeedback: 3,
    comments: 3,
  });
});

test('sessions: listed rows, newest first, with people asked, responses, rating and their names', () => {
  const out = computeFeedbackDetails(build(scenario()), ref, june);
  assert.deepEqual(
    out.sessions.map((row) => [row.sourceId, row.kind, row.name, row.peopleAsked, row.responses, row.avgRating, row.comments]),
    [
      ['class-noresp', 'class', 'Stored lesson title', 1, 0, null, 0], // live lesson has no title
      ['class-gone', 'class', 'Suturing basics', 0, 1, 2, 0], // check-ins gone: the stored title
      ['ev-a', 'event', 'Airway workshop', 4, 1, 5, 1], // the live event's name
      ['class-1', 'class', 'Airway basics', 3, 2, 3.8, 2], // live lesson title beats the stored one
    ]
  );
  assert.equal(out.sessions[3].startMs, localMs('2026-06-15 10:00'));
  // Details of one session: its averages per question and its comments in the order received.
  assert.deepEqual(
    out.sessions[3].questions.map((q) => [q.id, q.answers, q.avgRating, q.retired]),
    [['q1', 2, 4.5, false], ['q2', 2, 3, false]]
  );
  assert.deepEqual(out.sessions[3].commentList, ['Zebra first', 'apple second']);
  assert.deepEqual(out.sessions[1].questions.map((q) => [q.id, q.retired]), [['q3', true]]);
});

test('by question: in the questions\' order; unanswered current question "—"; retired only with answers', () => {
  const out = computeFeedbackDetails(build(scenario()), ref, june);
  assert.deepEqual(
    out.questions.map((q) => [q.id, q.answers, q.avgRating, q.retired]),
    [['q1', 3, 4.7, false], ['q2', 2, 3, false], ['q4', 0, null, false], ['q3', 1, 2, true]]
  );
  assert.deepEqual([out.questions[0].textEn, out.questions[0].textLt], ['Question q1?', 'Klausimas q1?']);
  // In July the retired q5 has its answer and the current ones none.
  const july = resolvePeriod('custom', NOW, { ...ALL_DAYS, custom: { from: '2026-07-01', to: '2026-07-31' } });
  assert.deepEqual(
    computeFeedbackDetails(build(scenario()), ref, july).questions.map((q) => [q.id, q.answers]),
    [['q1', 0], ['q2', 0], ['q4', 0], ['q5', 1]]
  );
});

test('comments: newest session first, inside a session the order received (never by text)', () => {
  const out = computeFeedbackDetails(build(scenario()), ref, june);
  assert.deepEqual(
    out.comments.map((row) => [row.sourceId, row.sessionName, row.text]),
    [
      ['ev-a', 'Airway workshop', 'Labai gerai\nAčiū'],
      ['class-1', 'Airway basics', 'Zebra first'],
      ['class-1', 'Airway basics', 'apple second'],
    ]
  );
  assert.equal(out.comments[0].startMs, localMs('2026-06-16 09:00'));
});

test('response rate: never above 100 %, null when nobody was asked; names fall back to "Class" / "Event"', () => {
  const capped = computeFeedbackDetails(build({
    attendance: [attendanceRow('s1', { id: 'one' })],
    feedbackDetails: { questions: [], bookings: [booking('class-1', '2026-06-15 10:00', { responses: 3 })], ratings: [], comments: [] },
  }), ref, june);
  assert.deepEqual([capped.totals.peopleAsked, capped.totals.responses, capped.totals.responseRate], [1, 3, 100]);
  assert.equal(capped.sessions[0].name, 'Class', 'no live lesson, no stored title anywhere');

  const nobody = computeFeedbackDetails(build({
    feedbackDetails: {
      questions: [],
      bookings: [booking('ev-x', '2026-06-15 10:00', { source_kind: 'event' })],
      ratings: [],
      comments: [],
    },
  }), ref, june);
  assert.deepEqual([nobody.totals.peopleAsked, nobody.totals.responseRate, nobody.sessions[0].name], [0, null, 'Event']);

  const empty = computeFeedbackDetails(build({ feedbackDetails: { questions: [question('q1', 1)] } }), ref, june);
  assert.deepEqual([empty.available, empty.totals.responses, empty.totals.avgRating, empty.sessions], [true, 0, null, []]);
  assert.deepEqual(empty.questions.map((q) => [q.id, q.avgRating]), [['q1', null]]);
});

test('loader: feedback_details fails soft — an error, a throw or a non-object answer give null, the rest loads', async () => {
  const silence = console.error;
  console.error = () => {};
  try {
    const call = (answer) => fetchSoft(answer, { table: 'feedback_details', expect: 'object' });
    const [failed, thrown, notObject, ok, rest] = await allOrNothing(null, () => [
      call(() => Promise.resolve({ data: null, error: { message: 'not_allowed', code: '42501' } })),
      call(() => { throw new Error('function feedback_details does not exist'); }),
      call(() => Promise.resolve({ data: [1, 2], error: null })),
      call(() => Promise.resolve({ data: { questions: [] }, error: null })),
      Promise.resolve('rest of the load'),
    ]);
    assert.deepEqual([failed.data, thrown.data, notObject.data], [null, null, null]);
    assert.ok(failed.error && thrown.error && notObject.error);
    assert.deepEqual([ok.data, ok.error, rest], [{ questions: [] }, null, 'rest of the load']);
  } finally {
    console.error = silence;
  }
});

test('not available: every figure is "no data"', () => {
  const out = computeFeedbackDetails(build({ ...scenario(), feedbackDetails: null }), ref, june);
  assert.deepEqual(out, { available: false, totals: null, questions: [], sessions: [], comments: [], series: [] });
});

test('rating over time: monthly weighted average of the period\'s sessions', () => {
  const wide = resolvePeriod('custom', NOW, { ...ALL_DAYS, custom: { from: '2026-06-01', to: '2026-07-31' } });
  const out = computeFeedbackDetails(build(scenario()), ref, wide);
  assert.deepEqual(
    out.series.map((row) => [row.key, row.value, row.answers, row.responses, row.isFuture]),
    [['2026-06', 3.7, 6, 4, false], ['2026-07', 4, 1, 1, true]]
  );
});

// ---------------------------------------------------------------------------
// Export and demo
// ---------------------------------------------------------------------------

test('CSV of comments: a comment can never act as a spreadsheet formula; line breaks stay inside the cell', () => {
  const columns = [{ key: 'comment', header: 'comment', type: 'text' }];
  const csv = toCsv(
    ['=HYPERLINK("x")', '+1', '-2', '@SUM(A1)', '\tTab', '\rCR', 'Line one\nline two'].map((text) => ({ comment: text })),
    columns
  );
  assert.deepEqual(csv.split('\r\n').slice(1, 6), ["\"'=HYPERLINK(\"\"x\"\")\"", "'+1", "'-2", "'@SUM(A1)", "'\tTab"]);
  assert.ok(csv.includes('"Line one\nline two"'));
  assert.ok(csv.includes("\"'\rCR\""));
});

test('demo: feedbackDetails comes from the same responses as feedbackRatings', () => {
  const now = localMs('2026-11-26 11:30');
  const demoRef = buildReference('Vilnius University', makeDemoReferenceRows(), now);
  const raw = makeDemoRaw(now);
  const details = raw.feedbackDetails;
  assert.ok(details && Array.isArray(details.bookings) && details.bookings.length > 0);

  // Booking by booking: the same bookings, starts and responses; stars and answers add up.
  const key = (row) => `${row.source_kind}:${row.source_id}`;
  const fromRatings = new Map(raw.feedbackRatings.map((row) => [key(row), row]));
  assert.equal(details.bookings.length, fromRatings.size);
  details.bookings.forEach((row) => {
    const same = fromRatings.get(key(row));
    assert.ok(same, key(row));
    assert.deepEqual([row.starts_at, row.responses], [same.starts_at, same.responses]);
    const own = details.ratings.filter((r) => key(r) === key(row));
    assert.equal(own.reduce((total, r) => total + r.count, 0), same.answers, key(row));
    assert.equal(own.reduce((total, r) => total + r.rating_sum, 0), same.rating_sum, key(row));
    assert.equal(details.comments.filter((c) => key(c) === key(row)).length, row.comments, key(row));
  });

  // What the demo must show: a retired question with answers, a session whose check-ins are gone,
  // and comments in both languages, a long one, one with line breaks, one starting with "=".
  const retired = details.questions.filter((q) => !q.current).map((q) => q.id);
  assert.ok(details.ratings.some((r) => retired.includes(r.question_id)));
  const attended = new Set(raw.attendance.map(key));
  assert.ok(details.bookings.some((row) => !attended.has(key(row))));
  const texts = details.comments.map((c) => c.comment);
  assert.ok(texts.some((t) => t.length > 300) && texts.some((t) => t.includes('\n')) && texts.some((t) => t.startsWith('=')));
  assert.ok(texts.some((t) => /[ąčęėįšųūž]/i.test(t)) && texts.some((t) => /\bthe\b/i.test(t)));

  // The Overview card and the Feedback page read the same totals.
  const ds = buildDataset(raw, demoRef, now);
  const recent = resolvePeriod('custom', now, { custom: { from: '2026-09-01', to: '2026-11-26' } });
  const card = computeFeedback(ds, demoRef, recent).totals;
  const page = computeFeedbackDetails(ds, demoRef, recent).totals;
  assert.deepEqual([page.responses, page.answers, page.avgRating], [card.responses, card.ratings, card.avgRating]);
  assert.equal(page.sessionsWithFeedback, card.bookingsRated);
});

test('names of lessons without a title: "Year N class" while the lesson exists and its year is known, never a teacher', () => {
  const out = computeFeedbackDetails(build({
    schedules: [
      schedule({ id: 'yr3' }), // course 3, no title
      schedule({ id: 'other', session_date: '2026-06-16', course: 'Other' }), // year not one of 1–6
      schedule({ id: 'titled-feedback', session_date: '2026-06-17' }),
    ],
    feedbackDetails: {
      questions: [],
      bookings: [
        booking('yr3', '2026-06-15 10:00'),
        booking('other', '2026-06-16 10:00'),
        booking('titled-feedback', '2026-06-17 10:00', { title: 'Stored with the feedback' }),
        booking('deleted', '2026-06-18 10:00'), // the lesson is gone: no year to tell
      ],
      ratings: [],
      comments: [],
    },
  }), ref, june);
  assert.deepEqual(
    out.sessions.map((row) => [row.sourceId, row.name]),
    [['deleted', 'Class'], ['titled-feedback', 'Stored with the feedback'], ['other', 'Class'], ['yr3', 'Year 3 class']]
  );
  assert.ok(out.sessions.every((row) => !/Petrauskien|Kazlausk/.test(row.name)), 'no teacher names');
});

test('rating axis ends at 5; the average-rating change is in stars, not %', () => {
  assert.deepEqual(chart.fixedScale(5), { domain: [0, 5], ticks: [0, 1, 2, 3, 4, 5] });
  assert.deepEqual(chart.yScale(4.6).domain, [0, 6], 'other charts keep following the data');
  // A rating's change is a plain difference in stars with one decimal, never a percentage; with
  // flatBelow 0.05 a move of 0.2 shows, a move of 0.02 is no change.
  const rating = (cur, prev) => makeDelta(cur, prev, { kind: 'pct', comparable: true, flatBelow: 0.05 });
  assert.deepEqual(rating(4.4, 4.2), { kind: 'abs', value: 0.2, dir: 'up', prev: 4.2 });
  assert.equal(fmt.delta(rating(4.4, 4.2)), '+0.2');
  assert.deepEqual(rating(4.2, 4.4), { kind: 'abs', value: -0.2, dir: 'down', prev: 4.4 });
  assert.equal(fmt.delta(rating(4.2, 4.4)), '\u22120.2');
  assert.deepEqual(rating(4.22, 4.2).dir, 'flat');
  assert.equal(fmt.delta(rating(4.22, 4.2)), '0');
  // Without the option nothing changes: a count and a percentage keep the 0.5 threshold.
  assert.equal(makeDelta(4.4, 4.2, { kind: 'pct', comparable: true }).dir, 'flat');
  assert.deepEqual(makeDelta(12, 8, { kind: 'pct', comparable: true }), { kind: 'abs', value: 4, dir: 'up', prev: 8 });
  assert.deepEqual(makeDelta(200.5, 200, { kind: 'pct', comparable: true }), { kind: 'pct', value: 0.3, dir: 'flat', prev: 200 });
  assert.equal(makeDelta(4.2, 4, { kind: 'pp', comparable: true }).dir, 'flat');
  assert.deepEqual(makeDelta(12.5, 4.5, { kind: 'pp', comparable: true }), { kind: 'pp', value: 8, dir: 'up', prev: 4.5 });
  assert.equal(fmt.delta(makeDelta(3.9, 4.4, { kind: 'pct', comparable: true })), '\u22120.5');
});
