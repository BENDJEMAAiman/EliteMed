-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers 20261218000100_web_security.sql: session limit (W1), opening rate limit (W2),
-- document ticket life (W3), sharing signals (W4), contact validation (W5), invite cap (W6).
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('9f3c0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.session_for(n int, assurance text, sid uuid default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_strip_nulls(jsonb_build_object('sub',pg_temp.test_id(n),
    'role','authenticated','aud','authenticated','aal',assurance,'session_id',sid))::text, true);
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
  (pg_temp.test_id(1),'web-student@example.invalid',now(),'{"full_name":"  Amina   Benali  ","phone":"0555 12-34-56"}'),
  (pg_temp.test_id(2),'web-admin@example.invalid',now(),'{}'),
  (pg_temp.test_id(3),'web-hostile@example.invalid',now(),jsonb_build_object('full_name',repeat('x',5000),'phone','<script>'));
update public.profiles set role='admin' where id=pg_temp.test_id(2);
insert into auth.sessions(id,user_id,created_at,ip) values
  (pg_temp.test_id(101),pg_temp.test_id(1),now()-interval '3 days','10.0.0.1'),
  (pg_temp.test_id(102),pg_temp.test_id(1),now()-interval '2 days','10.0.0.2'),
  (pg_temp.test_id(103),pg_temp.test_id(1),now()-interval '1 day','10.0.0.3');
insert into public.bundles(id,slug,title,price,is_published) values (pg_temp.test_id(10),'web-sec','Web security',100,false);
insert into public.bundle_items(id,bundle_id,title,kind,media_type,is_published) values
  (pg_temp.test_id(20),pg_temp.test_id(10),'Handout','course','pdf',true),
  (pg_temp.test_id(21),pg_temp.test_id(10),'Clip','course','video',true);
update public.bundles set is_published=true where id=pg_temp.test_id(10);
insert into storage.objects(bucket_id,name,metadata) values
  ('content','web-sec/handout.pdf','{"mimetype":"application/pdf"}'),
  ('content','web-sec/clip.mp4','{"mimetype":"video/mp4"}');
insert into public.item_assets(id,item_id,storage_path,mime_type) values
  (pg_temp.test_id(30),pg_temp.test_id(20),'web-sec/handout.pdf','application/pdf'),
  (pg_temp.test_id(31),pg_temp.test_id(21),'web-sec/clip.mp4','video/mp4');
insert into public.entitlements(user_id,bundle_id,expires_at) values
  (pg_temp.test_id(1),pg_temp.test_id(10),now()+interval '30 days');

-- W5: signup metadata is cleaned --------------------------------------------------------------------------
select pg_temp.tap((select full_name='Amina Benali' and phone='0555123456' from public.profiles where id=pg_temp.test_id(1)),
  'signup name and phone are trimmed and normalised');
select pg_temp.tap((select char_length(full_name)=150 and phone is null from public.profiles where id=pg_temp.test_id(3)),
  'oversized or invalid signup metadata cannot block account creation');

-- W1: only the most recent sessions open paid files -------------------------------------------------------
set local role authenticated;
select pg_temp.session_for(1,'aal1',pg_temp.test_id(103));
select pg_temp.tap((select count(*)=1 from public.issue_asset_ticket(pg_temp.test_id(30))), 'the newest session opens a file');
select pg_temp.session_for(1,'aal1',pg_temp.test_id(102));
select pg_temp.tap((select count(*)=1 from public.issue_asset_ticket(pg_temp.test_id(30))), 'the second newest session is within the default limit of 2');
select pg_temp.session_for(1,'aal1',pg_temp.test_id(101));
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(30))$q$,'P0001','session_limit'),
  'an older third session is refused with session_limit');
select pg_temp.session_for(1,'aal1',pg_temp.test_id(199));
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(30))$q$,'P0001','session_limit'),
  'a revoked (deleted) session is refused at once');
reset role;
delete from auth.sessions where id in (pg_temp.test_id(102),pg_temp.test_id(103));
set local role authenticated;
select pg_temp.session_for(1,'aal1',pg_temp.test_id(101));
select pg_temp.tap((select count(*)=1 from public.issue_asset_ticket(pg_temp.test_id(30))),
  'after signing out the other devices the remaining session works again');
reset role;
update public.app_settings set value='0' where key='max_active_sessions';
insert into auth.sessions(id,user_id,created_at) values
  (pg_temp.test_id(104),pg_temp.test_id(1),now()),(pg_temp.test_id(105),pg_temp.test_id(1),now());
