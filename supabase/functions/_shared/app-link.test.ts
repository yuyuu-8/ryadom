import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { CONFIRM_LINK, handleAppCommand, postDrawingToApp } from './app-link.ts';
import { handleDraw } from './draw-handler.ts';
import type { Env } from './env.ts';
import type { NotifyEnv } from './notify-handler.ts';
import { isRecoveryCode, normalizeRecoveryCode, recoveryCredentials } from './recovery-code.ts';
import { signInitData } from './telegram.ts';
import { handleWebhook } from './webhook-handler.ts';

const app: NotifyEnv = { supabaseUrl: 'https://project.example', anonKey: 'anon-key', serviceKey: 'service-key', firebase: null };
const env: Env = {
  botToken: '123456:TEST-TOKEN-not-a-real-one',
  botUsername: 'RyadomTestBot',
  webhookSecret: 'hook-secret',
  miniAppUrl: 'https://miniapp.example',
  storageChatId: '-1009999',
};
const TG = 4242;
const USER = '11111111-1111-4111-8111-111111111111';
const COUPLE = '22222222-2222-4222-8222-222222222222';
const POST = '33333333-3333-4333-8333-333333333333';
const CODE = 'a'.repeat(32);

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let rpcs: Record<string, unknown>;
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  rpcs = {
    telegram_account: [{ user_id: USER, display_name: 'Аня', couple_id: COUPLE }],
    telegram_link_start: 'Аня',
    telegram_link_confirm: 'Аня',
    telegram_post: POST,
    telegram_unlink: true,
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const name = url.split('/rpc/')[1];
    if (name) return name in rpcs ? Response.json(rpcs[name]) : new Response('missing', { status: 404 });
    if (url.includes('/auth/v1/admin/users/')) return Response.json({ id: USER });
    if (url.includes('/storage/v1/object/media/')) return Response.json({ Key: 'media/x' });
    if (url.includes('api.telegram.org')) return Response.json({ ok: true, result: { status: 'member', photo: [{ file_id: 'f' }], id: 'p' } });
    throw new Error(`unexpected request to ${url}`);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const rpcCalls = (name: string) => calls.filter((call) => call.url.endsWith(`/rpc/${name}`));
const bodyOf = (call: Call) => JSON.parse(String(call.init.body));

test('opening the bot from the app asks to confirm, naming the account; the button confirms', async () => {
  const asked = await handleAppCommand(app, TG, `/start link_${CODE}`);
  assert.match(asked!.text, /«Аня»/);
  assert.deepEqual(asked!.reply_markup, { keyboard: [[{ text: CONFIRM_LINK }]], resize_keyboard: true, one_time_keyboard: true });
  assert.deepEqual(bodyOf(rpcCalls('telegram_link_start')[0]), { link_code: CODE, telegram: TG });
  assert.equal(rpcCalls('telegram_link_confirm').length, 0);

  const done = await handleAppCommand(app, TG, CONFIRM_LINK);
  assert.match(done!.text, /Готово/);
  assert.deepEqual(bodyOf(rpcCalls('telegram_link_confirm')[0]), { telegram: TG });

  rpcs.telegram_link_start = null;
  assert.match((await handleAppCommand(app, TG, `/start link_${CODE}`))!.text, /устарела/);
  rpcs.telegram_link_confirm = null;
  assert.match((await handleAppCommand(app, TG, CONFIRM_LINK))!.text, /нечего/);
});

test('a note goes into the feed in the person\'s name; without a link or a couple it does not', async () => {
  const sent = await handleAppCommand(app, TG, '/note   Скучаю по тебе ');
  assert.match(sent!.text, /Отправлено/);
  assert.deepEqual(bodyOf(rpcCalls('telegram_post')[0]), { telegram: TG, post_kind: 'note', post_body: 'Скучаю по тебе', post_image: null });

  calls = [];
  assert.match((await handleAppCommand(app, TG, '/note'))!.text, /после команды/);
  assert.match((await handleAppCommand(app, TG, `/note ${'я'.repeat(501)}`))!.text, /длинно/);
  rpcs.telegram_account = [{ user_id: USER, display_name: 'Аня', couple_id: null }];
  assert.match((await handleAppCommand(app, TG, '/note привет'))!.text, /соединитесь/);
  rpcs.telegram_account = [];
  assert.match((await handleAppCommand(app, TG, '/note привет'))!.text, /не привязан/);
  assert.equal(rpcCalls('telegram_post').length, 0);
});

test('a recovery code is given only on the second, explicit command, and only to a linked person', async () => {
  const warned = await handleAppCommand(app, TG, '/code');
  assert.match(warned!.text, /\/newcode/);
  assert.equal(calls.some((call) => call.url.includes('/admin/users/')), false);

  const given = await handleAppCommand(app, TG, '/newcode');
  const code = normalizeRecoveryCode(/<code>([^<]+)<\/code>/.exec(given!.text)![1]);
  assert.ok(isRecoveryCode(code));
  const saved = calls.filter((call) => call.url.includes(`/admin/users/${USER}`)).map(bodyOf);
  assert.deepEqual(saved, [{ email: recoveryCredentials(code)!.email, email_confirm: true }, { password: recoveryCredentials(code)!.password }]);

  calls = [];
  rpcs.telegram_account = [];
  assert.match((await handleAppCommand(app, TG, '/newcode'))!.text, /не привязан/);
  assert.match((await handleAppCommand(app, TG, '/code'))!.text, /не привязан/);
  assert.equal(calls.some((call) => call.url.includes('/admin/users/')), false);
});

test('unlinking, and messages that are not about the app', async () => {
  assert.match((await handleAppCommand(app, TG, '/unlink'))!.text, /отвязан/);
  assert.equal(await handleAppCommand(app, TG, '/draw'), null);
  assert.equal(await handleAppCommand(app, TG, '/start'), null);
  assert.equal(await handleAppCommand(app, TG, '/start link_short'), null);
  assert.equal(await handleAppCommand(app, TG, 'привет'), null);
});

const update = (text: string, type: string) =>
  new Request('https://fn.example/telegram-webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': env.webhookSecret },
    body: JSON.stringify({ message: { chat: { id: type === 'private' ? TG : -100, type }, from: { id: TG }, text } }),
  });

