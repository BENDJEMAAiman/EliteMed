-- Run on a disposable Supabase database. All fixtures roll back.
begin;
select '1..8' as plan;

create function pg_temp.account_fixture(n integer) returns uuid language sql immutable as $$
  select ('dffb8f57-2ff6-4315-bad1-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.result(test_number integer, passed boolean, description text)
returns text language sql as $$
  select (case when passed then 'ok ' else 'not ok ' end) || test_number || ' - ' || description
$$;
create function pg_temp.check_rejected(statement text) returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when check_violation then
  return true;
end;
$$;

create temporary table fixture_orders (label text primary key, order_id uuid not null) on commit drop;
grant select, insert on fixture_orders to authenticated;
insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values
  (pg_temp.account_fixture(1), 'buyer-deletion@example.invalid', now(), '{}'),
  (pg_temp.account_fixture(2), 'buyer-retained@example.invalid', now(), '{}'),
  (pg_temp.account_fixture(3), 'reviewer-deletion@example.invalid', now(), '{}'),
  (pg_temp.account_fixture(4), 'issuer-retained@example.invalid', now(), '{}');
update public.profiles set role = 'admin' where id in (pg_temp.account_fixture(3), pg_temp.account_fixture(4));
insert into public.bundles(id, slug, title, price, access_days, is_published) values
  (pg_temp.account_fixture(10), 'delete-account-paid-fixture', 'Paid fixture', 100, 30, true),
  (pg_temp.account_fixture(11), 'delete-account-submitted-fixture', 'Submitted fixture', 200, 40, true),
  (pg_temp.account_fixture(12), 'delete-account-pending-fixture', 'Pending fixture', 300, 50, true);
insert into public.bundle_items(id, bundle_id, title, kind, media_type, is_published)
values (pg_temp.account_fixture(20), pg_temp.account_fixture(10), 'Test course', 'course', 'pdf', true);
insert into storage.objects(bucket_id, name, metadata)
values ('content', 'test/account-deletion.pdf', '{"mimetype":"application/pdf"}');
insert into public.item_assets(id, item_id, storage_path, mime_type)
values (pg_temp.account_fixture(21), pg_temp.account_fixture(20), 'test/account-deletion.pdf', 'application/pdf');

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.account_fixture(1), 'aal', 'aal1')::text, true);
insert into fixture_orders values
  ('approved', (public.create_order(array[pg_temp.account_fixture(10)], 'cash', 'Fixture Buyer', '0500000000')->>'id')::uuid),
  ('submitted', (public.create_order(array[pg_temp.account_fixture(11)], 'ccp', 'Fixture Buyer', '0500000000')->>'id')::uuid),
  ('pending', (public.create_order(array[pg_temp.account_fixture(12)], 'cash', 'Fixture Buyer', '0500000000')->>'id')::uuid);
select public.attach_proof(order_id, 'whatsapp') is not null from fixture_orders where label = 'submitted';
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.account_fixture(2), 'aal', 'aal1')::text, true);
insert into fixture_orders values
  ('retained', (public.create_order(array[pg_temp.account_fixture(10)], 'cash')->>'id')::uuid);
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.account_fixture(3), 'aal', 'aal2')::text, true);
select public.admin_review_order(order_id, 'approved', 'Fixture payment') is not null
from fixture_orders where label in ('approved', 'retained');
reset role;
select set_config('request.jwt.claims', '{}', true);

insert into public.logs(staff_id, user_id, item_id, action)
values (pg_temp.account_fixture(3), pg_temp.account_fixture(1), pg_temp.account_fixture(20), 'fixture');
insert into public.access_log(user_id, asset_id)
values (pg_temp.account_fixture(1), pg_temp.account_fixture(21));
insert into elitemed_private.asset_tickets(token_hash, user_id, asset_id, admin_session, valid_until)
values (sha256(convert_to('account-deletion-fixture-ticket', 'UTF8')), pg_temp.account_fixture(1),
        pg_temp.account_fixture(21), false, now() + interval '60 seconds');
