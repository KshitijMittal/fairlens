-- analyses_children_delete.sql
-- Re-running repairs replaces the child analyses they produced. Delete is the
-- only mutation allowed here; the immutability trigger rejects updates.
delete from analyses
where parent_id = %(parent_id)s and user_id = %(user_id)s;
