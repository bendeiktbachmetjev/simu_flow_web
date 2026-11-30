// Every backend call of the administrator registration, behind one small object so the screens
// can be shown without the backend (src/admin/dev/registerDemo.js, dev server only).
// Each call returns plain data or throws/returns the Supabase error; the rules that read the
// answers live in ./registration.js.
import { supabase } from './supabase';
import { OTHER_PROFILE_TABLES, NOTICE_KEY, NOTICE_VERSION, noticeAckRow } from './registration.js';

export function createRegistrationApi(client) {
  return {
    /** The person's own `admins` row, or null. Throws on a read error. */
    async readAdmin(userId) {
      const { data, error } = await client
        .from('admins')
        .select('id, name, surname, university')
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;
      return data ?? null;
    },

    /**
     * The person's own id in each of the other profile tables, read in parallel.
     * Returns one { role, data, error } per table, for decideGateCard().
     */
    async findOtherProfile(userId) {
      return Promise.all(
        OTHER_PROFILE_TABLES.map(async ({ table, role }) => {
          try {
            const { data, error } = await client.from(table).select('id').eq('id', userId).maybeSingle();
            return { role, data: data ?? null, error: error ?? null };
          } catch (error) {
            return { role, data: null, error: error || new Error('read failed') };
          }
        })
      );
    },

    /** { data, error } of the person's acknowledgement of the current notice version. */
    async hasAcknowledgedNotice(userId) {
      try {
        const { data, error } = await client
          .from('notice_acknowledgements')
          .select('notice_key')
          .eq('user_id', userId)
          .eq('notice_key', NOTICE_KEY)
          .eq('version', NOTICE_VERSION)
          .maybeSingle();
        return { data: data ?? null, error: error ?? null };
      } catch (error) {
        return { data: null, error: error || new Error('read failed') };
      }
    },

    /** Stores the acknowledgement; returns the error or null. The database fills the user. */
    async acknowledgeNotice() {
      try {
        const { error } = await client.from('notice_acknowledgements').insert(noticeAckRow());
        return error ?? null;
      } catch (error) {
        return error || new Error('insert failed');
      }
    },

    /** { data, error } of check_role_code for the admin role. The code is never logged. */
    async checkAdminCode(code) {
      try {
        const { data, error } = await client.rpc('check_role_code', { p_code: code, p_role: 'admin' });
        return { data: data ?? null, error: error ?? null };
      } catch (error) {
        return { data: null, error: error || new Error('rpc failed') };
      }
    },

    /** Inserts the `admins` row; returns the error or null. */
    async createAdmin(row) {
      try {
        const { error } = await client.from('admins').insert(row);
        return error ?? null;
      } catch (error) {
        return error || new Error('insert failed');
      }
    },

    /** { data, error } of auth.signUp. */
    async signUp(email, password) {
      try {
        return await client.auth.signUp({ email, password });
      } catch (error) {
        return { data: null, error: error || new Error('sign-up failed') };
      }
    },
  };
}

export const registrationApi = createRegistrationApi(supabase);
