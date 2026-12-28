-- Question of the day. Each partner answers on their own; an answer of the
-- other is shown only to someone who has already given theirs for that day.
--
-- The questions themselves live in the app (three languages); the server
-- keeps the number of the question, so later changes to the list never
-- reword an old answer's question. The day is the server's (UTC), so both
-- phones are always on the same question.

create table public.question_answers (
  couple_id uuid not null references public.couples (id) on delete cascade,
  day date not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  question int not null check (question between 0 and 9999),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  primary key (couple_id, day, user_id)
);

alter table public.question_answers enable row level security;
revoke all on public.question_answers from anon, authenticated;
-- Everything except the answer itself: enough to know that the partner has
-- answered (and to be told so live), never what they wrote.
grant select (couple_id, day, user_id, question, created_at) on public.question_answers to authenticated;

create policy "see who answered in own active couple" on public.question_answers
  for select to authenticated
  using (couple_id = (select public.my_couple_id()));

-- Today's state for the caller. `theirs` stays null until the caller has
-- answered; `question` is null when nobody has answered yet today (the app
-- then picks the question from the day).
create function public.question_today()
returns table (day date, question int, mine text, theirs text, partner_answered boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select (now() at time zone 'utc')::date as d),
  rows as (
    select a.* from public.question_answers a, today
    where a.couple_id = public.my_couple_id() and a.day = today.d
  )
  select
    today.d,
    (select r.question from rows r order by r.created_at limit 1),
    (select r.body from rows r where r.user_id = (select auth.uid())),
    case when exists (select 1 from rows r where r.user_id = (select auth.uid()))
      then (select r.body from rows r where r.user_id <> (select auth.uid()))
    end,
    exists (select 1 from rows r where r.user_id <> (select auth.uid()))
  from today
  where public.my_couple_id() is not null
$$;

-- Saves the caller's answer for today. One answer a day and no editing, so
-- nobody can answer with a dot, read the partner's answer and then rewrite.
-- The first answer of the day fixes the question for both.
create function public.answer_question(question_no int, answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  mine uuid := public.my_couple_id();
  today date := (now() at time zone 'utc')::date;
  fixed int;
begin
  if me is null or mine is null then
    raise exception 'not_paired' using errcode = 'P0001';
  end if;
  -- Both partners answering at the same moment must agree on the question.
  perform pg_advisory_xact_lock(hashtextextended(mine::text, 1));
  select a.question into fixed from public.question_answers a where a.couple_id = mine and a.day = today limit 1;
  begin
    insert into public.question_answers (couple_id, day, user_id, question, body)
    values (mine, today, me, coalesce(fixed, question_no), btrim(answer));
  exception when unique_violation then
    raise exception 'already_answered' using errcode = 'P0001';
  end;
end;
$$;

-- Past days the caller answered, newest first, with the partner's answer
-- where there is one.
create function public.question_history(max_days int)
returns table (day date, question int, mine text, theirs text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.day, m.question, m.body,
         (select p.body from public.question_answers p
           where p.couple_id = m.couple_id and p.day = m.day and p.user_id <> m.user_id)
  from public.question_answers m
  where m.couple_id = public.my_couple_id() and m.user_id = (select auth.uid())
  order by m.day desc
  limit greatest(0, least(max_days, 200))
$$;

revoke execute on function
  public.question_today(), public.answer_question(int, text), public.question_history(int)
from public, anon;
grant execute on function
  public.question_today(), public.answer_question(int, text), public.question_history(int)
to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.question_answers;
  end if;
end
$$;
