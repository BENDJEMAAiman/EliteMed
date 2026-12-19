-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers create_order retry and conflict, grant_term renewal, order expiry and the
-- notification claim/finish cycle. Every fixture rolls back with the transaction.
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('5d2e0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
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
-- Order lookup by the label given when it was created.
create temporary table orders_seen (label text primary key, id uuid not null) on commit drop;
grant select, insert on orders_seen to authenticated;
create temporary table ent_snap (label text primary key, starts_at timestamptz, expires_at timestamptz) on commit drop;
grant select, insert on ent_snap to authenticated;
create function pg_temp.oid(l text) returns uuid language sql stable as $$ select id from orders_seen where label = l $$;
-- A lapsed payment deadline cannot be created through the API, so lower the guard briefly.
create function pg_temp.expire_now(order_ids uuid[]) returns void language plpgsql as $$
begin
  alter table public.orders disable trigger order_guard;
  update public.orders set expires_at = now() - interval '1 hour' where id = any(order_ids);
  alter table public.orders enable trigger order_guard;
end;
$$;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
  (pg_temp.test_id(1),'checkout-a@example.invalid',now(),'{}'),
  (pg_temp.test_id(2),'checkout-b@example.invalid',now(),'{}'),
  (pg_temp.test_id(3),'checkout-admin@example.invalid',now(),'{}'),
  (pg_temp.test_id(4),'checkout-renewal@example.invalid',now(),'{}'),
  (pg_temp.test_id(5),'checkout-manual@example.invalid',now(),'{}'),
  (pg_temp.test_id(6),'notify-a@example.invalid',now(),'{}'),
  (pg_temp.test_id(7),'notify-b@example.invalid',now(),'{}'),
  (pg_temp.test_id(8),'notify-c@example.invalid',now(),'{}');
update public.profiles set role='admin' where id=pg_temp.test_id(3);
insert into public.bundles(id,slug,title,price,access_days,is_published) values
  (pg_temp.test_id(10),'checkout-fixture-a','Bundle A',100,30,true),
  (pg_temp.test_id(11),'checkout-fixture-b','Bundle B',200,60,true),
  (pg_temp.test_id(12),'checkout-fixture-c','Bundle C',300,45,true),
  (pg_temp.test_id(13),'checkout-fixture-draft','Draft',100,30,false),
  (pg_temp.test_id(14),'checkout-fixture-renewal','Renewal bundle',150,30,true);

-- create_order: creation, retry and conflict ----------------------------------------------
set local role authenticated;
select pg_temp.session_for(1,'aal1');
insert into orders_seen values ('first',
  (public.create_order(array[pg_temp.test_id(10)],'ccp','Student One','0555000001')->>'id')::uuid);
select pg_temp.tap((select status='pending' and payment_method='ccp' and student_name='Student One'
  from public.orders where id=pg_temp.oid('first')), 'create_order opens a pending order for the caller');
select pg_temp.tap((select count(*)=1 and bool_and(unit_price=100 and access_days=30 and is_open)
  from public.order_items where order_id=pg_temp.oid('first')), 'the order line snapshots price and duration');
insert into orders_seen values ('retry', (public.create_order(array[pg_temp.test_id(10)],'ccp')->>'id')::uuid);
select pg_temp.tap(pg_temp.oid('retry')=pg_temp.oid('first') and (select count(*)=1 from public.orders where user_id=auth.uid()),
  'an identical retry returns the same open order instead of creating another');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(10)],'cash')$q$,'23505','already has an open order'),
  'the same bundle with another payment method conflicts with the open order');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(10),pg_temp.test_id(11)],'ccp')$q$,'23505','already has an open order'),
  'a larger basket overlapping an open order conflicts');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(11)],'paypal')$q$,'22023','Unsupported payment method'),
  'an unsupported payment method is refused');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(11),pg_temp.test_id(11)],'cash')$q$,'22023','distinct'),
  'duplicate bundles in one basket are refused');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[]::uuid[],'cash')$q$,'22023','distinct'),
  'an empty basket is refused');
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(13)],'cash')$q$,'22023','unavailable'),
  'an unpublished bundle cannot be ordered');
select pg_temp.tap((select count(*)=1 from public.orders where user_id=auth.uid()), 'refused attempts leave no stray orders behind');
insert into orders_seen values ('second', (public.create_order(array[pg_temp.test_id(11)],'cash')->>'id')::uuid);
select pg_temp.tap(pg_temp.oid('second')<>pg_temp.oid('first') and (select count(*)=2 from public.orders where user_id=auth.uid()),
  'a disjoint bundle starts its own order');

