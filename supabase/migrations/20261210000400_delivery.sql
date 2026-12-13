-- A ticket contains no original path or personal data. Its digest lives for 60s.
create table elitemed_private.asset_tickets (
  token_hash bytea primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid not null references public.item_assets(id) on delete cascade,
  admin_session boolean not null,
  valid_until timestamptz not null,
  opened_at timestamptz
);
alter table elitemed_private.asset_tickets enable row level security;
create index asset_tickets_expiry_idx on elitemed_private.asset_tickets(valid_until);
revoke all on elitemed_private.asset_tickets from public, anon, authenticated, service_role;

create function public.issue_asset_ticket(p_asset_id uuid)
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

  ticket := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  expires_at := clock_timestamp() + interval '60 seconds';
  insert into elitemed_private.asset_tickets(token_hash, user_id, asset_id, admin_session, valid_until)
  values (sha256(convert_to(ticket, 'UTF8')), viewer, p_asset_id, admin_session, expires_at);
  return next;
end;
$$;
revoke all on function public.issue_asset_ticket(uuid) from public, anon, authenticated, service_role;
grant execute on function public.issue_asset_ticket(uuid) to authenticated;

-- Only the Edge worker resolves a ticket to an original object. The caller supplies
-- neither the principal nor the object path. Recheck current grants on every GET.
create function public.open_asset_ticket(p_ticket text)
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
  update elitemed_private.asset_tickets set opened_at = clock_timestamp()
  where token_hash = given_hash and opened_at is null;
  if found then
    insert into public.access_log(user_id, asset_id) values (issued.user_id, issued.asset_id);
  end if;
  return query select issued.user_id, issued.storage_path::text, issued.mime_type::text, issued.media_type::text;
end;
$$;
revoke all on function public.open_asset_ticket(text) from public, anon, authenticated, service_role;
grant execute on function public.open_asset_ticket(text) to service_role;

-- Snapshot the verified destination and ref with the order change. The worker has
-- no API for supplying a destination or composing mail to arbitrary recipients.
create table elitemed_private.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_ref text not null,
  event text not null check (event in ('pending','submitted','approved','rejected','expired')),
  recipient text not null,
  enqueued_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  first_attempt_at timestamptz,
  attempts integer not null default 0,
  lease uuid,
  lease_until timestamptz,
  delivered_at timestamptz,
  failed_at timestamptz,
  last_error text,
  unique(order_id, event)
);
alter table elitemed_private.notification_outbox enable row level security;
create index notification_outbox_pending_idx on elitemed_private.notification_outbox(available_at)
  where delivered_at is null and failed_at is null;
revoke all on elitemed_private.notification_outbox from public, anon, authenticated, service_role;

create function elitemed_private.queue_order_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then return new; end if;
  insert into elitemed_private.notification_outbox(order_id, user_id, order_ref, event, recipient)
  select new.id, new.user_id, new.ref, new.status, u.email
  from auth.users u
  where u.id = new.user_id and u.email_confirmed_at is not null and nullif(u.email, '') is not null
  on conflict (order_id, event) do nothing;
  return new;
end;
$$;
revoke all on function elitemed_private.queue_order_email() from public, anon, authenticated, service_role;
create trigger orders_queue_email after insert or update of status on public.orders
for each row execute function elitemed_private.queue_order_email();

