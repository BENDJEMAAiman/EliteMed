-- Admin key: an optional key typed at sign-up or sign-in that gives the account the admin role.
--
-- Only the SHA-256 hash of the key is stored, in the private schema (never readable through
-- the API). The key itself is never in the repository or the frontend. Set or change it from
-- the Supabase SQL Editor (see docs/ADMIN-KEY.md):
--   select elitemed_private.set_admin_key_hash('<64 hex characters>');   -- store a new hash
--   select elitemed_private.disable_admin_key();                          -- turn the key off
--
-- A new admin still has to set up the authenticator app (aal2) before any admin page or
-- admin function works: require_admin() is unchanged.
-- Attempts are limited to 5 wrong keys per account per hour, and 50 wrong keys per hour
-- in total, after which the key is refused for everyone until the hour passes.

create table elitemed_private.admin_key (
  id boolean primary key default true check (id),
  key_hash bytea not null check (octet_length(key_hash) = 32),
  enabled boolean not null default true,
  uses integer not null default 0,
  updated_at timestamptz not null default now()
);
create table elitemed_private.admin_key_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  succeeded boolean not null,
  created_at timestamptz not null default now()
);
create index admin_key_attempts_recent_idx on elitemed_private.admin_key_attempts (created_at desc, user_id);
revoke all on elitemed_private.admin_key, elitemed_private.admin_key_attempts from public, anon, authenticated;

create function elitemed_private.set_admin_key_hash(p_hash_hex text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_hash_hex is null or lower(p_hash_hex) !~ '^[0-9a-f]{64}$' then
    raise exception 'Give the SHA-256 hash of the key as 64 hexadecimal characters.' using errcode = '22023';
  end if;
  insert into elitemed_private.admin_key (id, key_hash, enabled, uses, updated_at)
  values (true, decode(lower(p_hash_hex), 'hex'), true, 0, now())
  on conflict (id) do update set key_hash = excluded.key_hash, enabled = true, uses = 0, updated_at = now();
end;
$$;
create function elitemed_private.disable_admin_key()
returns void language sql security definer set search_path = '' as $$
  update elitemed_private.admin_key set enabled = false, updated_at = now();
$$;
revoke all on function elitemed_private.set_admin_key_hash(text), elitemed_private.disable_admin_key()
  from public, anon, authenticated, service_role;

-- Returns true when the role was granted, false for a wrong key. A wrong key does not raise,
-- so the failed attempt stays recorded for the rate limit.
create function public.redeem_admin_key(p_key text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  caller_role text;
  stored record;
  given text := btrim(coalesce(p_key, ''));
begin
  select p.role into caller_role from public.profiles p
  where p.id = caller_id and p.status = 'active' for update;
  if not found then raise exception 'An active account is required.' using errcode = '42501'; end if;
  if caller_role = 'admin' then raise exception 'This account already has the admin role.' using errcode = '22023'; end if;

  if (select count(*) from elitemed_private.admin_key_attempts a
      where a.user_id = caller_id and not a.succeeded and a.created_at > now() - interval '1 hour') >= 5
     or (select count(*) from elitemed_private.admin_key_attempts a
      where not a.succeeded and a.created_at > now() - interval '1 hour') >= 50 then
    raise exception using errcode = 'P0001', message = 'rate_limited';
  end if;

  select k.key_hash, k.enabled into stored from elitemed_private.admin_key k where k.id for update;
  if not found or not stored.enabled or char_length(given) not between 16 and 200
     or stored.key_hash <> sha256(convert_to(given, 'UTF8')) then
    insert into elitemed_private.admin_key_attempts (user_id, succeeded) values (caller_id, false);
    return false;
  end if;

  insert into elitemed_private.admin_key_attempts (user_id, succeeded) values (caller_id, true);
  update elitemed_private.admin_key set uses = uses + 1 where id;
  update public.profiles set role = 'admin' where id = caller_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, new_data, reason)
  values (caller_id, 'account.admin_key_used', 'profiles', caller_id::text,
          jsonb_build_object('role', 'admin'), 'Rôle administrateur obtenu avec la clé administrateur');
  return true;
end;
$$;
revoke all on function public.redeem_admin_key(text) from public, anon, authenticated, service_role;
grant execute on function public.redeem_admin_key(text) to authenticated;
