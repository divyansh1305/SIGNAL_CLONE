"""Stories: text or photo posts that disappear after 24 hours.

Audience: everyone you share a chat with (a 1:1 chat or a group). Viewers are
recorded once per person so the author sees "Viewed by". Replies are sent as a
normal direct message that references the story.
"""

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from ..auth import get_current_user
from ..db import get_db
from ..models import Attachment, ConversationMember, Story, StoryView, User, utcnow
from ..realtime import manager
from ..serializers import attachment_out, iso, user_out
from ..services import hidden_blocks

router = APIRouter(prefix="/api/stories", tags=["stories"])

STORY_LIFETIME = timedelta(hours=24)
BACKGROUNDS = {
    "blue",
    "purple",
    "pink",
    "orange",
    "green",
    "teal",
    "dark",
    "sunset",
    "ocean",
}


class StoryIn(BaseModel):
    kind: str = Field(pattern="^(text|image)$")
    text: str = Field(default="", max_length=700)
    background: str = "blue"
    attachment_id: int | None = None


def audience(db: DBSession, user_id: int) -> set[int]:
    """People who share at least one chat with this user (plus the user)."""
    my_convs = db.query(ConversationMember.conversation_id).filter(
        ConversationMember.user_id == user_id
    )
    rows = db.query(ConversationMember.user_id).filter(
        ConversationMember.conversation_id.in_(my_convs)
    )
    return {r[0] for r in rows} | {user_id}


def story_out(s: Story, viewer_id: int) -> dict:
    mine = s.user_id == viewer_id
    return {
        "id": s.id,
        "kind": s.kind,
        "text": s.text,
        "background": s.background,
        "attachment": attachment_out(s.attachment) if s.attachment else None,
        "created_at": iso(s.created_at),
        "expires_at": iso(s.expires_at),
        "viewed": any(v.user_id == viewer_id for v in s.views),
        "view_count": len(s.views) if mine else None,
    }


@router.get("")
def list_stories(
    user: User = Depends(get_current_user), db: DBSession = Depends(get_db)
):
    """Stories I can see, grouped by author: mine first, then unviewed, then viewed (newest first)."""
    can_see = audience(db, user.id) - hidden_blocks(db, user.id)
    stories = (
        db.query(Story)
        .filter(Story.user_id.in_(can_see), Story.expires_at > utcnow())
        .order_by(Story.created_at)
        .all()
    )
    groups: dict[int, dict] = {}
    for s in stories:
        if s.user.deleted_at:
            continue
        g = groups.setdefault(
            s.user_id,
            {"author": user_out(s.user), "mine": s.user_id == user.id, "stories": []},
        )
        g["stories"].append(story_out(s, user.id))
    out = list(groups.values())
    for g in out:
        g["unviewed"] = any(not st["viewed"] for st in g["stories"]) and not g["mine"]
        g["latest"] = g["stories"][-1]["created_at"]
    out.sort(key=lambda g: (not g["mine"], not g["unviewed"], _neg(g["latest"])))
    return out


def _neg(ts: str) -> str:
    # sort newest first inside the same bucket
    return "".join(chr(255 - ord(c)) for c in ts)


async def _notify(db: DBSession, author_id: int) -> None:
    await manager.send_to_users(audience(db, author_id), {"type": "stories:updated"})


@router.post("")
async def post_story(
    body: StoryIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    if body.kind == "text" and not body.text.strip():
        raise HTTPException(status_code=422, detail="A text story needs some text")
    if body.background not in BACKGROUNDS:
        raise HTTPException(status_code=422, detail="Unknown background")
    att = None
    if body.kind == "image":
        att = db.get(Attachment, body.attachment_id) if body.attachment_id else None
        if (
            not att
            or att.uploader_id != user.id
            or not att.mime_type.startswith("image/")
        ):
            raise HTTPException(
                status_code=422, detail="A photo story needs an uploaded image"
            )
    now = utcnow()
    s = Story(
        user_id=user.id,
        kind=body.kind,
        text=body.text.strip(),
        background=body.background,
        attachment_id=att.id if att else None,
        created_at=now,
        expires_at=now + STORY_LIFETIME,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    await _notify(db, user.id)
    return story_out(s, user.id)


@router.delete("/{story_id}")
async def delete_story(
    story_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    s = db.get(Story, story_id)
    if not s or s.user_id != user.id:
        raise HTTPException(status_code=404, detail="Story not found")
    db.delete(s)
    db.commit()
    await _notify(db, user.id)
    return {"ok": True}


def _visible(db: DBSession, story_id: int, user: User) -> Story:
    s = db.get(Story, story_id)
    if not s or s.expires_at <= utcnow() or user.id not in audience(db, s.user_id):
        raise HTTPException(status_code=404, detail="Story not found")
    return s


@router.post("/{story_id}/view")
async def view_story(
    story_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    s = _visible(db, story_id, user)
    if s.user_id != user.id and not db.get(StoryView, (s.id, user.id)):
        db.add(StoryView(story_id=s.id, user_id=user.id))
        db.commit()
        await manager.send_to_users([s.user_id], {"type": "stories:updated"})
    return {"ok": True}


@router.get("/{story_id}/views")
def story_views(
    story_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    s = db.get(Story, story_id)
    if not s or s.user_id != user.id:
        raise HTTPException(status_code=404, detail="Story not found")
    return [
        {"user": user_out(v.user), "viewed_at": iso(v.viewed_at)}
        for v in sorted(s.views, key=lambda v: v.viewed_at, reverse=True)
    ]
