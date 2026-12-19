-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers 20261218000400_admin_key.sql: admin key redemption, hash-only storage, rate limits.
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('a4e10000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
$$;
create function pg_temp.as_user(n int, assurance text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub',pg_temp.test_id(n),
    'role','authenticated','aud','authenticated','aal',assurance)::text, true);
end;
$$;
create function pg_temp.tap(passed boolean, label text) returns text language plpgsql as $$
declare n int := coalesce(nullif(current_setting('elitemed_test.number',true),''),'0')::int + 1;
begin
  perform set_config('elitemed_test.number', n::text, true);
  return case when coalesce(passed,false) then 'ok ' else 'not ok ' end || n || ' - ' || label;
end;
$$;
create function pg_temp.raises(statement text, expected_state text default null, fragment text default null)
returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when others then
  return (expected_state is null or sqlstate = expected_state) and (fragment is null or sqlerrm like '%' || fragment || '%');
end;
$$;
grant execute on function pg_temp.test_id(int), pg_temp.as_user(int,text), pg_temp.tap(boolean,text),
  pg_temp.raises(text,text,text) to authenticated, anon;

insert into auth.users(id,email,email_confirmed_at) values
  (pg_temp.test_id(1),'key-new-admin@example.invalid',now()),
  (pg_temp.test_id(2),'key-guesser@example.invalid',now()),
  (pg_temp.test_id(3),'key-suspended@example.invalid',now()),
  (pg_temp.test_id(4),'key-late@example.invalid',now());
update public.profiles set status='suspended' where id=pg_temp.test_id(3);

set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap((select public.redeem_admin_key('test-admin-key-0123456789') = false),
  'no key is accepted before a hash is set');
reset role;

select elitemed_private.set_admin_key_hash(encode(sha256(convert_to('test-admin-key-0123456789','UTF8')),'hex'));
select pg_temp.tap((select octet_length(key_hash)=32 from elitemed_private.admin_key), 'only a 32-byte hash is stored');
select pg_temp.tap(pg_temp.raises($q$select elitemed_private.set_admin_key_hash('plain-text-key')$q$,'22023'),
  'a plain-text key is refused where a hash is expected');

set local role authenticated;
select pg_temp.tap(pg_temp.raises($q$select * from elitemed_private.admin_key$q$,'42501'), 'the key hash is not readable by users');
select pg_temp.tap(pg_temp.raises($q$select elitemed_private.set_admin_key_hash(repeat('a',64))$q$,'42501'),
  'users cannot replace the key');

select pg_temp.as_user(1);
select pg_temp.tap((select public.redeem_admin_key('  test-admin-key-0123456789  ')), 'the right key (spaces trimmed) is accepted');
reset role;
select pg_temp.tap((select role='admin' from public.profiles where id=pg_temp.test_id(1)), 'the account becomes admin');
select pg_temp.tap((select count(*)=1 from public.audit_log where action='account.admin_key_used' and entity_id=pg_temp.test_id(1)::text),
  'the use of the key is written to the journal');
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap(not pg_temp.raises($q$select public.admin_users_overview()$q$), 'the new admin can use admin pages right away, without an authenticator');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_key('test-admin-key-0123456789')$q$,'22023'),
  'an admin cannot redeem the key again');

select pg_temp.as_user(3);
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_key('test-admin-key-0123456789')$q$,'42501'),
  'a suspended account cannot use the key');

select pg_temp.as_user(2);
select pg_temp.tap((select public.redeem_admin_key('wrong-key-wrong-key-1') = false), 'a wrong key is refused');
select public.redeem_admin_key('wrong-key-wrong-key-2'), public.redeem_admin_key('wrong-key-wrong-key-3'),
  public.redeem_admin_key('wrong-key-wrong-key-4'), public.redeem_admin_key('wrong-key-wrong-key-5');
select pg_temp.tap(pg_temp.raises($q$select public.redeem_admin_key('test-admin-key-0123456789')$q$,'P0001','rate_limited'),
  'after 5 wrong keys in an hour even the right key is refused');
reset role;
select pg_temp.tap((select role='student' from public.profiles where id=pg_temp.test_id(2)), 'the guessing account stays a student');

select elitemed_private.disable_admin_key();
set local role authenticated;
select pg_temp.as_user(4);
select pg_temp.tap((select public.redeem_admin_key('test-admin-key-0123456789') = false), 'a disabled key is refused');
reset role;

rollback;
