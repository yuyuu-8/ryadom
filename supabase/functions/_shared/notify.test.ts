import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { afterEach, beforeEach, test } from 'node:test';

import { forgetAccessToken, parseServiceAccount, signAssertion, type ServiceAccount } from './fcm.ts';
import { handleDeliver } from './deliver-handler.ts';
import { handleNotify, type NotifyEnv } from './notify-handler.ts';

// A throwaway key pair generated for this test run; nothing real.
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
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

const SENDER = '11111111-1111-4111-8111-111111111111';
const POST = '22222222-2222-4222-8222-222222222222';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let answers: Record<string, () => Response>;
const realFetch = globalThis.fetch;

const defaults: Record<string, () => Response> = {
  '/auth/v1/user': () => Response.json({ id: SENDER }),
  '/rpc/push_targets': () =>
    Response.json([{ token: 'phone-token-1', author_name: 'Аня', kind: 'note', body: 'Скучаю', image_path: null }]),
  '/rpc/orphan_media': () => Response.json([]),
  '/storage/v1/object/sign/media/': () =>
    Response.json({ signedURL: '/object/sign/media/couple-1/photo.jpg?token=signed' }),
  '/storage/v1/object/media': () => Response.json([]),
  '/rpc/partner_tokens': () => Response.json([{ token: 'partner-phone-1' }, { token: 'partner-phone-2' }]),
  '/rpc/forget_device': () => new Response(null, { status: 204 }),
  '/rest/v1/couples': () => Response.json([{ color: 'teal' }]),
  '/rest/v1/profiles': () => Response.json([{ animal: 'fox', mood: 'miss', status: 'жду вечера', mood_at: '2026-12-28T10:00:00Z' }]),
  '/rpc/deliver_due': () => Response.json([{ post_id: POST, author_id: SENDER }]),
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

function request(body: unknown = { postId: POST }, headers: Record<string, string> = { authorization: 'Bearer user-session' }) {
  return new Request('https://fn.example/notify', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
const callsTo = (part: string) => calls.filter((call) => call.url.includes(part));
const bodyOf = (call: Call) => JSON.parse(String(call.init.body));
const headersOf = (call: Call) => call.init.headers as Record<string, string>;

test('delivers the post to the partner as a high priority data message', async () => {
  const response = await handleNotify(request(), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { sent: 1 });

  // The sender is whoever the session belongs to, not something the client claims.
  assert.equal(headersOf(callsTo('/auth/v1/user')[0]).authorization, 'Bearer user-session');
  const lookup = callsTo('/rpc/push_targets')[0];
  assert.deepEqual(bodyOf(lookup), { post: POST, author: SENDER });
  assert.equal(headersOf(lookup).authorization, 'Bearer service-key');

  const [send] = callsTo('messages:send');
  assert.match(send.url, /projects\/ryadom-test\/messages:send$/);
  assert.equal(headersOf(send).authorization, 'Bearer google-access');
  assert.deepEqual(bodyOf(send).message, {
    token: 'phone-token-1',
    data: { type: 'post', post: POST, kind: 'note', body: 'Скучаю', author: 'Аня' },
    android: { priority: 'HIGH', ttl: '86400s', collapse_key: 'post' },
  });
});

test('the request Google receives is signed by the service account', async () => {
  await handleNotify(request(), env);
  const form = new URLSearchParams(String(callsTo('oauth2.googleapis.com')[0].init.body));
  assert.equal(form.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');

  const [header, claims, signature] = (form.get('assertion') as string).split('.');
  const verifier = createVerify('RSA-SHA256').update(`${header}.${claims}`);
  assert.equal(verifier.verify(publicKey, Buffer.from(signature, 'base64url')), true);
  const decoded = JSON.parse(Buffer.from(claims, 'base64url').toString());
  assert.equal(decoded.iss, account.client_email);
  assert.equal(decoded.scope, 'https://www.googleapis.com/auth/firebase.messaging');
  assert.equal(decoded.exp - decoded.iat, 3600);
});

test('the Google access token is reused between requests', async () => {
  await handleNotify(request(), env);
  await handleNotify(request(), env);
  assert.equal(callsTo('oauth2.googleapis.com').length, 1);
  assert.equal(callsTo('messages:send').length, 2);
});

test('a hug has an empty body and a long note is cut', async () => {
  answers['/rpc/push_targets'] = () =>
    Response.json([
      { token: 't1', author_name: 'Аня', kind: 'hug', body: null },
      { token: 't2', author_name: 'Аня', kind: 'note', body: 'я'.repeat(1000) },
    ]);
  assert.deepEqual(await (await handleNotify(request(), env)).json(), { sent: 2 });
  const [hug, note] = callsTo('messages:send').map((call) => bodyOf(call).message.data);
  assert.equal(hug.body, '');
  assert.equal(note.body.length, 300);
});

test('a token Firebase no longer knows is forgotten; other failures are not', async () => {
  answers['messages:send'] = () =>
    Response.json({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, { status: 404 });
  assert.deepEqual(await (await handleNotify(request(), env)).json(), { sent: 0 });
  assert.deepEqual(bodyOf(callsTo('/rpc/forget_device')[0]), { device_token: 'phone-token-1' });

  calls = [];
  answers['messages:send'] = () => Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 });
  assert.deepEqual(await (await handleNotify(request(), env)).json(), { sent: 0 });
  assert.equal(callsTo('/rpc/forget_device').length, 0);
});

test('nothing to deliver: no lookup result means no message', async () => {
  answers['/rpc/push_targets'] = () => Response.json([]);
  assert.deepEqual(await (await handleNotify(request(), env)).json(), { sent: 0 });
  assert.equal(callsTo('googleapis.com').length, 0);
});

test('refuses callers without a valid session and malformed requests', async () => {
  assert.equal((await handleNotify(request({ postId: POST }, {}), env)).status, 401);
  answers['/auth/v1/user'] = () => Response.json({ msg: 'invalid JWT' }, { status: 401 });
  assert.equal((await handleNotify(request(), env)).status, 401);
  assert.equal(callsTo('/rpc/').length, 0);

  delete answers['/auth/v1/user'];
  assert.equal((await handleNotify(request({ postId: 'not-a-uuid' }), env)).status, 400);
  assert.equal((await handleNotify(request('{broken'), env)).status, 400);
  assert.equal((await handleNotify(new Request('https://fn.example/notify'), env)).status, 405);
});

test('without the Firebase key it answers calmly and sends nothing', async () => {
  const response = await handleNotify(request(), { ...env, firebase: null });
  assert.deepEqual(await response.json(), { sent: 0, reason: 'not_configured' });
  assert.equal(callsTo('/rpc/').length, 0);
});

test('a database failure is reported, not swallowed', async () => {
  answers['/rpc/push_targets'] = () => Response.json({ message: 'boom' }, { status: 500 });
  assert.equal((await handleNotify(request(), env)).status, 502);
});

test('answers the browser preflight with CORS headers', async () => {
  const response = await handleNotify(new Request('https://fn.example/notify', { method: 'OPTIONS' }), env);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('access-control-allow-headers') ?? '', /authorization/);
});

test('the service account is read from base64 and rejected when incomplete', async () => {
  const encoded = Buffer.from(JSON.stringify(account)).toString('base64');
  assert.deepEqual(parseServiceAccount(encoded), account);
  assert.equal(parseServiceAccount(undefined), null);
  assert.equal(parseServiceAccount('not base64 json'), null);
  assert.equal(parseServiceAccount(Buffer.from('{"project_id":"x"}').toString('base64')), null);
  assert.match(await signAssertion(account, 1_800_000_000), /^[\w-]+\.[\w-]+\.[\w-]+$/);
});

test('a photo is delivered as a short-lived link signed with the server key', async () => {
  answers['/rpc/push_targets'] = () =>
    Response.json([
      { token: 'phone-1', author_name: 'Аня', kind: 'photo', body: null, image_path: 'couple-1/photo.jpg' },
      { token: 'phone-2', author_name: 'Аня', kind: 'photo', body: null, image_path: 'couple-1/photo.jpg' },
    ]);
  const response = await handleNotify(request(), env);
  assert.deepEqual(await response.json(), { sent: 2 });

  const signing = callsTo('/object/sign/');
  assert.equal(signing.length, 1, 'one link for all phones');
  assert.equal(signing[0].url, 'https://project.example/storage/v1/object/sign/media/couple-1/photo.jpg');
  assert.equal(headersOf(signing[0]).authorization, 'Bearer service-key');
  assert.deepEqual(bodyOf(signing[0]), { expiresIn: 3600 });

  for (const call of callsTo('messages:send')) {
    assert.deepEqual(bodyOf(call).message.data, {
      type: 'post',
      post: POST,
      kind: 'photo',
      body: '',
      author: 'Аня',
      image: 'https://project.example/storage/v1/object/sign/media/couple-1/photo.jpg?token=signed',
    });
  }
});

test('when the link cannot be made the photo still arrives, without an image', async () => {
  answers['/rpc/push_targets'] = () =>
    Response.json([{ token: 'phone-1', author_name: 'Аня', kind: 'drawing', body: null, image_path: 'couple-1/d.jpg' }]);
  answers['/storage/v1/object/sign/media/'] = () => new Response('nope', { status: 500 });
  const response = await handleNotify(request(), env);
  assert.deepEqual(await response.json(), { sent: 1 });
  const data = bodyOf(callsTo('messages:send')[0]).message.data;
  assert.equal(data.kind, 'drawing');
  assert.equal('image' in data, false);
});

test('a note carries no image link and asks storage for nothing', async () => {
  await handleNotify(request(), env);
  assert.equal(callsTo('/object/sign/').length, 0);
  assert.equal(bodyOf(callsTo('messages:send')[0]).message.data.post, POST);
});

test('leftover image files are removed through the storage service', async () => {
  answers['/rpc/orphan_media'] = () => Response.json([{ name: 'couple-1/old.jpg' }, { name: 'couple-2/gone.jpg' }]);
  const response = await handleNotify(request(), env);
  assert.equal(response.status, 200);

  assert.deepEqual(bodyOf(callsTo('/rpc/orphan_media')[0]), { max_files: 50 });
  const removal = calls.find((call) => call.init.method === 'DELETE');
  assert.ok(removal);
  assert.equal(removal.url, 'https://project.example/storage/v1/object/media');
  assert.deepEqual(bodyOf(removal), { prefixes: ['couple-1/old.jpg', 'couple-2/gone.jpg'] });
});

test('a failing clean-up does not fail the delivery', async () => {
  answers['/rpc/orphan_media'] = () => new Response('down', { status: 500 });
  const response = await handleNotify(request(), env);
  assert.deepEqual(await response.json(), { sent: 1 });
  assert.equal(calls.some((call) => call.init.method === 'DELETE'), false);
});

const REMOVED = '33333333-3333-4333-8333-333333333333';

test('a deleted post is announced to the partner\'s phones with its id only', async () => {
  const response = await handleNotify(request({ removedPostId: REMOVED }), env);
  assert.deepEqual(await response.json(), { sent: 2 });

  assert.deepEqual(bodyOf(callsTo('/rpc/partner_tokens')[0]), { author: SENDER });
  assert.equal(callsTo('/rpc/push_targets').length, 0);
  const sends = callsTo('messages:send');
  assert.deepEqual(sends.map((call) => bodyOf(call).message.token), ['partner-phone-1', 'partner-phone-2']);
  for (const call of sends) assert.deepEqual(bodyOf(call).message.data, { type: 'removed', post: REMOVED });
  // Always delivered: a later post must not replace it on a phone that was offline.
  for (const call of sends) assert.deepEqual(bodyOf(call).message.android, { priority: 'HIGH', ttl: '86400s' });
});

test('a request must name exactly one post, new or removed', async () => {
  for (const body of [{}, { postId: POST, removedPostId: REMOVED }, { removedPostId: 'nope' }, { postId: POST, removedPostId: 'nope' }]) {
    const response = await handleNotify(request(body), env);
    assert.equal(response.status, 400, JSON.stringify(body));
  }
  assert.equal(callsTo('messages:send').length, 0);
});

test('a removal notice needs a session and is skipped without the Firebase key', async () => {
  assert.equal((await handleNotify(request({ removedPostId: REMOVED }, {}), env)).status, 401);
  const quiet = await handleNotify(request({ removedPostId: REMOVED }), { ...env, firebase: null });
  assert.deepEqual(await quiet.json(), { sent: 0, reason: 'not_configured' });
});

test('due scheduled notes are moved by the database and pushed like fresh notes, with no session', async () => {
  const response = await handleDeliver(new Request('https://fn.example/deliver-scheduled', { method: 'POST' }), env);
  assert.deepEqual(await response.json(), { delivered: 1 });
  assert.equal(headersOf(callsTo('/rpc/deliver_due')[0]).authorization, 'Bearer service-key');
  assert.deepEqual(bodyOf(callsTo('/rpc/push_targets')[0]), { post: POST, author: SENDER });
  assert.equal(bodyOf(callsTo('messages:send')[0]).message.data.type, 'post');

  calls = [];
  answers['/rpc/deliver_due'] = () => Response.json([]);
  assert.deepEqual(await (await handleDeliver(new Request('https://fn.example/x', { method: 'POST' }), env)).json(), { delivered: 0 });
  assert.equal(callsTo('messages:send').length, 0);

  answers['/rpc/deliver_due'] = () => new Response('down', { status: 500 });
  assert.equal((await handleDeliver(new Request('https://fn.example/x', { method: 'POST' }), env)).status, 502);
  assert.equal((await handleDeliver(new Request('https://fn.example/x'), env)).status, 405);
});

test('a change of mood reaches the partner\'s phones silently, read from the sender\'s own profile', async () => {
  const response = await handleNotify(request({ mood: true }), env);
  assert.deepEqual(await response.json(), { sent: 2 });
  assert.match(callsTo('/rest/v1/profiles')[0].url, new RegExp(`id=eq\\.${SENDER}&select=animal,mood,status,mood_at$`));
  assert.deepEqual(bodyOf(callsTo('/rpc/partner_tokens')[0]), { author: SENDER });
  for (const call of callsTo('messages:send')) {
    assert.deepEqual(bodyOf(call).message.data, {
      type: 'mood', animal: 'fox', mood: 'miss', status: 'жду вечера', at: String(Date.parse('2026-12-28T10:00:00Z')), color: 'teal',
    });
    // Only the newest mood matters to a phone that was offline.
    assert.equal(bodyOf(call).message.android.collapse_key, 'mood');
  }

  // Nothing set at all: empty strings, which the phone reads as "none".
  answers['/rest/v1/profiles'] = () => Response.json([{ animal: null, mood: null, status: null, mood_at: null }]);
  await handleNotify(request({ mood: true }), env);
  const cleared = bodyOf(callsTo('messages:send').at(-1)!).message.data;
  assert.deepEqual(cleared, { type: 'mood', animal: '', mood: '', status: '', at: '0', color: 'teal' });

  // No colour chosen yet is an empty string (back to pink); an unreadable couple leaves the colour out.
  answers['/rest/v1/couples'] = () => Response.json([{ color: null }]);
  await handleNotify(request({ mood: true }), env);
  assert.equal(bodyOf(callsTo('messages:send').at(-1)!).message.data.color, '');
  answers['/rest/v1/couples'] = () => new Response('down', { status: 500 });
  await handleNotify(request({ mood: true }), env);
  assert.equal('color' in bodyOf(callsTo('messages:send').at(-1)!).message.data, false);

  for (const body of [{ mood: 'yes' }, { mood: true, postId: POST }, { mood: false }]) {
    assert.equal((await handleNotify(request(body), env)).status, 400, JSON.stringify(body));
  }
});

test('a voice note is announced as text, without a link to its file', async () => {
  answers['/rpc/push_targets'] = () =>
    Response.json([{ token: 'phone-token-1', author_name: 'Аня', kind: 'voice', body: null, image_path: 'couple-1/v.m4a' }]);
  await handleNotify(request(), env);
  assert.equal(callsTo('/storage/v1/object/sign/').length, 0);
  const data = bodyOf(callsTo('messages:send')[0]).message.data;
  assert.equal(data.kind, 'voice');
  assert.equal('image' in data, false);
});
