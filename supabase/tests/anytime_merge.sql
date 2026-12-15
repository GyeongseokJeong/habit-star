-- Reproduce two clients that read the same version before going offline.
begin;
insert into auth.users(id, email, email_confirmed_at)
values ('11111111-1111-4111-8111-111111111111', 'schedule@example.test', now());
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select public.initialize_profile('Asia/Seoul');

do $$
declare
  original jsonb := '{"title":"산책","icon":"🌱","timeGroup":"day","anytime":true,
    "scheduledTime":null,"alarmEnabled":false,"position":0}';
  morning jsonb := original || '{"anytime":false,"timeGroup":"morning"}'::jsonb;
  reminder jsonb := original || '{"scheduledTime":"21:00","alarmEnabled":true}'::jsonb;
  reverse_order boolean;
  habit_id text;
  change jsonb;
  initial jsonb;
  first_edit jsonb;
  second_edit jsonb;
  operation jsonb;
  result jsonb;
  revision_before bigint;
begin
  foreach reverse_order in array array[false,true] loop
    habit_id := gen_random_uuid()::text;
    change := jsonb_build_object('key','habits::' || habit_id, 'kind','habits',
      'id',habit_id,'day','','base',null,'data',original,'deleted',false);
    perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),'changes',jsonb_build_array(change)));
    select value into strict initial from jsonb_array_elements(public.pull_changes(-1)->'entities')
      where value->>'key' = change->>'key';
    first_edit := case when reverse_order then reminder else morning end;
    second_edit := case when reverse_order then morning else reminder end;
    change := jsonb_set(change,'{base}',initial);
    perform public.apply_operation(jsonb_build_object('id',gen_random_uuid(),
      'changes',jsonb_build_array(jsonb_set(change,'{data}',first_edit))));
    select revision into strict revision_before from public.sync_state;
    operation := jsonb_build_object('id',gen_random_uuid(),
      'changes',jsonb_build_array(jsonb_set(change,'{data}',second_edit)));
    result := public.apply_operation(operation);
    if result->>'status' is distinct from 'conflict' then
      raise exception 'Expected schedule conflict, received %', result;
    end if;
    if public.apply_operation(operation) is distinct from result
        or (select revision from public.sync_state) is distinct from revision_before
        or (select data from public.habits where id = habit_id::uuid) is distinct from first_edit then
      raise exception 'A conflicting schedule or its retry changed the saved record';
    end if;
  end loop;
end $$;

reset role;
do $$
declare
  fixed jsonb := '{"timeGroup":"morning","scheduledTime":null,"alarmEnabled":false}';
  flexible jsonb := fixed || '{"anytime":true}'::jsonb;
  timed jsonb := fixed || '{"scheduledTime":"08:00"}'::jsonb;
  alarm jsonb := flexible || '{"scheduledTime":"21:00","alarmEnabled":true}'::jsonb;
  memo jsonb := '{"memo":"산책 완료"}';
begin
  if private.merge(fixed, flexible, timed) is not null
      or private.merge(fixed, timed, flexible) is not null
      or private.merge(flexible, alarm, flexible || '{"scheduledTime":"21:00"}'::jsonb) is not null then
    raise exception 'A change into or within anytime must be atomic';
  end if;
  if private.merge(flexible, alarm, alarm) is distinct from alarm
      or private.merge(flexible, fixed, flexible || memo) is distinct from fixed || memo
      or private.merge(flexible, flexible || memo, alarm) is distinct from alarm || memo
      or private.merge(flexible, alarm, flexible || memo) is distinct from alarm || memo
      or private.merge(fixed, timed, fixed || '{"alarmEnabled":true}'::jsonb)
        is distinct from timed || '{"alarmEnabled":true}'::jsonb then
    raise exception 'Identical edits, unrelated notes and fixed-only schedules must still merge';
  end if;
end $$;
rollback;
