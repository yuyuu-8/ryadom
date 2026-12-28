// Runs the real migrations in an in-process Postgres (PGlite) and exercises
// pairing and row level security as different signed-in users.
//
// Supabase's `auth` and `storage` schemas are replaced by minimal stand-ins,
// so this checks our SQL, not Supabase itself.

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';

import { PGlite } from '@electric-sql/pglite';

const migrationsDir = join(import.meta.dirname, '..', 'migrations');

let db: PGlite;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    -- Stand-in for Supabase Storage: the two tables our policies and
    -- functions touch, with row level security on, as on a hosted project.
    create schema storage;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets (id),
      name text not null,
      owner_id text default nullif(current_setting('request.jwt.claim.sub', true), ''),
      created_at timestamptz not null default now(),
      unique (bucket_id, name)
    );
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1 : array_length(string_to_array(name, '/'), 1) - 1]
    $$;
    alter table storage.objects enable row level security;
    grant usage on schema storage to anon, authenticated, service_role;
    grant select, insert, delete on storage.objects to authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    -- A hosted project hands new tables and functions in public to both
    -- roles by default; the migrations have to take back what is not meant.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
  `);
  for (const file of readdirSync(migrationsDir).sort()) {
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }
});

type Row = Record<string, unknown>;
type Session = { query: (sql: string, params?: unknown[]) => Promise<Row[]> };

/** Runs statements as a signed-in user (or as an anonymous visitor for null). */
async function as<T>(userId: string | null, run: (session: Session) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
    return run({
      query: async (sql, params) => (await tx.query<Row>(sql, params)).rows,
    });
  });
}

async function errorOf(action: () => Promise<unknown>): Promise<string> {
  try {
    await action();
  } catch (error) {
    return (error as Error).message;
  }
  return 'no error';
}

/** Creates an auth user and their profile, the way the app does at first launch. */
async function person(name: string): Promise<string> {
  const id = randomUUID();
  await db.query('insert into auth.users (id) values ($1)', [id]);
  await as(id, (s) =>
    s.query('insert into public.profiles (id, display_name) values ($1, $2)', [id, name]),
  );
  return id;
}

const createInvite = (user: string) =>
  as(user, async (s) => (await s.query('select public.create_invite() as code'))[0].code as string);

/** Returns the status accept_invite reports: 'ok', 'invite_not_found', ... */
const tryAccept = (user: string, code: string) =>
  as(user, async (s) => (await s.query('select public.accept_invite($1) as status', [code]))[0].status as string);

/** Accepts an invite and fails the test with the status if it did not work. */
async function accept(user: string, code: string): Promise<string> {
  const status = await tryAccept(user, code);
  if (status !== 'ok') throw new Error(status);
  const rows = (await db.query<Row>(
    'select id from public.couples where ended_at is null and $1 in (user_a, user_b)', [user],
  )).rows;
  return rows[0].id as string;
}

async function couple(): Promise<{ a: string; b: string; coupleId: string }> {
  const a = await person('Аня');
  const b = await person('Боря');
  const coupleId = await accept(b, await createInvite(a));
  return { a, b, coupleId };
}

// ---------------------------------------------------------------------------

test('an invite code is 6 readable characters and pairs two people', async () => {
  const a = await person('Аня');
  const b = await person('Боря');

  const code = await createInvite(a);
  assert.match(code, /^[A-HJ-NP-Z2-9]{8}$/);

  const coupleId = await accept(b, code);
  for (const user of [a, b]) {
    const rows = await as(user, (s) => s.query('select id, user_a, user_b from public.couples'));
    assert.deepEqual(rows, [{ id: coupleId, user_a: a, user_b: b }]);
  }
  // The invite is used up.
  const late = await person('Вика');
  assert.equal(await errorOf(() => accept(late, code)), 'invite_not_found');
});

test('a code is accepted in lower case and with separators', async () => {
  const a = await person('Аня');
  const b = await person('Боря');
  const code = await createInvite(a);
  const typed = ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4).toLowerCase()} `;
  assert.ok(await accept(b, typed));
});

test('creating a new invite replaces the old one', async () => {
  const a = await person('Аня');
  const b = await person('Боря');
  const first = await createInvite(a);
  const second = await createInvite(a);
  assert.notEqual(first, second);
  assert.equal(await errorOf(() => accept(b, first)), 'invite_not_found');
  assert.ok(await accept(b, second));
});

test('invites cannot be self-accepted, reused after expiry, or guessed', async () => {
  const a = await person('Аня');
  const b = await person('Боря');
  const code = await createInvite(a);

  assert.equal(await errorOf(() => accept(a, code)), 'own_invite');
  assert.equal(await errorOf(() => accept(b, 'ZZZZZZZZ')), 'invite_not_found');
  assert.equal(await errorOf(() => accept(b, '')), 'invite_not_found');

  await db.query(`update public.invites set expires_at = now() - interval '1 minute' where code = $1`, [code]);
  assert.equal(await errorOf(() => accept(b, code)), 'invite_not_found');
});

test('a person in a couple can neither invite nor join another couple', async () => {
  const { a, b } = await couple();
  const c = await person('Вика');
  const d = await person('Гена');

  assert.equal(await errorOf(() => createInvite(a)), 'already_paired');
  assert.equal(await errorOf(() => createInvite(b)), 'already_paired');

  const code = await createInvite(c);
  assert.equal(await errorOf(() => accept(a, code)), 'already_paired');
  assert.equal(await errorOf(() => accept(b, code)), 'already_paired');
  assert.ok(await accept(d, code), 'the invite is still usable by a free person');
});

test('an invite made before its owner got paired elsewhere is refused', async () => {
  const a = await person('Аня');
  const b = await person('Боря');
  const c = await person('Вика');
  const codeOfB = await createInvite(b);
  // B's own invite is still pending when B joins A.
  await accept(b, await createInvite(a));
  assert.equal(await errorOf(() => accept(c, codeOfB)), 'invite_not_found', 'pairing clears both invites');
});

test('partners see each other and nobody else', async () => {
  const { a, b } = await couple();
  const other = await couple();

  const names = await as(a, (s) => s.query('select display_name from public.profiles order by 1'));
  assert.deepEqual(names, [{ display_name: 'Аня' }, { display_name: 'Боря' }]);

  const couples = await as(a, (s) => s.query('select id from public.couples'));
  assert.equal(couples.length, 1);

  const partner = await as(a, (s) => s.query('select public.my_partner_id() as id'));
  assert.equal(partner[0].id, b);
  assert.notEqual(partner[0].id, other.a);
});

