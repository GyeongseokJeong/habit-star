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
 perform set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
 perform public.initialize_profile('UTC');
 if jsonb_array_length(public.pull_changes(-1)->'entities')<>0 then raise exception 'cross owner'; end if;
end $$;
rollback;
