begin;
create temp table _r(ok boolean, name text);
insert into _r values ((select count(*) = 0 from public.testimonials where author_name in ('Yasmine B.','Amine K.','Douaa B.')), 'the sample testimonials are gone after migrating');
select case when ok then 'ok - ' else 'not ok - ' end || name from _r;
rollback;