test('posts are visible to the couple only', async () => {
  const { a, b, coupleId } = await couple();
  const other = await couple();

  await as(a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'Скучаю')`, [coupleId, a]),
  );

  const seenByPartner = await as(b, (s) => s.query('select body, author_id from public.posts'));
  assert.deepEqual(seenByPartner, [{ body: 'Скучаю', author_id: a }]);

  const seenByStranger = await as(other.a, (s) => s.query('select body from public.posts'));
  assert.deepEqual(seenByStranger, []);
});

test('nobody can post into another couple or in someone else\'s name', async () => {
  const { a, b, coupleId } = await couple();
  const other = await couple();
  const insert = (user: string, toCouple: string, author: string) =>
    as(user, (s) =>
      s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'x')`, [toCouple, author]),
    );

  assert.match(await errorOf(() => insert(other.a, coupleId, other.a)), /row-level security/);
  assert.match(await errorOf(() => insert(a, coupleId, b)), /row-level security/);
  assert.match(await errorOf(() => insert(a, other.coupleId, a)), /row-level security/);
});

test('post content rules are enforced', async () => {
  const { a, coupleId } = await couple();
  const insert = (kind: string, body: string | null, image: string | null) =>
    as(a, (s) =>
      s.query('insert into public.posts (couple_id, author_id, kind, body, image_path) values ($1, $2, $3, $4, $5)', [coupleId, a, kind, body, image]),
    );

  assert.match(await errorOf(() => insert('note', '   ', null)), /check constraint/);
  assert.match(await errorOf(() => insert('photo', null, null)), /check constraint/);
  assert.match(await errorOf(() => insert('spam', 'x', null)), /check constraint/);
  assert.match(await errorOf(() => insert('note', 'я'.repeat(501), null)), /check constraint/);
  assert.equal(await errorOf(() => insert('hug', null, null)), 'no error');
  assert.equal(await errorOf(() => insert('photo', 'подпись', `${coupleId}/1.jpg`)), 'no error');
});

test('only the author can delete a post', async () => {
  const { a, b, coupleId } = await couple();
  await as(a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'моё')`, [coupleId, a]),
  );
  await as(b, (s) => s.query('delete from public.posts'));
  assert.equal((await as(a, (s) => s.query('select 1 from public.posts'))).length, 1, 'partner cannot delete it');
  await as(a, (s) => s.query('delete from public.posts'));
  assert.equal((await as(a, (s) => s.query('select 1 from public.posts'))).length, 0);
});

test('leaving ends the couple for both and hides its posts', async () => {
  const { a, b, coupleId } = await couple();
  await as(a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'привет')`, [coupleId, a]),
  );

  await as(b, (s) => s.query('select public.leave_couple()'));

  for (const user of [a, b]) {
    assert.deepEqual(await as(user, (s) => s.query('select 1 from public.posts')), []);
    assert.deepEqual(await as(user, (s) => s.query('select public.my_couple_id() as id')), [{ id: null }]);
    const names = await as(user, (s) => s.query('select count(*)::int as n from public.profiles'));
    assert.equal(names[0].n, 1, 'the former partner profile is hidden again');
  }
  assert.match(
    await errorOf(() =>
      as(a, (s) =>
        s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'ещё')`, [coupleId, a]),
      ),
    ),
    /row-level security/,
  );

  // Both are free to pair again, including with each other.
  assert.ok(await accept(a, await createInvite(b)));
});

test('direct writes to couples and invites are not allowed', async () => {
  const a = await person('Аня');
  const b = await person('Боря');
  const victim = await couple();

  assert.match(
    await errorOf(() => as(a, (s) => s.query('insert into public.couples (user_a, user_b) values ($1, $2)', [a, b]))),
    /permission denied/,
  );
  assert.match(
    await errorOf(() => as(a, (s) => s.query('update public.couples set ended_at = now()'))),
    /permission denied/,
  );
  assert.match(
    await errorOf(() =>
      as(a, (s) => s.query(`insert into public.invites (code, inviter, expires_at) values ('ABCDEFGH', $1, now() + interval '1 day')`, [victim.a])),
    ),
    /permission denied/,
  );
  // Other people's invite codes are not readable.
  const c = await person('Вика');
  await createInvite(c);
  assert.deepEqual(await as(a, (s) => s.query('select code from public.invites')), []);
});

test('internal functions cannot be called by people', async () => {
  const { a } = await couple();
  for (const call of ['select public.purge_expired()', 'select public.posts_rate_limit()']) {
    assert.match(await errorOf(() => as(a, (s) => s.query(call))), /permission denied/, call);
    assert.match(await errorOf(() => as(null, (s) => s.query(call))), /permission denied/, call);
  }
});

test('set_my_name creates the profile and renames it on the second call', async () => {
  const id = randomUUID();
  await db.query('insert into auth.users (id) values ($1)', [id]);
  const setName = (name: string) => as(id, (s) => s.query('select public.set_my_name($1)', [name]));
  const myName = () => as(id, (s) => s.query('select display_name from public.profiles'));

  await setName('Аня');
  assert.deepEqual(await myName(), [{ display_name: 'Аня' }]);
  await setName('Анна');
  assert.deepEqual(await myName(), [{ display_name: 'Анна' }]);

  assert.match(await errorOf(() => as(null, (s) => s.query(`select public.set_my_name('x')`))), /permission denied/);
});

test('a profile can be renamed by its owner only, and not re-keyed', async () => {
  const { a, b } = await couple();
  await as(a, (s) => s.query(`update public.profiles set display_name = 'Анна' where id = $1`, [a]));
  await as(a, (s) => s.query(`update public.profiles set display_name = 'взломан' where id = $1`, [b]));
  const names = await as(b, (s) => s.query('select display_name from public.profiles order by 1'));
  assert.deepEqual(names, [{ display_name: 'Анна' }, { display_name: 'Боря' }]);

  assert.match(
    await errorOf(() => as(a, (s) => s.query('update public.profiles set id = $1 where id = $2', [randomUUID(), a]))),
    /permission denied/,
  );
});

test('anonymous visitors can read nothing and call nothing', async () => {
  await couple();
  for (const table of ['profiles', 'couples', 'invites', 'posts']) {
    assert.match(await errorOf(() => as(null, (s) => s.query(`select 1 from public.${table}`))), /permission denied/);
  }
  assert.match(await errorOf(() => as(null, (s) => s.query('select public.create_invite()'))), /permission denied/);
  assert.match(await errorOf(() => as(null, (s) => s.query(`select public.accept_invite('ABCDEF')`))), /permission denied/);
});

test('together_since can be set by either partner but not in the future', async () => {
  const { a, b } = await couple();
  await as(b, (s) => s.query(`select public.set_together_since('2024-02-14')`));
  const rows = await as(a, (s) => s.query('select together_since::text as d from public.couples'));
  assert.deepEqual(rows, [{ d: '2024-02-14' }]);
  assert.equal(
    await errorOf(() => as(a, (s) => s.query(`select public.set_together_since(current_date + 1)`))),
    'date_in_future',
  );
});

test('wrong codes are limited to ten an hour, and the limit survives the failures', async () => {
  const a = await person('Аня');
  const guesser = await person('Гость');
  const code = await createInvite(a);

  for (let i = 0; i < 10; i++) assert.equal(await tryAccept(guesser, 'ZZZZZZZZ'), 'invite_not_found');
  assert.equal(await tryAccept(guesser, 'ZZZZZZZZ'), 'too_many_attempts');
  assert.equal(await tryAccept(guesser, code), 'too_many_attempts', 'even the right code is refused now');

  // An hour later the person can try again; a successful pairing clears the record.
  await db.query(`update public.invite_attempts set attempted_at = now() - interval '61 minutes' where user_id = $1`, [guesser]);
  assert.equal(await tryAccept(guesser, code), 'ok');
  const left = (await db.query<Row>('select count(*)::int as n from public.invite_attempts where user_id = $1', [guesser])).rows;
  assert.equal(left[0].n, 0);
});

test('own or already-used codes do not count as guesses', async () => {
  const a = await person('Аня');
  const code = await createInvite(a);
  for (let i = 0; i < 12; i++) assert.equal(await tryAccept(a, code), 'own_invite');
});

test('invite codes do not repeat and use the whole alphabet', async () => {
  const a = await person('Аня');
  const codes = new Set<string>();
  for (let i = 0; i < 60; i++) codes.add(await createInvite(a));
  assert.equal(codes.size, 60);
  const letters = new Set([...codes].join(''));
  assert.ok(letters.size >= 28, `saw only ${letters.size} of 32 letters`);
});

test('the same two people pairing again within a week get their history back', async () => {
  const { a, b, coupleId } = await couple();
  await as(a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'до ссоры')`, [coupleId, a]),
  );
  await as(a, (s) => s.query('select public.leave_couple()'));

  assert.equal(await accept(a, await createInvite(b)), coupleId, 'the old couple is restored');
  assert.deepEqual(await as(b, (s) => s.query('select body from public.posts')), [{ body: 'до ссоры' }]);
});

