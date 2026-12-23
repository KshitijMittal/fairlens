-- auth_tokens_delete_stale.sql
delete from auth_tokens where used_at is not null or expires_at < now();
