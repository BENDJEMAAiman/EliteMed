-- Admins no longer need the authenticator app (MFA, aal2).
--
-- M1  is_admin() only checks that the signed-in account is an active admin. Every admin
--     RPC, RLS policy and storage policy goes through is_admin() or require_admin(), so
--     they all follow. Admin accounts remain protected by their password, the admin role
--     that only the SQL editor, an invite or the admin key can give, the per-account
--     session limit and the audit journal.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

create or replace function elitemed_private.require_admin()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'An active administrator account is required.' using errcode = '42501';
  end if;
end;
$$;

notify pgrst, 'reload schema';
