-- Push delivery: which phones belong to whom, so the partner's home screen
-- widget can be updated while their app is closed.
--
-- People never read this table. They register their own phone through a
-- function; only the server (service role) can look up where to deliver.

create table public.device_tokens (
  token text primary key check (char_length(token) between 20 and 4096),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  updated_at timestamptz not null default now()
);

create index device_tokens_user on public.device_tokens (user_id);

alter table public.device_tokens enable row level security;
revoke all on public.device_tokens from anon, authenticated;

-- Remembers that this phone belongs to the caller. A token is tied to one
-- app installation: when someone else signs in on the same phone, it moves.
create function public.register_device(device_token text, device_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  -- No profile yet (the name screen): nothing to deliver to, try again later.
  if not exists (select 1 from public.profiles where id = me) then
    return;
  end if;

  insert into public.device_tokens (token, user_id, platform)
  values (device_token, me, device_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, updated_at = now();

  -- A person has a phone or two, not dozens: keep the five most recent.
  delete from public.device_tokens d
  where d.user_id = me
    and d.token not in (
      select t.token from public.device_tokens t
      where t.user_id = me
      order by t.updated_at desc
      limit 5
    );
end
$$;

-- Where to deliver a post, and what to say. Returns rows only when the post
-- is fresh, really written by `author`, and the couple is still together,
-- so a push can never be sent for someone else's post or to a former partner.
create function public.push_targets(post uuid, author uuid)
returns table (token text, author_name text, kind text, body text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.token, p.display_name, po.kind, po.body
  from public.posts po
  join public.couples c on c.id = po.couple_id and c.ended_at is null
  join public.profiles p on p.id = po.author_id
  join public.device_tokens d
    on d.user_id = case when c.user_a = po.author_id then c.user_b else c.user_a end
  where po.id = post
    and po.author_id = author
    and po.created_at > now() - interval '2 minutes'
$$;

-- Removes a token the push service reported as no longer valid.
create function public.forget_device(device_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.device_tokens where token = device_token
$$;

revoke execute on function
  public.register_device(text, text),
  public.push_targets(uuid, uuid),
  public.forget_device(text)
from public, anon, authenticated;

grant execute on function public.register_device(text, text) to authenticated;
grant execute on function public.push_targets(uuid, uuid), public.forget_device(text) to service_role;
