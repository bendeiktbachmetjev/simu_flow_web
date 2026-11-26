// Visitors from outside: anonymous registrations from the public sign-in form on the website
// (country and institution only — no names, not accounts, not linked to events or check-ins,
// shared by every university using SimuFlow) and the events the center organised, with the
// people who checked in to each of them, by role.
import { PRIVACY_MIN_PEOPLE, ROLE_ORDER } from '../constants.js';
import { bookingRating } from './feedback.js';
import { NOT_SPECIFIED } from '../normalize.js';
import { eventTotals, eventsInPeriod, hoursOf, inPeriod, makeSeries, pct, shareText } from './shared.js';

// The center is in Lithuania; every other stated country counts as "from abroad".
const HOME_COUNTRY = 'Lithuania';

const isAbroad = (country) => country !== HOME_COUNTRY && country !== NOT_SPECIFIED;

export const computeGuests = (ds, ref, period, { topN = 10 } = {}) => {
  const regs = (ds?.guestRegs || []).filter((reg) => inPeriod(reg.ms, period));
  const events = eventsInPeriod(ds, period);

  const { rows: series, indexOf } = makeSeries(period, ['registrations', 'abroad']);
  const perCountry = new Map();
  const perAffiliation = new Map();
  let abroad = 0;

  regs.forEach((reg) => {
    const fromAbroad = isAbroad(reg.country);
    if (fromAbroad) abroad += 1;
    perCountry.set(reg.country, (perCountry.get(reg.country) || 0) + 1);
    if (!perAffiliation.has(reg.affiliationKey)) {
      perAffiliation.set(reg.affiliationKey, { affiliation: reg.affiliation, registrations: 0 });
    }
    perAffiliation.get(reg.affiliationKey).registrations += 1;

    const index = indexOf(reg.ms);
    if (index < 0) return;
    series[index].registrations += 1;
    if (fromAbroad) series[index].abroad += 1;
  });

  const byCount = (labelKey) => (a, b) =>
    b.registrations - a.registrations || a[labelKey].localeCompare(b[labelKey]);

  const byCountry = [...perCountry.entries()]
    .map(([country, registrations]) => ({ country, registrations, pct: pct(registrations, regs.length) }))
    .sort(byCount('country'));

  // Institutions are free text. One with fewer than 3 registrations could point at a person,
  // so it is only counted in "other institutions" — together with everything below the top N.
  const institutions = [...perAffiliation.values()].sort(byCount('affiliation'));
  const named = institutions.filter((row) => row.registrations >= PRIVACY_MIN_PEOPLE);
  const byAffiliation = named.slice(0, Math.max(0, topN));
  const shown = byAffiliation.reduce((total, row) => total + row.registrations, 0);

  // People checked in to these events (one per person and event), by role.
  const eventAttendeesByRole = Object.fromEntries(ROLE_ORDER.map((role) => [role, 0]));
  let eventAttendees = 0;
  events.forEach((event) => {
    eventAttendees += event.attendees || 0;
    ROLE_ORDER.forEach((role) => {
      eventAttendeesByRole[role] += event.attendeesByRole?.[role] || 0;
    });
  });

  return {
    totals: {
      registrations: regs.length,
      countries: [...perCountry.keys()].filter((country) => country !== NOT_SPECIFIED).length,
      abroad,
      abroadPct: pct(abroad, regs.length),
      abroadText: shareText(abroad, regs.length),
      ...eventTotals(events),
      eventAttendees,
      eventAttendeesByRole,
    },
    series,
    byCountry,
    byAffiliation,
    otherAffiliations: {
      count: institutions.length - byAffiliation.length,
      registrations: regs.length - shown,
    },
    // Newest first.
    events: [...events]
      .sort((a, b) => b.startMs - a.startMs)
      .map((event) => ({
        id: event.id,
        title: event.title,
        startMs: event.startMs,
        endMs: event.endMs,
        hours: hoursOf(event.durationMin),
        simulatorsBooked: event.simNumbers.length,
        roomsBooked: event.roomNames.length,
        attendees: event.attendees || 0,
        attendeesByRole: event.attendeesByRole
          ? { ...event.attendeesByRole }
          : Object.fromEntries(ROLE_ORDER.map((role) => [role, 0])),
        ...bookingRating(ds, 'event', event.id),
        status: event.status,
      })),
  };
};
