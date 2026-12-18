-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers 20261218000300_design_features.sql: free preview (D1), study progress (D2), public stats (D3).
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('d5e10000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.as_user(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.test_id(n),
    'role','authenticated','aud','authenticated','aal','aal1')::text, true);
end;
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
grant execute on function pg_temp.test_id(int), pg_temp.as_user(int), pg_temp.tap(boolean,text),
  pg_temp.raises(text,text) to authenticated, anon;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
  (pg_temp.test_id(1),'dz-student@example.invalid',now(),'{"full_name":"Amina Benali"}'),
  (pg_temp.test_id(2),'dz-visitor@example.invalid',now(),'{"full_name":"Karim M"}');
insert into public.bundles(id,slug,title,price,is_published) values
  (pg_temp.test_id(10),'dz-course','Design course',100,false),
  (pg_temp.test_id(11),'dz-hidden','Hidden course',100,false);
insert into public.bundle_items(id,bundle_id,title,kind,media_type,is_published,is_preview,position) values
  (pg_temp.test_id(20),pg_temp.test_id(10),'Free chapter','course','pdf',true,true,0),
  (pg_temp.test_id(21),pg_temp.test_id(10),'Paid chapter','course','pdf',true,false,1),
  (pg_temp.test_id(22),pg_temp.test_id(10),'Draft preview','course','pdf',false,true,2),
  (pg_temp.test_id(23),pg_temp.test_id(11),'Preview of a hidden course','course','pdf',true,true,0);
update public.bundles set is_published=true where id=pg_temp.test_id(10);
insert into storage.objects(bucket_id,name,metadata) values
  ('content','dz/free.pdf','{"mimetype":"application/pdf"}'),
  ('content','dz/paid.pdf','{"mimetype":"application/pdf"}'),
  ('content','dz/draft.pdf','{"mimetype":"application/pdf"}'),
  ('content','dz/hidden.pdf','{"mimetype":"application/pdf"}');
insert into public.item_assets(id,item_id,storage_path,mime_type) values
  (pg_temp.test_id(30),pg_temp.test_id(20),'dz/free.pdf','application/pdf'),
  (pg_temp.test_id(31),pg_temp.test_id(21),'dz/paid.pdf','application/pdf'),
  (pg_temp.test_id(32),pg_temp.test_id(22),'dz/draft.pdf','application/pdf'),
  (pg_temp.test_id(33),pg_temp.test_id(23),'dz/hidden.pdf','application/pdf');
insert into public.entitlements(user_id,bundle_id,expires_at) values
  (pg_temp.test_id(1),pg_temp.test_id(10),now()+interval '30 days');

-- D1 free preview ------------------------------------------------------------------------------------------
set local role anon;
select pg_temp.tap((select count(*)=1 and bool_and(asset_id=pg_temp.test_id(30)) from public.course_preview_assets(pg_temp.test_id(10))),
  'visitors see only the published preview file of a published course');
select pg_temp.tap((select count(*)=0 from public.course_preview_assets(pg_temp.test_id(11))),
  'a preview item of an unpublished course is not listed');
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(30))$q$),
  'a visitor who is not signed in cannot open a preview');

set local role authenticated;
select pg_temp.as_user(2);
select set_config('elitemed_test.preview',(select ticket from public.issue_asset_ticket(pg_temp.test_id(30))),true);
select pg_temp.tap(length(current_setting('elitemed_test.preview'))=64, 'a signed-in account without access opens the preview');
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(31))$q$,'42501'),
  'the same account cannot open a paid chapter');
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(32))$q$,'42501'),
  'an unpublished preview item stays closed');
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(33))$q$,'42501'),
  'a preview in an unpublished course stays closed');
select pg_temp.tap((select count(*)=1 from public.item_assets where item_id=pg_temp.test_id(20))
  and (select count(*)=0 from public.item_assets where item_id=pg_temp.test_id(21)),
  'file metadata is visible for preview items only');

set local role service_role;
select pg_temp.tap((select count(*)=1 from public.open_asset_ticket(current_setting('elitemed_test.preview'))),
  'the delivery function serves the preview ticket');
reset role;
select pg_temp.tap((select count(*)=1 from public.access_log where user_id=pg_temp.test_id(2)),
  'opening a preview is logged like any file');

update public.bundle_items set is_preview=false where id=pg_temp.test_id(20);
set local role authenticated;
select pg_temp.as_user(2);
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(30))$q$,'42501'),
  'removing the preview flag closes the file again');
reset role;
update public.bundle_items set is_preview=true where id=pg_temp.test_id(20);

-- D2 progress ----------------------------------------------------------------------------------------------
insert into public.access_log(user_id,asset_id,created_at) values
  (pg_temp.test_id(1),pg_temp.test_id(30),now()-interval '2 days'),
  (pg_temp.test_id(1),pg_temp.test_id(31),now()-interval '1 hour'),
  (pg_temp.test_id(1),pg_temp.test_id(31),now()-interval '3 hours');
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap((select items_total=2 and items_opened=2 from public.my_course_progress() where bundle_id=pg_temp.test_id(10)),
  'progress counts published items with a file, each opened item once');
select pg_temp.tap((select last_asset_id=pg_temp.test_id(31) and last_item_title='Paid chapter' from public.my_course_progress()),
  'the last file opened is the most recent one');
select pg_temp.as_user(2);
select pg_temp.tap((select count(*)=0 from public.my_course_progress()),
  'an account without access has no progress rows, even after opening a preview');
reset role;
update public.entitlements set revoked_at=now() where user_id=pg_temp.test_id(1);
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap((select count(*)=0 from public.my_course_progress()), 'a revoked course leaves the progress list');
reset role;

-- D3 public stats ------------------------------------------------------------------------------------------
set local role anon;
select pg_temp.tap((select courses>=1 and students>=2 from public.public_stats()), 'visitors read the public figures');
reset role;
insert into auth.users(id,email,email_confirmed_at)
  select ('d5e10000-0000-4000-8001-' || lpad(g::text,12,'0'))::uuid, 'dz-bulk-' || g || '@example.invalid', now()
  from generate_series(1,60) g;
set local role anon;
select pg_temp.tap((select students % 10 = 0 from public.public_stats()), 'student counts above 50 are rounded down to tens');
reset role;

rollback;
