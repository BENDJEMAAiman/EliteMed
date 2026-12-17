-- PostgREST privileges and row policies are independent. Rebuild both so a
-- permissive policy from an earlier installation cannot broaden these rules.
do $$
declare t record; p record;
begin
  for t in select c.relname from pg_class c where c.relnamespace='public'::regnamespace
    and c.relkind in ('r','p') and not exists (
      select 1 from pg_depend d where d.classid='pg_class'::regclass and d.objid=c.oid and d.deptype='e'
    )
  loop
    execute format('alter table public.%I enable row level security', t.relname);
    if t.relname = any(array['profiles','students','year','speciality','module','year_speciality','module_year_speciality',
      'bundles','bundle_targets','bundle_items','item_assets','orders','order_items','entitlements','panier',
      'review','logs','access_log','admin_invites','app_settings','audit_log']) or starts_with(t.relname,'archive_') then
      for p in select policyname from pg_policies where schemaname='public' and tablename=t.relname loop
        execute format('drop policy %I on public.%I',p.policyname,t.relname);
      end loop;
      execute format('revoke all on table public.%I from public,anon,authenticated',t.relname);
    end if;
    if starts_with(t.relname,'archive_') then
      execute format('grant select on public.%I to authenticated',t.relname);
      execute format('create policy archive_admin_read on public.%I for select to authenticated using ((select public.is_admin()))',t.relname);
    end if;
  end loop;
end $$;

grant select on public.profiles to authenticated;
grant update(full_name,phone) on public.profiles to authenticated;
create policy profile_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy profile_edit on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select public.is_active_user()))
  with check (id = (select auth.uid()) and (select public.is_active_user()));

grant select, insert, update, delete on public.students to authenticated;
create policy student_record on public.students for all to authenticated
  using ((user_id = (select auth.uid()) and (select public.is_active_user())) or (select public.is_admin()))
  with check ((user_id = (select auth.uid()) and (select public.is_active_user())) or (select public.is_admin()));

do $$
declare t text; seq regclass;
begin
  foreach t in array array['year','speciality','module','year_speciality','module_year_speciality'] loop
    execute format('grant select on public.%I to anon,authenticated',t);
    execute format('grant insert, update, delete on public.%I to authenticated',t);
    execute format('create policy taxonomy_read on public.%I for select to anon,authenticated using (true)',t);
    execute format('create policy taxonomy_manage on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))',t);
    if t in ('year','speciality','module') then
      seq := pg_get_serial_sequence(format('public.%I',t),'id')::regclass;
      if seq is not null then execute format('grant usage on sequence %s to authenticated',seq); end if;
    end if;
  end loop;
end $$;

grant select, insert, update, delete on public.bundles,public.bundle_targets,public.bundle_items to authenticated;
-- Anonymous visitors and the catalogue view need only display metadata.
grant select(id,slug,title,description,faculty,faculty_name,year_label,price,access_days,is_published,archived_at)
  on public.bundles to anon;
grant select on public.bundle_targets,public.bundle_items to anon;
create policy published_bundles on public.bundles for select to anon,authenticated
  using (is_published and archived_at is null);
create policy purchased_bundles on public.bundles for select to authenticated
  using (public.has_bundle_access(id));
create policy public_targets on public.bundle_targets for select to anon,authenticated
  using (exists(select 1 from public.bundles b where b.id=bundle_id and b.is_published and b.archived_at is null));
create policy published_items on public.bundle_items for select to anon,authenticated
  using (is_published and exists(select 1 from public.bundles b where b.id=bundle_id and b.is_published and b.archived_at is null));
create policy purchased_items on public.bundle_items for select to authenticated
  using (is_published and public.has_bundle_access(bundle_id));
do $$
declare t text;
begin
  foreach t in array array['bundles','bundle_targets','bundle_items','item_assets'] loop
    execute format('create policy catalogue_manage on public.%I for all to authenticated using ((select public.is_admin())) with check ((select public.is_admin()))',t);
  end loop;
end $$;

