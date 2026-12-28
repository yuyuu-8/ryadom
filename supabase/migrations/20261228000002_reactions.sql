-- Reactions: one small emoji per person per post, from a fixed set.

create table public.reactions (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Kept on the row so the access rule does not have to look the post up.
  couple_id uuid not null references public.couples (id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '😮', '😢', '🔥', '👍')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

alter table public.reactions enable row level security;
revoke all on public.reactions from anon, authenticated;
grant select on public.reactions to authenticated;

-- Same rule as for posts: only inside the couple, only while it lasts.
create policy "read reactions of own active couple" on public.reactions
  for select to authenticated
  using (couple_id = (select public.my_couple_id()));

-- Sets, changes or (with null) removes the caller's reaction to a post of
-- their own couple. Either partner's post can be reacted to, one's own too.
create function public.react(target_post uuid, new_emoji text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mine uuid := public.my_couple_id();
begin
  if me is null or mine is null then
    raise exception 'not_paired' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.posts where id = target_post and couple_id = mine) then
    raise exception 'post_not_found' using errcode = 'P0001';
  end if;
  if new_emoji is null then
    delete from public.reactions where post_id = target_post and user_id = me;
  else
    insert into public.reactions (post_id, user_id, couple_id, emoji)
    values (target_post, me, mine, new_emoji)
    on conflict (post_id, user_id) do update set emoji = excluded.emoji, created_at = now();
  end if;
end;
$$;

revoke execute on function public.react(uuid, text) from public, anon;
grant execute on function public.react(uuid, text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.reactions;
  end if;
end
$$;
