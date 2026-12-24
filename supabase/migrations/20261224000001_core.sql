-- Core schema: profiles, couples, invites, posts.
-- Storage for photos is not here yet: it comes with the photo feature.
--
-- Access model: every table has row level security. A person sees their own
-- profile, their partner's profile, their couple and that couple's posts.
-- Pairing goes only through the functions at the bottom, never through direct
-- writes to `couples` or `invites`.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.couples (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  together_since date,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  check (user_a <> user_b)
);

-- A person can be in at most one active couple, on either side. The two
-- partial indexes cover "twice as user_a" and "twice as user_b"; the pairing
-- function additionally checks the mixed case under a lock.
create unique index couples_active_user_a on public.couples (user_a) where ended_at is null;
create unique index couples_active_user_b on public.couples (user_b) where ended_at is null;

create table public.invites (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  inviter uuid not null unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Wrong codes entered by a person, to stop guessing. No policies and no
-- grants: only the pairing function touches it.
create table public.invite_attempts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  attempted_at timestamptz not null default now()
);

create index invite_attempts_user_time on public.invite_attempts (user_id, attempted_at);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('note', 'photo', 'drawing', 'hug', 'kiss')),
  body text check (body is null or char_length(body) <= 500),
  image_path text,
  created_at timestamptz not null default now(),
  -- A note needs text; a photo or drawing needs an image.
  check (kind <> 'note' or char_length(btrim(coalesce(body, ''))) > 0),
  check (kind not in ('photo', 'drawing') or image_path is not null),
  -- Images live under the couple's own folder; a post cannot point at a file
  -- of another couple.
  check (image_path is null or image_path ~ ('^' || couple_id::text || '/[A-Za-z0-9._-]+$'))
);

create index posts_couple_created on public.posts (couple_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- The caller's active couple, or null. SECURITY DEFINER so that policies on
-- `couples` can use it without recursing into themselves.
create function public.my_couple_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.couples c
  where c.ended_at is null
    and (select auth.uid()) in (c.user_a, c.user_b)
  limit 1
$$;

create function public.my_partner_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when c.user_a = (select auth.uid()) then c.user_b else c.user_a end
  from public.couples c
  where c.ended_at is null
    and (select auth.uid()) in (c.user_a, c.user_b)
  limit 1
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.invites enable row level security;
alter table public.invite_attempts enable row level security;
alter table public.posts enable row level security;

create policy "read own and partner profile" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or id = (select public.my_partner_id()));

create policy "create own profile" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

create policy "rename own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "read own couple" on public.couples
  for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create policy "read own invite" on public.invites
  for select to authenticated
  using (inviter = (select auth.uid()));

create policy "read posts of own active couple" on public.posts
  for select to authenticated
  using (couple_id = (select public.my_couple_id()));

create policy "post to own active couple" on public.posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and couple_id = (select public.my_couple_id())
  );

-- Works inside the active couple only, because a delete can only reach rows
-- the select policy shows. Erasing after a breakup is erase_my_past_posts().
create policy "delete own posts" on public.posts
  for delete to authenticated
  using (author_id = (select auth.uid()));

-- Explicit grants: nothing for anonymous visitors, the minimum for signed-in
-- people. Couples and invites are written only by the functions below.
revoke all on public.profiles, public.couples, public.invites, public.invite_attempts, public.posts
  from anon, authenticated;
grant select, insert on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select on public.couples to authenticated;
grant select on public.invites to authenticated;
-- Column-level insert: `id` and `created_at` always come from the defaults, so
-- a post cannot be dated into the future to stay "latest" forever.
grant select, delete on public.posts to authenticated;
grant insert (couple_id, author_id, kind, body, image_path) on public.posts to authenticated;

-- At most 30 posts a minute per person.
create function public.posts_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.posts
    where author_id = new.author_id and created_at > now() - interval '1 minute'
  ) >= 30 then
    raise exception 'too_many_posts' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger posts_rate_limit
  before insert on public.posts
  for each row execute function public.posts_rate_limit();

-- ---------------------------------------------------------------------------
-- Pairing
-- ---------------------------------------------------------------------------

-- Creates (or replaces) the caller's invite code, valid for one hour.
-- 8 characters from a 32-letter alphabet without 0/O/1/I, so a code can be
-- read aloud; the randomness comes from gen_random_uuid(), which uses the
-- server's cryptographic generator (random() does not).
create function public.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  random_bytes bytea;
  new_code text;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;
  if public.my_couple_id() is not null then
    raise exception 'already_paired' using errcode = 'P0001';
  end if;

  delete from public.invites where inviter = me;

  loop
    random_bytes := uuid_send(gen_random_uuid());
    -- Bytes 6 and 8 of a v4 UUID carry fixed version bits; skip them.
    -- 256 is a multiple of 32, so `% 32` keeps the letters uniform.
    select string_agg(substr(alphabet, 1 + get_byte(random_bytes, i) % 32, 1), '')
      into new_code
      from unnest(array[0, 1, 2, 3, 4, 5, 10, 11]) as i;
    begin
      insert into public.invites (code, inviter, expires_at)
      values (new_code, me, now() + interval '1 hour');
      return new_code;
    exception when unique_violation then
      -- Code already taken by someone else: draw another one.
    end;
  end loop;
