"""Conversations: list, 1:1 chats, Note to Self, groups, permissions and members."""

import random
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from ..auth import get_current_user
from ..db import get_db
from ..models import Conversation, ConversationMember, User, utcnow
from ..serializers import conversation_out
from ..services import (
    broadcast_conversation,
    get_membership,
    require_admin,
    require_perm,
    system_message,
)
from .auth import AVATAR_COLORS

router = APIRouter(prefix="/api/conversations", tags=["conversations"])

# Signal's timer choices (seconds); "Custom time" allows any of these plus others up to 4 weeks.
MAX_TIMER = 4 * 7 * 86400
FOREVER = datetime(9999, 1, 1)


class DirectIn(BaseModel):
    user_id: int


class GroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    member_ids: list[int] = []
    description: str = ""
    avatar_url: str | None = None
    disappearing_seconds: int = 0


class ConversationPatch(BaseModel):
    # Shared group settings (permission checked)
    name: str | None = Field(default=None, max_length=64)
    description: str | None = Field(default=None, max_length=480)
    avatar_url: str | None = None
    disappearing_seconds: int | None = None
    perm_add_members: str | None = None
    perm_edit_info: str | None = None
    perm_send_messages: str | None = None
    # Personal settings (only affect the caller)
    mute_seconds: int | None = None  # 0 = unmute, -1 = always
    pinned: bool | None = None
    archived: bool | None = None
    marked_unread: bool | None = None


class MembersIn(BaseModel):
    user_ids: list[int]


class RoleIn(BaseModel):
    role: str  # 'admin' | 'member'


def format_timer(seconds: int) -> str:
    for unit, n in (
        ("week", 604800),
        ("day", 86400),
        ("hour", 3600),
        ("minute", 60),
        ("second", 1),
    ):
        if seconds >= n and seconds % n == 0:
            v = seconds // n
            return f"{v} {unit}{'s' if v != 1 else ''}"
    return f"{seconds} seconds"


def validate_timer(secs: int) -> int:
    secs = int(secs or 0)
    if secs < 0 or secs > MAX_TIMER:
        raise HTTPException(
            status_code=422, detail="Timer must be between off and 4 weeks"
        )
    return secs


