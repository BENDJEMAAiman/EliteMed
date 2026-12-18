-- Backend for the new frontend screens.
-- F1  Course reviews (one per student and course), public feed without personal data.
-- F2  Support and refund requests, answered by administrators.
-- F3  Testimonials managed from the admin studio.
-- F4  Students delete their own account.
-- F5  Administrators suspend and reactivate accounts; the overview shows role and status.

-- F1 ---------------------------------------------------------------------------------
create table public.bundle_reviews (
  user_id uuid not null references auth.users(id) on delete cascade,
  bundle_id uuid not null references public.bundles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 1000),
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, bundle_id)
);
create index bundle_reviews_bundle_idx on public.bundle_reviews(bundle_id, created_at desc);
alter table public.bundle_reviews enable row level security;
revoke all on public.bundle_reviews from public, anon, authenticated;
grant select, delete on public.bundle_reviews to authenticated;
grant insert (bundle_id, rating, comment), update (rating, comment, hidden_at) on public.bundle_reviews to authenticated;

create policy review_owner_read on public.bundle_reviews for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
-- Only a student who has (or had) access can review, and only while the account is active.
create policy review_owner_write on public.bundle_reviews for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_active_user())
    and exists (select 1 from public.entitlements e where e.user_id = (select auth.uid())
                and e.bundle_id = bundle_reviews.bundle_id and e.revoked_at is null));
create policy review_owner_update on public.bundle_reviews for update to authenticated
  using (user_id = (select auth.uid()) and (select public.is_active_user()))
  with check (user_id = (select auth.uid()));
create policy review_owner_delete on public.bundle_reviews for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy review_moderate on public.bundle_reviews for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create function elitemed_private.review_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.hidden_at := null;
  elsif not public.is_admin() then
    -- A student edits the text; only a moderator hides or restores it.
    new.hidden_at := old.hidden_at;
    new.updated_at := statement_timestamp();
  end if;
  new.comment := btrim(regexp_replace(coalesce(new.comment, ''), '[\x01-\x09\x0B-\x1F\x7F]', '', 'g'));
  return new;
end;
$$;
create trigger review_before_write before insert or update on public.bundle_reviews
for each row execute function elitemed_private.review_before_write();

-- Public feed: first name and last initial only, never the account id or email.
create function public.course_reviews(p_bundle_id uuid)
returns table (author text, rating integer, comment text, created_at timestamptz, is_mine boolean)
language sql stable security definer set search_path = '' as $$
  select
    coalesce(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 'Étudiant')
      || coalesce(' ' || nullif(upper(left(nullif(split_part(btrim(p.full_name), ' ', 2), ''), 1)), '') || '.', ''),
    r.rating, r.comment, r.created_at, r.user_id = auth.uid()
  from public.bundle_reviews r
  join public.bundles b on b.id = r.bundle_id and b.is_published and b.archived_at is null
  left join public.profiles p on p.id = r.user_id
  where r.bundle_id = p_bundle_id and r.hidden_at is null
  order by r.created_at desc
  limit 200;
$$;
revoke all on function public.course_reviews(uuid) from public;
grant execute on function public.course_reviews(uuid) to anon, authenticated;
revoke all on function elitemed_private.review_before_write() from public, anon, authenticated, service_role;

-- F2 ---------------------------------------------------------------------------------
create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  kind text not null check (kind in ('question', 'technical', 'payment', 'refund')),
  order_id uuid references public.orders(id) on delete set null,
  subject text not null check (char_length(subject) between 3 and 150),
  message text not null check (char_length(message) between 10 and 4000),
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  admin_reply text check (char_length(admin_reply) <= 4000),
  answered_by uuid references auth.users(id) on delete set null,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_requests_owner_idx on public.support_requests(user_id, created_at desc);
create index support_requests_open_idx on public.support_requests(status, created_at) where status = 'open';
alter table public.support_requests enable row level security;
revoke all on public.support_requests from public, anon, authenticated;
grant select on public.support_requests to authenticated;
create policy support_read on public.support_requests for select to authenticated
  using ((user_id = (select auth.uid()) and (select public.is_active_user())) or (select public.is_admin()));

