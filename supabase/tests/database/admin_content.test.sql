-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers public.admin_list_bundle_assets (B2) and public.admin_delete_item_asset (B3):
-- anonymous visitors, students and admins at AAL1 are refused; a verified admin succeeds.
begin;
set local storage.allow_delete_query = 'true';

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('7a9c0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.session_for(n int, assurance text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.test_id(n),
    'role','authenticated','aud','authenticated','aal',assurance)::text, true);
end;
$$;
create function pg_temp.tap(passed boolean, label text) returns text language plpgsql as $$
declare n int := coalesce(nullif(current_setting('elitemed_test.number',true),''),'0')::int + 1;
begin
  perform set_config('elitemed_test.number', n::text, true);
  return case when passed then 'ok ' else 'not ok ' end || n || ' - ' || label;
end;
$$;
create function pg_temp.raises(statement text, expected_state text, fragment text default null)
returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when others then
  return sqlstate = expected_state and (fragment is null or sqlerrm like '%' || fragment || '%');
end;
$$;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
  (pg_temp.test_id(1),'content-student@example.invalid',now(),'{}'),
  (pg_temp.test_id(2),'content-admin@example.invalid',now(),'{}');
update public.profiles set role='admin' where id=pg_temp.test_id(2);
insert into public.bundles(id,slug,title,price,is_published) values
  (pg_temp.test_id(10),'admin-content-a','Bundle A',100,false),
  (pg_temp.test_id(11),'admin-content-b','Bundle B',100,false);
insert into public.bundle_items(id,bundle_id,title,kind,media_type,position,is_published) values
  (pg_temp.test_id(20),pg_temp.test_id(10),'Lecture PDF','course','pdf',2,true),
  (pg_temp.test_id(21),pg_temp.test_id(10),'Intro video','course','video',1,false),
  (pg_temp.test_id(22),pg_temp.test_id(11),'Other bundle PDF','course','pdf',1,true);
insert into storage.objects(bucket_id,name,metadata) values
  ('content','admin-content/doc.pdf','{"mimetype":"application/pdf"}'),
  ('content','admin-content/clip.mp4','{"mimetype":"video/mp4"}'),
  ('content','admin-content/extra.pdf','{"mimetype":"application/pdf"}');
insert into public.item_assets(id,item_id,storage_path,mime_type) values
  (pg_temp.test_id(30),pg_temp.test_id(20),'admin-content/doc.pdf','application/pdf'),
  (pg_temp.test_id(31),pg_temp.test_id(21),'admin-content/clip.mp4','video/mp4'),
  (pg_temp.test_id(32),pg_temp.test_id(22),'admin-content/extra.pdf','application/pdf');

-- B2: admin_list_bundle_assets ----------------------------------------------------------------
set local role anon;
select pg_temp.tap(pg_temp.raises($q$select * from public.admin_list_bundle_assets(pg_temp.test_id(10))$q$,'42501'),
  'anonymous visitors cannot list bundle assets');
set local role authenticated;
select pg_temp.session_for(1,'aal1');
select pg_temp.tap(pg_temp.raises($q$select * from public.admin_list_bundle_assets(pg_temp.test_id(10))$q$,'42501','administrator'),
  'a student cannot list bundle assets');
select pg_temp.session_for(1,'aal2');
select pg_temp.tap(pg_temp.raises($q$select * from public.admin_list_bundle_assets(pg_temp.test_id(10))$q$,'42501','administrator'),
  'a student with an AAL2 session still cannot list bundle assets');
select pg_temp.session_for(2,'aal1');
select pg_temp.tap(pg_temp.raises($q$select * from public.admin_list_bundle_assets(pg_temp.test_id(10))$q$,'42501','administrator'),
  'an admin at AAL1 cannot list bundle assets');
select pg_temp.session_for(2,'aal2');
select pg_temp.tap((select count(*)=2 from public.admin_list_bundle_assets(pg_temp.test_id(10))),
  'a verified admin sees the assets of every item in the bundle, published or not');
select pg_temp.tap((select array_agg(a.storage_path order by a.item_position)=array['admin-content/clip.mp4','admin-content/doc.pdf']
  from public.admin_list_bundle_assets(pg_temp.test_id(10)) a), 'the listing includes storage_path, ordered by item position');
select pg_temp.tap((select not bool_or(a.item_id=pg_temp.test_id(22)) from public.admin_list_bundle_assets(pg_temp.test_id(10)) a),
  'assets of other bundles are not listed');
select pg_temp.tap((select count(*)=0 from public.admin_list_bundle_assets(pg_temp.test_id(99))), 'an unknown bundle yields an empty list');
select pg_temp.tap(pg_temp.raises($q$select storage_path from public.item_assets$q$,'42501'),
  'even a verified admin cannot select storage_path directly');

-- B3: admin_delete_item_asset ----------------------------------------------------------------
set local role anon;
select pg_temp.tap(pg_temp.raises($q$select public.admin_delete_item_asset(pg_temp.test_id(30))$q$,'42501'),
  'anonymous visitors cannot delete an asset');
set local role authenticated;
select pg_temp.session_for(1,'aal1');
select pg_temp.tap(pg_temp.raises($q$select public.admin_delete_item_asset(pg_temp.test_id(30))$q$,'42501','administrator'),
  'a student cannot delete an asset');
select pg_temp.session_for(1,'aal2');
select pg_temp.tap(pg_temp.raises($q$select public.admin_delete_item_asset(pg_temp.test_id(30))$q$,'42501','administrator'),
  'a student with an AAL2 session still cannot delete an asset');
select pg_temp.session_for(2,'aal1');
select pg_temp.tap(pg_temp.raises($q$select public.admin_delete_item_asset(pg_temp.test_id(30))$q$,'42501','administrator'),
  'an admin at AAL1 cannot delete an asset');
reset role;
select pg_temp.tap((select count(*)=3 from public.item_assets where id in (pg_temp.test_id(30),pg_temp.test_id(31),pg_temp.test_id(32))),
  'every refused attempt left all asset rows in place');

insert into public.access_log(user_id,asset_id) values (pg_temp.test_id(1),pg_temp.test_id(31));
set local role authenticated;
select pg_temp.session_for(2,'aal2');
select pg_temp.tap(public.admin_delete_item_asset(pg_temp.test_id(32))='admin-content/extra.pdf',
  'a verified admin deletes an asset and receives its storage path');
select pg_temp.tap(pg_temp.raises($q$select public.admin_delete_item_asset(pg_temp.test_id(32))$q$,'P0002','Asset not found'),
  'deleting the same asset again reports that it is gone');
select pg_temp.tap(public.admin_delete_item_asset(pg_temp.test_id(31))='admin-content/clip.mp4',
  'an asset that has been viewed can still be deleted');
reset role;
select pg_temp.tap((select count(*)=1 from public.item_assets where id in (pg_temp.test_id(30),pg_temp.test_id(31),pg_temp.test_id(32))),
  'only the untouched asset remains');
select pg_temp.tap(exists(select 1 from public.access_log where user_id=pg_temp.test_id(1) and asset_id is null),
  'the access history survives with the asset link cleared');
select pg_temp.tap((select count(*)=3 from storage.objects where bucket_id='content' and name like 'admin-content/%'),
  'the RPC leaves the Storage objects for the client to remove');
set local role authenticated;
select pg_temp.session_for(2,'aal2');
select pg_temp.tap((select count(*)=1 from public.admin_list_bundle_assets(pg_temp.test_id(10))), 'the listing no longer shows the deleted asset');

reset role;
select '1..' || current_setting('elitemed_test.number') as plan;
rollback;
