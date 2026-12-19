-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers 20261219000100_upload_limits.sql: content bucket limits (U1), stricter format check (U2).
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('0b1d0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.tap(passed boolean, label text) returns text language plpgsql as $$
declare n int := coalesce(nullif(current_setting('elitemed_test.number',true),''),'0')::int + 1;
begin
  perform set_config('elitemed_test.number', n::text, true);
  return case when coalesce(passed,false) then 'ok ' else 'not ok ' end || n || ' - ' || label;
end;
$$;
create function pg_temp.raises(statement text, expected_state text default null)
returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when others then
  return expected_state is null or sqlstate = expected_state;
end;
$$;

-- U1 bucket configuration -----------------------------------------------------------------------------------
select pg_temp.tap((select file_size_limit = 524288000 from storage.buckets where id='content'), 'course files are limited to 500 MB');
select pg_temp.tap((select 'application/pdf' = any(allowed_mime_types) and 'video/mp4' = any(allowed_mime_types)
  from storage.buckets where id='content'), 'PDF and MP4 are accepted');
select pg_temp.tap((select not ('text/html' = any(allowed_mime_types)) and not ('image/svg+xml' = any(allowed_mime_types))
  and not ('application/octet-stream' = any(allowed_mime_types)) from storage.buckets where id='content'),
  'HTML, SVG and unknown binary files are refused');
select pg_temp.tap((select allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf'] and file_size_limit = 5242880
  from storage.buckets where id='proofs'), 'receipts stay JPG, PNG, WEBP or PDF up to 5 MB');
select pg_temp.tap((select allowed_mime_types = array['image/jpeg','image/png','image/webp'] and file_size_limit = 5242880 and public
  from storage.buckets where id='covers'), 'covers stay JPG, PNG or WEBP up to 5 MB');

-- U2 format check -------------------------------------------------------------------------------------------
select pg_temp.tap(elitemed_private.mime_fits_media('image/png','image') and not elitemed_private.mime_fits_media('image/svg+xml','image'),
  'an image item accepts PNG but not SVG');
select pg_temp.tap(elitemed_private.mime_fits_media('application/vnd.openxmlformats-officedocument.wordprocessingml.document','document')
  and not elitemed_private.mime_fits_media('text/html','document'), 'a document item accepts Word but not HTML');
select pg_temp.tap(not elitemed_private.mime_fits_media('text/html; charset=utf-8','other')
  and not elitemed_private.mime_fits_media('application/javascript','other')
  and elitemed_private.mime_fits_media('application/vnd.ms-excel','other'), '"Autre" refuses markup and scripts');
select pg_temp.tap(elitemed_private.mime_fits_media('application/pdf; charset=binary','pdf') and not elitemed_private.mime_fits_media(null,'pdf'),
  'parameters are ignored and an empty type is refused');

insert into public.bundles(id,slug,title,price) values (pg_temp.test_id(1),'up-limits','Uploads',100);
insert into public.bundle_items(id,bundle_id,title,kind,media_type) values (pg_temp.test_id(2),pg_temp.test_id(1),'Schéma','course','image');
insert into storage.objects(bucket_id,name,metadata) values ('content','up/schema.svg','{"mimetype":"image/svg+xml"}');
select pg_temp.tap(pg_temp.raises($q$insert into public.item_assets(item_id,storage_path,mime_type)
  values (pg_temp.test_id(2),'up/schema.svg','image/svg+xml')$q$,'22023'), 'an SVG cannot be attached to an image item');

rollback;
