-- Simulate the milestones persisted by an app with 599/600/799/800 points.
-- Only crossed thresholds (600, 800, ...) are written to a day.
begin;
insert into auth.users(id,email,email_confirmed_at)
values ('e2000000-0000-4000-8000-000000000003','threshold@example.test',now());
insert into private.collection_release(id,claimable) values ('threshold-a',true),('threshold-b',true),('threshold-c',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','e2000000-0000-4000-8000-000000000003',true);
select public.initialize_profile('UTC');
do $$
declare
  d text:='2026-12-08';
  day_row jsonb;
  change jsonb;
  result jsonb;
  pts integer;
  expected text;
begin
  foreach pts in array array[599,600,799,800] loop
    if pts in (600,800) then
      change:=jsonb_build_object('key','days:'||d||':'||d,'kind','days','id',d,'day',d,
        'base',day_row,'data',jsonb_build_object('timezone','UTC','constellationPeak',pts),
        'deleted',false,'seed',day_row is null);
      result:=public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(change)));
      if result->>'status' is distinct from 'applied' then raise exception 'failed milestone at %',pts; end if;
      day_row:=result->'entities'->0;
    end if;
    if public.claim_collection('threshold-hidden')->>'status' is distinct from 'not-released' then
      raise exception 'hidden collection claim at %',pts;
    end if;
    result:=public.claim_collection(case when pts<=600 then 'threshold-a' else 'threshold-b' end);
    expected:=case when pts in (600,800) then 'claimed' else 'no-choice' end;
    if result->>'status' is distinct from expected then raise exception 'wrong grant at %',pts; end if;
    if pts>=600 and public.claim_collection('threshold-a')->>'status' is distinct from 'already-owned' then
      raise exception 'retry did not keep the original choice at %',pts;
    end if;
  end loop;
  if public.claim_collection('threshold-c')->>'status' is distinct from 'no-choice'
    or public.pull_changes(-1)->'collectionOwnedIds' is distinct from '["threshold-a","threshold-b"]'::jsonb
  then raise exception 'unexpected ownership after two grants'; end if;
end $$;
rollback;