create view public.catalogue with (security_invoker=true,security_barrier=true) as
  select b.id,b.slug,b.title,b.description,b.faculty,b.faculty_name,b.year_label,b.price,b.access_days,
    array(select distinct case s.name when 'Medicine' then 'medecine' when 'Dentistry' then 'medecine-dentaire'
             when 'Pharmacy' then 'pharmacie' else s.name end
          from public.bundle_targets t join public.speciality s on s.id=t.speciality_id
          where t.bundle_id=b.id order by 1) as target_faculties,
    array(select distinct y.label from public.bundle_targets t join public.year y on y.id=t.year_id
          where t.bundle_id=b.id order by y.label) as target_years
  from public.bundles b where b.is_published and b.archived_at is null;
revoke all on public.catalogue from public,anon,authenticated;
grant select on public.catalogue to anon,authenticated;

grant select(id,item_id,mime_type),insert,update,delete on public.item_assets to authenticated;
create policy entitled_asset_metadata on public.item_assets for select to authenticated
  using (exists(select 1 from public.bundle_items i where i.id=item_id and i.is_published and public.has_bundle_access(i.bundle_id)));

do $$
declare t text;
begin
  foreach t in array array['orders','order_items','entitlements','access_log'] loop
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy owner_or_admin on public.%I for select to authenticated using ((user_id=(select auth.uid()) and (select public.is_active_user())) or (select public.is_admin()))',t);
  end loop;
  foreach t in array array['logs','audit_log','app_settings','admin_invites'] loop
    if t='admin_invites' then
      grant select(id,created_by,created_at,expires_at,redeemed_by,redeemed_at) on public.admin_invites to authenticated;
    else
      execute format('grant select on public.%I to authenticated',t);
    end if;
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))',t);
  end loop;
end $$;
grant insert,update,delete on public.app_settings to authenticated;
create policy settings_manage on public.app_settings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

grant select,insert,delete on public.panier to authenticated;
create policy cart_read on public.panier for select to authenticated
  using ((user_id=(select auth.uid()) and (select public.is_active_user())) or (select public.is_admin()));
create policy cart_add on public.panier for insert to authenticated
  with check (user_id=(select auth.uid()) and (select public.is_active_user()) and exists (
    select 1 from public.bundle_items i join public.bundles b on b.id=i.bundle_id
    where i.id=item_id and i.is_published and b.is_published and b.archived_at is null));
create policy cart_remove on public.panier for delete to authenticated
  using (user_id=(select auth.uid()) and (select public.is_active_user()));
grant select(item_id,rating,comment,created_at) on public.review to anon;
grant select,insert,delete,update(rating,comment) on public.review to authenticated;
create policy published_reviews on public.review for select to anon,authenticated
  using (exists(select 1 from public.bundle_items i join public.bundles b on b.id=i.bundle_id
    where i.id=item_id and i.is_published and b.is_published and b.archived_at is null));
create policy own_review on public.review for all to authenticated
  using (user_id=(select auth.uid()) and (select public.is_active_user()))
  with check (user_id=(select auth.uid()) and exists(select 1 from public.bundle_items i
    where i.id=item_id and i.is_published and public.has_bundle_access(i.bundle_id)));
