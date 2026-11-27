// The Feedback section (spec room-attendance.md §10.2): tiles, by question, sessions, comments and
// the monthly average, from feedback_details (ds.feedbackDetails) and the check-ins (ds.attendance).
// Rules of counting:
//   - a session belongs to the period that contains its start;
//   - people asked = its check-ins whose role AT CHECK-IN (stored person_role) is student,
//     resident or guest, once the session has ended (ends at or before ds.nowMs) — teachers and
//     admins are not asked;
//   - sessions listed = ended sessions of the period with at least one person asked, plus any
//     session with at least one response (also one whose check-ins are gone);
//   - a rating is stars ÷ answers, weighted by answers (never an average of averages);
//   - response rate = responses ÷ people asked over the listed sessions, at most 100 %, null when
//     nobody was asked;
//   - a current question nobody answered shows "—" (null); a question no longer asked shows only
//     when it has answers in the period;
//   - comments: newest session first; inside a session the order the database gave (shuffled).
// Pure: "now" is the dataset's.
import { CLASS_LABEL, UNTITLED_EVENT, classLabel } from '../clean/bookings.js';
import { bookingKey } from '../clean/attendance.js';
import { inPeriod, pct, round1 } from './shared.js';
import { monthKeyOf } from '../period.js';

const ASKED_ROLES = new Set(['student', 'resident', 'guest']);
const FALLBACK_NAME = { class: CLASS_LABEL, event: 'Event' };
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const average = (sum, answers) => (answers > 0 ? round1(sum / answers) : null);

const EMPTY = { available: false, totals: null, questions: [], sessions: [], comments: [], series: [] };

// Name of a session (never a teacher's name): the live booking's own name (an event's name, a
// lesson's title); else the title stored on its check-ins; else the title stored with its
// feedback; else, for a lesson that still exists with a known year, "Year 3 class" (the live
// strip's label); else "Class" / "Event".
const makeNamer = (ds) => {
  const live = new Map();
  const yearLabel = new Map();
  (ds?.events || []).forEach((event) => {
    if (event.title && event.title !== UNTITLED_EVENT) live.set(bookingKey('event', event.id), event.title);
  });
  (ds?.classes || []).forEach((item) => {
    const key = bookingKey('class', item.id);
    if (item.title) live.set(key, item.title);
    yearLabel.set(key, classLabel(item.course));
  });
  return ({ key, kind, storedTitle, detailsTitle }) =>
    live.get(key) || storedTitle || detailsTitle || yearLabel.get(key) || FALLBACK_NAME[kind] || 'Session';
};

// Months the period touches, in order: 'YYYY-MM'.
const monthsOf = (period) => {
  const months = [];
  let year = Number(period.from.slice(0, 4));
  let month = Number(period.from.slice(5, 7));
  const lastDay = period.to; // exclusive day; a month starting on it is not touched
  for (;;) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    if (`${key}-01` >= lastDay) break;
    months.push(key);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
};

