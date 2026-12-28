-- Linking a person's Telegram to their app account, so the bot can act for
-- them: put a note or a drawing into the couple's feed, issue a recovery code.
--
-- People never read these tables. The app asks for a one-time code; the bot
-- (server key) does the rest. A Telegram account is linked to at most one app
-- account and the other way round.

create table public.telegram_links (
  telegram_id bigint primary key,
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  linked_at timestamptz not null default now()
);

create table public.telegram_link_codes (
  code text primary key check (code ~ '^[0-9a-f]{32}$'),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  -- Set when someone opened the bot with this code and was asked to confirm.
  pending_telegram_id bigint
);

alter table public.telegram_links enable row level security;
alter table public.telegram_link_codes enable row level security;
revoke all on public.telegram_links, public.telegram_link_codes from anon, authenticated;

-- A fresh one-time code for the caller, valid for ten minutes; it replaces
-- any earlier one. 122 random bits: it cannot be guessed.
create function public.create_telegram_link()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_code text := replace(gen_random_uuid()::text, '-', '');
begin
  if me is null or not exists (select 1 from public.profiles where id = me) then
    raise exception 'profile_missing' using errcode = 'P0001';
  end if;
  delete from public.telegram_link_codes where user_id = me;
  insert into public.telegram_link_codes (code, user_id, expires_at)
  values (new_code, me, now() + interval '10 minutes');
  return new_code;
end;
$$;

create function public.my_telegram_linked()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.telegram_links where user_id = (select auth.uid()))
$$;

create function public.unlink_my_telegram()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.telegram_links where user_id = (select auth.uid())
$$;

-- Bot, step 1: someone opened the bot with a code. Remembers who, and returns
-- the name of the app account so the bot can ask "link to <name>?". A link
-- that an attacker sent to a victim would bind the victim's Telegram to the
-- attacker's account; the question with the name is what stops that.
create function public.telegram_link_start(link_code text, telegram bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_name text;
begin
  -- One pending request per Telegram account.
  update public.telegram_link_codes set pending_telegram_id = null where pending_telegram_id = telegram;
  update public.telegram_link_codes c
     set pending_telegram_id = telegram
   where c.code = link_code and c.expires_at >= now()
  returning (select p.display_name from public.profiles p where p.id = c.user_id) into owner_name;
  return owner_name;
end;
$$;

-- Bot, step 2: the person confirmed. Links the two, replacing earlier links
-- of either side, and uses the code up. Returns the account's name, or null
-- when there was nothing to confirm.
create function public.telegram_link_confirm(telegram bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  owner_name text;
begin
  delete from public.telegram_link_codes
   where pending_telegram_id = telegram and expires_at >= now()
  returning user_id into owner;
  if owner is null then
    return null;
  end if;
  delete from public.telegram_links where telegram_id = telegram or user_id = owner;
  insert into public.telegram_links (telegram_id, user_id) values (telegram, owner);
  select display_name into owner_name from public.profiles where id = owner;
  return owner_name;
end;
$$;

-- Bot: whose Telegram this is, and their couple if they are in one.
create function public.telegram_account(telegram bigint)
returns table (user_id uuid, display_name text, couple_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name,
         (select c.id from public.couples c where c.ended_at is null and p.id in (c.user_a, c.user_b))
  from public.telegram_links l
  join public.profiles p on p.id = l.user_id
  where l.telegram_id = telegram
$$;

create function public.telegram_unlink(telegram bigint)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with gone as (delete from public.telegram_links where telegram_id = telegram returning 1)
  select exists (select 1 from gone)
$$;

-- Bot: a note written in Telegram goes into the couple's feed in the
-- person's name. Returns the new post's id, or null when they are not in a
-- couple. The same limits apply as in the app (length, posts per minute).
create function public.telegram_post(telegram bigint, post_kind text, post_body text, post_image text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  account record;
  new_id uuid;
begin
  select * into account from public.telegram_account(telegram);
  if account.user_id is null or account.couple_id is null then
    return null;
  end if;
  if post_kind not in ('note', 'drawing') then
    raise exception 'bad_kind' using errcode = 'P0001';
  end if;
  insert into public.posts (couple_id, author_id, kind, body, image_path)
  values (account.couple_id, account.user_id, post_kind, post_body, post_image)
  returning id into new_id;
  return new_id;
end;
$$;

revoke execute on function
  public.create_telegram_link(), public.my_telegram_linked(), public.unlink_my_telegram(),
  public.telegram_link_start(text, bigint), public.telegram_link_confirm(bigint),
  public.telegram_account(bigint), public.telegram_unlink(bigint),
  public.telegram_post(bigint, text, text, text)
from public, anon, authenticated;

grant execute on function
  public.create_telegram_link(), public.my_telegram_linked(), public.unlink_my_telegram()
to authenticated;
grant execute on function
  public.telegram_link_start(text, bigint), public.telegram_link_confirm(bigint),
  public.telegram_account(bigint), public.telegram_unlink(bigint),
  public.telegram_post(bigint, text, text, text)
to service_role;

-- Old codes go with the daily housekeeping.
create or replace function public.purge_expired()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.couples where ended_at < now() - interval '7 days';
  delete from public.invites where expires_at < now();
  delete from public.invite_attempts where attempted_at < now() - interval '1 day';
  delete from public.telegram_link_codes where expires_at < now();
$$;
