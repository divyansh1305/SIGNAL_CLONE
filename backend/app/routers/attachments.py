"""Attachments: upload (max 25 MB), download, and opening view-once media.

Files are written to UPLOAD_DIR with random names; the attachments row keeps the original
name, type and size. A file is uploaded first and linked to a message when that message is sent.
View-once media can only be fetched with the short-lived token handed out by POST /view-once.
"""

import mimetypes
import os
import secrets
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session as DBSession

from ..auth import get_current_user
from ..db import get_db
from ..models import (
    Attachment,
    Message,
    User,
    ViewOnceOpen,
    utcnow,
)
from ..serializers import attachment_out
from ..services import (
    broadcast_message,
    get_membership,
)

router = APIRouter(prefix="/api", tags=["messages"])

router = APIRouter(prefix="/api", tags=["attachments"])

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "./uploads")
MAX_UPLOAD = 25 * 1024 * 1024  # 25 MB
os.makedirs(UPLOAD_DIR, exist_ok=True)
VIEW_ONCE_WINDOW = timedelta(minutes=2)


@router.post("/messages/{msg_id}/view-once")
async def open_view_once(
    msg_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Open a view-once photo/video: allowed once per recipient.

    Returns a short-lived URL (token checked by the download route); after this
    the message shows as "Viewed" and the file can't be fetched again.
    """
    msg = db.get(Message, msg_id)
    if not msg or not msg.view_once or msg.deleted_at:
        raise HTTPException(status_code=404, detail="Message not found")
    get_membership(db, msg.conversation_id, user.id)
    if msg.sender_id == user.id:
        raise HTTPException(
            status_code=403, detail="You can't open your own view-once media"
        )
    if db.get(ViewOnceOpen, (msg.id, user.id)):
        raise HTTPException(status_code=410, detail="Already viewed")
    token = secrets.token_urlsafe(16)
    db.add(ViewOnceOpen(message_id=msg.id, user_id=user.id, token=token))
    db.commit()
    await broadcast_message(db, msg, event="message:updated")
    return {
        "attachments": [
            {**attachment_out(a), "url": f"/api/attachments/{a.id}?token={token}"}
            for a in msg.attachments
        ]
    }


@router.post("/attachments", status_code=201)
async def upload(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(status_code=413, detail="Files can be up to 25 MB")
    ext = os.path.splitext(file.filename or "")[1][:10]
    path = os.path.join(UPLOAD_DIR, f"{uuid.uuid4().hex}{ext}")
    with open(path, "wb") as fh:
        fh.write(data)
    mime = (
        file.content_type
        or mimetypes.guess_type(file.filename or "")[0]
        or "application/octet-stream"
    )
    a = Attachment(
        uploader_id=user.id,
        file_name=file.filename or "file",
        mime_type=mime,
        size=len(data),
        storage_path=path,
    )
    db.add(a)
    db.commit()
    return attachment_out(a)


@router.get("/attachments/{att_id}")
def download(att_id: int, token: str | None = None, db: DBSession = Depends(get_db)):
    # No auth header here so <img src> works (see README "Assumptions"; production
    # would use short-lived signed URLs for every file, as view-once media does).
    a = db.get(Attachment, att_id)
    if not a or not os.path.exists(a.storage_path):
        raise HTTPException(status_code=404, detail="File not found")
    msg = db.get(Message, a.message_id) if a.message_id else None
    if msg and msg.view_once:
        opened = (
            db.query(ViewOnceOpen)
            .filter(
                ViewOnceOpen.message_id == msg.id, ViewOnceOpen.token == (token or "-")
            )
            .first()
        )
        if not opened or utcnow() - opened.opened_at > VIEW_ONCE_WINDOW:
            raise HTTPException(
                status_code=410, detail="View-once media is no longer available"
            )
    inline = a.mime_type.startswith(("image/", "video/", "audio/"))
    return FileResponse(
        a.storage_path,
        media_type=a.mime_type,
        filename=a.file_name,
        content_disposition_type="inline" if inline else "attachment",
    )
