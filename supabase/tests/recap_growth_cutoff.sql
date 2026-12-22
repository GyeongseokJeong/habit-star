begin;
-- Use a synthetic future year so the real clock in the BEFORE triggers
-- cannot close our fixture before the simulated cutoff.
do $$
declare
 u uuid:=gen_random_uuid(); other_user uuid:=gen_random_uuid(); h uuid:=gen_random_uuid();
 jan date:=(date_trunc('year',now())+interval '2 years')::date;
 nov date:=jan-32; dec date:=jan-31; d date;
 original jsonb; saved jsonb; patch jsonb; m text:=to_char(dec,'YYYY-MM');
 y text:=left(m,4); n text:=to_char(nov,'YYYY-MM');
begin
 if has_function_privilege('authenticated','private.recap_days(uuid,date,date)','execute')
   or has_function_privilege('anon','public.recap_reports_v2(text,date,jsonb)','execute')
   or not has_function_privilege('authenticated','public.recap_reports_v2(text,date,jsonb)','execute')
 then raise exception 'growth access'; end if;

 insert into auth.users(id,email_confirmed_at) values(u,now()),(other_user,now());
 insert into public.habits(user_id,id,data,version) values(u,h,'{}',1);
 insert into public.profiles values(u,'Asia/Seoul',1),(other_user,'UTC',1);
 foreach d in array array[nov-2,nov-1,nov,dec,jan] loop
   insert into public.days(user_id,local_date,data,version)
     values(u,d,'{"constellationOwner":"deer"}',1);
   insert into public.habit_entries(user_id,habit_id,local_date,data,version)
     values(u,h,d,'{"completed":true,"memo":"private text"}',1);
 end loop;
 perform private.seal_recaps(u,(dec+1+time '05:00') at time zone 'Asia/Seoul');
 select source into strict original from private.recap_seals where user_id=u and period=n;
 -- Change one day, remove another, insert into a previously empty month.
 update public.habit_entries set data=data||'{"completed":false}' where user_id=u and local_date=nov;
 update public.days set deleted=true where user_id=u and local_date=nov-1;
 insert into public.days(user_id,local_date,data,version)
   values(u,nov-40,'{"constellationSelection":"whale"}',1);
 perform private.seal_recaps(u,(jan+1+time '04:59:59') at time zone 'Asia/Seoul');
 if exists(select from private.recap_seals where user_id=u and period in (m,y))
 then raise exception 'closed early';end if;
 perform private.seal_recaps(u,(jan+1+time '05:00') at time zone 'Asia/Seoul');
 select source into strict saved from private.recap_seals where user_id=u and period=m;
 patch:=saved->'growthV2';
 if patch#>array[nov::text,'entries',h::text,'completed'] is distinct from 'false'::jsonb
   or patch->((nov-1)::text) is distinct from 'null'::jsonb
   or patch#>>array[(nov-40)::text,'data','constellationSelection'] is distinct from 'whale'
   or patch-array[nov::text,(nov-1)::text,(nov-40)::text]<>'{}'::jsonb
   or saved::text like '%private text%' or saved::text like '%'||jan::text||'%'
   or (select source->'growthV2' from private.recap_seals where user_id=u and period=y) is distinct from patch
   or (select source from private.recap_seals where user_id=u and period=n) is distinct from original
 then raise exception 'cutoff mismatch'; end if;

 -- Undo after closing but before materialization. January's own independent
 -- delta does not inherit December's cancellation.
 update public.habit_entries set data=data||'{"completed":true}' where user_id=u and local_date=nov;
 perform private.seal_recaps(u,(jan+interval '1 month 1 day 5 hours') at time zone 'Asia/Seoul');
 if (select source from private.recap_seals where user_id=u and period=m) is distinct from saved
   or (select source->'growthV2' ? nov::text from private.recap_seals
       where user_id=u and period=to_char(jan,'YYYY-MM')) is distinct from false
 then raise exception 'leaked later edit';end if;

 perform set_config('request.jwt.claim.sub',u::text,true);
 perform set_config('test.other_user',other_user::text,true);
end $$;

set local role authenticated;
do $$
declare
 b date:=(public.recap_reports_v1()->>'boundary')::date;
 m text:=to_char(b-interval '2 months','YYYY-MM'); y text:=left(m,4);
 p text; proposal jsonb; result jsonb;
begin
 foreach p in array array[y,m] loop
   proposal:=jsonb_build_object(p,'{"empty":true}'::jsonb);
   begin
     perform public.recap_reports_v1('',b,proposal);
     raise exception 'old writer accepted';
   exception when others then if sqlerrm<>'recap_upgrade_required' then raise; end if;end;
 end loop;
 begin
   perform public.recap_reports_v2('',b,jsonb_build_object(y,'{"empty":true}'::jsonb));
   raise exception 'year before monthly winners';
 exception when others then if sqlerrm<>'missing_recap_months' then raise;end if;end;
 result:=public.recap_reports_v2('',b,proposal);
 if result#>'{batch,2,report}' is distinct from '{"empty":true}'::jsonb
    or public.recap_reports_v1() is distinct from result
    or public.recap_reports_v2('',b,proposal) is distinct from result
 then raise exception 'read or retry mismatch';end if;
 perform set_config('request.jwt.claim.sub',current_setting('test.other_user'),true);
 if public.recap_reports_v2()->'batch'<>'[]'::jsonb or public.recap_seals_v1()->'batch'<>'[]'::jsonb
 then raise exception 'cross user growth';end if;
end $$;
rollback;
