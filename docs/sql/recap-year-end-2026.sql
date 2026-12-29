-- Read-only. Never invoke a recap RPC to observe the cutoff: it can seal data.
-- No user identifiers, contents, daily dates, credentials or individual rows.
with periods(period) as (values ('2026-12'), ('2026')),
totals as (
  select s.period, count(*) as sealed, count(r.period) as materialized,
    count(*) filter (where s.cutoff > statement_timestamp()) as premature,
    count(*) filter (where s.cutoff <> timestamptz '2027-01-02 05:00:00+09') as wrong_cutoff,
    count(*) filter (where not (s.source ? 'growthV2')) as missing_v2
  from private.recap_seals s left join private.recap_reports r using (user_id, period)
  where s.zone = 'Asia/Seoul' and s.period in ('2026-12','2026')
  group by s.period
)
select p.period, statement_timestamp() >= timestamptz '2027-01-02 05:00:00+09' as due,
  coalesce(t.sealed,0) as sealed, coalesce(t.materialized,0) as materialized,
  coalesce(t.premature,0) as premature, coalesce(t.wrong_cutoff,0) as wrong_cutoff,
  coalesce(t.missing_v2,0) as missing_v2
from periods p left join totals t using (period)
order by p.period;
