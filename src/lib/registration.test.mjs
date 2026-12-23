import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEXT,
  NOTICE_KEY,
  NOTICE_VERSION,
  OTHER_PROFILE_TABLES,
  rolePhrase,
  normalizeEmail,
  validateSignUp,
  signUpOutcome,
  decideGateCard,
  noticeNeeded,
  noticeAckRow,
  noticeAckError,
  errorText,
  codeOutcome,
  cleanCode,
  isLatinName,
  validateAdminForm,
  adminRow,
  adminInsertOutcome,
} from './registration.js';
import { REGISTRANT_NOTICE, REGISTRANT_NOTICE_VERSION } from './registrantNotice.js';

// --- create an account ------------------------------------------------------

test('normalizeEmail: trimmed and lower-case', () => {
  assert.equal(normalizeEmail('  Admin@Example.COM '), 'admin@example.com');
  assert.equal(normalizeEmail(''), '');
  assert.equal(normalizeEmail(undefined), '');
  assert.equal(normalizeEmail(42), '');
});

test('validateSignUp: e-mail and password must both be filled', () => {
  assert.equal(validateSignUp({ email: '', password: 'secret1', repeat: 'secret1' }), TEXT.fillEmailPassword);
  assert.equal(validateSignUp({ email: '   ', password: 'secret1', repeat: 'secret1' }), TEXT.fillEmailPassword);
  assert.equal(validateSignUp({ email: 'a@b.lt', password: '', repeat: '' }), TEXT.fillEmailPassword);
  assert.equal(validateSignUp({}), TEXT.fillEmailPassword);
  assert.equal(validateSignUp(), TEXT.fillEmailPassword);
});

test('validateSignUp: no space at either end of the password (the phone app trims it)', () => {
  assert.equal(validateSignUp({ email: 'a@b.lt', password: ' secret1', repeat: ' secret1' }), TEXT.passwordEdgeSpace);
  assert.equal(validateSignUp({ email: 'a@b.lt', password: 'secret1 ', repeat: 'secret1 ' }), TEXT.passwordEdgeSpace);
  assert.equal(validateSignUp({ email: 'a@b.lt', password: 'sec ret1', repeat: 'sec ret1' }), null);
});

test('validateSignUp: at least 6 characters', () => {
  assert.equal(validateSignUp({ email: 'a@b.lt', password: '12345', repeat: '12345' }), TEXT.passwordTooShort);
  assert.equal(validateSignUp({ email: 'a@b.lt', password: '123456', repeat: '123456' }), null);
});

test('validateSignUp: the two passwords must be equal', () => {
  assert.equal(validateSignUp({ email: 'a@b.lt', password: 'secret1', repeat: 'secret2' }), TEXT.passwordsDontMatch);
  assert.equal(validateSignUp({ email: 'a@b.lt', password: 'secret1', repeat: '' }), TEXT.passwordsDontMatch);
  assert.equal(validateSignUp({ email: 'a@b.lt', password: 'secret1', repeat: 'secret1 ' }), TEXT.passwordsDontMatch);
});

test('validateSignUp: problems are reported in the app order', () => {
  // too short beats "do not match"
  assert.equal(validateSignUp({ email: 'a@b.lt', password: '123', repeat: '456' }), TEXT.passwordTooShort);
});

test('signUpOutcome: an error is shown with its own message', () => {
  assert.deepEqual(signUpOutcome({ data: null, error: { message: 'Signup is disabled' } }), {
    kind: 'error',
    message: 'Signup is disabled',
  });
  assert.deepEqual(signUpOutcome({ error: {} }), { kind: 'error', message: TEXT.createFailed });
});

test('signUpOutcome: a session straight away lets the normal flow continue', () => {
  assert.deepEqual(signUpOutcome({ data: { user: { id: 'u' }, session: { access_token: 't' } }, error: null }), {
    kind: 'session',
  });
});

test('signUpOutcome: otherwise always the same "check your e-mail" answer', () => {
  // A new address and an existing one look the same to the website, on purpose.
  assert.deepEqual(signUpOutcome({ data: { user: { id: 'u', identities: [{}] }, session: null }, error: null }), { kind: 'sent' });
  assert.deepEqual(signUpOutcome({ data: { user: { id: 'u', identities: [] }, session: null }, error: null }), { kind: 'sent' });
  assert.deepEqual(signUpOutcome({ data: null, error: null }), { kind: 'sent' });
});

// --- the gate ---------------------------------------------------------------

const reads = (found = {}, errors = {}) =>
  OTHER_PROFILE_TABLES.map(({ role }) => ({
    role,
    data: found[role] ? { id: 'u' } : null,
    error: errors[role] ? { message: 'boom' } : null,
  }));

test('OTHER_PROFILE_TABLES: the four other profile tables', () => {
  assert.deepEqual(
    OTHER_PROFILE_TABLES.map((t) => t.table),
    ['teachers', 'students', 'residents', 'guest_users']
  );
});

test('decideGateCard: no profile anywhere → registration', () => {
  assert.deepEqual(decideGateCard(reads()), { kind: 'register' });
});

