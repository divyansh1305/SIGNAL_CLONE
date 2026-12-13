"""SQLAlchemy ORM models — the database schema.

Tables
------
users                 people who registered (phone number is the identity)
sessions              login tokens (one row per logged-in device/browser)
contacts              a user's saved contacts (owner -> contact user)
conversations         a chat; type is 'direct' (1:1) or 'group'
conversation_members  who is in a chat, their role, and how far they have read
messages              every message; may reply to another message
message_receipts      per-recipient delivery/read status of a message
message_hides         "delete for me": messages a user removed from their own view
reactions             one emoji reaction per user per message
attachments           uploaded files linked to a message
blocks                users a user has blocked
"""

from datetime import datetime, timezone

from sqlalchemy import (
    String,
    Integer,
    Text,
    DateTime,
    ForeignKey,
    UniqueConstraint,
    Index,
    Boolean,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    phone: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    username: Mapped[str | None] = mapped_column(String(32), unique=True, nullable=True)
    display_name: Mapped[str] = mapped_column(String(64), default="")
    about: Mapped[str] = mapped_column(String(140), default="")
    avatar_color: Mapped[str] = mapped_column(String(16), default="A110")
    avatar_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # Privacy > "Default timer for new chats" (seconds, 0 = off)
    default_disappearing_seconds: Mapped[int] = mapped_column(Integer, default=0)
    # Privacy > Phone number: who can see it ('everyone' | 'nobody') and whether
    # people who have the number can find you with it.
    phone_sharing: Mapped[str] = mapped_column(String(10), default="everyone")
    discoverable_by_phone: Mapped[bool] = mapped_column(Boolean, default=True)
    # Chats > "Keep muted chats archived"
    keep_muted_archived: Mapped[bool] = mapped_column(Boolean, default=False)
    # Signal PIN, stored only as a salted PBKDF2 hash ("salt$hash", hex).
    pin_hash: Mapped[str | None] = mapped_column(String(200), nullable=True)
    # Set when the account is deleted; the row stays so old messages keep a sender.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Session(Base):
    __tablename__ = "sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    # Shown in Settings > Linked devices
    device_name: Mapped[str] = mapped_column(String(60), default="Web browser")
    last_active_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    user: Mapped[User] = relationship()


class Contact(Base):
    __tablename__ = "contacts"
    __table_args__ = (UniqueConstraint("owner_id", "contact_user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    contact_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    nickname: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    contact_user: Mapped[User] = relationship(foreign_keys=[contact_user_id])


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[int] = mapped_column(primary_key=True)
    type: Mapped[str] = mapped_column(
        String(10)
    )  # 'direct' | 'group' | 'note' (Note to Self)
    name: Mapped[str | None] = mapped_column(String(64), nullable=True)  # groups only
    description: Mapped[str] = mapped_column(String(480), default="")
    avatar_color: Mapped[str] = mapped_column(String(16), default="A100")
    avatar_url: Mapped[str | None] = mapped_column(
        String(255), nullable=True
    )  # group photo
    # Group permissions, each 'all' (all members) or 'admins' (only admins)
    perm_add_members: Mapped[str] = mapped_column(String(8), default="all")
    perm_edit_info: Mapped[str] = mapped_column(String(8), default="all")
    perm_send_messages: Mapped[str] = mapped_column(String(8), default="all")
    # Set when an admin ends the group: nobody can send any more
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Group link: a secret token in the invite URL (None = link off), and whether
    # people who use it must be approved by an admin first.
    invite_token: Mapped[str | None] = mapped_column(
        String(32), unique=True, nullable=True
    )
    invite_requires_approval: Mapped[bool] = mapped_column(Boolean, default=False)
    # 0 = off; otherwise new messages expire this many seconds after sending
    disappearing_seconds: Mapped[int] = mapped_column(Integer, default=0)
    # For direct chats: "small_id:big_id" so a pair can only have one chat
    direct_key: Mapped[str | None] = mapped_column(
        String(32), unique=True, nullable=True
    )
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    # Bumped on every new message; the chat list is sorted by this
    last_activity_at: Mapped[datetime] = mapped_column(
        DateTime, default=utcnow, index=True
    )

    members: Mapped[list["ConversationMember"]] = relationship(
        back_populates="conversation", cascade="all, delete-orphan"
    )


class ConversationMember(Base):
    __tablename__ = "conversation_members"
    __table_args__ = (UniqueConstraint("conversation_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(
        String(10), default="member"
    )  # 'admin' | 'member'
    joined_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    # Highest message id this member has read; unread = messages after it
    last_read_message_id: Mapped[int] = mapped_column(Integer, default=0)
    # Muted until this time; a far-future date means "always"
    muted_until: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    marked_unread: Mapped[bool] = mapped_column(
        Boolean, default=False
    )  # "Mark as unread"

    conversation: Mapped[Conversation] = relationship(back_populates="members")
    user: Mapped[User] = relationship()


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (Index("ix_messages_conv_id", "conversation_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE")
    )
    sender_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    # 'text' = normal message, 'system' = "Alice added Bob" style notices
    kind: Mapped[str] = mapped_column(String(10), default="text")
    body: Mapped[str] = mapped_column(Text, default="")
    reply_to_id: Mapped[int | None] = mapped_column(
        ForeignKey("messages.id", ondelete="SET NULL"), nullable=True
    )
    client_id: Mapped[str | None] = mapped_column(
        String(40), nullable=True
    )  # for optimistic UI
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    edited_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime, nullable=True
    )  # "deleted for everyone"
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime, nullable=True, index=True
    )
    pinned_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    forwarded: Mapped[bool] = mapped_column(Boolean, default=False)
    # Link preview card (title/description/image of the first link), made when sending.
    link_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    link_title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    link_description: Mapped[str | None] = mapped_column(String(600), nullable=True)
    link_image: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    # Sticker messages: "<pack>/<sticker>" from the app's own sticker packs.
    sticker: Mapped[str | None] = mapped_column(String(60), nullable=True)
    # Shared contact card ("Contact" in the + menu).
    shared_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # GIF from GIPHY (media URL + size), shown as a looping video.
    gif_url: Mapped[str | None] = mapped_column(String(600), nullable=True)
    gif_width: Mapped[int | None] = mapped_column(Integer, nullable=True)
    gif_height: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # A reply to someone's story (shown as a small story preview above the text).
    story_reply_id: Mapped[int | None] = mapped_column(
        ForeignKey("stories.id", ondelete="SET NULL"), nullable=True
    )
    # View-once media: each recipient can open the attachment one time.
    view_once: Mapped[bool] = mapped_column(Boolean, default=False)

    sender: Mapped[User | None] = relationship(foreign_keys=[sender_id])
    shared_user: Mapped[User | None] = relationship(foreign_keys=[shared_user_id])
    story_reply: Mapped["Story | None"] = relationship(foreign_keys=[story_reply_id])
    poll: Mapped["Poll | None"] = relationship(
        back_populates="message", cascade="all, delete-orphan", uselist=False
    )
    reply_to: Mapped["Message | None"] = relationship(remote_side=[id])
    receipts: Mapped[list["MessageReceipt"]] = relationship(
        cascade="all, delete-orphan"
    )
    reactions: Mapped[list["Reaction"]] = relationship(cascade="all, delete-orphan")
    attachments: Mapped[list["Attachment"]] = relationship(back_populates="message")


class MessageReceipt(Base):
    """One row per (message, recipient). Sender never has a receipt row."""

    __tablename__ = "message_receipts"

    message_id: Mapped[int] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class MessageHide(Base):
    """'Delete for me': the message stays for everyone else."""

    __tablename__ = "message_hides"

    message_id: Mapped[int] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Block(Base):
    """blocker_id no longer receives messages from blocked_id in 1:1 chats."""

    __tablename__ = "blocks"

    blocker_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    blocked_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Reaction(Base):
    """Like Signal, each user has at most one reaction per message."""

    __tablename__ = "reactions"

    message_id: Mapped[int] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    emoji: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Attachment(Base):
    __tablename__ = "attachments"

    id: Mapped[int] = mapped_column(primary_key=True)
    # NULL until the message that carries it is sent
    message_id: Mapped[int | None] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), nullable=True, index=True
    )
    uploader_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    file_name: Mapped[str] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(100))
    size: Mapped[int] = mapped_column(Integer)
    storage_path: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    message: Mapped[Message | None] = relationship(back_populates="attachments")


