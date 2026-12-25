-- users_update_profile.sql
update users
set display_name = %(display_name)s,
    job_title = %(job_title)s,
    job_role = %(job_role)s,
    organisation = %(organisation)s,
    sector = %(sector)s,
    team_size = %(team_size)s,
    use_case = %(use_case)s,
    experience_level = %(experience_level)s
where id = %(user_id)s
returning id, email, password_hash, google_sub, display_name, job_title, job_role, organisation, sector, team_size, use_case, experience_level, password_changed_at, created_at;