test('decideGateCard: another profile → the "other profile" card with its role', () => {
  assert.deepEqual(decideGateCard(reads({ teacher: true })), { kind: 'other', role: 'teacher' });
  assert.deepEqual(decideGateCard(reads({ student: true })), { kind: 'other', role: 'student' });
  assert.deepEqual(decideGateCard(reads({ resident: true })), { kind: 'other', role: 'resident' });
  assert.deepEqual(decideGateCard(reads({ guest: true })), { kind: 'other', role: 'guest' });
  assert.deepEqual(decideGateCard(reads({ student: true, guest: true })), { kind: 'other', role: 'student' });
});

test('decideGateCard: any read error → the error card, never registration', () => {
  assert.deepEqual(decideGateCard(reads({}, { residents: true, resident: true })), { kind: 'error' });
  assert.deepEqual(decideGateCard(reads({ teacher: true }, { guest: true })), { kind: 'error' });
  assert.deepEqual(decideGateCard(null), { kind: 'error' });
  assert.deepEqual(decideGateCard([]), { kind: 'error' });
  assert.deepEqual(decideGateCard(reads().slice(1)), { kind: 'error' });
  assert.deepEqual(decideGateCard([null, ...reads().slice(1)]), { kind: 'error' });
});

test('rolePhrase: plain words for the card', () => {
  assert.equal(rolePhrase('teacher'), 'a teacher');
  assert.equal(rolePhrase('student'), 'a student');
  assert.equal(rolePhrase('resident'), 'a resident');
  assert.equal(rolePhrase('guest'), 'a guest');
  assert.equal(rolePhrase('x'), 'another role');
});

// --- registrant notice ------------------------------------------------------

test('notice: key and version are the app\'s and the guest page\'s', () => {
  assert.equal(NOTICE_KEY, 'registrant_info');
  assert.equal(NOTICE_VERSION, '2026-10-13');
  assert.equal(REGISTRANT_NOTICE_VERSION, NOTICE_VERSION);
});

test('notice: one shared text in both languages', () => {
  for (const lang of ['en', 'lt']) {
    const n = REGISTRANT_NOTICE[lang];
    for (const key of ['toggle', 'title', 'data', 'photo', 'more', 'href', 'checkbox']) {
      assert.equal(typeof n[key], 'string', `${lang}.${key}`);
      assert.ok(n[key].length > 0, `${lang}.${key}`);
    }
  }
  assert.equal(REGISTRANT_NOTICE.en.checkbox, 'I have read this information');
  assert.equal(REGISTRANT_NOTICE.en.title, 'Information for registrants');
  assert.equal(REGISTRANT_NOTICE.lt.title, 'Informacija besiregistruojantiems');
});

test('noticeNeeded: shown when there is no row, or when the check failed', () => {
  assert.equal(noticeNeeded({ data: null, error: null }), true);
  assert.equal(noticeNeeded({ data: { notice_key: 'registrant_info' }, error: null }), false);
  assert.equal(noticeNeeded({ data: null, error: { message: 'boom' } }), true);
  assert.equal(noticeNeeded({ data: { x: 1 }, error: { message: 'boom' } }), true);
  assert.equal(noticeNeeded(undefined), true);
});

test('noticeAckRow: only the three columns the website may send', () => {
  assert.deepEqual(noticeAckRow(), { notice_key: 'registrant_info', version: '2026-10-13', platform: 'web' });
});

test('noticeAckError: 23505 (already stored) counts as success', () => {
  assert.equal(noticeAckError(null), null);
  assert.equal(noticeAckError({ code: '23505', message: 'duplicate key' }), null);
  assert.equal(noticeAckError({ code: '42501', message: 'denied' }), TEXT.noticeSaveError);
  assert.equal(noticeAckError({ message: 'Failed to fetch' }), TEXT.noticeSaveError);
});

// --- access code ------------------------------------------------------------

test('cleanCode: trimmed; empty means do not call', () => {
  assert.equal(cleanCode('  ABC-123 '), 'ABC-123');
  assert.equal(cleanCode('   '), '');
  assert.equal(cleanCode(undefined), '');
});

test('codeOutcome: one row → accepted with the university', () => {
  assert.deepEqual(codeOutcome({ data: [{ role_target: 'admin', university: 'Vilnius University' }], error: null }), {
    status: 'accepted',
    university: 'Vilnius University',
  });
  assert.deepEqual(codeOutcome({ data: [{ role_target: 'admin', university: '  VU ' }], error: null }), {
    status: 'accepted',
    university: 'VU',
  });
});

test('codeOutcome: empty answer → not valid for administrators', () => {
  const invalid = { status: 'invalid', message: 'This code is not valid for administrators.' };
  assert.deepEqual(codeOutcome({ data: [], error: null }), invalid);
  assert.deepEqual(codeOutcome({ data: null, error: null }), invalid);
  assert.deepEqual(codeOutcome({ data: [{ role_target: 'admin', university: '' }], error: null }), invalid);
  assert.deepEqual(codeOutcome({ data: [{ role_target: 'teacher', university: 'VU' }], error: null }), invalid);
});

