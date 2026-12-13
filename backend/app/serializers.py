"""Turn ORM rows into the JSON shapes the frontend uses.

Many fields depend on *who is looking* (a direct chat's name is the other
person's name; message status is only shown to its sender; "delete for me"
hides a message for one user only), so most functions take the viewer's id.
"""

import re
from datetime import datetime

from sqlalchemy.orm import Session as DBSession

from .models import (
    Block,
    Contact,
    Conversation,
    ConversationMember,
    Message,
    MessageHide,
    MessageReceipt,
    User,
    JoinRequest,
    ViewOnceOpen,
    utcnow,
)
from .realtime import manager


def iso(dt: datetime | None) -> str | None:
    return dt.isoformat() + "Z" if dt else None


def user_out(u: User, nickname: str | None = None, show_phone: bool = False) -> dict:
    """A user as other people see them.

    The phone number is only included when the user shares it with everyone,
    or the caller says the viewer already has it (e.g. their own contact list).
    """
    deleted = u.deleted_at is not None
    return {
        "id": u.id,
        "phone": u.phone
        if (show_phone or u.phone_sharing == "everyone") and not deleted
        else None,
        "deleted": deleted,
        "username": u.username,
        "display_name": "Deleted account" if deleted else (nickname or u.display_name),
        "profile_name": u.display_name,
        "nickname": nickname,
        "about": u.about,
        "avatar_color": u.avatar_color,
        "avatar_url": u.avatar_url,
        "online": manager.is_online(u.id),
        "last_seen_at": iso(u.last_seen_at),
    }


def me_out(u: User) -> dict:
    """The logged-in user's own profile, including private settings."""
    return {
        **user_out(u, show_phone=True),
        "default_disappearing_seconds": u.default_disappearing_seconds,
        "phone_sharing": u.phone_sharing,
        "discoverable_by_phone": u.discoverable_by_phone,
        "keep_muted_archived": u.keep_muted_archived,
        "has_pin": bool(u.pin_hash),
    }


def nickname_map(db: DBSession, viewer_id: int) -> dict[int, str]:
    rows = (
        db.query(Contact)
        .filter(Contact.owner_id == viewer_id, Contact.nickname.isnot(None))
        .all()
    )
    return {c.contact_user_id: c.nickname for c in rows}


def hidden_ids(db: DBSession, viewer_id: int, conv_id: int | None = None) -> set[int]:
    q = db.query(MessageHide.message_id).filter(MessageHide.user_id == viewer_id)
    if conv_id is not None:
        q = q.join(Message, Message.id == MessageHide.message_id).filter(
            Message.conversation_id == conv_id
        )
    return {r[0] for r in q.all()}


def message_status(db: DBSession, m: Message) -> str:
    """Sender-side status: sent -> delivered (all got it) -> read (all read it)."""
    receipts = db.query(MessageReceipt).filter(MessageReceipt.message_id == m.id).all()
    if not receipts:
        return "sent"
    if all(r.read_at for r in receipts):
        return "read"
    if all(r.delivered_at for r in receipts):
        return "delivered"
    return "sent"


def attachment_out(a) -> dict:
    return {
        "id": a.id,
        "file_name": a.file_name,
        "mime_type": a.mime_type,
        "size": a.size,
        "url": f"/api/attachments/{a.id}",
    }


def story_reply_out(m) -> dict:
    """Small preview of the story a message replies to (the story may have expired)."""
    st = m.story_reply
    if not st:
        return {"expired": True}
    return {
        "expired": False,
        "author_id": st.user_id,
        "kind": st.kind,
        "text": st.text,
        "background": st.background,
        "attachment": attachment_out(st.attachment) if st.attachment else None,
    }


def poll_out(poll, viewer_id: int) -> dict:
    voters = {v.user_id for o in poll.options for v in o.votes}
    return {
        "id": poll.id,
        "question": poll.question,
        "allow_multiple": poll.allow_multiple,
        "ended": poll.ended_at is not None,
        "total_voters": len(voters),
        "options": [
            {
                "id": o.id,
                "text": o.text,
                "votes": len(o.votes),
                "voter_ids": [v.user_id for v in o.votes],
                "mine": any(v.user_id == viewer_id for v in o.votes),
            }
            for o in poll.options
        ],
    }


