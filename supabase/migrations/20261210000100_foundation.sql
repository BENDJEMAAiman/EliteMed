-- Upgrade the live resource/student schema, or initialize an empty Supabase project.
-- Supabase runs a migration in one transaction. Source rows and foreign keys stay intact
-- until the named fixtures have been identified and their dependants checked.
create schema elitemed_legacy;
revoke all on schema elitemed_legacy from public, anon, authenticated, service_role;

do $$
declare
  rel text;
  old_rel regclass;
begin
  foreach rel in array array['admins','students','profiles','resources','orders','panier',
    'review','logs','enrollments','courses','course_resources','course_files'] loop
    old_rel := to_regclass(format('public.%I', rel));
    if old_rel is null then continue; end if;
    -- Remove the explicit Realtime publication membership before moving a source.
    if exists (select 1 from pg_publication_rel pr join pg_publication p on p.oid = pr.prpubid
                where pr.prrelid = old_rel and p.pubname = 'supabase_realtime') then
      execute format('alter publication supabase_realtime drop table %s', old_rel);
    end if;
    execute format('alter table %s set schema elitemed_legacy', old_rel);
    execute format('alter table elitemed_legacy.%I disable trigger user', rel);
    execute format('alter table elitemed_legacy.%I enable row level security', rel);
    execute format('revoke all on elitemed_legacy.%I from public, anon, authenticated, service_role', rel);
  end loop;
end $$;

-- The legacy BEFORE DELETE archive and audit triggers are now disabled on the retired
-- source copies. Internal FK triggers remain enabled. Never cascade into an unknown row.
create function pg_temp.delete_fixtures(target regclass, predicate text)
returns void language plpgsql as $$
declare
  fk record;
  linked boolean;
begin
  if target is null then return; end if;
  for fk in
    select c.conrelid::regclass child,
           string_agg(format('child.%I = src.%I', ca.attname, pa.attname), ' and ' order by k.i) join_expr
    from pg_constraint c
    cross join lateral generate_subscripts(c.conkey, 1) k(i)
    join pg_attribute ca on ca.attrelid = c.conrelid and ca.attnum = c.conkey[k.i]
    join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[k.i]
    where c.contype = 'f' and c.confrelid = target
    group by c.oid, c.conrelid
  loop
    execute format('select exists (select from %s src join %s child on %s where %s)',
                   target, fk.child, fk.join_expr, predicate) into linked;
    if linked then
      raise exception 'Fixture cleanup on % stopped: % still references a selected row', target, fk.child;
    end if;
  end loop;
  execute format('delete from %s src where %s', target, predicate);
end $$;

-- Exact synthetic principals in the supplied export. These remain in auth.users and
-- receive no application profile or privileges. No pattern match against real UUIDs.
create function elitemed_legacy.is_fixture_user(candidate uuid) returns boolean
language sql immutable strict set search_path = '' as $$
  select candidate = any(array[
    'a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002',
    'b0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002',
    'b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000004',
    'b0000000-0000-0000-0000-000000000005','b0000000-0000-0000-0000-000000000006'
  ]::uuid[])
$$;
revoke all on function elitemed_legacy.is_fixture_user(uuid) from public, anon, authenticated, service_role;

create temp table em_fixture_resource(id bigint primary key, filename text) on commit drop;
insert into em_fixture_resource values
  (16,'dental-atlas.pdf'),(17,'pharma-chem.pdf'),(18,'pharmacognosy.pdf'),(19,'patho-summary.pdf'),
  (20,'histology-atlas.pdf'),(21,'biochem-td.pdf'),(22,'physio-tp.pdf'),(23,'physio-course.pdf'),
  (24,'pharmaco-course.pdf'),(25,'oral-surgery.pdf'),(26,'dental-mat-tp.pdf'),(27,'galenic-td.pdf'),
  (28,'anatomy-exam.pdf'),(29,'anatomy-course.pdf'),(30,'micro-exam.pdf');
do $$
begin
  if to_regclass('elitemed_legacy.resources') is not null then
    -- A replaced file on an old ID is real content until reviewed.
    delete from em_fixture_resource s where not exists (
      select 1 from elitemed_legacy.resources r where r.id = s.id
        and r.file_url = 'https://example.com/dummy/' || s.filename
        and r.created_at = timestamptz '2026-11-28 18:15:55.853058+00');
  end if;
