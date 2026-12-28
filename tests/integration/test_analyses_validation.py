"""Validation, manual mapping, sampling offer and budget integration tests (F1, F2, TRD 8.2)."""
import json
import uuid
from pathlib import Path

from fastapi.testclient import TestClient

from app.api import analyses
from app.services import upload
from app.services.upload import MAX_SAMPLE_ROWS

SAMPLES = Path(__file__).resolve().parents[2] / "samples"


def _signup(client: TestClient) -> None:
    res = client.post("/v1/auth/signup", json={
        "email": f"{uuid.uuid4().hex}@example.com",
        "password": "Correct-horse-1",
    })
    assert res.status_code == 201, res.text


def _assert_problem(res, status: int, code: str) -> dict:
    assert res.status_code == status, res.text
    body = res.json()
    assert body["type"] == f"urn:fairlens:error:{code}"
    assert body["status"] == status
    assert body["code"] == code
    assert isinstance(body["title"], str) and body["title"]
    assert isinstance(body["detail"], str) and body["detail"]
    assert isinstance(body["fields"], list)
    assert body["instance"].startswith("/v1/")
    return body


def test_errors_are_top_level_problem_objects():
    from app.main import app

    with TestClient(app) as client:
        res = client.get("/v1/me")
        _assert_problem(res, 401, "unauthenticated")
        res = client.get("/v1/analyses/not-a-uuid")
        _assert_problem(res, 404, "not_found")


def test_inspect_manual_mapping_recovers_undetectable_file():
    from app.main import app

    rows = ["a,b,id\n"] + [
        f"{'0' if i < 30 else ('1' if i < 35 else 100 + i)},{'x' if i % 2 else 'y'},{i}\n"
        for i in range(60)]
    data = "".join(rows).encode()

    with TestClient(app) as client:
        _signup(client)
        res = client.post("/v1/analyses/inspect",
                          files={"file": ("numeric.csv", data, "text/csv")})
        body = _assert_problem(res, 422, "ambiguous_confirmation")
        assert body["columns"] == ["a", "b", "id"]
        assert body["nunique"]["b"] == 2

        mapped = client.post(
            "/v1/analyses/inspect",
            files={"file": ("numeric.csv", data, "text/csv")},
            data={"outcome": "a", "group": "b"},
        )
        assert mapped.status_code == 200, mapped.text
        card = mapped.json()["card"]
        assert card["outcome"]["column"] == "a"
        assert card["outcome"]["positive_value"] == "1"
        assert card["groups"]["column"] == "b"
        metadata = mapped.json()["metadata"]
        assert "column_values" in metadata
        assert metadata["columns"] == 3
        assert metadata["column_names"] == ["a", "b", "id"]


def test_confirmation_errors_return_documented_codes():
    from app.main import app

    data = (SAMPLES / "scholarship.csv").read_bytes()
    base = {"outcome": "awarded", "positive": "yes", "group": "region"}
    cases = [
        ({**base, "positive": " "}, "ambiguous_confirmation", "positive"),
        ({**base, "group": "awarded"}, "ambiguous_confirmation", "group"),
        ({**base, "outcome": "missing"}, "validation_error", "outcome"),
        ({**base, "group": "missing"}, "validation_error", "group"),
    ]
    with TestClient(app) as client:
        _signup(client)
        for confirmations, code, field in cases:
            res = client.post(
                "/v1/analyses",
                files={"file": ("scholarship.csv", data, "text/csv")},
                data={"confirmations": json.dumps(confirmations)},
            )
            body = _assert_problem(res, 422, code)
            assert body["fields"] == [field]


def test_over_hard_limit_offers_and_accepts_50k_sample(monkeypatch):
    from app.main import app

    data = ("outcome,group,row_id\n"
            + "".join(f"{i % 2},{i % 3},{i}\n" for i in range(60))).encode()
    monkeypatch.setattr(upload, "MAX_ROWS", 30)
    monkeypatch.setattr(analyses, "MAX_ROWS", 30)

    with TestClient(app) as client:
        _signup(client)
        res = client.post("/v1/analyses/inspect",
                          files={"file": ("large.csv", data, "text/csv")})
        body = _assert_problem(res, 422, "too_many_rows")
        assert body["sample_offer"] == {"rows": MAX_SAMPLE_ROWS}
        assert "50,000" in body["detail"]

        accepted = client.post(
            "/v1/analyses/inspect",
            files={"file": ("large.csv", data, "text/csv")},
            data={"sample": "true"},
        )
        assert accepted.status_code == 200, accepted.text
        assert accepted.json()["metadata"]["rows"] == 60