test('after a week, or with someone else, pairing starts from scratch', async () => {
  const { a, b, coupleId } = await couple();
  await as(a, (s) => s.query('select public.leave_couple()'));

  const c = await person('Вика');
  const withOther = await accept(c, await createInvite(a));
  assert.notEqual(withOther, coupleId);
  await as(a, (s) => s.query('select public.leave_couple()'));

  await db.query(`update public.couples set ended_at = now() - interval '8 days' where id = $1`, [coupleId]);
  assert.notEqual(await accept(a, await createInvite(b)), coupleId);
});

test('after a breakup a person can still erase what they sent, and only that', async () => {
  const { a, b, coupleId } = await couple();
  for (const author of [a, b]) {
    await as(author, (s) =>
      s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'x')`, [coupleId, author]),
    );
  }
  // An unrelated active couple of a third person must not be affected.
  const other = await couple();
  await as(other.a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'x')`, [other.coupleId, other.a]),
  );

  await as(b, (s) => s.query('select public.leave_couple()'));
  await as(a, (s) => s.query('select public.erase_my_past_posts()'));

  const remaining = (await db.query<Row>('select author_id from public.posts where couple_id = $1', [coupleId])).rows;
  assert.deepEqual(remaining, [{ author_id: b }], 'only the caller\'s own posts are erased');
  assert.equal((await db.query<Row>('select 1 from public.posts where couple_id = $1', [other.coupleId])).rows.length, 1);

  // Pairing again restores the couple, but not what was erased.
  await accept(a, await createInvite(b));
  assert.deepEqual(await as(b, (s) => s.query('select author_id from public.posts')), [{ author_id: b }]);
});

test('erasing past posts leaves the current couple alone', async () => {
  const { a, coupleId } = await couple();
  await as(a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'x')`, [coupleId, a]),
  );
  await as(a, (s) => s.query('select public.erase_my_past_posts()'));
  assert.equal((await as(a, (s) => s.query('select 1 from public.posts'))).length, 1);
});

test('a post cannot be back- or forward-dated, given a chosen id, or point at another couple\'s file', async () => {
  const { a, coupleId } = await couple();
  const other = await couple();
  const insert = (columns: string, values: string, params: unknown[]) =>
    errorOf(() => as(a, (s) => s.query(`insert into public.posts (couple_id, author_id, kind, ${columns}) values ($1, $2, ${values})`, [coupleId, a, ...params])));

  assert.match(await insert('body, created_at', `'note', 'x', '2099-01-01'`, []), /permission denied/);
  assert.match(await insert('body, id', `'note', 'x', gen_random_uuid()`, []), /permission denied/);
  assert.match(await insert('image_path', `'photo', $3`, [`${other.coupleId}/secret.jpg`]), /check constraint/);
  assert.match(await insert('image_path', `'photo', $3`, [`${coupleId}/../${other.coupleId}/secret.jpg`]), /check constraint/);
  assert.equal(await insert('image_path', `'photo', $3`, [`${coupleId}/photo-1.jpg`]), 'no error');
});

test('posting is limited to 30 a minute, also within one statement', async () => {
  const { a, coupleId } = await couple();
  const bulk = await errorOf(() =>
    as(a, (s) =>
      s.query(`insert into public.posts (couple_id, author_id, kind) select $1, $2, 'hug' from generate_series(1, 31)`, [coupleId, a]),
    ),
  );
  assert.equal(bulk, 'too_many_posts');
  assert.equal(
    await errorOf(() =>
      as(a, (s) =>
        s.query(`insert into public.posts (couple_id, author_id, kind) select $1, $2, 'hug' from generate_series(1, 30)`, [coupleId, a]),
      ),
    ),
    'no error',
  );
  assert.equal(
    await errorOf(() => as(a, (s) => s.query(`insert into public.posts (couple_id, author_id, kind) values ($1, $2, 'kiss')`, [coupleId, a]))),
    'too_many_posts',
  );
});

test('deleting an account removes the profile, the couple and its posts', async () => {
  const { a, b, coupleId } = await couple();
  const bystanders = await couple();
  await as(b, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'x')`, [coupleId, b]),
  );

  await as(a, (s) => s.query('select public.delete_account()'));

  const count = async (sql: string, params: unknown[]) => ((await db.query<Row>(sql, params)).rows[0].n as number);
  assert.equal(await count('select count(*)::int as n from auth.users where id = $1', [a]), 0);
  assert.equal(await count('select count(*)::int as n from public.profiles where id = $1', [a]), 0);
  assert.equal(await count('select count(*)::int as n from public.couples where id = $1', [coupleId]), 0);
  assert.equal(await count('select count(*)::int as n from public.posts where couple_id = $1', [coupleId]), 0);
  // The partner keeps their account and is free again; other couples are untouched.
  assert.equal(await count('select count(*)::int as n from public.profiles where id = $1', [b]), 1);
  assert.equal(await count('select count(*)::int as n from public.couples where id = $1', [bystanders.coupleId]), 1);
  assert.ok(await createInvite(b));
});

