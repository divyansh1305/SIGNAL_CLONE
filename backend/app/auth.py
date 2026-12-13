"""Token authentication helpers."""

import secrets

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session as DBSession

from .db import get_db
from .models import Session, User, utcnow

# Phone verification is mocked: every number accepts this code.
MOCK_OTP = "123456"


def new_token() -> str:
    return secrets.token_hex(32)


def session_from_token(db: DBSession, token: str | None) -> Session | None:
    if not token:
        return None
    sess = db.query(Session).filter(Session.token == token).first()
    if sess and (utcnow() - sess.last_active_at).total_seconds() > 60:
        sess.last_active_at = utcnow()  # for "last active" in Linked devices
        db.commit()
    return sess


def user_from_token(db: DBSession, token: str | None) -> User | None:
    sess = session_from_token(db, token)
    return sess.user if sess else None


def bearer(authorization: str | None) -> str | None:
    return (
        authorization.split(" ", 1)[1]
        if authorization and " " in authorization
        else None
    )


def get_current_user(
    authorization: str | None = Header(default=None),
    db: DBSession = Depends(get_db),
) -> User:
    """Reads `Authorization: Bearer <token>` and returns the logged-in user."""
    token = (
        authorization.split(" ", 1)[1]
        if authorization and " " in authorization
        else None
    )
    user = user_from_token(db, token)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user
