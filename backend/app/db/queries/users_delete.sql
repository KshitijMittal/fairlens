-- users_delete.sql
delete from users where id = %(user_id)s;
