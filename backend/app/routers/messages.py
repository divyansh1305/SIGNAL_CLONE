"""Messages: history, search, media, send, edit, delete, reactions, pins, forwarding, info, read receipts.

Polls live in polls.py; file uploads, downloads and view-once opening in attachments.py.
"""

import re
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import and_, exists, or_
from sqlalchemy.orm import Session as DBSession

from ..auth import get_current_user
from ..db import get_db
from ..models import (
    Attachment,
    Conversation,
    Message,
    MessageHide,
    MessageReceipt,
    Reaction,
    Story,
    User,
    utcnow,
)
from ..serializers import attachment_out, iso, message_out, nickname_map, user_out
from ..services import (
    broadcast_conversation,
    broadcast_message,
    check_can_send,
    create_message,
    get_membership,
    mark_read,
    system_message,
)

router = APIRouter(prefix="/api", tags=["messages"])


class LinkPreviewIn(BaseModel):
    url: str = Field(max_length=2048)
    title: str | None = Field(default=None, max_length=300)
    description: str | None = Field(default=None, max_length=600)
    image: str | None = Field(default=None, max_length=2048)


class GifIn(BaseModel):
    url: str = Field(max_length=600)
    width: int = Field(ge=1, le=2000)
    height: int = Field(ge=1, le=2000)


class SendIn(BaseModel):
    body: str = Field(default="", max_length=4000)
    reply_to_id: int | None = None
    attachment_ids: list[int] = []
    client_id: str | None = None
    link_preview: LinkPreviewIn | None = None
    sticker: str | None = Field(default=None, max_length=60)
    shared_user_id: int | None = None
    view_once: bool = False
    gif: GifIn | None = None
    story_reply_id: int | None = None


STICKER_RE = re.compile(r"^[a-z0-9-]{1,30}/[a-z0-9-]{1,20}$")


class EditIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ReactionIn(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class ReadIn(BaseModel):
    up_to_message_id: int


class ForwardIn(BaseModel):
    conversation_ids: list[int] = Field(min_length=1, max_length=5)
    note: str = Field(default="", max_length=4000)


def visible_messages(db: DBSession, conv_id: int, viewer_id: int):
    """Messages this viewer may see: not 'deleted for me', and not from someone they blocked."""
    hidden = exists().where(
        and_(MessageHide.message_id == Message.id, MessageHide.user_id == viewer_id)
    )
    has_receipt = exists().where(
        and_(
            MessageReceipt.message_id == Message.id, MessageReceipt.user_id == viewer_id
        )
    )
    return db.query(Message).filter(
        Message.conversation_id == conv_id,
        ~hidden,
        # Text from others always has a receipt row for each recipient, except when blocked.
        or_(Message.kind != "text", Message.sender_id == viewer_id, has_receipt),
    )


def own_message(db: DBSession, msg_id: int, user: User) -> Message:
    msg = db.get(Message, msg_id)
    if not msg or msg.sender_id != user.id or msg.kind != "text":
        raise HTTPException(
            status_code=403, detail="You can only change your own messages"
        )
    return msg


def visible_message(db: DBSession, msg_id: int, user: User) -> Message:
    msg = db.get(Message, msg_id)
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    get_membership(db, msg.conversation_id, user.id)
    return msg


@router.get("/conversations/{conv_id}/messages")
def history(
    conv_id: int,
    before: int | None = None,
    limit: int = 50,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Newest-first page of messages, returned oldest-first for display."""
    get_membership(db, conv_id, user.id)
    q = visible_messages(db, conv_id, user.id)
    if before:
        q = q.filter(Message.id < before)
    rows = q.order_by(Message.id.desc()).limit(min(limit, 100)).all()
    nicks = nickname_map(db, user.id)
    return [message_out(db, m, user.id, nicks) for m in reversed(rows)]


@router.get("/conversations/{conv_id}/search")
def search_messages(
    conv_id: int,
    q: str,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Search text in one chat (the chat list's "Search chat" mode), newest first."""
    get_membership(db, conv_id, user.id)
    term = q.strip()
    if len(term) < 1:
        return []
    rows = (
        visible_messages(db, conv_id, user.id)
        .filter(
            Message.kind == "text",
            Message.deleted_at.is_(None),
            Message.body.ilike(f"%{term}%"),
        )
        .order_by(Message.id.desc())
        .limit(50)
        .all()
    )
    nicks = nickname_map(db, user.id)
    return [message_out(db, m, user.id, nicks) for m in rows]


@router.get("/conversations/{conv_id}/media")
def all_media(
    conv_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """'All media': every attachment in the chat, newest first."""
    get_membership(db, conv_id, user.id)
    rows = (
        db.query(Attachment)
        .join(Message, Message.id == Attachment.message_id)
        .filter(Message.conversation_id == conv_id, Message.deleted_at.is_(None))
        .order_by(Attachment.id.desc())
        .all()
    )
    return [
        {
            **attachment_out(a),
            "message_id": a.message_id,
            "created_at": iso(a.created_at),
        }
        for a in rows
    ]


@router.post("/conversations/{conv_id}/messages", status_code=201)
async def send(
    conv_id: int,
    body: SendIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    get_membership(db, conv_id, user.id)
    conv = db.get(Conversation, conv_id)
    check_can_send(db, conv, user.id)
    if body.client_id:
        # A retried request (e.g. after a dropped connection) returns the message
        # that was already saved instead of creating a duplicate.
        existing = (
            db.query(Message)
            .filter_by(
                conversation_id=conv_id, sender_id=user.id, client_id=body.client_id
            )
            .first()
        )
        if existing:
            return message_out(db, existing, user.id)
    text = body.body.strip()
    attachments = []
    if body.attachment_ids:
        attachments = (
            db.query(Attachment)
            .filter(
                Attachment.id.in_(body.attachment_ids),
                Attachment.uploader_id == user.id,
                Attachment.message_id.is_(None),
            )
            .all()
        )
    sticker = body.sticker if body.sticker and STICKER_RE.match(body.sticker) else None
    shared = None
    if body.shared_user_id:
        shared = db.get(User, body.shared_user_id)
        if not shared or shared.deleted_at:
            raise HTTPException(status_code=404, detail="Contact not found")
    gif = body.gif
    if gif:
        host = urlparse(gif.url).hostname or ""
        # Only media from GIPHY's own CDN, so a message can't embed arbitrary URLs.
        if not gif.url.startswith("https://") or not (
            host == "giphy.com" or host.endswith(".giphy.com")
        ):
            raise HTTPException(status_code=422, detail="Unsupported GIF")
    if not text and not attachments and not sticker and not shared and not gif:
        raise HTTPException(status_code=422, detail="Message is empty")
    view_once = (
        body.view_once
        and bool(attachments)
        and all(a.mime_type.startswith(("image/", "video/")) for a in attachments)
    )
    if body.reply_to_id:
        parent = db.get(Message, body.reply_to_id)
        if not parent or parent.conversation_id != conv_id:
            raise HTTPException(status_code=422, detail="Can't reply to that message")
    msg = create_message(
        db, conv, user.id, text, reply_to_id=body.reply_to_id, client_id=body.client_id
    )
    for a in attachments:
        a.message_id = msg.id
    msg.sticker = sticker
    if body.story_reply_id:
        story = db.get(Story, body.story_reply_id)
        if (
            story
            and conv.type == "direct"
            and any(m.user_id == story.user_id for m in conv.members)
        ):
            msg.story_reply_id = story.id
    if gif:
        msg.gif_url, msg.gif_width, msg.gif_height = gif.url, gif.width, gif.height
    msg.shared_user_id = shared.id if shared else None
    msg.view_once = view_once
    lp = body.link_preview
    # Only keep a preview for a link that is really in the message.
    if lp and lp.url in text and lp.url.startswith(("http://", "https://")):
        msg.link_url, msg.link_title = lp.url, lp.title
        msg.link_description, msg.link_image = lp.description, lp.image
    db.commit()
    db.refresh(msg)
    await broadcast_message(db, msg)
    return message_out(db, msg, user.id)


@router.patch("/messages/{msg_id}")
async def edit(
    msg_id: int,
    body: EditIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    msg = own_message(db, msg_id, user)
    if msg.deleted_at:
        raise HTTPException(status_code=400, detail="This message was deleted")
    msg.body = body.body.strip()
    msg.edited_at = utcnow()
    if msg.link_url and msg.link_url not in msg.body:
        msg.link_url = msg.link_title = msg.link_description = msg.link_image = None
    db.commit()
    await broadcast_message(db, msg, "message:updated")
    return message_out(db, msg, user.id)


@router.delete("/messages/{msg_id}")
async def delete(
    msg_id: int,
    scope: str = "everyone",
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """scope=me hides the message only for the caller; scope=everyone (sender only) deletes it for all."""
    if scope == "me":
        msg = visible_message(db, msg_id, user)
        if not db.get(MessageHide, (msg.id, user.id)):
            db.add(MessageHide(message_id=msg.id, user_id=user.id))
            db.commit()
        return {"ok": True}
    msg = own_message(db, msg_id, user)
    msg.deleted_at = utcnow()
    msg.pinned_at = None
    db.query(Reaction).filter(Reaction.message_id == msg.id).delete()
    db.commit()
    db.refresh(msg)
    await broadcast_message(db, msg, "message:updated")
    return {"ok": True}


@router.put("/messages/{msg_id}/reaction")
async def react(
    msg_id: int,
    body: ReactionIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    msg = visible_message(db, msg_id, user)
    if msg.deleted_at or msg.kind != "text":
        raise HTTPException(status_code=400, detail="Can't react to this message")
    r = db.get(Reaction, (msg.id, user.id))
    if r:
        r.emoji, r.created_at = body.emoji, utcnow()
    else:
        db.add(Reaction(message_id=msg.id, user_id=user.id, emoji=body.emoji))
    db.commit()
    db.refresh(msg)
    await broadcast_message(db, msg, "message:updated")
    return {"ok": True}


@router.delete("/messages/{msg_id}/reaction")
async def unreact(
    msg_id: int, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    msg = visible_message(db, msg_id, user)
    db.query(Reaction).filter(
        Reaction.message_id == msg_id, Reaction.user_id == user.id
    ).delete()
    db.commit()
    db.refresh(msg)
    await broadcast_message(db, msg, "message:updated")
    return {"ok": True}


@router.put("/messages/{msg_id}/pin")
async def pin(
    msg_id: int, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    msg = visible_message(db, msg_id, user)
    conv = db.get(Conversation, msg.conversation_id)
    if msg.deleted_at or msg.kind != "text":
        raise HTTPException(status_code=400, detail="Can't pin this message")
    if conv.type == "group":
        from ..services import require_perm

        require_perm(db, conv, user.id, "edit_info", "Only admins can pin messages")
    msg.pinned_at = utcnow()
    db.commit()
    await system_message(db, conv, "{actor} pinned a message.", actor_id=user.id)
    await broadcast_message(db, msg, "message:updated")
    await broadcast_conversation(db, conv)
    return {"ok": True}


@router.delete("/messages/{msg_id}/pin")
async def unpin(
    msg_id: int, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    msg = visible_message(db, msg_id, user)
    conv = db.get(Conversation, msg.conversation_id)
    msg.pinned_at = None
    db.commit()
    await system_message(db, conv, "{actor} unpinned a message.", actor_id=user.id)
    await broadcast_message(db, msg, "message:updated")
    await broadcast_conversation(db, conv)
    return {"ok": True}


@router.post("/messages/{msg_id}/forward")
async def forward(
    msg_id: int,
    body: ForwardIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Copy a message (text and attachments) into up to 5 chats, marked 'Forwarded'."""
    src = visible_message(db, msg_id, user)
    if src.deleted_at or src.kind != "text":
        raise HTTPException(status_code=400, detail="Can't forward this message")
    sent = []
    for cid in body.conversation_ids:
        get_membership(db, cid, user.id)
        conv = db.get(Conversation, cid)
        check_can_send(db, conv, user.id)
        msg = create_message(db, conv, user.id, src.body)
        msg.forwarded = True
        for a in src.attachments:
            db.add(
                Attachment(
                    message_id=msg.id,
                    uploader_id=user.id,
                    file_name=a.file_name,
                    mime_type=a.mime_type,
                    size=a.size,
                    storage_path=a.storage_path,
                )
            )
        sent.append(msg)
        if body.note.strip():  # optional message typed in the forward dialog
            sent.append(create_message(db, conv, user.id, body.note.strip()))
        db.commit()
    for msg in sent:
        db.refresh(msg)
        await broadcast_message(db, msg)
    return {"ok": True, "count": len(body.conversation_ids)}


@router.get("/messages/{msg_id}/info")
def info(
    msg_id: int, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    """Message details: per-recipient delivery and read times (sender only sees receipts)."""
    msg = visible_message(db, msg_id, user)
    nicks = nickname_map(db, user.id)
    out = {"message": message_out(db, msg, user.id, nicks), "recipients": []}
    if msg.sender_id == user.id:
        for r in (
            db.query(MessageReceipt).filter(MessageReceipt.message_id == msg.id).all()
        ):
            u = db.get(User, r.user_id)
            out["recipients"].append(
                {
                    "user": user_out(u, nicks.get(u.id)),
                    "status": "read"
                    if r.read_at
                    else "delivered"
                    if r.delivered_at
                    else "sent",
                    "delivered_at": iso(r.delivered_at),
                    "read_at": iso(r.read_at),
                }
            )
    return out


@router.post("/conversations/{conv_id}/read")
async def read(
    conv_id: int,
    body: ReadIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    await mark_read(db, conv_id, user.id, body.up_to_message_id)
    return {"ok": True}
