"""Shared business logic used by several routers."""

from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy.orm import Session as DBSession

from .models import (
    Block,
    Conversation,
    ConversationMember,
    Message,
    MessageReceipt,
    User,
    utcnow,
)
from .realtime import manager
from .serializers import message_out, conversation_out, is_muted


def get_membership(db: DBSession, conv_id: int, user_id: int) -> ConversationMember:
    m = (
        db.query(ConversationMember)
        .filter(
            ConversationMember.conversation_id == conv_id,
            ConversationMember.user_id == user_id,
        )
        .first()
    )
    if not m:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return m


def require_admin(db: DBSession, conv: Conversation, user_id: int) -> None:
    me = get_membership(db, conv.id, user_id)
    if conv.type != "group" or me.role != "admin":
        raise HTTPException(status_code=403, detail="Only group admins can do that")


def can(conv: Conversation, me: ConversationMember, perm: str) -> bool:
    """Check a group permission ('add_members' | 'edit_info' | 'send_messages')."""
    if conv.type != "group":
        return True
    setting = getattr(conv, f"perm_{perm}")
    return setting == "all" or me.role == "admin"


def require_perm(
    db: DBSession, conv: Conversation, user_id: int, perm: str, message: str
) -> ConversationMember:
    me = get_membership(db, conv.id, user_id)
    if not can(conv, me, perm):
        raise HTTPException(status_code=403, detail=message)
    return me


def check_can_send(db: DBSession, conv: Conversation, sender_id: int) -> None:
    """Rules applied before any user message is stored."""
    me = get_membership(db, conv.id, sender_id)
    if conv.ended_at:
        raise HTTPException(status_code=403, detail="This group has ended")
    if not can(conv, me, "send_messages"):
        raise HTTPException(status_code=403, detail="Only admins can send messages")
    if conv.type == "direct":
        other = next((m.user_id for m in conv.members if m.user_id != sender_id), None)
        other_user = db.get(User, other) if other else None
        if other_user and other_user.deleted_at:
            raise HTTPException(
                status_code=403, detail="This person is no longer using Signal"
            )
        if (
            db.query(Block)
            .filter(Block.blocker_id == sender_id, Block.blocked_id == other)
            .first()
        ):
            raise HTTPException(
                status_code=403, detail="Unblock this person to send a message"
            )


def is_blocked_by(db: DBSession, recipient_id: int, sender_id: int | None) -> bool:
    if not sender_id:
        return False
    return (
        db.query(Block)
        .filter(Block.blocker_id == recipient_id, Block.blocked_id == sender_id)
        .first()
        is not None
    )


def member_ids(db: DBSession, conv_id: int) -> list[int]:
    return [
        r[0]
        for r in db.query(ConversationMember.user_id)
        .filter(ConversationMember.conversation_id == conv_id)
        .all()
    ]


def create_message(
    db: DBSession,
    conv: Conversation,
    sender_id: int | None,
    body: str,
    kind: str = "text",
    reply_to_id: int | None = None,
    client_id: str | None = None,
) -> Message:
    """Insert a message, plus an empty receipt row for every other member."""
    now = utcnow()
    msg = Message(
        conversation_id=conv.id,
        sender_id=sender_id,
        body=body,
        kind=kind,
        reply_to_id=reply_to_id,
        client_id=client_id,
        created_at=now,
        expires_at=(now + timedelta(seconds=conv.disappearing_seconds))
        if conv.disappearing_seconds and kind == "text"
        else None,
    )
    db.add(msg)
    db.flush()
    if kind == "text":
        # A new message brings an archived chat back to the list, unless the
        # chat is muted and that person turned on "Keep muted chats archived".
        for m in conv.members:
            if m.user_id != sender_id and m.archived:
                if not (is_muted(m) and m.user.keep_muted_archived):
                    m.archived = False
        for uid in member_ids(db, conv.id):
            # A person who blocked the sender never receives it (so no receipt).
            if uid != sender_id and not (
                conv.type == "direct" and is_blocked_by(db, uid, sender_id)
            ):
                db.add(MessageReceipt(message_id=msg.id, user_id=uid))
    conv.last_activity_at = now
    if sender_id:
        # Sending a message means you have read everything before it.
        me = get_membership(db, conv.id, sender_id)
        me.last_read_message_id = msg.id
        me.archived = False
        me.marked_unread = False
    return msg


