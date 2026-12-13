"""Mocked phone-number registration / login, and the user's own profile."""

import hashlib
import hmac
import random
import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Header
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from ..auth import MOCK_OTP, get_current_user, new_token
from ..db import get_db
from ..models import (
    Block,
    Contact,
    Conversation,
    ConversationMember,
    MessageHide,
    Reaction,
    Session,
    User,
    utcnow,
)
from ..realtime import manager
from ..serializers import me_out
from ..services import broadcast_conversation, system_message

router = APIRouter(prefix="/api", tags=["auth"])

AVATAR_COLORS = [
    "A100",
    "A110",
    "A120",
    "A130",
    "A140",
    "A150",
    "A160",
    "A170",
    "A180",
    "A190",
    "A200",
    "A210",
]


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"[^\d+]", "", raw)
    if not re.fullmatch(r"\+?\d{7,15}", digits):
        raise HTTPException(status_code=422, detail="Enter a valid phone number")
    return digits if digits.startswith("+") else "+" + digits


class PhoneIn(BaseModel):
    phone: str


class VerifyIn(BaseModel):
    phone: str
    code: str
    device_name: str | None = Field(default=None, max_length=60)


class ProfileIn(BaseModel):
    display_name: str | None = Field(default=None, max_length=64)
    about: str | None = Field(default=None, max_length=140)
    username: str | None = Field(default=None, max_length=32)
    avatar_color: str | None = None
    avatar_url: str | None = None
    default_disappearing_seconds: int | None = None
    phone_sharing: str | None = None
    discoverable_by_phone: bool | None = None
    keep_muted_archived: bool | None = None


class DeleteAccountIn(BaseModel):
    phone: str


class PinIn(BaseModel):
    pin: str = Field(min_length=4, max_length=64)
    alphanumeric: bool = False


