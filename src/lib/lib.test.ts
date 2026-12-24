import assert from 'node:assert/strict';
import { test } from 'node:test';

import { daysTogether } from './days-together.ts';
import { formatInviteCode, isCompleteInviteCode, normalizeInviteCode } from './invite-code.ts';

test('normalizeInviteCode cleans typed and pasted input', () => {
  assert.equal(normalizeInviteCode('abcd-efgh'), 'ABCDEFGH');
  assert.equal(normalizeInviteCode('  k7m2 xq9p  '), 'K7M2XQ9P');
  assert.equal(normalizeInviteCode('O0I1ab'), 'AB', 'look-alike characters are never part of a code');
  assert.equal(normalizeInviteCode('ABCDEFGHJK'), 'ABCDEFGH', 'extra characters are cut');
  assert.equal(normalizeInviteCode('код: K7M2XQ9P'), 'K7M2XQ9P');
});

test('isCompleteInviteCode and formatInviteCode', () => {
  assert.equal(isCompleteInviteCode('K7M2XQ9P'), true);
  assert.equal(isCompleteInviteCode('K7M2XQ9'), false);
  assert.equal(isCompleteInviteCode('K7M2XQ90'), false);
  assert.equal(formatInviteCode('K7M2XQ9P'), 'K7M2-XQ9P');
  assert.equal(formatInviteCode('k7'), 'K7');
});

test('daysTogether counts the first day as day 1', () => {
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);
  assert.equal(daysTogether('2026-12-24', at(2026, 12, 24)), 1);
  assert.equal(daysTogether('2026-12-24', at(2026, 12, 25, 0)), 2);
  assert.equal(daysTogether('2026-12-24', at(2026, 12, 24, 23)), 1, 'time of day does not matter');
  assert.equal(daysTogether('2024-02-14', at(2025, 2, 14)), 367, '2024 is a leap year');
  assert.equal(daysTogether('2026-03-28', at(2026, 3, 30)), 3, 'across a daylight-saving change');
});

test('daysTogether rejects future and invalid dates', () => {
  const now = new Date(2026, 11, 24);
  assert.equal(daysTogether('2026-12-25', now), null);
  assert.equal(daysTogether('2024-02-31', now), null);
  assert.equal(daysTogether('14.02.2024', now), null);
  assert.equal(daysTogether('', now), null);
});
