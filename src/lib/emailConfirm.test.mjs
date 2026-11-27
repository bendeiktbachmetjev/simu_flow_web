import test from 'node:test';
import assert from 'node:assert/strict';
import { readTokenHash, classifyVerifyError } from './emailConfirm.js';

test('readTokenHash: returns a valid hash', () => {
  assert.equal(readTokenHash('?token_hash=abcDEF12_-xyz&type=email'), 'abcDEF12_-xyz');
  assert.equal(readTokenHash('token_hash=abcdefgh'), 'abcdefgh');
  assert.equal(readTokenHash('?type=email&token_hash=preview-token-0000000000'), 'preview-token-0000000000');
});

test('readTokenHash: ignores the type parameter', () => {
  assert.equal(readTokenHash('?token_hash=abcdefgh&type=recovery'), 'abcdefgh');
  assert.equal(readTokenHash('?token_hash=abcdefgh'), 'abcdefgh');
});

test('readTokenHash: trims surrounding spaces', () => {
  assert.equal(readTokenHash('?token_hash=%20abcdefgh%20'), 'abcdefgh');
});

test('readTokenHash: length limits 8..200', () => {
  assert.equal(readTokenHash('?token_hash=abcdefg'), null);
  assert.equal(readTokenHash('?token_hash=' + 'a'.repeat(8)), 'a'.repeat(8));
  assert.equal(readTokenHash('?token_hash=' + 'a'.repeat(200)), 'a'.repeat(200));
  assert.equal(readTokenHash('?token_hash=' + 'a'.repeat(201)), null);
});

test('readTokenHash: missing, empty or bad characters give null', () => {
  assert.equal(readTokenHash(''), null);
  assert.equal(readTokenHash('?'), null);
  assert.equal(readTokenHash('?type=email'), null);
  assert.equal(readTokenHash('?token_hash='), null);
  assert.equal(readTokenHash('?token_hash=%20%20%20'), null);
  assert.equal(readTokenHash('?token_hash=abc%20defgh'), null);
  assert.equal(readTokenHash('?token_hash=abcdefgh%3Cscript%3E'), null);
  assert.equal(readTokenHash('?token_hash=abcd.efgh'), null);
  assert.equal(readTokenHash('?token_hash=ąčęėįšųūž1'), null);
});

test('readTokenHash: non-string input gives null', () => {
  assert.equal(readTokenHash(undefined), null);
  assert.equal(readTokenHash(null), null);
  assert.equal(readTokenHash(42), null);
  assert.equal(readTokenHash({}), null);
});

test('classifyVerifyError: expired / used / invalid links are "used"', () => {
  assert.equal(classifyVerifyError({ status: 403, code: 'otp_expired' }), 'used');
  assert.equal(classifyVerifyError({ status: 403 }), 'used');
  assert.equal(classifyVerifyError({ code: 'otp_expired' }), 'used');
  for (const status of [400, 401, 404, 422]) {
    assert.equal(classifyVerifyError({ status }), 'used', `status ${status}`);
  }
  assert.equal(classifyVerifyError({ status: '403' }), 'used');
});

test('classifyVerifyError: network, rate limit and server problems are "error"', () => {
  assert.equal(classifyVerifyError({ status: 0, name: 'AuthRetryableFetchError' }), 'error');
  assert.equal(classifyVerifyError({ message: 'Failed to fetch' }), 'error');
  assert.equal(classifyVerifyError({ status: 429 }), 'error');
  for (const status of [500, 502, 503, 504]) {
    assert.equal(classifyVerifyError({ status }), 'error', `status ${status}`);
  }
});

test('classifyVerifyError: any other shape is "error"', () => {
  assert.equal(classifyVerifyError(undefined), 'error');
  assert.equal(classifyVerifyError(null), 'error');
  assert.equal(classifyVerifyError('boom'), 'error');
  assert.equal(classifyVerifyError(403), 'error');
  assert.equal(classifyVerifyError({}), 'error');
  assert.equal(classifyVerifyError({ status: 'abc' }), 'error');
  assert.equal(classifyVerifyError(new Error('x')), 'error');
});
