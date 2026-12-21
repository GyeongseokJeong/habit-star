begin;
do $$
declare u uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); h uuid:=gen_random_uuid();
 a jsonb; z jsonb; d date:=date '2020-12-31';
begin
 if private.recap_boundary('2027-01-01 19:59:59Z','Asia/Seoul')<>'2026-12-01' or
 private.recap_boundary('2027-01-01 20:00Z','Asia/Seoul')<>'2027-01-01' then raise exception '05:00'; end if;
 if has_table_privilege('authenticated','private.recap_seals','SELECT') or
 has_function_privilege('anon','public.recap_seals_v1(text)','EXECUTE') then raise exception 'permissions';end if;
 insert into auth.users(id,email_confirmed_at) values(u,now()),(b,now());
 -- Seed a pre-migration history, then attach profiles.
 insert into public.habits(user_id,id,data,version) values(u,h,'{}',1);
 insert into public.days(user_id,local_date,data,version) values(u,d,'{"constellationOwner":"deer"}',1);
 insert into public.habit_entries(user_id,habit_id,local_date,data,version)
 values(u,h,d,'{"completed":true,"title":"before","memo":"secret"}',1);
 insert into public.profiles values(u,'Asia/Seoul',1),(b,'UTC',1);
 -- First write, before any read, must freeze both monthly and annual.
 update public.habit_entries set data='{"title":"late","completed":false}' where user_id=u;
 update public.days set data='{"constellationOwner":"whale"}' where user_id=u;
 perform set_config('request.jwt.claim.sub',u::text,true);
 a:=public.recap_seals_v1();
 if jsonb_array_length(a->'batch')<>2 or a::text not like '%before%' or a::text not like '%deer%'
 or a::text like '%secret%' or a::text like '%late%' then raise exception 'unopened snapshot';end if;
 insert into public.days(user_id,local_date,data,version) values(u,d-40,'{}',1);
 if public.recap_seals_v1()<>a then raise exception 'mutable';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 z:=public.recap_seals_v1();
 if z->'batch'<>'[]'::jsonb then raise exception 'cross-user'; end if;
 delete from auth.users where id=u;
 if exists(select from private.recap_seals where user_id=u) then raise exception 'cascade';end if;
end $$;
do $$
declare u uuid:=gen_random_uuid();
begin
 insert into auth.users(id,email_confirmed_at) values(u,now());
 insert into public.days(user_id,local_date,data,version) values(u,'2020-12-31','{}',1);
 insert into public.profiles values(u,'Asia/Seoul',1);
 insert into private.collection_release(id) values('recap-test');
 insert into private.collection_ownership(user_id,collection_id) values(u,'recap-test');
 if (select source->'owned' from private.recap_seals where user_id=u and period='2020-12') is distinct from '[]'::jsonb
 or private.owned_collection_ids(u) is distinct from '["recap-test"]'::jsonb
 then raise exception 'post-cutoff entitlement leaked';end if;
 delete from auth.users where id=u;
end $$;
rollback;
