// Every "how we count" text of the admin analytics, in one place.
//   short — the one-line hint under a card title (exact wording of the page specs)
//   long  — optional second paragraph for the (i) popover and the print appendix
//   template — a `short` with {placeholders}; fill it with fillHint()
// Plain language on purpose: the readers are the center's administrator and the dean.

const BOOKED_VS_USED =
  'Booked = calendar reservations up to today. Used = booked time of classes and events that someone checked in to (older records: NFC sessions on the simulator).';
const CLASSES_BY_CLINIC =
  'A class counts once for each clinic of its teacher, so rows can add up to more than the total.';
const ROOMS_HEAT =
  'From bookings, not live use. Colour is relative to the busiest slot; the number is the true share of room-hours booked.';
const OVER_TIME =
  'Visits by day, week or month of the session (a website sign-up: of the sign-up). A person active in two buckets is counted once in each.';
const LIVE_NOW =
  'Booked = a class or event covers this minute. In use = a running class or event that lists the simulator or room and has at least one check-in (a booked room nobody has checked in to yet is only booked). Free = not booked. Inside = people checked in to a class or event that has not ended yet.';

export const DEFINITIONS = {
  // --- Right now (Overview strip, Simulators live card) --------------------------------------
  liveNow: {
    short: LIVE_NOW,
    long: 'People check in by holding their phone to the NFC tag of the room. Older app versions still record entrance taps and simulator sessions: an open simulator session also shows the simulator as in use, even when nothing is booked. A tap-in older than 8 hours, or a simulator session older than 4 hours, is treated as a forgotten tap-out and not shown as running.',
  },

  // --- Overview: headline numbers ------------------------------------------------------------
  studentVisits: {
    short: 'One visit = one check-in at a class or event (the student taps the NFC tag in the room).',
    long: 'A visit belongs to the day of the session. Older records came from entrance taps; on a day a student also checked in at a session, those taps are not counted again. Entrance visits by accounts that were deleted since are left out; a check-in of a deleted account still counts.',
  },
  uniqueStudents: {
    short:
      'Different students who came at least once. The share is of students registered in the app, not of the whole faculty.',
    long: 'A student who came ten times counts once. Registered = student accounts of this university in SimuFlow today.',
  },
  classesHeld: {
    short: 'Held = at least one person checked in to the class.',
    long: "Classes from before check-ins (or with none) still count as held when the older NFC records show activity: simulator use, the teacher on site, or the class's students on site. A class with none of this is 'no activity recorded' — not the same as cancelled: cancelled classes are deleted. Classes that have not started yet are 'upcoming'.",
  },
  utilisation: {
    short:
      'Booked time of classes and events that someone checked in to ÷ open hours (Mon–Fri 08–20, up to today). Public holidays are not excluded.',
    long: 'This is no longer measured on the device: a simulator counts as used for the whole booked time (at most 8 h per booking) of every class or event it was booked for and someone checked in to. Overlapping bookings of one simulator count once. Older NFC sessions on the simulator are added, without counting the same time twice. Every simulator is assumed available on every working day since recording began.',
  },
  trainingHours: {
    short:
      'Booked length of every class or event a student checked in to (at most 8 h each).',
    long: 'Not measured time: a check-in credits the scheduled length of the session, on its day. Older records are time inside the center from entrance taps (a typical visit length when a student forgot to tap out). Simulator hours are a different measure and are never added to training hours.',
  },

  // --- Overview: blocks ---------------------------------------------------------------------------
  activityOverTime: { short: OVER_TIME },
  highlights: { short: 'Computed from the numbers on this page.' },
  whoVisits: {
    short:
      'Everyone who checked in, by role. Guests (app) = guest accounts in the app. Guests (website) = sign-ups on the public form: one visit each, no hours.',
  },
  studentsByYear: { short: "Year as written in the student's profile today." },
  classesByClinic: { short: CLASSES_BY_CLINIC },
  bookedVsUsed: { short: BOOKED_VS_USED },
  roomsHeat: { short: ROOMS_HEAT },
  feedback: {
    short:
      'After a session, people who checked in rate it with 1–5 stars. Average of every star answer of the sessions in this period. Anonymous.',
  },
  comingLater: {
    short: 'Coming later: cost per student. SimuFlow does not collect this data yet.',
  },

  // --- Students -------------------------------------------------------------------------------------
  reach: {
    short: 'Of students registered in SimuFlow today. Real year-group sizes are not in the system.',
  },
  studentVisitsOverTime: { short: OVER_TIME },
  byYearOfStudy: {
    short:
      "Year as written in the student's profile today. Reach = visited ÷ registered in the app for that year.",
  },
  byFaculty: {
    short:
      "Faculty as typed at registration, cleaned up ('Medicina' → 'Medicine'). SimuFlow has no study-programme field yet. Faculties with fewer than 3 students are merged into Other.",
  },
  visitFrequency: { short: 'Number of visits per student in this period.' },
  dataNotes: { short: 'Why totals may differ from the raw records.' },

  // --- Classes --------------------------------------------------------------------------------------
  heldInferred: {
    short: 'Held = at least one person checked in. Older classes: inferred from NFC activity.',
    long: "For classes with no check-in, the older evidence still counts: a simulator session on a booked simulator, an entrance visit of the teacher, or of a student of the class's year and group — each inside the planned time.",
  },
  classesOverTime: {
    short:
      "'No activity recorded' is not the same as cancelled: cancelled classes are deleted and cannot be counted.",
  },
  whoOrganises: {
    short: 'Guest events are created by center staff; classes by teachers in the app.',
  },
  classesByYear: { short: 'Year chosen by the teacher when planning.' },
  classList: {
    short: 'Attendees = people checked in. Rating = average stars of their feedback. Older evidence comes from NFC taps inside the class time.',
  },
  classesNotRecorded: {
    short: 'Class type (BLS, ALS, OSCE…) and cancellations are not recorded in SimuFlow yet.',
  },

  // --- Simulators -----------------------------------------------------------------------------------
  realUse: {
    short:
      'Used = booked time of sessions someone checked in to, not time measured on the device. A group on one simulator counts once.',
  },
  simulatorHoursOverTime: {
    short: 'Hours of attended bookings per simulator (older records: NFC session time), not person-hours.',
  },
  // --- Feedback -------------------------------------------------------------------------------------
  feedbackSource: {
    short:
      'After a class or event ends, the students, residents and guests who checked in are asked to rate it with 1–5 stars and may leave a comment. Answers are anonymous: no name is stored with them.',
    long: 'In a small session the answers may still be recognisable, so read them with care. A session’s feedback belongs to the period in which the session started. People can answer from the end of a session until 14 days after it, so recent sessions keep growing.',
  },
  feedbackRate: {
    short:
      'Responses ÷ people asked. People asked = students, residents and guests who checked in to a session that has ended (teachers and admins are not asked).',
    long: 'Each person answers a session once. Recent sessions are still open for answers (14 days), so their rate can still go up.',
  },
  feedbackAverage: {
    short: 'All stars of the period ÷ the number of answers, so a session with more answers weighs more.',
  },
  feedbackByQuestion: {
    short: 'Average stars per question in this period. "—" = nobody answered it yet. Questions no longer asked show only when they have answers.',
  },
  feedbackSessions: {
    short: 'Ended sessions in this period that someone could be asked about, and every session with feedback. Open a row for its questions and comments.',
  },
  feedbackComments: {
    short: 'Comments as written, newest session first. They carry no name; in a small session they may still be recognisable.',
  },
  lastBookedIn: {
    short:
      'Where the simulators are = the room(s) of each simulator’s latest class or event that has started. It does not follow the period filter: it always looks at everything recorded up to now.',
    long: 'It comes from the calendar, not from a tag on the device. A session that booked two rooms shows both, because the system does not know in which of them the simulator stood. "now" = that session is still running. A simulator’s history lists all its started classes and events, newest first, with how many people checked in. "Last used" in the table below counts only sessions people checked in to, in the selected period.',
  },
  personHours: {
    short:
      'Time each person spent on a simulator: every person checked in to a class or event gets its booked length (at most 8 h) on each of its simulators.',
    long: 'One hour on a bronchoscope with three people checked in is 1 simulator hour, 3 sessions and 3 person-hours. Person-hours can therefore be larger than simulator hours: they count people, not the device. They are not a load figure — the use % stays based on simulator hours. Older NFC sessions count their own length, one person each.',
  },
  bookedByClinic: {
    short: 'Booked simulator-hours of a class are credited to every clinic of its teacher.',
  },
  simulatorsNotRecorded: {
    short:
      'Downtime and maintenance are not recorded yet; every simulator is assumed available every weekday 08–20.',
  },

  // --- Rooms ----------------------------------------------------------------------------------------
  roomsSource: {
    short:
      'Occupancy, the heatmap and the ranking come from calendar bookings (classes + events), whether or not anyone came. "Rooms by people checked in" comes from check-ins at the room’s NFC tag.',
  },
  roomsFreeNow: {
    short: 'Booked = a class or event covers this minute. In use = it has started and someone checked in. Free = not booked.',
  },
  roomsAttendance: {
    short:
      'People checked in = check-ins at the room’s tag. Sessions attended = classes and events that list the room and had at least one check-in. Attended hours = their booked length, at most 8 h each.',
    long: 'Older records have no room for a visit, so these figures begin with the first check-in. A check-in the organiser added by hand counts for the session’s room when it has only one; otherwise it is shown as "room not recorded". Rooms that no longer exist are listed as unlisted.',
  },
  roomOccupancy: {
    short: 'Overlapping bookings of one room are merged; hours outside Mon–Fri 08–20 are not counted.',
    template:
      'Overlapping bookings of one room are merged; hours outside Mon–Fri 08–20 are not counted ({outsideHours} in this period).',
  },
  roomsRanking: {
    short: "Old room names that no longer exist are listed as 'Unlisted rooms' and left out of the %.",
  },

  // --- Guests ---------------------------------------------------------------------------------------
  guestsSource: {
    short:
      'Guest registrations come from the public sign-in form on the website. They are not accounts and are not linked to events or check-ins, and the form is shared by every university using SimuFlow.',
  },
  guestRegistrations: { short: 'Registrations = filled sign-in forms. Each one also counts as one visit by "Guests (website)".' },
  guestsByCountry: { short: 'Country as chosen in the form.' },
  guestsByInstitution: {
    short: 'Free text, cleaned up; institutions with fewer than 3 people are merged.',
  },
  guestEvents: {
    short: 'Created by center staff in the calendar. Attendees = people who checked in, by role.',
  },
};

// DEFINITIONS[key].template with its {placeholders} filled in, e.g.
// fillHint('roomOccupancy', { outsideHours: '12 h' }). Falls back to `short` when the key has
// no template or a value is missing, so a sentence never shows a raw placeholder.
export const fillHint = (key, values = {}) => {
  const definition = DEFINITIONS[key];
  if (!definition) return '';
  if (!definition.template) return definition.short;
  let complete = true;
  const text = definition.template.replace(/\{(\w+)\}/g, (match, name) => {
    const value = values[name];
    if (value === null || value === undefined || value === '') {
      complete = false;
      return match;
    }
    return String(value);
  });
  return complete ? text : definition.short;
};
