-- REVIEW CANDIDATE ONLY: disposable byeolharu test database.
-- Not a migration. No hosted execution or deployment is authorized by this file.
begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
create role service_admin_reader nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema admin_read_private;
revoke all on schema admin_read_private from public,anon,authenticated,service_role,service_admin_reader;
grant usage on schema admin_read_private to service_admin_reader;

create table admin_read_private.nonces (
  request_id uuid primary key,
  actor_id uuid not null,
  expires_at timestamptz not null,
  consumed_at timestamptz not null
);
alter table admin_read_private.nonces enable row level security;
revoke all on admin_read_private.nonces from public,anon,authenticated,service_role,service_admin_reader;
create index admin_read_nonce_expiry on admin_read_private.nonces(expires_at);
create index admin_read_nonce_actor_time on admin_read_private.nonces(actor_id,consumed_at);
create index admin_read_nonce_time on admin_read_private.nonces(consumed_at);

create function admin_read_private.utc(p_time timestamptz) returns text
language sql stable strict set search_path='' as $$
  select to_char(p_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
$$;
create function admin_read_private.mask_email(p_email text) returns text
language sql immutable strict set search_path='' as $$
  select case when p_email='' then null
    when p_email ~ '^[^@]+@[a-zA-Z0-9.-]{1,253}$' then
      (case when split_part(p_email,'@',1) ~ '^[a-zA-Z0-9].+' then left(p_email,1) else '' end)
      || '***@' || lower(split_part(p_email,'@',2))
    else '***@***' end
$$;
create function admin_read_private.member_dto(p_id uuid,p_created timestamptz,p_email text,p_confirmed timestamptz,p_login timestamptz) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('id',p_id,'createdAt',admin_read_private.utc(p_created),
    'maskedEmail',admin_read_private.mask_email(p_email),'emailConfirmedAt',admin_read_private.utc(p_confirmed),'lastSignInAt',admin_read_private.utc(p_login))
$$;

-- This is direct server-to-server PostgreSQL authentication, not a Supabase user JWT.
-- The exact restricted login role (session_user) is the DB trust boundary.
-- No public RPC is created, and the login role gets no direct Auth table access.
create function admin_read_private.execute_read(
  p_request uuid,p_actor uuid,p_exp bigint,p_service text,p_operation text,p_input jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  at_time timestamptz;
  data jsonb;
  page_limit integer;
  needle text;
  filter_mode text;
  cursor_at timestamptz;
  cursor_id uuid;
  target uuid;
  affected integer;
begin
  if session_user <> 'service_admin_reader' or p_request is null or p_actor is null
    or p_service is distinct from 'byeolharu' or p_operation is null
    or p_operation not in ('overview','members.search','members.detail','members.email','metrics','health')
    or jsonb_typeof(p_input) is distinct from 'object'
    or p_exp is null then return null; end if;
  -- Bound JWT claims again at the DB boundary; never accept unbounded deadlines.
  if p_exp <= floor(extract(epoch from clock_timestamp())) or
     p_exp > floor(extract(epoch from clock_timestamp()))+65 then return null; end if;
  if p_operation in ('overview','metrics','health') then
    if p_input <> '{}'::jsonb then return null; end if;
  elsif p_operation in ('members.detail','members.email') then
    if (select count(*) from jsonb_object_keys(p_input))<>1
      or coalesce(p_input->>'targetId','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return null; end if;
    target := (p_input->>'targetId')::uuid;
  else
    if (select count(*) from jsonb_object_keys(p_input))<>5 or not (p_input ?& array['service','search','filter','limit','cursor'])
      or p_input->>'service' is distinct from 'byeolharu'
      or jsonb_typeof(p_input->'search') is distinct from 'string'
      or char_length(p_input->>'search')>128 or (p_input->>'search') ~ '[[:cntrl:]]'
      or coalesce(p_input->>'filter','') not in ('all','confirmed','unconfirmed')
      or jsonb_typeof(p_input->'limit') is distinct from 'number'
      or coalesce(p_input->>'limit','') !~ '^([1-9]|[1-4][0-9]|50)$' then return null; end if;
    page_limit := (p_input->>'limit')::integer;
    needle := lower(p_input->>'search');
    filter_mode := p_input->>'filter';
    if p_input->'cursor' <> 'null'::jsonb then
      if jsonb_typeof(p_input->'cursor') is distinct from 'object' then return null; end if;
      if (select count(*) from jsonb_object_keys(p_input->'cursor'))<>2
        or coalesce(p_input->'cursor'->>'id','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or coalesce(p_input->'cursor'->>'createdAt','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z$' then return null; end if;
      cursor_id := (p_input->'cursor'->>'id')::uuid;
      cursor_at := (p_input->'cursor'->>'createdAt')::timestamptz;
    end if;
  end if;

  -- Serialize quota checks before atomic replay reservation. Failed SQL rolls back
  -- the whole transaction and returns no member data. A missing member returns
  -- NULL normally so its nonce remains consumed.
  perform pg_advisory_xact_lock(hashtextextended('service-admin-read:byeolharu',0));
  at_time := clock_timestamp();
  if p_exp <= floor(extract(epoch from at_time)) then return null; end if;
  if (select count(*) from admin_read_private.nonces where consumed_at>=at_time-interval '1 minute')>=300
    or (select count(*) from admin_read_private.nonces where actor_id=p_actor and consumed_at>=at_time-interval '1 minute')>=60 then return null; end if;
  insert into admin_read_private.nonces(request_id,actor_id,expires_at,consumed_at)
    values(p_request,p_actor,to_timestamp(p_exp),at_time) on conflict do nothing;
  get diagnostics affected = row_count;
  if affected<>1 then return null; end if;

  if p_operation='overview' then
    select jsonb_build_object(
      'population','current_non_anonymous_accounts','period','rolling_168_hours',
      'members',jsonb_build_object('status','available','value',count(*)),
      'confirmed',jsonb_build_object('status','available','value',count(*) filter(where u.email_confirmed_at is not null)),
      'newMembers',jsonb_build_object('status','available','value',count(*) filter(where u.created_at between at_time-interval '168 hours' and at_time)),
      'activeUsers',jsonb_build_object('status','unsupported','value',null))
    into data from auth.users u where u.is_anonymous is false and u.deleted_at is null;
  elsif p_operation='health' then
    -- This only demonstrates that the restricted, authenticated DB request succeeded.
    data := jsonb_build_object('database','reachable');
  elsif p_operation='metrics' then
    -- One statement and one snapshot. Return fixed counts only; no content, identifiers or event traces.
    with current_accounts as materialized (
      select u.id,u.created_at from auth.users u where u.is_anonymous is false and u.deleted_at is null
    ), days as (
      select (at_time at time zone 'Asia/Seoul')::date - n as local_day
      from generate_series(7,1,-1) as g(n)
    )
    select jsonb_build_object(
      'population','current_non_anonymous_accounts','period','last_7_complete_kst_days',
      'metrics',jsonb_build_object(
        'syncedHabits',(select count(*) from public.habits h join current_accounts a on a.id=h.user_id where not h.deleted),
        'earnedCollections',(select count(*) from private.collection_ownership c join current_accounts a on a.id=c.user_id),
        'unresolvedConflicts',(select count(*) from public.conflicts c join current_accounts a on a.id=c.user_id where not c.resolved)),
      'signupDays',(select jsonb_agg(jsonb_build_object('date',to_char(d.local_day,'YYYY-MM-DD'),
        'count',(select count(*) from current_accounts a where a.created_at >= (d.local_day::timestamp at time zone 'Asia/Seoul')
          and a.created_at < ((d.local_day+1)::timestamp at time zone 'Asia/Seoul'))) order by d.local_day) from days as d))
    into data;
  elsif p_operation='members.detail' then
    select admin_read_private.member_dto(u.id,u.created_at,u.email,u.email_confirmed_at,u.last_sign_in_at)
      into data from auth.users u where u.id=target and u.is_anonymous is false and u.deleted_at is null;
  elsif p_operation='members.email' then
    select jsonb_build_object('id',u.id,'email',nullif(u.email,''))
      into data from auth.users u where u.id=target and u.is_anonymous is false and u.deleted_at is null;
  else
    -- Verify cursor belongs to this project's current matching population.
    if cursor_id is not null and not exists(
      select 1 from auth.users u where u.id=cursor_id and u.created_at=cursor_at
        and u.is_anonymous is false and u.deleted_at is null
        and (filter_mode='all' or (filter_mode='confirmed')=(u.email_confirmed_at is not null))
        and (needle='' or strpos(lower(coalesce(u.email,'')),needle)>0 or strpos(u.id::text,needle)>0)
    ) then return null; end if;
    with candidates as (
      select u.id,u.created_at,u.email,u.email_confirmed_at,u.last_sign_in_at
      from auth.users u where u.is_anonymous is false and u.deleted_at is null
        and (filter_mode='all' or (filter_mode='confirmed')=(u.email_confirmed_at is not null))
        and (needle='' or strpos(lower(coalesce(u.email,'')),needle)>0 or strpos(u.id::text,needle)>0)
        and (cursor_id is null or (u.created_at,u.id)<(cursor_at,cursor_id))
      order by u.created_at desc,u.id desc limit page_limit+1
    ), page as (
      select * from candidates order by created_at desc,id desc limit page_limit
    )
    select jsonb_build_object('members',coalesce(
      (select jsonb_agg(admin_read_private.member_dto(id,created_at,email,email_confirmed_at,last_sign_in_at) order by created_at desc,id desc) from page),'[]'::jsonb),
      'nextCursor',case when (select count(*) from candidates)>page_limit then
        (select jsonb_build_object('id',id,'createdAt',admin_read_private.utc(created_at)) from page order by created_at asc,id asc limit 1)
        else null end) into data;
  end if;
  if data is null then return null; end if;
  return jsonb_build_object('asOf',admin_read_private.utc(at_time),'data',data);
end;
$$;
revoke all on all functions in schema admin_read_private from public,anon,authenticated,service_role,service_admin_reader;
grant execute on function admin_read_private.execute_read(uuid,uuid,bigint,text,text,jsonb) to service_admin_reader;
do $guard$
begin
  if has_schema_privilege('anon','admin_read_private','USAGE') or has_schema_privilege('authenticated','admin_read_private','USAGE')
    or has_schema_privilege('service_role','admin_read_private','USAGE')
    or has_table_privilege('service_admin_reader','auth.users','SELECT')
    or has_any_column_privilege('service_admin_reader','auth.users','SELECT')
    or has_table_privilege('service_admin_reader','admin_read_private.nonces','SELECT')
    or has_table_privilege('service_admin_reader','admin_read_private.nonces','INSERT') then
    raise exception 'ADMIN_READ_PRIVILEGE_DRIFT';
  end if;
end
$guard$;
-- Dedicated test login/password and effective PUBLIC privileges must be verified
-- separately before activation. Never use postgres or a service-role key.
-- Cleanup, only by a separate maintenance role after acceptance:
-- delete from admin_read_private.nonces where expires_at < now()-interval '5 minutes';
commit;
