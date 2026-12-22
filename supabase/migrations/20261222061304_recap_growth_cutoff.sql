-- The saved month is a statement of activity. Its days are not necessarily
-- the history that should earn growth at the NEXT cutoff. Keep both facts.
begin;

-- One serializer for original days and corrections. Never include daily or
-- weekly memos. The caller owns the per-account recap_clock lock.
create function private.recap_days(u uuid, lo date, hi date)
returns table(d date, payload jsonb) language sql stable set search_path='' as $$
 select a.local_date, jsonb_build_object('date',a.local_date,
   'data',jsonb_build_object(
     'constellationOwner',a.data->'constellationOwner',
     'constellationSelection',a.data->'constellationSelection',
     'weeklyV1',(select jsonb_object_agg(key,value-'memo') from
       jsonb_each(coalesce(nullif(a.data->'weeklyV1','null'::jsonb),'{}'::jsonb)))),
   'entries',coalesce((select jsonb_object_agg(e.habit_id::text,
     e.data-array['memo','rating','alarmEnabled','scheduledTime'])
     from public.habit_entries e where e.user_id=u and e.local_date=a.local_date
       and not e.deleted),'{}'::jsonb))
 from public.days a where a.user_id=u and not a.deleted
   and a.local_date>=lo and a.local_date<hi
$$;
revoke all on function private.recap_days(uuid,date,date) from public,anon,authenticated;

create or replace function private.seal_recaps(u uuid,t timestamptz,legacy boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare z text; stop date; prior date; corrections jsonb; owned jsonb;
begin
 select timezone into z from public.profiles where user_id=u;
 if z is null then return; end if;
 stop:=private.recap_boundary(t,z);
 if exists(select from private.recap_clock where user_id=u and boundary>=stop) then return; end if;
 insert into private.recap_clock values(u,date '0001-01-01') on conflict do nothing;
 select boundary into prior from private.recap_clock where user_id=u for update;
 if prior>=stop then return; end if;

 -- Relative to the original monthly days, never to a previous delta. This
 -- also covers newly populated empty months, reversals and deleted days.
 -- Multiple months caught up together share the same corrected prefix:
 -- intervening writes would already have run the BEFORE trigger.
 with frozen as (
   select (day_row->>'date')::date d,day_row payload
   from private.recap_seals s cross join lateral jsonb_array_elements(s.source->'days') day_row
   where s.user_id=u and length(s.period)=7 and s.period<to_char(prior,'YYYY-MM')
 )
 select coalesce(jsonb_object_agg(to_char(d,'YYYY-MM-DD'),live.payload),'{}'::jsonb) into corrections
 from frozen full join private.recap_days(u,date '0001-01-01',prior) live using(d)
 where frozen.payload is distinct from live.payload;
 owned:=private.owned_collection_ids(u);
 insert into private.recap_seals(user_id,period,zone,cutoff,baseline,source)
 select u,to_char(m,'YYYY-MM'),z,(m+interval '1 month 1 day 5 hours') at time zone z,legacy,
   jsonb_build_object('owned',owned,'days',jsonb_agg(payload order by d),'growthV2',corrections)
 from (select d,date_trunc('month',d::timestamp) m,payload
       from private.recap_days(u,prior,stop)) records
 group by m on conflict do nothing;

 -- Even a year without December activity needs its own closing growth.
 insert into private.recap_seals(user_id,period,zone,cutoff,baseline,source)
 select u,left(period,4),z,make_timestamp(left(period,4)::int+1,1,2,5,0,0) at time zone z,
   legacy,jsonb_build_object('months',jsonb_agg(period order by period),
                             'owned',owned,'growthV2',corrections)
 from private.recap_seals where user_id=u and length(period)=7
   and left(period,4)>=to_char(prior,'YYYY') and left(period,4)<to_char(stop,'YYYY')
 group by left(period,4) on conflict do nothing;
 update private.recap_clock set boundary=stop where user_id=u;
end $$;

-- Preserve all existing owner, pagination, year/total and first-writer
-- checks. Only a client using the new write contract can publish V2 seals.
alter function public.recap_reports_v1(text,date,jsonb) rename to recap_reports_v2;
create function public.recap_reports_v1(p_after text default '',p_boundary date default null,p_write jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.owner();
begin
 if p_write<>'{}' then
   -- Seal first so a write on the boundary cannot race the version check.
   perform private.seal_recaps(u,statement_timestamp());
   if exists(select from private.recap_seals s
      where s.user_id=u and p_write ? s.period and s.source ? 'growthV2'
      and not exists(select from private.recap_reports r
                     where r.user_id=u and r.period=s.period))
   then raise exception 'recap_upgrade_required'; end if;
 end if;
 return public.recap_reports_v2(p_after,p_boundary,p_write);
end $$;
revoke all on function public.recap_reports_v1(text,date,jsonb),public.recap_reports_v2(text,date,jsonb)
 from public,anon,authenticated;
grant execute on function public.recap_reports_v1(text,date,jsonb),public.recap_reports_v2(text,date,jsonb)
 to authenticated;
commit;
