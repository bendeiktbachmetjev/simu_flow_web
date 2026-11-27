// The activity tables, full history, loaded once per session (all-or-nothing).
// H1–H5 are not scoped by RLS and three have no university column, so each one is scoped
// through the Reference: people by id, simulator sessions by simulator, classes by teacher.
// H6 (room check-ins, migration 046) carries the university and is filtered on it. H7 is the
// feedback of the admin's own university as one sum per booking (rpc feedback_ratings, 047);
// H8 is the material of the Feedback section (rpc feedback_details, 049): sums per booking and
// question, and the comments. Single responses are never readable, so nothing here can point at
// who wrote one.
// Privacy: no names, no e-mails, no class notes and never the event access code. Feedback
// comments are loaded only through feedback_details, as anonymous text with the session they
// belong to (no person, no date of their own), and are shown only in the Feedback section and its
// export.
import { supabase } from '../../lib/supabase';
import { DataError } from './errors.js';
import { STATS_START_DATE } from './constants.js';
import { dateToMs } from './period.js';
import { allOrNothing, fetchAllPages, fetchInChunks, fetchSoft } from './query.js';

// Feedback exists only for bookings that have ended; the upper bound just has to lie beyond
// every booking a page can show.
const FEEDBACK_AHEAD_MS = 400 * 24 * 60 * 60 * 1000;

/**
 * → raw = { centerSessions, simSessions, schedules, events, guests, attendance, feedbackRatings, feedbackDetails }
 * Rows keep the exact database column names; buildDataset does all cleaning.
 * feedbackRatings / feedbackDetails are null when that one call failed (old database, no
 * permission); the rest of the load does not depend on them.
 */
export async function loadHistory(ref, signal) {
  if (!ref?.university) throw new DataError('NO_UNIVERSITY');
  // One window for both feedback calls, so they always cover the same bookings.
  const feedbackFrom = new Date(dateToMs(STATS_START_DATE)).toISOString();
  const feedbackTo = new Date(Date.now() + FEEDBACK_AHEAD_MS).toISOString();
  const university = ref.university;
  const simulatorIds = ref.simulators.map((simulator) => simulator.id);
  const teacherIds = ref.teachers.map((teacher) => teacher.id);

  try {
    const [
      centerSessions, simSessions, schedules, events, guests, attendance, feedback, details,
    ] = await allOrNothing(signal, (linkedSignal) => [
      // H1 — no university column and no usable server-side filter: read all rows; buildDataset
      // keeps those whose user belongs to this university and counts the rest as unattributed.
      fetchAllPages(
        (selectOpts) =>
          supabase
            .from('center_sessions')
            .select('id, user_id, entry_time, exit_time', selectOpts)
            .order('entry_time')
            .order('id'),
        { signal: linkedSignal, table: 'center_sessions' }
      ),
      // H2
      fetchInChunks(
        simulatorIds,
        (chunk, selectOpts) =>
          supabase
            .from('simulator_sessions')
            .select('id, simulator_id, user_id, start_time, end_time', selectOpts)
            .in('simulator_id', chunk)
            .order('start_time')
            .order('id'),
        { signal: linkedSignal, table: 'simulator_sessions' }
      ),
      // H3
      fetchInChunks(
        teacherIds,
        (chunk, selectOpts) =>
          supabase
            .from('teacher_schedules')
            .select(
              'id, teacher_id, title, session_date, start_time, end_time, course, groups, simulators, rooms, needs_assistance',
              selectOpts
            )
            .in('teacher_id', chunk)
            .order('session_date')
            .order('id'),
        { signal: linkedSignal, table: 'teacher_schedules' }
      ),
      // H4 — events without dates are drafts and cannot be counted.
      fetchAllPages(
        (selectOpts) =>
          supabase
            .from('event_codes')
            .select('id, event_name, allowed_simulators, rooms, teacher_ids, starts_at, ends_at', selectOpts)
            .eq('university', university)
            .not('starts_at', 'is', null)
            .order('starts_at')
            .order('id'),
        { signal: linkedSignal, table: 'event_codes' }
      ),
      // H5 — the public sign-in form: one global table, shared by every university.
      fetchAllPages(
        (selectOpts) =>
          supabase
            .from('guests')
            .select('id, country, affiliation, created_at', selectOpts)
            .order('created_at')
            .order('id'),
        { signal: linkedSignal, table: 'guests' }
      ),
      // H6 — room check-ins: one self-contained row per person and booking.
      fetchAllPages(
        (selectOpts) =>
          supabase
            .from('attendance')
            .select(
              'id, user_id, person_role, source_kind, source_id, title, starts_at, ends_at, rooms, simulators, room_name, checked_in_at, method',
              selectOpts
            )
            .eq('university', university)
            .order('starts_at')
            .order('id'),
        { signal: linkedSignal, table: 'attendance' }
      ),
      // H7 — feedback, as per-booking sums only (feedback_ratings, migration 047): nobody may read
      // single responses. Fails soft: without it the pages load and show feedback as "no data".
      fetchSoft(
        () =>
          supabase.rpc('feedback_ratings', {
            p_from: feedbackFrom,
            p_to: feedbackTo,
          }),
        { signal: linkedSignal, table: 'feedback_ratings' }
      ),
      // H8 — the Feedback section: per booking and question, and the comments (feedback_details,
      // migration 049), for the same window as H7. Fails soft the same way.
      fetchSoft(
        () =>
          supabase.rpc('feedback_details', {
            p_from: feedbackFrom,
            p_to: feedbackTo,
          }),
        { signal: linkedSignal, table: 'feedback_details', expect: 'object' }
      ),
    ]);

    return {
      centerSessions, simSessions, schedules, events, guests, attendance,
      feedbackRatings: feedback.error ? null : feedback.data,
      feedbackDetails: details.error ? null : details.data,
    };
  } catch (err) {
    if (err?.code !== 'ABORTED') console.error(err);
    throw err;
  }
}
