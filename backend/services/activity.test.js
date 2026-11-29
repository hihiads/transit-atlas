import assert from 'node:assert/strict';
import test from 'node:test';
import { dailyIpKey, recentZagrebDays } from './activity.js';

test('deduplicates IP representations within a day and rotates the key across days', () => {
  const key = (ip, day = '2026-11-29') => dailyIpKey(day, ip, 'test-secret');
  assert.equal(key('192.0.2.1'), key('::ffff:c000:201'));
  assert.equal(key('2001:db8::1'), key('2001:0DB8:0:0:0:0:0:1'));
  assert.notEqual(key('192.0.2.1'), key('192.0.2.2'));
  assert.notEqual(key('192.0.2.1'), key('192.0.2.1', '2026-11-30'));
  assert.equal(key('192.0.2.1, 192.0.2.2'), null);
});

test('uses Zagreb calendar days when daylight saving time changes', () => {
  assert.deepEqual(recentZagrebDays(new Date('2026-03-29T22:00:00Z'), 3), ['2026-03-30', '2026-03-29', '2026-03-28']);
  assert.deepEqual(recentZagrebDays(new Date('2026-10-25T22:59:59Z'), 2), ['2026-10-25', '2026-10-24']);
});
