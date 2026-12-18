-- Web-feasible replacements for the protections that could not work in a browser,
-- plus input validation that was only enforced in the React forms.
--
-- W1  Concurrent-session limit (replaces the archived "one device" lock, S-24).
--     The browser cannot be identified reliably (localStorage is wiped, private mode,
--     several browsers on one PC), so the rule is enforced on Supabase Auth sessions,
--     which the server controls: only the N most recent sign-ins of a student may open
--     paid files. Older sessions get "session_limit" and can sign the others out.
-- W2  Per-student opening rate limit for paid files (bulk download / scraping).
-- W3  Shorter ticket life for documents. Only audio/video keep 4 h for seeking.
-- W4  Admin view of accounts that look shared (many sessions or IP addresses).
-- W5  Length and format checks on names and phone numbers (profiles, orders, signup).
-- W6  Admin invites are valid for at most 7 days.
--
-- Settings (public.app_settings, editable by an admin):
--   max_active_sessions        default 2   (0 disables W1)
--   max_asset_opens_per_hour   default 120 (0 disables W2)

insert into public.app_settings(key, value) values
  ('max_active_sessions', '2'::jsonb),
  ('max_asset_opens_per_hour', '120'::jsonb)
on conflict (key) do nothing;

create function elitemed_private.int_setting(p_key text, p_default integer)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when jsonb_typeof(s.value) = 'number' then (s.value #>> '{}')::numeric::integer end
    from public.app_settings s where s.key = p_key
  ), p_default);
$$;

-- W1 ---------------------------------------------------------------------------------
-- true when the caller's Auth session is one of their N most recent live sessions.
-- A session revoked from the dashboard (or by "sign out other devices") is refused at
-- once, even while its access token has not expired yet.
create function elitemed_private.session_within_limit()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  sid uuid;
  max_sessions integer := elitemed_private.int_setting('max_active_sessions', 2);
begin
  if caller is null then return false; end if;
  if max_sessions < 1 or public.is_admin() then return true; end if;
  begin
    sid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  -- Tokens minted without a session (service tools, tests) carry no session to rank.
  if sid is null then return true; end if;
  return exists (
    select 1 from (
      select s.id from auth.sessions s
      where s.user_id = caller and (s.not_after is null or s.not_after > now())
      order by s.created_at desc, s.id desc
      limit max_sessions
    ) recent where recent.id = sid
  );
exception
  -- If the Auth schema is not readable here, keep paid content available: the
  -- entitlement check still applies. The incident is visible in the database logs.
  when insufficient_privilege or undefined_table or undefined_column then
    raise warning 'elitemed: auth.sessions unavailable, session limit not applied (%)', sqlerrm;
    return true;
end;
$$;

