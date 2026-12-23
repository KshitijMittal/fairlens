-- shares_for_analysis.sql
select token_hash, analysis_id, created_at, last_viewed_at, view_count
from shares
where analysis_id = %(analysis_id)s
order by created_at desc;
