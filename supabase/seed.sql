-- Reference data from the live CSV export. Preserve existing IDs, including on
-- installations where another ID already represents the same label.
begin;
create temp table em_seed_year(id integer primary key,label text unique) on commit drop;
create temp table em_seed_speciality(id integer primary key,name text unique) on commit drop;
create temp table em_seed_module(id integer primary key,name text unique) on commit drop;
insert into em_seed_year values
  (8,'Year 1'),(9,'Year 2'),(10,'Year 3'),(11,'Year 4'),(12,'Year 5'),(13,'Year 6'),(14,'Year 7');
insert into em_seed_speciality values (4,'Medicine'),(5,'Dentistry'),(6,'Pharmacy');
insert into em_seed_module values
  (14,'Anatomy'),(15,'Histology'),(16,'Biochemistry'),(17,'Physiology'),(18,'Microbiology'),
  (19,'Pathology'),(20,'Pharmacology'),(21,'Dental Anatomy'),(22,'Dental Materials'),
  (23,'Oral Surgery'),(24,'Pharmaceutical Chemistry'),(25,'Galenic Pharmacy'),(26,'Pharmacognosy');

do $$
declare
  rel text;
  label_col text;
  seq_name regclass;
  highest bigint;
  existing bigint;
  duplicate_label boolean;
begin
  foreach rel in array array['year','speciality','module'] loop
    label_col := case when rel='year' then 'label' else 'name' end;
    execute format('lock table public.%I in share row exclusive mode',rel);
    execute format('select exists (select from public.%1$I t join em_seed_%1$s s using (%2$I)
                    group by t.%2$I having count(*)>1)',rel,label_col) into duplicate_label;
    if duplicate_label then raise exception 'Duplicate taxonomy labels in %. Resolve before seeding.',rel; end if;
    execute format('insert into public.%1$I(id,%2$I) overriding system value
                    select s.id,s.%2$I from em_seed_%1$s s where not exists
                    (select from public.%1$I t where t.%2$I=s.%2$I) on conflict (id) do nothing',rel,label_col);
    seq_name := pg_get_serial_sequence(format('public.%I',rel),'id')::regclass;
    if seq_name is not null then
      execute format('select max(id) from public.%I',rel) into highest;
      execute format('select last_value from %s',seq_name) into existing;
      perform setval(seq_name,greatest(highest,existing),true);
    end if;
    -- If a seed ID is already used by a different label, use the table-generated ID.
    execute format('insert into public.%1$I(%2$I) select s.%2$I from em_seed_%1$s s
                    where not exists (select from public.%1$I t where t.%2$I=s.%2$I)',rel,label_col);
  end loop;
end $$;

insert into public.year_speciality(year_id,speciality_id)
select y.id,s.id from (values
  (8,4),(8,5),(8,6),(9,4),(9,5),(9,6),(10,4),(10,5),(10,6),(11,4),(11,5),(11,6),
  (12,4),(12,5),(12,6),(13,4),(14,4)
) v(year_id,speciality_id)
join em_seed_year sy on sy.id=v.year_id join public.year y on y.label=sy.label
join em_seed_speciality ss on ss.id=v.speciality_id join public.speciality s on s.name=ss.name
on conflict do nothing;

insert into public.module_year_speciality(module_id,year_id,speciality_id)
select m.id,y.id,s.id from (values
  (14,8,4),(14,8,5),(14,8,6),(15,8,4),(15,8,5),(16,8,4),(16,9,6),
  (17,9,4),(17,9,5),(18,10,4),(18,10,6),(19,10,4),(19,10,5),(20,11,4),
  (20,11,6),(21,8,5),(21,9,5),(22,9,5),(23,11,5),(24,9,6),(24,10,6),
  (25,10,6),(25,11,6),(26,11,6)
) v(module_id,year_id,speciality_id)
join em_seed_module sm on sm.id=v.module_id join public.module m on m.name=sm.name
join em_seed_year sy on sy.id=v.year_id join public.year y on y.label=sy.label
join em_seed_speciality ss on ss.id=v.speciality_id join public.speciality s on s.name=ss.name
on conflict do nothing;
commit;
