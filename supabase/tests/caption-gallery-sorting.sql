-- Read-only integration assertions against the real gallery function and data.
-- No fixtures, votes, or public posts are created. All session settings roll back.
begin;
set local role authenticated;
do $$
declare
  result jsonb;
  first_page jsonb;
  second_page jsonb;
  combined_page jsonb;
  different_shuffle jsonb;
  expected_ids jsonb;
  actual_ids jsonb;
  expected_count bigint;
  sort_key text;
  seed text := '00000000-0000-4000-8000-000000000001';
begin
  select count(*) into expected_count from public.captions c
    join public.images i on i.id = c.image_id
    where c.is_public and i.is_public and nullif(btrim(c.content), '') is not null;
  foreach sort_key in array array['recent', 'highest', 'lowest', 'random'] loop
    result := public.fetch_caption_gallery_page(sort_key, '', seed, 0, 24);
    assert (result->>'totalCount')::bigint = expected_count, 'Count must include the complete public gallery';
    assert jsonb_array_length(result->'captions') = least(24, expected_count), 'Initial page size';
    assert not exists (
      select 1 from jsonb_array_elements(result->'captions') item
      join public.captions c on c.id = (item->>'id')::uuid
      join public.images i on i.id = c.image_id
      where not c.is_public or not i.is_public
    ), 'Private data must never enter the gallery';
  end loop;
  for sort_key in select unnest(array['recent', 'highest', 'lowest']) loop
    select jsonb_agg(id order by position) into expected_ids from (
      select c.id, row_number() over(order by
        case when sort_key = 'recent' then c.created_datetime_utc end desc,
        case when sort_key = 'highest' then c.like_count end desc,
        case when sort_key = 'lowest' then c.like_count end asc,
        c.created_datetime_utc desc, c.id asc) position
      from public.captions c join public.images i on i.id = c.image_id
      where c.is_public and i.is_public and nullif(btrim(c.content), '') is not null
      order by position limit 24
    ) ordered;
    result := public.fetch_caption_gallery_page(sort_key, '', '', 0, 24);
    select jsonb_agg(item->'id' order by position) into actual_ids
      from jsonb_array_elements(result->'captions') with ordinality x(item, position);
    assert actual_ids = expected_ids, 'Full collection order must match the selected sort';
  end loop;
  first_page := public.fetch_caption_gallery_page('random', '', seed, 0, 24)->'captions';
  second_page := public.fetch_caption_gallery_page('random', '', seed, 24, 24)->'captions';
  combined_page := public.fetch_caption_gallery_page('random', '', seed, 0, 48)->'captions';
  assert first_page || second_page = combined_page, 'Load more must not reshuffle or duplicate the initial pages';
  different_shuffle := public.fetch_caption_gallery_page('random', '', '00000000-0000-4000-8000-000000000002', 0, 24)->'captions';
  if expected_count > 24 then
    assert first_page <> different_shuffle, 'A new seed must produce a fresh shuffle';
  end if;
  if expected_count > 120 then
    result := public.fetch_caption_gallery_page('random', '', seed, 120, 24);
    assert jsonb_array_length(result->'captions') = least(24, expected_count - 120), 'Random must reach records beyond the old Top 100';
  end if;
  result := public.fetch_caption_gallery_page('lowest', '%butler%', '', 0, 24);
  select count(*) into expected_count from public.captions c join public.images i on i.id = c.image_id
    where c.is_public and i.is_public and c.content ilike '%butler%';
  assert (result->>'totalCount')::bigint = expected_count, 'Search must filter before count and page';
  assert not exists(select 1 from jsonb_array_elements(result->'captions') item where item->>'content' not ilike '%butler%'), 'Every displayed result must match search';
  begin
    perform public.fetch_caption_gallery_page('random', '', '', 0, 24);
    raise exception 'Missing shuffle seed was accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;
rollback;