test('housekeeping deletes couples ended over a week ago and stale invites', async () => {
  const old = await couple();
  const recent = await couple();
  const active = await couple();
  for (const c of [old, recent]) await as(c.a, (s) => s.query('select public.leave_couple()'));
  await db.query(`update public.couples set ended_at = now() - interval '8 days' where id = $1`, [old.coupleId]);
  const stale = await createInvite(await person('Вика'));
  await db.query(`update public.invites set expires_at = now() - interval '1 minute' where code = $1`, [stale]);

  await db.query('select public.purge_expired()');

  const ids = (await db.query<Row>('select id from public.couples where id = any($1)', [[old.coupleId, recent.coupleId, active.coupleId]])).rows.map((r) => r.id);
  assert.deepEqual(new Set(ids), new Set([recent.coupleId, active.coupleId]));
  assert.equal((await db.query<Row>('select 1 from public.invites where code = $1', [stale])).rows.length, 0);

  // Ordinary users cannot run it.
  assert.match(await errorOf(() => as(active.a, (s) => s.query('select public.purge_expired()'))), /permission denied/);
});

// ---------------------------------------------------------------------------
// Push delivery

const TOKEN_A = 'token-of-anya-phone-0000000001';
const TOKEN_B = 'token-of-borya-phone-000000001';

const registerDevice = (user: string, token: string) =>
  as(user, (s) => s.query(`select public.register_device($1, 'android')`, [token]));

/** Runs a statement as the server (service role), the way the notify function does. */
async function asServer(sql: string, params: unknown[]): Promise<Row[]> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role service_role');
    return (await tx.query<Row>(sql, params)).rows;
  });
}

const targets = (post: string, author: string) =>
  asServer('select * from public.push_targets($1, $2)', [post, author]);

async function note(coupleId: string, author: string, body: string): Promise<string> {
  const rows = await as(author, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', $3) returning id`, [
      coupleId,
      author,
      body,
    ]),
  );
  return rows[0].id as string;
}

test('a post is delivered to the partner\'s phone only', async () => {
  const { a, b, coupleId } = await couple();
  await registerDevice(a, TOKEN_A);
  await registerDevice(b, TOKEN_B);
  const post = await note(coupleId, a, 'Скучаю');

  assert.deepEqual(await targets(post, a), [
    { token: TOKEN_B, author_name: 'Аня', kind: 'note', body: 'Скучаю', image_path: null },
  ]);
  // Claiming to be the author of someone else's post finds nothing.
  assert.deepEqual(await targets(post, b), []);
});

test('nothing is delivered after a breakup, for old posts, or without a phone', async () => {
  const { a, b, coupleId } = await couple();
  const post = await note(coupleId, a, 'Привет');
  assert.deepEqual(await targets(post, a), [], 'partner has no phone registered');

  await registerDevice(b, TOKEN_B);
  assert.equal((await targets(post, a)).length, 1);

  await db.query(`update public.posts set created_at = now() - interval '3 minutes' where id = $1`, [post]);
  assert.deepEqual(await targets(post, a), [], 'old post');
  await db.query('update public.posts set created_at = now() where id = $1', [post]);

  await as(b, (s) => s.query('select public.leave_couple()'));
  assert.deepEqual(await targets(post, a), [], 'couple ended');
});

test('a phone token moves to whoever registered it last, and people cannot read tokens', async () => {
  const { a, b } = await couple();
  await registerDevice(a, TOKEN_A);
  await registerDevice(b, TOKEN_A);
  assert.deepEqual(await db.query('select user_id from public.device_tokens where token = $1', [TOKEN_A]).then((r) => r.rows), [
    { user_id: b },
  ]);

  assert.match(await errorOf(() => as(a, (s) => s.query('select * from public.device_tokens'))), /permission denied/);
  for (const call of [
    `select * from public.push_targets('${randomUUID()}', '${a}')`,
    `select public.forget_device('${TOKEN_A}')`,
  ]) {
    assert.match(await errorOf(() => as(a, (s) => s.query(call))), /permission denied/, call);
  }
  assert.match(await errorOf(() => as(null, (s) => s.query(`select public.register_device('${TOKEN_A}', 'android')`))), /permission denied/);

  await asServer('select public.forget_device($1)', [TOKEN_A]);
  assert.equal((await db.query('select 1 from public.device_tokens where token = $1', [TOKEN_A])).rows.length, 0);
});