select pg_temp.session_for(2,'aal1');
insert into orders_seen values ('other-student', (public.create_order(array[pg_temp.test_id(10)],'ccp')->>'id')::uuid);
select pg_temp.tap(pg_temp.oid('other-student')<>pg_temp.oid('first'), 'another student can order the same bundle independently');
select set_config('request.jwt.claims','{}',true);
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(12)],'cash')$q$,'42501','active account'),
  'a session without a user cannot create an order');
set local role anon;
select pg_temp.tap(pg_temp.raises($q$select public.create_order(array[pg_temp.test_id(12)],'cash')$q$,'42501'),
  'anonymous visitors cannot execute create_order');
set local role authenticated;

-- Order expiry ---------------------------------------------------------------------------------
select pg_temp.session_for(2,'aal1');
insert into orders_seen values ('lapsing', (public.create_order(array[pg_temp.test_id(12)],'cash')->>'id')::uuid);
reset role;
select pg_temp.expire_now(array[pg_temp.oid('lapsing')]);
set local role authenticated;
select pg_temp.session_for(2,'aal1');
select pg_temp.tap(pg_temp.raises(format($q$select public.attach_proof(%L,'whatsapp')$q$,pg_temp.oid('lapsing')),'23514','deadline has passed'),
  'proof cannot be attached after the payment deadline');
select pg_temp.session_for(3,'aal2');
select pg_temp.tap(pg_temp.raises(format($q$select public.admin_review_order(%L,'approved','Late payment')$q$,pg_temp.oid('lapsing')),'23514','deadline has passed'),
  'an admin cannot approve a pending order after its deadline');
select pg_temp.session_for(2,'aal1');
insert into orders_seen values ('fresh', (public.create_order(array[pg_temp.test_id(12)],'cash')->>'id')::uuid);
select pg_temp.tap(pg_temp.oid('fresh')<>pg_temp.oid('lapsing')
  and (select status='expired' from public.orders where id=pg_temp.oid('lapsing')),
  'checkout expires the overdue order and opens a new one for the same bundle');
select pg_temp.tap((select count(*)=1 and not bool_or(is_open) from public.order_items where order_id=pg_temp.oid('lapsing')),
  'an expired order releases its reservation');

select pg_temp.session_for(1,'aal1');
select pg_temp.tap((public.attach_proof(pg_temp.oid('first'),'whatsapp')->>'status')='submitted', 'proof moves the order to submitted');
reset role;
select pg_temp.expire_now(array[pg_temp.oid('first'),pg_temp.oid('second')]);
select elitemed_private.expire_stale_orders();
select pg_temp.tap((select status='expired' from public.orders where id=pg_temp.oid('second')), 'the scheduled job expires an overdue pending order');
select pg_temp.tap((select status='submitted' from public.orders where id=pg_temp.oid('first')),
  'the scheduled job leaves a submitted order for admin review');
select pg_temp.tap((select not is_open from public.order_items where order_id=pg_temp.oid('second')),
  'the scheduled expiry closes the order line');

-- grant_term renewal through order approval ------------------------------------------------------
set local role authenticated;
select pg_temp.session_for(4,'aal1');
insert into orders_seen values ('g1', (public.create_order(array[pg_temp.test_id(14)],'cash')->>'id')::uuid);
select pg_temp.session_for(3,'aal2');
select public.admin_review_order(pg_temp.oid('g1'),'approved','Fixture payment 1');
insert into ent_snap select 'g1', starts_at, expires_at from public.entitlements
  where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14);
select pg_temp.tap((select expires_at-starts_at=interval '30 days' and revoked_at is null and source_order_id=pg_temp.oid('g1')
  from public.entitlements where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14)),
  'first approval grants one access term');

select pg_temp.session_for(4,'aal1');
insert into orders_seen values ('g2', (public.create_order(array[pg_temp.test_id(14)],'cash')->>'id')::uuid);
select pg_temp.session_for(3,'aal2');
select public.admin_review_order(pg_temp.oid('g2'),'approved','Fixture payment 2');
select pg_temp.tap((select e.expires_at-s.expires_at=interval '30 days' and e.starts_at=s.starts_at and e.source_order_id=pg_temp.oid('g2')
  from public.entitlements e, ent_snap s where s.label='g1' and e.user_id=pg_temp.test_id(4) and e.bundle_id=pg_temp.test_id(14)),
  'renewing an active grant extends the current term and keeps its start');

reset role;
update public.entitlements set starts_at=now()-interval '90 days', expires_at=now()-interval '1 day'
  where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14);
