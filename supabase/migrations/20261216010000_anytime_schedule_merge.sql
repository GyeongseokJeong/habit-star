-- apply_operation calls private.merge for stale habit definitions and entries.
-- When any revision uses a flexible schedule the clock is a reminder, not a
-- fixed appointment. Never construct a schedule that neither device submitted.
create or replace function private.merge(b jsonb, l jsonb, r jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  k text;
  v jsonb := r;
  base_schedule jsonb[];
  local_schedule jsonb[];
  remote_schedule jsonb[];
begin
  if b->'anytime' = 'true'::jsonb or l->'anytime' = 'true'::jsonb or r->'anytime' = 'true'::jsonb then
    base_schedule   := array[b->'timeGroup', b->'anytime', b->'scheduledTime', b->'alarmEnabled'];
    local_schedule  := array[l->'timeGroup', l->'anytime', l->'scheduledTime', l->'alarmEnabled'];
    remote_schedule := array[r->'timeGroup', r->'anytime', r->'scheduledTime', r->'alarmEnabled'];
    if local_schedule is distinct from base_schedule
        and remote_schedule is distinct from base_schedule
        and local_schedule is distinct from remote_schedule then
      return null;
    end if;
  end if;

  for k in select jsonb_object_keys(b || l) loop
    if (b->k) is not distinct from (l->k) then continue; end if;
    if k in ('completed','rating') then
      if ((b->'completed') is distinct from (r->'completed') or (b->'rating') is distinct from (r->'rating'))
         and ((l->'completed') is distinct from (r->'completed') or (l->'rating') is distinct from (r->'rating')) then
        return null;
      end if;
    elsif (b->k) is distinct from (r->k) and (l->k) is distinct from (r->k) then
      return null;
    end if;
    -- Older clients omit the optional boolean. JSON null is not a valid boolean.
    if k = 'anytime' and not (l ? k) then
      v := v - k;
    else
      v := jsonb_set(v, array[k], coalesce(l->k,'null'::jsonb));
    end if;
  end loop;
  return v;
end $$;
