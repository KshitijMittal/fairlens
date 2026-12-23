"""Share links: revocable, hashed at rest, aggregates only (F7, F9-AC2)."""
import secrets
import uuid

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse

from app.api.auth import require_user
from app.auth.security import hash_token
from app.db import Repository

router = APIRouter(tags=["shares"])


def _owner_check(repo: Repository, analysis_id: str, user_id: uuid.UUID) -> uuid.UUID:
    try:
        parsed = uuid.UUID(analysis_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Not found")
    if repo.get_analysis_owner(parsed) != user_id:
        raise HTTPException(status_code=404, detail="Not found")
    return parsed


@router.post("/v1/analyses/{analysis_id}/shares", status_code=201)
def create_share(
    request: Request,
    analysis_id: str,
    user_id: uuid.UUID = Depends(require_user),
) -> JSONResponse:
    repo: Repository = request.app.state.repo
    parsed = _owner_check(repo, analysis_id, user_id)
    token = secrets.token_urlsafe(32)
    row = repo.create_share(hash_token(token), parsed)
    return JSONResponse(status_code=201, content={
        "id": row["token_hash"],
        "token": token,
        "url": f"/shared/{token}",
        "analysis_id": str(parsed),
        "created_at": row["created_at"].isoformat(),
        "last_viewed_at": None,
        "view_count": 0,
    })


@router.get("/v1/analyses/{analysis_id}/shares")
def list_shares(
    request: Request,
    analysis_id: str,
    user_id: uuid.UUID = Depends(require_user),
) -> JSONResponse:
    repo: Repository = request.app.state.repo
    parsed = _owner_check(repo, analysis_id, user_id)
    rows = repo.list_shares_for_analysis(parsed)
    return JSONResponse(content={"shares": [
        {
            "id": row["token_hash"],
            "created_at": row["created_at"].isoformat(),
            "last_viewed_at": (row["last_viewed_at"].isoformat()
                               if row["last_viewed_at"] else None),
            "view_count": row["view_count"],
        }
        for row in rows
    ]})


@router.delete("/v1/shares/{share_token}", status_code=204)
def revoke_share(
    request: Request,
    share_token: str,
    user_id: uuid.UUID = Depends(require_user),
) -> None:
    repo: Repository = request.app.state.repo
    # The owner may pass the raw token or the id from the list endpoint.
    share = repo.get_share(hash_token(share_token)) or repo.get_share(share_token)
    if share is None or repo.get_analysis_owner(share["analysis_id"]) != user_id:
        raise HTTPException(status_code=404, detail="Not found")
    repo.delete_share(share["token_hash"])


@router.get("/v1/shared/{token}")
def read_shared(request: Request, token: str) -> JSONResponse:
    repo: Repository = request.app.state.repo
    token_hash = hash_token(token)
    row = repo.get_analysis_by_share_token(token_hash)
    if not row:
        raise HTTPException(status_code=404, detail="Not found")
    repo.touch_share(token_hash)
    return JSONResponse(content=row["result"],
                        headers={"Cache-Control": "no-store"})


@router.get("/v1/shared/{token}/repairs")
def shared_repairs(request: Request, token: str) -> JSONResponse:
    repo: Repository = request.app.state.repo
    token_hash = hash_token(token)
    row = repo.get_analysis_by_share_token(token_hash)
    if not row:
        raise HTTPException(status_code=404, detail="Not found")
    payload = row["result"]
    rows = repo.get_repairs(row["id"])
    from app.api.analyses import _repair_body
    body = _repair_body(str(row["id"]), payload, rows)
    return JSONResponse(content=body, headers={"Cache-Control": "no-store"})
