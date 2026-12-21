-- A record month closes at 05:00 on day 2 in the account zone. Capture
-- BEFORE an incoming write can change even an unopened period. No scheduler
-- or client clock is needed. Each month is stored once, not once per year.
begin;
create table private.recap_clock (
 user_id uuid primary key references auth.users on delete cascade,
 boundary date not null
);
create table private.recap_seals (
 user_id uuid not null references auth.users on delete cascade,
 period text not null check(period ~ '^[0-9]{4}(-[0-9]{2})?$'),
 zone text not null, cutoff timestamptz not null,
 baseline boolean not null, source jsonb not null,
 primary key(user_id,period)
);
alter table private.recap_clock enable row level security;
alter table private.recap_seals enable row level security;
revoke all on private.recap_clock,private.recap_seals from public,anon,authenticated;

create function private.recap_boundary(t timestamptz,z text) returns date
 language sql stable set search_path='' as $$
 select date_trunc('month',(t at time zone z)-interval '1 day 5 hours')::date
$$;

create function private.seal_recaps(u uuid,t timestamptz,legacy boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare z text; stop date; prior date;
begin
 select timezone into z from public.profiles where user_id=u;
 if z is null then return; end if;
 stop:=private.recap_boundary(t,z);
 -- The cursor covers empty periods too. A late insert into an empty month
 -- cannot create a new recap. Competing readers/writers serialize here.
 if exists(select from private.recap_clock where user_id=u and boundary>=stop) then return; end if;
 insert into private.recap_clock values(u,date '0001-01-01') on conflict do nothing;
 select boundary into prior from private.recap_clock where user_id=u for update;
 if prior>=stop then return; end if;
 insert into private.recap_seals(user_id,period,zone,cutoff,baseline,source)
 select u,to_char(m,'YYYY-MM'),z,(m+interval '1 month 1 day 5 hours') at time zone z,legacy,
  jsonb_build_object('owned',private.owned_collection_ids(u),'days',jsonb_agg(payload order by d))
 from (
  select local_date d,date_trunc('month',local_date::timestamp) m,
   jsonb_build_object('date',local_date,
    'data',jsonb_build_object(
      'constellationOwner',data->'constellationOwner','constellationSelection',data->'constellationSelection',
      'weeklyV1',(select jsonb_object_agg(key,value-'memo') from jsonb_each(coalesce(nullif(data->'weeklyV1','null'::jsonb),'{}'::jsonb)))),
    'entries',coalesce((select jsonb_object_agg(e.habit_id::text,e.data-array['memo','rating','alarmEnabled','scheduledTime'])
     from public.habit_entries e where e.user_id=u and e.local_date=a.local_date and not e.deleted),'{}'::jsonb)) payload
  from public.days a where user_id=u and not deleted and local_date>=prior and local_date<stop
 ) records group by m on conflict do nothing;
 -- A year references the closed monthly inputs, never the live calendar.
 insert into private.recap_seals(user_id,period,zone,cutoff,baseline,source)
 select u,left(period,4),z,make_timestamp(left(period,4)::int+1,1,2,5,0,0) at time zone z,
  legacy,jsonb_build_object('months',jsonb_agg(period order by period))
 from private.recap_seals where user_id=u and length(period)=7 and left(period,4)<to_char(stop,'YYYY')
 group by left(period,4) on conflict do nothing;
 update private.recap_clock set boundary=stop where user_id=u;
end $$;

create function private.before_recap_change() returns trigger language plpgsql security definer set search_path='' as $$
declare u uuid:=case when tg_op='DELETE' then old.user_id else new.user_id end;
begin
 if tg_op<>'DELETE' or exists(select from auth.users where id=u) then
   perform private.seal_recaps(u,statement_timestamp());
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger seal_before_day before insert or update or delete on public.days
 for each row execute function private.before_recap_change();
create trigger seal_before_entry before insert or update or delete on public.habit_entries
 for each row execute function private.before_recap_change();
create trigger seal_before_ownership before insert or update or delete on private.collection_ownership
 for each row execute function private.before_recap_change();
create trigger seal_before_zone before update of timezone on public.profiles
 for each row execute function private.before_recap_change();

-- Page by period. The API has no target user parameter or write payload.
create function public.recap_seals_v1(p_after text default '') returns jsonb
 language plpgsql security definer set search_path='' as $$
declare u uuid:=private.owner(); batch jsonb;
begin
 perform private.seal_recaps(u,statement_timestamp());
 select coalesce(jsonb_agg(to_jsonb(r) order by period),'[]'::jsonb) into batch from
 (select period,zone,cutoff,baseline,source from private.recap_seals
  where user_id=u and period>p_after order by period limit 6) r;
 return jsonb_build_object('owner',u,'version',1,'batch',batch,
 'boundary',(select boundary from private.recap_clock where user_id=u));
end $$;
revoke all on function private.recap_boundary(timestamptz,text),private.seal_recaps(uuid,timestamptz,boolean),
 private.before_recap_change(),public.recap_seals_v1(text) from public,anon,authenticated;
grant execute on function public.recap_seals_v1(text) to authenticated;
-- No historical as-of data existed before this migration. Mark the baseline
-- explicitly rather than claiming we recovered a past image of the database.
do $$declare r record;begin
 for r in select user_id from public.profiles loop
  perform private.seal_recaps(r.user_id,statement_timestamp(),true);
 end loop;
end $$;
commit;
