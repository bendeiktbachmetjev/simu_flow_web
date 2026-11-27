// feedback_details (migration 049) → the validated material of the Feedback section.
// The database hands out no single response: per booking only sums (responses, answers and stars
// per question) and the comments as anonymous text, shuffled. Junk rows are dropped the way
// buildFeedback drops them, so one odd row can never break the page.
//   raw = { questions: [{ id, text_lt, text_en, position, current }],
//           bookings:  [{ source_kind, source_id, title, starts_at, responses, comments }],
//           ratings:   [{ source_kind, source_id, question_id, count, rating_sum }],
//           comments:  [{ source_kind, source_id, comment }] }
// A booking's feedback belongs to the period that contains its start, like the booking itself.
import { dayKeyOf, toMs } from '../period.js';
import { bookingKey } from './attendance.js';

const KINDS = new Set(['class', 'event']);
const list = (value) => (Array.isArray(value) ? value : []);
const count = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const keyOf = (row) => (row && KINDS.has(row.source_kind) && row.source_id != null ? bookingKey(row.source_kind, row.source_id) : null);

/**
 * → { available, questions, bookings, ratings, comments }
 *   questions: [{ id, textEn, textLt, position, current }] in the order received (the database
 *              orders them like the form)
 *   bookings:  Map bookingKey → { kind, sourceId, key, title, startMs, dayKey, responses, comments }
 *   ratings:   Map bookingKey → Map questionId → { count, ratingSum }
 *   comments:  Map bookingKey → [text, …] in the order received (never sorted)
 * available = false when raw is not an object (the call failed or was not made).
 * options.isCounted(dayKey): false drops a booking (and its rows) before the counted window.
 */
export const buildFeedbackDetails = (raw, { isCounted = () => true } = {}) => {
  const available = raw !== null && typeof raw === 'object' && !Array.isArray(raw);
  const questions = [];
  const bookings = new Map();
  const ratings = new Map();
  const comments = new Map();
  if (!available) return { available, questions, bookings, ratings, comments };

  const questionIds = new Set();
  list(raw.questions).forEach((row) => {
    if (!row || row.id == null || questionIds.has(row.id)) return;
    questionIds.add(row.id);
    const position = Number(row.position);
    questions.push({
      id: row.id,
      textEn: text(row.text_en),
      textLt: text(row.text_lt),
      position: Number.isFinite(position) ? position : null,
      current: row.current === true,
    });
  });

  list(raw.bookings).forEach((row) => {
    const key = keyOf(row);
    const startMs = toMs(row?.starts_at);
    const responses = count(row?.responses);
    if (!key || bookings.has(key) || !Number.isFinite(startMs) || responses === null) return;
    const dayKey = dayKeyOf(startMs);
    if (!isCounted(dayKey)) return;
    bookings.set(key, {
      kind: row.source_kind,
      sourceId: row.source_id,
      key,
      title: text(row.title) || null,
      startMs,
      dayKey,
      responses,
      comments: count(row.comments) ?? 0,
    });
  });

  list(raw.ratings).forEach((row) => {
    const key = keyOf(row);
    const answers = count(row?.count);
    const ratingSum = count(row?.rating_sum);
    if (!key || !bookings.has(key) || !questionIds.has(row.question_id) || answers === null || ratingSum === null) return;
    if (!ratings.has(key)) ratings.set(key, new Map());
    const perQuestion = ratings.get(key);
    const known = perQuestion.get(row.question_id);
    if (known) {
      // One row per booking and question is the contract; a repeat is added rather than lost.
      known.count += answers;
      known.ratingSum += ratingSum;
    } else {
      perQuestion.set(row.question_id, { count: answers, ratingSum });
    }
  });

  list(raw.comments).forEach((row) => {
    const key = keyOf(row);
    if (!key || !bookings.has(key) || !text(row.comment)) return;
    if (!comments.has(key)) comments.set(key, []);
    comments.get(key).push(row.comment); // plain text as typed; shown with its line breaks
  });

  return { available, questions, bookings, ratings, comments };
};
