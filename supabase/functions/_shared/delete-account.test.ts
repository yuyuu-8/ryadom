import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';

import { handleDeleteAccount } from './delete-account-handler.ts';
import { forgetAccessToken, type ServiceAccount } from './fcm.ts';
import type { NotifyEnv } from './notify-handler.ts';

// A throwaway key pair generated for this test run; nothing real.
const { privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const account: ServiceAccount = {
  project_id: 'ryadom-test',
  client_email: 'push@ryadom-test.iam.gserviceaccount.com',
  private_key: privateKey,
};
const env: NotifyEnv = {
  supabaseUrl: 'https://project.example',
  anonKey: 'anon-key',
  serviceKey: 'service-key',
  firebase: account,
};
const PERSON = '11111111-1111-4111-8111-111111111111';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let answers: Record<string, () => Response>;
const realFetch = globalThis.fetch;

const defaults: Record<string, () => Response> = {
  '/auth/v1/user': () => Response.json({ id: PERSON }),
  '/rpc/account_media': () => Response.json([{ name: 'couple-1/a.jpg' }, { name: 'couple-1/b.jpg' }]),
  '/rpc/partner_tokens': () => Response.json([{ token: 'partner-phone-1' }]),
  '/rpc/delete_account': () => new Response(null, { status: 204 }),
  '/rpc/forget_device': () => new Response(null, { status: 204 }),
  '/storage/v1/object/media': () => Response.json([]),
  'oauth2.googleapis.com/token': () => Response.json({ access_token: 'google-access', expires_in: 3600 }),
  'messages:send': () => Response.json({ name: 'projects/ryadom-test/messages/1' }),
};

beforeEach(() => {
  calls = [];
  answers = {};
  forgetAccessToken();
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const key = Object.keys(defaults).find((part) => url.includes(part));
    if (!key) throw new Error(`unexpected request to ${url}`);
    return (answers[key] ?? defaults[key])();
  }) as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

const request = (headers: Record<string, string> = { authorization: 'Bearer user-session' }, method = 'POST') =>
  new Request('https://fn.example/delete-account', { method, headers });
const callsTo = (part: string) => calls.filter((call) => call.url.includes(part));
const indexOf = (part: string) => calls.findIndex((call) => call.url.includes(part));
const bodyOf = (call: Call) => JSON.parse(String(call.init.body));
const headersOf = (call: Call) => call.init.headers as Record<string, string>;

test('deletes the account in the person\'s own name, then the files, then tells the partner', async () => {
  const response = await handleDeleteAccount(request(), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: true, removedFiles: 2 });

  // The lists are read with the server key, for the person the session belongs to.
  for (const name of ['/rpc/account_media', '/rpc/partner_tokens']) {
    const call = callsTo(name)[0];
    assert.equal(headersOf(call).authorization, 'Bearer service-key');
    assert.equal(Object.values(bodyOf(call))[0], PERSON);
  }

  // The deletion carries the person's session, never the server key.
  const deletion = callsTo('/rpc/delete_account')[0];
  assert.equal(headersOf(deletion).authorization, 'Bearer user-session');
  assert.equal(headersOf(deletion).apikey, 'anon-key');

  const removal = calls.find((call) => call.init.method === 'DELETE');
  assert.ok(removal);
  assert.deepEqual(bodyOf(removal), { prefixes: ['couple-1/a.jpg', 'couple-1/b.jpg'] });

  const sends = callsTo('messages:send');
  assert.equal(sends.length, 1);
  assert.equal(bodyOf(sends[0]).message.token, 'partner-phone-1');
  assert.deepEqual(bodyOf(sends[0]).message.data, { type: 'ended' });
  assert.deepEqual(bodyOf(sends[0]).message.android, { priority: 'HIGH', ttl: '86400s' });

  // Order: read the lists, delete, and only then touch files and phones.
  const deletedAt = indexOf('/rpc/delete_account');
  assert.ok(indexOf('/rpc/account_media') < deletedAt && indexOf('/rpc/partner_tokens') < deletedAt);
  assert.ok(calls.indexOf(removal) > deletedAt && indexOf('messages:send') > deletedAt);
});

test('nothing is removed and nobody is told when the database refuses to delete', async () => {
  answers['/rpc/delete_account'] = () => new Response('boom', { status: 500 });
  const response = await handleDeleteAccount(request(), env);
  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: 'delete_failed' });
  assert.equal(calls.some((call) => call.init.method === 'DELETE'), false);
  assert.equal(callsTo('messages:send').length, 0);
});

test('without a valid session nothing is looked up or deleted', async () => {
  assert.equal((await handleDeleteAccount(request({}), env)).status, 401);
  answers['/auth/v1/user'] = () => new Response('{}', { status: 401 });
  assert.equal((await handleDeleteAccount(request(), env)).status, 401);
  assert.equal((await handleDeleteAccount(request(undefined, 'GET'), env)).status, 405);
  assert.equal(callsTo('/rpc/').length, 0);
});

test('the account is still deleted when files or phones cannot be looked up or reached', async () => {
  answers['/rpc/account_media'] = () => new Response('down', { status: 500 });
  answers['/rpc/partner_tokens'] = () => new Response('down', { status: 500 });
  const response = await handleDeleteAccount(request(), env);
  assert.deepEqual(await response.json(), { deleted: true, removedFiles: 0 });
  assert.equal(callsTo('/rpc/delete_account').length, 1);

  calls = [];
  answers = { '/storage/v1/object/media': () => new Response('down', { status: 500 }), 'messages:send': () => new Response('UNREGISTERED', { status: 404 }) };
  const second = await handleDeleteAccount(request(), env);
  assert.deepEqual(await second.json(), { deleted: true, removedFiles: 0 });
  assert.deepEqual(bodyOf(callsTo('/rpc/forget_device')[0]), { device_token: 'partner-phone-1' });
});

test('files are removed a hundred at a time; a single person without the Firebase key is deleted too', async () => {
  answers['/rpc/account_media'] = () => Response.json(Array.from({ length: 230 }, (_, i) => ({ name: `couple-1/${i}.jpg` })));
  answers['/rpc/partner_tokens'] = () => Response.json([]);
  const response = await handleDeleteAccount(request(), { ...env, firebase: null });
  assert.deepEqual(await response.json(), { deleted: true, removedFiles: 230 });
  const removals = calls.filter((call) => call.init.method === 'DELETE');
  assert.deepEqual(removals.map((call) => bodyOf(call).prefixes.length), [100, 100, 30]);
  assert.equal(callsTo('messages:send').length, 0);
});
