-- rate_limit_get.sql
select count,
  greatest(1, ceil(extract(epoch from (window_start + interval '1 hour' - now()))))::int
    as retry_after
from rate_limits
where bucket = %(bucket)s
  and identifier = %(identifier)s
  and window_start = date_trunc('hour', now());
