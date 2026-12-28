-- Voice notes: a short recording (up to a minute) as one more kind of post.
--
-- The file lives in the couple's folder next to the pictures, under the same
-- rules: private, reachable through short-lived links, only while the couple
-- is together, removed when its post is.

alter table public.posts drop constraint posts_kind_check;
alter table public.posts
  add constraint posts_kind_check check (kind in ('note', 'photo', 'drawing', 'hug', 'kiss', 'voice')),
  -- How long the recording is; a little over a minute at most.
  add column duration_ms int check (duration_ms between 1 and 61000),
  -- A voice note needs its file and its length; nothing else has a length.
  add constraint posts_voice_check check (
    (kind = 'voice' and image_path is not null and duration_ms is not null)
    or (kind <> 'voice' and duration_ms is null)
  );

grant insert (duration_ms) on public.posts to authenticated;

update storage.buckets
   set allowed_mime_types = array['image/jpeg', 'audio/mp4']
 where id = 'media';