_TOKEN = re.compile(r"\{(actor|user:(\d+))\}")


def format_system(db: DBSession, m: Message, viewer_id: int, nicks: dict) -> str:
    """Fill a system template with names as this viewer should see them."""

    def name_of(uid: int | None, capital: bool) -> str:
        if uid == viewer_id:
            return "You" if capital else "you"
        u = db.get(User, uid) if uid else None
        return nicks.get(uid) or (u.display_name if u else "Someone")

    def repl(match: re.Match) -> str:
        at_start = match.start() == 0
        if match.group(1) == "actor":
            return name_of(m.sender_id, at_start)
        return name_of(int(match.group(2)), at_start)

    return _TOKEN.sub(repl, m.body)


def message_out(
    db: DBSession, m: Message, viewer_id: int, nicks: dict | None = None
) -> dict:
    nicks = nicks or {}
    if m.kind == "system":
        return {
            "id": m.id,
            "conversation_id": m.conversation_id,
            "client_id": None,
            "kind": "system",
            "sender": None,
            "body": format_system(db, m, viewer_id, nicks),
            "deleted": False,
            "forwarded": False,
            "reply_to": None,
            "attachments": [],
            "reactions": [],
            "created_at": iso(m.created_at),
            "edited_at": None,
            "expires_at": None,
            "pinned_at": None,
            "status": None,
            "link_preview": None,
            "sticker": None,
            "gif": None,
            "story_reply": None,
            "shared_contact": None,
            "view_once": None,
            "poll": None,
        }
    deleted = m.deleted_at is not None
    sender = m.sender
    # View-once: the sender never sees it again; each recipient can open it once.
    opened = False
    hide_media = False
    if m.view_once:
        opens = {o.user_id for o in db.query(ViewOnceOpen).filter_by(message_id=m.id)}
        if m.sender_id == viewer_id:
            hide_media = True
            others = [r.user_id for r in m.receipts]
            opened = bool(others) and all(u in opens for u in others)
        else:
            opened = viewer_id in opens
            hide_media = opened
    reply = None
    if m.reply_to and not deleted:
        r = m.reply_to
        reply = {
            "id": r.id,
            "sender_id": r.sender_id,
            "sender_name": nicks.get(r.sender_id)
            or (r.sender.display_name if r.sender else "Unknown"),
            "body": "" if r.deleted_at else r.body,
            "deleted": r.deleted_at is not None,
            "attachment": attachment_out(r.attachments[0])
            if r.attachments and not r.deleted_at
            else None,
        }
    return {
        "id": m.id,
        "conversation_id": m.conversation_id,
        "client_id": m.client_id,
        "kind": m.kind,
        "sender": user_out(sender, nicks.get(sender.id)) if sender else None,
        "body": "" if deleted else m.body,
        "link_preview": {
            "url": m.link_url,
            "title": m.link_title,
            "description": m.link_description,
            "image": m.link_image,
        }
        if m.link_url and not deleted
        else None,
        "deleted": deleted,
        "forwarded": m.forwarded,
        "reply_to": reply,
        "attachments": []
        if deleted or hide_media
        else [attachment_out(a) for a in m.attachments],
        "sticker": None if deleted else m.sticker,
        "story_reply": story_reply_out(m) if m.story_reply_id and not deleted else None,
        "gif": {"url": m.gif_url, "width": m.gif_width, "height": m.gif_height}
        if m.gif_url and not deleted
        else None,
        "shared_contact": user_out(m.shared_user, nicks.get(m.shared_user_id))
        if m.shared_user and not deleted
        else None,
        "view_once": {"opened": opened} if m.view_once and not deleted else None,
        "poll": poll_out(m.poll, viewer_id) if m.poll and not deleted else None,
        "reactions": []
        if deleted
        else [{"emoji": r.emoji, "user_id": r.user_id} for r in m.reactions],
        "created_at": iso(m.created_at),
        "edited_at": iso(m.edited_at),
        "expires_at": iso(m.expires_at),
        "pinned_at": iso(m.pinned_at) if not deleted else None,
        "status": message_status(db, m)
        if m.sender_id == viewer_id and m.kind == "text"
        else None,
    }


