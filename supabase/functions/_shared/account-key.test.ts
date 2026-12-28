import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { handleAccountKey, issueRecoveryCode } from './account-key-handler.ts';
import type { NotifyEnv } from './notify-handler.ts';
import {
  CODE_ALPHABET,
  formatRecoveryCode,
  isRecoveryCode,
  newRecoveryCode,
  normalizeRecoveryCode,
  recoveryCredentials,
} from './recovery-code.ts';

const env: NotifyEnv = { supabaseUrl: 'https://project.example', anonKey: 'anon-key', serviceKey: 'service-key', firebase: null };
const PERSON = '11111111-1111-4111-8111-111111111111';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
let adminAnswers: (() => Response)[] = [];
let userAnswers: (() => Response)[] = [];
const realFetch = globalThis.fetch;

beforeEach(() => {
  calls = [];
  adminAnswers = [];
  userAnswers = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/auth/v1/user') && init.method === 'PUT') return (userAnswers.shift() ?? (() => Response.json({ id: PERSON })))();
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: PERSON });
    if (url.includes('/auth/v1/admin/users/')) return (adminAnswers.shift() ?? (() => Response.json({ id: PERSON })))();
    throw new Error(`unexpected request to ${url}`);
  }) as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const request = (headers: Record<string, string> = { authorization: 'Bearer user-session' }, method = 'POST') =>
  new Request('https://fn.example/account-key', { method, headers });
const admin = () => calls.filter((call) => call.url.includes('/admin/users/'));

test('a code is 20 readable characters and turns into one sign-in, however it is typed', () => {
  const codes = Array.from({ length: 200 }, newRecoveryCode);
  assert.equal(new Set(codes).size, 200);
  for (const code of codes) assert.ok(isRecoveryCode(code));
  assert.ok(new Set(codes.join('')).size === CODE_ALPHABET.length);

  const code = 'ABCDEFGHJKLMNPQRSTUV';
  assert.equal(formatRecoveryCode(code), 'ABCDE-FGHJK-LMNPQ-RSTUV');
  const expected = { email: 'kabcdefgh@keys.ryadom.invalid', password: 'JKLMNPQRSTUV' };
  assert.deepEqual(recoveryCredentials(code), expected);
  assert.deepEqual(recoveryCredentials(' abcde-fghjk lmnpq–rstuv '), expected);
  // A zero or a one can only be a misread letter.
  assert.equal(normalizeRecoveryCode('q0o-1iJ'), 'QQQJJJ');
  assert.equal(recoveryCredentials('ABCDEFGHJKLMNPQRSTU'), null);
  assert.equal(recoveryCredentials('ABCDEFGHJKLMNPQRSTUVW'), null);
  assert.equal(recoveryCredentials(''), null);
});

const own = () => calls.filter((call) => call.url.endsWith('/auth/v1/user') && call.init.method === 'PUT');
const bodyOf = (call: Call) => JSON.parse(String(call.init.body));
const headersOf = (call: Call) => call.init.headers as Record<string, string>;

test('the address is set by the server and the secret with the person\'s own session, which stays signed in', async () => {
  const response = await handleAccountKey(request(), env);
  assert.equal(response.status, 200);
  const { code } = (await response.json()) as { code: string };
  assert.ok(isRecoveryCode(code));
  const expected = recoveryCredentials(code)!;

  assert.equal(admin().length, 1);
  assert.equal(admin()[0].url, `https://project.example/auth/v1/admin/users/${PERSON}`);
  assert.equal(headersOf(admin()[0]).authorization, 'Bearer service-key');
  assert.deepEqual(bodyOf(admin()[0]), { email: expected.email, email_confirm: true });

  assert.equal(own().length, 1);
  assert.equal(headersOf(own()[0]).authorization, 'Bearer user-session');
  assert.equal(headersOf(own()[0]).apikey, 'anon-key');
  assert.deepEqual(bodyOf(own()[0]), { password: expected.password });
  assert.ok(calls.indexOf(admin()[0]) < calls.indexOf(own()[0]));
});

test('without a session (the bot) the server sets the secret too', async () => {
  const code = await issueRecoveryCode(env, PERSON);
  const expected = recoveryCredentials(code!)!;
  assert.deepEqual(admin().map(bodyOf), [{ email: expected.email, email_confirm: true }, { password: expected.password }]);
  assert.equal(own().length, 0);
});

test('a taken address is tried once more; other failures give no code', async () => {
  adminAnswers = [() => new Response('{}', { status: 422 })];
  const retried = await handleAccountKey(request(), env);
  assert.equal(retried.status, 200);
  assert.equal(admin().length, 2);
  // The code returned is the one that was saved, not the refused one.
  const saved = recoveryCredentials(((await retried.json()) as { code: string }).code)!;
  assert.equal(bodyOf(admin()[1]).email, saved.email);
  assert.equal(bodyOf(own()[0]).password, saved.password);

  for (const broken of ['address', 'secret']) {
    calls = [];
    adminAnswers = broken === 'address' ? [() => new Response('down', { status: 500 })] : [];
    userAnswers = broken === 'secret' ? [() => new Response('weak', { status: 422 })] : [];
    const failed = await handleAccountKey(request(), env);
    assert.equal(failed.status, 502, broken);
    assert.deepEqual(await failed.json(), { error: 'not_saved' });
  }
});

test('without a session nothing is changed', async () => {
  assert.equal((await handleAccountKey(request({}), env)).status, 401);
  assert.equal((await handleAccountKey(request(undefined, 'GET'), env)).status, 405);
  assert.equal(admin().length + own().length, 0);
});
