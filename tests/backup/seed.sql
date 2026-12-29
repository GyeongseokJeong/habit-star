-- Disposable PostgreSQL fixture only, alongside the legacy import user.
begin;
insert into auth.users(id,email,email_confirmed_at)
  values ('b2000000-0000-4000-8000-000000000001','restore@example.test',now());
insert into private.collection_release(id,claimable) values ('backup-drill',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','b2000000-0000-4000-8000-000000000001',true);
select public.initialize_profile('UTC');
do $$
declare
  d text := '2026-12-14';
  c jsonb := jsonb_build_object('key','days:'||d||':'||d,'kind','days','id',d,'day',d,
    'base',null,'data','{"timezone":"UTC","constellationPeak":600}'::jsonb,'deleted',false,'seed',true);
  e jsonb := '{"type":"define","day":"2026-12-14","seq":1,"zone":"UTC","at":"2026-12-14T10:00:00.000Z",
    "habit":"a1000000-0000-4000-8000-000000000009","rule":{"mode":"goal","n":3,"once":true},
    "settings":{"id":"a1000000-0000-4000-8000-000000000009","title":"fixture","icon":"R","timeGroup":"day","alarmEnabled":false}}';
  k text;
begin
  if public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)))->>'status'
     is distinct from 'applied' then raise exception 'drill day missing'; end if;
  for i in 1..2 loop
    k := gen_random_uuid()::text;
    if i=2 then e := (e-'settings'-'rule')||'{"type":"practice","add":true,"remove":[]}'; end if;
    e := e||jsonb_build_object('id',k,'seq',i);
    c := jsonb_set(c,'{data}',jsonb_build_object('weeklyV1',jsonb_build_object(k,e)));
    if public.apply_weekly_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)))->>'status'
       is distinct from 'applied' then raise exception 'drill event missing'; end if;
  end loop;
  if public.claim_collection('backup-drill')->>'status' is distinct from 'claimed'
    then raise exception 'drill ownership missing'; end if;
end $$;
reset role;
-- Include an immutable closed report even if the wall clock precedes this drill's practice dates.
insert into private.recap_seals(user_id,period,zone,cutoff,baseline,source)
values ('b2000000-0000-4000-8000-000000000001','2020-12','UTC','2021-01-02 05:00Z',false,'{"days":[]}');
insert into private.recap_reports(user_id,period,document)
values ('b2000000-0000-4000-8000-000000000001','2020-12','{"empty":true}');
commit;
