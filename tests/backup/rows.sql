-- Small isolated fixtures only. Generate one ordered count and digest per table.
select format(
  'select %L, count(*), encode(sha256(convert_to(coalesce(string_agg(row_hash, '''' order by row_hash), ''''), ''UTF8'')), ''hex'')
   from (select encode(sha256(convert_to(to_jsonb(t)::text, ''UTF8'')), ''hex'') row_hash from %I.%I t) r',
   schemaname||'.'||tablename, schemaname, tablename)
from pg_tables where schemaname in ('public','private','auth') order by schemaname,tablename
\gexec