end $$;
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.enrollments'),
  $where$src.user_id is null and (src.ref, src.course_id) in (
    ('REF-EM-2026-0415','chimie-biologie'),('REF-EM-2026-0416','physiologie-neuro-anatomie'),
    ('REF-EM-2026-0418','anatomie-osteologie'),('REF-EM-2026-0419','pharmacologie-generale'),
    ('REF-EM-2026-0420','anatomie-dentaire'))$where$);
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.logs'),
  'elitemed_legacy.is_fixture_user(src.staff_id) and elitemed_legacy.is_fixture_user(src.student_id) and src.resource_id in (select id from em_fixture_resource)');
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.review'),
  'elitemed_legacy.is_fixture_user(src.student_id) and src.resource_id in (select id from em_fixture_resource)');
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.panier'),
  'elitemed_legacy.is_fixture_user(src.student_id) and src.resource_id in (select id from em_fixture_resource)');
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.orders'),
  'elitemed_legacy.is_fixture_user(src.student_id) and src.resource_id in (select id from em_fixture_resource)');
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.resources'), 'src.id in (select id from em_fixture_resource)');
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.students'), 'elitemed_legacy.is_fixture_user(src.user_id)');
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.admins'), 'elitemed_legacy.is_fixture_user(src.user_id)');
select pg_temp.delete_fixtures(to_regclass('elitemed_legacy.profiles'), 'elitemed_legacy.is_fixture_user(src.id)');

