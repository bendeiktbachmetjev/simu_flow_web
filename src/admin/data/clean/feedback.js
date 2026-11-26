// feedback_responses + feedback_answers (migration 047) → anonymous ratings per booking.
// Nothing here can point at a person: a response has no user id and no time finer than a day.
// A response belongs to the period that contains the START of the booking it rates, the same
// day a class or an event is counted on.
import { dayKeyOf, toMs } from '../period.js';
import { compareIds } from './visits.js';
import { bookingKey } from './attendance.js';

const KINDS = new Set(['class', 'event']);

/**
 * responses: [{ id, source_kind, source_id, starts_at, created_on, person_role }]
 * answers:   [{ response_id, question_id, rating }]
 * → { responses: [{ id, kind, sourceId, key, startMs, dayKey, role, sum, count }], byBooking }
 *   byBooking: Map bookingKey → { responses, sum, count } (sum / count = the average rating).
 * Ratings outside 1–5 and answers of unknown responses are ignored; a response without a valid
 * answer still counts as a response (it may carry only a comment).
 */
export const buildFeedback = (responseRows, answerRows) => {
  const responses = [];
  const byId = new Map();
  (responseRows || []).forEach((row) => {
    if (!row || row.id == null || byId.has(row.id) || !KINDS.has(row.source_kind) || row.source_id == null) return;
    const startMs = toMs(row.starts_at);
    if (!Number.isFinite(startMs)) return;
    const item = {
      id: row.id,
      kind: row.source_kind,
      sourceId: row.source_id,
      key: bookingKey(row.source_kind, row.source_id),
      startMs,
      dayKey: dayKeyOf(startMs),
      role: typeof row.person_role === 'string' ? row.person_role : null,
      sum: 0,
      count: 0,
    };
    byId.set(row.id, item);
    responses.push(item);
  });

  (answerRows || []).forEach((row) => {
    const item = row ? byId.get(row.response_id) : null;
    const rating = Number(row?.rating);
    if (!item || !Number.isInteger(rating) || rating < 1 || rating > 5) return;
    item.sum += rating;
    item.count += 1;
  });

  responses.sort((a, b) => a.startMs - b.startMs || compareIds(a.id, b.id));

  const byBooking = new Map();
  responses.forEach((item) => {
    if (!byBooking.has(item.key)) byBooking.set(item.key, { responses: 0, sum: 0, count: 0 });
    const booking = byBooking.get(item.key);
    booking.responses += 1;
    booking.sum += item.sum;
    booking.count += item.count;
  });

  return { responses, byBooking };
};
