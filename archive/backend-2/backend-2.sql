-- =====================================================================
-- EliteMed — backend (2/2) : sessions & appareils, fichiers sécurisés,
-- statistiques du studio, audit étendu.
-- À exécuter APRÈS supabase/backend.sql. Idempotent.
--
--   S-24   un seul appareil actif par étudiant + limite d'appareils enregistrés
--   US-14  fichiers PDF dans un stockage privé, servis par liens signés de 60 s
--   US-09  statistiques du studio admin
--   US-18  audit des changements de catalogue, de fichiers et d'appareils
-- =====================================================================

-- 0) Réglages ---------------------------------------------------------
create table if not exists public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;

drop policy if exists "reglages: admins gèrent" on public.app_settings;
create policy "reglages: admins gèrent"
  on public.app_settings for all
  using (public.is_admin())
  with check (public.is_admin());

-- Nombre maximal d'appareils enregistrés par étudiant (modifiable par un admin)
insert into public.app_settings (key, value) values ('max_devices', '2'::jsonb)
on conflict (key) do nothing;

-- 1) Appareils et session active ----------------------------------------
create table if not exists public.user_devices (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  device_id     text not null,
  label         text,
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  unique (user_id, device_id)
);

alter table public.user_devices enable row level security;

drop policy if exists "appareils: lire les siens" on public.user_devices;
create policy "appareils: lire les siens"
  on public.user_devices for select
  using (user_id = auth.uid());

drop policy if exists "appareils: admins lisent" on public.user_devices;
create policy "appareils: admins lisent"
  on public.user_devices for select
  using (public.is_admin());

create table if not exists public.active_sessions (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  session_id text not null,
  device_id  text not null,
  updated_at timestamptz not null default now()
);

alter table public.active_sessions enable row level security;

drop policy if exists "sessions: admins lisent" on public.active_sessions;
create policy "sessions: admins lisent"
  on public.active_sessions for select
  using (public.is_admin());

-- 'ok' | 'replaced' (ouverte ailleurs) | 'unclaimed' (jamais enregistrée) | 'anonymous'
create or replace function public.session_status()
returns text
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  uid uuid := auth.uid();
  sid text := auth.jwt() ->> 'session_id';
  cur text;
begin
  if uid is null then return 'anonymous'; end if;
  if public.is_admin() then return 'ok'; end if;
  -- Jeton sans identifiant de session : on ne peut pas appliquer la règle.
  if sid is null then return 'ok'; end if;

  select session_id into cur from public.active_sessions where user_id = uid;
  if cur is null then return 'unclaimed'; end if;
  if cur = sid then return 'ok'; end if;
  return 'replaced';
end;
$$;

revoke all on function public.session_status() from public, anon;
grant execute on function public.session_status() to authenticated;

create or replace function public.session_is_active()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.session_status() = 'ok';
$$;

revoke all on function public.session_is_active() from public, anon;
grant execute on function public.session_is_active() to authenticated;

