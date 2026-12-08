-- Permanent, account-scoped entitlements. The approved art catalog is NOT the
-- release catalog. Leave this empty until a separate approved artwork release.
create table private.collection_release (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{0,63}$' and id not in ('deer','whale','worldtree')),
  claimable boolean not null default false
);
create table private.collection_ownership (
  user_id uuid not null references auth.users(id) on delete cascade,
  collection_id text not null references private.collection_release(id),
  acquired_at timestamptz not null default now(),
  primary key(user_id, collection_id)
);
alter table private.collection_release enable row level security;
alter table private.collection_ownership enable row level security;
revoke all on private.collection_release,private.collection_ownership from public,anon,authenticated;

create function private.owned_collection_ids(u uuid) returns jsonb
language sql stable set search_path='' as $$
  select coalesce(jsonb_agg(collection_id order by collection_id),'[]'::jsonb)
  from private.collection_ownership where user_id=u;
$$;

-- Existing day milestones are monotonic committed record metadata. This
-- reward is based on the user's self-reported practice, not a financial asset.
create function private.collection_peak(u uuid) returns bigint
language sql stable set search_path='' as $$
  select coalesce(max(case when jsonb_typeof(data->'constellationPeak')='number'
      and data->>'constellationPeak' ~ '^[0-9]{1,15}$'
      then (data->>'constellationPeak')::bigint else 0 end),0)
  from public.days where user_id=u and not deleted;
$$;

create function public.claim_collection(p_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=private.owner(); peak bigint; earned bigint; used bigint; outcome text;
begin
  if not (select writes_enabled from private.sync_controls where singleton) then raise exception 'sync_paused'; end if;
  insert into public.sync_state(user_id) values(u) on conflict do nothing;
  perform 1 from public.sync_state where user_id=u for update;
  if exists(select 1 from private.collection_ownership where user_id=u and collection_id=p_id) then
    outcome:='already-owned';
  elsif not exists(select 1 from private.collection_release where id=p_id and claimable) then
    outcome:='not-released';
  else
    peak:=private.collection_peak(u);
    earned:=case when peak<600 then 0 else 1+(peak-600)/200 end;
    select count(*) into used from private.collection_ownership where user_id=u;
    if used>=earned then outcome:='no-choice';
    else
      insert into private.collection_ownership(user_id,collection_id) values(u,p_id);
      outcome:='claimed';
    end if;
  end if;
  return jsonb_build_object('status',outcome,'ownedIds',private.owned_collection_ids(u));
end $$;

-- Add an ownership snapshot to the existing additive pull contract.
-- No new entity kind or cursor behavior, so older clients can ignore it.
alter function public.pull_changes(bigint,uuid,integer) set schema private;
alter function private.pull_changes(bigint,uuid,integer) rename to pull_changes_before_collection_ownership;
create function public.pull_changes(p_cursor bigint,p_snapshot uuid default null,p_offset integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.owner(); result jsonb;
begin
  result:=private.pull_changes_before_collection_ownership(p_cursor,p_snapshot,p_offset);
  return result||jsonb_build_object('collectionOwnedIds',private.owned_collection_ids(u));
end $$;

-- Explicit guest import transfers previously acquired rights, never ordinary
-- sync writes. Only the hashed/staged frozen source can supply the IDs and
-- their earned milestone. Preserve both sets of real rights if they overlap
-- the same milestone: future claims remain blocked until newly earned.
alter function public.commit_import(uuid,text) set schema private;
alter function private.commit_import(uuid,text) rename to commit_import_before_collection_ownership;
create function public.commit_import(p_batch uuid,p_content text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=private.owner(); result jsonb; e jsonb; item jsonb; candidate_id text;
  source_ids text[]:='{}'; peak bigint:=0; n bigint;
begin
  result:=private.commit_import_before_collection_ownership(p_batch,p_content);
  if result->>'status'<>'applied' or result->>'verified'<>'true' then return result; end if;
  -- The underlying commit validates the exact hash, immutable batch, owner
  -- and all rows, and holds the per-account lock through this transaction.
  for e in select value from jsonb_array_elements(p_content::jsonb) loop
    if e->>'kind'<>'days' or (e->>'deleted')::boolean then continue; end if;
    if jsonb_typeof(e->'data'->'constellationPeak')='number' and
       e->'data'->>'constellationPeak' ~ '^[0-9]{1,15}$' then
      peak:=greatest(peak,(e->'data'->>'constellationPeak')::bigint);
    end if;
    if not (e->'data' ? 'constellationOwnedIds') then continue; end if;
    if jsonb_typeof(e->'data'->'constellationOwnedIds') is distinct from 'array' then raise exception 'invalid_collection_ownership'; end if;
    for item in select value from jsonb_array_elements(e->'data'->'constellationOwnedIds') loop
      if jsonb_typeof(item) is distinct from 'string' then raise exception 'invalid_collection_ownership'; end if;
      candidate_id:=item#>>'{}';
      if not exists(select 1 from private.collection_release r where r.id=candidate_id) then raise exception 'invalid_collection_ownership'; end if;
      if not candidate_id=any(source_ids) then source_ids:=array_append(source_ids,candidate_id); end if;
    end loop;
  end loop;
  n:=case when peak<600 then 0 else 1+(peak-600)/200 end;
  if cardinality(source_ids)>n then raise exception 'invalid_collection_ownership'; end if;
  insert into private.collection_ownership(user_id,collection_id)
    select u,unnest(source_ids) on conflict do nothing;
  return result;
end $$;

revoke all on function private.owned_collection_ids(uuid),private.collection_peak(uuid),
  private.pull_changes_before_collection_ownership(bigint,uuid,integer),private.commit_import_before_collection_ownership(uuid,text)
  from public,anon,authenticated;
revoke all on function public.claim_collection(text),public.pull_changes(bigint,uuid,integer),public.commit_import(uuid,text)
  from public,anon,authenticated;
grant execute on function public.claim_collection(text),public.pull_changes(bigint,uuid,integer),public.commit_import(uuid,text) to authenticated;
