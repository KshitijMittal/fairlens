"""Account: profile, password change, deletion with one-query counts (F9, M5)."""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.auth.security import hash_password, password_problem, verify_password
from app.auth.sessions import (
    clear_session_cookie,
    create_session,
    require_user,
    set_session_cookie,
)
from app.db import Repository

router = APIRouter(prefix="/v1/account", tags=["account"])

DELETE_PHRASE = "delete my account"


class PasswordChangeRequest(BaseModel):
    current_password: str
    new_password: str = Field(max_length=128)


class DeleteAccountRequest(BaseModel):
    confirmation: str


@router.get("")
def account(request: Request, user_id: uuid.UUID = Depends(require_user)) -> dict:
    repo: Repository = request.app.state.repo
    user = repo.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    counts = repo.get_account_export_counts(user_id)
    return {
        "id": str(user["id"]),
        "email": user["email"],
        "display_name": user["display_name"],
        "has_password": bool(user["password_hash"]),
        "counts": {key: int(value) for key, value in counts.items()},
    }


@router.post("/password")
def change_password(
    request: Request,
    response: Response,
    data: PasswordChangeRequest,
    user_id: uuid.UUID = Depends(require_user),
) -> dict:
    repo: Repository = request.app.state.repo
    user = repo.get_user_by_id(user_id)
    if not user or not user["password_hash"]:
        raise HTTPException(status_code=409,
                            detail="This account signs in with Google.")
    if not verify_password(data.current_password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Incorrect current password.")
    problem = password_problem(data.new_password)
    if problem:
        raise HTTPException(status_code=422, detail=problem)

    repo.set_password(user_id, hash_password(data.new_password))
    # Revoke every old session, then keep the person who changed it signed in.
    repo.delete_all_sessions_for_user(user_id)
    set_session_cookie(response, create_session(repo, user_id))
    return {"message": "Password changed. Other sessions have been signed out."}


@router.post("/delete")
def delete_account(
    request: Request,
    response: Response,
    data: DeleteAccountRequest,
    user_id: uuid.UUID = Depends(require_user),
) -> dict:
    if data.confirmation.strip().casefold() != DELETE_PHRASE:
        raise HTTPException(status_code=422,
                            detail=f"Type {DELETE_PHRASE} to confirm.")
    repo: Repository = request.app.state.repo
    repo.delete_user(user_id)
    clear_session_cookie(response)
    return {"message": "Your account and its data are gone."}
