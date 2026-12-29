"""Password and token primitives.

argon2id with time_cost=3, memory_cost=65536, parallelism=1.
session token: secrets.token_urlsafe(32), SHA-256 hex stored, raw token never persisted.
"""
import hashlib
import secrets
from typing import Final

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

ARGON2_TIME_COST: Final = 3
ARGON2_MEMORY_COST: Final = 65536
ARGON2_PARALLELISM: Final = 1

PASSWORD_MIN_LENGTH: Final = 8

_PASSWORD_RULES: Final = (
    (lambda p: len(p) >= PASSWORD_MIN_LENGTH, "Password must be at least 8 characters."),
    (lambda p: any(c.isupper() for c in p), "Password must include at least one capital letter."),
    (lambda p: any(c.islower() for c in p), "Password must include at least one lowercase letter."),
    (lambda p: any(c.isdigit() for c in p), "Password must include at least one number."),
    (lambda p: any(not c.isalnum() for c in p), "Password must include at least one special character."),
)

_PWD_CONTEXT = PasswordHasher(
    time_cost=ARGON2_TIME_COST,
    memory_cost=ARGON2_MEMORY_COST,
    parallelism=ARGON2_PARALLELISM,
    hash_len=32,
    salt_len=16,
)


def password_problem(password: str) -> str | None:
    """The first unmet password rule, or None when the password passes (F8)."""
    for passes, message in _PASSWORD_RULES:
        if not passes(password):
            return message
    return None


def hash_password(password: str) -> str:
    """Hash a password with argon2id."""
    return _PWD_CONTEXT.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a password against its hash. Constant-time for unknown accounts."""
    try:
        _PWD_CONTEXT.verify(password_hash, password)
        return True
    except (VerificationError, InvalidHashError):
        return False


def hash_token(token: str) -> str:
    """SHA-256 hex digest of a token for storage."""
    return hashlib.sha256(token.encode()).hexdigest()


def new_session_token() -> str:
    """Generate a new session token (raw, for the cookie)."""
    return secrets.token_urlsafe(32)


def new_auth_token() -> str:
    """Generate a new auth token (raw, for email links)."""
    return secrets.token_urlsafe(32)


_DUMMY_HASH: str | None = None


def dummy_hash() -> str:
    """A dummy hash for timing-safe verification of unknown accounts."""
    global _DUMMY_HASH
    if _DUMMY_HASH is None:
        _DUMMY_HASH = _PWD_CONTEXT.hash(secrets.token_urlsafe(32))
    return _DUMMY_HASH
