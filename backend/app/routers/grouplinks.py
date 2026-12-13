"""Group links, as in Signal: Group settings > Group link.

An admin turns the link on (a random token goes in the URL), can require admin
approval, copy/share it, show it as a QR code, or reset it (old links stop working).
Anyone signed in who opens /join/<token> sees the group and can join, or ask to join
when approval is required; admins then approve or deny the request.
"""

import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session as DBSession

from ..auth import get_current_user
from ..db import get_db
from ..models import Conversation, ConversationMember, JoinRequest, User
from ..serializers import conversation_out
from ..services import broadcast_conversation, require_admin, system_message

router = APIRouter(prefix="/api", tags=["group links"])


class LinkIn(BaseModel):
    enabled: bool | None = None
    requires_approval: bool | None = None


def _group(db: DBSession, conv_id: int) -> Conversation:
    conv = db.get(Conversation, conv_id)
    if not conv or conv.type != "group":
        raise HTTPException(status_code=404, detail="Group not found")
    return conv


@router.put("/conversations/{conv_id}/link")
async def set_link(
    conv_id: int,
    body: LinkIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    conv = _group(db, conv_id)
    require_admin(db, conv, user.id)
    if body.enabled is True and not conv.invite_token:
        conv.invite_token = secrets.token_urlsafe(12)
    elif body.enabled is False:
        conv.invite_token = None
    if body.requires_approval is not None:
        conv.invite_requires_approval = body.requires_approval
    db.commit()
    await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)


@router.post("/conversations/{conv_id}/link/reset")
async def reset_link(
    conv_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    conv = _group(db, conv_id)
    require_admin(db, conv, user.id)
    conv.invite_token = secrets.token_urlsafe(12)
    db.commit()
    await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)


def _by_token(db: DBSession, token: str) -> Conversation:
    conv = db.query(Conversation).filter(Conversation.invite_token == token).first()
    if not conv or conv.ended_at:
        raise HTTPException(
            status_code=404, detail="This group link is no longer valid"
        )
    return conv


@router.get("/join/{token}")
def preview(
    token: str, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    """What the "Join group?" sheet shows before joining."""
    conv = _by_token(db, token)
    member = any(m.user_id == user.id for m in conv.members)
    pending = db.get(JoinRequest, (conv.id, user.id)) is not None
    return {
        "conversation_id": conv.id,
        "name": conv.name,
        "description": conv.description,
        "avatar_color": conv.avatar_color,
        "avatar_url": conv.avatar_url,
        "member_count": len(conv.members),
        "requires_approval": conv.invite_requires_approval,
        "is_member": member,
        "pending": pending,
    }


@router.post("/join/{token}")
async def join(
    token: str, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    conv = _by_token(db, token)
    if any(m.user_id == user.id for m in conv.members):
        return {"status": "member", "conversation_id": conv.id}
    if conv.invite_requires_approval:
        if not db.get(JoinRequest, (conv.id, user.id)):
            db.add(JoinRequest(conversation_id=conv.id, user_id=user.id))
            db.commit()
        await broadcast_conversation(db, conv)  # admins see the new request
        return {"status": "requested", "conversation_id": conv.id}
    db.add(ConversationMember(conversation_id=conv.id, user_id=user.id, role="member"))
    db.commit()
    db.refresh(conv)
    await system_message(
        db, conv, "{actor} joined the group via the group link.", actor_id=user.id
    )
    await broadcast_conversation(db, conv)
    return {"status": "joined", "conversation_id": conv.id}


@router.delete("/join/{token}")
async def cancel_request(
    token: str, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    conv = _by_token(db, token)
    db.query(JoinRequest).filter_by(conversation_id=conv.id, user_id=user.id).delete()
    db.commit()
    await broadcast_conversation(db, conv)
    return {"ok": True}


@router.post("/conversations/{conv_id}/requests/{user_id}/{decision}")
async def decide(
    conv_id: int,
    user_id: int,
    decision: str,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    if decision not in ("approve", "deny"):
        raise HTTPException(status_code=404, detail="Unknown action")
    conv = _group(db, conv_id)
    require_admin(db, conv, user.id)
    req = db.get(JoinRequest, (conv.id, user_id))
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    db.delete(req)
    if decision == "approve":
        db.add(
            ConversationMember(conversation_id=conv.id, user_id=user_id, role="member")
        )
        db.commit()
        db.refresh(conv)
        await system_message(
            db,
            conv,
            "{actor} approved a request to join the group from {user:%d}." % user_id,
            actor_id=user.id,
        )
        await broadcast_conversation(db, conv)
    else:
        db.commit()
        await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)
