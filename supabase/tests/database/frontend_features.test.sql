-- Run with "supabase test db" against a disposable local database after db reset.
-- Covers 20261218000200_frontend_features.sql: reviews (F1), support requests (F2),
-- testimonials (F3), self-service account deletion (F4), account suspension (F5).
begin;

create function pg_temp.test_id(n int) returns uuid language sql immutable as $$
  select ('7e1a0000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid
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
create function pg_temp.raises(statement text, expected_state text default null)
returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when others then
  return expected_state is null or sqlstate = expected_state;
end;
$$;
grant execute on function pg_temp.test_id(int), pg_temp.as_user(int,text), pg_temp.tap(boolean,text),
  pg_temp.raises(text,text) to authenticated, anon;

insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
  (pg_temp.test_id(1),'fe-student@example.invalid',now(),'{"full_name":"Amina Benali"}'),
  (pg_temp.test_id(2),'fe-admin@example.invalid',now(),'{"full_name":"Admin"}'),
  (pg_temp.test_id(3),'fe-other@example.invalid',now(),'{"full_name":"Karim"}'),
  (pg_temp.test_id(4),'fe-leaver@example.invalid',now(),'{"full_name":"Sofia L"}');
update public.profiles set role='admin' where id=pg_temp.test_id(2);
insert into public.bundles(id,slug,title,price,is_published) values (pg_temp.test_id(10),'fe-course','FE course',100,false);
insert into public.bundle_items(id,bundle_id,title,kind,media_type,is_published) values
  (pg_temp.test_id(20),pg_temp.test_id(10),'Handout','course','pdf',true);
update public.bundles set is_published=true where id=pg_temp.test_id(10);
insert into public.entitlements(user_id,bundle_id,expires_at) values
  (pg_temp.test_id(1),pg_temp.test_id(10),now()+interval '30 days');
insert into auth.sessions(id,user_id,created_at,ip) values (pg_temp.test_id(50),pg_temp.test_id(3),now(),'10.0.0.9');

-- F1 reviews ------------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user(1);
insert into public.bundle_reviews(bundle_id,rating,comment) values (pg_temp.test_id(10),5,'  Très clair et complet  ');
select pg_temp.tap((select comment='Très clair et complet' and user_id=pg_temp.test_id(1) from public.bundle_reviews),
  'a student with access reviews the course; the comment is trimmed');
update public.bundle_reviews set hidden_at=now(), rating=4 where bundle_id=pg_temp.test_id(10);
select pg_temp.tap((select hidden_at is null and rating=4 from public.bundle_reviews),
  'the author edits the rating but cannot hide their own review');
select pg_temp.as_user(3);
select pg_temp.tap(pg_temp.raises($q$insert into public.bundle_reviews(bundle_id,rating) values (pg_temp.test_id(10),1)$q$,'42501'),
  'a student without access cannot review');
select pg_temp.tap((select count(*)=0 from public.bundle_reviews), 'another student cannot read the raw review rows');
reset role;
set local role anon;
select pg_temp.tap((select author='Amina B.' and rating=4 and not is_mine from public.course_reviews(pg_temp.test_id(10))),
  'visitors see the review with first name and last initial only');
reset role;
set local role authenticated;
select pg_temp.as_user(2,'aal2');
update public.bundle_reviews set hidden_at=now() where bundle_id=pg_temp.test_id(10);
reset role;
set local role anon;
select pg_temp.tap((select count(*)=0 from public.course_reviews(pg_temp.test_id(10))), 'a hidden review leaves the public feed');
reset role;

-- F2 support ------------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap((select (public.submit_support_request('question','Accès au module','Je ne trouve pas le PDF du module.'))->>'status'='open'),
  'a student opens a support request');
select pg_temp.tap(pg_temp.raises($q$select public.submit_support_request('refund','Remboursement','Je voudrais être remboursé svp.')$q$,'22023'),
  'a refund request needs a paid order');
select pg_temp.tap(pg_temp.raises($q$select public.submit_support_request('question','x','court')$q$,'22023'),
  'too short a subject or message is refused');
select pg_temp.as_user(3);
select pg_temp.tap((select count(*)=0 from public.support_requests), 'another student cannot see the request');
select pg_temp.tap(pg_temp.raises($q$select public.admin_answer_support_request((select id from public.support_requests limit 1),'ok','answered')$q$),
  'a student cannot answer requests');
select pg_temp.as_user(2,'aal2');
select pg_temp.tap((select (public.admin_answer_support_request(
    (select id from public.support_requests where user_id=pg_temp.test_id(1)),'Le PDF est dans la section Cours.','answered'))->>'status'='answered'),
  'an admin answers the request');
select pg_temp.as_user(1);
select pg_temp.tap((select admin_reply like 'Le PDF%' from public.support_requests), 'the student reads the answer');
reset role;

-- F3 testimonials -------------------------------------------------------------------------------------------
-- The sample testimonials are removed by a later migration, so the test brings its own.
insert into public.testimonials (author_name, quote, position) values ('Yasmine B.','Témoignage de test un',1), ('Amine K.','Témoignage de test deux',2), ('Douaa B.','Témoignage de test trois',3);
update public.testimonials set is_published=false where author_name='Amine K.';
set local role anon;
select pg_temp.tap((select count(*)=2 from public.testimonials), 'visitors see published testimonials only');
reset role;
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap(pg_temp.raises($q$insert into public.testimonials(author_name,quote) values ('Moi','Je me recommande moi-même')$q$,'42501'),
  'a student cannot add a testimonial');
select pg_temp.as_user(2,'aal2');
insert into public.testimonials(author_name,quote) values ('Nadia S.','Une préparation sérieuse et bien organisée.');
select pg_temp.tap((select count(*)=4 from public.testimonials), 'an admin adds a testimonial');
reset role;

-- F5 suspension ---------------------------------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user(1);
select pg_temp.tap(pg_temp.raises($q$select public.admin_set_account_status(pg_temp.test_id(3),'suspended','test')$q$),
  'a student cannot suspend accounts');
select pg_temp.as_user(2,'aal2');
select pg_temp.tap(pg_temp.raises($q$select public.admin_set_account_status(pg_temp.test_id(2),'suspended','test')$q$,'42501'),
  'an admin cannot suspend their own account');
select public.admin_set_account_status(pg_temp.test_id(3),'suspended','Compte partagé');
select pg_temp.tap((select status='suspended' from public.admin_users_overview() where user_id=pg_temp.test_id(3)),
  'the overview shows the suspended status');
reset role;
select pg_temp.tap((select count(*)=0 from auth.sessions where user_id=pg_temp.test_id(3)), 'suspension signs the account out everywhere');
select pg_temp.tap((select count(*)=1 from public.audit_log where entity='account_status' and reason='Compte partagé'), 'the suspension is in the journal');
set local role authenticated;
select pg_temp.as_user(3);
select pg_temp.tap(pg_temp.raises($q$select public.submit_support_request('question','Bonjour','Pourquoi suis-je suspendu ?')$q$,'42501'),
  'a suspended account cannot open requests');
reset role;

-- F4 account deletion ---------------------------------------------------------------------------------------
insert into public.orders(id,user_id,status,payment_method) values (pg_temp.test_id(60),pg_temp.test_id(4),'pending','ccp');
insert into public.order_items(order_id,user_id,bundle_id,unit_price,access_days,title)
  values (pg_temp.test_id(60),pg_temp.test_id(4),pg_temp.test_id(10),100,30,'FE course');
set local role authenticated;
select pg_temp.as_user(4);
select pg_temp.tap(pg_temp.raises($q$select public.delete_my_account('oui')$q$,'22023'), 'deletion needs the typed confirmation');
select pg_temp.tap(pg_temp.raises($q$select public.delete_my_account('SUPPRIMER')$q$,'23514'), 'an open order blocks the deletion');
select pg_temp.as_user(2,'aal2');
select pg_temp.tap(pg_temp.raises($q$select public.delete_my_account('SUPPRIMER')$q$,'42501'), 'an admin account cannot delete itself');
select public.admin_review_order(pg_temp.test_id(60),'rejected','Reçu illisible',null);
reset role;
set local role authenticated;
select pg_temp.as_user(4);
select public.delete_my_account('SUPPRIMER');
reset role;
select pg_temp.tap((select count(*)=0 from auth.users where id=pg_temp.test_id(4)), 'the account is deleted');
select pg_temp.tap((select user_id is null and status='rejected' from public.orders where id=pg_temp.test_id(60)),
  'its order history stays, without the account');

rollback;