def test_inspect_rejects_file_that_shrinks_below_minimums_after_clean():
    from app.main import app

    dedup = ("outcome,group\n" + "".join(f"{'yes' if i % 2 else 'no'},{i % 3}\n"
                                        for i in range(10)) * 6).encode()
    one_col = ("outcome,empty\n"
               + "".join(f"{i},\n" for i in range(60))).encode()
    with TestClient(app) as client:
        _signup(client)
        res = client.post("/v1/analyses/inspect",
                          files={"file": ("dup.csv", dedup, "text/csv")})
        _assert_problem(res, 422, "too_few_rows")
        res = client.post("/v1/analyses/inspect",
                          files={"file": ("onecol.csv", one_col, "text/csv")})
        _assert_problem(res, 422, "too_few_columns")


def test_confirmation_rejects_more_than_ten_groups():
    from app.main import app

    data = ("outcome,group,id\n"
            + "".join(f"{'yes' if i % 2 else 'no'},g{i % 11},{i}\n"
                      for i in range(60))).encode()
    confirmations = {"outcome": "outcome", "positive": "yes", "group": "group"}
    with TestClient(app) as client:
        _signup(client)
        res = client.post("/v1/analyses/inspect",
                          files={"file": ("groups.csv", data, "text/csv")},
                          data={"outcome": "outcome", "positive": "yes", "group": "group"})
        body = _assert_problem(res, 422, "ambiguous_confirmation")
        assert body["fields"] == ["group"]
        res = client.post(
            "/v1/analyses",
            files={"file": ("groups.csv", data, "text/csv")},
            data={"confirmations": json.dumps(confirmations)},
        )
        body = _assert_problem(res, 422, "ambiguous_confirmation")
        assert body["fields"] == ["group"]


def test_sampling_size_is_fixed_server_side(monkeypatch):
    from app.main import app

    data = ("outcome,group,id\n"
            + "".join(f"{'yes' if i % 2 else 'no'},{'a' if i % 3 else 'b'},{i}\n"
                      for i in range(120))).encode()
    confirmations = {
        "outcome": "outcome", "positive": "yes", "group": "group",
        "sampling": {"enabled": True, "size": 5},
    }
    monkeypatch.setattr(analyses, "MAX_SAMPLE_ROWS", 60)
    monkeypatch.setattr(analyses, "SAMPLING_THRESHOLD", 60)
    monkeypatch.setattr(analyses.engine, "SAMPLING_THRESHOLD", 60)
    monkeypatch.setattr(analyses, "STREAMING_ENABLED", False)
    with TestClient(app) as client:
        _signup(client)
        res = client.post(
            "/v1/analyses",
            files={"file": ("sample.csv", data, "text/csv")},
            data={"confirmations": json.dumps(confirmations)},
        )
        assert res.status_code == 200, res.text
        assert res.json()["sampling"]["sampled_rows"] == 60


def test_budget_exceeded_non_streaming_returns_504(monkeypatch):
    from app.main import app

    data = (SAMPLES / "scholarship.csv").read_bytes()
    confirmations = {"outcome": "awarded", "positive": "yes", "group": "region"}
    monkeypatch.setattr(analyses, "STREAMING_ENABLED", False)
    monkeypatch.setattr(analyses, "ANALYSIS_BUDGET_SECONDS", 0.0)

    with TestClient(app) as client:
        _signup(client)
        res = client.post(
            "/v1/analyses",
            files={"file": ("scholarship.csv", data, "text/csv")},
            data={"confirmations": json.dumps(confirmations)},
        )
        body = _assert_problem(res, 504, "analysis_budget_exceeded")
        assert "sample" in body["detail"].lower()


def test_budget_exceeded_streaming_sends_error_frame(monkeypatch):
    from app.main import app

    data = (SAMPLES / "scholarship.csv").read_bytes()
    confirmations = {"outcome": "awarded", "positive": "yes", "group": "region"}
    monkeypatch.setattr(analyses, "ANALYSIS_BUDGET_SECONDS", 0.0)

    with TestClient(app) as client:
        _signup(client)
        with client.stream(
            "POST", "/v1/analyses",
            files={"file": ("scholarship.csv", data, "text/csv")},
            data={"confirmations": json.dumps(confirmations)},
        ) as res:
            frames = [json.loads(line) for line in res.iter_lines() if line]
        errors = [frame for frame in frames if frame.get("event") == "error"]
        assert errors, frames
        assert errors[0]["problem"]["code"] == "analysis_budget_exceeded"
        assert errors[0]["problem"]["status"] == 504