@router.get("")
def list_conversations(
    user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    convs = (
        db.query(Conversation)
        .join(ConversationMember)
        .filter(ConversationMember.user_id == user.id)
        .order_by(Conversation.last_activity_at.desc())
        .all()
    )
    # Like Signal, a 1:1 chat someone else opened only shows up once it has a message.
    from ..models import Message

    def visible(c: Conversation) -> bool:
        if c.type != "direct" or c.created_by == user.id:
            return True
        return (
            db.query(Message.id).filter(Message.conversation_id == c.id).first()
            is not None
        )

    return [conversation_out(db, c, user.id) for c in convs if visible(c)]


@router.post("/direct")
async def open_direct(
    body: DirectIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Get the 1:1 chat with someone (or Note to Self with yourself), creating it the first time."""
    other = db.get(User, body.user_id)
    if not other:
        raise HTTPException(status_code=404, detail="User not found")
    key = f"{min(user.id, other.id)}:{max(user.id, other.id)}"
    conv = db.query(Conversation).filter(Conversation.direct_key == key).first()
    if not conv:
        note = other.id == user.id
        conv = Conversation(
            type="note" if note else "direct",
            direct_key=key,
            created_by=user.id,
            disappearing_seconds=0 if note else user.default_disappearing_seconds,
        )
        conv.members = [ConversationMember(user_id=user.id)] + (
            [] if note else [ConversationMember(user_id=other.id)]
        )
        db.add(conv)
        db.commit()
    return conversation_out(db, conv, user.id)


@router.post("/group", status_code=201)
async def create_group(
    body: GroupIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    ids = {i for i in body.member_ids if i != user.id and db.get(User, i)}
    conv = Conversation(
        type="group",
        name=body.name.strip(),
        description=body.description.strip(),
        avatar_color=random.choice(AVATAR_COLORS),
        avatar_url=body.avatar_url,
        disappearing_seconds=validate_timer(body.disappearing_seconds),
        created_by=user.id,
    )
    conv.members = [ConversationMember(user_id=user.id, role="admin")] + [
        ConversationMember(user_id=i) for i in ids
    ]
    db.add(conv)
    db.commit()
    await system_message(db, conv, "{actor} created the group.", actor_id=user.id)
    await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)


@router.get("/{conv_id}")
def get_conversation(
    conv_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    get_membership(db, conv_id, user.id)
    return conversation_out(db, db.get(Conversation, conv_id), user.id)


@router.patch("/{conv_id}")
async def update_conversation(
    conv_id: int,
    body: ConversationPatch,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    me = get_membership(db, conv_id, user.id)
    conv = db.get(Conversation, conv_id)
    data = body.model_dump(exclude_unset=True)

    # --- personal settings: no permission check, no broadcast to others
    if "mute_seconds" in data:
        s = data["mute_seconds"] or 0
        me.muted_until = (
            None if s == 0 else FOREVER if s < 0 else utcnow() + timedelta(seconds=s)
        )
    for field in ("pinned", "archived", "marked_unread"):
        if field in data:
            setattr(me, field, bool(data[field]))

    # --- shared settings
    notices: list[str] = []
    changed = False
    if any(k in data for k in ("name", "description", "avatar_url")):
        if conv.type != "group":
            raise HTTPException(
                status_code=400, detail="Only groups have a name and description"
            )
        require_perm(
            db, conv, user.id, "edit_info", "Only admins can edit this group's info"
        )
        new_name = (data.get("name") or "").strip()
        if new_name and new_name != conv.name:
            conv.name = new_name
            notices.append(f"{{actor}} changed the group name to “{new_name}”.")
        if (
            "description" in data
            and (data["description"] or "").strip() != conv.description
        ):
            conv.description = (data["description"] or "").strip()
            notices.append("{actor} changed the group description.")
        if "avatar_url" in data and data["avatar_url"] != conv.avatar_url:
            conv.avatar_url = data["avatar_url"]
            notices.append(
                "{actor} changed the group avatar."
                if conv.avatar_url
                else "{actor} removed the group avatar."
            )
    if "disappearing_seconds" in data:
        if conv.type == "group":
            require_perm(
                db, conv, user.id, "edit_info", "Only admins can change the timer"
            )
        secs = validate_timer(data["disappearing_seconds"])
        if secs != conv.disappearing_seconds:
            conv.disappearing_seconds = secs
            notices.append(
                f"{{actor}} set the disappearing message time to {format_timer(secs)}."
                if secs
                else "{actor} disabled disappearing messages."
            )
    for perm in ("perm_add_members", "perm_edit_info", "perm_send_messages"):
        if perm in data:
            require_admin(db, conv, user.id)
            if data[perm] not in ("all", "admins"):
                raise HTTPException(
                    status_code=422, detail="Permission must be 'all' or 'admins'"
                )
            if getattr(conv, perm) != data[perm]:
                setattr(conv, perm, data[perm])
                changed = True
                if perm == "perm_send_messages":
                    notices.append(
                        "{actor} changed group settings to only allow admins to send messages."
                        if data[perm] == "admins"
                        else "{actor} changed group settings to allow all members to send messages."
                    )
    db.commit()
    for text in notices:
        await system_message(db, conv, text, actor_id=user.id)
    if notices or changed:
        await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)


@router.post("/{conv_id}/members")
async def add_members(
    conv_id: int,
    body: MembersIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    conv = db.get(Conversation, conv_id)
    if not conv or conv.type != "group":
        raise HTTPException(status_code=404, detail="Group not found")
    require_perm(db, conv, user.id, "add_members", "Only admins can add members")
    existing = {m.user_id for m in conv.members}
    added = []
    for uid in body.user_ids:
        if uid not in existing and db.get(User, uid):
            db.add(ConversationMember(conversation_id=conv.id, user_id=uid))
            added.append(uid)
    db.commit()
    for uid in added:
        await system_message(
            db, conv, f"{{actor}} added {{user:{uid}}}.", actor_id=user.id
        )
    await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)


@router.delete("/{conv_id}/members/{member_id}")
async def remove_member(
    conv_id: int,
    member_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Admins remove others; anyone can remove themselves (leave group)."""
    conv = db.get(Conversation, conv_id)
    if not conv or conv.type != "group":
        raise HTTPException(status_code=400, detail="Not a group")
    leaving = member_id == user.id
    if not leaving:
        require_admin(db, conv, user.id)
    target = get_membership(db, conv_id, member_id)
    db.delete(target)
    db.commit()
    db.refresh(conv)
    # Never leave a group without an admin.
    if conv.members and not any(m.role == "admin" for m in conv.members):
        conv.members[0].role = "admin"
        db.commit()
    if conv.members:
        await system_message(
            db,
            conv,
            "{actor} left the group."
            if leaving
            else f"{{actor}} removed {{user:{member_id}}}.",
            actor_id=user.id,
        )
    await broadcast_conversation(db, conv, extra_user_ids=[member_id])
    return {"ok": True}


@router.patch("/{conv_id}/members/{member_id}")
async def set_role(
    conv_id: int,
    member_id: int,
    body: RoleIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    conv = db.get(Conversation, conv_id)
    require_admin(db, conv, user.id)
    if body.role not in ("admin", "member"):
        raise HTTPException(status_code=422, detail="Invalid role")
    target = get_membership(db, conv_id, member_id)
    if body.role == "member" and target.role == "admin":
        if len([m for m in conv.members if m.role == "admin"]) <= 1:
            raise HTTPException(
                status_code=400, detail="A group needs at least one admin"
            )
    target.role = body.role
    db.commit()
    await system_message(
        db,
        conv,
        f"{{actor}} made {{user:{member_id}}} an admin."
        if body.role == "admin"
        else f"{{actor}} revoked admin privileges from {{user:{member_id}}}.",
        actor_id=user.id,
    )
    await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)


@router.post("/{conv_id}/end")
async def end_group(
    conv_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Admin ends the group for everyone: history stays, nobody can send."""
    conv = db.get(Conversation, conv_id)
    require_admin(db, conv, user.id)
    conv.ended_at = utcnow()
    db.commit()
    await system_message(db, conv, "{actor} ended the group.", actor_id=user.id)
    await broadcast_conversation(db, conv)
    return conversation_out(db, conv, user.id)


@router.delete("/{conv_id}")
async def delete_chat(
    conv_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """'Delete chat': clears the history for this user only (like Signal's Delete)."""
    from ..models import Message, MessageHide

    get_membership(db, conv_id, user.id)
    ids = [
        r[0] for r in db.query(Message.id).filter(Message.conversation_id == conv_id)
    ]
    already = {
        r[0]
        for r in db.query(MessageHide.message_id).filter(MessageHide.user_id == user.id)
    }
    for mid in ids:
        if mid not in already:
            db.add(MessageHide(message_id=mid, user_id=user.id))
    me = get_membership(db, conv_id, user.id)
    me.archived = False
    db.commit()
    return {"ok": True}