def hash_pin(pin: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", pin.encode(), salt, 200_000)
    return f"{salt.hex()}${digest.hex()}"


def check_pin(pin: str, stored: str) -> bool:
    salt_hex, _ = stored.split("$", 1)
    return hmac.compare_digest(hash_pin(pin, bytes.fromhex(salt_hex)), stored)


@router.post("/auth/request-code")
def request_code(body: PhoneIn, db: DBSession = Depends(get_db)):
    phone = normalize_phone(body.phone)
    exists = db.query(User).filter(User.phone == phone).first() is not None
    # No SMS is sent: the code is fixed so the demo works for anyone.
    return {"phone": phone, "registered": exists, "dev_code": MOCK_OTP}


@router.post("/auth/verify")
def verify(body: VerifyIn, db: DBSession = Depends(get_db)):
    phone = normalize_phone(body.phone)
    if body.code.strip() != MOCK_OTP:
        raise HTTPException(status_code=400, detail="Incorrect code. Try again.")
    user = db.query(User).filter(User.phone == phone).first()
    is_new = user is None
    if is_new:
        user = User(phone=phone, avatar_color=random.choice(AVATAR_COLORS))
        db.add(user)
        db.flush()
    token = new_token()
    db.add(
        Session(
            user_id=user.id, token=token, device_name=body.device_name or "Web browser"
        )
    )
    db.commit()
    # A user with no display name still has to finish profile setup.
    return {
        "token": token,
        "user": me_out(user),
        "needs_profile": is_new or not user.display_name,
    }


@router.post("/auth/logout")
def logout(
    authorization: str | None = Header(default=None), db: DBSession = Depends(get_db)
):
    if authorization and " " in authorization:
        db.query(Session).filter(
            Session.token == authorization.split(" ", 1)[1]
        ).delete()
        db.commit()
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return me_out(user)


@router.patch("/me")
def update_me(
    body: ProfileIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    data = body.model_dump(exclude_unset=True)
    if "display_name" in data:
        name = (data["display_name"] or "").strip()
        if not name:
            raise HTTPException(status_code=422, detail="Name can't be empty")
        user.display_name = name
    if "about" in data:
        user.about = (data["about"] or "").strip()
    if "avatar_color" in data and data["avatar_color"] in AVATAR_COLORS:
        user.avatar_color = data["avatar_color"]
    if "avatar_url" in data:
        user.avatar_url = data["avatar_url"]
    if "username" in data:
        uname = (data["username"] or "").strip().lower() or None
        if uname:
            # Signal usernames are a nickname plus a dot and at least two digits: "ananya.07"
            if not re.fullmatch(r"[a-z_][a-z0-9_]{2,31}\.\d{2,9}", uname):
                raise HTTPException(
                    status_code=422,
                    detail="Usernames need 3–32 letters, numbers or _, then a dot and 2+ digits (e.g. name.01)",
                )
            taken = (
                db.query(User)
                .filter(User.username == uname, User.id != user.id)
                .first()
            )
            if taken:
                raise HTTPException(status_code=409, detail="This username is taken")
        user.username = uname
    if "default_disappearing_seconds" in data:
        secs = int(data["default_disappearing_seconds"] or 0)
        if secs < 0 or secs > 4 * 7 * 86400:
            raise HTTPException(status_code=422, detail="Unsupported timer")
        user.default_disappearing_seconds = secs
    if "phone_sharing" in data:
        if data["phone_sharing"] not in ("everyone", "nobody"):
            raise HTTPException(status_code=422, detail="Invalid option")
        user.phone_sharing = data["phone_sharing"]
        # Signal: if nobody can see your number, you choose whether it can find you;
        # if everyone can see it, it must stay findable.
        if user.phone_sharing == "everyone":
            user.discoverable_by_phone = True
    if "discoverable_by_phone" in data and data["discoverable_by_phone"] is not None:
        if user.phone_sharing == "everyone" and not data["discoverable_by_phone"]:
            raise HTTPException(
                status_code=422,
                detail="Set 'Who can see my number' to Nobody first",
            )
        user.discoverable_by_phone = data["discoverable_by_phone"]
    if "keep_muted_archived" in data and data["keep_muted_archived"] is not None:
        user.keep_muted_archived = data["keep_muted_archived"]
    db.commit()
    return me_out(user)


@router.put("/me/pin")
def set_pin(
    body: PinIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Create or change the Signal PIN. Only a salted hash is stored."""
    pin = body.pin.strip()
    if not body.alphanumeric and not pin.isdigit():
        raise HTTPException(status_code=422, detail="PIN must be digits only")
    if len(pin) < 4:
        raise HTTPException(status_code=422, detail="PIN must be at least 4 characters")
    user.pin_hash = hash_pin(pin)
    db.commit()
    return me_out(user)


class PinCheckIn(BaseModel):
    pin: str


@router.post("/me/pin/verify")
def verify_pin(body: PinCheckIn, user: User = Depends(get_current_user)):
    """Used by the PIN reminder: tells you whether you still remember your PIN."""
    if not user.pin_hash:
        raise HTTPException(status_code=404, detail="No PIN set")
    return {"ok": check_pin(body.pin.strip(), user.pin_hash)}


@router.post("/me/delete")
async def delete_account(
    body: DeleteAccountIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Delete the account, like Signal's Settings > Account > Delete account.

    The person types their number to confirm. They leave every group, their
    profile, username, contacts, blocks, reactions and sessions are removed,
    and the number is freed so it can register again. Messages they already
    sent stay with the people who received them (as in Signal), shown as
    "Deleted account"; nobody can message the account any more.
    """
    if normalize_phone(body.phone) != user.phone:
        raise HTTPException(
            status_code=400, detail="That number doesn't match your account"
        )
    uid = user.id

    # Leave every group (handing admin to someone else if needed).
    groups = (
        db.query(Conversation)
        .join(ConversationMember)
        .filter(ConversationMember.user_id == uid, Conversation.type == "group")
        .all()
    )
    for conv in groups:
        await system_message(db, conv, "{actor} left the group.", actor_id=uid)
        db.delete(next(m for m in conv.members if m.user_id == uid))
        db.commit()
        db.refresh(conv)
        if conv.members and not any(m.role == "admin" for m in conv.members):
            conv.members[0].role = "admin"
            db.commit()
        await broadcast_conversation(db, conv)

    # Note to Self belongs to nobody else, so it goes completely.
    for conv in (
        db.query(Conversation)
        .join(ConversationMember)
        .filter(ConversationMember.user_id == uid, Conversation.type == "note")
        .all()
    ):
        db.delete(conv)

    for model, col in (
        (Contact, Contact.owner_id),
        (Contact, Contact.contact_user_id),
        (Block, Block.blocker_id),
        (Block, Block.blocked_id),
        (Reaction, Reaction.user_id),
        (MessageHide, MessageHide.user_id),
    ):
        db.query(model).filter(col == uid).delete(synchronize_session=False)

    user.deleted_at = utcnow()
    user.pin_hash = None
    user.phone = f"deleted:{uid}"  # frees the real number
    user.username = None
    user.display_name = ""
    user.about = ""
    user.avatar_url = None
    db.commit()

    # Sign out every device, then let 1:1 partners refresh the name.
    await manager.send_to_users([uid], {"type": "account:deleted"})
    db.query(Session).filter(Session.user_id == uid).delete()
    db.commit()
    direct = (
        db.query(Conversation)
        .join(ConversationMember)
        .filter(ConversationMember.user_id == uid, Conversation.type == "direct")
        .all()
    )
    for conv in direct:
        await broadcast_conversation(db, conv)
    return {"ok": True}