create function public.claim_notification_emails()
returns table(id uuid, lease uuid, recipient text, event text, order_ref text)
language plpgsql security definer set search_path = '' as $$
begin
  -- Resend deduplicates a send for 24h. Leave uncertain old deliveries for
  -- reconciliation instead of sending again outside its idempotency window.
  update elitemed_private.notification_outbox q
  set failed_at = now(), lease = null, lease_until = null,
      last_error = case when q.attempts >= 8 or q.first_attempt_at < now() - interval '23 hours'
                        then 'retry_window_closed' else 'recipient_changed' end
  where q.delivered_at is null and q.failed_at is null and (q.lease_until is null or q.lease_until <= now())
    and (q.attempts >= 8 or q.first_attempt_at < now() - interval '23 hours' or not exists (
      select 1 from auth.users u where u.id = q.user_id and u.email = q.recipient and u.email_confirmed_at is not null
    ));

  return query
    with ready as (
      select q.id from elitemed_private.notification_outbox q
      where q.delivered_at is null and q.failed_at is null and q.available_at <= now()
        and (q.lease_until is null or q.lease_until <= now())
      order by q.available_at, q.enqueued_at, q.id
      limit 5 for update skip locked
    )
    update elitemed_private.notification_outbox q
    set lease = gen_random_uuid(), lease_until = now() + interval '3 minutes', attempts = q.attempts + 1,
        first_attempt_at = coalesce(q.first_attempt_at, now())
    from ready where q.id = ready.id
    returning q.id, q.lease, q.recipient, q.event, q.order_ref;
end;
$$;
revoke all on function public.claim_notification_emails() from public, anon, authenticated, service_role;
grant execute on function public.claim_notification_emails() to service_role;

create function public.finish_notification_email(p_id uuid, p_lease uuid, p_outcome text, p_error text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome is null or p_outcome not in ('sent','retry','failed') then
    raise exception using errcode = '22023', message = 'Invalid delivery outcome';
  end if;
  update elitemed_private.notification_outbox q
  set delivered_at = case when p_outcome = 'sent' then now() end,
      failed_at = case when p_outcome = 'failed' or (p_outcome = 'retry' and q.attempts >= 8) then now() end,
      last_error = case when p_outcome <> 'sent' then left(p_error, 60) end,
      available_at = now() + make_interval(mins => least(60, 1 << least(q.attempts, 6))),
      lease = null, lease_until = null
  where q.id = p_id and q.lease = p_lease and q.delivered_at is null and q.failed_at is null;
  return found;
end;
$$;
revoke all on function public.finish_notification_email(uuid,uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.finish_notification_email(uuid,uuid,text,text) to service_role;

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

create index orders_pending_expiry_idx on public.orders(expires_at) where status = 'pending';
create function elitemed_private.expire_stale_orders() returns void
language plpgsql security definer set search_path = '' as $$
begin
  with overdue as (
    select id from public.orders where status = 'pending' and expires_at <= now()
    order by expires_at, id limit 1000 for update skip locked
  )
  update public.orders o set status = 'expired' from overdue where o.id = overdue.id;
  delete from elitemed_private.asset_tickets where valid_until <= now();
end;
$$;
revoke all on function elitemed_private.expire_stale_orders() from public, anon, authenticated, service_role;

create function elitemed_private.dispatch_notification_worker() returns void
language plpgsql security definer set search_path = '' as $$
declare
  endpoint text;
  worker_secret text;
begin
  if not exists (
    select 1 from elitemed_private.notification_outbox
    where delivered_at is null and failed_at is null and available_at <= now()
      and (lease_until is null or lease_until <= now())
  ) then return; end if;
  select decrypted_secret into endpoint from vault.decrypted_secrets where name = 'elitemed_notify_url';
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name = 'elitemed_notify_secret';
  if nullif(endpoint, '') is null or nullif(worker_secret, '') is null then return; end if;
  perform net.http_post(
    url := endpoint,
    headers := jsonb_build_object('Content-Type','application/json','X-EliteMed-Worker',worker_secret),
    body := '{}'::jsonb, timeout_milliseconds := 65000
  );
end;
$$;
revoke all on function elitemed_private.dispatch_notification_worker() from public, anon, authenticated, service_role;

select cron.schedule('elitemed-expire-orders', '*/5 * * * *', 'select elitemed_private.expire_stale_orders()');
select cron.schedule('elitemed-notify', '* * * * *', 'select elitemed_private.dispatch_notification_worker()');
