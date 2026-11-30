// Pure rules for administrator registration on the website (contract: specs/room-attendance.md
// section 17.3). No React, no browser globals and no Supabase, so `node --test` can run them.
// The screens are src/components/Login.jsx (create an account) and src/admin/register/*.

import { REGISTRANT_NOTICE_VERSION } from './registrantNotice.js';

// ---------------------------------------------------------------------------
// Texts the rules produce (English, like the rest of the admin area; the same words as the app
// where the app says the same thing).
// ---------------------------------------------------------------------------
export const TEXT = {
  fillEmailPassword: 'Enter your e-mail and password.',
  passwordTooShort: 'The password must have at least 6 characters.',
  passwordsDontMatch: 'The passwords do not match.',
  passwordEdgeSpace: 'The password cannot start or end with a space.',
  fillName: 'Enter your name and surname.',
  latinOnly: 'Use Latin letters only, without accents (e.g. s instead of š).',
  acceptPolicies: 'Please agree to the Terms of Use and the Privacy Policy.',
  noticeRequired: 'Please tick the box to confirm that you have read the information.',
  noticeSaveError: 'Could not save. Check your internet connection and try again.',
  codeEmpty: 'Enter the institution access code.',
  codeInvalid: 'This code is not valid for administrators.',
  codeTooMany: 'Too many attempts. Try again in 15 minutes.',
  codeError: 'Could not check the code. Check your internet connection and try again.',
  codeAgain: 'Your access code has to be checked again. Enter it once more and press Check.',
  createFailed: 'Could not finish registration. Try again.',
};

export const MIN_PASSWORD_LENGTH = 6;

// The registrant notice the person confirms before registering. The same key and version as the
// app and the guest page (migration 042 allows platform 'web').
export const NOTICE_KEY = 'registrant_info';
export const NOTICE_VERSION = REGISTRANT_NOTICE_VERSION;

// The tables that hold the other kinds of profile, in the order they are named to the person.
export const OTHER_PROFILE_TABLES = [
  { table: 'teachers', role: 'teacher' },
  { table: 'students', role: 'student' },
  { table: 'residents', role: 'resident' },
  { table: 'guest_users', role: 'guest' },
];

const ROLE_PHRASE = {
  teacher: 'a teacher',
  student: 'a student',
  resident: 'a resident',
  guest: 'a guest',
};

/** "a teacher" / "a student" / … for the card "this account is registered as …". */
export function rolePhrase(role) {
  return ROLE_PHRASE[role] ?? 'another role';
}

// ---------------------------------------------------------------------------
// Create an account (Login page)
// ---------------------------------------------------------------------------

/** The address sent to the auth server: trimmed, lower-case. */
export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

/**
 * The app's rules for a new account, in the app's order. Returns the first problem as a text,
 * or null when the form may be sent.
 */
export function validateSignUp({ email, password, repeat } = {}) {
  const pw = typeof password === 'string' ? password : '';
  const again = typeof repeat === 'string' ? repeat : '';
  if (!normalizeEmail(email) || !pw) return TEXT.fillEmailPassword;
  // The phone app trims the password it sends, so one with a space at an end, made here,
  // would never work there.
  if (pw !== pw.trim()) return TEXT.passwordEdgeSpace;
  if (pw.length < MIN_PASSWORD_LENGTH) return TEXT.passwordTooShort;
  if (pw !== again) return TEXT.passwordsDontMatch;
  return null;
}

/**
 * What to do with the answer of `auth.signUp`:
 *   { kind: 'error', message } - show the message like the other errors on the page;
 *   { kind: 'session' }        - signed in straight away (confirmation switched off): the
 *                                route reacts to the session by itself;
 *   { kind: 'sent' }           - the one honest "check your e-mail" text. The server answers the
 *                                same for a new and for an existing address on purpose.
 */
export function signUpOutcome(result) {
  const error = result?.error ?? null;
  if (error) {
    const message = typeof error.message === 'string' && error.message.trim() ? error.message : TEXT.createFailed;
    return { kind: 'error', message };
  }
  if (result?.data?.session) return { kind: 'session' };
  return { kind: 'sent' };
}

// ---------------------------------------------------------------------------
// The gate: which card a signed-in person without an `admins` row sees
// ---------------------------------------------------------------------------

/**
 * `reads` = one entry per table of OTHER_PROFILE_TABLES: { role, data, error }.
 * Any read error → { kind: 'error' } (the gate's error card with Retry), because guessing
 * "no profile" could give one account two profiles.
 * Otherwise the first profile found → { kind: 'other', role }; none → { kind: 'register' }.
 */
