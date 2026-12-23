"""M5 API paths: shares, history, account counts and deletion (F7, F9)."""
import uuid

from fastapi.testclient import TestClient

from app.db import get_pool


def _signup(client: TestClient) -> dict:
    email = f"{uuid.uuid4().hex}@example.com"
    res = client.post("/v1/auth/signup", json={
        "email": email, "password": "Correct-horse-1", "display_name": "M5"})
    assert res.status_code == 201, res.text
    return {"email": email, "password": "Correct-horse-1", **res.json()}


def _client() -> TestClient:
    from app.main import app

    return TestClient(app)


def test_share_lifecycle_and_history_delete():
    with _client() as client:
        _signup(client)
        run = client.post("/v1/dev/sample/scholarship")
        assert run.status_code == 200
        payload = run.json()

        listed = client.get("/v1/analyses", params={"include_samples": "false"})
        assert listed.status_code == 200
        assert listed.json()["analyses"] == []
        listed = client.get("/v1/analyses")
        assert payload["id"] in {row["id"] for row in listed.json()["analyses"]}

        other_user = _client()
        _signup(other_user)
        assert other_user.post(f"/v1/analyses/{payload['id']}/shares").status_code == 404
        assert other_user.get(f"/v1/analyses/{payload['id']}/shares").status_code == 404
        assert other_user.delete(f"/v1/analyses/{payload['id']}").status_code == 404
        assert other_user.get(f"/v1/analyses/{payload['id']}").status_code == 404

        created = client.post(f"/v1/analyses/{payload['id']}/shares")
        assert created.status_code == 201, created.text
        share = created.json()
        token = share["token"]
        assert other_user.delete(f"/v1/shares/{token}").status_code == 404
        assert other_user.get(f"/v1/analyses/{payload['id']}/shares").status_code == 404

        shares = client.get(f"/v1/analyses/{payload['id']}/shares").json()["shares"]
        assert [row["id"] for row in shares] == [share["id"]]
        assert "token" not in shares[0]

        viewer = _client()
        shared = viewer.get(f"/v1/shared/{token}")
        assert shared.status_code == 200
        assert shared.json()["id"] == payload["id"]
        assert viewer.get(f"/v1/shared/{token}/repairs").status_code == 200

        assert client.delete(f"/v1/shares/{token}").status_code == 204
        assert viewer.get(f"/v1/shared/{token}").status_code == 404

        again = client.post(f"/v1/analyses/{payload['id']}/shares").json()
        assert client.delete(f"/v1/analyses/{payload['id']}").status_code == 204
        assert viewer.get(f"/v1/shared/{again['token']}").status_code == 404
        assert client.get(f"/v1/analyses/{payload['id']}").status_code == 404


def test_password_change_revokes_old_sessions():
    with _client() as client:
        me = _signup(client)
        other = _client()

        # A second session for the same account.
        login = other.post("/v1/auth/login", json={
            "email": me["email"], "password": me["password"]})
        assert login.status_code == 200
        assert other.get("/v1/me").status_code == 200

        wrong = client.post("/v1/account/password", json={
            "current_password": "wrong-password-1", "new_password": "Another-horse-1"})
        assert wrong.status_code == 401

        changed = client.post("/v1/account/password", json={
            "current_password": me["password"], "new_password": "Another-horse-1"})
        assert changed.status_code == 200, changed.text
        assert client.get("/v1/me").status_code == 200
        assert other.get("/v1/me").status_code == 401
        assert client.post("/v1/auth/login", json={
            "email": me["email"], "password": me["password"]}).status_code == 401
        assert client.post("/v1/auth/login", json={
            "email": me["email"], "password": "Another-horse-1"}).status_code == 200


def test_account_delete_api_leaves_zero_rows():
    with _client() as client:
        me = _signup(client)
        user_id = me["id"]
        run = client.post("/v1/dev/sample/loan_approvals").json()
        analysis_id = run["id"]
        share = client.post(f"/v1/analyses/{analysis_id}/shares").json()

        with get_pool().connection() as conn:
            conn.execute(
                "insert into chat_messages (analysis_id, role, body) values (%s, 'user', 'hi')",
                (analysis_id,))

        account = client.get("/v1/account")
        assert account.status_code == 200
        body = account.json()
        assert body["has_password"] is True
        assert body["counts"]["analyses"] == 1
        assert body["counts"]["shares"] == 1
        assert body["counts"]["chats"] == 1

        wrong = client.post("/v1/account/delete", json={"confirmation": "yes"})
        assert wrong.status_code == 422

        deleted = client.post("/v1/account/delete", json={"confirmation": "  Delete My Account "})
        assert deleted.status_code == 200, deleted.text
        assert client.get("/v1/me").status_code == 401
        assert _client().get(f"/v1/shared/{share['token']}").status_code == 404

        with get_pool().connection() as conn:
            for table in ("sessions", "auth_tokens", "analyses"):
                count = conn.execute(
                    f"select count(*) as n from {table} where user_id = %s",
                    (user_id,)).fetchone()["n"]
                assert count == 0, table
            for table in ("analysis_checks", "analysis_groups", "analysis_narratives",
                          "analysis_repairs", "chat_messages", "shares", "llm_cache"):
                count = conn.execute(
                    f"select count(*) as n from {table} where analysis_id = %s",
                    (analysis_id,)).fetchone()["n"]
                assert count == 0, table
