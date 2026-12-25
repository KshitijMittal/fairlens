alter table users
  add column job_title text,
  add column sector text,
  add column team_size text,
  add column experience_level text;

alter table users
  add constraint users_profile_detail_lengths
  check (
    (job_title is null or length(job_title) <= 80) and
    (sector is null or length(sector) <= 40) and
    (team_size is null or length(team_size) <= 20) and
    (experience_level is null or length(experience_level) <= 30)
  );