insert into public.admin_invites(id, token_hash, created_by, expires_at, redeemed_by, redeemed_at) values
  (pg_temp.account_fixture(30), sha256(convert_to('account-deletion-fixture-used', 'UTF8')),
   pg_temp.account_fixture(4), now() + interval '1 day', pg_temp.account_fixture(3), now()),
  (pg_temp.account_fixture(31), sha256(convert_to('account-deletion-fixture-open', 'UTF8')),
   pg_temp.account_fixture(3), now() + interval '1 day', null, null);

select pg_temp.result(1, pg_temp.check_rejected(
  format('update public.orders set user_id = null where id = %L',
         (select order_id from fixture_orders where label = 'approved'))) and pg_temp.check_rejected(
  format('update public.order_items set user_id = %L where order_id = %L',
         pg_temp.account_fixture(2), (select order_id from fixture_orders where label = 'approved'))) and pg_temp.check_rejected(
  format('update public.orders set reviewed_by = null where id = %L',
         (select order_id from fixture_orders where label = 'approved'))),
  'ordinary updates cannot detach a live buyer or reviewer, or reassign an order line') as tap;

delete from auth.users where id = pg_temp.account_fixture(1);

select pg_temp.result(2, (select count(*) = 3 and bool_and(
  o.user_id is null and o.student_name is null and o.student_phone is null
  and o.status = case when f.label = 'approved' then 'approved' else 'expired' end)
  from public.orders o join fixture_orders f on f.order_id = o.id where f.label <> 'retained'),
  'deleting the buyer preserves paid history and expires open orders') as tap;
select pg_temp.result(3, (select count(*) = 3 and sum(i.unit_price) = 600 and sum(i.access_days) = 120
  and bool_and(i.user_id is null and not i.is_open)
  from public.order_items i join fixture_orders f on f.order_id = i.order_id where f.label <> 'retained'),
  'all order lines remain closed with their original price and duration') as tap;
select pg_temp.result(4, not exists(select 1 from public.profiles where id = pg_temp.account_fixture(1))
  and not exists(select 1 from public.entitlements where user_id = pg_temp.account_fixture(1))
  and not exists(select 1 from elitemed_private.asset_tickets where user_id = pg_temp.account_fixture(1))
  and not exists(select 1 from elitemed_private.notification_outbox where user_id = pg_temp.account_fixture(1)),
  'profile, access, outstanding delivery links and notification rows are removed') as tap;
select pg_temp.result(5, exists(select 1 from public.logs where item_id = pg_temp.account_fixture(20) and user_id is null)
  and exists(select 1 from public.access_log where asset_id = pg_temp.account_fixture(21) and user_id is null),
  'logs retain their events with the account link cleared') as tap;

delete from auth.users where id = pg_temp.account_fixture(3);

select pg_temp.result(6, (select count(*) = 2 and bool_and(o.reviewed_by is null
  and o.reviewed_at is not null and o.review_note = 'Fixture payment')
  from public.orders o join fixture_orders f on f.order_id = o.id where f.label in ('approved', 'retained')),
  'deleting the reviewer retains both payment decisions') as tap;
select pg_temp.result(7, exists(select 1 from public.admin_invites
  where id = pg_temp.account_fixture(30) and redeemed_by is null and redeemed_at is not null)
  and not exists(select 1 from public.admin_invites where id = pg_temp.account_fixture(31)),
  'used invites stay consumed and tokens issued by the removed administrator are deleted') as tap;
select pg_temp.result(8, exists(select 1 from public.entitlements
  where user_id = pg_temp.account_fixture(2) and granted_by is null)
  and exists(select 1 from public.audit_log where action = 'order.status_changed'
    and entity_id = (select order_id::text from fixture_orders where label = 'submitted')),
  'another student keeps their access and the closed order is audited') as tap;

rollback;
