import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TEXT,
  REASON_MAX,
  localDayKey,
  isDayKey,
  addDays,
  windowDayRange,
  daysTouched,
  closedDayMap,
  closedDayList,
  firstClosedDayTouched,
  defaultDialogDay,
  cleanReason,
  formatDay,
  formatLongDay,
  closedSuccessText,
  closedRefusalText,
  isDayClosedError,
  refusalOf,
  refusalText,
  writeErrorText,
} from './closedDays.js';
import { createClosedDaysApi } from './closedDaysApi.js';

// npm test runs with TZ=Europe/Vilnius, the administrators' clock.
const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi);

// --- days ------------------------------------------------------------------

test('localDayKey: the local calendar day of a moment', () => {
  assert.equal(localDayKey(at(2027, 3, 4, 0, 0)), '2027-03-04');
  assert.equal(localDayKey(at(2027, 3, 4, 23, 59)), '2027-03-04');
  // 22:30 UTC on 3 March is already 4 March in Vilnius (UTC+2 in winter).
  assert.equal(localDayKey(new Date('2027-03-03T22:30:00Z')), '2027-03-04');
  assert.equal(localDayKey(at(2027, 3, 4).getTime()), '2027-03-04');
});

test('localDayKey: invalid input gives null', () => {
  assert.equal(localDayKey(null), null);
  assert.equal(localDayKey(undefined), null);
  assert.equal(localDayKey('not a date'), null);
  assert.equal(localDayKey(new Date(NaN)), null);
});

test('isDayKey: only real days written YYYY-MM-DD', () => {
  assert.equal(isDayKey('2027-03-04'), true);
  assert.equal(isDayKey('2028-02-29'), true);
  assert.equal(isDayKey('2027-02-29'), false);
  assert.equal(isDayKey('2027-3-4'), false);
  assert.equal(isDayKey('2027-03-04T00:00'), false);
  assert.equal(isDayKey(''), false);
  assert.equal(isDayKey(null), false);
});

test('addDays: calendar days, across months and the spring clock change', () => {
  assert.equal(addDays('2027-03-04', 1), '2027-03-05');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2027-03-27', 1), '2027-03-28');
  assert.equal(addDays('2027-03-28', 1), '2027-03-29');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
});

test('windowDayRange: a window inside one day', () => {
  assert.deepEqual(windowDayRange(at(2027, 3, 4, 9), at(2027, 3, 4, 11)), { from: '2027-03-04', to: '2027-03-04' });
});

test('windowDayRange: an end exactly at midnight does not touch the next day', () => {
  assert.deepEqual(windowDayRange(at(2027, 3, 3, 20), at(2027, 3, 4, 0, 0)), { from: '2027-03-03', to: '2027-03-03' });
  assert.deepEqual(windowDayRange(at(2027, 3, 3, 20), at(2027, 3, 4, 0, 1)), { from: '2027-03-03', to: '2027-03-04' });
});

test('windowDayRange: a start exactly at midnight is that day', () => {
  assert.deepEqual(windowDayRange(at(2027, 3, 5, 0, 0), at(2027, 3, 5, 2)), { from: '2027-03-05', to: '2027-03-05' });
});

test('windowDayRange: a zero-length or backwards window is its own start day', () => {
  assert.deepEqual(windowDayRange(at(2027, 3, 4, 9), at(2027, 3, 4, 9)), { from: '2027-03-04', to: '2027-03-04' });
  assert.deepEqual(windowDayRange(at(2027, 3, 4, 0), at(2027, 3, 4, 0)), { from: '2027-03-04', to: '2027-03-04' });
  assert.deepEqual(windowDayRange(at(2027, 3, 4, 9), at(2027, 3, 3, 9)), { from: '2027-03-04', to: '2027-03-04' });
  assert.deepEqual(windowDayRange(at(2027, 3, 4, 9), new Date(NaN)), { from: '2027-03-04', to: '2027-03-04' });
});

test('windowDayRange: an invalid start gives null', () => {
  assert.equal(windowDayRange(new Date(NaN), at(2027, 3, 4)), null);
});

test('daysTouched: every day of a multi-day window, in order', () => {
  assert.deepEqual(daysTouched(at(2027, 3, 3, 22), at(2027, 3, 6, 0, 0)), ['2027-03-03', '2027-03-04', '2027-03-05']);
  assert.deepEqual(daysTouched(at(2027, 3, 27, 10), at(2027, 3, 29, 10)), ['2027-03-27', '2027-03-28', '2027-03-29']);
  assert.deepEqual(daysTouched(at(2027, 3, 4, 9), at(2027, 3, 4, 9)), ['2027-03-04']);
  assert.deepEqual(daysTouched(new Date(NaN), at(2027, 3, 4)), []);
});

