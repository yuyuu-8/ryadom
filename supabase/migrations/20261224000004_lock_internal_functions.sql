-- A hosted project grants execute on every new function in `public` to
-- signed-in people by default, so revoking from `public` and `anon` alone
-- left two internal functions callable by any user: the housekeeping job
-- (it only deletes what is already expired, but it is not theirs to run)
-- and the rate-limit trigger function.
revoke execute on function public.purge_expired(), public.posts_rate_limit() from authenticated;
