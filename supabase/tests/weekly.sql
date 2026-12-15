begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('f1000000-0000-4000-8000-000000000001','weekly-a@example.test',now()),
 ('f1000000-0000-4000-8000-000000000002','weekly-b@example.test',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
select public.initialize_profile('UTC');

do $$
declare d text:='2026-12-14'; c jsonb; p jsonb; response jsonb; e jsonb; k text; first_id text;
begin
 if public.weekly_version()<>1 then raise exception 'bad version'; end if;
 c:=jsonb_build_object('key','days:'||d||':'||d,'kind','days','id',d,'day',d,'base',null,
   'data','{"timezone":"UTC","other":"keep"}'::jsonb,'deleted',false,'seed',true);
 perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 e:='{"type":"define","day":"2026-12-14","seq":1,"zone":"UTC","at":"2026-12-14T10:00:00.000Z",
 "habit":"a1000000-0000-4000-8000-000000000009","rule":{"mode":"goal","n":3,"once":true},
 "settings":{"id":"a1000000-0000-4000-8000-000000000009","title":"run","icon":"R","timeGroup":"day","alarmEnabled":false}}';
 for i in 1..3 loop
  k:=gen_random_uuid()::text;
  if i=1 then first_id:=k; end if;
  if i>1 then e:=(e-'settings'-'rule')||'{"type":"practice","add":true,"remove":[]}'; end if;
  e:=e||jsonb_build_object('id',k,'seq',i);
  c:=jsonb_set(c,'{data}',jsonb_build_object('weeklyV1',jsonb_build_object(k,e)));
  p:=jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c));
  response:=public.apply_weekly_operation(p);
  if response->>'status'<>'applied' or public.apply_weekly_operation(p)<>response or
    response#>>'{entities,0,data,other}' is distinct from 'keep' or
    (select count(*) from jsonb_object_keys(response#>'{entities,0,data,weeklyV1}'))<>i
    then raise exception 'incomplete union or replay'; end if;
 end loop;
 begin
  c:=jsonb_set(c,'{data,weeklyV1}',jsonb_build_object(first_id,e||jsonb_build_object('id',first_id)));
  perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
  raise exception 'reused UUID accepted';
 exception when others then if sqlerrm<>'weekly_id_reused' then raise; end if; end;
 begin
  k:=gen_random_uuid()::text;
  c:=jsonb_set(c,'{data,weeklyV1}',jsonb_build_object(k,e||jsonb_build_object('id',k,'at','2027-01-01T06:10:00.000Z')));
  perform public.apply_weekly_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
  raise exception 'late correction accepted';
 exception when others then if sqlerrm<>'invalid_weekly_practice' then raise; end if; end;
 c:=jsonb_set(c,'{data}','{"constellationSelection":"whale"}');
 response:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 if not ((response#>'{entities,0,data,weeklyV1}') ? first_id) then raise exception 'old client lost facts'; end if;
 c:=jsonb_set(c,'{data}','{"constellationPeak":600}');
 response:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 if response#>'{entities,0,data}' ? 'constellationPeak' then raise exception 'unverified peak accepted'; end if;
 perform set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
 perform public.initialize_profile('UTC');
 if jsonb_array_length(public.pull_changes(-1)->'entities')<>0 then raise exception 'cross owner'; end if;
end $$;
reset role;
-- A day with two practices of the same goal is one day of growth.
-- Four explicit zero confirmations pay three points. Corrections invalidate only the affected proofs.
do $$
declare
 u uuid:='f1000000-0000-4000-8000-000000000001';
 d text; k text; h text; e jsonb; c jsonb; command jsonb; reply jsonb; deferred jsonb;
begin
 if private.weekly_total(u)<>3 then raise exception 'daily growth duplicated'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 for i in 1..4 loop
  h:=gen_random_uuid()::text;
  for kind in 1..(case when i>2 then 3 else 2 end) loop
   d:=case when kind=2 then '2026-12-20' else '2026-12-14' end;
   k:=gen_random_uuid()::text;
   e:=jsonb_build_object('seq',kind,'id',k,'zone','UTC','day',d,'habit',h,
    'at',case when kind=1 then '2026-12-14T09:00:00.000Z' else '2026-12-21T11:00:00.000Z' end);
   if kind=1 then
    e:=e||jsonb_build_object('type','define','rule','{"mode":"limit","n":0,"once":true}'::jsonb,
        'settings',jsonb_build_object('id',h,'icon','L','title','limit','timeGroup','day','alarmEnabled',false));
   elsif kind=2 then
    e:=e||'{"type":"confirm","proof":"2026-12-14|limit|0|1|||||||"}'::jsonb;
   else
    e:=e||'{"type":"practice","add":true,"remove":[]}'::jsonb;
   end if;
   c:=jsonb_build_object('key','days:'||d||':'||d,'kind','days','id',d,'day',d,'base',null,
      'data',jsonb_build_object('timezone','UTC','weeklyV1',jsonb_build_object(k,e)),'deleted',false,'seed',true);
   command:=jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c));
   if kind=3 and i=3 then deferred:=command; continue; end if;
   reply:=public.apply_weekly_operation(command);
   if reply->>'status'<>'applied' then raise exception 'failed weekly operation'; end if;
   if kind=2 and private.weekly_total(u)<>3+least(i,3) then raise exception 'wrong bonus %',i; end if;
  end loop;
 end loop;
 if private.weekly_total(u)<>6 then raise exception 'cap or substitute bonus failed'; end if;
 perform public.apply_weekly_operation(deferred);
 if private.weekly_total(u)<>5 then raise exception 'outdated bonus persisted'; end if;
end $$;
-- A guest crosses 600 with 175 distinct goal days plus 25 weekly caps,
-- then undoes the last goal before their very first account import.
do $$
declare u uuid:='f1000000-0000-4000-8000-000000000002';
 g uuid:=gen_random_uuid(); limits uuid[]:=array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
 h uuid; d date; k uuid; last_add uuid; seq int:=0; f jsonb; common jsonb; items jsonb:='[]';
 payload jsonb; content text; b uuid; result jsonb;
begin
 perform set_config('request.jwt.claim.sub',u::text,true);
 for i in 0..174 loop
  d:=date '2026-12-14'+i;
  common:=jsonb_build_object('zone','UTC','day',d,'at',d::text||'T10:00:00.000Z');
  f:='{}';
  if i=0 then
   foreach h in array array_prepend(g,limits) loop
    seq:=seq+1; k:=gen_random_uuid();
    f:=f||jsonb_build_object(k,common||jsonb_build_object('id',k,'habit',h,'seq',seq,'type','define',
      'rule',jsonb_build_object('mode',case when h=g then 'goal' else 'limit' end,'n',2,'once',true),
      'settings',jsonb_build_object('id',h,'icon','S','title','test','timeGroup','day','alarmEnabled',false)));
   end loop;
  end if;
  seq:=seq+1; last_add:=gen_random_uuid();
  f:=f||jsonb_build_object(last_add,common||jsonb_build_object('id',last_add,'habit',g,'seq',seq,
     'type','practice','add',true,'remove','[]'::jsonb));
  if i%7=6 then
   foreach h in array limits loop
    seq:=seq+1; k:=gen_random_uuid();
    f:=f||jsonb_build_object(k,common||jsonb_build_object('id',k,'habit',h,'seq',seq,'type','confirm',
       'at',(d+1)::text||'T11:00:00.000Z','proof',(d-6)::text||'|limit|2|1|||||||'));
   end loop;
  end if;
  payload:='{"timezone":"UTC"}';
  if i=174 then
   payload:=payload||jsonb_build_object('constellationPeak',600,'guestPeakInputs',jsonb_build_object('seq',seq,'daily','{}'::jsonb));
   k:=gen_random_uuid();
   f:=f||jsonb_build_object(k,common||jsonb_build_object('id',k,'habit',g,'seq',seq+1,
      'at',(d+1)::text||'T12:00:00.000Z','type','practice','add',false,'remove',jsonb_build_array(last_add)));
  end if;
  items:=items||jsonb_build_array(jsonb_build_object('key','days:'||d||':'||d,'kind','days','id',d,
    'day',d,'deleted',false,'version',0,'data',payload||jsonb_build_object('weeklyV1',f)));
 end loop;
 content:=items::text;
 b:=public.begin_import('weekly-guest',encode(sha256(convert_to(content,'UTF8')),'hex'),175);
 perform public.stage_import(b,0,items);
 result:=public.commit_import(b,content);
 perform public.commit_import(b,content);
 if result->>'status'<>'applied' or private.weekly_total(u)<>597 or private.collection_peak(u)<>600
    or exists(select from public.days where user_id=u and data ? 'guestPeakInputs')
 then raise exception 'verified historical milestone lost on import'; end if;
end $$;
rollback;
