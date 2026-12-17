-- Run with "supabase test db" against a disposable local database after db reset.
-- All fixture rows and notification events belong to this rolled-back transaction.
begin;
set local storage.allow_delete_query = 'true';

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('8e4f7360-a032-465f-8800-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.proof_path(student int, order_number int, filename text) returns text
language sql immutable as $$
  select pg_temp.test_id(student)::text || '/' || pg_temp.test_id(order_number)::text || '/' || filename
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
-- A refused write can be a privilege error or a row filtered by RLS.
create function pg_temp.blocked(statement text, allowed_states text[] default array['42501'])
returns boolean language plpgsql as $$
declare rows_seen int;
begin
  execute statement;
  get diagnostics rows_seen = row_count;
  return rows_seen = 0;
exception when others then
  if sqlstate = any(allowed_states) then return true; end if;
  raise;
end;
$$;
create function pg_temp.archive_count() returns int language sql as $$
  select count(*)::int from (
    select archive_id from public.archive_orders where archive_id=-7914101 union all
    select archive_id from public.archive_logs where archive_id=-7914101 union all
    select archive_id from public.archive_review where archive_id=-7914101 union all
    select archive_id from public.archive_resources where archive_id=-7914101
  ) fixtures
$$;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
  (pg_temp.test_id(1),'access-a@example.invalid',now(),'{}'),
  (pg_temp.test_id(2),'access-b@example.invalid',now(),'{}'),
  (pg_temp.test_id(3),'access-admin@example.invalid',now(),'{}');
update public.profiles set role='admin' where id=pg_temp.test_id(3);
insert into public.bundles(id,slug,title,price,is_published,archived_at) values
  (pg_temp.test_id(10),'rls-fixture-published','Published',100,true,null),
  (pg_temp.test_id(11),'rls-fixture-draft','Draft',100,false,null),
  (pg_temp.test_id(12),'rls-fixture-archived','Archived',100,true,now());
insert into public.bundle_items(id,bundle_id,title,kind,media_type,is_published) values
  (pg_temp.test_id(20),pg_temp.test_id(10),'Lecture','course','pdf',true),
  (pg_temp.test_id(21),pg_temp.test_id(10),'Unpublished TD','td','pdf',false),
  (pg_temp.test_id(22),pg_temp.test_id(11),'Draft bundle lesson','course','pdf',true);
insert into storage.objects(bucket_id,name,metadata) values
  ('content','rls-fixture/lecture.pdf','{"mimetype":"application/pdf"}'),
  ('covers','rls-fixture/cover.png','{"mimetype":"image/png"}');
insert into public.item_assets(id,item_id,storage_path,mime_type) values
  (pg_temp.test_id(30),pg_temp.test_id(20),'rls-fixture/lecture.pdf','application/pdf');
insert into public.orders(id,user_id,payment_method) values
  (pg_temp.test_id(40),pg_temp.test_id(1),'ccp'),(pg_temp.test_id(41),pg_temp.test_id(2),'cash');
insert into public.order_items(order_id,bundle_id) values
  (pg_temp.test_id(40),pg_temp.test_id(10)),(pg_temp.test_id(41),pg_temp.test_id(10));
insert into public.archive_orders(archive_id) overriding system value values(-7914101);
insert into public.archive_logs(archive_id) overriding system value values(-7914101);
insert into public.archive_review(archive_id) overriding system value values(-7914101);
insert into public.archive_resources(archive_id,resource_id) overriding system value values(-7914101,-7914101);

select pg_temp.tap(not exists (
  select 1 from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','p')
    and not c.relrowsecurity and not exists(select 1 from pg_depend d where d.classid='pg_class'::regclass
      and d.objid=c.oid and d.deptype='e')
), 'RLS is enabled on every application table');

set local role anon;
select pg_temp.tap((select array_agg(id) = array[pg_temp.test_id(10)] from public.catalogue
  where id in (pg_temp.test_id(10),pg_temp.test_id(11),pg_temp.test_id(12))), 'anonymous catalogue includes only published, unarchived bundles');
select pg_temp.tap(not exists(select 1 from information_schema.columns where table_schema='public'
  and table_name='catalogue' and column_name ~ '(path|url)' and column_name <> 'cover_path'),
  'catalogue projection has no original or proof paths (cover_path is a public bucket path)');
select pg_temp.tap((select array_agg(id) = array[pg_temp.test_id(20)] from public.bundle_items
  where id in (pg_temp.test_id(20),pg_temp.test_id(21),pg_temp.test_id(22))), 'anonymous readers see only published items inside a published bundle');
select pg_temp.tap(pg_temp.blocked('select id from public.item_assets where id=pg_temp.test_id(30)'), 'anonymous visitors cannot read asset metadata');
select pg_temp.tap(not exists(select 1 from storage.objects where bucket_id='content' and name='rls-fixture/lecture.pdf')
  and exists(select 1 from storage.objects where bucket_id='covers' and name='rls-fixture/cover.png'), 'covers are public and paid originals are private');

set local role authenticated;
select pg_temp.session_for(1,'aal1');
select pg_temp.tap((select role='student' and status='active' from public.profiles where id=auth.uid()), 'signup trigger supplies active student defaults');
select pg_temp.tap(not exists(select 1 from public.profiles where id=pg_temp.test_id(2)), 'student A cannot inspect student B profile');
select pg_temp.tap(pg_temp.blocked($q$update public.profiles set role='admin' where id=auth.uid()$q$), 'student cannot change own role');
select pg_temp.tap(pg_temp.blocked($q$update public.profiles set status='suspended' where id=auth.uid()$q$), 'student cannot change own account status');
update public.profiles set full_name='Fixture A' where id=auth.uid();
select pg_temp.tap((select full_name='Fixture A' from public.profiles where id=auth.uid()), 'student can edit own contact profile');
select pg_temp.tap((select array_agg(id)=array[pg_temp.test_id(40)] from public.orders where id in (pg_temp.test_id(40),pg_temp.test_id(41))),
  'student A sees only their order header');
select pg_temp.tap((select array_agg(order_id)=array[pg_temp.test_id(40)] from public.order_items where order_id in (pg_temp.test_id(40),pg_temp.test_id(41))),
  'student A sees only their order line');
select pg_temp.tap(not exists(select id from public.item_assets where id=pg_temp.test_id(30))
  and not public.has_bundle_access(pg_temp.test_id(10)), 'pending checkout does not grant item access');
select pg_temp.tap(pg_temp.blocked('select * from public.issue_asset_ticket(pg_temp.test_id(30))'), 'student without entitlement cannot obtain a delivery ticket');
select pg_temp.tap(pg_temp.archive_count()=0, 'students cannot read any archive table');
select pg_temp.tap(pg_temp.blocked($q$insert into storage.objects(bucket_id,name) values ('proofs',pg_temp.proof_path(2,41,'wrong.png'))$q$),
  'student cannot upload a proof into another order');
insert into storage.objects(bucket_id,name,metadata) values
  ('proofs',pg_temp.proof_path(1,40,'receipt.png'),'{"mimetype":"image/png"}'),
  ('proofs',pg_temp.proof_path(1,40,'unused.png'),'{"mimetype":"image/png"}');
select pg_temp.tap(exists(select 1 from storage.objects where bucket_id='proofs' and name=pg_temp.proof_path(1,40,'receipt.png')),
  'student can upload and read a proof for their open order');
select pg_temp.tap((public.attach_proof(pg_temp.test_id(40),'upload',pg_temp.proof_path(1,40,'receipt.png'))->>'status')='submitted',
  'attaching own existing upload submits the order');
select pg_temp.tap(pg_temp.blocked($q$delete from storage.objects where bucket_id='proofs' and name=pg_temp.proof_path(1,40,'receipt.png')$q$),
  'an attached proof cannot be deleted by its owner');
delete from storage.objects where bucket_id='proofs' and name=pg_temp.proof_path(1,40,'unused.png');
select pg_temp.tap(not exists(select 1 from storage.objects where bucket_id='proofs' and name=pg_temp.proof_path(1,40,'unused.png')),
  'owner can delete an orphaned proof');

select pg_temp.session_for(2,'aal1');
select pg_temp.tap((select array_agg(id)=array[pg_temp.test_id(41)] from public.orders where id in (pg_temp.test_id(40),pg_temp.test_id(41)))
  and (select array_agg(order_id)=array[pg_temp.test_id(41)] from public.order_items where order_id in (pg_temp.test_id(40),pg_temp.test_id(41))),
  'student B sees their own header and line');
select pg_temp.tap(not exists(select 1 from storage.objects where bucket_id='proofs' and name=pg_temp.proof_path(1,40,'receipt.png')),
  'student B cannot read student A proof');
select pg_temp.tap(pg_temp.blocked($q$select public.attach_proof(pg_temp.test_id(40),'whatsapp')$q$,array['42501','P0002']),
  'student B cannot change proof on student A order');

select pg_temp.session_for(3,'aal1');
select pg_temp.tap(not public.is_admin() and pg_temp.archive_count()=0
  and not exists(select 1 from public.orders where id in (pg_temp.test_id(40),pg_temp.test_id(41))),
  'admin at AAL1 cannot read archives or student orders');
select pg_temp.tap(pg_temp.blocked($q$select public.admin_review_order(pg_temp.test_id(40),'approved','Fixture')$q$),
  'admin at AAL1 cannot review a payment');
select pg_temp.session_for(3,'aal2');
select pg_temp.tap(public.is_admin() and pg_temp.archive_count()=4, 'verified admin can read all four archive tables');
select pg_temp.tap((select count(*)=2 from public.orders where id in (pg_temp.test_id(40),pg_temp.test_id(41)))
  and (select count(*)=2 from public.order_items where order_id in (pg_temp.test_id(40),pg_temp.test_id(41))),
  'verified admin can read student orders and lines');
select pg_temp.tap(exists(select 1 from storage.objects where bucket_id='proofs' and name=pg_temp.proof_path(1,40,'receipt.png'))
  and exists(select 1 from storage.objects where bucket_id='content' and name='rls-fixture/lecture.pdf'),
  'verified admin can inspect the uploaded proof and private PDF');
select pg_temp.tap((public.admin_review_order(pg_temp.test_id(40),'approved','Verified fixture payment')->>'status')='approved',
  'verified admin can approve the submitted order');
select pg_temp.tap(pg_temp.blocked('delete from public.archive_resources where archive_id=-7914101'),
  'admin archive access is read-only');

select pg_temp.session_for(1,'aal1');
select pg_temp.tap(public.has_bundle_access(pg_temp.test_id(10)) and exists(select id from public.item_assets where id=pg_temp.test_id(30)),
  'approval grants purchaser access to the asset metadata');
select pg_temp.tap(pg_temp.blocked('select storage_path from public.item_assets where id=pg_temp.test_id(30)')
  and not exists(select 1 from storage.objects where bucket_id='content' and name='rls-fixture/lecture.pdf'),
  'even entitled students cannot select the raw PDF path or original object');
select pg_temp.tap((select count(*)=1 from public.issue_asset_ticket(pg_temp.test_id(30))),
  'entitled student can request a watermarked delivery link');
select pg_temp.session_for(2,'aal1');
select pg_temp.tap(not public.has_bundle_access(pg_temp.test_id(10)) and not exists(select id from public.item_assets where id=pg_temp.test_id(30)),
  'approval grants no access to the other student');

reset role;
select '1..' || current_setting('elitemed_test.number') as plan;
rollback;
