"""F10-AC4: chat is scoped to the analysis, cites metric keys, and refuses the rest."""
import copy

from app.services import llm


def test_unrelated_question_is_refused_naming_the_analysis(monkeypatch, scholarship_result):
    result = copy.deepcopy(scholarship_result)

    def must_not_call(system, prompt):
        raise AssertionError("out-of-scope questions must not call a provider")

    monkeypatch.setattr(llm, "_configured_providers", lambda: [
        ("gemini", "fake-model", must_not_call),
    ])

    answer = llm.answer_question(result, "What is the weather in Paris tomorrow?")

    assert "scholarship.csv" in answer["answer"]
    assert "only answer questions about this analysis" in answer["answer"]
    assert answer["citations"] == []


def test_legal_question_gets_80_percent_rule_and_not_legal_advice(
        monkeypatch, scholarship_result):
    result = copy.deepcopy(scholarship_result)

    def must_not_call(system, prompt):
        raise AssertionError("legal framing must not call a provider")

    monkeypatch.setattr(llm, "_configured_providers", lambda: [
        ("gemini", "fake-model", must_not_call),
    ])

    answer = llm.answer_question(result, "Does this fail Title VII? Is it illegal?")

    assert "80% rule" in answer["answer"]
    assert "not legal advice" in answer["answer"].lower()
    assert "disclaimer" in answer["citations"]


def test_in_scope_question_is_answered_from_stored_metrics(monkeypatch, scholarship_result):
    result = copy.deepcopy(scholarship_result)
    monkeypatch.setattr(llm, "_configured_providers", lambda: [])

    verdict = llm.answer_question(result, "Why did this report get this verdict?")
    assert result["lead"]["headline"] in verdict["answer"]
    assert "lead.headline" in verdict["citations"]
    assert "checks" in verdict["citations"]

    repairs = llm.answer_question(result, "Can repairs fix this?")
    assert "Reweigh" in repairs["answer"]
    assert repairs["citations"] == ["narrative"]

    valid_keys = {cite for _value, cite in llm._facts(result).values()}
    assert set(verdict["citations"]) <= valid_keys
    assert set(repairs["citations"]) <= valid_keys
