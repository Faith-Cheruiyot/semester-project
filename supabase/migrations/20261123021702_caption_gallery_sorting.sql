begin;

-- Read-only, invoker privileges: the caller's existing RLS still applies.
-- No service-role key and no changes to captions or their vote counts.
create or replace function public.fetch_caption_gallery_page(
  p_sort text default 'recent',
  p_search_pattern text default '',
  p_seed text default '',
  p_offset integer default 0,
  p_limit integer default 24
) returns jsonb
language plpgsql stable security invoker
set search_path = public, pg_temp
as $$
declare
  result jsonb;
begin
  if p_sort is null or p_sort not in ('recent', 'highest', 'lowest', 'random')
    or p_offset is null or p_offset < 0 or p_offset > 1000000
    or p_limit is null or p_limit < 1 or p_limit > 100
    or p_search_pattern is null or length(p_search_pattern) > 402
    or (p_sort = 'random' and (p_seed is null or p_seed !~* '^[a-f0-9-]{36}$'))
  then
    raise exception 'Invalid gallery request.' using errcode = '22023';
  end if;

  with eligible as materialized (
    select c.id, c.content, i.url as image_url, c.like_count,
      coalesce(i.is_common_use, false) as is_common_use,
      c.created_datetime_utc as created_at
    from public.captions c
    join public.images i on i.id = c.image_id
    where c.is_public = true and i.is_public = true
      -- Empty records are not displayable captions.
      and nullif(btrim(c.content), '') is not null
      and (p_search_pattern = '' or c.content ilike p_search_pattern)
  ), ranked as (
    select *, row_number() over (order by
      case when p_sort = 'recent' then created_at end desc,
      case when p_sort = 'highest' then like_count end desc,
      case when p_sort = 'lowest' then like_count end asc,
      case when p_sort = 'random' then md5(id::text || p_seed) end asc,
      created_at desc, id asc
    ) as position
    from eligible
  ), page as (
    select * from ranked order by position offset p_offset limit p_limit
  )
  select jsonb_build_object(
    'captions', coalesce((select jsonb_agg(to_jsonb(page) - 'position' order by position) from page), '[]'::jsonb),
    'totalCount', (select count(*) from eligible)
  ) into result;
  return result;
end;
$$;

revoke all on function public.fetch_caption_gallery_page(text, text, text, integer, integer) from public;
grant execute on function public.fetch_caption_gallery_page(text, text, text, integer, integer) to anon, authenticated;

commit;
