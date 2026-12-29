"""Rate-limit windows (TRD 10.1): one atomic UPSERT per bucket."""
import hashlib
import ipaddress
import secrets
import uuid

from fastapi import HTTPException, Request

from app.core.config import settings
from app.db import Repository

ANON_ANALYSIS_LIMIT = 5
USER_ANALYSIS_LIMIT = 20
AI_CALL_LIMIT = 60
RESET_EMAIL_LIMIT = 3
LOGIN_FAIL_LIMIT = 10
PASSWORD_FAIL_LIMIT = 5


def _valid_ip(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return str(ipaddress.ip_address(value.strip()))
    except ValueError:
        return None


def client_ip(request: Request) -> str:
    # Our Vercel middleware forwards the visitor IP behind a shared secret.
    secret = settings.TRUSTED_PROXY_SECRET
    supplied = request.headers.get("x-fairlens-proxy-secret")
    if secret and supplied and secrets.compare_digest(supplied, secret):
        trusted = _valid_ip(request.headers.get("x-fairlens-client-ip"))
        if trusted:
            return trusted
    # Direct Space requests pass through Hugging Face's edge proxy, which
    # appends the connecting address; the left-most entries are client-supplied.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
        if hops:
            trusted = _valid_ip(hops[-1])
            if trusted:
                return trusted
    return request.client.host if request.client else "unknown"


def hash_value(value: str) -> str:
    pepper = settings.RATE_LIMIT_PEPPER or ""
    return hashlib.sha256((pepper + value).encode()).hexdigest()


def ip_identifier(request: Request) -> str:
    # Raw IPs never reach the database (TRD 10.1, BACKEND_SCHEMA S5).
    return hash_value(client_ip(request))


def login_identifier(request: Request, email: str) -> str:
    return hash_value(f"{client_ip(request)}:{email.strip().lower()}")


def _too_many(retry_after: int) -> HTTPException:
    return HTTPException(status_code=429, detail="Too many requests. Try again later.",
                         headers={"Retry-After": str(retry_after)})


def ensure_within(repo: Repository, bucket: str, identifier: str, limit: int) -> None:
    row = repo.get_rate_limit(bucket, identifier)
    if row and row["count"] >= limit:
        raise _too_many(row["retry_after"])


def enforce(repo: Repository, bucket: str, identifier: str, limit: int) -> None:
    row = repo.hit_rate_limit(bucket, identifier)
    if row["count"] > limit:
        raise _too_many(row["retry_after"])


def check_analysis_limit(
    request: Request,
    repo: Repository,
    user_id: uuid.UUID | None,
    *,
    require_user: bool = False,
) -> uuid.UUID | None:
    """Count an analysis request before any work is done (F12)."""
    if user_id is None:
        enforce(repo, "anon_analysis", ip_identifier(request), ANON_ANALYSIS_LIMIT)
        if require_user:
            raise HTTPException(status_code=401, detail="Not authenticated")
        return None
    exhausted = repo.get_rate_limit("anon_analysis", ip_identifier(request))
    if exhausted and exhausted["count"] >= ANON_ANALYSIS_LIMIT:
        raise _too_many(exhausted["retry_after"])
    enforce(repo, "user_analysis", str(user_id), USER_ANALYSIS_LIMIT)
    return user_id
