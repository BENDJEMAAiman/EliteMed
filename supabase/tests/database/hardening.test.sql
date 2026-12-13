-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers the hardening migration (A2 ticket lifetime, A3 realtime, A4 reviewer privacy)
-- and the admin content migration (B1 cover_path, B4 asset consistency, B5 bundle triggers).
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('9f3b0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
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
  (pg_temp.test_id(1),'hardening-entitled@example.invalid',now(),'{}'),
  (pg_temp.test_id(2),'hardening-other@example.invalid',now(),'{}');
insert into public.bundles(id,slug,title,price,is_published,cover_path) values
  (pg_temp.test_id(10),'hardening-published','Published',100,true,'hardening/cover.png');
insert into public.bundle_items(id,bundle_id,title,kind,media_type,is_published) values
  (pg_temp.test_id(20),pg_temp.test_id(10),'Lesson video','course','video',true);
insert into storage.objects(bucket_id,name,metadata) values
  ('content','hardening/clip.mp4','{"mimetype":"video/mp4"}'),
  ('content','hardening/other.pdf','{"mimetype":"application/pdf"}');
insert into public.item_assets(id,item_id,storage_path,mime_type) values
  (pg_temp.test_id(30),pg_temp.test_id(20),'hardening/clip.mp4','video/mp4');
insert into public.entitlements(user_id,bundle_id,expires_at) values
  (pg_temp.test_id(1),pg_temp.test_id(10),now()+interval '30 days');
insert into public.review(user_id,item_id,rating,comment) values
  (pg_temp.test_id(1),pg_temp.test_id(20),5,'Very clear');

-- A2: a ticket survives its first opening --------------------------------------------------------
set local role authenticated;
select pg_temp.session_for(1,'aal1');
select set_config('elitemed_test.ticket',(select ticket from public.issue_asset_ticket(pg_temp.test_id(30))),true);
reset role;
select pg_temp.tap((select opened_at is null and valid_until<=clock_timestamp()+interval '61 seconds'
  from elitemed_private.asset_tickets where user_id=pg_temp.test_id(1) and asset_id=pg_temp.test_id(30)),
  'a new ticket must be opened within about 60 seconds');
set local role service_role;
select pg_temp.tap((select count(*)=1 from public.open_asset_ticket(current_setting('elitemed_test.ticket'))), 'the worker opens a valid ticket');
reset role;
select pg_temp.tap((select opened_at is not null and valid_until-opened_at>=interval '3 hours'
  from elitemed_private.asset_tickets where user_id=pg_temp.test_id(1) and asset_id=pg_temp.test_id(30)),
  'the first opening extends the ticket by several hours so media can seek');
set local role service_role;
select pg_temp.tap((select count(*)=1 from public.open_asset_ticket(current_setting('elitemed_test.ticket'))), 'later range requests reuse the ticket');
reset role;
select pg_temp.tap((select count(*)=1 from public.access_log where user_id=pg_temp.test_id(1) and asset_id=pg_temp.test_id(30)),
  'repeated requests count as one logged opening');
insert into elitemed_private.asset_tickets(token_hash,user_id,asset_id,admin_session,valid_until)
  values (sha256(convert_to(repeat('f',64),'UTF8')),pg_temp.test_id(1),pg_temp.test_id(30),false,now()-interval '1 second');
set local role service_role;
select pg_temp.tap((select count(*)=0 from public.open_asset_ticket(repeat('f',64))), 'a ticket that was never opened in time stays expired');
reset role;
update public.entitlements set revoked_at=now() where user_id=pg_temp.test_id(1) and bundle_id=pg_temp.test_id(10);
set local role service_role;
select pg_temp.tap((select count(*)=0 from public.open_asset_ticket(current_setting('elitemed_test.ticket'))),
  'the entitlement is re-checked on every request, even for an opened ticket');
reset role;
update public.entitlements set revoked_at=null where user_id=pg_temp.test_id(1) and bundle_id=pg_temp.test_id(10);

-- A3: realtime publication -----------------------------------------------------------------------------
select pg_temp.tap(not exists(select 1 from pg_publication where pubname='supabase_realtime')
  or exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='entitlements'),
  'entitlements are published to Realtime');

-- A4: reviewer identity ----------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.session_for(2,'aal1');
select pg_temp.tap((select count(*)=1 and bool_and(rating=5 and comment='Very clear') from public.review where item_id=pg_temp.test_id(20)),
  'another student can still read the rating and comment');
