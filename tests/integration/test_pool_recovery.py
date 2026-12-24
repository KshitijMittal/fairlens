"""A dead idle connection is replaced instead of failing the request."""
from app.db import Repository, close_pool, get_pool


def test_pool_replaces_terminated_connection(db):
    close_pool()
    pool = get_pool()
    with pool.connection() as conn:
        pid = conn.execute("select pg_backend_pid()").fetchone()["pg_backend_pid"]

    db.execute("select pg_terminate_backend(%s)", (pid,))

    assert Repository(pool).get_rate_limit("pool_recovery", "missing") is None
