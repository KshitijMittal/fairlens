"""Account: profile, password change, deletion with one-query counts (F9)."""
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
from app.services import rate_limit

router = APIRouter(prefix="/v1/account", tags=["account"])

DELETE_PHRASE = "delete my account"

JOB_ROLES = {
    "data_scientist", "ml_engineer", "data_analyst", "product_manager",
    "researcher", "risk_compliance", "educator", "student", "other",
}
USE_CASES = {"dataset_review", "research", "other"}
SECTORS = {
    "technology", "finance", "healthcare", "education",
    "public_sector", "research", "nonprofit", "other",
}
TEAM_SIZES = {"solo", "2_10", "11_50", "51_200", "201_1000", "1000_plus"}
EXPERIENCE_LEVELS = {"new", "some", "practitioner", "expert"}


class ProfileUpdateRequest(BaseModel):
    display_name: str | None = Field(default=None, max_length=100)
    job_title: str | None = Field(default=None, max_length=80)
    job_role: str | None = Field(default=None, max_length=40)
    organisation: str | None = Field(default=None, max_length=120)
    sector: str | None = Field(default=None, max_length=40)
    team_size: str | None = Field(default=None, max_length=20)
    use_case: str | None = Field(default=None, max_length=40)
    experience_level: str | None = Field(default=None, max_length=30)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(max_length=128)
    new_password: str = Field(max_length=128)


class DeleteAccountRequest(BaseModel):
    confirmation: str


def _optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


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
        "job_title": user["job_title"],
        "job_role": user["job_role"],
        "organisation": user["organisation"],
        "sector": user["sector"],
        "team_size": user["team_size"],
        "use_case": user["use_case"],
        "experience_level": user["experience_level"],
        "has_password": bool(user["password_hash"]),
        "sign_in_method": "email_password" if user["password_hash"] else "google",
        "counts": {key: int(value) for key, value in counts.items()},
    }


PROFILE_FIELDS = (
    "display_name", "job_title", "job_role", "organisation",
    "sector", "team_size", "use_case", "experience_level",
)


@router.post("/profile")
def update_profile(
    request: Request,
    data: ProfileUpdateRequest,
    user_id: uuid.UUID = Depends(require_user),
) -> dict:
    provided = data.model_dump(exclude_unset=True)
    values = {field: _optional_text(provided[field]) for field in provided}
    if values.get("job_role") is not None and values["job_role"] not in JOB_ROLES:
        raise HTTPException(status_code=422, detail="Choose a role from the list.")
    if values.get("sector") is not None and values["sector"] not in SECTORS:
        raise HTTPException(status_code=422, detail="Choose a sector from the list.")
    if values.get("team_size") is not None and values["team_size"] not in TEAM_SIZES:
        raise HTTPException(status_code=422, detail="Choose a team size from the list.")
    if values.get("use_case") is not None and values["use_case"] not in USE_CASES:
        raise HTTPException(status_code=422, detail="Choose a use case from the list.")
    if values.get("experience_level") is not None and values["experience_level"] not in EXPERIENCE_LEVELS:
        raise HTTPException(status_code=422, detail="Choose an experience level from the list.")
    repo: Repository = request.app.state.repo
    current = repo.get_user_by_id(user_id)
    if not current:
        raise HTTPException(status_code=401, detail="Not authenticated")
    merged = {field: values[field] if field in values else current[field]
              for field in PROFILE_FIELDS}
    user = repo.update_profile(
        user_id, merged["display_name"], merged["job_title"], merged["job_role"],
        merged["organisation"], merged["sector"], merged["team_size"],
        merged["use_case"], merged["experience_level"],
    )
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return {
        "message": "Account details saved.",
        "display_name": user["display_name"],
        "job_title": user["job_title"],
        "job_role": user["job_role"],
        "organisation": user["organisation"],
        "sector": user["sector"],
        "team_size": user["team_size"],
        "use_case": user["use_case"],
        "experience_level": user["experience_level"],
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
    fail_key = rate_limit.hash_value(str(user_id))
    rate_limit.ensure_within(repo, "password_fail", fail_key,
                             rate_limit.PASSWORD_FAIL_LIMIT)
    if not verify_password(data.current_password, user["password_hash"]):
        rate_limit.enforce(repo, "password_fail", fail_key,
                           rate_limit.PASSWORD_FAIL_LIMIT)
        raise HTTPException(status_code=401, detail="Incorrect current password.")
    problem = password_problem(data.new_password)
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    if data.new_password == data.current_password:
        raise HTTPException(status_code=422,
                            detail="New password must be different from your current password.")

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
