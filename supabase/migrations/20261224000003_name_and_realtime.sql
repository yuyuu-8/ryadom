-- Two gaps found when the app first ran against a hosted project.

-- 1. Saving a name. The app used an upsert, which Postgres turns into
--    "insert ... on conflict do update set id = ..., display_name = ...".
--    People may only update display_name, so the second save was refused.
--    This function touches display_name alone and runs with the caller's
--    own rights, so the table's policies and grants still decide.
create function public.set_my_name(new_name text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.profiles (id, display_name)
  values ((select auth.uid()), new_name)
  on conflict (id) do update set display_name = excluded.display_name
$$;

revoke all on function public.set_my_name(text) from public, anon;
grant execute on function public.set_my_name(text) to authenticated;

-- 2. Live updates. Supabase only broadcasts changes of tables listed in its
--    publication. Row level security still applies to what each person gets.
--    The publication does not exist in the in-process test database.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.posts, public.couples;
  end if;
end
$$;
