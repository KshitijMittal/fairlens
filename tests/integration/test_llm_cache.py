"""M6: narrative and chat caching, prompt versions, and viewer chat isolation."""
import uuid

from fastapi.testclient import TestClient

from app.db import get_pool
from app.services import llm


def _signup(client: TestClient) -> None:
    res = client.post("/v1/auth/signup", json={
        "email": f"{uuid.uuid4().hex}@example.com",
        "password": "Correct-horse-1", "display_name": "M6"})
    assert res.status_code == 201, res.text


def _client() -> TestClient:
    from app.main import app

    return TestClient(app)


def _fake_provider(calls: list[str]):
    def call(system: str, prompt: str) -> str:
        calls.append(prompt)
        return "The verdict is {{verdict_word}} with a gap of {{gap_points}} points."

    return [("gemini", "fake-model", call)]


def test_reopen_makes_zero_provider_calls_and_prompt_bump_misses(monkeypatch):
    calls: list[str] = []
    original_version = llm.PROMPT_VERSION
    monkeypatch.setattr(llm, "_configured_providers", lambda: _fake_provider(calls))

    with _client() as client:
        _signup(client)
        first = client.post("/v1/dev/sample/scholarship")
        assert first.status_code == 200, first.text
        payload = first.json()
        assert payload["narrative"]["kind"] == "ai"
        assert payload["narrative"]["provider"] == "gemini"
        assert "{{" not in payload["narrative"]["body"]
        assert len(calls) == 1

        reopened = client.get(f"/v1/analyses/{payload['id']}")
        assert reopened.status_code == 200
        assert reopened.json()["narrative"] == payload["narrative"]
        assert len(calls) == 1  # F10-AC6

        with get_pool().connection() as conn:
            narrative_rows = conn.execute(
                "select count(*) as n from analysis_narratives where analysis_id = %s",
                (payload["id"],)).fetchone()["n"]
            cache_rows = conn.execute(
                "select prompt_version from llm_cache where analysis_id = %s",
                (payload["id"],)).fetchall()
        assert narrative_rows == 1
        assert [row["prompt_version"] for row in cache_rows] == [original_version]

        monkeypatch.setattr(llm, "PROMPT_VERSION", "test.v2")
        second = client.post("/v1/dev/sample/scholarship")
        assert second.status_code == 200, second.text
        assert len(calls) == 2  # prompt_version bump misses the cache for a new run
        assert second.json()["id"] != payload["id"]

        still = client.get(f"/v1/analyses/{payload['id']}").json()
        assert still["narrative"] == payload["narrative"]  # stored narrative unchanged
        assert len(calls) == 2

        with get_pool().connection() as conn:
            versions = conn.execute(
                "select a.id, c.prompt_version from analyses a"
                " left join llm_cache c on c.analysis_id = a.id"
                " where a.id in (%s, %s) order by c.prompt_version",
                (payload["id"], second.json()["id"])).fetchall()
        assert sorted(row["prompt_version"] for row in versions) == [original_version, "test.v2"]


def test_owner_chat_caches_answer_and_share_viewer_chat_is_not_transcribed(monkeypatch):
    calls: list[str] = []
    monkeypatch.setattr(llm, "_configured_providers", lambda: _fake_provider(calls))

    with _client() as client:
        _signup(client)
        # A different sample so the narrative cache from the previous test cannot answer.
        payload = client.post("/v1/dev/sample/loan_approvals").json()
        analysis_id = payload["id"]
        assert len(calls) == 1

        question = "What is the gap?"
        first = client.post(f"/v1/analyses/{analysis_id}/chat", json={"question": question})
        assert first.status_code == 200, first.text
        assert len(calls) == 2
        again = client.post(f"/v1/analyses/{analysis_id}/chat", json={"question": question})
        assert again.status_code == 200
        assert again.json() == first.json()
        assert len(calls) == 2  # second identical question served from cache

        transcript = client.get(f"/v1/analyses/{analysis_id}/chat").json()["messages"]
        assert [row["role"] for row in transcript] == ["user", "assistant", "user", "assistant"]
        assert transcript[-1]["citations"]

        token = client.post(f"/v1/analyses/{analysis_id}/shares").json()["token"]
        viewer = _client()
        answer = viewer.post(f"/v1/shared/{token}/chat", json={"question": "Why this verdict?"})
        assert answer.status_code == 200, answer.text
        assert answer.json()["answer"]
        viewer.close()

        owner_transcript = client.get(f"/v1/analyses/{analysis_id}/chat").json()["messages"]
        assert owner_transcript == transcript
        with get_pool().connection() as conn:
            chat_rows = conn.execute(
                "select count(*) as n from chat_messages where analysis_id = %s",
                (analysis_id,)).fetchone()["n"]
        assert chat_rows == len(transcript)
