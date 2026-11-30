import assert from 'node:assert/strict';
import test from 'node:test';
import { SESSION_MAX_AGE_MS, matchesSessionVersion, sessionExpired } from './auth.js';

test('a session expires 30 days after sign-in regardless of activity', () => {
  const signedInAt = Date.parse('2026-11-01T10:00:00Z');
  assert.equal(sessionExpired({ authenticatedAt: signedInAt }, signedInAt + SESSION_MAX_AGE_MS), false);
  assert.equal(sessionExpired({ authenticatedAt: signedInAt }, signedInAt + SESSION_MAX_AGE_MS + 1), true);
  assert.equal(sessionExpired({ authenticatedAt: signedInAt }, signedInAt + 1000), false);
});

test('sessions without a sign-in time are not treated as expired', () => {
  assert.equal(sessionExpired({}), false);
  assert.equal(sessionExpired({ authenticatedAt: 'x' }), false);
  assert.equal(sessionExpired(undefined), false);
});

test('a session is valid only for the current session version of the user', () => {
  assert.equal(matchesSessionVersion({ sessionVersion: 2 }, { sessionVersion: 2 }), true);
  assert.equal(matchesSessionVersion({ sessionVersion: 3 }, { sessionVersion: 2 }), false);
  assert.equal(matchesSessionVersion(null, { sessionVersion: 0 }), false);
  assert.equal(matchesSessionVersion({}, {}), true);
});
