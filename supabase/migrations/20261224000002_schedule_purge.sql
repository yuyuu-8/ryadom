-- Daily housekeeping: remove couples that ended more than 7 days ago,
-- expired invites and old invite attempts (see public.purge_expired).
--
-- pg_cron exists on hosted Supabase but not in the in-process database the
-- tests run on, so the schedule is only created where the extension is offered.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    execute $cron$
      select cron.schedule('purge-expired', '15 3 * * *', 'select public.purge_expired()')
    $cron$;
  end if;
end
$$;