export const computeFeedbackDetails = (ds, ref, period) => {
  const details = ds?.feedbackDetails;
  if (!details?.available) return EMPTY;
  const nowMs = ds.nowMs;
  const nameOf = makeNamer(ds);

  // --- sessions of the period from the check-ins -----------------------------------------------
  const sessions = new Map();
  const session = (key, fields) => {
    if (!sessions.has(key)) {
      sessions.set(key, {
        key,
        kind: fields.kind,
        sourceId: fields.sourceId,
        startMs: fields.startMs,
        ended: false,
        peopleAsked: 0,
        storedTitle: null,
        detailsTitle: null,
        responses: 0,
      });
    }
    return sessions.get(key);
  };
  (ds.attendance || []).forEach((item) => {
    if (!inPeriod(item.startMs, period)) return;
    const row = session(item.key, item);
    if (item.title && !row.storedTitle) row.storedTitle = item.title;
    const ended = item.endMs <= nowMs;
    if (ended) row.ended = true;
    if (ended && ASKED_ROLES.has(item.personRole)) row.peopleAsked += 1;
  });
  details.bookings.forEach((booking) => {
    // A session already known from its check-ins keeps their start; otherwise the stored one.
    const known = sessions.get(booking.key);
    if (!known && !inPeriod(booking.startMs, period)) return;
    const row = known || session(booking.key, booking);
    row.responses = booking.responses;
    row.detailsTitle = booking.title;
  });

  const listed = [...sessions.values()].filter((row) => (row.ended && row.peopleAsked > 0) || row.responses > 0);

  // --- per session: ratings and comments ---------------------------------------------------------
  const periodByQuestion = new Map();
  let answersTotal = 0;
  let starsTotal = 0;
  let responsesTotal = 0;
  let askedTotal = 0;
  const monthStats = new Map();

  const rows = listed.map((row) => {
    const name = nameOf(row);
    const perQuestion = details.ratings.get(row.key) || new Map();
    let answers = 0;
    let stars = 0;
    const questions = [];
    details.questions.forEach((q) => {
      const r = perQuestion.get(q.id);
      if (!r || r.count === 0) return;
      answers += r.count;
      stars += r.ratingSum;
      questions.push({ id: q.id, textEn: q.textEn, textLt: q.textLt, retired: !q.current, answers: r.count, avgRating: average(r.ratingSum, r.count) });
      const total = periodByQuestion.get(q.id) || { answers: 0, stars: 0 };
      total.answers += r.count;
      total.stars += r.ratingSum;
      periodByQuestion.set(q.id, total);
    });
    answersTotal += answers;
    starsTotal += stars;
    responsesTotal += row.responses;
    askedTotal += row.peopleAsked;

    const month = monthKeyOf(row.startMs);
    const stats = monthStats.get(month) || { answers: 0, stars: 0, responses: 0 };
    stats.answers += answers;
    stats.stars += stars;
    stats.responses += row.responses;
    monthStats.set(month, stats);

    return {
      key: row.key,
      kind: row.kind,
      sourceId: row.sourceId,
      name,
      startMs: row.startMs,
      peopleAsked: row.peopleAsked,
      responses: row.responses,
      answers,
      avgRating: average(stars, answers),
      comments: (details.comments.get(row.key) || []).length,
      questions,
      commentList: [...(details.comments.get(row.key) || [])],
    };
  });
  rows.sort((a, b) => b.startMs - a.startMs || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const comments = rows.flatMap((row) =>
    row.commentList.map((text, index) => ({
      key: `${row.key}#${index}`,
      sessionKey: row.key,
      kind: row.kind,
      sourceId: row.sourceId,
      sessionName: row.name,
      startMs: row.startMs,
      text,
    }))
  );

  // --- by question: the questions' own order ---------------------------------------------------
  const questions = details.questions
    .map((q) => {
      const total = periodByQuestion.get(q.id) || { answers: 0, stars: 0 };
      return {
        id: q.id,
        textEn: q.textEn,
        textLt: q.textLt,
        position: q.position,
        current: q.current,
        retired: !q.current,
        answers: total.answers,
        avgRating: average(total.stars, total.answers),
      };
    })
    .filter((q) => q.current || q.answers > 0);

  // --- monthly average -------------------------------------------------------------------------
  const thisMonth = monthKeyOf(nowMs);
  const series = monthsOf(period).map((key) => {
    const stats = monthStats.get(key) || { answers: 0, stars: 0, responses: 0 };
    const monthIndex = Number(key.slice(5, 7)) - 1;
    return {
      key,
      label: MONTH_SHORT[monthIndex],
      isFuture: key > thisMonth,
      isPartial: key === thisMonth,
      value: average(stats.stars, stats.answers),
      answers: stats.answers,
      responses: stats.responses,
    };
  });

  return {
    available: true,
    totals: {
      responses: responsesTotal,
      answers: answersTotal,
      avgRating: average(starsTotal, answersTotal),
      peopleAsked: askedTotal,
      responseRate: askedTotal > 0 ? Math.min(100, pct(responsesTotal, askedTotal)) : null,
      sessions: rows.length,
      sessionsWithFeedback: rows.filter((row) => row.responses > 0).length,
      comments: comments.length,
    },
    questions,
    sessions: rows,
    comments,
    series,
  };
};
