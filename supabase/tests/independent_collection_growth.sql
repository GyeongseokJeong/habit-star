-- Synthetic owner-scoped day metadata; no production data.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('e1000000-0000-4000-8000-000000000001','collection-owner-a@example.test',now()),
 ('e1000000-0000-4000-8000-000000000002','collection-owner-b@example.test',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
select public.initialize_profile('UTC');
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if not coalesce(ok,false) then raise exception 'TEST FAILED: %',message;end if;end $$;

do $$
declare d text:='2026-12-08'; base jsonb; c jsonb; p jsonb; result jsonb; newer jsonb;
begin
 c:=jsonb_build_object('key','days:'||d||':'||d,'kind','days','id',d,'day',d,'base',null,
   'data','{"timezone":"UTC","other":"retain"}'::jsonb,'deleted',false,'seed',true);
 perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 select value into base from jsonb_array_elements(public.pull_changes(-1)->'entities') where value->>'kind'='days';
 c:=jsonb_set(jsonb_set(jsonb_set(c,'{base}',base),'{seed}','false'),'{data}',base->'data'||'{"constellationSelection":"whale"}'::jsonb);
 p:=jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c));
 result:=public.apply_operation(p);
 perform pg_temp.assert(result->>'status'='applied','selection is stored on an existing day');
 perform pg_temp.assert(public.apply_operation(p)=result,'selection retry has unchanged receipt');
 newer:=result->'entities'->0;
 perform pg_temp.assert(newer->'data'->>'constellationSelection'='whale','selection syncs');
 perform pg_temp.assert(newer->'data'->>'other'='retain','unrelated day fields survive');

 -- Two devices began from independent cached data. First durable owner wins,
 -- while explicit new selection can change (no practice conflict).
 c:=jsonb_set(jsonb_set(c,'{base}',newer),'{data}',newer->'data'||'{"constellationOwner":"whale","constellationPeak":600}'::jsonb);
 result:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationOwner'='whale','first owner is committed');
 c:=jsonb_set(jsonb_set(c,'{base}',base),'{data}',base->'data'||'{"constellationSelection":"worldtree","constellationOwner":"worldtree","constellationPeak":800}'::jsonb);
 result:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 perform pg_temp.assert(result->>'status'='applied','stale day metadata does not create a record conflict');
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationOwner'='whale','owner cannot be reassigned');
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationSelection'='worldtree','explicit selection can change');
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationPeak'='800','highest milestone is retained');
 -- A stale import or old seed never overwrites the member's current selection or owner.
 c:=jsonb_set(jsonb_set(jsonb_set(c,'{base}','null'),'{seed}','true'),'{data}','{"timezone":"UTC","constellationSelection":"deer","constellationOwner":"deer","constellationPeak":600}');
 result:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationSelection'='worldtree','seed cannot replace selection');
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationOwner'='whale','seed cannot replace owner');
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationPeak'='800','seed cannot lower milestone');
 c:=jsonb_set(c,'{data}','{"timezone":"UTC"}');
 result:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 perform pg_temp.assert(result->'entities'->0->'data'->>'constellationOwner'='whale','old client seed stays compatible');

 c:=jsonb_set(c,'{data}','{"constellationOwner":"invalid id"}');
 begin
  perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
  raise exception 'TEST FAILED: malformed owner accepted';
 exception when others then if sqlerrm like 'TEST FAILED:%' then raise;end if;end;
end $$;

select set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000002',true);
select public.initialize_profile('UTC');
select pg_temp.assert((select count(*)=0 from public.days),'A metadata not visible to B');
select pg_temp.assert(jsonb_array_length(public.pull_changes(-1)->'entities')=0,'RPC scope isolation');
rollback;
