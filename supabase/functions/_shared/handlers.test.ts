import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { handleDraw } from './draw-handler.ts';
import type { Env } from './env.ts';
import { createChatToken, signInitData } from './telegram.ts';
import { handleWebhook } from './webhook-handler.ts';

const env: Env = {
  botToken: '123456:TEST-TOKEN-not-a-real-one',
  botUsername: 'RyadomTestBot',
  webhookSecret: 'hook-secret',
  miniAppUrl: 'https://miniapp.example',
  storageChatId: '-1009999',
};

const FILE_ID = 'AgACAgIAAxkDAAIBQ2Z-abcDEF_ghi-JKL0123456789mnopqrstuVWXYZ';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

// --- fetch stub ------------------------------------------------------------

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
/** What the fake Telegram answers; a test overrides single methods. */
const telegramDefaults: Record<string, unknown> = {
  getChatMember: { ok: true, result: { status: 'member' } },
  sendPhoto: { ok: true, result: { photo: [{ file_id: 'small' }, { file_id: FILE_ID }] } },
  savePreparedInlineMessage: { ok: true, result: { id: 'prepared-1', expiration_date: 0 } },
};
let telegram: Record<string, unknown> = {};
const methodOf = (url: string) => url.split('/').pop() as string;
let respond: (url: string) => Response;
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  telegram = {};
  respond = (url) =>
    Response.json(telegram[methodOf(url)] ?? telegramDefaults[methodOf(url)] ?? { ok: true, result: {} });
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return respond(url);
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

// --- helpers ---------------------------------------------------------------

function webhookRequest(update: unknown, secret = env.webhookSecret): Request {
  return new Request('https://fn.example/telegram-webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
    body: JSON.stringify(update),
  });
}

async function initData(extra: Record<string, string> = {}, userId = 42): Promise<string> {
  return signInitData(
    {
      auth_date: String(Math.floor(Date.now() / 1000)),
      user: JSON.stringify({ id: userId, first_name: 'Настя' }),
      ...extra,
    },
    env.botToken,
  );
}

function drawRequest(data: string, image: Uint8Array = JPEG): Request {
  const form = new FormData();
  form.set('initData', data);
  form.set('image', new Blob([image as BlobPart], { type: 'image/jpeg' }), 'drawing.jpg');
  return new Request('https://fn.example/telegram-draw', { method: 'POST', body: form });
}

// --- webhook ---------------------------------------------------------------

test('webhook rejects a wrong secret token', async () => {
  const response = await handleWebhook(webhookRequest({}, 'wrong'), env);
  assert.equal(response.status, 403);
});

test('/draw in a group answers with a signed Mini App link for that chat', async () => {
  const response = await handleWebhook(
    webhookRequest({ message: { chat: { id: -1001234, type: 'supergroup' }, text: '/draw' } }),
    env,
  );
  const body = await response.json();
  assert.equal(body.method, 'sendMessage');
  assert.equal(body.chat_id, -1001234);

  const url: string = body.reply_markup.inline_keyboard[0][0].url;
  assert.ok(url.startsWith('https://t.me/RyadomTestBot?startapp='));

  // The link must be usable by the upload endpoint for exactly this chat.
  const token = url.split('startapp=')[1];
  const draw = await handleDraw(drawRequest(await initData({ start_param: token })), env);
  assert.equal(draw.status, 200);
  const sendPhoto = calls.find((call) => call.url.endsWith('/sendPhoto'));
  assert.ok(sendPhoto, 'sendPhoto was called');
  assert.equal((sendPhoto.init.body as FormData).get('chat_id'), '-1001234');
});

test('webhook ignores ordinary messages and commands for other bots', async () => {
  for (const text of ['привет', '/draw@OtherBot', undefined]) {
    const response = await handleWebhook(
      webhookRequest({ message: { chat: { id: 1, type: 'group' }, text } }),
      env,
    );
    assert.equal(await response.text(), 'ok');
  }
});

test('empty inline query offers the Draw button and no results', async () => {
  const response = await handleWebhook(
    webhookRequest({ inline_query: { id: 'q1', query: '' } }),
    env,
  );
  const body = await response.json();
  assert.equal(body.method, 'answerInlineQuery');
  assert.equal(body.inline_query_id, 'q1');
  assert.deepEqual(body.results, []);
  assert.deepEqual(body.button.web_app, { url: 'https://miniapp.example/?from=inline' });
});

test('inline query with a file id returns that drawing as a cached photo', async () => {
  const response = await handleWebhook(
    webhookRequest({ inline_query: { id: 'q2', query: `d_${FILE_ID}` } }),
    env,
  );
  const body = await response.json();
  assert.equal(body.results.length, 1);
  assert.equal(body.results[0].type, 'photo');
  assert.equal(body.results[0].photo_file_id, FILE_ID);
  assert.ok(body.results[0].id.length <= 64);
  assert.equal(body.results[0].photo_url, undefined, 'no public URL is involved');
});

test('/draw inside a forum topic is answered in the same topic', async () => {
  const inTopic = await handleWebhook(
    webhookRequest({
      message: { chat: { id: -100, type: 'supergroup' }, text: '/draw', message_thread_id: 7, is_topic_message: true },
    }),
    env,
  );
  assert.equal((await inTopic.json()).message_thread_id, 7);

  // message_thread_id is also set on plain replies; only real topics count.
  const reply = await handleWebhook(
    webhookRequest({ message: { chat: { id: -100, type: 'supergroup' }, text: '/draw', message_thread_id: 7 } }),
    env,
  );
  assert.equal((await reply.json()).message_thread_id, undefined);
});

