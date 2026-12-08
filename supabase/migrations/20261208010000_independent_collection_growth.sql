-- Add opt-in collection metadata to the existing account-owned day JSON.
-- No row rewrite, new grants, new tables or changes to habit scoring/records.
-- Apply under the existing per-owner lock and operation receipt protocol.
create or replace function private.write_entity(e jsonb,u uuid,v bigint)returns void language plpgsql set search_path='' as $$
begin
 perform private.validate(e->>'kind',e->'data');
 if e->>'kind'='habits'then
 insert into public.habits values(u,(e->>'id')::uuid,e->'data',v,(e->>'deleted')::boolean,now()) on conflict(user_id,id)do update set data=excluded.data,version=v,deleted=excluded.deleted,updated_at=now();
 elsif e->>'kind'='days'then
 insert into public.days values(u,(e->>'day')::date,e->'data',v,(e->>'deleted')::boolean,now())on conflict(user_id,local_date)do update
 set data=excluded.data,version=v,updated_at=now()
 where not days.deleted and not excluded.deleted
   and excluded.data ?| array['constellationSelection','constellationOwner','constellationPeak']
   and days.data is distinct from excluded.data;
 else
 insert into public.habit_entries values(u,(e->>'day')::date,(e->>'id')::uuid,e->'data',v,(e->>'deleted')::boolean,now())on conflict(user_id,local_date,habit_id)do update set data=excluded.data,version=v,deleted=excluded.deleted,updated_at=now();
 end if;
end $$;

create or replace function private.apply(p jsonb,u uuid)returns jsonb language plpgsql set search_path='' as $$
declare prior record;c jsonb;r jsonb;m jsonb;outrows jsonb:='[]';writes jsonb:='[]';bad boolean:=false;v bigint;result jsonb;oid uuid:=(p->>'id')::uuid;cid uuid;prior_selection text;keys text[]:='{}';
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
 perform private.validate(c->>'kind',c->'data');
 r:=private.entity(c->>'kind',c->>'id',c->>'day',u);
 if r is not null then outrows:=outrows||jsonb_build_array(r);end if;
 -- Day metadata is not a competing habit edit. The first committed owner
 -- wins for that record day; selection changes follow explicit write order.
 -- A seed/import may fill absent metadata but must not overwrite an existing
 -- member's choice. Preserve every unrelated field of the day.
 if c->>'kind'='days' and c->'data' ?| array['constellationSelection','constellationOwner','constellationPeak'] then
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
 -- Parents before children, regardless of client order.
 for c in select value from jsonb_array_elements(writes)order by case value->>'kind'when 'habits'then 0 when 'days'then 1 else 2 end loop perform private.write_entity(c,u,v);end loop;
 outrows:='[]';for c in select value from jsonb_array_elements(p->'changes')loop r:=private.entity(c->>'kind',c->>'id',c->>'day',u);if r is not null then outrows:=outrows||jsonb_build_array(r);end if;end loop;
 insert into public.sync_changes values(u,v,outrows);
 if p ? 'conflictId'then update public.conflicts set resolved=true where user_id=u and id=(p->>'conflictId')::uuid;end if;
 result:=jsonb_build_object('status','applied','entities',outrows,'revision',v);
 end if;
 insert into public.sync_operations values(u,oid,p,result);return result;
end $$;

revoke all on function private.write_entity(jsonb,uuid,bigint),private.apply(jsonb,uuid) from public,anon,authenticated;
