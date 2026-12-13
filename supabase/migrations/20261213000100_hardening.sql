-- Hardening pass on the checkout, delivery and review surfaces.
-- A1  redeem_admin_invite compared the SQL keyword CURRENT_ROLE instead of the profile role.
-- A2  asset tickets stay usable for a few hours after their first opening (seek in audio/video).
-- A3  entitlements join the supabase_realtime publication.
-- A4  reviewer identities are no longer readable by other users.

-- A1 ---------------------------------------------------------------------------------
-- "current_role" is a reserved SQL function (the database role, e.g. 'authenticated').
-- Inside the function it shadowed the intended variable, so the profile role was never
-- compared and an existing admin could redeem a second invite.
create or replace function public.redeem_admin_invite(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  caller_role text;
begin
  select p.role into caller_role from public.profiles p
  where p.id = caller_id and p.status = 'active' for update;
  if not found then raise exception 'An active account is required.' using errcode = '42501'; end if;
  if caller_role = 'admin' then raise exception 'This account already has the admin role.' using errcode = '22023'; end if;
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid or expired invite.' using errcode = '22023';
  end if;
  -- The conditional update locks the token and rechecks after concurrent redemption.
  update public.admin_invites set redeemed_at = statement_timestamp(), redeemed_by = caller_id
  where token_hash = sha256(convert_to(p_token, 'UTF8')) and redeemed_at is null
    and expires_at > statement_timestamp();
  if not found then raise exception 'Invalid or expired invite.' using errcode = '22023'; end if;
  update public.profiles set role = 'admin' where id = caller_id;
end;
$$;

-- A2 ---------------------------------------------------------------------------------
-- A ticket is issued with a 60 second window in which it must be opened. The first
-- opening extends it, so range requests made later by a media player still work.
-- Entitlement, account status and publication are re-checked on every request.
create or replace function public.open_asset_ticket(p_ticket text)
returns table(viewer_id uuid, asset_path text, asset_mime text, item_media text)
language plpgsql security definer set search_path = '' as $$
declare
  given_hash bytea;
  issued record;
begin
  if p_ticket is null or p_ticket !~ '^[0-9a-f]{64}$' then return; end if;
  given_hash := sha256(convert_to(p_ticket, 'UTF8'));
  select t.user_id, a.id as asset_id, a.storage_path, a.mime_type, i.media_type
  into issued
  from elitemed_private.asset_tickets t
  join public.profiles p on p.id = t.user_id and p.status = 'active'
  join public.item_assets a on a.id = t.asset_id
  join public.bundle_items i on i.id = a.item_id
  where t.token_hash = given_hash and t.valid_until > clock_timestamp()
    and ((t.admin_session and p.role = 'admin')
      or (i.is_published and elitemed_private.user_has_entitlement(t.user_id, i.bundle_id)));
  if not found then return; end if;

  -- Video range requests and concurrent browser fetches count as one opening.
  update elitemed_private.asset_tickets
  set opened_at = clock_timestamp(), valid_until = clock_timestamp() + interval '4 hours'
  where token_hash = given_hash and opened_at is null;
  if found then
    insert into public.access_log(user_id, asset_id) values (issued.user_id, issued.asset_id);
  end if;
  return query select issued.user_id, issued.storage_path::text, issued.mime_type::text, issued.media_type::text;
end;
$$;
comment on table elitemed_private.asset_tickets is
  'Delivery tickets. valid_until is 60 seconds after issue until the first opening, then 4 hours.';

-- A3 ---------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables)
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                     and schemaname = 'public' and tablename = 'entitlements') then
    alter publication supabase_realtime add table public.entitlements;
  end if;
end $$;

-- A4 ---------------------------------------------------------------------------------
-- Reviews stay readable (rating, comment, date) but user_id can no longer be selected
-- by students or visitors. Row policies still scope what each caller can see and change.
-- Own-review writes must filter by item_id only: RLS already restricts them to the caller.
revoke select on public.review from authenticated;
grant select (item_id, rating, comment, created_at) on public.review to authenticated;

notify pgrst, 'reload schema';
