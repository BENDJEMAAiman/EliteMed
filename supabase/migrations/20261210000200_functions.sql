-- Checkout, manual payment review, access management and the admin studio.
-- Client sessions mutate purchase and authority records exclusively through these RPCs.
create schema if not exists elitemed_private;
revoke all on schema elitemed_private from public, anon, authenticated;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active'
  );
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal' = 'aal2', false) and exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

create function elitemed_private.require_admin()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'An active administrator and MFA verification are required.' using errcode = '42501';
  end if;
end;
$$;

create function elitemed_private.user_has_entitlement(p_user_id uuid, p_bundle_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entitlements e
    join public.profiles p on p.id = e.user_id and p.status = 'active'
    where e.user_id = p_user_id and e.bundle_id = p_bundle_id
      and e.revoked_at is null and e.starts_at <= statement_timestamp()
      and (e.expires_at is null or e.expires_at > statement_timestamp())
  );
$$;

create function public.has_bundle_access(p_bundle_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_bundle_id is not null and (
    public.is_admin() or elitemed_private.user_has_entitlement(auth.uid(), p_bundle_id)
  );
$$;

-- An open reservation lives on each line, so overlapping multi-bundle orders
-- contend on the same unique index even in different database transactions.
create unique index order_items_one_open_per_user_bundle
  on public.order_items (user_id, bundle_id) where is_open;

create function elitemed_private.order_line_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  header public.orders%rowtype;
  bundle public.bundles%rowtype;
begin
  if tg_op = 'DELETE' then
    -- Preserve lines on retained orders. An explicit parent deletion can cascade.
    if exists (select 1 from public.orders where id = old.order_id) then
      raise exception 'Order lines are immutable.' using errcode = '23514';
    end if;
    return old;
  end if;

  select * into strict header from public.orders where id = new.order_id for update;
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'is_open') is distinct from (to_jsonb(old) - 'is_open') then
      raise exception 'Order line snapshots are immutable.' using errcode = '23514';
    end if;
    new.is_open := header.status in ('pending', 'submitted');
    return new;
  end if;

  if header.status <> 'pending' or header.expires_at <= statement_timestamp() then
    raise exception 'The order is closed to new lines.' using errcode = '23514';
  end if;
  select * into bundle from public.bundles
  where id = new.bundle_id and is_published and archived_at is null for share;
  if not found then
    raise exception 'A requested bundle is unavailable.' using errcode = '22023';
  end if;
  new.user_id := header.user_id;
  new.is_open := true;
  new.title := bundle.title;
  new.unit_price := bundle.price;
  new.access_days := bundle.access_days;
  return new;
end;
$$;
create trigger order_line_guard before insert or update or delete on public.order_items
for each row execute function elitemed_private.order_line_guard();

