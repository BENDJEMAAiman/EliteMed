-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers public.redeem_admin_invite, including the already-admin regression (task A1).
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('3b1c0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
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
-- True only when the statement fails with the expected SQLSTATE (and message fragment).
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
  (pg_temp.test_id(1),'invite-student-a@example.invalid',now(),'{}'),
  (pg_temp.test_id(2),'invite-admin-existing@example.invalid',now(),'{}'),
  (pg_temp.test_id(3),'invite-issuer@example.invalid',now(),'{}'),
  (pg_temp.test_id(4),'invite-student-b@example.invalid',now(),'{}'),
  (pg_temp.test_id(5),'invite-suspended@example.invalid',now(),'{}');
update public.profiles set role='admin' where id in (pg_temp.test_id(2),pg_temp.test_id(3));
update public.profiles set status='suspended' where id=pg_temp.test_id(5);

-- Tokens are 64 lowercase hex characters; only their SHA-256 digest is stored.
insert into public.admin_invites(id,token_hash,created_by,created_at,expires_at) values
  (pg_temp.test_id(50),sha256(convert_to(repeat('a',64),'UTF8')),pg_temp.test_id(3),now(),now()+interval '1 day'),
  (pg_temp.test_id(51),sha256(convert_to(repeat('b',64),'UTF8')),pg_temp.test_id(3),now()-interval '2 days',now()-interval '1 day'),
  (pg_temp.test_id(52),sha256(convert_to(repeat('c',64),'UTF8')),pg_temp.test_id(3),now(),now()+interval '1 day'),
  (pg_temp.test_id(53),sha256(convert_to(repeat('d',64),'UTF8')),pg_temp.test_id(3),now(),now()+interval '1 day');

set local role authenticated;

-- Already-admin case (regression for the current_role variable) -------------------------
select pg_temp.session_for(2,'aal2');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('a',64))$q$,'22023','already has the admin role'),
  'an account that already has the admin role cannot redeem an invite');
reset role;
select pg_temp.tap((select redeemed_at is null and redeemed_by is null from public.admin_invites where id=pg_temp.test_id(50)),
  'the refused already-admin attempt does not consume the invite');
set local role authenticated;

-- Invalid tokens are refused and leave the student role untouched -----------------------
select pg_temp.session_for(1,'aal1');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(null)$q$,'22023','Invalid or expired invite'), 'a null token is refused');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite('abc123')$q$,'22023','Invalid or expired invite'), 'a malformed token is refused');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('A',64))$q$,'22023','Invalid or expired invite'), 'upper-case hex is refused');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('e',64))$q$,'22023','Invalid or expired invite'), 'an unknown token is refused');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('b',64))$q$,'22023','Invalid or expired invite'), 'an expired token is refused');
select pg_temp.tap((select role='student' from public.profiles where id=auth.uid()), 'refused attempts leave the student role unchanged');

-- Suspended and anonymous callers ---------------------------------------------------------
select pg_temp.session_for(5,'aal1');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('c',64))$q$,'42501','active account'),
  'a suspended account cannot redeem an invite');
set local role anon;
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('c',64))$q$,'42501'),
  'anonymous visitors cannot execute the RPC');
set local role authenticated;

-- A valid redemption ----------------------------------------------------------------------
select pg_temp.session_for(1,'aal1');
select public.redeem_admin_invite(repeat('a',64));
select pg_temp.tap((select role='admin' from public.profiles where id=auth.uid()), 'a student with a valid token becomes an admin');
reset role;
select pg_temp.tap((select redeemed_by=pg_temp.test_id(1) and redeemed_at is not null
  from public.admin_invites where id=pg_temp.test_id(50)), 'the invite records who redeemed it and when');
set local role authenticated;

-- A consumed token cannot be reused --------------------------------------------------------
select pg_temp.session_for(4,'aal1');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('a',64))$q$,'22023','Invalid or expired invite'),
  'a redeemed token cannot be redeemed by a second student');
select pg_temp.tap((select role='student' from public.profiles where id=auth.uid()), 'the second student remains a student');

-- Already-admin again, after a real promotion --------------------------------------------
select pg_temp.session_for(1,'aal1');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_invite(repeat('d',64))$q$,'22023','already has the admin role'),
  'a newly promoted admin cannot redeem another invite');
reset role;
select pg_temp.tap((select redeemed_at is null from public.admin_invites where id=pg_temp.test_id(53)),
  'the second invite stays available for someone else');
set local role authenticated;

-- A different student can still use a different valid token -------------------------------
select pg_temp.session_for(4,'aal1');
select public.redeem_admin_invite(repeat('c',64));
select pg_temp.tap((select role='admin' from public.profiles where id=auth.uid()), 'each valid token promotes exactly one account');

reset role;
select '1..' || current_setting('elitemed_test.number') as plan;
rollback;