test('only the five most recent phones of a person are kept; no profile means no registration', async () => {
  const { a } = await couple();
  for (let i = 0; i < 7; i++) {
    await registerDevice(a, `token-number-${i}-padding-padding`);
    await db.query(`update public.device_tokens set updated_at = now() - interval '1 hour' * $2 where token = $1`, [
      `token-number-${i}-padding-padding`,
      7 - i,
    ]);
  }
  const kept = (await db.query('select token from public.device_tokens where user_id = $1 order by 1', [a])).rows;
  assert.deepEqual(kept.map((r) => (r as Row).token), [2, 3, 4, 5, 6].map((i) => `token-number-${i}-padding-padding`));

  const nameless = randomUUID();
  await db.query('insert into auth.users (id) values ($1)', [nameless]);
  await registerDevice(nameless, 'token-of-a-nameless-person-001');
  assert.equal((await db.query('select 1 from public.device_tokens where user_id = $1', [nameless])).rows.length, 0);
});

// ---------------------------------------------------------------------------
// Photos and drawings

const upload = (user: string | null, path: string) =>
  as(user, (s) => s.query(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [path]));
const visibleFiles = (user: string) =>
  as(user, async (s) => (await s.query(`select name from storage.objects order by name`)).map((row) => row.name));

test('the media bucket is private, small and takes pictures and voice recordings only', async () => {
  const bucket = (await db.query<Row>(`select * from storage.buckets where id = 'media'`)).rows[0];
  assert.equal(bucket.public, false);
  assert.equal(Number(bucket.file_size_limit), 3 * 1024 * 1024);
  assert.deepEqual(bucket.allowed_mime_types, ['image/jpeg', 'audio/mp4']);
});

test('a couple keeps its images in its own folder, closed to everyone else', async () => {
  const { a, b, coupleId } = await couple();
  const other = await couple();
  const loner = await person('Вика');

  await upload(a, `${coupleId}/photo.jpg`);
  assert.deepEqual(await visibleFiles(a), [`${coupleId}/photo.jpg`]);
  assert.deepEqual(await visibleFiles(b), [`${coupleId}/photo.jpg`], 'the partner sees it');
  assert.deepEqual(await visibleFiles(other.a), [], 'another couple does not');
  assert.deepEqual(await visibleFiles(loner), []);

  assert.match(await errorOf(() => upload(other.a, `${coupleId}/intruder.jpg`)), /row-level security/);
  assert.match(await errorOf(() => upload(loner, `${coupleId}/intruder.jpg`)), /row-level security/);
  assert.match(await errorOf(() => upload(a, 'top-level.jpg')), /row-level security/);
  assert.match(await errorOf(() => upload(null, `${coupleId}/anon.jpg`)), /permission denied/);

  // After a breakup neither of them can read or add files.
  await as(a, (s) => s.query('select public.leave_couple()'));
  assert.deepEqual(await visibleFiles(a), []);
  assert.deepEqual(await visibleFiles(b), []);
  assert.match(await errorOf(() => upload(b, `${coupleId}/late.jpg`)), /row-level security/);
});

test('a photo post must point into the couple\'s own folder and reaches the partner with its path', async () => {
  const { a, b, coupleId } = await couple();
  const other = await couple();
  await registerDevice(b, TOKEN_B);
  const post = (path: string | null, kind = 'photo') =>
    as(a, (s) =>
      s.query(`insert into public.posts (couple_id, author_id, kind, image_path) values ($1, $2, $3, $4) returning id`, [
        coupleId, a, kind, path,
      ]),
    );

  assert.match(await errorOf(() => post(null)), /check constraint/);
  assert.match(await errorOf(() => post(`${other.coupleId}/theirs.jpg`)), /check constraint/);
  assert.match(await errorOf(() => post(`${coupleId}/../${other.coupleId}/x.jpg`)), /check constraint/);

  const id = (await post(`${coupleId}/drawing.jpg`, 'drawing'))[0].id as string;
  assert.deepEqual(await targets(id, a), [
    { token: TOKEN_B, author_name: 'Аня', kind: 'drawing', body: null, image_path: `${coupleId}/drawing.jpg` },
  ]);
});

test('files without a post are listed for removal after an hour, and only to the server', async () => {
  const { a, coupleId } = await couple();
  const kept = `${coupleId}/kept.jpg`;
  const fresh = `${coupleId}/fresh.jpg`;
  const orphan = `${coupleId}/orphan.jpg`;
  const erased = `${coupleId}/erased.jpg`;
  for (const path of [kept, fresh, orphan, erased]) await upload(a, path);
  for (const path of [kept, erased]) {
    await as(a, (s) =>
      s.query(`insert into public.posts (couple_id, author_id, kind, image_path) values ($1, $2, 'photo', $3)`, [
        coupleId, a, path,
      ]),
    );
  }
  await db.query(`update storage.objects set created_at = now() - interval '2 hours' where name <> $1`, [fresh]);
  await as(a, (s) => s.query('delete from public.posts where image_path = $1', [erased]));

  const mine = (await asServer('select name from public.orphan_media(200)', []))
    .map((row) => row.name as string)
    .filter((name) => name.startsWith(coupleId));
  assert.deepEqual(mine.sort(), [erased, orphan].sort());
  assert.equal((await asServer('select name from public.orphan_media(0)', [])).length, 0);
  assert.match(await errorOf(() => as(a, (s) => s.query('select * from public.orphan_media(10)'))), /permission denied/);
});

// ---------------------------------------------------------------------------
// Deleting posts