test('closedDayMap / closedDayList: rows of closed_days, bad rows skipped', () => {
  const rows = [
    { day: '2027-03-10', reason: null },
    { day: '2027-03-04', reason: '  Remontas  ' },
    { day: 'bad', reason: 'x' },
    null,
    { day: '2027-03-05', reason: '   ' },
  ];
  const map = closedDayMap(rows);
  assert.equal(map.size, 3);
  assert.equal(map.get('2027-03-04'), 'Remontas');
  assert.equal(map.get('2027-03-05'), null);
  assert.deepEqual(closedDayList(rows), [
    { day: '2027-03-04', reason: 'Remontas' },
    { day: '2027-03-05', reason: null },
    { day: '2027-03-10', reason: null },
  ]);
  assert.equal(closedDayMap(null).size, 0);
  assert.equal(closedDayMap({ day: '2027-03-04' }).size, 0);
});

test('firstClosedDayTouched: the earliest closed day inside the window', () => {
  const closed = closedDayMap([
    { day: '2027-03-06', reason: null },
    { day: '2027-03-04', reason: 'Remontas' },
  ]);
  assert.deepEqual(firstClosedDayTouched(at(2027, 3, 4, 9), at(2027, 3, 4, 11), closed), { day: '2027-03-04', reason: 'Remontas' });
  assert.deepEqual(firstClosedDayTouched(at(2027, 3, 3, 9), at(2027, 3, 7, 9), closed), { day: '2027-03-04', reason: 'Remontas' });
  assert.deepEqual(firstClosedDayTouched(at(2027, 3, 5, 9), at(2027, 3, 6, 9), closed), { day: '2027-03-06', reason: null });
  assert.equal(firstClosedDayTouched(at(2027, 3, 5, 9), at(2027, 3, 5, 18), closed), null);
});

test('firstClosedDayTouched: midnight edges do not touch the closed day', () => {
  const closed = closedDayMap([{ day: '2027-03-04', reason: null }]);
  // Ends exactly at 00:00 of the closed day.
  assert.equal(firstClosedDayTouched(at(2027, 3, 3, 20), at(2027, 3, 4, 0, 0), closed), null);
  // Starts exactly at 00:00 of the day after.
  assert.equal(firstClosedDayTouched(at(2027, 3, 5, 0, 0), at(2027, 3, 5, 3), closed), null);
  // One minute into the closed day does touch it.
  assert.deepEqual(firstClosedDayTouched(at(2027, 3, 3, 20), at(2027, 3, 4, 0, 1), closed), { day: '2027-03-04', reason: null });
});

test('firstClosedDayTouched: accepts the rows as well as a map; nothing closed = null', () => {
  assert.deepEqual(
    firstClosedDayTouched(at(2027, 3, 4, 9), at(2027, 3, 4, 10), [{ day: '2027-03-04', reason: 'x' }]),
    { day: '2027-03-04', reason: 'x' }
  );
  assert.equal(firstClosedDayTouched(at(2027, 3, 4, 9), at(2027, 3, 4, 10), new Map()), null);
  assert.equal(firstClosedDayTouched(at(2027, 3, 4, 9), at(2027, 3, 4, 10), null), null);
});

test('defaultDialogDay: the calendar day unless it is in the past', () => {
  assert.equal(defaultDialogDay('2027-03-04', '2027-03-01'), '2027-03-04');
  assert.equal(defaultDialogDay('2027-03-01', '2027-03-01'), '2027-03-01');
  assert.equal(defaultDialogDay('2027-02-20', '2027-03-01'), '2027-03-01');
  assert.equal(defaultDialogDay(null, '2027-03-01'), '2027-03-01');
});

// --- reason ----------------------------------------------------------------

test('cleanReason: trimmed, one space, at most 200 characters', () => {
  assert.equal(cleanReason('  Patalpų \n\t remontas  '), 'Patalpų remontas');
  assert.equal(cleanReason('   '), '');
  assert.equal(cleanReason(null), '');
  assert.equal(cleanReason('a'.repeat(250)).length, REASON_MAX);
});

// --- texts -----------------------------------------------------------------

test('formatDay / formatLongDay', () => {
  assert.equal(formatDay('2027-03-04'), '4 March 2027');
  assert.equal(formatLongDay('2027-03-04'), 'Thursday, 4 March 2027');
  assert.equal(formatLongDay('2026-12-27'), 'Sunday, 27 December 2026');
  assert.equal(formatDay('nonsense'), 'nonsense');
});

test('closedSuccessText: nothing planned, one, several', () => {
  assert.equal(closedSuccessText('2027-03-04', 0), 'Thursday, 4 March 2027 is now closed.');
  assert.equal(closedSuccessText('2027-03-04', undefined), 'Thursday, 4 March 2027 is now closed.');
  assert.equal(
    closedSuccessText('2027-03-04', 3),
    'Thursday, 4 March 2027 is now closed. 3 reservations already planned for that day stay in the calendar — move or cancel them yourself.'
  );
  assert.equal(
    closedSuccessText('2027-03-04', 1),
    'Thursday, 4 March 2027 is now closed. 1 reservation already planned for that day stays in the calendar — move or cancel it yourself.'
  );
});