select pg_temp.tap(pg_temp.raises($q$select user_id from public.review$q$,'42501'), 'another student cannot select the reviewer user_id');
select pg_temp.tap(pg_temp.raises($q$select * from public.review$q$,'42501'), 'select * on review is refused because it would expose user_id');
set local role anon;
select pg_temp.tap(pg_temp.raises($q$select user_id from public.review$q$,'42501'), 'visitors cannot select the reviewer user_id');
select pg_temp.tap((select count(*)=1 from public.review where item_id=pg_temp.test_id(20)), 'visitors can still read published reviews');
set local role authenticated;
select pg_temp.session_for(1,'aal1');
update public.review set rating=4 where item_id=pg_temp.test_id(20);
select pg_temp.tap((select rating=4 from public.review where item_id=pg_temp.test_id(20)), 'the author can still edit their review by item');
select pg_temp.session_for(2,'aal1');
update public.review set rating=1 where item_id=pg_temp.test_id(20);
reset role;
select pg_temp.tap((select rating=4 from public.review where user_id=pg_temp.test_id(1) and item_id=pg_temp.test_id(20)),
  'another student cannot change the review');

-- B1: cover_path in the catalogue -----------------------------------------------------------------------
set local role anon;
select pg_temp.tap((select cover_path='hardening/cover.png' from public.catalogue where id=pg_temp.test_id(10)),
  'visitors receive cover_path through the catalogue view');
reset role;

-- B4: asset consistency ---------------------------------------------------------------------------------
select pg_temp.tap(pg_temp.raises($q$insert into public.item_assets(item_id,storage_path,mime_type)
  values (pg_temp.test_id(20),'hardening/missing.mp4','video/mp4')$q$,'22023','Upload the file'),
  'an asset must point to an existing object in the content bucket');
select pg_temp.tap(pg_temp.raises($q$insert into public.item_assets(item_id,storage_path,mime_type)
  values (pg_temp.test_id(20),'hardening/other.pdf','video/mp4')$q$,'22023','stored object'),
  'the asset MIME type must match the stored object');
select pg_temp.tap(pg_temp.raises($q$insert into public.item_assets(item_id,storage_path,mime_type)
  values (pg_temp.test_id(20),'hardening/other.pdf','application/pdf')$q$,'22023','item media type'),
  'the MIME type must fit the item media type');
select pg_temp.tap(pg_temp.raises($q$update public.item_assets set mime_type='application/pdf' where id=pg_temp.test_id(30)$q$,'22023'),
  'editing an asset cannot make it inconsistent');
select pg_temp.tap(pg_temp.raises($q$update public.bundle_items set media_type='pdf' where id=pg_temp.test_id(20)$q$,'22023','new media type'),
  'changing an item media type cannot strand its assets');
insert into public.bundle_items(id,bundle_id,title,kind,media_type) values
  (pg_temp.test_id(21),pg_temp.test_id(10),'Handout','td','pdf');
select pg_temp.tap(not pg_temp.raises($q$insert into public.item_assets(item_id,storage_path,mime_type)
  values (pg_temp.test_id(21),'hardening/other.pdf','application/pdf')$q$,'22023'),
  'a consistent asset is accepted');

-- B5: bundle triggers -----------------------------------------------------------------------------------------
insert into public.bundles(id,slug,title,price,updated_at) values
  (pg_temp.test_id(11),'hardening-draft','Draft',50,timestamptz '2000-01-01');
update public.bundles set title='Draft renamed' where id=pg_temp.test_id(11);
select pg_temp.tap((select updated_at>=now() from public.bundles where id=pg_temp.test_id(11)), 'updated_at is maintained by the database');
update public.bundles set title='Draft renamed twice', updated_at=timestamptz '1999-01-01' where id=pg_temp.test_id(11);
select pg_temp.tap((select updated_at>=now() from public.bundles where id=pg_temp.test_id(11)), 'a client-supplied updated_at is overwritten');
select pg_temp.tap(pg_temp.raises($q$update public.bundles set is_published=true where id=pg_temp.test_id(11)$q$,'23514','at least one item'),
  'a bundle with no items cannot be published');
insert into public.bundle_items(id,bundle_id,title,kind,media_type,is_published) values
  (pg_temp.test_id(22),pg_temp.test_id(11),'Hidden lesson','course','pdf',false);
select pg_temp.tap(pg_temp.raises($q$update public.bundles set is_published=true where id=pg_temp.test_id(11)$q$,'23514','at least one item'),
  'a bundle whose items are all unpublished cannot be published');
update public.bundle_items set is_published=true where id=pg_temp.test_id(22);
update public.bundles set is_published=true where id=pg_temp.test_id(11);
select pg_temp.tap((select is_published from public.bundles where id=pg_temp.test_id(11)), 'a bundle with a published item can be published');
select pg_temp.tap(not pg_temp.raises($q$update public.bundles set price=60 where id=pg_temp.test_id(10)$q$,'23514'),
  'edits to an already published bundle are not blocked');

select '1..' || current_setting('elitemed_test.number') as plan;
rollback;
