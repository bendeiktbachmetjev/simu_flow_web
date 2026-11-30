// Dev-server-only stand-in for the registration's backend calls (src/lib/registrationApi.js),
// so every registration screen can be looked at without touching Supabase.
// It is loaded only through a dynamic import behind `import.meta.env.DEV` (AdminRoute), so it
// never reaches a production bundle. Nothing is remembered: reload the page to start again.
//
//   /admin?registerDemo=<scenario>
//     signup           the "create an account" view (any address → "check your e-mail")
//     signup-error     the same, but sign-up answers with an error
//     notice           no profile, notice not yet confirmed
//     notice-fails     no profile, the notice check fails (the notice is shown again)
//     notice-save-fails  no profile, storing the notice fails
//     code             no profile, notice already confirmed (starts at the access code)
//     other-teacher | other-student | other-resident | other-guest
//     read-error       a profile table cannot be read (the error card with Retry)
//
// Access codes: DEMO-ADMIN is accepted (Vilnius University), DEMO-LIMIT answers "too many
// attempts", DEMO-DOWN fails like a network error, anything else is not valid.
// Surnames on submit: Expired → role_code_required, Exists → the row exists (23505),
// Fail → any other refusal; anything else succeeds and opens the demo dashboard.

export const REGISTER_DEMO_PARAM = 'registerDemo';

export const REGISTER_DEMO_SCENARIOS = [
  'signup',
  'signup-error',
  'notice',
  'notice-fails',
  'notice-save-fails',
  'code',
  'other-teacher',
  'other-student',
  'other-resident',
  'other-guest',
  'read-error',
];

export const DEMO_ACCEPTED_CODE = 'DEMO-ADMIN';
export const DEMO_LIMIT_CODE = 'DEMO-LIMIT';
export const DEMO_DOWN_CODE = 'DEMO-DOWN';
const DEMO_UNIVERSITY = 'Vilnius University';

export const REGISTER_DEMO_USER = { id: 'demo-register', email: 'new.admin@example.com' };

const DELAY_MS = 450;
const wait = () => new Promise((resolve) => setTimeout(resolve, DELAY_MS));

/** The scenario named in the query string, or null. */
export function readRegisterDemo(search) {
  if (!import.meta.env.DEV) return null;
  const value = new URLSearchParams(search).get(REGISTER_DEMO_PARAM);
  if (value == null) return null;
  return REGISTER_DEMO_SCENARIOS.includes(value) ? value : 'notice';
}

export function createDemoRegistrationApi(scenario) {
  let admin = null;
  const otherRole = scenario.startsWith('other-') ? scenario.slice('other-'.length) : null;

  return {
    async readAdmin() {
      await wait();
      return admin;
    },

    async findOtherProfile() {
      await wait();
      const roles = ['teacher', 'student', 'resident', 'guest'];
      return roles.map((role) => ({
        role,
        data: role === otherRole ? { id: REGISTER_DEMO_USER.id } : null,
        error: scenario === 'read-error' && role === 'resident' ? { message: 'demo: read failed' } : null,
      }));
    },

    async hasAcknowledgedNotice() {
      await wait();
      if (scenario === 'notice-fails') return { data: null, error: { message: 'demo: read failed' } };
      if (scenario === 'code') return { data: { notice_key: 'registrant_info' }, error: null };
      return { data: null, error: null };
    },

    async acknowledgeNotice() {
      await wait();
      if (scenario === 'notice-save-fails') return { message: 'demo: insert failed', code: '08006' };
      // notice-fails: the row is "already there", like a real 23505.
      if (scenario === 'notice-fails') return { code: '23505', message: 'duplicate key value' };
      return null;
    },

    async checkAdminCode(code) {
      await wait();
      if (code === DEMO_ACCEPTED_CODE) {
        return { data: [{ role_target: 'admin', university: DEMO_UNIVERSITY }], error: null };
      }
      if (code === DEMO_LIMIT_CODE) {
        return { data: null, error: { message: 'too_many_attempts', code: 'P0001', hint: 'Too many wrong codes. Try again in 15 minutes.' } };
      }
      if (code === DEMO_DOWN_CODE) {
        return { data: null, error: { message: 'demo: Failed to fetch' } };
      }
      return { data: [], error: null };
    },

    async createAdmin(row) {
      await wait();
      if (row.surname === 'Expired') {
        return { code: '42501', message: 'role_code_required', hint: 'Enter a valid access code first (check_role_code).' };
      }
      if (row.surname === 'Fail') {
        return { code: '42501', message: 'demo: new row violates row-level security policy' };
      }
      admin = { id: row.id, name: row.name, surname: row.surname, university: row.university };
      if (row.surname === 'Exists') return { code: '23505', message: 'duplicate key value violates unique constraint' };
      return null;
    },

    async signUp() {
      await wait();
      if (scenario === 'signup-error') {
        return { data: null, error: { message: 'demo: Unable to validate email address: invalid format' } };
      }
      return { data: { user: REGISTER_DEMO_USER, session: null }, error: null };
    },
  };
}