-- Appelée par le site juste après une connexion : enregistre l'appareil
-- (dans la limite autorisée) et fait de cette session la seule active.
create or replace function public.claim_session(p_device_id text, p_device_label text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid  uuid := auth.uid();
  sid  text := auth.jwt() ->> 'session_id';
  maxd integer;
  cnt  integer;
begin
  if uid is null then
    raise exception 'Non authentifié.' using errcode = '28000';
  end if;
  if public.is_admin() or sid is null then
    return jsonb_build_object('status', 'ok');
  end if;
  if coalesce(btrim(p_device_id), '') = '' or length(p_device_id) > 100 then
    raise exception 'Appareil invalide.' using errcode = 'P0001';
  end if;

  select coalesce((value #>> '{}')::integer, 2) into maxd
  from public.app_settings where key = 'max_devices';
  maxd := coalesce(maxd, 2);

  if exists (select 1 from public.user_devices where user_id = uid and device_id = p_device_id) then
    update public.user_devices
       set last_seen_at = now(),
           label = coalesce(left(p_device_label, 120), label)
     where user_id = uid and device_id = p_device_id;
  else
    select count(*) into cnt from public.user_devices where user_id = uid;
    if cnt >= maxd then
      return jsonb_build_object('status', 'device_limit', 'max', maxd);
    end if;
    insert into public.user_devices (user_id, device_id, label)
    values (uid, p_device_id, left(p_device_label, 120));
  end if;

  insert into public.active_sessions (user_id, session_id, device_id)
  values (uid, sid, p_device_id)
  on conflict (user_id) do update
    set session_id = excluded.session_id,
        device_id  = excluded.device_id,
        updated_at = now();

  return jsonb_build_object('status', 'ok');
end;
$$;

revoke all on function public.claim_session(text, text) from public, anon;
grant execute on function public.claim_session(text, text) to authenticated;

-- Admin : libère tous les appareils d'un étudiant (appareil perdu, changement de téléphone…)
create or replace function public.admin_reset_devices(p_user_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Accès réservé aux administrateurs.' using errcode = '42501';
  end if;

  delete from public.user_devices   where user_id = p_user_id;
  delete from public.active_sessions where user_id = p_user_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, reason)
  values (auth.uid(), 'devices.reset', 'user', p_user_id::text, nullif(btrim(p_reason), ''));
end;
$$;

revoke all on function public.admin_reset_devices(uuid, text) from public, anon;
grant execute on function public.admin_reset_devices(uuid, text) to authenticated;

-- L'accès au contenu exige maintenant la session active (S-24), en plus du paiement.
create or replace function public.has_course_access(p_course_id text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select public.is_admin()
      or (
        public.session_is_active()
        and exists (
          select 1
          from public.enrollments e
          where e.user_id = auth.uid()
            and e.course_id = p_course_id
            and e.status = 'paye'
        )
      );
$$;

revoke all on function public.has_course_access(text) from public, anon;
grant execute on function public.has_course_access(text) to authenticated;

-- 2) Fichiers de cours (lecteur sécurisé) ----------------------------------
create table if not exists public.course_files (
  id           uuid primary key default gen_random_uuid(),
  course_id    text not null references public.courses(id) on delete cascade,
  title        text not null,
  storage_path text not null unique,
  size_bytes   bigint,
  position     integer not null default 0,
  created_at   timestamptz not null default now()
);

create index if not exists course_files_course_idx on public.course_files (course_id, position);

alter table public.course_files enable row level security;

drop policy if exists "fichiers: lecture si accès" on public.course_files;
create policy "fichiers: lecture si accès"
  on public.course_files for select
  using (public.has_course_access(course_id));

drop policy if exists "fichiers: admins gèrent" on public.course_files;
create policy "fichiers: admins gèrent"
  on public.course_files for all
  using (public.is_admin())
  with check (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('course-files', 'course-files', false, 52428800, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Un étudiant ne peut générer un lien signé que pour un fichier de SA formation payée.
drop policy if exists "fichiers: lecture si accès" on storage.objects;
create policy "fichiers: lecture si accès"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'course-files'
    and (
      public.is_admin()
      or exists (
        select 1 from public.course_files f
        where f.storage_path = objects.name
          and public.has_course_access(f.course_id)
      )
    )
  );

drop policy if exists "fichiers: admins déposent" on storage.objects;
create policy "fichiers: admins déposent"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'course-files' and public.is_admin());

drop policy if exists "fichiers: admins modifient" on storage.objects;
create policy "fichiers: admins modifient"
  on storage.objects for update to authenticated
  using (bucket_id = 'course-files' and public.is_admin())
  with check (bucket_id = 'course-files' and public.is_admin());

drop policy if exists "fichiers: admins suppriment" on storage.objects;
create policy "fichiers: admins suppriment"
  on storage.objects for delete to authenticated
  using (bucket_id = 'course-files' and public.is_admin());

-- 3) Audit des changements de catalogue / fichiers / liens --------------------
create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  rec jsonb;
  pk  text;
begin
  -- Seules les actions d'un utilisateur connecté sont tracées (pas le SQL Editor).
  if auth.uid() is null then
    return coalesce(new, old);
  end if;

  rec := to_jsonb(coalesce(new, old));
  pk  := coalesce(rec ->> 'id', rec ->> 'course_id');

  insert into public.audit_log (actor_id, action, entity, entity_id, old_data, new_data)
  values (
    auth.uid(),
    tg_table_name || '.' || lower(tg_op),
    tg_table_name,
    pk,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );

  return coalesce(new, old);
end;
$$;

drop trigger if exists courses_audit on public.courses;
create trigger courses_audit
  after insert or update or delete on public.courses
  for each row execute function public.audit_row_change();

drop trigger if exists course_resources_audit on public.course_resources;
create trigger course_resources_audit
  after insert or update or delete on public.course_resources
  for each row execute function public.audit_row_change();

drop trigger if exists course_files_audit on public.course_files;
create trigger course_files_audit
  after insert or update or delete on public.course_files
  for each row execute function public.audit_row_change();

-- 4) Statistiques du studio (admin) -------------------------------------------
create or replace function public.admin_studio_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Accès réservé aux administrateurs.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'pending',       count(*) filter (where status = 'en_attente'),
    'confirmed',     count(*) filter (where status = 'confirme'),
    'paid',          count(*) filter (where status = 'paye'),
    'rejected',      count(*) filter (where status = 'rejete'),
    'revenue_total', coalesce(sum(price) filter (where status = 'paye'), 0),
    'revenue_30d',   coalesce(sum(price) filter (
                       where status = 'paye'
                         and coalesce(reviewed_at, created_at) >= now() - interval '30 days'), 0)
  )
  into result
  from public.enrollments;

  result := result || jsonb_build_object(
    'students',        (select count(*) from public.profiles),
    'new_students_7d', (select count(*) from public.profiles
                         where created_at >= now() - interval '7 days'),
    'top_courses',     coalesce((
      select jsonb_agg(t)
      from (
        select course_title, count(*) as paid
        from public.enrollments
        where status = 'paye'
        group by course_title
        order by count(*) desc, course_title
        limit 5
      ) t
    ), '[]'::jsonb)
  );

  return result;
end;
$$;

revoke all on function public.admin_studio_stats() from public, anon;
grant execute on function public.admin_studio_stats() to authenticated;

-- Vue d'ensemble des comptes : on ajoute le nombre d'appareils enregistrés.
drop function if exists public.admin_users_overview();
create function public.admin_users_overview()
returns table (
  user_id            uuid,
  email              text,
  full_name          text,
  phone              text,
  created_at         timestamptz,
  last_sign_in_at    timestamptz,
  total_enrollments  bigint,
  paid_enrollments   bigint,
  devices            bigint
)
language plpgsql
security definer
set search_path = public, auth
stable
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Accès réservé aux administrateurs.' using errcode = '42501';
  end if;

  return query
    select u.id,
           u.email::text,
           p.full_name,
           p.phone,
           u.created_at,
           u.last_sign_in_at,
           (select count(*) from public.enrollments e where e.user_id = u.id),
           (select count(*) from public.enrollments e where e.user_id = u.id and e.status = 'paye'),
           (select count(*) from public.user_devices d where d.user_id = u.id)
    from auth.users u
    left join public.profiles p on p.id = u.id
    order by u.created_at desc;
end;
$$;

revoke all on function public.admin_users_overview() from public, anon;
grant execute on function public.admin_users_overview() to authenticated;
