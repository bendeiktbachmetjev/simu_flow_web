// feedback_ratings rows (migration 047) → star ratings per booking.
// The database never hands out single responses (they could point at a person): each row is the
// sum for one class or event — { source_kind, source_id, starts_at, responses, answers,
// rating_sum }. A booking's average is rating_sum / answers; a period's average is the sum of
// rating_sum over the sum of answers (weighted by answers, never an average of averages).
// A booking's feedback belongs to the period that contains its start, like the booking itself.
import { dayKeyOf, toMs } from '../period.js';
import { compareIds } from './visits.js';
import { bookingKey } from './attendance.js';

const KINDS = new Set(['class', 'event']);
const count = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * rows: feedback_ratings rows, or null when the call failed.
 * → { available, items: [{ kind, sourceId, key, startMs, dayKey, responses, answers, ratingSum }], byBooking }
 * available = false: the numbers could not be loaded, so pages say "no data" instead of "none".
 */
export const buildFeedback = (rows) => {
  const available = Array.isArray(rows);
  const byBooking = new Map();
  (available ? rows : []).forEach((row) => {
    if (!row || !KINDS.has(row.source_kind) || row.source_id == null) return;
    const startMs = toMs(row.starts_at);
    const responses = count(row.responses);
    const answers = count(row.answers);
    const ratingSum = count(row.rating_sum);
    if (!Number.isFinite(startMs) || responses === null || answers === null || ratingSum === null) return;
    const key = bookingKey(row.source_kind, row.source_id);
    const known = byBooking.get(key);
    if (known) {
      // One row per booking is the contract; a repeat is added rather than lost.
      known.responses += responses;
      known.answers += answers;
      known.ratingSum += ratingSum;
      return;
    }
    byBooking.set(key, {
      kind: row.source_kind,
      sourceId: row.source_id,
      key,
      startMs,
      dayKey: dayKeyOf(startMs),
      responses,
      answers,
      ratingSum,
    });
  });
  const items = [...byBooking.values()].sort((a, b) => a.startMs - b.startMs || compareIds(a.key, b.key));
  return { available, items, byBooking };
};