end;
$$;

-- Joins the caller with the owner of the invite code.
--
-- Returns a status instead of raising: 'ok', 'invite_not_found', 'own_invite',
-- 'already_paired' or 'too_many_attempts'. A raised exception would roll back
-- the failed-attempt record that stops code guessing.
create function public.accept_invite(invite_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  normalized text := upper(regexp_replace(coalesce(invite_code, ''), '[^A-Za-z0-9]', '', 'g'));
  inviter_id uuid;
  restored uuid;
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = me) then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;

  -- Ten wrong codes an hour per person.
  if (
    select count(*) from public.invite_attempts
    where user_id = me and attempted_at > now() - interval '1 hour'
  ) >= 10 then
    return 'too_many_attempts';
  end if;

  -- First look without a lock, only to learn whose invite it is.
  select inviter into inviter_id
    from public.invites
   where code = normalized and expires_at >= now();
  if inviter_id is null then
    insert into public.invite_attempts (user_id) values (me);
    return 'invite_not_found';
  end if;
  if inviter_id = me then
    return 'own_invite';
  end if;

  -- Serialize pairing per person. Both people's locks are taken in a fixed
  -- order BEFORE any row lock, so two partners entering each other's codes at
  -- the same moment queue up instead of deadlocking.
  perform pg_advisory_xact_lock(hashtextextended(least(me, inviter_id)::text, 0));
  perform pg_advisory_xact_lock(hashtextextended(greatest(me, inviter_id)::text, 0));

  -- The invite may have been used or replaced while we waited.
  perform 1 from public.invites
   where code = normalized and inviter = inviter_id and expires_at >= now()
     for update;
  if not found then
    return 'invite_not_found';
  end if;

  if exists (
    select 1 from public.couples c
    where c.ended_at is null
      and (me in (c.user_a, c.user_b) or inviter_id in (c.user_a, c.user_b))
  ) then
    return 'already_paired';
  end if;

  -- The same two people pairing again within a week get their couple, and its
  -- history, back. It takes both of them: one issues a code, the other enters it.
  update public.couples
     set ended_at = null
   where id = (
     select c.id from public.couples c
      where c.ended_at > now() - interval '7 days'
        and ((c.user_a = me and c.user_b = inviter_id) or (c.user_a = inviter_id and c.user_b = me))
      order by c.ended_at desc
      limit 1
   )
  returning id into restored;

  if restored is null then
    insert into public.couples (user_a, user_b) values (inviter_id, me);
  end if;

  delete from public.invites where inviter in (me, inviter_id);
  delete from public.invite_attempts where user_id = me;
  return 'ok';
end;
$$;

-- Ends the caller's couple. Both people lose access to its posts at once; the
-- data is kept hidden for 7 days (see accept_invite and purge_expired).
create function public.leave_couple()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  update public.couples
     set ended_at = now()
   where ended_at is null and me in (user_a, user_b);
end;
$$;

-- Erases everything the caller sent in couples that have ended. Offered when
-- leaving: the former partner must not get it back by pairing again.
create function public.erase_my_past_posts()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  delete from public.posts p
   using public.couples c
   where p.couple_id = c.id and c.ended_at is not null and p.author_id = me;
end;
$$;

-- Sets the date the couple got together (shown as a day counter).
create function public.set_together_since(since date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if since > current_date then
    raise exception 'date_in_future' using errcode = 'P0001';
  end if;
  update public.couples set together_since = since where id = public.my_couple_id();
end;
$$;

-- Deletes the caller's account and everything attached to it: profile, couple
-- and all posts of that couple (foreign keys cascade). Required by the app
-- stores; cannot be undone.
create function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  delete from auth.users where id = me;
end;
$$;

-- Housekeeping, meant to be run daily by a scheduler (pg_cron):
-- couples that ended more than 7 days ago are deleted with their posts.
create function public.purge_expired()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.couples where ended_at < now() - interval '7 days';
  delete from public.invites where expires_at < now();
  delete from public.invite_attempts where attempted_at < now() - interval '1 day';
$$;

revoke execute on function
  public.my_couple_id(),
  public.my_partner_id(),
  public.create_invite(),
  public.accept_invite(text),
  public.leave_couple(),
  public.erase_my_past_posts(),
  public.set_together_since(date),
  public.delete_account(),
  public.purge_expired(),
  public.posts_rate_limit()
from public, anon;

grant execute on function
  public.my_couple_id(),
  public.my_partner_id(),
  public.create_invite(),
  public.accept_invite(text),
  public.leave_couple(),
  public.erase_my_past_posts(),
  public.set_together_since(date),
  public.delete_account()
to authenticated;