def unread_count(db: DBSession, conv_id: int, me: ConversationMember) -> int:
    return (
        db.query(Message)
        .filter(
            Message.conversation_id == conv_id,
            Message.id > me.last_read_message_id,
            Message.sender_id != me.user_id,
            Message.kind == "text",
            Message.deleted_at.is_(None),
        )
        .count()
    )


def is_muted(me: ConversationMember | None) -> bool:
    return bool(me and me.muted_until and me.muted_until > utcnow())


def conversation_out(db: DBSession, c: Conversation, viewer_id: int) -> dict:
    nicks = nickname_map(db, viewer_id)
    members = list(c.members)
    me = next((m for m in members if m.user_id == viewer_id), None)
    other = None
    blocked = False
    if c.type == "direct":
        other_m = next((m for m in members if m.user_id != viewer_id), None)
        if other_m:
            other = user_out(other_m.user, nicks.get(other_m.user_id))
            blocked = (
                db.query(Block)
                .filter(
                    Block.blocker_id == viewer_id, Block.blocked_id == other_m.user_id
                )
                .first()
                is not None
            )

    hidden = hidden_ids(db, viewer_id, c.id)
    q = db.query(Message).filter(Message.conversation_id == c.id)
    if hidden:
        q = q.filter(Message.id.notin_(hidden))
    last = q.order_by(Message.id.desc()).first()

    if c.type == "group":
        name = c.name
    elif c.type == "note":
        name = "Note to Self"
    else:
        name = other["display_name"] if other else "Unknown contact"

    pinned = (
        db.query(Message)
        .filter(
            Message.conversation_id == c.id,
            Message.pinned_at.isnot(None),
            Message.deleted_at.is_(None),
        )
        .order_by(Message.pinned_at.desc())
        .first()
    )
    return {
        "id": c.id,
        "type": c.type,
        "name": name,
        "description": c.description,
        "avatar_color": other["avatar_color"] if other else c.avatar_color,
        "avatar_url": other["avatar_url"] if other else c.avatar_url,
        "other_user": other,
        "members": [
            {**user_out(m.user, nicks.get(m.user_id)), "role": m.role} for m in members
        ],
        "my_role": me.role if me else None,
        "muted": is_muted(me),
        "muted_until": iso(me.muted_until) if me and is_muted(me) else None,
        "pinned": me.pinned if me else False,
        "archived": me.archived if me else False,
        "marked_unread": me.marked_unread if me else False,
        "blocked": blocked,
        "permissions": {
            "add_members": c.perm_add_members,
            "edit_info": c.perm_edit_info,
            "send_messages": c.perm_send_messages,
        },
        "ended": c.ended_at is not None,
        # Group link details are for admins only (the token is the secret).
        "group_link": {
            "enabled": c.invite_token is not None,
            "token": c.invite_token,
            "requires_approval": c.invite_requires_approval,
            "requests": [
                user_out(r.user, nicks.get(r.user_id))
                for r in db.query(JoinRequest)
                .filter_by(conversation_id=c.id)
                .order_by(JoinRequest.created_at)
            ],
        }
        if c.type == "group" and me and me.role == "admin"
        else None,
        "disappearing_seconds": c.disappearing_seconds,
        "unread_count": unread_count(db, c.id, me) if me else 0,
        "last_read_message_id": me.last_read_message_id if me else 0,
        "last_message": message_out(db, last, viewer_id, nicks) if last else None,
        "pinned_message": message_out(db, pinned, viewer_id, nicks)
        if pinned and pinned.id not in hidden
        else None,
        "groups_in_common": groups_in_common(db, viewer_id, other["id"])
        if other
        else [],
        "last_activity_at": iso(c.last_activity_at),
        "created_at": iso(c.created_at),
    }


def groups_in_common(db: DBSession, a: int, b: int) -> list[dict]:
    """Groups both users belong to (shown in a 1:1 chat's header card and settings)."""
    a_groups = {
        r[0]
        for r in db.query(ConversationMember.conversation_id)
        .join(Conversation)
        .filter(ConversationMember.user_id == a, Conversation.type == "group")
    }
    rows = (
        db.query(Conversation)
        .join(ConversationMember)
        .filter(ConversationMember.user_id == b, Conversation.id.in_(a_groups))
        .all()
    )
    return [
        {
            "id": g.id,
            "name": g.name,
            "avatar_color": g.avatar_color,
            "avatar_url": g.avatar_url,
        }
        for g in rows
    ]
