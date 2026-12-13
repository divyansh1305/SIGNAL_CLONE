"""Linked devices.

Linking (like scanning the QR code shown by a new Signal Desktop):
  1. The new, signed-out device calls POST /devices/link/start and shows the code (and a QR of it).
  2. On a signed-in device: Settings > Linked devices > Link new device, enter or scan the code,
     confirm "Link this device?" -> POST /devices/link/approve creates a session for the new device.
  3. The new device polls GET /devices/link/{secret}; once approved it receives its token once.
Each signed-in browser is a session; the list can unlink any device except the one you're using.
"""

import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from ..auth import bearer, get_current_user, new_token, session_from_token
from ..db import get_db
from ..models import DeviceLink, Session, User, utcnow
from ..serializers import iso, me_out

router = APIRouter(prefix="/api/devices", tags=["linked devices"])

LINK_TTL = timedelta(minutes=10)
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O/1/I to avoid typos


class StartIn(BaseModel):
    device_name: str = Field(default="Web browser", min_length=1, max_length=60)


class ApproveIn(BaseModel):
    code: str = Field(min_length=4, max_length=12)


def _code() -> str:
    raw = "".join(secrets.choice(ALPHABET) for _ in range(8))
    return f"{raw[:4]}-{raw[4:]}"


@router.post("/link/start")
def start(body: StartIn, db: DBSession = Depends(get_db)):
    link = DeviceLink(
        code=_code(),
        secret=secrets.token_urlsafe(24),
        device_name=body.device_name.strip(),
        expires_at=utcnow() + LINK_TTL,
    )
    db.add(link)
    db.commit()
    return {
        "code": link.code,
        "secret": link.secret,
        "expires_at": iso(link.expires_at),
    }


@router.get("/link/{secret}")
def poll(secret: str, db: DBSession = Depends(get_db)):
    link = db.query(DeviceLink).filter(DeviceLink.secret == secret).first()
    if not link or link.claimed:
        raise HTTPException(status_code=404, detail="Link not found")
    if not link.session_id:
        if link.expires_at < utcnow():
            return {"status": "expired"}
        return {"status": "pending"}
    sess = db.get(Session, link.session_id)
    link.claimed = True  # the token is handed out exactly once
    db.commit()
    return {"status": "approved", "token": sess.token, "user": me_out(sess.user)}


@router.post("/link/approve")
def approve(
    body: ApproveIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    code = body.code.strip().upper().replace(" ", "")
    if len(code) == 8:
        code = f"{code[:4]}-{code[4:]}"
    link = db.query(DeviceLink).filter(DeviceLink.code == code).first()
    if not link or link.session_id or link.expires_at < utcnow():
        raise HTTPException(
            status_code=404, detail="This code is not valid or has expired"
        )
    sess = Session(user_id=user.id, token=new_token(), device_name=link.device_name)
    db.add(sess)
    db.flush()
    link.session_id = sess.id
    db.commit()
    return {"ok": True, "device_name": link.device_name}


@router.get("/link/preview/{code}")
def preview(
    code: str, _user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    """What the signed-in device shows in "Link this device?" before approving."""
    code = code.strip().upper()
    link = db.query(DeviceLink).filter(DeviceLink.code == code).first()
    if not link or link.session_id or link.expires_at < utcnow():
        raise HTTPException(
            status_code=404, detail="This code is not valid or has expired"
        )
    return {"device_name": link.device_name}


@router.get("")
def list_devices(
    authorization: str | None = Header(default=None),
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    current = session_from_token(db, bearer(authorization))
    sessions = (
        db.query(Session)
        .filter(Session.user_id == user.id)
        .order_by(Session.created_at)
        .all()
    )
    return [
        {
            "id": s.id,
            "device_name": s.device_name,
            "created_at": iso(s.created_at),
            "last_active_at": iso(s.last_active_at),
            "current": current is not None and s.id == current.id,
        }
        for s in sessions
    ]


@router.delete("/{session_id}")
def unlink(
    session_id: int,
    authorization: str | None = Header(default=None),
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    current = session_from_token(db, bearer(authorization))
    sess = db.get(Session, session_id)
    if not sess or sess.user_id != user.id:
        raise HTTPException(status_code=404, detail="Device not found")
    if current and sess.id == current.id:
        raise HTTPException(status_code=400, detail="Use Log out to remove this device")
    db.delete(sess)
    db.commit()
    return {"ok": True}