test('the webhook handles app commands in a private chat only', async () => {
  const inPrivate = await (await handleWebhook(update('/note привет', 'private'), env, app)).json();
  assert.equal(inPrivate.method, 'sendMessage');
  assert.equal(inPrivate.chat_id, TG);
  assert.match(inPrivate.text, /Отправлено/);

  calls = [];
  const inGroup = await handleWebhook(update('/newcode', 'supergroup'), env, app);
  assert.equal(await inGroup.text(), 'ok');
  assert.equal(calls.length, 0);
  // Without the project's keys the bot still draws and ignores the rest.
  const unconfigured = await handleWebhook(update('/note привет', 'private'), env, null);
  assert.equal(await unconfigured.text(), 'ok');
});

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
async function drawRequest(fields: Record<string, string>, withImage = true): Promise<Request> {
  const form = new FormData();
  form.set('initData', await signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: TG, first_name: 'Аня' }) }, env.botToken));
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  if (withImage) form.set('image', new Blob([JPEG], { type: 'image/jpeg' }), 'drawing.jpg');
  return new Request('https://fn.example/telegram-draw', { method: 'POST', body: form });
}

test('the Mini App learns whether to offer the app, and a drawing goes there only when asked', async () => {
  assert.deepEqual(await (await handleDraw(await drawRequest({ probe: '1' }, false), env, app)).json(), { linked: true });
  rpcs.telegram_account = [{ user_id: USER, display_name: 'Аня', couple_id: null }];
  assert.deepEqual(await (await handleDraw(await drawRequest({ probe: '1' }, false), env, app)).json(), { linked: false });
  assert.deepEqual(await (await handleDraw(await drawRequest({ probe: '1' }, false), env, null)).json(), { linked: false });
  rpcs.telegram_account = [{ user_id: USER, display_name: 'Аня', couple_id: COUPLE }];

  calls = [];
  const plain = await (await handleDraw(await drawRequest({}), env, app)).json();
  assert.equal('toApp' in plain, false);
  assert.equal(calls.some((call) => call.url.includes('/storage/')), false);

  calls = [];
  const both = await (await handleDraw(await drawRequest({ toApp: '1' }), env, app)).json();
  assert.equal(both.toApp, true);
  const upload = calls.find((call) => call.url.includes('/storage/v1/object/media/'))!;
  assert.match(upload.url, new RegExp(`/media/${COUPLE}/tg-[a-z0-9]+-[a-f0-9]{8}\\.jpg$`));
  const posted = bodyOf(rpcCalls('telegram_post')[0]);
  assert.equal(posted.post_kind, 'drawing');
  assert.ok(upload.url.endsWith(posted.post_image));
});

test('a drawing is not posted when the file cannot be stored', async () => {
  const inner = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes('/storage/') ? new Response('full', { status: 507 }) : inner(input, init)) as typeof fetch;
  assert.equal(await postDrawingToApp(app, TG, new Blob([JPEG])), false);
  assert.equal(rpcCalls('telegram_post').length, 0);
});
