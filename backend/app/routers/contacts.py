"""Contacts and user search."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session as DBSession

from ..auth import get_current_user
from ..db import get_db
from ..models import Block, Contact, User
from ..serializers import user_out
from .auth import normalize_phone

router = APIRouter(prefix="/api", tags=["contacts"])


class ContactIn(BaseModel):
    user_id: int | None = None
    phone: str | None = None
    username: str | None = None
    nickname: str | None = None


def contact_out(c: Contact) -> dict:
    return {
        "id": c.id,
        "nickname": c.nickname,
        "user": user_out(c.contact_user, c.nickname, show_phone=True),
    }


@router.get("/contacts")
def list_contacts(
    user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    rows = db.query(Contact).filter(Contact.owner_id == user.id).all()
    out = [contact_out(c) for c in rows]
    return sorted(out, key=lambda c: c["user"]["display_name"].lower())


@router.post("/contacts", status_code=201)
def add_contact(
    body: ContactIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    if body.user_id:
        target = db.get(User, body.user_id)
    elif body.username:
        target = (
            db.query(User)
            .filter(User.username == body.username.strip().lstrip("@").lower())
            .first()
        )
    elif body.phone:
        target = (
            db.query(User)
            .filter(
                User.phone == normalize_phone(body.phone),
                User.discoverable_by_phone.is_(True),
            )
            .first()
        )
    else:
        raise HTTPException(status_code=422, detail="Enter a phone number or username")
    if not target:
        raise HTTPException(status_code=404, detail="This person isn't a Signal user")
    if target.id == user.id:
        raise HTTPException(status_code=400, detail="You can't add yourself")
    existing = (
        db.query(Contact)
        .filter(Contact.owner_id == user.id, Contact.contact_user_id == target.id)
        .first()
    )
    if existing:
        if body.nickname is not None:
            existing.nickname = body.nickname.strip() or None
            db.commit()
        return contact_out(existing)
    c = Contact(
        owner_id=user.id,
        contact_user_id=target.id,
        nickname=(body.nickname or "").strip() or None,
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return contact_out(c)


@router.delete("/contacts/{contact_id}")
def delete_contact(
    contact_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    c = (
        db.query(Contact)
        .filter(Contact.id == contact_id, Contact.owner_id == user.id)
        .first()
    )
    if not c:
        raise HTTPException(status_code=404, detail="Contact not found")
    db.delete(c)
    db.commit()
    return {"ok": True}


@router.get("/users/search")
def search_users(
    q: str, user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    """Find registered users by name, @username or phone (for 'new chat')."""
    term = q.strip().lstrip("@")
    if len(term) < 2:
        return []
    like = f"%{term}%"
    rows = (
        db.query(User)
        .filter(User.id != user.id, User.display_name != "", User.deleted_at.is_(None))
        .filter(
            or_(
                User.display_name.ilike(like),
                User.username.ilike(like),
                # Only people who allow it can be found by their number.
                (User.phone.like(like) & User.discoverable_by_phone.is_(True)),
            )
        )
        .limit(20)
        .all()
    )
    return [user_out(u) for u in rows]


# --- Blocking -------------------------------------------------------------


@router.get("/blocks")
def list_blocks(
    user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    rows = db.query(Block).filter(Block.blocker_id == user.id).all()
    return [user_out(db.get(User, b.blocked_id)) for b in rows]


@router.put("/blocks/{user_id}")
def block(
    user_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    if user_id == user.id or not db.get(User, user_id):
        raise HTTPException(status_code=400, detail="Can't block this user")
    if not db.get(Block, (user.id, user_id)):
        db.add(Block(blocker_id=user.id, blocked_id=user_id))
        db.commit()
    return {"ok": True}


@router.delete("/blocks/{user_id}")
def unblock(
    user_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    db.query(Block).filter(
        Block.blocker_id == user.id, Block.blocked_id == user_id
    ).delete()
    db.commit()
    return {"ok": True}
