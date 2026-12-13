-- =====================================================================
-- EliteMed — DIAGNOSTIC de la base live (lecture seule, ne modifie rien)
-- Supabase → SQL Editor → coller, Run, puis copier la cellule « result »
-- et la coller dans la conversation. Ne contient aucune donnée d'étudiant
-- (uniquement la structure, les règles RLS et le nombre de lignes).
-- =====================================================================

select jsonb_pretty(jsonb_build_object(

  'columns', coalesce((
    select jsonb_agg(jsonb_build_object(
             't', table_name, 'c', column_name, 'type', data_type,
             'null', is_nullable, 'default', column_default)
           order by table_name, ordinal_position)
    from information_schema.columns
    where table_schema = 'public'), '[]'::jsonb),

  'constraints', coalesce((
    select jsonb_agg(jsonb_build_object(
             't', conrelid::regclass::text, 'name', conname,
             'kind', contype, 'def', pg_get_constraintdef(oid))
           order by conrelid::regclass::text, conname)
    from pg_constraint
    where connamespace = 'public'::regnamespace), '[]'::jsonb),

  'rls_enabled', coalesce((
    select jsonb_agg(jsonb_build_object('t', relname, 'rls', relrowsecurity)
           order by relname)
    from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r'), '[]'::jsonb),

  'policies', coalesce((
    select jsonb_agg(jsonb_build_object(
             't', tablename, 'name', policyname, 'cmd', cmd,
             'roles', roles, 'using', qual, 'check', with_check)
           order by tablename, policyname)
    from pg_policies
    where schemaname = 'public'), '[]'::jsonb),

  'row_counts', coalesce((
    select jsonb_agg(jsonb_build_object('t', table_name, 'rows', n)
           order by table_name)
    from (
      select table_name,
             (xpath('/row/c/text()',
                query_to_xml(format('select count(*) as c from %I.%I',
                                    table_schema, table_name), false, true, '')))[1]::text::int as n
      from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    ) x), '[]'::jsonb),

  'functions', coalesce((
    select jsonb_agg(jsonb_build_object(
             'name', p.proname,
             'args', pg_get_function_identity_arguments(p.oid))
           order by p.proname)
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace), '[]'::jsonb),

  'triggers', coalesce((
    select jsonb_agg(jsonb_build_object(
             't', tgrelid::regclass::text, 'name', tgname)
           order by tgrelid::regclass::text, tgname)
    from pg_trigger
    where not tgisinternal
      and tgrelid in (select oid from pg_class where relnamespace = 'public'::regnamespace)), '[]'::jsonb),

  'storage_buckets', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', id, 'public', public,
             'size_limit', file_size_limit, 'mime', allowed_mime_types))
    from storage.buckets), '[]'::jsonb)

)) as result;
