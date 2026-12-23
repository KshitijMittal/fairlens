-- analyses_by_share_token.sql
-- The shared read path returns the same immutable payload as the owner's report.
select a.id, a.result
from analyses a
join shares s on s.analysis_id = a.id
where s.token_hash = %(token_hash)s;