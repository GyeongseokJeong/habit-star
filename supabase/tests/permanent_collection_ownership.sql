-- Synthetic releases are rolled back, never production catalog entries.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('e2000000-0000-4000-8000-000000000001','collection-a@example.test',now()),
 ('e2000000-0000-4000-8000-000000000002','collection-b@example.test',now());
insert into private.collection_release(id,claimable) values
 ('fixture-a',true),('fixture-b',true),('fixture-c',true),('fixture-retired',false);
set local role authenticated;
select set_config('request.jwt.claim.sub','e2000000-0000-4000-8000-000000000001',true);
select public.initialize_profile('UTC');
create function pg_temp.assert(ok boolean,message text) returns void language plpgsql as $$
begin if not coalesce(ok,false) then raise exception 'TEST FAILED: %',message;end if;end $$;
do $$
declare d text:='2026-12-08'; c jsonb; base jsonb; result jsonb; content text; items jsonb; batch uuid; h text;
begin
 perform pg_temp.assert(public.claim_collection('fixture-a')->>'status'='no-choice','no choice below 600');
 perform pg_temp.assert(public.claim_collection('fixture-retired')->>'status'='not-released','retired candidate blocked');
 perform pg_temp.assert(public.claim_collection('deer')->>'status'='not-released','free base is not a claim');
 c:=jsonb_build_object('key','days:'||d||':'||d,'kind','days','id',d,'day',d,'base',null,
   'data','{"timezone":"UTC","constellationPeak":600}'::jsonb,'deleted',false,'seed',true);
 result:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 base:=result->'entities'->0;
 result:=public.claim_collection('fixture-a');
 perform pg_temp.assert(result->>'status'='claimed' and result->'ownedIds'='["fixture-a"]'::jsonb,'first server claim is durable');
 perform pg_temp.assert(public.claim_collection('fixture-a')->>'status'='already-owned','same id retry is idempotent');
 perform pg_temp.assert(public.claim_collection('fixture-b')->>'status'='no-choice','second device cannot spend first choice');
 perform pg_temp.assert(public.pull_changes(0)->'collectionOwnedIds'='["fixture-a"]'::jsonb,'incremental pull includes rights');
 perform pg_temp.assert(public.pull_changes(-1)->'collectionOwnedIds'='["fixture-a"]'::jsonb,'full pull includes rights');
 -- Ordinary day metadata cannot grant a private ownership row.
 c:=jsonb_set(jsonb_set(c,'{base}',base),'{data}',base->'data'||'{"constellationOwnedIds":["fixture-c"]}'::jsonb);
 perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 perform pg_temp.assert(public.pull_changes(-1)->'collectionOwnedIds'='["fixture-a"]'::jsonb,'ordinary writes cannot forge rights');
 -- Explicit frozen guest import may preserve both independently acquired rights.
 items:=jsonb_build_array(jsonb_build_object('key','days:2026-01-01:2026-01-01','kind','days','id','2026-01-01','day','2026-01-01',
   'data','{"timezone":"UTC","constellationPeak":600,"constellationOwnedIds":["fixture-b"]}'::jsonb,'version',0,'deleted',false));
 content:=items::text;
 h:=encode(sha256(convert_to(content,'UTF8')),'hex');
 batch:=public.begin_import('collection-test-source',h,1);
 perform public.stage_import(batch,0,items);
 result:=public.commit_import(batch,content);
 perform pg_temp.assert(result->>'verified'='true','guest import verified');
 perform pg_temp.assert(public.pull_changes(-1)->'collectionOwnedIds'='["fixture-a","fixture-b"]'::jsonb,'guest and existing member rights both retained');
 perform public.commit_import(batch,content);
 perform pg_temp.assert(public.claim_collection('fixture-c')->>'status'='no-choice','overlapping import does not create a third choice');
 c:=jsonb_set(jsonb_set(c,'{base}',base),'{data}',base->'data'||'{"constellationPeak":800}'::jsonb);
 perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 perform pg_temp.assert(public.claim_collection('fixture-c')->>'status'='no-choice','800 catches up to used rights');
 c:=jsonb_set(c,'{data}',base->'data'||'{"constellationPeak":1000}'::jsonb);
 perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(c)));
 perform pg_temp.assert(public.claim_collection('fixture-c')->>'status'='claimed','1000 grants third choice');
 -- The existing private table and lock, not arbitrary JSON, authorize claims.
 begin
   perform count(*) from private.collection_ownership;
   raise exception 'TEST FAILED: direct ownership access';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','e2000000-0000-4000-8000-000000000002',true);
select public.initialize_profile('UTC');
select pg_temp.assert(public.pull_changes(-1)->'collectionOwnedIds'='[]'::jsonb,'no A ownership in B account');
select pg_temp.assert(public.claim_collection('fixture-a')->>'status'='no-choice','B cannot use A peak');
reset role;
update private.collection_release set claimable=false where id='fixture-a';
set local role authenticated;
select set_config('request.jwt.claim.sub','e2000000-0000-4000-8000-000000000001',true);
select pg_temp.assert(public.claim_collection('fixture-a')->>'status'='already-owned','retired owner retains right');
select pg_temp.assert(jsonb_array_length(public.pull_changes(-1)->'collectionOwnedIds')=3,'no entitlement removed');
reset role;
delete from auth.users where id='e2000000-0000-4000-8000-000000000001';
select pg_temp.assert(not exists(select 1 from private.collection_ownership where user_id='e2000000-0000-4000-8000-000000000001'),'account deletion cascades ownership');
rollback;
