// Feedback: the anonymous star ratings (1–5) people give after a class or event they checked in
// to. A response belongs to the period that contains the start of the booking it rates.
//   average rating = mean of every star answer in the period (all questions together)
import { inPeriod, round1 } from './shared.js';

const average = (sum, count) => (count > 0 ? round1(sum / count) : null);

export const computeFeedback = (ds, ref, period) => {
  const responses = (ds?.feedback?.responses || []).filter((item) => inPeriod(item.startMs, period));
  let sum = 0;
  let count = 0;
  const bookings = new Set();
  responses.forEach((item) => {
    sum += item.sum;
    count += item.count;
    bookings.add(item.key);
  });
  return {
    totals: {
      responses: responses.length,
      ratings: count,
      avgRating: average(sum, count),
      bookingsRated: bookings.size,
    },
  };
};

// Rating of one class or event, whatever the period: { avgRating, responses }, or nulls when
// nobody has rated it.
export const bookingRating = (ds, kind, id) => {
  const booking = ds?.feedback?.byBooking?.get(`${kind}:${id}`);
  if (!booking) return { avgRating: null, responses: 0 };
  return { avgRating: average(booking.sum, booking.count), responses: booking.responses };
};
