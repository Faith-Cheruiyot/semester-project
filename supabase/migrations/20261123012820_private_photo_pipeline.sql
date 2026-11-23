-- Applied to the teaching project through MCP; safe to reapply for CLI synchronization.
begin;
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('semester-photos', 'semester-photos', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict(id) do nothing;

drop policy if exists "Semester photos: own uploads" on storage.objects;
create policy "Semester photos: own uploads" on storage.objects for insert to authenticated
with check (bucket_id = 'semester-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Semester photos: own reads" on storage.objects;
create policy "Semester photos: own reads" on storage.objects for select to authenticated
using (bucket_id = 'semester-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Semester photos: own deletes" on storage.objects;
create policy "Semester photos: own deletes" on storage.objects for delete to authenticated
using (bucket_id = 'semester-photos'
  and (storage.foldername(name))[1] = (select auth.uid())::text);

create table if not exists public.photo_caption_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  -- Keep the quota record when a photo is deleted; the worker cannot read a deleted image.
  image_id uuid references public.images(id) on delete set null,
  idempotency_key uuid not null,
  status text not null default 'queued' check (status in ('queued','running','completed','failed')),
  caption_ids uuid[] not null default '{}',
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, idempotency_key)
);
create index if not exists photo_caption_jobs_user_created
  on public.photo_caption_jobs(user_id, created_at desc);
create index if not exists photo_caption_jobs_image_id on public.photo_caption_jobs(image_id);
alter table public.photo_caption_jobs enable row level security;
revoke all on public.photo_caption_jobs from anon, authenticated;
grant select, insert on public.photo_caption_jobs to authenticated;
grant update(status, caption_ids, error_message, updated_at)
  on public.photo_caption_jobs to authenticated;

drop policy if exists "Own photo caption job reads" on public.photo_caption_jobs;
create policy "Own photo caption job reads" on public.photo_caption_jobs for select to authenticated
using (user_id = (select auth.uid()));
drop policy if exists "Own photo caption job inserts" on public.photo_caption_jobs;
create policy "Own photo caption job inserts" on public.photo_caption_jobs for insert to authenticated
with check (user_id = (select auth.uid()) and status = 'queued'
  and cardinality(caption_ids) = 0 and error_message is null
  and created_at between now() - interval '1 minute' and now() + interval '1 minute');
drop policy if exists "Own photo caption job updates" on public.photo_caption_jobs;
create policy "Own photo caption job updates" on public.photo_caption_jobs for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.limit_photo_caption_jobs() returns trigger
language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if (select count(*) from public.photo_caption_jobs
      where user_id = new.user_id and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'Daily caption limit reached' using errcode = 'P0001';
  end if;
  new.created_at = now();
  new.updated_at = now();
  return new;
end;
$$;
revoke all on function public.limit_photo_caption_jobs() from public;
drop trigger if exists limit_photo_caption_jobs on public.photo_caption_jobs;
create trigger limit_photo_caption_jobs before insert on public.photo_caption_jobs
for each row execute function public.limit_photo_caption_jobs();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('semester-posts','semester-posts',true,10485760,
array['image/jpeg','image/png','image/webp','image/gif']) on conflict(id) do nothing;
drop policy if exists "Semester posts: own uploads" on storage.objects;
create policy "Semester posts: own uploads" on storage.objects for insert to authenticated
with check(bucket_id='semester-posts' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Semester posts: own reads" on storage.objects;
create policy "Semester posts: own reads" on storage.objects for select to authenticated
using(bucket_id='semester-posts' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Semester posts: own deletes" on storage.objects;
create policy "Semester posts: own deletes" on storage.objects for delete to authenticated
using(bucket_id='semester-posts' and (storage.foldername(name))[1]=(select auth.uid())::text);
create or replace function public.publish_photo_caption(p_caption_id uuid,p_image_url text default null)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare selected_image uuid; photo public.images%rowtype;
begin
select image_id into selected_image from public.captions
where id=p_caption_id and profile_id=auth.uid() for update;
if not found then raise exception 'Caption not found' using errcode='42501'; end if;
select * into photo from public.images where id=selected_image;
if not found then raise exception 'Photo not found' using errcode='42501'; end if;
if photo.profile_id=auth.uid() then
update public.images set is_public=true,url=coalesce(p_image_url,url),
modified_by_user_id=auth.uid(),modified_datetime_utc=now() where id=selected_image;
elsif not(coalesce(photo.is_public,false) or coalesce(photo.is_common_use,false)) then
raise exception 'Photo access denied' using errcode='42501';
end if;
update public.captions set is_public=true,modified_by_user_id=auth.uid(),
modified_datetime_utc=now() where id=p_caption_id and profile_id=auth.uid();
return true;
end; $$;
revoke all on function public.publish_photo_caption(uuid,text) from public;
grant execute on function public.publish_photo_caption(uuid,text) to authenticated;
commit;