create function public.submit_support_request(p_kind text, p_subject text, p_message text, p_order_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  clean_subject text := btrim(regexp_replace(coalesce(p_subject, ''), '[[:space:]]+', ' ', 'g'));
  clean_message text := btrim(coalesce(p_message, ''));
  order_status text;
  created public.support_requests;
begin
  if not public.is_active_user() then
    raise exception 'Sign in with an active account.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('question', 'technical', 'payment', 'refund') then
    raise exception 'Choose a request type.' using errcode = '22023';
  end if;
  if char_length(clean_subject) not between 3 and 150 or char_length(clean_message) not between 10 and 4000 then
    raise exception 'Enter a subject (3 to 150 characters) and a message (10 to 4000 characters).' using errcode = '22023';
  end if;
  if p_order_id is not null then
    select status into order_status from public.orders where id = p_order_id and user_id = caller_id;
    if not found then raise exception 'Order not found.' using errcode = 'P0002'; end if;
  end if;
  if p_kind = 'refund' and (p_order_id is null or order_status <> 'approved') then
    raise exception 'A refund request needs one of your paid orders.' using errcode = '22023';
  end if;
  if p_kind = 'refund' and exists (select 1 from public.support_requests
      where user_id = caller_id and order_id = p_order_id and kind = 'refund' and status <> 'closed') then
    raise exception 'A refund request is already open for this order.' using errcode = '23505';
  end if;
  if (select count(*) from public.support_requests where user_id = caller_id and status = 'open') >= 5 then
    raise exception 'Too many open requests. Wait for an answer first.' using errcode = '22023';
  end if;
  insert into public.support_requests (user_id, kind, order_id, subject, message)
  values (caller_id, p_kind, p_order_id, clean_subject, clean_message) returning * into created;
  return to_jsonb(created);
end;
$$;

create function public.admin_answer_support_request(p_request_id uuid, p_reply text, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  answered public.support_requests;
begin
  perform elitemed_private.require_admin();
  if p_status is null or p_status not in ('answered', 'closed') then
    raise exception 'Choose answered or closed.' using errcode = '22023';
  end if;
  if p_status = 'answered' and char_length(btrim(coalesce(p_reply, ''))) < 2 then
    raise exception 'Write a reply.' using errcode = '22023';
  end if;
  update public.support_requests set
    admin_reply = coalesce(nullif(btrim(p_reply), ''), admin_reply), status = p_status,
    answered_by = auth.uid(), answered_at = statement_timestamp(), updated_at = statement_timestamp()
  where id = p_request_id returning * into answered;
  if not found then raise exception 'Request not found.' using errcode = 'P0002'; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, new_data, reason)
  values (auth.uid(), 'support.answered', 'support_requests', p_request_id::text,
          jsonb_build_object('status', p_status, 'kind', answered.kind), left(p_reply, 500));
  return to_jsonb(answered);
end;
$$;
revoke all on function public.submit_support_request(text, text, text, uuid),
  public.admin_answer_support_request(uuid, text, text) from public, anon, service_role;
grant execute on function public.submit_support_request(text, text, text, uuid),
  public.admin_answer_support_request(uuid, text, text) to authenticated;

-- F3 ---------------------------------------------------------------------------------
create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (char_length(btrim(author_name)) between 2 and 80),
  author_role text not null default '' check (char_length(author_role) <= 120),
  quote text not null check (char_length(btrim(quote)) between 10 and 600),
  rating integer not null default 5 check (rating between 1 and 5),
  position integer not null default 0 check (position >= 0),
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.testimonials enable row level security;
revoke all on public.testimonials from public, anon, authenticated;
grant select on public.testimonials to anon, authenticated;
grant insert, update, delete on public.testimonials to authenticated;
create policy testimonials_public on public.testimonials for select to anon, authenticated using (is_published);
create policy testimonials_manage on public.testimonials for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- The three testimonials that were hard-coded on the home page.
insert into public.testimonials (author_name, author_role, quote, position) values
  ('Yasmine B.', '5ème année de médecine, Cardiologie',
   'Les arbres de décision en cardiologie et pneumologie ont rendu les révisions beaucoup plus structurées pour l’examen de fin d’année.', 1),
  ('Amine K.', '6ème année de médecine, Résidanat',
   'Ce que j’ai le plus apprécié, c’est la clarté des explications. Les corrigés détaillés m’ont permis d’aborder les épreuves théoriques avec confiance.', 2),
  ('Douaa B.', '5ème année de médecine, Pneumologie',
   'Un tutorat sérieux et bien pensé : des cours clairs, des annales corrigées et un contenu validé qui fait gagner un temps précieux.', 3);

-- F4 ---------------------------------------------------------------------------------
-- Paid orders stay (anonymised by the account_deletion migration's foreign keys).
-- Open orders would block the deletion, so the student is asked to wait for them.
create function public.delete_my_account(p_confirmation text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller_id uuid := auth.uid();
  caller_role text;
begin
  if caller_id is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_confirmation is distinct from 'SUPPRIMER' then
    raise exception 'Type SUPPRIMER to confirm.' using errcode = '22023';
  end if;
  select role into caller_role from public.profiles where id = caller_id for update;
  if caller_role = 'admin' then
    raise exception 'An administrator account cannot delete itself.' using errcode = '42501';
  end if;
  if exists (select 1 from public.orders where user_id = caller_id and status in ('pending', 'submitted')
             and not (status = 'pending' and expires_at <= statement_timestamp())) then
    raise exception 'Wait until your open orders are reviewed before deleting the account.' using errcode = '23514';
  end if;
  update public.orders set status = 'expired'
  where user_id = caller_id and status = 'pending' and expires_at <= statement_timestamp();
  delete from auth.users where id = caller_id;
end;
$$;
revoke all on function public.delete_my_account(text) from public, anon, service_role;
grant execute on function public.delete_my_account(text) to authenticated;

-- F5 ---------------------------------------------------------------------------------
create function public.admin_set_account_status(p_user_id uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  previous text;
begin
  perform elitemed_private.require_admin();
  if p_status is null or p_status not in ('active', 'suspended') or nullif(btrim(p_reason), '') is null then
    raise exception 'Choose active or suspended and give a reason.' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot change your own account status.' using errcode = '42501';
  end if;
  select status into previous from public.profiles where id = p_user_id for update;
  if not found then raise exception 'Account not found.' using errcode = 'P0002'; end if;
  if previous = p_status then return; end if;
  update public.profiles set status = p_status where id = p_user_id;
  -- A suspended student is signed out everywhere at once.
  if p_status = 'suspended' then
    delete from auth.sessions where user_id = p_user_id;
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, old_data, new_data, reason)
  values (auth.uid(), 'account.status_changed', 'account_status', p_user_id::text,
          jsonb_build_object('status', previous), jsonb_build_object('status', p_status), btrim(p_reason));
end;
$$;
revoke all on function public.admin_set_account_status(uuid, text, text) from public, anon, service_role;
grant execute on function public.admin_set_account_status(uuid, text, text) to authenticated;

drop function public.admin_users_overview();
create function public.admin_users_overview()
returns table (
  user_id uuid, email text, full_name text, phone text, created_at timestamptz, last_sign_in_at timestamptz,
  total_enrollments bigint, paid_enrollments bigint, role text, status text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform elitemed_private.require_admin();
  return query
    select u.id, u.email::text, p.full_name::text, p.phone::text, u.created_at, u.last_sign_in_at,
           count(o.id), count(o.id) filter (where o.status = 'approved'), p.role, p.status
    from public.profiles p join auth.users u on u.id = p.id
    left join public.orders o on o.user_id = p.id
    group by u.id, p.id order by u.created_at desc, u.id;
end;
$$;
revoke all on function public.admin_users_overview() from public, anon, service_role;
grant execute on function public.admin_users_overview() to authenticated;

notify pgrst, 'reload schema';