export function decideGateCard(reads) {
  if (!Array.isArray(reads) || reads.length !== OTHER_PROFILE_TABLES.length) return { kind: 'error' };
  if (reads.some((r) => !r || r.error)) return { kind: 'error' };
  for (const { role } of OTHER_PROFILE_TABLES) {
    const found = reads.find((r) => r.role === role);
    if (!found) return { kind: 'error' };
    if (found.data) return { kind: 'other', role };
  }
  return { kind: 'register' };
}

// ---------------------------------------------------------------------------
// Registrant notice
// ---------------------------------------------------------------------------

/**
 * Whether the notice must be shown. A failed check shows the notice again rather than block the
 * person (confirming twice is harmless: the second insert answers 23505).
 */
export function noticeNeeded(result) {
  if (!result || result.error) return true;
  return !result.data;
}

/** The only columns the website may send; the database fills the user and the time. */
export function noticeAckRow() {
  return { notice_key: NOTICE_KEY, version: NOTICE_VERSION, platform: 'web' };
}

/** null when the acknowledgement is stored (23505 = already stored), else the text to show. */
export function noticeAckError(error) {
  if (!error) return null;
  if (String(error.code ?? '') === '23505') return null;
  return TEXT.noticeSaveError;
}

// ---------------------------------------------------------------------------
// Access code
// ---------------------------------------------------------------------------

/** All the text an error carries, for looking for the database's own words in it. */
export function errorText(error) {
  if (!error) return '';
  if (typeof error === 'string') return error;
  return [error.message, error.details, error.hint, error.code]
    .filter((part) => typeof part === 'string' && part)
    .join(' ');
}

/**
 * The answer of `check_role_code(p_code, 'admin')`:
 *   { status: 'accepted', university } - one row with a university;
 *   { status: 'invalid', message }     - no row (a wrong code), or a row that is not usable;
 *   { status: 'too_many', message }    - 10 wrong codes in 15 minutes;
 *   { status: 'error', message }       - anything else (network, server).
 */
export function codeOutcome(result) {
  const error = result?.error ?? null;
  if (error) {
    if (errorText(error).includes('too_many_attempts')) return { status: 'too_many', message: TEXT.codeTooMany };
    return { status: 'error', message: TEXT.codeError };
  }
  const rows = Array.isArray(result?.data) ? result.data : [];
  const row = rows[0];
  const university = typeof row?.university === 'string' ? row.university.trim() : '';
  if (!row || !university || (row.role_target != null && row.role_target !== 'admin')) {
    return { status: 'invalid', message: TEXT.codeInvalid };
  }
  return { status: 'accepted', university };
}

/** The code as sent: trimmed. Empty means "do not call". */
export function cleanCode(code) {
  return typeof code === 'string' ? code.trim() : '';
}

// ---------------------------------------------------------------------------
// Name, consents and the `admins` row
// ---------------------------------------------------------------------------

// The app's input filter for names: Latin letters, space, hyphen, apostrophe.
const NAME_RE = /^[a-zA-Z \-']+$/;

/** True when the name has only the allowed characters (and is not empty). */
export function isLatinName(value) {
  return typeof value === 'string' && NAME_RE.test(value);
}

/**
 * The app's checks before saving a profile, in the app's order. Returns the first problem as a
 * text, or null.
 */
export function validateAdminForm({ name, surname, termsAccepted } = {}) {
  const first = typeof name === 'string' ? name.trim() : '';
  const last = typeof surname === 'string' ? surname.trim() : '';
  if (!first || !last) return TEXT.fillName;
  if (!termsAccepted) return TEXT.acceptPolicies;
  if (!isLatinName(first) || !isLatinName(last)) return TEXT.latinOnly;
  return null;
}

/** The one row inserted into `admins`. The university comes from the accepted code only. */
export function adminRow({ userId, name, surname, university, marketingOptIn }) {
  return {
    id: userId,
    name: String(name ?? '').trim(),
    surname: String(surname ?? '').trim(),
    university: String(university ?? '').trim(),
    marketing_opt_in: Boolean(marketingOptIn),
  };
}

/**
 * The database's answer to the `admins` insert:
 *   { kind: 'ok' }                    - stored: run the gate's check again;
 *   { kind: 'exists' }                - 23505, the row is there already: run the gate again;
 *   { kind: 'code_again', message }   - role_code_required / unknown_university /
 *                                       university_required: the code must be checked again;
 *   { kind: 'failed', message }       - anything else (the technical text goes to the console only).
 */
export function adminInsertOutcome(error) {
  if (!error) return { kind: 'ok' };
  if (String(error.code ?? '') === '23505') return { kind: 'exists' };
  const text = errorText(error);
  if (/role_code_required|unknown_university|university_required/.test(text)) {
    return { kind: 'code_again', message: TEXT.codeAgain };
  }
  return { kind: 'failed', message: TEXT.createFailed };
}