async def broadcast_message(
    db: DBSession, msg: Message, event: str = "message:new"
) -> None:
    """Send a message to each member, serialized from *their* point of view."""
    conv = db.get(Conversation, msg.conversation_id)
    for uid in member_ids(db, msg.conversation_id):
        if (
            conv.type == "direct"
            and msg.kind == "text"
            and uid != msg.sender_id
            and is_blocked_by(db, uid, msg.sender_id)
        ):
            continue
        await manager.send_to_users(
            [uid], {"type": event, "message": message_out(db, msg, uid)}
        )


async def broadcast_conversation(
    db: DBSession, conv: Conversation, extra_user_ids=()
) -> None:
    """Push the updated conversation (name, members, settings) to every member."""
    db.refresh(conv)
    for uid in set(member_ids(db, conv.id)):
        await manager.send_to_users(
            [uid],
            {
                "type": "conversation:updated",
                "conversation": conversation_out(db, conv, uid),
            },
        )
    for uid in extra_user_ids:  # e.g. a member who was just removed
        await manager.send_to_users(
            [uid], {"type": "conversation:removed", "conversation_id": conv.id}
        )


async def system_message(
    db: DBSession, conv: Conversation, template: str, actor_id: int | None = None
) -> None:
    """Store a notice like "{actor} added {user:7}." — names are filled in per viewer
    ("You added Diya." for the actor, "Aarav added you." for Diya)."""
    msg = create_message(db, conv, actor_id, template, kind="system")
    db.commit()
    await broadcast_message(db, msg)


async def broadcast_status(db: DBSession, message_ids: list[int]) -> None:
    """Tell senders that their messages' delivered/read status changed."""
    from .serializers import message_status

    for mid in set(message_ids):
        m = db.get(Message, mid)
        if m and m.sender_id:
            await manager.send_to_users(
                [m.sender_id],
                {
                    "type": "message:status",
                    "conversation_id": m.conversation_id,
                    "message_id": m.id,
                    "status": message_status(db, m),
                },
            )


async def mark_delivered(
    db: DBSession, user_id: int, message_ids: list[int] | None = None
) -> None:
    """Mark messages as delivered to `user_id` (all pending ones if ids is None)."""
    q = db.query(MessageReceipt).filter(
        MessageReceipt.user_id == user_id, MessageReceipt.delivered_at.is_(None)
    )
    if message_ids is not None:
        q = q.filter(MessageReceipt.message_id.in_(message_ids))
    rows = q.all()
    if not rows:
        return
    now = utcnow()
    for r in rows:
        r.delivered_at = now
    db.commit()
    await broadcast_status(db, [r.message_id for r in rows])


async def mark_read(db: DBSession, conv_id: int, user_id: int, up_to_id: int) -> None:
    me = get_membership(db, conv_id, user_id)
    if up_to_id > me.last_read_message_id:
        me.last_read_message_id = up_to_id
    me.marked_unread = False
    now = utcnow()
    rows = (
        db.query(MessageReceipt)
        .join(Message, Message.id == MessageReceipt.message_id)
        .filter(
            Message.conversation_id == conv_id,
            Message.id <= up_to_id,
            MessageReceipt.user_id == user_id,
            MessageReceipt.read_at.is_(None),
        )
        .all()
    )
    for r in rows:
        r.read_at = now
        r.delivered_at = r.delivered_at or now
    db.commit()
    await manager.send_to_users(
        [user_id],
        {
            "type": "conversation:read",
            "conversation_id": conv_id,
            "last_read_message_id": me.last_read_message_id,
        },
    )
    await broadcast_status(db, [r.message_id for r in rows])


def hidden_blocks(db: DBSession, user_id: int) -> set[int]:
    """Users I blocked or who blocked me (their stories are hidden both ways)."""
    rows = db.query(Block).filter(
        (Block.blocker_id == user_id) | (Block.blocked_id == user_id)
    )
    return {b.blocked_id if b.blocker_id == user_id else b.blocker_id for b in rows}
