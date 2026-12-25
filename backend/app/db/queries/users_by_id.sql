-- users_by_id.sql
select id, email, password_hash, google_sub, display_name, job_title, job_role, organisation, sector, team_size, use_case, experience_level, password_changed_at, created_at
from users
where id = %(user_id)s;