set local role authenticated;
select pg_temp.session_for(4,'aal1');
insert into orders_seen values ('g3', (public.create_order(array[pg_temp.test_id(14)],'cash')->>'id')::uuid);
select pg_temp.session_for(3,'aal2');
select public.admin_review_order(pg_temp.oid('g3'),'approved','Fixture payment 3');
select pg_temp.tap((select starts_at>=now() and expires_at-starts_at=interval '30 days'
  from public.entitlements where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14)),
  'renewing a lapsed grant restarts the term at purchase time');

select public.admin_revoke((select id from public.entitlements where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14)),
  'Fixture revocation');
reset role;
select pg_temp.tap(not elitemed_private.user_has_entitlement(pg_temp.test_id(4),pg_temp.test_id(14)), 'a revoked grant gives no access');
set local role authenticated;
select pg_temp.session_for(4,'aal1');
insert into orders_seen values ('g4', (public.create_order(array[pg_temp.test_id(14)],'cash')->>'id')::uuid);
select pg_temp.session_for(3,'aal2');
select public.admin_review_order(pg_temp.oid('g4'),'approved','Fixture payment 4');
reset role;
select pg_temp.tap((select revoked_at is null and expires_at-starts_at=interval '30 days' and source_order_id=pg_temp.oid('g4')
  from public.entitlements where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14))
  and elitemed_private.user_has_entitlement(pg_temp.test_id(4),pg_temp.test_id(14)),
  'a purchase after revocation restores access with a fresh term');

update public.entitlements set expires_at=null where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14);
set local role authenticated;
select pg_temp.session_for(4,'aal1');
insert into orders_seen values ('g5', (public.create_order(array[pg_temp.test_id(14)],'cash')->>'id')::uuid);
select pg_temp.session_for(3,'aal2');
select public.admin_review_order(pg_temp.oid('g5'),'approved','Fixture payment 5');
select pg_temp.tap((select expires_at is null from public.entitlements where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14)),
  'a historical lifetime grant stays lifetime after a renewal');

reset role;
update public.entitlements set expires_at=now()+interval '5 days' where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14);
insert into ent_snap select 'g6', starts_at, expires_at from public.entitlements
  where user_id=pg_temp.test_id(4) and bundle_id=pg_temp.test_id(14);
set local role authenticated;
select pg_temp.session_for(4,'aal1');
insert into orders_seen values ('g6', (public.create_order(array[pg_temp.test_id(14)],'cash')->>'id')::uuid);
select pg_temp.session_for(3,'aal2');
select public.admin_review_order(pg_temp.oid('g6'),'approved','Fixture payment 6');
select pg_temp.tap((select e.expires_at-s.expires_at=make_interval(days => b.access_days)
  from public.entitlements e, ent_snap s, public.bundles b
  where s.label='g6' and e.user_id=pg_temp.test_id(4) and e.bundle_id=pg_temp.test_id(14) and b.id=pg_temp.test_id(14)),
  'an approval extends access by the bundle''s own access time');

select public.admin_grant(pg_temp.test_id(5),pg_temp.test_id(14),'Manual fixture grant',10);
select pg_temp.tap((select expires_at-starts_at=interval '10 days' and source_order_id is null and granted_by=pg_temp.test_id(3)
  from public.entitlements where user_id=pg_temp.test_id(5) and bundle_id=pg_temp.test_id(14)),
  'a manual grant creates a term of the requested length');
insert into ent_snap select 'manual', starts_at, expires_at from public.entitlements
  where user_id=pg_temp.test_id(5) and bundle_id=pg_temp.test_id(14);
select public.admin_grant(pg_temp.test_id(5),pg_temp.test_id(14),'Manual fixture grant repeated',10);
select pg_temp.tap((select e.expires_at=s.expires_at and e.starts_at=s.starts_at
  from public.entitlements e, ent_snap s where s.label='manual' and e.user_id=pg_temp.test_id(5) and e.bundle_id=pg_temp.test_id(14)),
  'repeating a manual grant leaves an active entitlement intact');

-- Notification claim and finish ---------------------------------------------------------------------
select pg_temp.session_for(6,'aal1');
insert into orders_seen values ('n1', (public.create_order(array[pg_temp.test_id(10)],'cash')->>'id')::uuid);
select pg_temp.session_for(7,'aal1');
insert into orders_seen values ('n2', (public.create_order(array[pg_temp.test_id(11)],'cash')->>'id')::uuid);
select pg_temp.session_for(8,'aal1');
insert into orders_seen values ('n3', (public.create_order(array[pg_temp.test_id(12)],'cash')->>'id')::uuid);
reset role;
-- Park every other queued event so this test only sees its own three rows.
update elitemed_private.notification_outbox set available_at=now()+interval '1 day'
  where order_id not in (pg_temp.oid('n1'),pg_temp.oid('n2'),pg_temp.oid('n3'));
