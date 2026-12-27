-- Deleting an account from the app's settings.
--
-- The deletion itself is public.delete_account() from the first migration:
-- the profile, the couple and all its posts go with the auth user. What it
-- cannot do is remove image files (rows of storage.objects must not be
-- deleted with SQL, the file itself would stay). Until now such files waited
-- for the clean-up that runs when anyone posts; a person who asks for their
-- data to be erased should not depend on that. The server asks for this list
-- just before deleting the account and removes the files right after.
--
-- Every folder the person ever shared: the current couple and couples that
-- ended less than a week ago. Both partners' pictures are there, and both
-- sets of posts are erased with the couple.
create function public.account_media(person uuid)
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'media'
    and (storage.foldername(o.name))[1] in (
      select c.id::text from public.couples c where person in (c.user_a, c.user_b)
    )
$$;

revoke execute on function public.account_media(uuid) from public, anon, authenticated;
grant execute on function public.account_media(uuid) to service_role;