test('"/id" in a channel makes the bot report the channel id; other posts are ignored', async () => {
  const response = await handleWebhook(
    webhookRequest({ channel_post: { chat: { id: -1009999 }, text: '/id' } }),
    env,
  );
  const body = await response.json();
  assert.equal(body.method, 'sendMessage');
  assert.equal(body.chat_id, -1009999);
  assert.match(body.text, /-1009999/);

  const other = await handleWebhook(
    webhookRequest({ channel_post: { chat: { id: -1009999 }, text: '/draw' } }),
    env,
  );
  assert.equal(await other.text(), 'ok');
});

// --- drawing upload --------------------------------------------------------

test('upload without a chat link goes to the storage channel and comes back as a prepared message', async () => {
  const response = await handleDraw(drawRequest(await initData()), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    mode: 'share',
    messageId: 'prepared-1',
    query: `d_${FILE_ID}`,
  });

  assert.deepEqual(calls.map((call) => methodOf(call.url)), ['sendPhoto', 'savePreparedInlineMessage']);
  const upload = calls[0].init.body as FormData;
  assert.equal(upload.get('chat_id'), '-1009999', 'uploaded to the storage channel');
  assert.equal(upload.get('caption'), null, 'no personal data in the storage channel');

  const prepared = JSON.parse(calls[1].init.body as string);
  assert.equal(prepared.user_id, 42, 'only the author can send it');
  assert.equal(prepared.result.photo_file_id, FILE_ID, 'the largest photo size is used');
  assert.equal(prepared.allow_user_chats, true);
  assert.equal(prepared.allow_group_chats, true);
});

test('upload with a chat link checks membership and posts the photo with the author name', async () => {
  const token = await createChatToken(-555, env.botToken);
  const response = await handleDraw(drawRequest(await initData({ start_param: token })), env);
  assert.deepEqual(await response.json(), { mode: 'chat' });

  assert.deepEqual(calls.map((call) => methodOf(call.url)), ['getChatMember', 'sendPhoto']);
  const form = calls[1].init.body as FormData;
  assert.equal(form.get('chat_id'), '-555');
  assert.equal(form.get('caption'), '🎨 Настя');
  assert.ok(form.get('photo') instanceof Blob);
  assert.ok(calls[1].url.includes(`/bot${env.botToken}/`));
});

test('upload is refused for people who left or were removed from the chat', async () => {
  const token = await createChatToken(-555, env.botToken);
  for (const status of ['left', 'kicked']) {
    calls = [];
    telegram = { getChatMember: { ok: true, result: { status } } };
    const response = await handleDraw(drawRequest(await initData({ start_param: token })), env);
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), { error: 'not_a_chat_member' });
    assert.deepEqual(calls.map((call) => methodOf(call.url)), ['getChatMember'], 'nothing was posted');
  }
});

test('when membership cannot be checked the bot does not post; the user sends it themselves', async () => {
  const token = await createChatToken(-555, env.botToken);
  telegram = { getChatMember: { ok: false, description: 'Bad Request: CHAT_ADMIN_REQUIRED' } };

  const response = await handleDraw(drawRequest(await initData({ start_param: token })), env);
  assert.equal((await response.json()).mode, 'share');

  const posted = calls.filter((call) => methodOf(call.url) === 'sendPhoto');
  assert.equal(posted.length, 1);
  assert.equal((posted[0].init.body as FormData).get('chat_id'), '-1009999', 'only the storage channel, never the group');
});

test('private chat link skips the membership request', async () => {
  const token = await createChatToken(42, env.botToken);
  const response = await handleDraw(drawRequest(await initData({ start_param: token })), env);
  assert.deepEqual(await response.json(), { mode: 'chat' });
  assert.deepEqual(calls.map((call) => methodOf(call.url)), ['sendPhoto']);
});

test('upload rejects forged initData, forged chat links, non-JPEG and oversized files', async () => {
  const forged = await signInitData(
    { auth_date: String(Math.floor(Date.now() / 1000)), user: '{"id":42,"first_name":"x"}' },
    'another:token',
  );
  assert.equal((await handleDraw(drawRequest(forged), env)).status, 401);

  const stale = await signInitData(
    { auth_date: String(Math.floor(Date.now() / 1000) - 4 * 3600), user: '{"id":42,"first_name":"x"}' },
    env.botToken,
  );
  assert.deepEqual(await (await handleDraw(drawRequest(stale), env)).json(), { error: 'init_data_expired' });

  const otherBotToken = await createChatToken(-555, 'another:token');
  const badLink = await handleDraw(
    drawRequest(await initData({ start_param: otherBotToken })),
    env,
  );
  assert.equal(badLink.status, 403);

  assert.equal((await handleDraw(drawRequest(await initData(), PNG), env)).status, 415);

  const huge = new Uint8Array(1024 * 1024 + 1);
  huge.set(JPEG);
  assert.equal((await handleDraw(drawRequest(await initData(), huge), env)).status, 413);

  assert.equal(calls.length, 0, 'nothing reached Telegram');
});

test('upload reports failures of Telegram and a missing storage channel', async () => {
  telegram = { sendPhoto: { ok: false, description: 'Forbidden: bot is not a member of the channel chat' } };
  assert.equal((await handleDraw(drawRequest(await initData()), env)).status, 502);

  telegram = { savePreparedInlineMessage: { ok: false, description: 'Bad Request' } };
  assert.equal((await handleDraw(drawRequest(await initData()), env)).status, 502);

  calls = [];
  const response = await handleDraw(drawRequest(await initData()), { ...env, storageChatId: '' });
  assert.equal(response.status, 503);
  assert.equal(calls.length, 0);
});

test('upload answers CORS preflight', async () => {
  const response = await handleDraw(
    new Request('https://fn.example/telegram-draw', { method: 'OPTIONS' }),
    env,
  );
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
});
