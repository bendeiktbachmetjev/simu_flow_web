// One way to name a class or event wherever a page lists sessions (Feedback, simulator history).
import { CLASS_LABEL, UNTITLED_EVENT, classLabel } from '../clean/bookings.js';
import { bookingKey } from '../clean/attendance.js';

const FALLBACK_NAME = { class: CLASS_LABEL, event: 'Event' };

// Name of a session (never a teacher's name): the live booking's own name (an event's name, a
// lesson's title); else the title stored on its check-ins; else the title stored with its
// feedback; else, for a lesson that still exists with a known year, "Year 3 class" (the live
// strip's label); else "Class" / "Event".
export const makeSessionNamer = (ds) => {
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
