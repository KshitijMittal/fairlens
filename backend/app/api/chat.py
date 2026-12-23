"""Grounded report chat (F10): owner transcript, viewer questions discarded."""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.auth.security import hash_token
from app.auth.sessions import optional_user
from app.core import result_cache
from app.db import Repository
from app.services import llm, rate_limit

router = APIRouter(tags=["chat"])


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)


def _question(data: ChatRequest) -> str:
    cleaned = " ".join(data.question.split())
    if not cleaned:
        raise HTTPException(status_code=422, detail="Ask a question about this report.")
    return cleaned


@router.get("/v1/analyses/{analysis_id}/chat")
def get_chat(
    request: Request,
    analysis_id: str,
    user_id: uuid.UUID | None = Depends(optional_user),
) -> JSONResponse:
    try:
        parsed = uuid.UUID(analysis_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Not found")
    repo: Repository = request.app.state.repo
    key = str(parsed)
    if result_cache.get(key) is not None:
        return JSONResponse(content={"messages": []}, headers={"Cache-Control": "no-store"})
    owner = repo.get_analysis_owner(parsed)
    if owner is None or owner != user_id:
        raise HTTPException(status_code=404, detail="Not found")
    rows = repo.get_chat_messages(parsed)
    messages = [
        {"id": row["id"], "role": row["role"], "body": row["body"],
         "citations": row["citations"] or [],
         "created_at": row["created_at"].isoformat()}
        for row in rows
    ]
    return JSONResponse(content=jsonable_encoder({"messages": messages}),
                        headers={"Cache-Control": "no-store"})


@router.post("/v1/analyses/{analysis_id}/chat")
def post_chat(
    request: Request,
    analysis_id: str,
    data: ChatRequest,
    user_id: uuid.UUID | None = Depends(optional_user),
) -> JSONResponse:
    question = _question(data)
    try:
        parsed = uuid.UUID(analysis_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Not found")
    repo: Repository = request.app.state.repo
    key = str(parsed)
    payload = result_cache.get(key)
    stored = False
    if payload is None:
        owner = repo.get_analysis_owner(parsed)
        if owner is None or owner != user_id:
            raise HTTPException(status_code=404, detail="Not found")
        payload = repo.get_analysis(parsed)
        if payload is None:
            raise HTTPException(status_code=404, detail="Not found")
        stored = True

    identifier = str(user_id) if user_id else rate_limit.ip_identifier(request)
    rate_limit.enforce(repo, "ai_call", identifier, rate_limit.AI_CALL_LIMIT)
    answer = llm.answer_question(payload, question, repo=repo if stored else None,
                                 analysis_id=parsed if stored else None)
    if stored:
        repo.insert_chat_message(parsed, "user", question, [])
        repo.insert_chat_message(parsed, "assistant", answer["answer"], answer["citations"])
    return JSONResponse(content=answer, headers={"Cache-Control": "no-store"})


@router.post("/v1/shared/{token}/chat")
def shared_chat(
    request: Request,
    token: str,
    data: ChatRequest,
) -> JSONResponse:
    question = _question(data)
    repo: Repository = request.app.state.repo
    row = repo.get_analysis_by_share_token(hash_token(token))
    if not row:
        raise HTTPException(status_code=404, detail="Not found")
    rate_limit.enforce(repo, "ai_call", rate_limit.ip_identifier(request),
                       rate_limit.AI_CALL_LIMIT)
    answer = llm.answer_question(row["result"], question, repo=repo, analysis_id=row["id"])
    return JSONResponse(content=answer, headers={"Cache-Control": "no-store"})
