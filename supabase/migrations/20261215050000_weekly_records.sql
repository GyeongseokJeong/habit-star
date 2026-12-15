-- Versioned additive extension. Never rewrite an existing day or issue a point transaction.
-- Only ever union immutable request IDs inside the existing per-user revision lock.
alter table private.sync_controls add column weekly_enabled boolean not null default true;

create function private.valid_week_rule(r jsonb) returns boolean language sql immutable set search_path='' as $$
  select r='null'::jsonb or (
    r->>'mode' in ('goal','limit') and jsonb_typeof(r->'once')='boolean' and
    jsonb_typeof(r->'n')='number' and r->>'n' ~ '^[0-9]{1,2}$' and
    (r->>'n')::int between (case when r->>'mode'='goal' then 1 else 0 end)
    and (case when r->'once'='false'::jsonb then 99 when r->>'mode'='goal' then 7 else 6 end)
  );
$$;

create function private.validate_weekly(u uuid, d date, incoming jsonb, previous jsonb)
returns void language plpgsql set search_path='' as $$
declare k text; e jsonb; rd date; mon date; settings jsonb;
begin
 if jsonb_typeof(incoming) is distinct from 'object' then raise exception 'invalid_weekly'; end if;
 for k,e in select * from jsonb_each(incoming) loop
  if previous ? k then
   if previous->k is distinct from e then raise exception 'weekly_id_reused'; end if;
   continue;
  end if;
  if not (select weekly_enabled from private.sync_controls where singleton) then raise exception 'weekly_paused'; end if;
  if jsonb_typeof(e) is distinct from 'object' or not (e ?& array['id','habit','day','type','at','zone','seq'])
     or (e->>'day') is distinct from d::text or (e->>'id') is distinct from k or k::uuid::text<>k
     or (e->>'habit')::uuid is null or (e->>'habit')::uuid::text<>e->>'habit'
     or jsonb_typeof(e->'seq') is distinct from 'number' or e->>'seq' !~ '^[1-9][0-9]{0,14}$'
     or jsonb_typeof(e->'zone') is distinct from 'string' or jsonb_typeof(e->'at') is distinct from 'string'
     or e->>'at' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$'
     then raise exception 'invalid_weekly'; end if;
  if exists(select from public.days where user_id=u and local_date<>d and data->'weeklyV1' ? k)
     then raise exception 'weekly_id_reused'; end if;
  rd:=(((e->>'at')::timestamptz at time zone (e->>'zone')) - interval '5 hours')::date;
  mon:=date_trunc('week',rd::timestamp)::date;
  case e->>'type'
  when 'define' then
    settings:=e->'settings';
    if rd<>d or (settings->>'id') is distinct from (e->>'habit') or
       not coalesce(private.valid_week_rule(e->'rule'),false) or
       (e ? 'archived' and jsonb_typeof(e->'archived')<>'boolean') or
       (settings ? 'widget' and jsonb_typeof(settings->'widget')<>'boolean') or
       (e ? 'next' and ((e->'next'->>'from') is distinct from (mon+7)::text or
       not coalesce(private.valid_week_rule(e->'next'->'rule'),false)))
       then raise exception 'invalid_weekly_definition'; end if;
    perform private.validate('habits','{"scheduledTime":null,"position":0}'::jsonb||settings);
  when 'practice' then
    if d not between mon-7 and rd or jsonb_typeof(e->'add') is distinct from 'boolean'
       or jsonb_typeof(e->'remove') is distinct from 'array'
       or exists(select from jsonb_array_elements_text(e->'remove') v where v::uuid is null)
       or (e ? 'rating' and (jsonb_typeof(e->'rating')<>'number' or e->>'rating' !~ '^[0-5]$'))
       or (e ? 'memo' and (jsonb_typeof(e->'memo')<>'string' or length(e->>'memo')>500))
       then raise exception 'invalid_weekly_practice'; end if;
  when 'confirm' then
    -- Evidence can be stale on arrival. Preserve it for replay, never grant a balance from it.
    if d<>mon-1 or jsonb_typeof(e->'proof') is distinct from 'string'
      or split_part(e->>'proof','|',1)<>(mon-7)::text or split_part(e->>'proof','|',2)<>'limit'
      or cardinality(string_to_array(e->>'proof','|'))<>11 then raise exception 'invalid_weekly_confirmation'; end if;
  else raise exception 'invalid_weekly_type';
  end case;
 end loop;
