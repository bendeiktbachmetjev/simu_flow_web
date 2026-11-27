// Pure helpers for the /confirm-email page. No React, no browser globals,
// so `node --test` can run them.

const TOKEN_HASH_RE = /^[A-Za-z0-9_-]{8,200}$/;

/**
 * Reads the sign-up token hash from a query string such as
 * `?token_hash=abc&type=email`. Returns the hash, or null when it is missing
 * or does not look like a token hash. The `type` parameter is ignored on
 * purpose: this page only ever confirms sign-up addresses.
 */
export function readTokenHash(search) {
  if (typeof search !== 'string') return null;
  let raw;
  try {
    raw = new URLSearchParams(search).get('token_hash');
  } catch {
    return null;
  }
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return TOKEN_HASH_RE.test(value) ? value : null;
}

const USED_STATUSES = new Set([400, 401, 403, 404, 422]);

/**
 * Sorts the error returned by `auth.verifyOtp` into
 * 'used'  – the link is expired, already used or invalid (a new link is needed);
 * 'error' – anything else (network failure, rate limit, server error): trying again may help.
 */
export function classifyVerifyError(error) {
  if (!error || typeof error !== 'object') return 'error';
  if (error.code === 'otp_expired') return 'used';
  const status = Number(error.status);
  if (Number.isInteger(status) && USED_STATUSES.has(status)) return 'used';
  return 'error';
}
