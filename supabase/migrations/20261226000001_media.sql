-- Photos and drawings: a private storage bucket, one folder per couple.
--
-- A file is reachable only while the couple is together: the same rule as for
-- posts. The app never gets a public address of a file, only short-lived
-- signed links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 3145728, array['image/jpeg'])
on conflict (id) do nothing;

create policy "read images of own active couple" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
  );

create policy "add images to own active couple" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] = (select public.my_couple_id())::text
  );

create index posts_image_path on public.posts (image_path) where image_path is not null;

-- The push message for a photo or drawing carries a link to the image, so the
-- function now also returns where the image lives.
drop function public.push_targets(uuid, uuid);

create function public.push_targets(post uuid, author uuid)
returns table (token text, author_name text, kind text, body text, image_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.token, p.display_name, po.kind, po.body, po.image_path
  from public.posts po
  join public.couples c on c.id = po.couple_id and c.ended_at is null
  join public.profiles p on p.id = po.author_id
  join public.device_tokens d
    on d.user_id = case when c.user_a = po.author_id then c.user_b else c.user_a end
  where po.id = post
    and po.author_id = author
    and po.created_at > now() - interval '2 minutes'
$$;

-- Files no post points at any more: the post was erased, the couple was
-- purged, the account was deleted, or an upload was never followed by a post.
-- Rows of storage.objects cannot be deleted with SQL (the file itself would
-- stay), so the server reads this list and removes the files through the
-- storage service. The hour of grace covers an upload that is about to get
-- its post.
create function public.orphan_media(max_files int)
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'media'
    and o.created_at < now() - interval '1 hour'
    and not exists (select 1 from public.posts p where p.image_path = o.name)
  limit greatest(0, least(max_files, 200))
$$;

revoke execute on function public.push_targets(uuid, uuid), public.orphan_media(int)
from public, anon, authenticated;
grant execute on function public.push_targets(uuid, uuid), public.orphan_media(int) to service_role;
