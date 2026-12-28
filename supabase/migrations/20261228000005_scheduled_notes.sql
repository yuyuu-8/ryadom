-- Scheduled notes: written now, delivered later ("tomorrow at eight").
--
-- A waiting note sits in its own table, visible to its author only. When its
-- time comes the server moves it into posts, and from there it is an ordinary
-- note: the partner cannot tell it was written in advance.

create table public.scheduled_posts (
  id uuid primary key default gen_random_uuid(),
  couple_id uuid not null references public.couples (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  deliver_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index scheduled_posts_due on public.scheduled_posts (deliver_at);

alter table public.scheduled_posts enable row level security;
revoke all on public.scheduled_posts from anon, authenticated;
grant select, delete on public.scheduled_posts to authenticated;

-- The author alone, and only inside the couple they are in now.
create policy "read own scheduled notes" on public.scheduled_posts
  for select to authenticated
  using (author_id = (select auth.uid()) and couple_id = (select public.my_couple_id()));

create policy "cancel own scheduled notes" on public.scheduled_posts
  for delete to authenticated
  using (author_id = (select auth.uid()));

-- Puts a note in the queue. At least a minute ahead and at most a year; at
-- most twenty waiting notes per person.
create function public.schedule_note(note text, at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mine uuid := public.my_couple_id();
  new_id uuid;
begin
  if me is null or mine is null then
    raise exception 'not_paired' using errcode = 'P0001';
  end if;
  if at is null or at < now() + interval '1 minute' or at > now() + interval '1 year' then
    raise exception 'bad_time' using errcode = 'P0001';
  end if;
  if (select count(*) from public.scheduled_posts where author_id = me) >= 20 then
    raise exception 'too_many_scheduled' using errcode = 'P0001';
  end if;
  insert into public.scheduled_posts (couple_id, author_id, body, deliver_at)
  values (mine, me, btrim(note), at)
  returning id into new_id;
  return new_id;
end;
$$;

-- Moves every note whose time has come into posts and says which posts
-- appeared, so the server can tell the partner's phone. A note is dropped
-- instead when the couple has ended or the author is no longer in it. Safe
-- to call at any moment and by several callers at once: a row is taken by
-- one caller only, and nothing happens before a note is due.
create function public.deliver_due()
returns table (post_id uuid, author_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  due record;
begin
  for due in
    delete from public.scheduled_posts s
     where s.id in (
       select q.id from public.scheduled_posts q
        where q.deliver_at <= now()
        order by q.deliver_at
        limit 100
        for update skip locked
     )
    returning s.couple_id, s.author_id, s.body
  loop
    if exists (
      select 1 from public.couples c
       where c.id = due.couple_id and c.ended_at is null and due.author_id in (c.user_a, c.user_b)
    ) then
      begin
        insert into public.posts (couple_id, author_id, kind, body)
        values (due.couple_id, due.author_id, 'note', due.body)
        returning id into post_id;
        author_id := due.author_id;
        return next;
      exception when others then
        -- For instance the posts-per-minute limit: one note is lost, the rest go on.
        null;
      end;
    end if;
  end loop;
end;
$$;

-- Where the delivery function lives. A hosted project fills this in once
-- (see docs/telegram-setup.md); nothing here is secret.
create table public.server_settings (
  key text primary key,
  value text not null
);
alter table public.server_settings enable row level security;
revoke all on public.server_settings from anon, authenticated;

-- Run every minute by the scheduler. Wakes the delivery function only when a
-- note is actually due, so an idle project makes no requests at all. The
-- function needs no secret: all it can be made to do is deliver what is due.
create function public.kick_scheduled()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target text;
begin
  if not exists (select 1 from public.scheduled_posts where deliver_at <= now()) then
    return;
  end if;
  select value into target from public.server_settings where key = 'deliver_url';
  if target is null then
    -- Not configured: deliver without telling the phones; the app shows the
    -- note when it is next opened.
    perform public.deliver_due();
    return;
  end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := ''{"content-type":"application/json"}''::jsonb)'
    using target;
end;
$$;

revoke execute on function
  public.schedule_note(text, timestamptz), public.deliver_due(), public.kick_scheduled()
from public, anon, authenticated;
grant execute on function public.schedule_note(text, timestamptz) to authenticated;
grant execute on function public.deliver_due() to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    execute $cron$
      select cron.schedule('deliver-scheduled', '* * * * *', 'select public.kick_scheduled()')
    $cron$;
  end if;
end
$$;
