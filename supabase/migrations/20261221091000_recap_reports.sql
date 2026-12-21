-- Immutable display results for reinstalls. Only the account's own sealed
-- periods are eligible. These documents never participate in sync, scoring,
-- rewards, entitlements or authorization. Only the server sets the owner.
begin;
create table private.recap_reports (
 user_id uuid not null,period text not null,document jsonb not null,
 created_at timestamptz not null default statement_timestamp(),
 primary key(user_id,period),
 foreign key(user_id,period) references private.recap_seals(user_id,period) on delete cascade
);
alter table private.recap_reports enable row level security;
revoke all on private.recap_reports from public,anon,authenticated;

-- Page in seal order, not report insertion order. A second device always
-- gets the winning document, even when two first reads race. A period with
-- no practice receives an explicit empty result rather than a missing row.
create function public.recap_reports_v1(p_after text default '',p_boundary date default null,p_write jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.owner(); cutoff_date date; s record; doc jsonb;
 batch jsonb:='[]'; result jsonb;
begin
 perform private.seal_recaps(u,statement_timestamp());
 select boundary into cutoff_date from private.recap_clock where user_id=u;
 if cutoff_date is null or (p_boundary is not null and p_boundary<>cutoff_date)
   or jsonb_typeof(p_write) is distinct from 'object' or octet_length(p_write::text)>6291456
   or (p_write<>'{}' and p_boundary is null) then raise exception 'recap_boundary'; end if;
 for s in select period,zone,baseline from private.recap_seals
   where user_id=u and period>p_after order by period limit 6 loop
  if p_write ? s.period then
   doc:=p_write->s.period;
   if doc<>'{"empty":true}'::jsonb then
    if jsonb_typeof(doc) is distinct from 'object'
     or doc->'version' is distinct from '1'::jsonb
     or doc->>'period' is distinct from s.period or doc->>'zone' is distinct from s.zone
     or doc->'baseline' is distinct from to_jsonb(s.baseline)
     or jsonb_typeof(doc->'rows') is distinct from 'array'
     or jsonb_typeof(doc->'items') is distinct from 'array'
     or (length(s.period)=4) is distinct from (doc ? 'months')
     or doc-array['period','version','zone','baseline','days','total','points','rows','items','months']<>'{}'
     or exists(select from unnest(array['days','total','points']) k
       where jsonb_typeof(doc->k) is distinct from 'number' or (doc->>k) !~ '^[0-9]{1,12}$')
     then raise exception 'invalid_recap';end if;
    if length(s.period)=4 and jsonb_array_length(doc->'months') is distinct from 12
     then raise exception 'invalid_year';end if;
   end if;
   insert into private.recap_reports(user_id,period,document) values(u,s.period,doc) on conflict do nothing;
   p_write:=p_write-s.period;
  end if;
  select document into result from private.recap_reports where user_id=u and period=s.period;
  batch:=batch||jsonb_build_array(jsonb_build_object('period',s.period,'report',result));
 end loop;
 if p_write<>'{}' then raise exception 'unsealed_period'; end if;
 return jsonb_build_object('owner',u,'boundary',cutoff_date,'batch',batch);
end $$;
revoke all on function public.recap_reports_v1(text,date,jsonb) from public,anon,authenticated;
grant execute on function public.recap_reports_v1(text,date,jsonb) to authenticated;
commit;