-- Keep the live keys and existing taxonomy mappings.
create table if not exists public.year (
  id integer generated by default as identity primary key, label text not null
);
create table if not exists public.speciality (
  id integer generated by default as identity primary key, name text not null
);
create table if not exists public.module (
  id integer generated by default as identity primary key, name text not null
);
create table if not exists public.year_speciality (
  year_id integer references public.year(id) on delete cascade,
  speciality_id integer references public.speciality(id) on delete cascade,
  primary key (year_id, speciality_id)
);
create table if not exists public.module_year_speciality (
  module_id integer references public.module(id) on delete cascade,
  year_id integer not null, speciality_id integer not null,
  foreign key (year_id, speciality_id) references public.year_speciality on delete cascade,
  primary key (module_id, year_id, speciality_id)
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '', phone text,
  role text not null default 'student' check (role in ('student','staff','admin')),
  status text not null default 'active' check (btrim(status) <> ''),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.students (
  user_id uuid primary key references auth.users(id) on delete cascade, university text,
  year_id integer, speciality_id integer,
  foreign key (year_id,speciality_id) references public.year_speciality
);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not elitemed_legacy.is_fixture_user(new.id) then
    insert into public.profiles(id, full_name, phone)
    values (new.id, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), new.raw_user_meta_data->>'name',''),
            coalesce(nullif(new.raw_user_meta_data->>'phone',''),nullif(new.phone,'')))
    on conflict (id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
-- Retain unrelated Auth integrations. Replace any old trigger for this same function.
do $$
declare hook record;
begin
  for hook in select tgname from pg_trigger where tgrelid = 'auth.users'::regclass
    and tgfoid = 'public.handle_new_user()'::regprocedure and not tgisinternal loop
    execute format('drop trigger %I on auth.users', hook.tgname);
  end loop;
end $$;
create trigger elitemed_auth_profile after insert on auth.users
for each row execute function public.handle_new_user();

insert into public.profiles(id,full_name,phone,created_at)
select id, coalesce(nullif(raw_user_meta_data->>'full_name',''),raw_user_meta_data->>'name',''),
       coalesce(nullif(raw_user_meta_data->>'phone',''),nullif(phone,'')), coalesce(created_at,now())
from auth.users where not elitemed_legacy.is_fixture_user(id);
do $$
begin
  if to_regclass('elitemed_legacy.profiles') is not null then
    update public.profiles p
       set full_name = coalesce(nullif(to_jsonb(s)->>'full_name',''),nullif(to_jsonb(s)->>'name',''),p.full_name),
           phone = coalesce(nullif(s.phone,''),p.phone),
           role = coalesce(to_jsonb(s)->>'role','student'),
           status = coalesce(to_jsonb(s)->>'status','active'),
           created_at = coalesce(s.created_at,p.created_at),
           updated_at = coalesce((to_jsonb(s)->>'updated_at')::timestamptz,s.created_at,p.updated_at)
      from elitemed_legacy.profiles s where p.id = s.id;
  end if;
  if to_regclass('elitemed_legacy.admins') is not null then
    update public.profiles set role = 'admin' where id in (select user_id from elitemed_legacy.admins);
  end if;
  if to_regclass('elitemed_legacy.students') is not null then
    insert into public.students(user_id, university, year_id, speciality_id)
    select s.user_id,s.university,s.year_id,s.speciality_id from elitemed_legacy.students s
    join public.profiles p on p.id=s.user_id;
  end if;
end $$;

create function elitemed_legacy.guard_profile_update() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.id <> old.id or (current_user in ('authenticated','anon')
      and (new.role,new.status,new.created_at) is distinct from (old.role,old.status,old.created_at)) then
    raise exception 'Profile identity and account privileges are protected' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_profile_update before update on public.profiles
for each row execute function elitemed_legacy.guard_profile_update();

create table public.bundles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (btrim(slug) <> ''), title text not null check (btrim(title) <> ''),
  description text not null default '', faculty text, faculty_name text, year_label text, cover_path text,
  price numeric(12,2) not null check (price >= 0),
  access_days integer not null default 365 check (access_days > 0),
  is_published boolean not null default false, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.bundle_targets (
  bundle_id uuid references public.bundles on delete cascade, year_id integer not null, speciality_id integer not null,
  primary key (bundle_id,year_id,speciality_id),
  foreign key (year_id,speciality_id) references public.year_speciality
);
create table public.bundle_items (
  id uuid primary key default gen_random_uuid(), bundle_id uuid not null references public.bundles on delete cascade,
  module_id integer references public.module, title text not null check (btrim(title) <> ''),
  kind text not null check (kind in ('course','td','tp','exam','summary','qcm','other')),
  media_type text not null check (media_type in ('pdf','video','audio','image','document','other')),
  position integer not null default 0 check (position >= 0), is_published boolean not null default false,
  created_at timestamptz not null default now()
);
create index bundle_items_bundle_idx on public.bundle_items(bundle_id,position);
create table public.item_assets (
  id uuid primary key default gen_random_uuid(), item_id uuid not null references public.bundle_items on delete cascade,
  storage_path text not null unique check (
    btrim(storage_path) = storage_path and storage_path <> '' and
    storage_path !~ '(^/|/$|//|(^|/)[.]{1,2}(/|$)|[[:cntrl:]]|^[A-Za-z][A-Za-z0-9+.-]*:)' and
    strpos(storage_path,chr(92)) = 0),
  mime_type text not null check (mime_type like '%/%'), created_at timestamptz not null default now()
);
create index item_assets_item_idx on public.item_assets(item_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique default ('EM-' || upper(replace(gen_random_uuid()::text,'-',''))),
  user_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','submitted','approved','rejected','expired')),
  payment_method text check (payment_method in ('cash','ccp','baridimob')),
  proof_channel text check (proof_channel in ('upload','whatsapp','telegram')),
  proof_path text, proof_bucket text not null default 'proofs' check (proof_bucket in ('proofs','receipts')),
  reviewed_by uuid references auth.users(id) on delete set null, reviewed_at timestamptz, review_note text,
  duration_override integer check (duration_override > 0),
  legacy_source text check (legacy_source in ('enrollments','orders')),
  student_name text, student_phone text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours'),
  check (payment_method is not null or legacy_source is not null),
  check (proof_bucket = 'proofs' or legacy_source = 'enrollments'),
  unique (id,user_id)
);
create index orders_owner_idx on public.orders(user_id,created_at desc);
create index orders_expiry_idx on public.orders(expires_at) where status in ('pending','submitted');
create table public.order_items (
  id uuid primary key default gen_random_uuid(), order_id uuid not null, user_id uuid not null,
  bundle_id uuid not null references public.bundles on delete restrict, is_open boolean not null default true,
  unit_price numeric(12,2) not null check (unit_price >= 0), access_days integer not null check (access_days>0),
  title text not null, unique (order_id,bundle_id),
  foreign key (order_id,user_id) references public.orders(id,user_id) on delete restrict
);
create table public.entitlements (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  bundle_id uuid not null references public.bundles on delete restrict, unique(user_id,bundle_id),
  starts_at timestamptz not null default now(), expires_at timestamptz, revoked_at timestamptz,
  source_order_id uuid references public.orders on delete restrict, granted_by uuid references auth.users on delete set null,
  change_reason text, created_at timestamptz not null default now(), check (expires_at is null or expires_at > starts_at)
);
create table public.panier (
  user_id uuid references auth.users(id) on delete cascade, item_id uuid references public.bundle_items on delete cascade,
  added_at timestamptz not null default now(), primary key(user_id,item_id)
);
create table public.review (
  user_id uuid references auth.users(id) on delete cascade, item_id uuid references public.bundle_items on delete cascade,
  rating integer check (rating between 1 and 5), comment text,
  created_at timestamptz not null default now(), primary key(user_id,item_id)
);
create table public.logs (
  id bigint generated always as identity primary key, staff_id uuid references auth.users(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete restrict,
  item_id uuid references public.bundle_items on delete restrict, action text, handled_at timestamptz not null default now()
);
create index logs_owner_idx on public.logs(user_id,handled_at desc);
create table public.access_log (
  id bigint generated always as identity primary key, user_id uuid not null references auth.users on delete restrict,
  asset_id uuid not null references public.item_assets on delete restrict, created_at timestamptz not null default now()
);
create index access_log_owner_idx on public.access_log(user_id,created_at desc);
create table public.admin_invites (
  id uuid primary key default gen_random_uuid(), token_hash bytea not null unique check (octet_length(token_hash)=32),
  created_by uuid not null references auth.users on delete restrict, created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at>created_at), redeemed_by uuid references auth.users on delete restrict,
  redeemed_at timestamptz, check ((redeemed_by is null) = (redeemed_at is null))
);
create table if not exists public.app_settings (
  key text primary key, value jsonb not null, updated_at timestamptz not null default now()
);
create table if not exists public.audit_log (
  id bigint generated always as identity primary key, created_at timestamptz not null default now(), actor_id uuid,
  action text not null, entity text not null, entity_id text not null, old_data jsonb, new_data jsonb, reason text
);
create index if not exists audit_log_entity_idx on public.audit_log(entity,entity_id);
create index if not exists audit_log_created_idx on public.audit_log(created_at desc);

-- Only empty resets need these definitions. Existing archive tables receive no DML.
create table if not exists public.archive_orders (
  archive_id bigint generated always as identity primary key, student_id uuid, student_name text,
  resource_id bigint, resource_name text, status text, payment_method text, price_paid numeric(10,2),
  ordered_at timestamptz, archived_at timestamptz not null default now(), archived_by uuid default auth.uid()
);
create table if not exists public.archive_logs (
  archive_id bigint generated always as identity primary key, staff_id uuid, staff_name text,
  student_id uuid, resource_id bigint, resource_name text, action text, handled_at timestamptz,
  archived_at timestamptz not null default now(), archived_by uuid default auth.uid()
);
create table if not exists public.archive_review (
  archive_id bigint generated always as identity primary key, student_id uuid, resource_id bigint,
  resource_name text, rating integer, comment text, created_at timestamptz,
  archived_at timestamptz not null default now(), archived_by uuid default auth.uid()
);
create table if not exists public.archive_resources (
  archive_id bigint generated always as identity primary key, resource_id bigint not null,
  name text, module_id integer, module_name text, type text, file_url text, price numeric(10,2),
  created_at timestamptz, archived_at timestamptz not null default now(), archived_by uuid default auth.uid()
);

-- Import real records. External URLs stay solely in the protected source data.
-- Older installations may have a real courses table. Only those published offerings
-- retain publication; transaction records alone cannot prove a bundle is still offered.
do $$
begin
  if to_regclass('elitemed_legacy.courses') is not null then
    insert into public.bundles(slug,title,faculty,faculty_name,year_label,price,is_published,created_at,updated_at)
    select id,title,faculty,faculty_name,year_label,price,published,created_at,updated_at
    from elitemed_legacy.courses;
  end if;
  if to_regclass('elitemed_legacy.enrollments') is not null then
    if exists (select 1 from elitemed_legacy.enrollments e left join public.profiles p on p.id=e.user_id
               where p.id is null) then
      raise exception 'An enrollment outside the five known fixtures has no real account. Resolve the owner before migration.';
    end if;
    insert into public.bundles(slug,title,year_label,price)
    select distinct on (course_id) course_id,course_title,level_label,price
    from elitemed_legacy.enrollments order by course_id, created_at desc,id
    on conflict (slug) do nothing;

    insert into public.orders(id,ref,user_id,status,proof_channel,proof_path,proof_bucket,
      reviewed_by,reviewed_at,review_note,student_name,student_phone,legacy_source,created_at,updated_at,expires_at)
    select e.id,e.ref,e.user_id,
      case e.status when 'en_attente' then 'pending' when 'confirme' then 'submitted'
                    when 'paye' then 'approved' when 'rejete' then 'rejected' end,
      e.receipt_channel,to_jsonb(e)->>'receipt_path',
      case when to_jsonb(e)->>'receipt_path' is null then 'proofs' else 'receipts' end,
      (to_jsonb(e)->>'reviewed_by')::uuid,(to_jsonb(e)->>'reviewed_at')::timestamptz,to_jsonb(e)->>'review_note',
      e.student_name,e.student_phone,'enrollments',e.created_at,e.updated_at,
      greatest(e.created_at,now()) + interval '48 hours'
    from elitemed_legacy.enrollments e;
    insert into public.order_items(order_id,user_id,bundle_id,unit_price,access_days,title,is_open)
    select e.id,e.user_id,b.id,e.price,b.access_days,e.course_title,e.status in ('en_attente','confirme')
    from elitemed_legacy.enrollments e join public.bundles b on b.slug=e.course_id;
  end if;
end $$;

-- Each surviving legacy resource was purchased individually. Import it as its own
-- draft bundle with one material. Retain the old integer-to-UUID mapping for support.
create table elitemed_legacy.resource_map (
  resource_id bigint primary key, bundle_id uuid not null unique, item_id uuid not null unique
);
alter table elitemed_legacy.resource_map enable row level security;
do $$
begin
  if to_regclass('elitemed_legacy.resources') is not null then
    insert into elitemed_legacy.resource_map select id,gen_random_uuid(),gen_random_uuid() from elitemed_legacy.resources;
    insert into public.bundles(id,slug,title,price,created_at,updated_at)
    select m.bundle_id,'resource-'||r.id,coalesce(nullif(btrim(r.name),''),'Resource '||r.id),r.price,r.created_at,r.created_at
    from elitemed_legacy.resources r join elitemed_legacy.resource_map m on m.resource_id=r.id;
    insert into public.bundle_items(id,bundle_id,module_id,title,kind,media_type,created_at)
    select m.item_id,m.bundle_id,r.module_id,b.title,coalesce(r.type,'other'),
      case when lower(r.file_url) like '%.pdf' then 'pdf'
           when lower(r.file_url) ~ '[.](mp4|webm|mov)$' then 'video'
           when lower(r.file_url) ~ '[.](mp3|wav|ogg)$' then 'audio'
           when lower(r.file_url) ~ '[.](jpg|jpeg|png|webp)$' then 'image' else 'other' end,r.created_at
    from elitemed_legacy.resources r join elitemed_legacy.resource_map m on m.resource_id=r.id
    join public.bundles b on b.id=m.bundle_id;
    insert into public.bundle_targets(bundle_id,year_id,speciality_id)
    select m.bundle_id,t.year_id,t.speciality_id from elitemed_legacy.resources r
    join elitemed_legacy.resource_map m on m.resource_id=r.id
    join public.module_year_speciality t on t.module_id=r.module_id;
    -- A verified object name in the destination bucket is the only usable asset.
    insert into public.item_assets(item_id,storage_path,mime_type)
    select m.item_id,o.name,coalesce(nullif(o.metadata->>'mimetype',''),'application/octet-stream')
    from elitemed_legacy.resources r join elitemed_legacy.resource_map m on m.resource_id=r.id
    join storage.objects o on o.bucket_id='content' and o.name=r.file_url;
  end if;
end $$;
create temp table em_order_map (
  user_id uuid not null, resource_id bigint not null, order_id uuid not null unique, primary key(user_id,resource_id)
) on commit drop;
do $$
begin
  if to_regclass('elitemed_legacy.orders') is not null then
    insert into em_order_map select student_id,resource_id,gen_random_uuid() from elitemed_legacy.orders;
    insert into public.orders(id,user_id,status,payment_method,legacy_source,created_at,updated_at,expires_at)
    select m.order_id,o.student_id,
      case o.status when 'pending' then 'pending' when 'confirmed' then 'approved'
                    when 'rejected' then 'rejected' when 'cancelled' then 'expired' end,
      o.payment_method,'orders',o.ordered_at,o.ordered_at,greatest(o.ordered_at,now())+interval '48 hours'
    from elitemed_legacy.orders o join em_order_map m on (m.user_id,m.resource_id)=(o.student_id,o.resource_id);
    insert into public.order_items(order_id,user_id,bundle_id,unit_price,access_days,title,is_open)
    select m.order_id,m.user_id,b.id,o.price_paid,b.access_days,b.title,o.status='pending'
    from elitemed_legacy.orders o join em_order_map m on (m.user_id,m.resource_id)=(o.student_id,o.resource_id)
    join elitemed_legacy.resource_map r on r.resource_id=m.resource_id join public.bundles b on b.id=r.bundle_id;
  end if;
  if to_regclass('elitemed_legacy.panier') is not null then
    insert into public.panier(user_id,item_id,added_at) select p.student_id,m.item_id,p.added_at
    from elitemed_legacy.panier p left join elitemed_legacy.resource_map m on m.resource_id=p.resource_id;
  end if;
  if to_regclass('elitemed_legacy.review') is not null then
    insert into public.review(user_id,item_id,rating,comment,created_at) select r.student_id,m.item_id,r.rating,r.comment,r.created_at
    from elitemed_legacy.review r left join elitemed_legacy.resource_map m on m.resource_id=r.resource_id;
  end if;
  if to_regclass('elitemed_legacy.logs') is not null then
    insert into public.logs(staff_id,user_id,item_id,action,handled_at) select l.staff_id,l.student_id,m.item_id,l.action,l.handled_at
    from elitemed_legacy.logs l left join elitemed_legacy.resource_map m on m.resource_id=l.resource_id;
  end if;
end $$;
-- Historical paid access had no end date. Keep the earliest grant start and latest
-- associated approved purchase when more than one old transaction granted the same access.
insert into public.entitlements(user_id,bundle_id,starts_at,source_order_id,granted_by,change_reason)
select distinct on (o.user_id,i.bundle_id) o.user_id,i.bundle_id,
  min(coalesce(o.reviewed_at,o.created_at)) over (partition by o.user_id,i.bundle_id),
  o.id,o.reviewed_by,'Migrated existing paid access'
from public.orders o join public.order_items i on i.order_id=o.id where o.status='approved'
order by o.user_id,i.bundle_id,coalesce(o.reviewed_at,o.created_at) desc,o.id;

-- Assert conversion counts before retiring the old API.
do $$
declare old_count bigint; migrated_count bigint; rel text;
begin
  foreach rel in array array['enrollments','orders'] loop
    if to_regclass(format('elitemed_legacy.%I',rel)) is null then continue; end if;
    execute format('select count(*) from elitemed_legacy.%I',rel) into old_count;
    select count(*) into migrated_count from public.orders o join public.order_items i on i.order_id=o.id
      where o.legacy_source=rel;
    if old_count <> migrated_count then raise exception 'Missing migrated % order items',rel; end if;
  end loop;
  if exists (select 1 from public.order_items where is_open group by user_id,bundle_id having count(*)>1) then
    raise exception 'Multiple open orders for the same account and bundle: reconcile the live orders before migrating.';
  end if;
end $$;

-- Move obsolete callable APIs out of PostgREST. Storage policies from the old receipts
-- and course-files buckets are removed in the access migration.
do $$
declare fn regprocedure;
begin
  for fn in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in ('is_privileged','archived_resource_name','trg_admins_sync','trg_archive_log',
      'trg_archive_order','trg_archive_resource','trg_archive_review','trg_logs_immutable','trg_module_delete_cascade',
      'trg_orders_guard','trg_orders_log','trg_orders_purge_cancelled','trg_orders_reorder_rejected',
      'trg_panier_no_duplicate','trg_profiles_guard','trg_resource_requires_module','trg_review_check','trg_students_check',
      'admin_review_enrollment','has_course_access','enrollments_before_insert','enrollments_before_update',
      'enrollments_audit','audit_course_change','session_status','session_is_active','claim_session','admin_reset_devices',
      'admin_users_overview','admin_studio_stats') loop
    execute format('revoke all on function %s from public,anon,authenticated,service_role',fn);
    execute format('alter function %s set schema elitemed_legacy',fn);
  end loop;
end $$;
-- The original module deletion trigger targeted the retired public.resources table.
-- All current module references have declarative FKs.
drop trigger if exists trg_module_delete_cascade on public.module;

-- New tables start closed before later migrations install RPC grants and policies.
do $$
declare rel text;
begin
  foreach rel in array array['profiles','students','year','speciality','module','year_speciality','module_year_speciality',
    'bundles','bundle_targets','bundle_items','item_assets','orders','order_items','panier','review','logs',
    'entitlements','access_log','admin_invites','app_settings','audit_log',
    'archive_orders','archive_resources','archive_review','archive_logs'] loop
    execute format('alter table public.%I enable row level security',rel);
    execute format('revoke all on public.%I from public,anon,authenticated',rel);
  end loop;
end $$;
revoke all on all tables in schema elitemed_legacy from public,anon,authenticated,service_role;
revoke all on all sequences in schema elitemed_legacy from public,anon,authenticated,service_role;
