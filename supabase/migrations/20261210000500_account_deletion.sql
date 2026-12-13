-- Allow an authorized Auth deletion without losing order history.
alter table public.orders
  drop constraint orders_user_id_fkey,
  alter column user_id drop not null,
  add constraint orders_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null,
  add constraint orders_open_requires_owner check (user_id is not null or status not in ('pending', 'submitted'));

alter table public.order_items
  drop constraint order_items_order_id_user_id_fkey,
  alter column user_id drop not null,
  add constraint order_items_order_id_fkey foreign key (order_id) references public.orders(id) on delete restrict,
  add constraint order_items_open_requires_owner check (user_id is not null or not is_open);

alter table public.logs
  drop constraint logs_user_id_fkey,
  alter column user_id drop not null,
  add constraint logs_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

alter table public.access_log
  drop constraint access_log_user_id_fkey,
  alter column user_id drop not null,
  add constraint access_log_user_id_fkey foreign key (user_id) references auth.users(id) on delete set null;

-- Delete tokens issued by a removed administrator. Keep the usage timestamp on
-- other administrators' redeemed tokens so deleting a recipient cannot reset it.
alter table public.admin_invites
  drop constraint admin_invites_created_by_fkey,
  drop constraint admin_invites_redeemed_by_fkey,
  drop constraint admin_invites_check1,
  add constraint admin_invites_created_by_fkey foreign key (created_by) references auth.users(id) on delete cascade,
  add constraint admin_invites_redeemed_by_fkey foreign key (redeemed_by) references auth.users(id) on delete set null,
  add constraint admin_invites_redemption_has_timestamp check (redeemed_by is null or redeemed_at is not null);

create or replace function elitemed_private.order_line_guard()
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
    if new.user_id is distinct from header.user_id
       or (to_jsonb(new) - array['is_open','user_id']) is distinct from (to_jsonb(old) - array['is_open','user_id']) then
      raise exception 'Order line snapshots are immutable.' using errcode = '23514';
    end if;
    new.is_open := header.user_id is not null and header.status in ('pending', 'submitted');
    return new;
  end if;

  if header.user_id is null or header.status <> 'pending' or header.expires_at <= statement_timestamp() then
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

create or replace function elitemed_private.order_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  folders text[];
  proof_changed boolean;
  reviewing boolean;
begin
  if tg_op = 'INSERT' then
    if new.status is distinct from 'pending' or new.user_id is null
       or new.payment_method is null or new.payment_method not in ('cash', 'ccp', 'baridimob')
       or new.proof_channel is not null or new.proof_path is not null
       or new.reviewed_by is not null or new.reviewed_at is not null
       or new.review_note is not null or new.duration_override is not null then
      raise exception 'New orders must start pending with a payment method.' using errcode = '23514';
    end if;
    return new;
  end if;

  -- The two SET NULL foreign keys issue separate updates after Auth removes
  -- the parent row. An ordinary update cannot detach an existing account.
  if new.user_id is null and old.user_id is not null
     and (to_jsonb(new) - 'user_id') is not distinct from (to_jsonb(old) - 'user_id')
     and not exists (select 1 from auth.users where id = old.user_id) then
    if old.status in ('pending', 'submitted') then new.status := 'expired'; end if;
    new.student_name := null;
    new.student_phone := null;
    new.updated_at := statement_timestamp();
    return new;
  end if;

  if new.reviewed_by is null and old.reviewed_by is not null
     and (to_jsonb(new) - 'reviewed_by') is not distinct from (to_jsonb(old) - 'reviewed_by')
     and not exists (select 1 from auth.users where id = old.reviewed_by) then
    new.updated_at := statement_timestamp();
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

create or replace function elitemed_private.after_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  line public.order_items%rowtype;
begin
  if new.user_id is distinct from old.user_id then
    update public.order_items set user_id = new.user_id, is_open = false where order_id = new.id;
  elsif new.status in ('approved', 'rejected', 'expired') then
    update public.order_items set is_open = false where order_id = new.id and is_open;
  end if;
  if new.status = 'approved' and new.status is distinct from old.status then
    for line in select * from public.order_items where order_id = new.id order by bundle_id loop
      perform elitemed_private.grant_term(
        new.user_id, line.bundle_id, coalesce(new.duration_override, line.access_days), new.id, new.review_note
      );
    end loop;
  end if;
  return new;
end;
$$;

drop trigger after_order_status on public.orders;
create trigger after_order_status after update of status, user_id on public.orders
for each row when (new.status is distinct from old.status or new.user_id is distinct from old.user_id)
execute function elitemed_private.after_order_status();

notify pgrst, 'reload schema';
