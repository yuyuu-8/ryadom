-- Things a couple makes its own: a shared colour, an animal for each of the
-- two, and a mood with a short status line.
--
-- All of it is written through functions. People may still update only
-- display_name directly, so a status cannot be back-dated and a colour cannot
-- be anything outside the app's palette.

alter table public.couples
  add column color text
    check (color in ('rose', 'coral', 'amber', 'green', 'teal', 'blue', 'violet', 'plum'));

alter table public.profiles
  -- Keys of the app's own lists ("fox", "sleepy"); the pictures live in the app.
  add column animal text check (animal ~ '^[a-z]{2,12}$'),
  add column mood text check (mood ~ '^[a-z]{2,12}$'),
  add column status text check (char_length(status) <= 60),
  add column mood_at timestamptz;

-- The colour belongs to both: either partner may change it.
create function public.set_couple_color(new_color text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  mine uuid := public.my_couple_id();
begin
  if mine is null then
    raise exception 'not_paired' using errcode = 'P0001';
  end if;
  update public.couples set color = new_color where id = mine;
end;
$$;

create function public.set_my_animal(new_animal text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set animal = new_animal where id = (select auth.uid())
$$;

-- A mood, a status line, or both; two nulls clear them. The time is the
-- server's: the app shows a mood for a day and then lets it fade.
create function public.set_my_mood(new_mood text, new_status text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles
     set mood = new_mood,
         status = nullif(btrim(coalesce(new_status, '')), ''),
         mood_at = case
           when new_mood is null and nullif(btrim(coalesce(new_status, '')), '') is null then null
           else now()
         end
   where id = (select auth.uid())
$$;

revoke execute on function
  public.set_couple_color(text), public.set_my_animal(text), public.set_my_mood(text, text)
from public, anon;
grant execute on function
  public.set_couple_color(text), public.set_my_animal(text), public.set_my_mood(text, text)
to authenticated;

-- The partner's animal and mood change on screen without reopening the app.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.profiles;
  end if;
end
$$;
