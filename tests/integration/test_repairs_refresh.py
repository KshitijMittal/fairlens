"""M4: the repairs endpoint, its downloads, and what reaches the database."""
import json
import uuid
from pathlib import Path

from fastapi.testclient import TestClient

from app.db import get_pool

SAMPLES = Path(__file__).resolve().parents[2] / "samples"


def _signup(client: TestClient) -> None:
    res = client.post("/v1/auth/signup", json={
        "email": f"{uuid.uuid4().hex}@example.com",
        "password": "Correct-horse-1", "display_name": "Repair"})
    assert res.status_code == 201, res.text


def _token(body: dict, strategy: str = "reweigh") -> str:
    return next(s["download_token"] for s in body["strategies"] if s["strategy"] == strategy)


def test_stored_sample_repairs_persist_and_regenerate():
    from app.main import app

    with TestClient(app) as client:
        _signup(client)
        run = client.post("/v1/dev/sample/loan_approvals").json()
        url = f"/v1/analyses/{run['id']}/repairs"

        first = client.post(url, data={"drop_columns": json.dumps(["purpose"])})
        assert first.status_code == 200, first.text
        body = first.json()
        assert [s["strategy"] for s in body["strategies"]] == [
            "reweigh", "resample", "drop_proxies"]
        assert {"reweigh", "resample"} == set(body["recommended"])
        assert body["notice"] is None
        assert "purpose" in next(
            s for s in body["strategies"] if s["strategy"] == "drop_proxies")["dropped_columns"]

        downloaded = client.get(f"{url}/reweigh/download", params={"token": _token(body)})
        assert downloaded.status_code == 200
        assert downloaded.text.startswith("# ")
        assert "not for production inference" in downloaded.text.splitlines()[0]

        assert client.get(f"{url}/reweigh/download", params={"token": "nope"}).status_code == 410
        assert set(client.get(f"{url}").json()["recommended"]) == {"reweigh", "resample"}

        other = TestClient(app)
        _signup(other)
        # The in-memory repair cache carries download tokens; only the owner may read it.
        assert other.get(url).status_code == 404
        other.close()

        with get_pool().connection() as conn:
            children = conn.execute(
                "select count(*) as n from analyses where parent_id = %s",
                (run["id"],)).fetchone()["n"]
            repairs = conn.execute(
                "select count(*) as n from analysis_repairs where analysis_id = %s",
                (run["id"],)).fetchone()["n"]
        assert (children, repairs) == (3, 3)

        second = client.post(url, data={"drop_columns": json.dumps(["purpose"])})
        assert second.status_code == 200
        again = client.get(f"{url}/reweigh/download",
                           params={"token": _token(second.json())})
        assert again.content == downloaded.content  # F6-AC7

        with get_pool().connection() as conn:
            children = conn.execute(
                "select count(*) as n from analyses where parent_id = %s",
                (run["id"],)).fetchone()["n"]
            repairs = conn.execute(
                "select count(*) as n from analysis_repairs where analysis_id = %s",
                (run["id"],)).fetchone()["n"]
            stored = conn.execute(
                "select result::text as body from analyses where parent_id = %s",
                (run["id"],)).fetchall()
        assert (children, repairs) == (3, 3)
        assert all("instance_weight" not in row["body"] for row in stored)


def test_wrong_file_is_refused_before_any_model_runs():
    from app.main import app

    with TestClient(app) as client:
        _signup(client)
        run = client.post("/v1/dev/sample/scholarship").json()
        res = client.post(
            f"/v1/analyses/{run['id']}/repairs",
            files={"file": ("scholarship.csv", (SAMPLES / "loan_approvals.csv").read_bytes(),
                            "text/csv")},
            data={"drop_columns": "[]"})
        assert res.status_code == 422
        assert res.json()["code"] == "file_mismatch"


def test_anonymous_sample_repairs_stay_in_memory():
    from app.main import app

    with TestClient(app) as client:
        run = client.post("/v1/dev/sample/loan_approvals").json()
        res = client.post(f"/v1/analyses/{run['id']}/repairs")
        assert res.status_code == 200, res.text
        body = res.json()
        assert client.get(f"/v1/analyses/{run['id']}/repairs").json() == body
        download = client.get(
            f"/v1/analyses/{run['id']}/repairs/resample/download",
            params={"token": _token(body, "resample")})
        assert download.status_code == 200

    with get_pool().connection() as conn:
        row = conn.execute("select count(*) as n from analyses where id = %s",
                           (run["id"],)).fetchone()
        repairs = conn.execute("select count(*) as n from analysis_repairs where analysis_id = %s",
                               (run["id"],)).fetchone()
    assert row["n"] == 0
    assert repairs["n"] == 0