end $$;
revoke all on function private.valid_week_rule(jsonb),private.validate_weekly(uuid,date,jsonb,jsonb) from public,anon,authenticated;

create or replace function private.write_entity(e jsonb,u uuid,v bigint)returns void language plpgsql set search_path='' as $$
begin
 perform private.validate(e->>'kind',e->'data');
 if e->>'kind'='habits'then
 insert into public.habits values(u,(e->>'id')::uuid,e->'data',v,(e->>'deleted')::boolean,now()) on conflict(user_id,id)do update set data=excluded.data,version=v,deleted=excluded.deleted,updated_at=now();
 elsif e->>'kind'='days'then
 insert into public.days values(u,(e->>'day')::date,e->'data',v,(e->>'deleted')::boolean,now())on conflict(user_id,local_date)do update
 set data=excluded.data,version=v,updated_at=now()
 where not days.deleted and not excluded.deleted
   and excluded.data ?| array['constellationSelection','constellationOwner','constellationPeak','weeklyV1']
   and days.data is distinct from excluded.data;
 else
 insert into public.habit_entries values(u,(e->>'day')::date,(e->>'id')::uuid,e->'data',v,(e->>'deleted')::boolean,now())on conflict(user_id,local_date,habit_id)do update set data=excluded.data,version=v,deleted=excluded.deleted,updated_at=now();
 end if;
end $$;

-- A weekly client reports observations, never an authoritative reward balance.
-- Verify a NEW permanent milestone from committed inputs under the existing owner lock.
-- Existing peak receipts and acquired rights remain valid after a correction.
-- Only the verified import path supplies a frozen batch and checkpoint. Live
-- member totals never consume the guest's historical values.
create function private.weekly_total(u uuid, batch uuid default null, inputs jsonb default null) returns bigint
language sql stable set search_path='' as $$
with source as materialized (
  select item from public.import_items i cross join lateral jsonb_array_elements(i.items) item
  where batch is not null and i.user_id=u and i.batch_id=batch
), day_rows as (
  select local_date,data from public.days where batch is null and user_id=u and not deleted
  union all
  select (item->>'day')::date,item->'data' from source
  where item->>'kind'='days' and item->'deleted'='false'
), facts as materialized (
  select d.local_date as day, e.key as id, e.value as f, e.value->>'habit' as habit,
         (e.value->>'seq')::bigint as seq
  from day_rows d cross join lateral jsonb_each(d.data->'weeklyV1') e
  where batch is null or (e.value->>'seq')::bigint <= (inputs->>'seq')::bigint
), rules as (
  select day,id,habit,seq, f->'rule' as r,f->'next' as change, f->'archived'='true' as archived
  from facts where f->>'type'='define'
), practices as (
  select * from facts where f->>'type'='practice'
), removals as (
  select day,habit,jsonb_array_elements_text(f->'remove') as id from practices
), counts as (
  select p.day,p.habit,
    count(*) filter (where p.f->'add'='true' and r.id is null) as n,
    string_agg(p.id,'.' order by p.seq,p.id) filter (where p.f->'add'='true' or jsonb_array_length(p.f->'remove')>0) as proof
  from practices p left join (select distinct * from removals) r using(day,habit,id)
  group by p.day,p.habit
), goals as (
  select c.day,c.habit from counts c cross join lateral (
    select case when change->>'from'<=c.day::text then change->'rule' else r end as rule,archived and day<c.day as archived
    from rules where habit=c.habit and day<=c.day order by seq desc,id desc limit 1
  ) r where c.n>0 and r.archived is not true and r.rule->>'mode'='goal'
), evidence as (
  select distinct e.day,e.habit,e.f->>'proof' as proof,r.rule from facts e cross join lateral (
    select case when change->>'from'<=e.day::text then change->'rule' else r end as rule,archived
    from rules where habit=e.habit and day<=e.day order by seq desc,id desc limit 1
  ) r cross join lateral (
    select case when change->>'from'<=(e.day-6)::text then change->'rule' else r end as rule,archived
    from rules where habit=e.habit and day<=e.day-6 order by seq desc,id desc limit 1
  ) monday
  where e.f->>'type'='confirm' and r.rule->>'mode'='limit' and monday.rule=r.rule
    and monday.archived is not true and r.archived is not true
), valid as (
  select e.day,e.habit from evidence e cross join generate_series(0,6) i
  left join counts c on c.habit=e.habit and c.day=e.day-6+i
  group by e.day,e.habit,e.rule,e.proof
  having sum(case when e.rule->'once'='true' then least(1,coalesce(c.n,0)) else coalesce(c.n,0) end)<=(e.rule->>'n')::int
    and e.proof=concat_ws('|',(e.day-6)::text,'limit',e.rule->>'n',case when e.rule->'once'='true' then 1 else 0 end,
      string_agg(coalesce(c.proof,''),'|' order by i))
), bonuses as (
  select day,least(3,count(distinct habit)) points from valid group by day
), daily_rows as (
  select local_date,habit_id::text as habit_key,data->'completed'='true' as done,
      not(data ? 'repeatDays') or data->'repeatDays' @> jsonb_build_array(extract(dow from local_date)::int) as scheduled
  from public.habit_entries where batch is null and user_id=u and not deleted
  union all
  -- Only rows actually present in the owner's frozen import can contribute.
  select (item->>'day')::date,item->>'id',bits in ('1','3'),bits in ('2','3')
  from source cross join lateral (select inputs->'daily'->>(item->>'key') as bits) flags
  where item->>'kind'='habit_entries' and bits in ('0','1','2','3')
), daily as (
  select local_date as day,done,scheduled from daily_rows h where not exists
    (select 1 from goals where day=h.local_date and habit=h.habit_key)
  union all select day,true,true from goals
), measures as (
  select day,count(*) filter(where done) a,count(*) filter(where scheduled) s,
    count(*) filter(where scheduled and done) c from daily group by day
)
select (coalesce((select sum(case when day<date '2026-12-08' then least(3,a) when a=0 then 0
  when a>=5 or (s>0 and 10*c>=7*s) then 3 when a>=3 or (s>0 and 2*c>=s) then 2 else 1 end) from measures),0)
  +coalesce((select sum(points) from bonuses),0))::bigint
