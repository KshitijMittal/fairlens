alter table users
  add column job_role text,
  add column organisation text,
  add column use_case text;

alter table users
  add constraint users_profile_lengths
  check (
    (job_role is null or length(job_role) <= 40) and
    (organisation is null or length(organisation) <= 120) and
    (use_case is null or length(use_case) <= 40)
  );
