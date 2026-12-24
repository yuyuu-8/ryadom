import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

import {
  createChatToken,
  isJpeg,
  parseCommand,
  parseDrawingQuery,
  signInitData,
  verifyChatToken,
  verifyInitData,
} from './telegram.ts';

const BOT_TOKEN = '123456:TEST-TOKEN-not-a-real-one';
const NOW = 1_800_000_000;

const fields = {
  auth_date: String(NOW - 60),
  query_id: 'AAE',
  user: JSON.stringify({ id: 42, first_name: 'Настя', language_code: 'ru' }),
  start_param: 'abc',
  chat_type: 'group',
};

test('initData signature matches an independent node:crypto implementation', async () => {
  // Reference implementation straight from the Telegram docs, written with a
  // different crypto API than the code under test.
  const dataCheckString = Object.keys(fields)
    .sort()
    .map((key) => `${key}=${fields[key as keyof typeof fields]}`)
    .join('\n');
  const secretKey = createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const expected = createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  const signed = await signInitData(fields, BOT_TOKEN);
  assert.equal(new URLSearchParams(signed).get('hash'), expected);
});

test('verifyInitData accepts valid data and returns the user', async () => {
  const signed = await signInitData(fields, BOT_TOKEN);
  const result = await verifyInitData(signed, BOT_TOKEN, { now: NOW });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.user.id, 42);
    assert.equal(result.data.user.first_name, 'Настя');
    assert.equal(result.data.startParam, 'abc');
    assert.equal(result.data.chatType, 'group');
  }
});

test('verifyInitData rejects tampered data', async () => {
  const signed = await signInitData(fields, BOT_TOKEN);
  const params = new URLSearchParams(signed);
  params.set('user', JSON.stringify({ id: 43, first_name: 'Mallory' }));
  const result = await verifyInitData(params.toString(), BOT_TOKEN, { now: NOW });
  assert.deepEqual(result, { ok: false, reason: 'bad_signature' });
});

test('verifyInitData rejects data signed with another bot token', async () => {
  const signed = await signInitData(fields, 'another:token');
  const result = await verifyInitData(signed, BOT_TOKEN, { now: NOW });
  assert.deepEqual(result, { ok: false, reason: 'bad_signature' });
});

test('verifyInitData rejects stale and malformed data', async () => {
  const signed = await signInitData(fields, BOT_TOKEN);
  assert.deepEqual(await verifyInitData(signed, BOT_TOKEN, { now: NOW + 2 * 86_400 }), {
    ok: false,
    reason: 'expired',
  });
  assert.deepEqual(await verifyInitData('', BOT_TOKEN), { ok: false, reason: 'malformed' });
  assert.deepEqual(await verifyInitData('user=x', BOT_TOKEN), { ok: false, reason: 'malformed' });
});

test('chat token round-trips group and private chat ids', async () => {
  for (const chatId of [-1001234567890, -42, 7, 5_000_000_000]) {
    const token = await createChatToken(chatId, BOT_TOKEN, { now: NOW });
    assert.match(token, /^[A-Za-z0-9_-]{1,64}$/, 'only start-parameter characters');
    assert.deepEqual(await verifyChatToken(token, BOT_TOKEN, { now: NOW + 10 }), {
      ok: true,
      chatId,
    });
  }
});

test('chat token rejects another chat id, another bot and expiry', async () => {
  const token = await createChatToken(-100, BOT_TOKEN, { now: NOW, ttlSeconds: 60 });

  const forged = token.replace(/^n[0-9a-z]+/, 'n' + (101).toString(36));
  assert.deepEqual(await verifyChatToken(forged, BOT_TOKEN, { now: NOW }), {
    ok: false,
    reason: 'bad_signature',
  });
  assert.deepEqual(await verifyChatToken(token, 'another:token', { now: NOW }), {
    ok: false,
    reason: 'bad_signature',
  });
  assert.deepEqual(await verifyChatToken(token, BOT_TOKEN, { now: NOW + 61 }), {
    ok: false,
    reason: 'expired',
  });
  assert.deepEqual(await verifyChatToken('garbage', BOT_TOKEN), { ok: false, reason: 'malformed' });
});

test('parseCommand handles bot mentions', () => {
  assert.equal(parseCommand('/draw', 'RyadomBot'), 'draw');
  assert.equal(parseCommand('/Draw@ryadombot now', 'RyadomBot'), 'draw');
  assert.equal(parseCommand('/draw@OtherBot', 'RyadomBot'), null);
  assert.equal(parseCommand('hello /draw', 'RyadomBot'), null);
  assert.equal(parseCommand(undefined, 'RyadomBot'), null);
});

test('parseDrawingQuery accepts only d_<file id>', () => {
  const fileId = 'AgACAgIAAxkDAAIBQ2Z-abcDEF_ghi-JKL0123456789mnopqrstuVWXYZ';
  assert.equal(parseDrawingQuery(`d_${fileId}`), fileId);
  assert.equal(parseDrawingQuery(` d_${fileId} `), fileId);
  assert.equal(parseDrawingQuery(fileId), null, 'the prefix is required');
  assert.equal(parseDrawingQuery('d_short'), null);
  assert.equal(parseDrawingQuery('d_https://evil.example/picture.jpg?aaaaaaaaaaaa'), null);
  assert.equal(parseDrawingQuery(`d_${'a'.repeat(201)}`), null);
  assert.equal(parseDrawingQuery(''), null);
});

test('isJpeg checks the magic bytes', () => {
  assert.equal(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), true);
  assert.equal(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), false);
  assert.equal(isJpeg(new Uint8Array()), false);
});