$$;
revoke all on function private.weekly_total(uuid,uuid,jsonb) from public,anon,authenticated;


create or replace function private.apply(p jsonb,u uuid)returns jsonb language plpgsql set search_path='' as $$
declare prior_peak bigint; verified bigint; checkpoint jsonb; prior record;c jsonb;r jsonb;m jsonb;outrows jsonb:='[]';writes jsonb:='[]';bad boolean:=false;v bigint;result jsonb;oid uuid:=(p->>'id')::uuid;cid uuid;prior_selection text;keys text[]:='{}';
begin
 if not(select writes_enabled from private.sync_controls where singleton)then raise exception 'sync_paused';end if;
 insert into public.sync_state(user_id)values(u)on conflict do nothing;
 perform 1 from public.sync_state where user_id=u for update;
 select request,sync_operations.result into prior from public.sync_operations where user_id=u and operation_id=oid;
 if found then if prior.request<>p then raise exception 'operation_id_reused';end if;return prior.result;end if;
 if jsonb_typeof(p->'changes')<>'array'or jsonb_array_length(p->'changes')=0 then raise exception 'invalid_changes';end if;
 if p ? 'conflictId'then
 perform 1 from public.conflicts where user_id=u and id=(p->>'conflictId')::uuid and not resolved;
 if not found then raise exception 'conflict_already_resolved';end if;
 end if;
 for c in select value from jsonb_array_elements(p->'changes')loop
 if c->>'kind'='days' and c->>'id'<>c->>'day'then raise exception 'invalid_day_key';end if;
 if c->>'key'<> (c->>'kind')||':'||(c->>'day')||':'||(c->>'id')or (c->>'key')=any(keys)then raise exception 'invalid_key';end if;keys:=array_append(keys,c->>'key');
 -- Guest-only proof lives in the frozen batch, never in the member's day.
 if c->>'kind'='days' then c:=c #- '{data,guestPeakInputs}'; end if;
 perform private.validate(c->>'kind',c->'data');
 r:=private.entity(c->>'kind',c->>'id',c->>'day',u);
 if r is not null then outrows:=outrows||jsonb_build_array(r);end if;
 -- Day metadata is not a competing habit edit. The first committed owner
 -- wins for that record day; selection changes follow explicit write order.
 -- A seed/import may fill absent metadata but must not overwrite an existing
 -- member's choice. Preserve every unrelated field of the day.
 if c->>'kind'='days' and c->'data' ?| array['constellationSelection','constellationOwner','constellationPeak','weeklyV1'] then
  if c->'data' ? 'weeklyV1' then
   perform private.validate_weekly(u,(c->>'day')::date,c->'data'->'weeklyV1',r->'data'->'weeklyV1');
  end if;
  if (c->'data' ? 'constellationSelection' and
      (jsonb_typeof(c->'data'->'constellationSelection') is distinct from 'string' or
       c->'data'->>'constellationSelection' !~ '^[a-z][a-z0-9-]{0,63}$'))
   or (c->'data' ? 'constellationOwner' and
      (jsonb_typeof(c->'data'->'constellationOwner') is distinct from 'string' or
       c->'data'->>'constellationOwner' !~ '^[a-z][a-z0-9-]{0,63}$')) then
   raise exception 'invalid_constellation_metadata';
  end if;
  if c->'data' ? 'constellationPeak' and
     (jsonb_typeof(c->'data'->'constellationPeak') is distinct from 'number' or
      c->'data'->>'constellationPeak' !~ '^[0-9]{1,15}$' or
      (c->'data'->>'constellationPeak')::numeric < 600 or
      mod((c->'data'->>'constellationPeak')::numeric,200) <> 0) then
   raise exception 'invalid_constellation_peak';
  end if;
  if r is not null then
   if (r->>'deleted')::boolean or (c->>'deleted')::boolean then continue;end if;
   m:=r->'data';
   if c->'data' ? 'weeklyV1' then
    m:=jsonb_set(m,'{weeklyV1}',coalesce(m->'weeklyV1','{}'::jsonb)||(c->'data'->'weeklyV1'));
   end if;
   if not (m ? 'constellationOwner') then
    if c->'data' ?| array['constellationOwner','constellationSelection'] and exists (
     select 1 from public.habit_entries where user_id=u and local_date=(c->>'day')::date
       and not deleted and data->'completed'='true'::jsonb
    ) then
     select data->>'constellationSelection' into prior_selection from public.days
      where user_id=u and local_date<=(c->>'day')::date and not deleted
       and data ? 'constellationSelection' order by local_date desc limit 1;
     m:=jsonb_set(m,'{constellationOwner}',to_jsonb(coalesce(prior_selection,'deer')));
    elsif c->'data' ? 'constellationOwner' then
     m:=jsonb_set(m,'{constellationOwner}',c->'data'->'constellationOwner');
    end if;
   end if;
   if c->'data' ? 'constellationSelection' and
      (not (m ? 'constellationSelection') or
       (not coalesce((c->>'seed')::boolean,false) and
        (c->'base'->'data'->'constellationSelection') is distinct from (c->'data'->'constellationSelection'))) then
    m:=jsonb_set(m,'{constellationSelection}',c->'data'->'constellationSelection');
   end if;
   if c->'data' ? 'constellationPeak' and
      (not (m ? 'constellationPeak') or (c->'data'->>'constellationPeak')::numeric > (m->>'constellationPeak')::numeric) then
    m:=jsonb_set(m,'{constellationPeak}',c->'data'->'constellationPeak');
   end if;
   if m is distinct from r->'data' then
    writes:=writes||jsonb_build_array(jsonb_set(c,'{data}',m));
   end if;
   continue;
  end if;
 end if;
 if coalesce((c->>'seed')::boolean,false)and r is not null then continue;end if;
 if coalesce((r->>'version')::bigint,0)<>coalesce((c->'base'->>'version')::bigint,0)then
 if r is not null and c->'base'<>'null'::jsonb and r->'deleted'=c->'deleted'and not(r->>'deleted')::boolean then
 m:=private.merge(c->'base'->'data',c->'data',r->'data');if m is null then bad:=true;else c:=jsonb_set(c,'{data}',m);end if;
 elsif r is not null and r->'data'=c->'data'and r->'deleted'=c->'deleted'then continue;
 else bad:=true;end if;
 end if;
 writes:=writes||jsonb_build_array(c);
 end loop;
 if bad then
 if p ? 'conflictId'then update public.conflicts set resolved=true where user_id=u and id=(p->>'conflictId')::uuid;end if;
 cid:=gen_random_uuid();insert into public.conflicts values(u,cid,p,outrows,false);
 result:=jsonb_build_object('status','conflict','conflict',jsonb_build_object('id',cid,'operation',p,'remote',outrows,'resolved',false));
 else
 update public.sync_state set revision=revision+1 where user_id=u returning revision into v;
 if exists(select from jsonb_array_elements(writes) w where w->>'kind'='days' and w->'data' ? 'constellationPeak') then
   prior_peak:=private.collection_peak(u);
 end if;
 -- Parents before children, regardless of client order.
 for c in select value from jsonb_array_elements(writes)order by case value->>'kind'when 'habits'then 0 when 'days'then 1 else 2 end loop perform private.write_entity(c,u,v);end loop;
 if prior_peak is not null and private.collection_peak(u)>prior_peak and exists(
    select from public.days where user_id=u and not deleted and data ? 'weeklyV1') then
   verified:=private.weekly_total(u);
   if verified < private.collection_peak(u) then
     -- Rebuild the milestone at its original guest revision. A later
     -- correction must not erase an unused choice on first member import.
     select item->'data'->'guestPeakInputs' into checkpoint
       from public.import_items i cross join lateral jsonb_array_elements(i.items) item
       where i.user_id=u and i.batch_id=oid and item->>'kind'='days' and item->'deleted'='false'
         and item->'data' ? 'guestPeakInputs'
         and item->'data'->>'constellationPeak' ~ '^[0-9]{1,15}$'
       order by (item->'data'->>'constellationPeak')::bigint desc limit 1;
     if checkpoint->>'seq' ~ '^[0-9]{1,15}$' and jsonb_typeof(checkpoint->'daily')='object' then
       verified:=greatest(verified,private.weekly_total(u,oid,checkpoint));
     end if;
   end if;
   verified:=greatest(prior_peak,case when verified<600 then 0 else 600+200*((verified-600)/200) end);
   update public.days set data=case when verified=0 then data-'constellationPeak'
     else jsonb_set(data,'{constellationPeak}',to_jsonb(verified)) end
   where user_id=u and version=v and (data->>'constellationPeak')::bigint>verified;
 end if;
 outrows:='[]';for c in select value from jsonb_array_elements(p->'changes')loop r:=private.entity(c->>'kind',c->>'id',c->>'day',u);if r is not null then outrows:=outrows||jsonb_build_array(r);end if;end loop;
 insert into public.sync_changes values(u,v,outrows);
 if p ? 'conflictId'then update public.conflicts set resolved=true where user_id=u and id=(p->>'conflictId')::uuid;end if;
 result:=jsonb_build_object('status','applied','entities',outrows,'revision',v);
 end if;
 insert into public.sync_operations values(u,oid,p,result);return result;
end $$;

revoke all on function private.write_entity(jsonb,uuid,bigint),private.apply(jsonb,uuid) from public,anon,authenticated;

-- Distinct RPC name prevents an old server from acknowledging an ignored day extension.
create function public.apply_weekly_operation(p_operation jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select public.apply_operation(p_operation) $$;
create function public.weekly_version() returns integer language sql stable set search_path='' as $$ select 1 $$;
revoke all on function public.weekly_version(), public.apply_weekly_operation(jsonb) from public,anon;
grant execute on function public.weekly_version(), public.apply_weekly_operation(jsonb) to authenticated;