class Poll(Base):
    """A poll message: question + options; votes are one row per (option, voter)."""

    __tablename__ = "polls"

    id: Mapped[int] = mapped_column(primary_key=True)
    message_id: Mapped[int] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), unique=True
    )
    question: Mapped[str] = mapped_column(String(200))
    allow_multiple: Mapped[bool] = mapped_column(Boolean, default=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    message: Mapped[Message] = relationship(back_populates="poll")
    options: Mapped[list["PollOption"]] = relationship(
        cascade="all, delete-orphan", order_by="PollOption.position"
    )


class PollOption(Base):
    __tablename__ = "poll_options"

    id: Mapped[int] = mapped_column(primary_key=True)
    poll_id: Mapped[int] = mapped_column(
        ForeignKey("polls.id", ondelete="CASCADE"), index=True
    )
    position: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(String(100))

    votes: Mapped[list["PollVote"]] = relationship(cascade="all, delete-orphan")


class PollVote(Base):
    __tablename__ = "poll_votes"

    option_id: Mapped[int] = mapped_column(
        ForeignKey("poll_options.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class ViewOnceOpen(Base):
    """Records that a recipient opened a view-once message (so it can't be opened again)."""

    __tablename__ = "view_once_opens"

    message_id: Mapped[int] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    opened_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    # Short-lived token that lets this one opening download the file.
    token: Mapped[str] = mapped_column(String(40), default="")


class JoinRequest(Base):
    """Someone used a group link that needs admin approval."""

    __tablename__ = "group_join_requests"

    conversation_id: Mapped[int] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    user: Mapped[User] = relationship()


class Story(Base):
    """A story (text on a coloured background, or a photo) that disappears after 24 h."""

    __tablename__ = "stories"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(10))  # 'text' | 'image'
    text: Mapped[str] = mapped_column(String(700), default="")
    background: Mapped[str] = mapped_column(
        String(20), default="blue"
    )  # key of a colour preset
    # attachments -> messages -> stories -> attachments form a loop of foreign keys;
    # use_alter tells SQLAlchemy this one can be created last, so table order is well defined.
    attachment_id: Mapped[int | None] = mapped_column(
        ForeignKey(
            "attachments.id",
            ondelete="SET NULL",
            use_alter=True,
            name="fk_story_attachment",
        ),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime, index=True)

    user: Mapped[User] = relationship()
    attachment: Mapped["Attachment | None"] = relationship()
    views: Mapped[list["StoryView"]] = relationship(cascade="all, delete-orphan")


class StoryView(Base):
    __tablename__ = "story_views"

    story_id: Mapped[int] = mapped_column(
        ForeignKey("stories.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    viewed_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    user: Mapped[User] = relationship()


class DeviceLink(Base):
    """Linking a new device: the new device shows a code; a signed-in device approves it.

    `secret` is only known to the new device (it polls with it); `code` is what the
    person types or scans on the signed-in device. Both expire after 10 minutes.
    """

    __tablename__ = "device_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(12), unique=True, index=True)
    secret: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    device_name: Mapped[str] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    session_id: Mapped[int | None] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), nullable=True
    )
    claimed: Mapped[bool] = mapped_column(Boolean, default=False)
