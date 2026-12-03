// The three database calls of closed days (contract: specs/room-attendance.md 19.2), behind one
// small object so the screens can be shown without the backend (src/admin/dev/closedDaysDemo.js,
// dev server only). Each call returns plain data or throws the Supabase error; the rules that
// read the answers live in ./closedDays.js.
import { closedDayList } from './closedDays.js';

export function createClosedDaysApi(client) {
  return {
    /** Closed days of the caller's centre with from <= day <= to (null = no bound), sorted. */
    async list(from = null, to = null) {
      const { data, error } = await client.rpc('closed_days', { p_from: from, p_to: to });
      if (error) throw error;
      return closedDayList(data);
    },

    /** Closes a day; resolves to { day, reason, bookings }. */
    async close(day, reason) {
      const { data, error } = await client.rpc('close_day', { p_day: day, p_reason: reason || null });
      if (error) throw error;
      return {
        day: typeof data?.day === 'string' ? data.day : day,
        reason: typeof data?.reason === 'string' ? data.reason : null,
        bookings: Number(data?.bookings) || 0,
      };
    },

    /** Reopens a day; true = it was closed and is open now, false = it was not closed. */
    async reopen(day) {
      const { data, error } = await client.rpc('reopen_day', { p_day: day });
      if (error) throw error;
      return data === true;
    },
  };
}