create function elitemed_private.order_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  folders text[];
  proof_changed boolean;
  reviewing boolean;
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'pending'
       or new.payment_method is null or new.payment_method not in ('cash', 'ccp', 'baridimob')
       or new.proof_channel is not null or new.proof_path is not null
       or new.reviewed_by is not null or new.reviewed_at is not null
       or new.review_note is not null or new.duration_override is not null then
      raise exception 'New orders must start pending with a payment method.' using errcode = '23514';
    end if;
    return new;
  end if;

  if (new.id, new.ref, new.user_id, new.payment_method, new.created_at, new.expires_at)
     is distinct from
     (old.id, old.ref, old.user_id, old.payment_method, old.created_at, old.expires_at) then
    raise exception 'Order identifiers, payment method and deadline are immutable.' using errcode = '23514';
  end if;

  reviewing := old.status in ('pending', 'submitted')
               and new.status in ('approved', 'rejected') and old.status <> new.status;
  proof_changed := (new.proof_channel, new.proof_path, new.proof_bucket)
                   is distinct from (old.proof_channel, old.proof_path, old.proof_bucket);
  if new.status is distinct from old.status and not (
    (old.status = 'pending' and new.status = 'submitted')
    or (old.status = 'pending' and new.status = 'expired' and old.expires_at <= statement_timestamp())
    or reviewing
  ) then
    raise exception 'Invalid order transition: % -> %.', old.status, new.status using errcode = '23514';
  end if;
  if old.status = 'pending' and new.status in ('submitted', 'approved')
     and old.expires_at <= statement_timestamp() then
    raise exception 'The payment deadline has passed.' using errcode = '23514';
  end if;

  if proof_changed or (old.status = 'pending' and new.status = 'submitted') then
    if new.status <> 'submitted' or old.status not in ('pending', 'submitted')
       or auth.uid() is distinct from old.user_id or not public.is_active_user() then
      raise exception 'Only the owner can submit proof for an open order.' using errcode = '42501';
    end if;
    if new.proof_channel = 'upload' then
      folders := string_to_array(new.proof_path, '/');
      if new.proof_bucket is distinct from 'proofs' or new.proof_path is null
         or cardinality(folders) <> 3 or folders[1] <> old.user_id::text
         or folders[2] <> old.id::text or folders[3] in ('', '.', '..') then
        raise exception 'Invalid payment proof path.' using errcode = '22023';
      end if;
      perform 1 from storage.objects where bucket_id = 'proofs' and name = new.proof_path for key share;
      if not found then
        raise exception 'Upload this proof before attaching it.' using errcode = '22023';
      end if;
    elsif new.proof_channel is null or new.proof_channel not in ('whatsapp', 'telegram')
          or new.proof_path is not null then
      raise exception 'Invalid payment proof channel or path.' using errcode = '22023';
    end if;
  end if;

  if reviewing then
    perform elitemed_private.require_admin();
    if new.status = 'approved' and old.status = 'pending' and old.payment_method is distinct from 'cash' then
      raise exception 'Submit the payment proof before approving a transfer.' using errcode = '23514';
    end if;
    new.review_note := nullif(btrim(new.review_note), '');
    if new.review_note is null then
      raise exception 'Enter a reason for the payment decision.' using errcode = '22023';
    end if;
    if new.duration_override is not null and (new.status <> 'approved' or new.duration_override < 1) then
      raise exception 'A positive duration override is only valid on approval.' using errcode = '22023';
    end if;
    if new.status = 'approved' and not exists (select 1 from public.order_items where order_id = new.id) then
      raise exception 'Cannot approve an empty order.' using errcode = '23514';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := statement_timestamp();
  elsif (new.reviewed_by, new.reviewed_at, new.review_note, new.duration_override)
        is distinct from (old.reviewed_by, old.reviewed_at, old.review_note, old.duration_override) then
    raise exception 'Review fields can only be set by a payment decision.' using errcode = '23514';
  end if;
  new.updated_at := statement_timestamp();
  return new;
end;
$$;
create trigger order_guard before insert or update on public.orders
for each row execute function elitemed_private.order_guard();

-- A renewal extends the current term. Expired or revoked grants restart at
-- purchase time. Historical lifetime access remains valid across renewals.
create function elitemed_private.grant_term(
  p_user_id uuid, p_bundle_id uuid, p_days integer, p_order_id uuid, p_reason text
)
returns public.entitlements language plpgsql security definer set search_path = '' as $$
declare
  granted public.entitlements;
  at_time timestamptz := statement_timestamp();
  term interval := make_interval(days => p_days);
begin
  if p_days is null or p_days < 1 then
    raise exception 'Access duration must be positive.' using errcode = '22023';
  end if;
  insert into public.entitlements as e
    (user_id, bundle_id, starts_at, expires_at, source_order_id, granted_by, change_reason)
  values (p_user_id, p_bundle_id, at_time, at_time + term, p_order_id, auth.uid(), p_reason)
  on conflict (user_id, bundle_id) do update set
    starts_at = case when e.revoked_at is null and (e.expires_at is null or e.expires_at > at_time)
                then least(e.starts_at, at_time) else at_time end,
    expires_at = case when e.revoked_at is not null then at_time + term
                      when e.expires_at is null then null
                      else greatest(e.expires_at, at_time) + term end,
    revoked_at = null, source_order_id = excluded.source_order_id,
    granted_by = excluded.granted_by, change_reason = excluded.change_reason
  where p_order_id is not null or e.revoked_at is not null or e.expires_at <= at_time
  returning * into granted;
  if not found then
    -- Repeating a manual grant leaves an existing active entitlement intact.
    select * into strict granted from public.entitlements where user_id = p_user_id and bundle_id = p_bundle_id;
  end if;
  return granted;
end;
$$;

create function elitemed_private.after_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  line public.order_items%rowtype;
begin
  if new.status in ('approved', 'rejected', 'expired') then
    update public.order_items set is_open = false where order_id = new.id and is_open;
  end if;
  if new.status = 'approved' then
    for line in select * from public.order_items where order_id = new.id order by bundle_id loop
      perform elitemed_private.grant_term(
        new.user_id, line.bundle_id, coalesce(new.duration_override, line.access_days), new.id, new.review_note
      );
    end loop;
  end if;
  return new;