set local role authenticated;
select pg_temp.session_for(1,'aal1',pg_temp.test_id(101));
select pg_temp.tap((select count(*)=1 from public.issue_asset_ticket(pg_temp.test_id(30))), 'max_active_sessions = 0 disables the limit');
reset role;
update public.app_settings set value='2' where key='max_active_sessions';

-- W3: document tickets die quickly after opening, media keep their seek window ----------------------------
set local role authenticated;
select pg_temp.session_for(1,'aal1');
select set_config('elitemed_test.pdf',(select ticket from public.issue_asset_ticket(pg_temp.test_id(30))),true);
select set_config('elitemed_test.video',(select ticket from public.issue_asset_ticket(pg_temp.test_id(31))),true);
set local role service_role;
select count(*) from public.open_asset_ticket(current_setting('elitemed_test.pdf'));
select count(*) from public.open_asset_ticket(current_setting('elitemed_test.video'));
reset role;
select pg_temp.tap((select valid_until-opened_at<=interval '10 minutes' from elitemed_private.asset_tickets
  where token_hash=sha256(convert_to(current_setting('elitemed_test.pdf'),'UTF8'))), 'an opened PDF ticket lasts at most 10 minutes');
select pg_temp.tap((select valid_until-opened_at>=interval '3 hours' from elitemed_private.asset_tickets
  where token_hash=sha256(convert_to(current_setting('elitemed_test.video'),'UTF8'))), 'an opened video ticket keeps several hours for seeking');

-- W2: opening rate limit -----------------------------------------------------------------------------------
update public.app_settings set value='3' where key='max_asset_opens_per_hour';
insert into public.access_log(user_id,asset_id) select pg_temp.test_id(1),pg_temp.test_id(30) from generate_series(1,3);
set local role authenticated;
select pg_temp.session_for(1,'aal1');
select pg_temp.tap(pg_temp.raises($q$select * from public.issue_asset_ticket(pg_temp.test_id(30))$q$,'P0001','rate_limited'),
  'too many openings in an hour are refused with rate_limited');
select pg_temp.session_for(2,'aal2');
select pg_temp.tap((select count(*)=1 from public.issue_asset_ticket(pg_temp.test_id(30))), 'administrators are not rate limited');
reset role;
update public.app_settings set value='120' where key='max_asset_opens_per_hour';

-- W4: sharing signals are admin only -------------------------------------------------------------------------
set local role authenticated;
select pg_temp.session_for(1,'aal1');
select pg_temp.tap(pg_temp.raises($q$select * from public.admin_sharing_signals()$q$,'42501'), 'students cannot read sharing signals');
select pg_temp.session_for(2,'aal2');
select pg_temp.tap((select count(*)=1 and bool_and(live_sessions=3) from public.admin_sharing_signals() where user_id=pg_temp.test_id(1)),
  'an admin sees the student with more live sessions than allowed');

-- W5: orders and profile edits -----------------------------------------------------------------------------
select pg_temp.session_for(1,'aal1');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(10)],'ccp','A','0555123456')$q$,'22023','student name'),
  'a one-letter student name is refused');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(10)],'ccp','Amina Benali','call me')$q$,'22023','phone'),
  'an invalid phone number is refused');
select pg_temp.tap((select (public.create_order(array[pg_temp.test_id(10)],'ccp','  Amina  Benali ','+213 555 12 34 56')->>'student_phone')='+213555123456'),
  'a valid order stores the normalised contact');
select pg_temp.tap((select student_name='Amina Benali' from public.orders where user_id=pg_temp.test_id(1)), 'the order name is trimmed');
select pg_temp.tap(pg_temp.raises($q$update public.profiles set phone='abc' where id=pg_temp.test_id(1)$q$,'22023','phone'),
  'a profile phone must be a phone number');
update public.profiles set phone='07 70 11 22 33' where id=pg_temp.test_id(1);
select pg_temp.tap((select phone='0770112233' from public.profiles where id=pg_temp.test_id(1)), 'a profile phone is normalised');
select pg_temp.tap(pg_temp.raises($q$update public.profiles set full_name=repeat('y',151) where id=pg_temp.test_id(1)$q$,'22023'),
  'a profile name cannot exceed 150 characters');

-- W6: invite lifetime ---------------------------------------------------------------------------------------
select pg_temp.session_for(2,'aal2');
select pg_temp.tap(pg_temp.raises($q$select public.admin_create_invite(1000)$q$,'22023'), 'an invite cannot last more than 7 days');
select pg_temp.tap((select length(public.admin_create_invite(168))=64), 'a 7-day invite is accepted');
reset role;

rollback;
