begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('f1000000-0000-4000-8000-000000000091','seal-a@example.test',now()),
 ('f1000000-0000-4000-8000-000000000092','seal-b@example.test',now());
insert into public.profiles values ('f1000000-0000-4000-8000-000000000091','UTC',1),
 ('f1000000-0000-4000-8000-000000000092','UTC',1);
insert into private.recap_seals values('f1000000-0000-4000-8000-000000000091','2020-12','UTC',now(),false,'{}');
set local role authenticated;
select set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000091',true);
do $$
declare d date; saved jsonb; p jsonb:='{"2020-12":{"version":1,"period":"2020-12","zone":"UTC","baseline":false,"days":1,"total":3,"points":2,"rows":[],"items":[]}}';
begin
 d:=(public.recap_reports_v1()->>'boundary')::date;
 saved:=public.recap_reports_v1('',d,p);
 if saved#>>'{batch,1,report,total}' is distinct from '3' or
  public.recap_reports_v1('',d,jsonb_set(p,'{2020-12,total}','4'))<>saved or
  public.recap_reports_v1()<>saved then raise exception 'first result lost';end if;
 begin
  perform public.recap_reports_v1('',d,'{"2099":{"empty":true}}');
  raise exception 'future report accepted';
 exception when others then if sqlerrm<>'unsealed_period' then raise;end if;end;
 perform set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000092',true);
 if public.recap_reports_v1()->'batch'<>'[]' then raise exception 'account leak';end if;
end $$;
reset role;
delete from auth.users where id='f1000000-0000-4000-8000-000000000091';
do $$ begin if exists(select from private.recap_reports where user_id='f1000000-0000-4000-8000-000000000091')then raise exception 'cascade';end if;end $$;
rollback;