create policy moderate_review on public.review for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
  ('proofs','proofs',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf']),
  ('content','content',false,null,null),
  ('covers','covers',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
update storage.buckets set public=false where id in ('receipts','course-files');

create function elitemed_private.proof_access(path text, operation text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.is_active_user() and exists(
    select 1 from public.orders o
    where o.user_id=auth.uid() and split_part(path,'/',1)=o.user_id::text and split_part(path,'/',2)=o.id::text
      and path ~ '^[^/]+/[^/]+/[^/]+$' and split_part(path,'/',3) not in ('.','..')
      and case operation when 'read' then true
        when 'insert' then o.status in ('pending','submitted') and (o.status='submitted' or o.expires_at>statement_timestamp())
          and o.proof_path is distinct from path
        when 'delete' then o.proof_path is distinct from path else false end);
$$;
create function elitemed_private.legacy_proof_read(path text)
returns boolean language sql stable security definer set search_path='' as $$
  select public.is_active_user() and exists(select 1 from public.orders
    where user_id=auth.uid() and proof_path=path and proof_bucket='receipts');
$$;
-- Only clearly identified streaming media have direct entitled Storage reads.
-- PDFs and other documents are served exclusively through the watermarking worker.
create function elitemed_private.stream_access(path text, object_mime text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.item_assets a join public.bundle_items i on i.id=a.item_id
    where a.storage_path=path and i.is_published and i.media_type in ('audio','video')
      and lower(path) !~ '[.]pdf$' and a.mime_type=object_mime and starts_with(a.mime_type,i.media_type||'/')
      and elitemed_private.user_has_entitlement(auth.uid(),i.bundle_id));
$$;
revoke all on function elitemed_private.proof_access(text,text),elitemed_private.legacy_proof_read(text),
  elitemed_private.stream_access(text,text) from public, anon;
grant execute on function elitemed_private.proof_access(text,text),elitemed_private.legacy_proof_read(text),
  elitemed_private.stream_access(text,text) to authenticated;

-- Restrictive guards compose with any pre-existing permissive bucket policies.
-- Unrelated buckets keep their existing policies. Legacy buckets become read-only.
create policy elitemed_storage_select_guard on storage.objects as restrictive for select to authenticated
  using (case bucket_id when 'covers' then true
    when 'proofs' then (select public.is_admin()) or elitemed_private.proof_access(name,'read')
    when 'receipts' then (select public.is_admin()) or elitemed_private.legacy_proof_read(name)
    when 'content' then (select public.is_admin()) or elitemed_private.stream_access(name,metadata->>'mimetype')
    when 'course-files' then (select public.is_admin()) else true end);
create policy elitemed_storage_select on storage.objects for select to authenticated
  using (bucket_id in ('proofs','content','covers','receipts','course-files'));
create policy elitemed_storage_anon_guard on storage.objects as restrictive for all to anon
  using (bucket_id not in ('proofs','content','receipts','course-files'))
  with check (bucket_id not in ('proofs','content','receipts','course-files','covers'));
create policy elitemed_cover_read on storage.objects for select to anon using (bucket_id='covers');
create policy elitemed_storage_insert_guard on storage.objects as restrictive for insert to authenticated
  with check (case when bucket_id='proofs' then elitemed_private.proof_access(name,'insert')
    when bucket_id in ('content','covers') then (select public.is_admin())
    else bucket_id not in ('receipts','course-files') end);
create policy elitemed_storage_insert on storage.objects for insert to authenticated
  with check (bucket_id in ('proofs','content','covers'));
create policy elitemed_storage_update_guard on storage.objects as restrictive for update to authenticated
  using (case when bucket_id in ('content','covers') then (select public.is_admin())
    else bucket_id not in ('proofs','receipts','course-files') end)
  with check (case when bucket_id in ('content','covers') then (select public.is_admin())
    else bucket_id not in ('proofs','receipts','course-files') end);
create policy elitemed_storage_update on storage.objects for update to authenticated
  using (bucket_id in ('content','covers')) with check (bucket_id in ('content','covers'));
create policy elitemed_storage_delete_guard on storage.objects as restrictive for delete to authenticated
  using (case when bucket_id='proofs' then elitemed_private.proof_access(name,'delete')
    when bucket_id in ('content','covers') then (select public.is_admin())
    else bucket_id not in ('receipts','course-files') end);
create policy elitemed_storage_delete on storage.objects for delete to authenticated
  using (bucket_id in ('proofs','content','covers'));
-- No user may remove an attached proof or any cover through an old anonymous policy.
create policy elitemed_no_anon_delete on storage.objects as restrictive for delete to anon
  using (bucket_id not in ('proofs','content','covers','receipts','course-files'));

do $$
declare old_table record;
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
    for old_table in select tablename from pg_publication_tables
      where pubname='supabase_realtime' and schemaname='elitemed_legacy' loop
      execute format('alter publication supabase_realtime drop table elitemed_legacy.%I',old_table.tablename);
    end loop;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='orders') then
      alter publication supabase_realtime add table public.orders;
    end if;
  end if;
end $$;
