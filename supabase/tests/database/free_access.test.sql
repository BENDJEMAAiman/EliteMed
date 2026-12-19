-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers 20261219000200_free_access.sql: free periods (F1-F4) and bundle-only access time (F5).
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('f4ee0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.as_user(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.test_id(n),
    'role','authenticated','aud','authenticated','aal',case when n = 3 then 'aal2' else 'aal1' end)::text, true);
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
  (pg_temp.test_id(1),'free-one@example.invalid',now(),'{"full_name":"Free One"}'),
  (pg_temp.test_id(2),'free-two@example.invalid',now(),'{"full_name":"Free Two"}'),
  (pg_temp.test_id(3),'free-admin@example.invalid',now(),'{}');
update public.profiles set role='admin' where id=pg_temp.test_id(3);
update public.profiles set status='suspended' where id=pg_temp.test_id(2);
insert into public.bundles(id,slug,title,price,access_days,is_published,free_from,free_until) values
  (pg_temp.test_id(10),'free-now','Free now',100,90,true,now()-interval '1 day',now()+interval '7 days'),
  (pg_temp.test_id(11),'free-later','Free later',100,90,true,now()+interval '1 day',now()+interval '7 days'),
  (pg_temp.test_id(12),'paid','Paid',100,30,true,null,null),
  (pg_temp.test_id(13),'free-draft','Free draft',100,90,false,now()-interval '1 day',now()+interval '7 days');

-- F1 ------------------------------------------------------------------------------------
select pg_temp.tap(pg_temp.raises($q$update public.bundles set free_until=free_from where id=pg_temp.test_id(10)$q$,'23514'),
  'a free period must end after it starts');
select pg_temp.tap(pg_temp.raises($q$update public.bundles set free_until=null where id=pg_temp.test_id(10)$q$,'23514'),
  'a free period needs both a start and an end');

-- F2 ------------------------------------------------------------------------------------
set local role anon;
select pg_temp.tap((select free_until is not null from public.catalogue where id=pg_temp.test_id(10)),
  'visitors see when a free period ends');
select pg_temp.tap(public.bundle_is_free(pg_temp.test_id(10)) and not public.bundle_is_free(pg_temp.test_id(11))
  and not public.bundle_is_free(pg_temp.test_id(12)) and not public.bundle_is_free(pg_temp.test_id(13)),
  'only a published bundle inside its free period is free');
select pg_temp.tap(pg_temp.raises($q$select public.claim_free_bundles()$q$,'42501'),
  'visitors cannot claim free bundles');

-- F3 ------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap((select array_agg(x) = array[pg_temp.test_id(10)] from public.claim_free_bundles() x),
  'sign-in grants only the bundle that is free now');
select pg_temp.tap((select expires_at between now()+interval '89 days' and now()+interval '91 days'
  from public.entitlements where user_id=pg_temp.test_id(1) and bundle_id=pg_temp.test_id(10)),
  'free access lasts the bundle''s own access time');
select pg_temp.tap((select count(*)=0 from public.claim_free_bundles()),
  'signing in again grants nothing more');
select pg_temp.tap(public.has_bundle_access(pg_temp.test_id(10)), 'the student can open the free bundle');
select pg_temp.as_user(2);
select pg_temp.tap((select count(*)=0 from public.claim_free_bundles()), 'a suspended account gets nothing');

-- An admin revocation during the free period is not undone by the next sign-in.
select pg_temp.as_user(3);
select public.admin_revoke((select id from public.entitlements where user_id=pg_temp.test_id(1) and bundle_id=pg_temp.test_id(10)),'Abuse');
select pg_temp.as_user(1);
select pg_temp.tap((select count(*)=0 from public.claim_free_bundles()),
  'access revoked by an admin during the free period is not granted again');

-- F4 ------------------------------------------------------------------------------------
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(10)],'ccp')$q$,'22023'),
  'a free bundle cannot be ordered');
select pg_temp.tap((public.create_order(array[pg_temp.test_id(11)],'ccp')->>'id') is not null,
  'a bundle whose free period has not started can still be bought');

-- F5 ------------------------------------------------------------------------------------
select set_config('elitemed_test.order',(select id::text from public.orders where user_id=pg_temp.test_id(1) order by created_at desc limit 1),true);
select public.attach_proof(current_setting('elitemed_test.order')::uuid,'whatsapp');
select pg_temp.as_user(3);
select pg_temp.tap(pg_temp.raises(format($q$select public.admin_review_order(%L,'approved','ok',5)$q$,current_setting('elitemed_test.order')),'22023'),
  'an approval cannot change the access time');
select public.admin_review_order(current_setting('elitemed_test.order')::uuid,'approved','Paiement vérifié');
select pg_temp.tap((select expires_at between now()+interval '89 days' and now()+interval '91 days'
  from public.entitlements where user_id=pg_temp.test_id(1) and bundle_id=pg_temp.test_id(11)),
  'an approved order gives the bundle''s access time');
reset role;

rollback;
