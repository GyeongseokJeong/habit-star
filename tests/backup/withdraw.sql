-- Only run in the two synthetic --postgres drill databases. No user input.
-- Stand in for an independently retained deletion request made after the dump.
begin;
do $$
declare
  target constant uuid := 'b2000000-0000-4000-8000-000000000001';
  other constant uuid := '44444444-4444-4444-8444-444444444444';
  rel regclass;
  remains boolean;
begin
  if not exists (select from auth.users where id=target and email='restore@example.test')
     or not exists (select from private.collection_ownership where user_id=target and collection_id='backup-drill')
     or not exists (select from private.recap_reports where user_id=target and period='2020-12')
     or not exists (select from public.days where user_id=target and data ? 'weeklyV1')
    then raise exception 'missing disposable restore fixture'; end if;
  delete from auth.users where id=target;
  if not found or exists (select from auth.users where id=target)
     or not exists (select from public.import_batches where user_id=other and status='conflict')
    then raise exception 'incorrect account withdrawal'; end if;
  for rel in
    select c.oid::regclass from pg_class c
      join pg_namespace n on n.oid=c.relnamespace
      join pg_attribute a on a.attrelid=c.oid
    where n.nspname in ('public','private') and c.relkind='r'
      and a.attname='user_id' and not a.attisdropped
  loop
    execute format('select exists (select from %s where user_id=$1)', rel) into remains using target;
    if remains then raise exception 'withdrawn account data remains in %', rel; end if;
  end loop;
end $$;
commit;