test('a person deletes their own post and its image; the partner can do neither', async () => {
  const { a, b, coupleId } = await couple();
  const other = await couple();
  const path = `${coupleId}/mine.jpg`;
  await upload(a, path);
  const id = (await as(a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, image_path) values ($1, $2, 'photo', $3) returning id`, [
      coupleId, a, path,
    ]),
  ))[0].id as string;
  const removeFile = (user: string) =>
    as(user, async (s) => (await s.query(`delete from storage.objects where name = $1 returning name`, [path])).length);
  const removePost = (user: string) =>
    as(user, async (s) => (await s.query(`delete from public.posts where id = $1 returning id`, [id])).length);

  assert.equal(await removePost(b), 0, 'the partner cannot delete my post');
  assert.equal(await removeFile(b), 0, 'nor my file');
  assert.equal(await removeFile(other.a), 0);
  assert.equal(await removePost(other.a), 0);

  assert.equal(await removePost(a), 1);
  assert.equal(await removeFile(a), 1);
  assert.deepEqual(await as(b, (s) => s.query('select id from public.posts where id = $1', [id])), []);
});

test('after a breakup a person can no longer remove files from the old folder', async () => {
  const { a, coupleId } = await couple();
  await upload(a, `${coupleId}/old.jpg`);
  await as(a, (s) => s.query('select public.leave_couple()'));
  const removed = await as(a, (s) => s.query(`delete from storage.objects where name = $1 returning name`, [`${coupleId}/old.jpg`]));
  assert.equal(removed.length, 0);
});

test('the partner\'s phones are found for a removal notice, only by the server and only inside a couple', async () => {
  const { a, b } = await couple();
  const loner = await person('Вика');
  const tokenA = `removal-a-${randomUUID()}`;
  const tokenB = `removal-b-${randomUUID()}`;
  await registerDevice(a, tokenA);
  await registerDevice(b, tokenB);
  await registerDevice(loner, `removal-l-${randomUUID()}`);

  const tokens = async (author: string) =>
    (await asServer('select token from public.partner_tokens($1)', [author])).map((row) => row.token);
  assert.deepEqual(await tokens(a), [tokenB]);
  assert.deepEqual(await tokens(b), [tokenA]);
  assert.deepEqual(await tokens(loner), []);
  assert.match(await errorOf(() => as(a, (s) => s.query(`select * from public.partner_tokens('${a}')`))), /permission denied/);

  await as(a, (s) => s.query('select public.leave_couple()'));
  assert.deepEqual(await tokens(a), [], 'nothing after a breakup');
});

test('the files of an account are listed for the server: every folder the person shared, nobody else\'s', async () => {
  const { a, b, coupleId } = await couple();
  const former = await person('Вера');
  const others = await couple();
  const put = (user: string, name: string) =>
    as(user, (s) => s.query(`insert into storage.objects (bucket_id, name) values ('media', $1)`, [name]));
  await put(a, `${coupleId}/mine.jpg`);
  await put(b, `${coupleId}/partners.jpg`);
  await put(others.a, `${others.coupleId}/theirs.jpg`);

  // A couple that ended a moment ago still counts: its folder is erased with the account.
  await as(a, (s) => s.query('select public.leave_couple()'));
  const second = await accept(former, await createInvite(a));
  await put(former, `${second}/later.jpg`);

  const listed = (await db.query<Row>('select name from public.account_media($1) order by name', [a])).rows.map((r) => r.name);
  assert.deepEqual(listed, [`${coupleId}/mine.jpg`, `${coupleId}/partners.jpg`, `${second}/later.jpg`].sort());

  assert.match(
    await errorOf(() => as(a, (s) => s.query('select * from public.account_media($1)', [a]))),
    /permission denied/,
  );
});

test('the couple colour is shared, from the palette only, and set by either partner', async () => {
  const { a, b, coupleId } = await couple();
  const outsider = await person('Глеб');
  const color = async () => (await db.query<Row>('select color from public.couples where id = $1', [coupleId])).rows[0].color;
  assert.equal(await color(), null);
  await as(a, (s) => s.query(`select public.set_couple_color('teal')`));
  assert.equal(await color(), 'teal');
  await as(b, (s) => s.query(`select public.set_couple_color('plum')`));
  assert.equal(await color(), 'plum');
  assert.match(await errorOf(() => as(a, (s) => s.query(`select public.set_couple_color('#ff0000')`))), /check constraint/);
  assert.equal(await errorOf(() => as(outsider, (s) => s.query(`select public.set_couple_color('teal')`))), 'not_paired');
  assert.match(await errorOf(() => as(a, (s) => s.query(`update public.couples set color = 'blue'`))), /permission denied/);
  assert.equal(await color(), 'plum');
});

test('an animal and a mood are one\'s own; the partner sees them, the time is the server\'s', async () => {
  const { a, b } = await couple();
  const stranger = await person('Глеб');
  await as(a, (s) => s.query(`select public.set_my_animal('fox')`));
  await as(a, (s) => s.query(`select public.set_my_mood('sleepy', '  до утра  ')`));

  const seen = (await as(b, (s) => s.query('select animal, mood, status, mood_at from public.profiles where id = $1', [a])))[0];
  assert.deepEqual([seen.animal, seen.mood, seen.status], ['fox', 'sleepy', 'до утра']);
  assert.ok(Math.abs(new Date(seen.mood_at as string).getTime() - Date.now()) < 60_000);
  assert.equal((await as(stranger, (s) => s.query('select 1 from public.profiles where id = $1', [a]))).length, 0);
  // Nobody else's row changed.
  const partner = (await db.query<Row>('select animal, mood from public.profiles where id = $1', [b])).rows[0];
  assert.deepEqual([partner.animal, partner.mood], [null, null]);

  assert.match(await errorOf(() => as(a, (s) => s.query(`select public.set_my_mood('sleepy', $1)`, ['я'.repeat(61)]))), /check constraint/);
  assert.match(await errorOf(() => as(a, (s) => s.query(`select public.set_my_animal('🦊')`))), /check constraint/);
  assert.match(
    await errorOf(() => as(a, (s) => s.query(`update public.profiles set mood_at = now() + interval '1 year' where id = $1`, [a]))),
    /permission denied/,
  );

  await as(a, (s) => s.query('select public.set_my_mood(null, null)'));
  const cleared = (await db.query<Row>('select mood, status, mood_at from public.profiles where id = $1', [a])).rows[0];
  assert.deepEqual([cleared.mood, cleared.status, cleared.mood_at], [null, null, null]);
});

test('a reaction is one per person per post, inside the couple only', async () => {
  const { a, b, coupleId } = await couple();
  const others = await couple();
  const post = (await as(a, (s) =>
    s.query(`insert into public.posts (couple_id, author_id, kind, body) values ($1, $2, 'note', 'x') returning id`, [coupleId, a]),
  ))[0].id as string;
  const react = (user: string, emoji: string | null) => as(user, (s) => s.query('select public.react($1, $2)', [post, emoji]));
  const seenBy = async (user: string) =>
    (await as(user, (s) => s.query('select user_id, emoji from public.reactions where post_id = $1 order by created_at', [post])))
      .map((row) => `${row.user_id === a ? 'a' : 'b'}${row.emoji}`).sort();

  await react(b, '❤️');
  await react(b, '😂');
  await react(a, '🔥');
  assert.deepEqual(await seenBy(a), ['a🔥', 'b😂']);
  assert.deepEqual(await seenBy(others.a), []);

  assert.equal(await errorOf(() => react(others.a, '❤️')), 'post_not_found');
  assert.match(await errorOf(() => react(b, '💩')), /check constraint/);
  assert.match(
    await errorOf(() => as(b, (s) => s.query(`insert into public.reactions (post_id, user_id, couple_id, emoji) values ($1, $2, $3, '❤️')`, [post, a, coupleId]))),
    /permission denied/,
  );

  await react(b, null);
  assert.deepEqual(await seenBy(b), ['a🔥']);

  // Gone with the post, hidden after a breakup.
  await react(b, '👍');
  await as(a, (s) => s.query('select public.leave_couple()'));
  assert.deepEqual(await seenBy(a), []);
  await db.query('delete from public.posts where id = $1', [post]);
  assert.equal((await db.query<Row>('select count(*)::int as n from public.reactions where post_id = $1', [post])).rows[0].n, 0);
});

test('an answer to the question of the day is hidden from the partner until they answer too', async () => {
  const { a, b } = await couple();
  const others = await couple();
  const today = (user: string) => as(user, async (s) => (await s.query('select * from public.question_today()'))[0]);
  const answer = (user: string, no: number, text: string) =>
    as(user, (s) => s.query('select public.answer_question($1, $2)', [no, text]));

  assert.deepEqual([(await today(a)).question, (await today(a)).mine, (await today(a)).partner_answered], [null, null, false]);

  await answer(a, 7, '  Море  ');
  const waiting = await today(b);
  assert.deepEqual([waiting.question, waiting.mine, waiting.theirs, waiting.partner_answered], [7, null, null, true]);
  const mine = await today(a);
  assert.deepEqual([mine.mine, mine.theirs, mine.partner_answered], ['Море', null, false]);

  // The text itself cannot be read around the function, only who answered.
  assert.match(await errorOf(() => as(b, (s) => s.query('select body from public.question_answers'))), /permission denied/);
  assert.equal((await as(b, (s) => s.query('select user_id from public.question_answers'))).length, 1);
  assert.equal((await as(others.a, (s) => s.query('select user_id from public.question_answers'))).length, 0);

  // The partner's phone may be on another question number: the first answer fixed it.
  await answer(b, 99, 'Горы');
  const both = await today(b);
  assert.deepEqual([both.question, both.mine, both.theirs], [7, 'Горы', 'Море']);
  assert.equal((await today(a)).theirs, 'Горы');

  assert.equal(await errorOf(() => answer(a, 7, 'Передумала')), 'already_answered');
  assert.match(await errorOf(() => answer(others.a, 1, '   ')), /check constraint/);
  assert.match(await errorOf(() => as(a, (s) => s.query(`update public.question_answers set body = 'x'`))), /permission denied/);
  const single = await person('Одна');
  assert.equal(await errorOf(() => answer(single, 1, 'x')), 'not_paired');

  const history = await as(a, (s) => s.query('select question, mine, theirs from public.question_history(10)'));
  assert.deepEqual(history, [{ question: 7, mine: 'Море', theirs: 'Горы' }]);
  assert.deepEqual(await as(others.a, (s) => s.query('select * from public.question_history(10)')), []);
});

test('Telegram is linked only after the person confirms, one to one, and the bot posts in their name', async () => {
  const { a, b, coupleId } = await couple();
  const single = await person('Глеб');
  const code = (user: string) => as(user, async (s) => (await s.query('select public.create_telegram_link() as c'))[0].c as string);
  const server = async <T = unknown>(sql: string, params: unknown[] = []) => (await db.query<Row>(sql, params)).rows[0]?.v as T;
  const linked = (user: string) => as(user, async (s) => (await s.query('select public.my_telegram_linked() as v'))[0].v);

  const first = await code(a);
  assert.match(first, /^[0-9a-f]{32}$/);
  const second = await code(a);
  assert.notEqual(first, second);

  // The replaced code and a made-up one lead nowhere.
  assert.equal(await server('select public.telegram_link_start($1, 501) as v', [first]), null);
  assert.equal(await server('select public.telegram_link_start($1, 501) as v', ['0'.repeat(32)]), null);
  assert.equal(await server('select public.telegram_link_confirm(501) as v'), null);

  // Opening the bot only asks; nothing is linked before the confirmation.
  assert.equal(await server('select public.telegram_link_start($1, 501) as v', [second]), 'Аня');
  assert.equal(await linked(a), false);
  assert.equal(await server('select public.telegram_link_confirm(999) as v'), null);
  assert.equal(await server('select public.telegram_link_confirm(501) as v'), 'Аня');
  assert.equal(await linked(a), true);
  assert.equal(await linked(b), false);
  // Used up.
  assert.equal(await server('select public.telegram_link_start($1, 502) as v', [second]), null);

  // The same Telegram linked to another account moves there; an account has one Telegram.
  assert.equal(await server('select public.telegram_link_start($1, 501) as v', [await code(single)]), 'Глеб');
  await server('select public.telegram_link_confirm(501) as v');
  assert.equal(await linked(a), false);
  assert.equal(await linked(single), true);
  await server('select public.telegram_link_start($1, 777) as v', [await code(a)]);
  await server('select public.telegram_link_confirm(777) as v');

  const account = (await db.query<Row>('select * from public.telegram_account(777)')).rows[0];
  assert.deepEqual([account.user_id, account.display_name, account.couple_id], [a, 'Аня', coupleId]);
  assert.equal((await db.query<Row>('select * from public.telegram_account(501)')).rows[0].couple_id, null);
  assert.equal((await db.query<Row>('select * from public.telegram_account(1)')).rows.length, 0);

  const post = await server<string>(`select public.telegram_post(777, 'note', 'Из Telegram', null) as v`);
  const seen = (await as(b, (s) => s.query('select author_id, body from public.posts where id = $1', [post])))[0];
  assert.deepEqual([seen.author_id, seen.body], [a, 'Из Telegram']);
  assert.equal(await server(`select public.telegram_post(501, 'note', 'x', null) as v`), null);
  assert.equal(await errorOf(() => server(`select public.telegram_post(777, 'hug', null, null) as v`)), 'bad_kind');

  // People reach none of the bot's functions or tables.
  for (const sql of [
    'select public.telegram_account(777)', `select public.telegram_post(777, 'note', 'x', null)`,
    'select public.telegram_link_confirm(777)', 'select * from public.telegram_links', 'select * from public.telegram_link_codes',
  ]) {
    assert.match(await errorOf(() => as(a, (s) => s.query(sql))), /permission denied/, sql);
  }

  await as(a, (s) => s.query('select public.unlink_my_telegram()'));
  assert.equal(await linked(a), false);
  assert.equal(await server('select public.telegram_unlink(501) as v'), true);
  assert.equal(await server('select public.telegram_unlink(501) as v'), false);
});

test('a scheduled note waits unseen by the partner and becomes an ordinary note when due', async () => {
  const { a, b, coupleId } = await couple();
  const schedule = (user: string, text: string, at: string) =>
    as(user, async (s) => (await s.query(`select public.schedule_note($1, now() + $2::interval) as id`, [text, at]))[0].id as string);
  const waiting = (user: string) => as(user, (s) => s.query('select body from public.scheduled_posts order by deliver_at'));
  const deliver = async () => (await db.query<Row>('select * from public.deliver_due()')).rows;

  await schedule(a, '  Доброе утро  ', '2 hours');
  const soon = await schedule(a, 'Скоро', '5 minutes');
  assert.deepEqual((await waiting(a)).map((row) => row.body), ['Скоро', 'Доброе утро']);
  assert.deepEqual(await waiting(b), []);

  assert.equal(await errorOf(() => schedule(a, 'x', '10 seconds')), 'bad_time');
  assert.equal(await errorOf(() => schedule(a, 'x', '2 years')), 'bad_time');
  assert.match(await errorOf(() => schedule(a, '   ', '1 hour')), /check constraint/);
  const single = await person('Одна');
  assert.equal(await errorOf(() => schedule(single, 'x', '1 hour')), 'not_paired');
  assert.match(
    await errorOf(() => as(a, (s) => s.query(`insert into public.scheduled_posts (couple_id, author_id, body, deliver_at) values ($1, $2, 'x', now())`, [coupleId, a]))),
    /permission denied/,
  );

  // Nothing is delivered early.
  assert.deepEqual(await deliver(), []);
  assert.equal((await as(b, (s) => s.query('select 1 from public.posts'))).length, 0);

  await db.query(`update public.scheduled_posts set deliver_at = now() - interval '1 second' where id = $1`, [soon]);
  const delivered = await deliver();
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].author_id, a);
  const seen = await as(b, (s) => s.query('select id, author_id, kind, body from public.posts'));
  assert.deepEqual(seen, [{ id: delivered[0].post_id, author_id: a, kind: 'note', body: 'Скоро' }]);
  // Once only, and the partner's phone can be told like for any fresh note.
  assert.deepEqual(await deliver(), []);
  assert.equal((await db.query<Row>('select * from public.push_targets($1, $2)', [delivered[0].post_id, a])).rows.length, 0);

  // The author cancels the other one; the partner cannot.
  assert.equal((await as(b, (s) => s.query('delete from public.scheduled_posts returning id'))).length, 0);
  assert.equal((await as(a, (s) => s.query('delete from public.scheduled_posts returning id'))).length, 1);

  assert.match(await errorOf(() => as(a, (s) => s.query('select public.deliver_due()'))), /permission denied/);
  assert.match(await errorOf(() => as(a, (s) => s.query('select public.kick_scheduled()'))), /permission denied/);
});

test('a scheduled note is dropped after a breakup; twenty may wait; the scheduler delivers without a configured address', async () => {
  const { a } = await couple();
  const schedule = (user: string, text: string) =>
    as(user, (s) => s.query(`select public.schedule_note($1, now() + interval '1 hour')`, [text]));
  for (let i = 0; i < 20; i++) await schedule(a, `Записка ${i}`);
  assert.equal(await errorOf(() => schedule(a, 'лишняя')), 'too_many_scheduled');

  await db.query(`update public.scheduled_posts set deliver_at = now() - interval '1 second' where author_id = $1`, [a]);
  await as(a, (s) => s.query('select public.leave_couple()'));
  assert.deepEqual((await db.query<Row>('select * from public.deliver_due()')).rows, []);
  assert.equal((await db.query<Row>('select count(*)::int as n from public.scheduled_posts where author_id = $1', [a])).rows[0].n, 0);
  assert.equal((await db.query<Row>('select count(*)::int as n from public.posts where author_id = $1', [a])).rows[0].n, 0);

  const pair = await couple();
  await schedule(pair.a, 'По расписанию');
  await db.query(`update public.scheduled_posts set deliver_at = now() - interval '1 second' where author_id = $1`, [pair.a]);
  await db.query('select public.kick_scheduled()');
  assert.equal((await db.query<Row>('select body from public.posts where author_id = $1', [pair.a])).rows[0].body, 'По расписанию');
});

test('a voice note needs its file and its length; nothing else may carry a length', async () => {
  const { a, b, coupleId } = await couple();
  const insert = (kind: string, path: string | null, duration: number | null) =>
    as(a, (s) =>
      s.query(
        `insert into public.posts (couple_id, author_id, kind, body, image_path, duration_ms) values ($1, $2, $3, $4, $5, $6) returning id`,
        [coupleId, a, kind, kind === 'note' ? 'x' : null, path, duration],
      ),
    );
  const voice = (await insert('voice', `${coupleId}/v1.m4a`, 12_000))[0].id;
  const seen = (await as(b, (s) => s.query('select kind, image_path, duration_ms from public.posts where id = $1', [voice])))[0];
  assert.deepEqual(seen, { kind: 'voice', image_path: `${coupleId}/v1.m4a`, duration_ms: 12_000 });

  assert.match(await errorOf(() => insert('voice', null, 12_000)), /check constraint/);
  assert.match(await errorOf(() => insert('voice', `${coupleId}/v2.m4a`, null)), /check constraint/);
  assert.match(await errorOf(() => insert('voice', `${coupleId}/v2.m4a`, 61_001)), /check constraint/);
  assert.match(await errorOf(() => insert('voice', `other/v2.m4a`, 5_000)), /check constraint/);
  assert.match(await errorOf(() => insert('note', null, 5_000)), /check constraint/);
  assert.match(await errorOf(() => insert('photo', `${coupleId}/p.jpg`, 5_000)), /check constraint/);

  const bucket = (await db.query<Row>(`select allowed_mime_types from storage.buckets where id = 'media'`)).rows[0];
  assert.deepEqual(bucket.allowed_mime_types, ['image/jpeg', 'audio/mp4']);
});
