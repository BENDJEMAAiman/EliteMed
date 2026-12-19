-- Free periods for bundles, and access time decided by the bundle only.
--
-- F1  bundles.free_from / free_until: while statement_timestamp() is inside this window,
--     the bundle is free. Both are set or both are empty, and the end is after the start.
-- F2  The catalogue view exposes the window so the site can show "Gratuit jusqu'au …".
-- F3  public.claim_free_bundles(): called by the site right after sign-in. For every
--     published bundle whose free period is running, it grants the signed-in active
--     account the bundle's own access_days, unless the account already has active access
--     or an admin revoked its access during this free period. Returns the bundles granted.
-- F4  A free bundle cannot be put in an order while its free period runs, so the cart
--     stays the only paid path and nobody pays for something free.
-- F5  admin_review_order no longer accepts a per-order duration: access always lasts the
--     bundle's access_days, set when the bundle is created or edited.

-- F1 ---------------------------------------------------------------------------------
alter table public.bundles
  add column free_from timestamptz,
  add column free_until timestamptz,
  add constraint bundles_free_window check (
    (free_from is null and free_until is null)
    or (free_from is not null and free_until is not null and free_until > free_from)
  );
grant select (free_from, free_until) on public.bundles to anon;

create function public.bundle_is_free(p_bundle_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bundles b
    where b.id = p_bundle_id and b.is_published and b.archived_at is null
      and b.free_from <= statement_timestamp() and statement_timestamp() < b.free_until
  );
$$;
revoke all on function public.bundle_is_free(uuid) from public;
grant execute on function public.bundle_is_free(uuid) to anon, authenticated;

-- F2 ---------------------------------------------------------------------------------
create or replace view public.catalogue with (security_invoker = true, security_barrier = true) as
  select b.id, b.slug, b.title, b.description, b.faculty, b.faculty_name, b.year_label, b.price, b.access_days,
    array(select distinct case s.name when 'Medicine' then 'medecine' when 'Dentistry' then 'medecine-dentaire'
             when 'Pharmacy' then 'pharmacie' else s.name end
          from public.bundle_targets t join public.speciality s on s.id = t.speciality_id
          where t.bundle_id = b.id order by 1) as target_faculties,
    array(select distinct y.label from public.bundle_targets t join public.year y on y.id = t.year_id
          where t.bundle_id = b.id order by y.label) as target_years,
    b.cover_path, b.free_from, b.free_until
  from public.bundles b where b.is_published and b.archived_at is null;
grant select on public.catalogue to anon, authenticated;

-- F3 ---------------------------------------------------------------------------------
create function public.claim_free_bundles()
returns setof uuid language plpgsql security definer set search_path = '' as $$
declare
  b public.bundles;
  me uuid := auth.uid();
  at_time timestamptz := statement_timestamp();
begin
  if me is null or not public.is_active_user() then return; end if;
  for b in
    select * from public.bundles
    where is_published and archived_at is null and free_from <= at_time and at_time < free_until
    order by id
  loop
    -- Skip active access, and access an admin revoked since this free period began.
    continue when exists (
      select 1 from public.entitlements e
      where e.user_id = me and e.bundle_id = b.id
        and ((e.revoked_at is null and (e.expires_at is null or e.expires_at > at_time))
             or e.revoked_at >= b.free_from)
    );
    perform elitemed_private.grant_term(me, b.id, b.access_days, null, 'Accès gratuit (période gratuite)');
    return next b.id;
  end loop;
end;
$$;
revoke all on function public.claim_free_bundles() from public, anon;
grant execute on function public.claim_free_bundles() to authenticated;

-- F4 ---------------------------------------------------------------------------------
create function elitemed_private.order_line_free_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.bundle_is_free(new.bundle_id) then
    raise exception 'This bundle is free right now. Sign in to get it without paying.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function elitemed_private.order_line_free_guard() from public, anon, authenticated, service_role;
create trigger order_line_free_guard before insert on public.order_items
for each row execute function elitemed_private.order_line_free_guard();

-- F5 ---------------------------------------------------------------------------------
create or replace function public.admin_review_order(
  p_order_id uuid, p_status text, p_reason text, p_duration_override integer default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  header public.orders;
begin
  perform elitemed_private.require_admin();
  if p_status is null or p_status not in ('approved', 'rejected') or nullif(btrim(p_reason), '') is null then
    raise exception 'Enter a decision and reason.' using errcode = '22023';
  end if;
  if p_duration_override is not null then
    raise exception 'Access time is set on the bundle, not on the order.' using errcode = '22023';
  end if;
  select * into strict header from public.orders where id = p_order_id for update;
  if header.status = p_status then return to_jsonb(header); end if;
  update public.orders set status = p_status, review_note = btrim(p_reason)
  where id = p_order_id returning * into header;
  return to_jsonb(header);
end;
$$;

notify pgrst, 'reload schema';
