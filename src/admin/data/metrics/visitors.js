// Everyone who comes: visits, unique people and time in the center, by group and over time.
// A visit is one room check-in (attendance: the booking's length, at most 8 h) or, in the older
// records, one entrance tap-in to tap-out. A visit belongs to the period / bucket that contains
// its start, and its whole length is credited there. Old entrance visits by deleted accounts
// ("unattributed") never enter a total; a check-in of a deleted account keeps its role.
// Website sign-ups (public.guests) are visitors too, in their own group "Guests (website)":
// each sign-up is one visit by one person, on its sign-up day, with no hours.
import { ROLE_LABELS, VISITOR_GROUPS, VISIT_MAX_MIN, WEB_GUEST } from '../constants.js';
import { isoWeekdayOf } from '../period.js';
import { fmt } from '../../format.js';
import { WEEKDAY_LONG, WEEKDAY_SHORT, hoursOf, inPeriod, makeSeries, median, pct } from './shared.js';

const plural = (n, one, many) => `${fmt.int(n)} ${n === 1 ? one : many}`;

// Why totals differ from raw tap counts — one sentence per cleaning rule that applied in
// this period, and nothing when it did not. Shown as "Data notes" on Overview and Students.
const buildDataNotes = (quality, typicalVisitMin) => {
  const { imputedVisits, cappedVisits, unattributedVisits, droppedShort, mergedRows, replacedTaps } = quality;
  const visits = (n) => plural(n, 'visit', 'visits');
  const notes = [];
  if (imputedVisits > 0) {
    const typical = fmt.duration(typicalVisitMin);
    const counted = imputedVisits === 1 ? 'it is counted' : 'they are counted';
    notes.push(`${visits(imputedVisits)} at the entrance had no tap-out; ${counted} with the typical visit length of ${typical}.`);
  }
  if (cappedVisits > 0) {
    const limit = fmt.duration(VISIT_MAX_MIN);
    const counted = cappedVisits === 1 ? 'it is counted' : 'they are counted';
    notes.push(`${visits(cappedVisits)} lasted longer than ${limit}; ${counted} as ${limit}.`);
  }
  if (unattributedVisits > 0) {
    const verb = unattributedVisits === 1 ? 'is' : 'are';
    notes.push(`${visits(unattributedVisits)} by deleted accounts ${verb} not included.`);
  }
  const taps = [];
  if (droppedShort > 0) {
    const what = plural(droppedShort, 'accidental entrance tap', 'accidental entrance taps');
    taps.push(`${what} under 1 minute ${droppedShort === 1 ? 'was' : 'were'} ignored`);
  }
  if (mergedRows > 0) {
    taps.push(`${plural(mergedRows, 'double tap', 'double taps')} ${mergedRows === 1 ? 'was' : 'were'} merged`);
  }
  if (taps.length > 0) notes.push(`${taps.join('; ')}.`);
  if (replacedTaps > 0) {
    const what = plural(replacedTaps, 'entrance visit', 'entrance visits');
    notes.push(`${what} of people who also checked in at a session that day ${replacedTaps === 1 ? 'is' : 'are'} not counted again.`);
  }
  return notes;
};

