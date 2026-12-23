"""M8: rate limits, Retry-After and no stored row on refusal (F12, TRD 10.1)."""
import json
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi.testclient import TestClient

from app.db import Repository, get_pool
from app.services import rate_limit

SAMPLES = Path(__file__).resolve().parents[2] / "samples"


def _client() -> TestClient:
    from app.main import app

    return TestClient(app)


def _ip() -> str:
    return f"203.0.113.{uuid.uuid4().int % 250 + 1}"


def test_sixth_anonymous_sample_run_is_429_with_retry_after():
    ip = _ip()
    with get_pool().connection() as conn:
        before = conn.execute("select count(*) as n from analyses").fetchone()["n"]

    with _client() as client:
        for _ in range(rate_limit.ANON_ANALYSIS_LIMIT):
            res = client.post("/v1/dev/sample/scholarship", headers={"X-Forwarded-For": ip})
            assert res.status_code == 200, res.text
        blocked = client.post("/v1/dev/sample/scholarship", headers={"X-Forwarded-For": ip})

    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0
    assert "Too many requests" in blocked.json()["detail"]

    with get_pool().connection() as conn:
        after = conn.execute("select count(*) as n from analyses").fetchone()["n"]
        stored = conn.execute(
            "select identifier from rate_limits where bucket = 'anon_analysis'").fetchall()
    assert after == before
    assert all(ip not in row["identifier"] for row in stored)


def test_direct_upload_is_limited_identically_and_refusal_writes_no_row():
    ip = _ip()
    data = (SAMPLES / "scholarship.csv").read_bytes()
    confirmations = json.dumps({"outcome": "awarded", "positive": "yes", "group": "region"})
    with get_pool().connection() as conn:
        before = conn.execute("select count(*) as n from analyses").fetchone()["n"]

    with _client() as client:
        for _ in range(rate_limit.ANON_ANALYSIS_LIMIT):
            res = client.post(
                "/v1/analyses",
                files={"file": ("scholarship.csv", data, "text/csv")},
                data={"confirmations": confirmations},
                headers={"X-Forwarded-For": ip},
            )
            assert res.status_code == 401
        blocked = client.post(
            "/v1/analyses",
            files={"file": ("scholarship.csv", data, "text/csv")},
            data={"confirmations": confirmations},
            headers={"X-Forwarded-For": ip},
        )

    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0
    assert "Too many requests" in blocked.json()["detail"]

    with get_pool().connection() as conn:
        after = conn.execute("select count(*) as n from analyses").fetchone()["n"]
    assert after == before


def test_reset_email_bucket_caps_at_three_per_hour():
    email = f"{uuid.uuid4().hex}@example.com"
    with _client() as client:
        for _ in range(rate_limit.RESET_EMAIL_LIMIT):
            res = client.post("/v1/auth/reset/request", json={"email": email})
            assert res.status_code == 202
        blocked = client.post("/v1/auth/reset/request", json={"email": email})

    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0
    assert "Too many requests" in blocked.json()["detail"]


def test_login_fail_bucket_caps_at_ten_per_hour():
    email = f"{uuid.uuid4().hex}@example.com"
    ip = _ip()
    headers = {"X-Forwarded-For": ip}
    with _client() as client:
        for _ in range(rate_limit.LOGIN_FAIL_LIMIT):
            res = client.post("/v1/auth/login",
                              json={"email": email, "password": "Wrong-password-1"},
                              headers=headers)
            assert res.status_code == 404
        blocked = client.post("/v1/auth/login",
                              json={"email": email, "password": "Wrong-password-1"},
                              headers=headers)

    assert blocked.status_code == 429
    assert int(blocked.headers["Retry-After"]) > 0
    assert "Too many requests" in blocked.json()["detail"]


def test_concurrent_hits_are_atomic():
    repo = Repository(get_pool())
    key = uuid.uuid4().hex
    with ThreadPoolExecutor(max_workers=8) as pool:
        counts = list(pool.map(
            lambda _: repo.hit_rate_limit("anon_analysis", key)["count"], range(12)))

    assert sorted(counts) == list(range(1, 13))