-- W2 ---------------------------------------------------------------------------------
create function elitemed_private.under_open_rate_limit(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select elitemed_private.int_setting('max_asset_opens_per_hour', 120) < 1
      or (select count(*) from public.access_log l
          where l.user_id = p_user and l.created_at > now() - interval '1 hour')
         < elitemed_private.int_setting('max_asset_opens_per_hour', 120);
$$;

-- issue_asset_ticket: same contract as before, plus W1 and W2 for students.
create or replace function public.issue_asset_ticket(p_asset_id uuid)
returns table(ticket text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  admin_session boolean := public.is_admin();
begin
  if viewer is null or not exists (
    select 1 from public.item_assets a
    join public.bundle_items i on i.id = a.item_id
    where a.id = p_asset_id and (i.is_published or admin_session)
      and public.has_bundle_access(i.bundle_id)
  ) then
    raise exception using errcode = '42501', message = 'Asset unavailable';
  end if;
  if not admin_session then
    if not elitemed_private.session_within_limit() then
      raise exception using errcode = 'P0001', message = 'session_limit',
        hint = 'Sign out the other devices, or sign in again on this one.';
    end if;
    if not elitemed_private.under_open_rate_limit(viewer) then
      raise exception using errcode = 'P0001', message = 'rate_limited';
    end if;
  end if;

  ticket := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  expires_at := clock_timestamp() + interval '60 seconds';
  insert into elitemed_private.asset_tickets(token_hash, user_id, asset_id, admin_session, valid_until)
  values (sha256(convert_to(ticket, 'UTF8')), viewer, p_asset_id, admin_session, expires_at);
  return next;
end;
$$;
revoke all on function public.issue_asset_ticket(uuid) from public, anon, authenticated, service_role;
grant execute on function public.issue_asset_ticket(uuid) to authenticated;

-- W3 ---------------------------------------------------------------------------------
-- After the first opening a ticket stays valid 4 h for audio/video (range requests while
-- seeking) but only 10 minutes for PDFs and other files, so a copied link dies quickly.
create or replace function public.open_asset_ticket(p_ticket text)
returns table(viewer_id uuid, asset_path text, asset_mime text, item_media text)
language plpgsql security definer set search_path = '' as $$
declare
  given_hash bytea;
  issued record;
  streaming boolean;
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

  streaming := issued.media_type in ('audio', 'video')
    and lower(issued.mime_type) ~ '^(audio|video)/' and lower(issued.storage_path) !~ '[.]pdf$';
  -- Video range requests and concurrent browser fetches count as one opening.
  update elitemed_private.asset_tickets
  set opened_at = clock_timestamp(),
      valid_until = clock_timestamp() + case when streaming then interval '4 hours' else interval '10 minutes' end
  where token_hash = given_hash and opened_at is null;
  if found then
    insert into public.access_log(user_id, asset_id) values (issued.user_id, issued.asset_id);
  end if;
  return query select issued.user_id, issued.storage_path::text, issued.mime_type::text, issued.media_type::text;
end;
$$;
revoke all on function public.open_asset_ticket(text) from public, anon, authenticated, service_role;
grant execute on function public.open_asset_ticket(text) to service_role;
comment on table elitemed_private.asset_tickets is
  'Delivery tickets. valid_until is 60 s after issue until the first opening, then 4 h (audio/video) or 10 min.';

-- W4 ---------------------------------------------------------------------------------
-- Signals of account sharing for the studio. Nothing is blocked automatically.
create function public.admin_sharing_signals(p_days integer default 30)
returns table(
  user_id uuid, email text, full_name text, live_sessions bigint, distinct_ips bigint,
  sessions_in_period bigint, last_session_at timestamptz, opens_in_period bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform elitemed_private.require_admin();
  if p_days is null or p_days < 1 or p_days > 365 then
    raise exception 'Choose a period between 1 and 365 days.' using errcode = '22023';
  end if;
  return query
    with s as (
      select se.user_id,
        count(*) filter (where se.not_after is null or se.not_after > now()) as live,
        count(distinct se.ip) filter (where se.created_at > now() - make_interval(days => p_days)) as ips,
        count(*) filter (where se.created_at > now() - make_interval(days => p_days)) as recent,
        max(se.created_at) as last_at
      from auth.sessions se group by se.user_id
    )
    select p.id, u.email::text, p.full_name, s.live, s.ips, s.recent, s.last_at,
      (select count(*) from public.access_log l
       where l.user_id = p.id and l.created_at > now() - make_interval(days => p_days))
    from s join public.profiles p on p.id = s.user_id and p.role = 'student'
    join auth.users u on u.id = p.id
    where s.live > elitemed_private.int_setting('max_active_sessions', 2) or s.ips >= 4
    order by s.ips desc, s.live desc, p.id
    limit 100;
end;
$$;
revoke all on function public.admin_sharing_signals(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_sharing_signals(integer) to authenticated;

-- W5 ---------------------------------------------------------------------------------
-- Size limits are table constraints (NOT VALID: legacy rows are not rechecked, but every
-- new row version is, so they stay loose enough for historical values such as
-- "0555 12 34 56"). The strict format is applied where new data enters: signup,
-- profile edits and create_order.
alter table public.profiles
  add constraint profiles_full_name_length check (char_length(full_name) <= 150) not valid,
  add constraint profiles_phone_length check (phone is null or char_length(phone) <= 25) not valid;
alter table public.orders
  add constraint orders_student_name_length check (student_name is null or char_length(student_name) <= 150) not valid,
  add constraint orders_student_phone_length check (student_phone is null or char_length(student_phone) <= 25) not valid;

create function elitemed_private.clean_phone(p_phone text)
returns text language sql immutable set search_path = '' as $$
  select case when cleaned ~ '^\+?[0-9]{6,15}$' then cleaned end
  from (select regexp_replace(coalesce(p_phone, ''), '[[:space:]().-]', '', 'g') as cleaned) c;
$$;

-- Signup metadata comes straight from the browser: trim it so a hostile value cannot
-- make account creation fail or store oversized data.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not elitemed_legacy.is_fixture_user(new.id) then
    insert into public.profiles(id, full_name, phone)
    values (new.id,
            left(regexp_replace(btrim(coalesce(nullif(new.raw_user_meta_data->>'full_name',''),
                                               new.raw_user_meta_data->>'name','')), '[[:space:]]+', ' ', 'g'), 150),
            elitemed_private.clean_phone(coalesce(nullif(new.raw_user_meta_data->>'phone',''), nullif(new.phone,''))))
    on conflict (id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- Profile edits from the browser are normalised the same way before the checks run.
create function elitemed_private.normalise_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.full_name is distinct from old.full_name then
    new.full_name := regexp_replace(btrim(coalesce(new.full_name, '')), '[[:space:]]+', ' ', 'g');
  end if;
  if char_length(new.full_name) > 150 then
    raise exception 'The name must not exceed 150 characters.' using errcode = '22023';
  end if;
  if new.phone is distinct from old.phone and nullif(btrim(new.phone), '') is not null then
    new.phone := elitemed_private.clean_phone(new.phone);
    if new.phone is null then
      raise exception 'Enter a valid phone number.' using errcode = '22023';
    end if;
  elsif new.phone is distinct from old.phone then
    new.phone := null;
  end if;
  return new;
end $$;
create trigger normalise_profile before update of full_name, phone on public.profiles
for each row execute function elitemed_private.normalise_profile();

-- create_order: validate the contact copied onto the order with clear messages.
create or replace function public.create_order(
  p_bundle_ids uuid[], p_payment_method text, p_student_name text default null, p_student_phone text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  bundle_ids uuid[];
  header public.orders;
  purchaser public.profiles;
  contact_name text;
  contact_phone text;
begin
  select * into purchaser from public.profiles where id = caller_id and status = 'active' for update;
  if not found then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'ccp', 'baridimob') then
    raise exception 'Unsupported payment method.' using errcode = '22023';
  end if;
  if p_bundle_ids is null or cardinality(p_bundle_ids) > 20 then
    raise exception 'Choose between 1 and 20 bundles.' using errcode = '22023';
  end if;
  select array_agg(distinct b order by b) into bundle_ids from unnest(p_bundle_ids) b where b is not null;
  if bundle_ids is null or cardinality(bundle_ids) <> cardinality(p_bundle_ids) then
    raise exception 'Choose one or more distinct bundles.' using errcode = '22023';
  end if;

  -- A supplied name must be plausible. Without one, the profile name is copied (as before).
  contact_name := nullif(regexp_replace(btrim(coalesce(p_student_name, '')), '[[:space:]]+', ' ', 'g'), '');
  if contact_name is not null and char_length(contact_name) not between 2 and 150 then
    raise exception 'Enter the student name (2 to 150 characters).' using errcode = '22023';
  end if;
  contact_name := coalesce(contact_name, nullif(left(purchaser.full_name, 150), ''));
  contact_phone := elitemed_private.clean_phone(coalesce(nullif(btrim(p_student_phone), ''), purchaser.phone));
  if nullif(btrim(coalesce(p_student_phone, '')), '') is not null and contact_phone is null then
    raise exception 'Enter a valid phone number.' using errcode = '22023';
  end if;

  update public.orders set status = 'expired'
  where user_id = caller_id and status = 'pending' and expires_at <= statement_timestamp();

  select o.* into header from public.orders o
  where o.user_id = caller_id and o.status in ('pending', 'submitted')
    and exists (select 1 from public.order_items i where i.order_id = o.id and i.bundle_id = any(bundle_ids))
  order by o.id limit 1 for update;
  if found then
    if header.payment_method = p_payment_method and bundle_ids = (
      select array_agg(bundle_id order by bundle_id) from public.order_items where order_id = header.id
    ) then
      return to_jsonb(header);
    end if;
    raise exception 'A selected bundle already has an open order.' using errcode = '23505';
  end if;

  -- Limit open orders per student so the review queue cannot be flooded.
  if (select count(*) from public.orders o where o.user_id = caller_id and o.status in ('pending', 'submitted')) >= 10 then
    raise exception 'Too many open orders. Complete or wait for the existing ones.' using errcode = '22023';
  end if;

  insert into public.orders (user_id, payment_method, student_name, student_phone)
  values (caller_id, p_payment_method, contact_name, contact_phone) returning * into header;
  insert into public.order_items (order_id, bundle_id)
  select header.id, b from unnest(bundle_ids) b order by b;
  return to_jsonb(header);
end;
$$;
revoke all on function public.create_order(uuid[], text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_order(uuid[], text, text, text) to authenticated;

-- W6 ---------------------------------------------------------------------------------
create or replace function public.admin_create_invite(p_valid_hours integer default 24)
returns text language plpgsql security definer set search_path = '' as $$
declare
  token text;
begin
  perform elitemed_private.require_admin();
  if p_valid_hours is null or p_valid_hours < 1 or p_valid_hours > 168 then
    raise exception 'Invite validity must be between 1 and 168 hours.' using errcode = '22023';
  end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.admin_invites (token_hash, created_by, expires_at)
  values (sha256(convert_to(token, 'UTF8')), auth.uid(), statement_timestamp() + make_interval(hours => p_valid_hours));
  return token;
end;
$$;
revoke all on function public.admin_create_invite(integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_create_invite(integer) to authenticated;

revoke all on function elitemed_private.int_setting(text, integer), elitemed_private.session_within_limit(),
  elitemed_private.under_open_rate_limit(uuid), elitemed_private.clean_phone(text),
  elitemed_private.normalise_profile() from public, anon, authenticated, service_role;

notify pgrst, 'reload schema';
