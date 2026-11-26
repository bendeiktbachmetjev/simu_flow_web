// Feedback: the anonymous star ratings (1–5) people give after a class or event they checked in
// to, as sums per booking (feedback_ratings). A booking's ratings belong to the period that
// contains its start.
//   average rating = all star answers of the period's bookings ÷ their number (weighted by
//                    answers, not an average of booking averages)
// When the ratings could not be loaded, every figure is null ("no data", not "none").
import { inPeriod, round1 } from './shared.js';

const average = (sum, count) => (count > 0 ? round1(sum / count) : null);

export const computeFeedback = (ds, ref, period) => {
  const available = ds?.feedback?.available === true;
  if (!available) {
    return { totals: { available, responses: null, ratings: null, avgRating: null, bookingsRated: null } };
  }
  let responses = 0;
  let answers = 0;
  let ratingSum = 0;
  let bookingsRated = 0;
  (ds.feedback.items || []).forEach((item) => {
    if (!inPeriod(item.startMs, period)) return;
    responses += item.responses;
    answers += item.answers;
    ratingSum += item.ratingSum;
    if (item.responses > 0) bookingsRated += 1;
  });
  return {
    totals: { available, responses, ratings: answers, avgRating: average(ratingSum, answers), bookingsRated },
  };
};

// Rating of one class or event, whatever the period: { avgRating, responses }. Nobody rated it:
// { null, 0 }; the ratings could not be loaded: { null, null }.
export const bookingRating = (ds, kind, id) => {
  if (ds?.feedback?.available !== true) return { avgRating: null, responses: null };
  const booking = ds.feedback.byBooking.get(`${kind}:${id}`);
  if (!booking) return { avgRating: null, responses: 0 };
  return { avgRating: average(booking.ratingSum, booking.answers), responses: booking.responses };
};