test('codeOutcome: too_many_attempts in message, details or hint → wait 15 minutes', () => {
  const tooMany = { status: 'too_many', message: 'Too many attempts. Try again in 15 minutes.' };
  assert.deepEqual(codeOutcome({ error: { message: 'too_many_attempts', code: 'P0001' } }), tooMany);
  assert.deepEqual(codeOutcome({ error: { message: 'x', details: 'too_many_attempts' } }), tooMany);
  assert.deepEqual(codeOutcome({ error: { message: 'x', hint: 'too_many_attempts' } }), tooMany);
});

test('codeOutcome: any other error → a plain "could not check"', () => {
  assert.deepEqual(codeOutcome({ error: { message: 'Failed to fetch' } }), { status: 'error', message: TEXT.codeError });
  assert.deepEqual(codeOutcome({ error: {} }), { status: 'error', message: TEXT.codeError });
});

test('errorText: joins message, details, hint and code', () => {
  assert.equal(errorText(null), '');
  assert.equal(errorText('plain'), 'plain');
  assert.equal(errorText({ message: 'a', details: 'b', hint: 'c', code: 'd' }), 'a b c d');
  assert.equal(errorText({ message: 'a', details: null }), 'a');
});

// --- name, consents, admins row ---------------------------------------------

test('isLatinName: Latin letters, space, hyphen, apostrophe', () => {
  for (const ok of ['Jonas', 'Anna-Maria', "O'Brien", 'Mary Ann', 'abcXYZ', 'Šarūnas', 'Žemaitė', 'ĄČĘĖĮŠŲŪŽ ąčęėįšųūž']) {
    assert.equal(isLatinName(ok), true, ok);
  }
  for (const bad of ['Jonas2', 'Jo.nas', 'Jonas_', 'Šarūnas2', 'Иван', 'a×b', '', 'Jo\tnas', 'Ann,']) {
    assert.equal(isLatinName(bad), false, bad);
  }
});

test('validateAdminForm: both names required', () => {
  assert.equal(validateAdminForm({ name: '', surname: 'Doe', termsAccepted: true }), TEXT.fillName);
  assert.equal(validateAdminForm({ name: 'John', surname: '   ', termsAccepted: true }), TEXT.fillName);
  assert.equal(validateAdminForm(), TEXT.fillName);
});

test('validateAdminForm: terms are required, news is not', () => {
  assert.equal(validateAdminForm({ name: 'John', surname: 'Doe', termsAccepted: false }), TEXT.acceptPolicies);
  assert.equal(validateAdminForm({ name: 'John', surname: 'Doe', termsAccepted: true }), null);
});

test('validateAdminForm: only Latin letters, with the app\'s message', () => {
  assert.equal(
    validateAdminForm({ name: 'Иван', surname: 'Doe', termsAccepted: true }),
    'Use Latin letters only.'
  );
  assert.equal(validateAdminForm({ name: 'John', surname: 'Доу', termsAccepted: true }), TEXT.latinOnly);
  assert.equal(validateAdminForm({ name: 'Šarūnas', surname: 'Žemaitis', termsAccepted: true }), null);
  assert.equal(validateAdminForm({ name: ' John ', surname: " O'Neil-Smith ", termsAccepted: true }), null);
});

test('adminRow: trimmed, university from the code, news as a boolean', () => {
  assert.deepEqual(
    adminRow({ userId: 'u1', name: ' John ', surname: ' Doe ', university: ' Vilnius University ', marketingOptIn: 1 }),
    { id: 'u1', name: 'John', surname: 'Doe', university: 'Vilnius University', marketing_opt_in: true }
  );
  assert.deepEqual(
    Object.keys(adminRow({ userId: 'u1', name: 'a', surname: 'b', university: 'c' })),
    ['id', 'name', 'surname', 'university', 'marketing_opt_in']
  );
  assert.equal(adminRow({ userId: 'u1', name: 'a', surname: 'b', university: 'c' }).marketing_opt_in, false);
});

test('adminInsertOutcome: success and an existing row both re-run the gate', () => {
  assert.deepEqual(adminInsertOutcome(null), { kind: 'ok' });
  assert.deepEqual(adminInsertOutcome({ code: '23505', message: 'duplicate key value' }), { kind: 'exists' });
});

test('adminInsertOutcome: refusals about the code ask to check the code again', () => {
  const again = { kind: 'code_again', message: TEXT.codeAgain };
  assert.deepEqual(adminInsertOutcome({ code: '42501', message: 'role_code_required', hint: 'Enter a valid access code first' }), again);
  assert.deepEqual(adminInsertOutcome({ code: 'P0001', message: 'unknown_university' }), again);
  assert.deepEqual(adminInsertOutcome({ code: 'P0001', message: 'university_required' }), again);
  assert.deepEqual(adminInsertOutcome({ message: 'x', details: 'role_code_required' }), again);
});

test('adminInsertOutcome: anything else → a plain message, no technical text', () => {
  const failed = adminInsertOutcome({ code: '42501', message: 'new row violates row-level security policy' });
  assert.deepEqual(failed, { kind: 'failed', message: 'Could not finish registration. Try again.' });
  assert.deepEqual(adminInsertOutcome({}), failed);
});