export const computeVisitors = (ds, ref, period) => {
  const visits = (ds?.visits || []).filter((visit) => inPeriod(visit.entryMs, period));
  const signUps = (ds?.guestRegs || []).filter((reg) => inPeriod(reg.ms, period));

  const roleStats = new Map(VISITOR_GROUPS.map((role) => [role, { visits: 0, minutes: 0, people: new Set() }]));
  const people = new Set();
  const perDay = new Map();
  const perWeekday = new Array(8).fill(0);
  let minutes = 0;
  let imputedVisits = 0;
  let cappedVisits = 0;
  let mergedRows = 0;

  // series.hours is STUDENT time — the "Training hours" of every page — so the chart adds
  // up to the Training hours tile. series.personHours is the time of all roles.
  const { rows: series, indexOf } = makeSeries(period, ['visits', 'studentVisits']);
  const bucketPeople = series.map(() => new Set());
  const bucketMinutes = series.map(() => 0);
  const bucketStudentMinutes = series.map(() => 0);

  visits.forEach((visit) => {
    minutes += visit.durationMin;
    people.add(visit.userId);
    perDay.set(visit.dayKey, (perDay.get(visit.dayKey) || 0) + 1);
    perWeekday[isoWeekdayOf(visit.entryMs)] += 1;
    if (visit.imputed) imputedVisits += 1;
    if (visit.capped) cappedVisits += 1;
    mergedRows += visit.rawCount - 1;

    const role = roleStats.get(visit.role);
    if (role) {
      role.visits += 1;
      role.minutes += visit.durationMin;
      role.people.add(visit.userId);
    }

    const index = indexOf(visit.entryMs);
    if (index < 0) return;
    series[index].visits += 1;
    bucketPeople[index].add(visit.userId);
    bucketMinutes[index] += visit.durationMin;
    if (visit.role === 'student') {
      series[index].studentVisits += 1;
      bucketStudentMinutes[index] += visit.durationMin;
    }
  });

  // Website sign-ups: anonymous, so each one is a person of its own; no time in the center.
  const signUpStats = roleStats.get(WEB_GUEST);
  signUps.forEach((reg) => {
    const person = `${WEB_GUEST}:${reg.id}`;
    people.add(person);
    perDay.set(reg.dayKey, (perDay.get(reg.dayKey) || 0) + 1);
    perWeekday[isoWeekdayOf(reg.ms)] += 1;
    signUpStats.visits += 1;
    signUpStats.people.add(person);
    const index = indexOf(reg.ms);
    if (index < 0) return;
    series[index].visits += 1;
    bucketPeople[index].add(person);
  });

  series.forEach((row, index) => {
    row.unique = row.isFuture ? null : bucketPeople[index].size;
    row.hours = row.isFuture ? null : hoursOf(bucketStudentMinutes[index]);
    row.personHours = row.isFuture ? null : hoursOf(bucketMinutes[index]);
  });

  // Active days in date order. Busiest day: the earliest one wins a tie.
  const byDay = [...perDay.keys()].sort().map((date) => ({ date, visits: perDay.get(date) }));
  let peakDay = null;
  byDay.forEach((day) => {
    if (!peakDay || day.visits > peakDay.visits) peakDay = { date: day.date, visits: day.visits };
  });

  const medianMin = median(visits.map((visit) => visit.durationMin));
  const unattributedItems = (ds?.unattributed?.items || []).filter((visit) => inPeriod(visit.entryMs, period));
  const droppedShort = (ds?.quality?.shortTapMs || []).filter((ms) => inPeriod(ms, period)).length;
  const replacedTaps = (ds?.quality?.replacedTapMs || []).filter((ms) => inPeriod(ms, period)).length;

  const quality = {
    imputedVisits,
    imputedPct: pct(imputedVisits, visits.length),
    cappedVisits,
    mergedRows,
    droppedShort,
    unattributedVisits: unattributedItems.length,
    replacedTaps,
  };

  return {
    totals: {
      visits: visits.length + signUps.length,
      uniqueVisitors: people.size,
      personHours: hoursOf(minutes),
      medianVisitMin: medianMin === null ? null : Math.round(medianMin),
      activeDays: perDay.size,
      peakDay,
    },
    // Every role, then "Guests (website)" (hours null: a sign-up records no time).
    byRole: VISITOR_GROUPS.map((role) => {
      const stats = roleStats.get(role);
      return {
        role,
        label: ROLE_LABELS[role],
        visits: stats.visits,
        unique: stats.people.size,
        hours: role === WEB_GUEST ? null : hoursOf(stats.minutes),
      };
    }),
    unattributed: {
      visits: unattributedItems.length,
      people: new Set(unattributedItems.map((visit) => visit.userId)).size,
    },
    series,
    byDay,
    byWeekday: WEEKDAY_SHORT.map((label, index) => ({
      isoWeekday: index + 1,
      label,
      longLabel: WEEKDAY_LONG[index],
      visits: perWeekday[index + 1],
    })),
    quality,
    dataNotes: buildDataNotes(quality, ds?.baselines?.visitMedianMin),
  };
};