update auth.users set email='notify-c-changed@example.invalid' where id=pg_temp.test_id(8);
create temporary table claimed(id uuid, lease uuid, recipient text, event text, order_ref text) on commit drop;
grant all on claimed to service_role;

set local role authenticated;
select pg_temp.tap(pg_temp.raises($q$select * from public.claim_notification_emails()$q$,'42501'), 'students cannot claim notification rows');
select pg_temp.tap(pg_temp.raises($q$select public.finish_notification_email(gen_random_uuid(),gen_random_uuid(),'sent',null)$q$,'42501'),
  'students cannot finish notification rows');
set local role service_role;
insert into claimed select * from public.claim_notification_emails();
select pg_temp.tap((select count(*)=2 and bool_and(event='pending' and lease is not null) from claimed),
  'the worker claims the two deliverable rows with leases');
select pg_temp.tap((select count(*)=0 from public.claim_notification_emails()), 'leased rows are not claimed twice');
select pg_temp.tap(pg_temp.raises($q$select public.finish_notification_email((select id from claimed limit 1),(select lease from claimed limit 1),'bogus',null)$q$,'22023','Invalid delivery outcome'),
  'an unknown delivery outcome is rejected');
reset role;
select pg_temp.tap((select failed_at is not null and last_error='recipient_changed' and delivered_at is null
  from elitemed_private.notification_outbox where order_id=pg_temp.oid('n3')),
  'a row whose confirmed address changed is failed instead of sent');
select pg_temp.tap((select count(*)=2 and bool_and(c.recipient=u.email and c.order_ref=o.ref)
  from claimed c join elitemed_private.notification_outbox q on q.id=c.id
  join public.orders o on o.id=q.order_id join auth.users u on u.id=q.user_id),
  'claimed rows carry the verified recipient and order reference');
set local role service_role;
select pg_temp.tap(not public.finish_notification_email((select id from claimed where recipient='notify-a@example.invalid'),gen_random_uuid(),'sent',null),
  'finishing with the wrong lease changes nothing');
select pg_temp.tap(public.finish_notification_email((select id from claimed where recipient='notify-a@example.invalid'),
  (select lease from claimed where recipient='notify-a@example.invalid'),'sent',null), 'the lease holder records a successful delivery');
select pg_temp.tap(not public.finish_notification_email((select id from claimed where recipient='notify-a@example.invalid'),
  (select lease from claimed where recipient='notify-a@example.invalid'),'sent',null), 'a delivered row cannot be finished twice');
select pg_temp.tap(public.finish_notification_email((select id from claimed where recipient='notify-b@example.invalid'),
  (select lease from claimed where recipient='notify-b@example.invalid'),'retry','smtp timeout'), 'a retry outcome is accepted');
reset role;
select pg_temp.tap((select delivered_at is not null and failed_at is null and attempts=1 and lease is null
  from elitemed_private.notification_outbox where order_id=pg_temp.oid('n1')), 'the delivered row is closed after one attempt');
select pg_temp.tap((select delivered_at is null and failed_at is null and lease is null and last_error='smtp timeout'
    and available_at=now()+interval '2 minutes'
  from elitemed_private.notification_outbox where order_id=pg_temp.oid('n2')), 'the retried row is released and backed off');
set local role service_role;
select pg_temp.tap((select count(*)=0 from public.claim_notification_emails()), 'a backed-off row is not claimed before its retry time');
reset role;
update elitemed_private.notification_outbox set available_at=now() where order_id=pg_temp.oid('n2');
set local role service_role;
delete from claimed;
insert into claimed select * from public.claim_notification_emails();
select pg_temp.tap((select count(*)=1 and bool_and(recipient='notify-b@example.invalid') from claimed), 'a due retry is claimed again');
select public.finish_notification_email((select id from claimed),(select lease from claimed),'retry','smtp timeout again');
reset role;
select pg_temp.tap((select attempts=2 from elitemed_private.notification_outbox where order_id=pg_temp.oid('n2')), 'each claim counts as one attempt');
-- Eight attempts end the retries.
update elitemed_private.notification_outbox set attempts=7, available_at=now() where order_id=pg_temp.oid('n2');
set local role service_role;
delete from claimed;
insert into claimed select * from public.claim_notification_emails();
select public.finish_notification_email((select id from claimed),(select lease from claimed),'retry','smtp down');
reset role;
select pg_temp.tap((select attempts=8 and failed_at is not null and delivered_at is null
  from elitemed_private.notification_outbox where order_id=pg_temp.oid('n2')), 'the eighth failed attempt closes the row as failed');
set local role service_role;
select pg_temp.tap((select count(*)=0 from public.claim_notification_emails()), 'a failed row is never claimed again');

reset role;
select '1..' || current_setting('elitemed_test.number') as plan;
rollback;
