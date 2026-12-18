-- Design improvements: free preview items, study progress, public stats.
-- D1 free preview  D2 progress and "continue"  D3 public stats for the home page.

-- D1 ---------------------------------------------------------------------------------
-- An admin can mark items of a published course as a free preview. Any signed-in, active
-- account can open their files (watermarked, logged and rate limited like paid files).
alter table public.bundle_items add column is_preview boolean not null default false;

create function elitemed_private.item_is_open_preview(p_item_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bundle_items i join public.bundles b on b.id = i.bundle_id
    where i.id = p_item_id and i.is_preview and i.is_published
      and b.is_published and b.archived_at is null
  );
$$;
revoke all on function elitemed_private.item_is_open_preview(uuid) from public, anon, authenticated;
-- Called from the item_assets policy below, so the querying role needs it.
grant execute on function elitemed_private.item_is_open_preview(uuid) to authenticated;

create policy preview_asset_metadata on public.item_assets for select to authenticated
  using (elitemed_private.item_is_open_preview(item_id));

create or replace function public.issue_asset_ticket(p_asset_id uuid)
returns table(ticket text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  admin_session boolean := public.is_admin();
begin
  if viewer is null or not public.is_active_user() and not admin_session or not exists (
    select 1 from public.item_assets a
    join public.bundle_items i on i.id = a.item_id
    where a.id = p_asset_id and (
      ((i.is_published or admin_session) and public.has_bundle_access(i.bundle_id))
      or elitemed_private.item_is_open_preview(i.id))
  ) then
    raise exception using errcode = '42501', message = 'Asset unavailable';
  end if;
  if not admin_session then
    if not elitemed_private.session_within_limit() then
      raise exception using errcode = 'P0001', message = 'session_limit',
        hint = 'Sign out the other devices, or sign in again on this one.';
    end if;
    if not elitemed_private.under_open_rate_limit(viewer) then
      raise exception using errcode = 'P0001', message = 'rate_limited';
    end if;
  end if;

  ticket := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  expires_at := clock_timestamp() + interval '60 seconds';
  insert into elitemed_private.asset_tickets(token_hash, user_id, asset_id, admin_session, valid_until)
  values (sha256(convert_to(ticket, 'UTF8')), viewer, p_asset_id, admin_session, expires_at);
  return next;
end;
$$;
revoke all on function public.issue_asset_ticket(uuid) from public, anon, authenticated, service_role;
grant execute on function public.issue_asset_ticket(uuid) to authenticated;

create or replace function public.open_asset_ticket(p_ticket text)
returns table(viewer_id uuid, asset_path text, asset_mime text, item_media text)
language plpgsql security definer set search_path = '' as $$
declare
  given_hash bytea;
  issued record;
  streaming boolean;
begin
  if p_ticket is null or p_ticket !~ '^[0-9a-f]{64}$' then return; end if;
  given_hash := sha256(convert_to(p_ticket, 'UTF8'));
  select t.user_id, a.id as asset_id, a.storage_path, a.mime_type, i.media_type
  into issued
  from elitemed_private.asset_tickets t
  join public.profiles p on p.id = t.user_id and p.status = 'active'
  join public.item_assets a on a.id = t.asset_id
  join public.bundle_items i on i.id = a.item_id
  where t.token_hash = given_hash and t.valid_until > clock_timestamp()
    and ((t.admin_session and p.role = 'admin')
      or (i.is_published and elitemed_private.user_has_entitlement(t.user_id, i.bundle_id))
      or elitemed_private.item_is_open_preview(i.id));
  if not found then return; end if;

  streaming := issued.media_type in ('audio', 'video')
    and lower(issued.mime_type) ~ '^(audio|video)/' and lower(issued.storage_path) !~ '[.]pdf$';
  update elitemed_private.asset_tickets
  set opened_at = clock_timestamp(),
      valid_until = clock_timestamp() + case when streaming then interval '4 hours' else interval '10 minutes' end
  where token_hash = given_hash and opened_at is null;
  if found then
    insert into public.access_log(user_id, asset_id) values (issued.user_id, issued.asset_id);
  end if;
  return query select issued.user_id, issued.storage_path::text, issued.mime_type::text, issued.media_type::text;
end;
$$;
revoke all on function public.open_asset_ticket(text) from public, anon, authenticated, service_role;
grant execute on function public.open_asset_ticket(text) to service_role;

-- Preview assets of a course page, for anyone browsing (ids and types only, never paths).
create function public.course_preview_assets(p_bundle_id uuid)
returns table(item_id uuid, asset_id uuid, mime_type text)
language sql stable security definer set search_path = '' as $$
  select a.item_id, a.id, a.mime_type
  from public.item_assets a join public.bundle_items i on i.id = a.item_id
  where i.bundle_id = p_bundle_id and elitemed_private.item_is_open_preview(i.id)
  order by i.position, a.created_at, a.id
  limit 20;
$$;
revoke all on function public.course_preview_assets(uuid) from public, anon, authenticated, service_role;
grant execute on function public.course_preview_assets(uuid) to anon, authenticated;

-- D2 ---------------------------------------------------------------------------------
-- Per-course progress for the signed-in student: items opened out of items with a file,
-- and the last file opened. Counts only courses the student has access to now.
create function public.my_course_progress()
returns table(
  bundle_id uuid, items_total integer, items_opened integer,
  last_asset_id uuid, last_item_title text, last_mime_type text, last_opened_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select distinct e.bundle_id from public.entitlements e
    where e.user_id = auth.uid() and public.is_active_user()
      and elitemed_private.user_has_entitlement(auth.uid(), e.bundle_id)
  ), items as (
    select i.bundle_id, i.id from public.bundle_items i join mine m on m.bundle_id = i.bundle_id
    where i.is_published and exists (select 1 from public.item_assets a where a.item_id = i.id)
  ), opened as (
    select i.bundle_id, i.id as item_id, a.id as asset_id, a.mime_type, i.title, max(l.created_at) as at
    from public.access_log l
    join public.item_assets a on a.id = l.asset_id
    join public.bundle_items i on i.id = a.item_id and i.is_published
    join mine m on m.bundle_id = i.bundle_id
    where l.user_id = auth.uid()
    group by i.bundle_id, i.id, a.id, a.mime_type, i.title
  )
  select m.bundle_id,
    (select count(*)::integer from items x where x.bundle_id = m.bundle_id),
    (select count(distinct o.item_id)::integer from opened o where o.bundle_id = m.bundle_id),
    l.asset_id, l.title, l.mime_type, l.at
  from mine m
  left join lateral (
    select o.asset_id, o.title, o.mime_type, o.at from opened o
    where o.bundle_id = m.bundle_id order by o.at desc limit 1
  ) l on true;
$$;
revoke all on function public.my_course_progress() from public, anon, authenticated, service_role;
grant execute on function public.my_course_progress() to authenticated;

-- D3 ---------------------------------------------------------------------------------
-- Rounded public figures for the home page. Counts are floored to the nearest 10 above
-- 50 so the page never reveals exact enrolment numbers.
create function public.public_stats()
returns table(students integer, courses integer, avg_rating numeric, reviews integer)
language sql stable security definer set search_path = '' as $$
  with s as (
    select count(*)::integer as n from public.profiles p where p.role = 'student' and p.status = 'active'
  )
  select case when s.n > 50 then (s.n / 10) * 10 else s.n end,
    (select count(*)::integer from public.bundles b where b.is_published and b.archived_at is null),
    (select round(avg(r.rating)::numeric, 1) from public.bundle_reviews r where r.hidden_at is null),
    (select count(*)::integer from public.bundle_reviews r where r.hidden_at is null)
  from s;
$$;
revoke all on function public.public_stats() from public, anon, authenticated, service_role;
grant execute on function public.public_stats() to anon, authenticated;