test('closedRefusalText: with and without a reason', () => {
  assert.equal(
    closedRefusalText('2027-03-04', 'Remontas'),
    'The centre is closed on 4 March 2027 (Remontas). No reservations can be made on that day.'
  );
  assert.equal(
    closedRefusalText('2027-03-04', null),
    'The centre is closed on 4 March 2027. No reservations can be made on that day.'
  );
  assert.equal(
    closedRefusalText('2027-03-04', '   '),
    'The centre is closed on 4 March 2027. No reservations can be made on that day.'
  );
});

// --- errors ----------------------------------------------------------------

const refusal = (reason) => ({
  code: 'P0001',
  message: reason
    ? `RESOURCE_BUSY: Centras 2027-03-04 uždarytas (${reason}). Tą dieną rezervuoti negalima.`
    : 'RESOURCE_BUSY: Centras 2027-03-04 uždarytas. Tą dieną rezervuoti negalima.',
  hint: 'day_closed',
  details: '2027-03-04',
});

test('isDayClosedError: the hint, or the word in message or details', () => {
  assert.equal(isDayClosedError(refusal()), true);
  assert.equal(isDayClosedError({ message: 'x', details: 'day_closed' }), true);
  assert.equal(isDayClosedError({ message: 'day_closed' }), true);
  assert.equal(isDayClosedError({ message: 'RESOURCE_BUSY: Simuliatorius 2 užimtas' }), false);
  assert.equal(isDayClosedError(null), false);
  assert.equal(isDayClosedError(new Error('Failed to fetch')), false);
});

test('refusalOf: day from details, reason from the message', () => {
  assert.deepEqual(refusalOf(refusal('Remontas')), { day: '2027-03-04', reason: 'Remontas' });
  assert.deepEqual(refusalOf(refusal('Remontas (2 a.)')), { day: '2027-03-04', reason: 'Remontas (2 a.)' });
  assert.deepEqual(refusalOf(refusal()), { day: '2027-03-04', reason: null });
  assert.deepEqual(refusalOf({ hint: 'day_closed', message: 'x' }, '2027-03-09'), { day: '2027-03-09', reason: null });
});

test('refusalText: the same text as the banner; null for other errors', () => {
  assert.equal(
    refusalText(refusal('Remontas'), '2027-03-01'),
    'The centre is closed on 4 March 2027 (Remontas). No reservations can be made on that day.'
  );
  assert.equal(
    refusalText(refusal(), '2027-03-01'),
    'The centre is closed on 4 March 2027. No reservations can be made on that day.'
  );
  assert.equal(refusalText({ message: 'RESOURCE_BUSY: užimta' }, '2027-03-01'), null);
});

test('writeErrorText: each code word, anything else is the connection text', () => {
  assert.equal(writeErrorText({ code: '22023', message: 'day_in_past' }), TEXT.dayInPast);
  assert.equal(writeErrorText({ code: '42501', message: 'not_allowed' }), TEXT.notAllowed);
  assert.equal(writeErrorText({ code: '42501', message: 'not_authenticated' }), TEXT.notAllowed);
  assert.equal(writeErrorText({ message: 'invalid_day' }), TEXT.saveError);
  assert.equal(writeErrorText(new TypeError('Failed to fetch')), TEXT.saveError);
  assert.equal(writeErrorText(null), TEXT.saveError);
  assert.equal(TEXT.dayInPast, 'This day has already passed.');
  assert.equal(TEXT.notAllowed, 'Only administrators can close or reopen a day.');
  assert.equal(TEXT.saveError, 'Could not save. Check your internet connection and try again.');
});

// --- the calls -------------------------------------------------------------

const fakeClient = (answers) => {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push([name, args]);
      return answers[name];
    },
  };
};

test('api: the three calls send the contract arguments and read the answers', async () => {
  const client = fakeClient({
    closed_days: { data: [{ day: '2027-03-06', reason: null }, { day: '2027-03-04', reason: 'R' }], error: null },
    close_day: { data: { day: '2027-03-04', reason: 'R', bookings: 3 }, error: null },
    reopen_day: { data: true, error: null },
  });
  const api = createClosedDaysApi(client);
  assert.deepEqual(await api.list('2027-03-01', null), [
    { day: '2027-03-04', reason: 'R' },
    { day: '2027-03-06', reason: null },
  ]);
  assert.deepEqual(await api.close('2027-03-04', ''), { day: '2027-03-04', reason: 'R', bookings: 3 });
  assert.equal(await api.reopen('2027-03-04'), true);
  assert.deepEqual(client.calls, [
    ['closed_days', { p_from: '2027-03-01', p_to: null }],
    ['close_day', { p_day: '2027-03-04', p_reason: null }],
    ['reopen_day', { p_day: '2027-03-04' }],
  ]);
});

test('api: an error answer is thrown', async () => {
  const err = { code: '22023', message: 'day_in_past' };
  const api = createClosedDaysApi(fakeClient({
    closed_days: { data: null, error: err },
    close_day: { data: null, error: err },
    reopen_day: { data: false, error: null },
  }));
  await assert.rejects(api.list(), (e) => e === err);
  await assert.rejects(api.close('2020-01-01', 'x'), (e) => e === err);
  assert.equal(await api.reopen('2027-03-04'), false);
});
