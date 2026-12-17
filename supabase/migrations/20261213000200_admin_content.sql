-- Backend for the admin content screens.
-- B1  cover_path in the catalogue view.
-- B2  admin RPC listing a bundle's assets with their storage_path.
-- B3  admin RPC deleting an asset row and returning its path.
-- B4  item_assets must point to a real object in the content bucket with a consistent type.
-- B5  bundles.updated_at is maintained by the database; empty bundles cannot be published.

-- B1 ---------------------------------------------------------------------------------
-- The view runs with the caller's rights, so anonymous visitors need the column grant.
-- Covers live in the public "covers" bucket, so the path discloses nothing private.
grant select (cover_path) on public.bundles to anon;
create or replace view public.catalogue with (security_invoker = true, security_barrier = true) as
  select b.id, b.slug, b.title, b.description, b.faculty, b.faculty_name, b.year_label, b.price, b.access_days,
    array(select distinct case s.name when 'Medicine' then 'medecine' when 'Dentistry' then 'medecine-dentaire'
             when 'Pharmacy' then 'pharmacie' else s.name end
          from public.bundle_targets t join public.speciality s on s.id = t.speciality_id
          where t.bundle_id = b.id order by 1) as target_faculties,
    array(select distinct y.label from public.bundle_targets t join public.year y on y.id = t.year_id
          where t.bundle_id = b.id order by y.label) as target_years,
    b.cover_path
  from public.bundles b where b.is_published and b.archived_at is null;
grant select on public.catalogue to anon, authenticated;

-- B2 ---------------------------------------------------------------------------------
-- Admins cannot select item_assets.storage_path directly, by design. This RPC is the
-- only route and requires an active administrator at AAL2.
create function public.admin_list_bundle_assets(p_bundle_id uuid)
returns table(
  asset_id uuid, item_id uuid, item_title text, item_position integer, media_type text,
  is_item_published boolean, storage_path text, mime_type text, created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform elitemed_private.require_admin();
  return query
    select a.id, i.id, i.title, i.position, i.media_type, i.is_published, a.storage_path, a.mime_type, a.created_at
    from public.bundle_items i
    join public.item_assets a on a.item_id = i.id
    where i.bundle_id = p_bundle_id
    order by i.position, i.id, a.created_at, a.id;
end;
$$;

-- B3 ---------------------------------------------------------------------------------
-- Deleting the row cannot delete the Storage object from SQL, so the caller receives
-- the path and removes the object through the Storage API afterwards.
-- Access history must survive the deletion: the log keeps the event without the asset.
alter table public.access_log alter column asset_id drop not null;
alter table public.access_log
  drop constraint access_log_asset_id_fkey,
  add constraint access_log_asset_id_fkey foreign key (asset_id) references public.item_assets(id) on delete set null;

create function public.admin_delete_item_asset(p_asset_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  removed_path text;
begin
  perform elitemed_private.require_admin();
  delete from public.item_assets where id = p_asset_id returning storage_path into removed_path;
  if not found then
    raise exception 'Asset not found.' using errcode = 'P0002';
  end if;
  return removed_path;
end;
$$;

revoke all on function public.admin_list_bundle_assets(uuid), public.admin_delete_item_asset(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_list_bundle_assets(uuid), public.admin_delete_item_asset(uuid)
  to authenticated;

-- B4 ---------------------------------------------------------------------------------
create function elitemed_private.mime_fits_media(p_mime text, p_media text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_media
    when 'pdf' then btrim(lower(split_part(p_mime, ';', 1))) = 'application/pdf'
    when 'video' then btrim(lower(p_mime)) like 'video/%'
    when 'audio' then btrim(lower(p_mime)) like 'audio/%'
    when 'image' then btrim(lower(p_mime)) like 'image/%'
    else true end
$$;

create function elitemed_private.check_item_asset()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  stored_mime text;
  media text;
begin
  select o.metadata ->> 'mimetype' into stored_mime
  from storage.objects o where o.bucket_id = 'content' and o.name = new.storage_path for key share;
  if not found then
    raise exception 'Upload the file to the content bucket before attaching it.' using errcode = '22023';
  end if;
  if nullif(btrim(stored_mime), '') is not null
     and btrim(lower(split_part(stored_mime, ';', 1))) <> btrim(lower(split_part(new.mime_type, ';', 1))) then
    raise exception 'The asset MIME type does not match the stored object.' using errcode = '22023';
  end if;
  select i.media_type into strict media from public.bundle_items i where i.id = new.item_id;
  if not elitemed_private.mime_fits_media(new.mime_type, media) then
    raise exception 'The asset MIME type does not match the item media type.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger check_item_asset before insert or update of item_id, storage_path, mime_type on public.item_assets
for each row execute function elitemed_private.check_item_asset();

-- Changing an item's media type must not strand assets of the previous type.
create function elitemed_private.check_item_media()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.item_assets a
             where a.item_id = new.id and not elitemed_private.mime_fits_media(a.mime_type, new.media_type)) then
    raise exception 'An attached asset does not match the new media type.' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger check_item_media before update of media_type on public.bundle_items
for each row when (new.media_type is distinct from old.media_type)
execute function elitemed_private.check_item_media();

revoke all on function elitemed_private.mime_fits_media(text, text), elitemed_private.check_item_asset(),
  elitemed_private.check_item_media() from public, anon, authenticated, service_role;

-- B5 ---------------------------------------------------------------------------------
-- The client no longer needs to send updated_at; any value it sends is overwritten.
-- Publishing (draft -> published) requires at least one published item. Rows inserted
-- directly as published are not checked, so seeding and imports keep working.
create function elitemed_private.bundle_before_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := statement_timestamp();
  if new.is_published and not old.is_published and not exists (
    select 1 from public.bundle_items i where i.bundle_id = new.id and i.is_published
  ) then
    raise exception 'Publish at least one item before publishing the bundle.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function elitemed_private.bundle_before_update() from public, anon, authenticated, service_role;
create trigger bundle_before_update before update on public.bundles
for each row execute function elitemed_private.bundle_before_update();

notify pgrst, 'reload schema';
