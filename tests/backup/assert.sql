-- Runs only after comparison, since a full pull creates a transient snapshot.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','b2000000-0000-4000-8000-000000000001',true);
do $$
declare page jsonb := public.pull_changes(-1); rev bigint;
begin
  select revision into strict rev from public.sync_state;
  if rev < 3 or (page->>'cursor')::bigint is distinct from rev
    or (select max(revision) from public.sync_changes) is distinct from rev
    or (select count(*) from public.days) <> 1
    or (select count(*) from jsonb_object_keys((select data->'weeklyV1' from public.days))) <> 2
    or page->'collectionOwnedIds' is distinct from '["backup-drill"]'::jsonb
    or public.claim_collection('backup-drill')->>'status' is distinct from 'already-owned'
    or exists(select from public.profiles where user_id <> auth.uid())
    then raise exception 'restored sync, isolation, weekly records or entitlements differ'; end if;
  begin
    perform 1 from private.collection_ownership;
    raise exception 'private table exposed';
  exception when insufficient_privilege then null; end;
  begin
    update public.days set data=data;
    raise exception 'client write granted';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','44444444-4444-4444-8444-444444444444',true);
do $$begin
  if public.pull_changes(-1)->'collectionOwnedIds' is distinct from '[]'::jsonb
    or exists(select from public.days where user_id <> auth.uid())
    or not exists(select from public.import_batches where status='conflict')
    then raise exception 'cross-owner visibility or lost legacy conflict'; end if;
end $$;
set local role anon;
do $$begin
  begin
    perform public.pull_changes(-1);
    raise exception 'anon pull granted';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