end;
$$;
create trigger after_order_status after update of status on public.orders
for each row when (new.status is distinct from old.status) execute function elitemed_private.after_order_status();

create function public.create_order(
  p_bundle_ids uuid[], p_payment_method text, p_student_name text default null, p_student_phone text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  bundle_ids uuid[];
  header public.orders;
  purchaser public.profiles;
begin
  -- Serialize this student's checkouts so a retry returns an identical open
  -- order. A partial overlap must be resolved before starting another one.
  select * into purchaser from public.profiles where id = caller_id and status = 'active' for update;
  if not found then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  if p_payment_method is null or p_payment_method not in ('cash', 'ccp', 'baridimob') then
    raise exception 'Unsupported payment method.' using errcode = '22023';
  end if;
  select array_agg(distinct b order by b) into bundle_ids from unnest(p_bundle_ids) b where b is not null;
  if bundle_ids is null or cardinality(bundle_ids) <> cardinality(p_bundle_ids) then
    raise exception 'Choose one or more distinct bundles.' using errcode = '22023';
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

  insert into public.orders (user_id, payment_method, student_name, student_phone)
  values (caller_id, p_payment_method, coalesce(nullif(btrim(p_student_name), ''), purchaser.full_name),
          coalesce(nullif(btrim(p_student_phone), ''), purchaser.phone)) returning * into header;
  insert into public.order_items (order_id, bundle_id)
  select header.id, b from unnest(bundle_ids) b order by b;
  return to_jsonb(header);
end;
$$;

create function public.attach_proof(p_order_id uuid, p_channel text, p_path text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  header public.orders;
begin
  if not public.is_active_user() then
    raise exception 'An active account is required.' using errcode = '42501';
  end if;
  if p_channel is null or p_channel not in ('upload', 'whatsapp', 'telegram')
     or (p_channel = 'upload') <> (p_path is not null) then
    raise exception 'Specify a proof channel and an upload path only for uploads.' using errcode = '22023';
  end if;
  update public.orders set proof_channel = p_channel, proof_path = p_path, proof_bucket = 'proofs', status = 'submitted'
  where id = p_order_id and user_id = auth.uid() and status in ('pending', 'submitted')
  returning * into header;
  if not found then
    raise exception 'Open order not found.' using errcode = 'P0002';
  end if;
  return to_jsonb(header);
end;
$$;

create function public.admin_review_order(
  p_order_id uuid, p_status text, p_reason text, p_duration_override integer default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  header public.orders;
begin
  perform elitemed_private.require_admin();
  if p_status is null or p_status not in ('approved', 'rejected')
     or nullif(btrim(p_reason), '') is null
     or (p_duration_override is not null and (p_status <> 'approved' or p_duration_override < 1)) then
    raise exception 'Enter a decision and reason. An optional approval duration must be positive.' using errcode = '22023';
  end if;
  select * into strict header from public.orders where id = p_order_id for update;
  if header.status = p_status then return to_jsonb(header); end if;
  update public.orders set status = p_status, review_note = btrim(p_reason), duration_override = p_duration_override
  where id = p_order_id returning * into header;
  return to_jsonb(header);
end;
$$;

create function public.admin_grant(p_user_id uuid, p_bundle_id uuid, p_reason text, p_days integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  days integer;
begin
  perform elitemed_private.require_admin();
  if nullif(btrim(p_reason), '') is null or (p_days is not null and p_days < 1) then
    raise exception 'Enter a grant reason and a positive duration.' using errcode = '22023';
  end if;
  perform 1 from public.profiles where id = p_user_id and status = 'active' for share;
  if not found then raise exception 'Active account not found.' using errcode = 'P0002'; end if;
  select coalesce(p_days, b.access_days) into strict days from public.bundles b where b.id = p_bundle_id for share;
  return to_jsonb(elitemed_private.grant_term(p_user_id, p_bundle_id, days, null, btrim(p_reason)));
end;
$$;

create function public.admin_extend(p_entitlement_id uuid, p_expires_at timestamptz, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entitlement public.entitlements;
begin
  perform elitemed_private.require_admin();
  if p_expires_at is null or not isfinite(p_expires_at) or p_expires_at <= statement_timestamp()
     or nullif(btrim(p_reason), '') is null then
    raise exception 'Enter a future expiry date and an extension reason.' using errcode = '22023';
  end if;
  select * into strict entitlement from public.entitlements where id = p_entitlement_id for update;
  if entitlement.revoked_at is not null or entitlement.expires_at is null then
    raise exception 'Only an unrevoked, time-limited grant can be extended.' using errcode = '23514';
  end if;
  -- An absolute expiry makes an identical, retried extension idempotent.
  if p_expires_at = entitlement.expires_at then return to_jsonb(entitlement); end if;
  if p_expires_at < entitlement.expires_at then
    raise exception 'The new expiry must extend the current term.' using errcode = '22023';
  end if;
  update public.entitlements set expires_at = p_expires_at, change_reason = btrim(p_reason)
  where id = p_entitlement_id returning * into entitlement;
  return to_jsonb(entitlement);
end;
$$;

create function public.admin_revoke(p_entitlement_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entitlement public.entitlements;
begin
  perform elitemed_private.require_admin();
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Enter a revocation reason.' using errcode = '22023';
  end if;
  select * into strict entitlement from public.entitlements where id = p_entitlement_id for update;
  if entitlement.revoked_at is not null then return to_jsonb(entitlement); end if;
  update public.entitlements set revoked_at = statement_timestamp(), change_reason = btrim(p_reason)
  where id = p_entitlement_id returning * into entitlement;
  return to_jsonb(entitlement);
end;
$$;

-- The two independently generated UUIDs supply over 240 random bits.
-- Only the one-time response contains the invite secret, and audit omits its digest.
create function public.admin_create_invite(p_valid_hours integer default 24)
returns text language plpgsql security definer set search_path = '' as $$
declare
  token text;
begin
  perform elitemed_private.require_admin();
  if p_valid_hours is null or p_valid_hours < 1 then
    raise exception 'Invite validity must be a positive number of hours.' using errcode = '22023';
  end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.admin_invites (token_hash, created_by, expires_at)
  values (sha256(convert_to(token, 'UTF8')), auth.uid(), statement_timestamp() + make_interval(hours => p_valid_hours));
  return token;
end;
$$;

create function public.redeem_admin_invite(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  current_role text;
begin
  select p.role into current_role from public.profiles p
  where p.id = caller_id and p.status = 'active' for update;
  if not found then raise exception 'An active account is required.' using errcode = '42501'; end if;
  if current_role = 'admin' then raise exception 'This account already has the admin role.' using errcode = '22023'; end if;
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

-- Redact private paths, credentials and contact details from historical copies.
create function elitemed_private.audit_payload(p_table text, p_row jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when p_row is null then null
    when p_table = 'profiles' then jsonb_build_object(
      'id', p_row -> 'id', 'role', p_row -> 'role', 'status', p_row -> 'status')
    else p_row - array['token_hash','proof_path','storage_path','created_at','updated_at',
                         'student_name','student_phone','full_name','phone','email','value']
  end;
$$;

create function elitemed_private.audit_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  prior_row jsonb;
  next_row jsonb;
  row_key jsonb;
  entity_key text;
  change text := tg_table_name || '.' || lower(tg_op);
  reason text;
begin
  if tg_op <> 'INSERT' then prior_row := elitemed_private.audit_payload(tg_table_name, to_jsonb(old)); end if;
  if tg_op <> 'DELETE' then next_row := elitemed_private.audit_payload(tg_table_name, to_jsonb(new)); end if;
  if tg_table_name = 'orders' and tg_op = 'UPDATE' then
    if next_row ->> 'status' is distinct from prior_row ->> 'status' then
      change := 'order.status_changed';
      reason := next_row ->> 'review_note';
    elsif (to_jsonb(new) -> 'proof_path') is distinct from (to_jsonb(old) -> 'proof_path')
          or (next_row -> 'proof_channel') is distinct from (prior_row -> 'proof_channel') then
      change := 'order.proof_changed';
    end if;
  elsif tg_table_name = 'entitlements' then
    reason := next_row ->> 'change_reason';
  end if;
  if prior_row is not distinct from next_row and change <> 'order.proof_changed'
     and tg_table_name <> 'app_settings' then return null; end if;
  row_key := coalesce(next_row, prior_row);
  entity_key := coalesce(row_key ->> 'id', row_key ->> 'key',
    jsonb_strip_nulls(jsonb_build_object(
      'bundle_id', row_key -> 'bundle_id', 'module_id', row_key -> 'module_id',
      'year_id', row_key -> 'year_id', 'speciality_id', row_key -> 'speciality_id'
    ))::text);
  insert into public.audit_log (actor_id, action, entity, entity_id, old_data, new_data, reason)
  values (auth.uid(), change, tg_table_name, entity_key, prior_row, next_row, reason);
  return null;
end;
$$;

do $$
declare
  rel text;
begin
  foreach rel in array array['profiles','bundles','bundle_targets','bundle_items','item_assets',
                             'orders','order_items','entitlements','admin_invites','app_settings'] loop
    execute format('create trigger audit_change after insert or update or delete on public.%I
                    for each row execute function elitemed_private.audit_change()', rel);
  end loop;
end;
$$;

create or replace function public.admin_studio_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  stats jsonb;
begin
  perform elitemed_private.require_admin();
  -- Aggregate lines per order first so a cart with multiple bundles counts once.
  with totals as (
    select o.id, o.status, o.reviewed_at, o.created_at, coalesce(sum(i.unit_price), 0) as amount
    from public.orders o left join public.order_items i on i.order_id = o.id
    group by o.id
  )
  select jsonb_build_object(
    'pending', count(*) filter (where status = 'pending'),
    'confirmed', count(*) filter (where status = 'submitted'),
    'paid', count(*) filter (where status = 'approved'),
    'rejected', count(*) filter (where status = 'rejected'),
    'expired', count(*) filter (where status = 'expired'),
    'revenue_total', coalesce(sum(amount) filter (where status = 'approved'), 0),
    'revenue_30d', coalesce(sum(amount) filter (
      where status = 'approved' and coalesce(reviewed_at, created_at) >= statement_timestamp() - interval '30 days'
    ), 0)
  ) into stats from totals;

  return stats || jsonb_build_object(
    'students', (select count(*) from public.profiles where role = 'student'),
    'new_students_7d', (select count(*) from public.profiles
                       where role = 'student' and created_at >= statement_timestamp() - interval '7 days'),
    'active_entitlements', (select count(*) from public.entitlements e
                            where elitemed_private.user_has_entitlement(e.user_id, e.bundle_id)),
    'top_courses', (
      select coalesce(jsonb_agg(t order by t.paid desc, t.course_title, t.bundle_id), '[]'::jsonb)
      from (
        select i.bundle_id, max(i.title) as course_title, count(*) as paid
        from public.order_items i join public.orders o on o.id = i.order_id where o.status = 'approved'
        group by i.bundle_id order by count(*) desc, max(i.title), i.bundle_id limit 5
      ) t
    )
  );
end;
$$;

create or replace function public.admin_users_overview()
returns table (
  user_id uuid, email text, full_name text, phone text, created_at timestamptz, last_sign_in_at timestamptz,
  total_enrollments bigint, paid_enrollments bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform elitemed_private.require_admin();
  return query
    select u.id, u.email::text, p.full_name::text, p.phone::text, u.created_at, u.last_sign_in_at,
           count(o.id), count(o.id) filter (where o.status = 'approved')
    from public.profiles p join auth.users u on u.id = p.id
    left join public.orders o on o.user_id = p.id
    group by u.id, p.id order by u.created_at desc, u.id;
end;
$$;

-- Explicit ACLs also remove Supabase's default routine grants to API roles.
revoke all on all functions in schema elitemed_private from public, anon, authenticated, service_role;
revoke all on function public.is_admin(), public.is_active_user(), public.has_bundle_access(uuid),
  public.create_order(uuid[],text,text,text), public.attach_proof(uuid,text,text),
  public.admin_review_order(uuid,text,text,integer), public.admin_grant(uuid,uuid,text,integer),
  public.admin_extend(uuid,timestamptz,text), public.admin_revoke(uuid,text), public.admin_create_invite(integer),
  public.redeem_admin_invite(text), public.admin_studio_stats(), public.admin_users_overview()
  from public, anon, authenticated, service_role;
grant execute on function public.is_admin(), public.is_active_user() to anon, authenticated;
grant execute on function public.has_bundle_access(uuid), public.create_order(uuid[],text,text,text),
  public.attach_proof(uuid,text,text), public.admin_review_order(uuid,text,text,integer),
  public.admin_grant(uuid,uuid,text,integer), public.admin_extend(uuid,timestamptz,text),
  public.admin_revoke(uuid,text), public.admin_create_invite(integer), public.redeem_admin_invite(text),
  public.admin_studio_stats(), public.admin_users_overview() to authenticated;
