-- Deleting a post. The row itself was already deletable by its author (see
-- the "delete own posts" policy); this adds the two things around it.

-- 1. The author may remove the image file of their own post right away,
--    without waiting for the hourly clean-up. Only files they uploaded, and
--    only inside the folder of the couple they are in now.
create policy "remove own images" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'media'
    and owner_id = (select auth.uid())::text
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
  );

-- 2. The partner's phone is told that a post is gone, so a deleted note or
--    photo does not stay on their home screen widget. The post no longer
--    exists at that point, so the phones are found by the couple alone.
create function public.partner_tokens(author uuid)
returns table (token text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.token
  from public.couples c
  join public.device_tokens d
    on d.user_id = case when c.user_a = author then c.user_b else c.user_a end
  where c.ended_at is null
    and author in (c.user_a, c.user_b)
$$;

revoke execute on function public.partner_tokens(uuid) from public, anon, authenticated;
grant execute on function public.partner_tokens(uuid) to service_role;
