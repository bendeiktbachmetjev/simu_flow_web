// "Right now" rows: who is checked in to a booking that has not ended, who tapped in at the
// entrance today (older app versions), which simulators have an open NFC session (older app
// versions), and what the calendar reserves at this minute. Small queries, polled once a minute.
import moment from 'moment';
import { supabase } from '../../lib/supabase';
import { DataError, toDataError } from './errors.js';
import { allOrNothing, fetchAllPages } from './query.js';

const BOOKED_NOW_WINDOW_MS = 60000;

async function loadBookedNow(university, nowMs, signal) {
  const table = 'resource_availability';
  let response;
  try {
    let query = supabase.rpc('resource_availability', {
      p_university: university,
      p_from: new Date(nowMs).toISOString(),
      p_to: new Date(nowMs + BOOKED_NOW_WINDOW_MS).toISOString(),
    });
    if (signal) query = query.abortSignal(signal);
    response = await query;
  } catch (err) {
    throw toDataError(err, { table });
  }
  if (signal?.aborted) throw new DataError('ABORTED', null, { table });
  if (response.error) throw toDataError(response.error, { table, status: response.status });
  return Array.isArray(response.data) ? response.data : [];
}

/**
 * → rawLive = { nowMs, centerSessionsToday, openSimSessions, attendanceNow, busyNow } (database column names)
 * centerSessionsToday: today's visits of people of this university, open and closed
 *   { id, user_id, entry_time, exit_time };
 * openSimSessions: sessions without an end, started today, on this university's simulators
 *   { id, simulator_id, user_id, start_time };
 * attendanceNow: check-ins of this university whose booking has not ended, checked in by now
 *   { id, user_id, person_role, source_kind, source_id, starts_at, ends_at, rooms, simulators, room_name, checked_in_at };
 * busyNow: resource_availability rows that overlap [now, now + 1 min)
 *   { resource_type: 'simulator'|'room', resource_key, busy_from, busy_until, source: 'class'|'event', source_id }.
 */
export async function loadLive(ref, nowMs, signal) {
  if (!ref?.university) throw new DataError('NO_UNIVERSITY');
  const startOfToday = moment(nowMs).startOf('day').toISOString();
  const nowIso = new Date(nowMs).toISOString();

  try {
    const [centerSessionsToday, openSimSessions, attendanceNow, busyNow] = await allOrNothing(signal, (linkedSignal) => [
      fetchAllPages(
        (selectOpts) =>
          supabase
            .from('center_sessions')
            .select('id, user_id, entry_time, exit_time', selectOpts)
            .gte('entry_time', startOfToday)
            .order('entry_time')
            .order('id'),
        { signal: linkedSignal, table: 'center_sessions' }
      ),
      fetchAllPages(
        (selectOpts) =>
          supabase
            .from('simulator_sessions')
            .select('id, simulator_id, user_id, start_time', selectOpts)
            .is('end_time', null)
            .gte('start_time', startOfToday)
            .order('start_time')
            .order('id'),
        { signal: linkedSignal, table: 'simulator_sessions' }
      ),
      fetchAllPages(
        (selectOpts) =>
          supabase
            .from('attendance')
            .select(
              'id, user_id, person_role, source_kind, source_id, starts_at, ends_at, rooms, simulators, room_name, checked_in_at',
              selectOpts
            )
            .eq('university', ref.university)
            .lte('checked_in_at', nowIso)
            .gt('ends_at', nowIso)
            .order('checked_in_at')
            .order('id'),
        { signal: linkedSignal, table: 'attendance' }
      ),
      loadBookedNow(ref.university, nowMs, linkedSignal),
    ]);

    return scopeLive({ nowMs, centerSessionsToday, openSimSessions, attendanceNow, busyNow }, ref);
  } catch (err) {
    if (err?.code !== 'ABORTED') console.error(err);
    throw err;
  }
}

// Neither session table has a university column: keep only this university's people and
// simulators. The RPC also returns a `label` (the teacher's name, or the access code of an
// unnamed event); it is dropped so neither can ever reach the screen — titles come from the
// dataset through source_id. Shared with the dev demo rows so both take the same path.
export function scopeLive(rawLive, ref) {
  return {
    nowMs: rawLive.nowMs,
    centerSessionsToday: (rawLive.centerSessionsToday || []).filter((row) => ref.roleByUserId.has(row.user_id)),
    openSimSessions: (rawLive.openSimSessions || []).filter((row) => ref.simulatorById.has(row.simulator_id)),
    // Already scoped by the query (attendance has a university column).
    attendanceNow: (rawLive.attendanceNow || []).map((row) => ({
      id: row.id,
      user_id: row.user_id,
      person_role: row.person_role,
      source_kind: row.source_kind,
      source_id: row.source_id,
      starts_at: row.starts_at,
      ends_at: row.ends_at,
      rooms: Array.isArray(row.rooms) ? row.rooms : [],
      simulators: Array.isArray(row.simulators) ? row.simulators : [],
      room_name: row.room_name ?? null,
      checked_in_at: row.checked_in_at,
    })),
    busyNow: (rawLive.busyNow || []).map((row) => ({
      resource_type: row.resource_type,
      resource_key: row.resource_key,
      busy_from: row.busy_from,
      busy_until: row.busy_until,
      source: row.source,
      source_id: row.source_id,
    })),
  };
}
