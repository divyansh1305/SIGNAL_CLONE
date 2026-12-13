"""Polls: a poll is a message plus a polls row, its options and one vote row per (option, voter).

Votes replace the voter's previous choice; results are pushed to everyone in the chat as
"message:updated", so the bars move live. Only the creator can end a poll.
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from ..auth import get_current_user
from ..db import get_db
from ..models import (
    Conversation,
    Poll,
    PollOption,
    PollVote,
    User,
    utcnow,
)
from ..serializers import message_out
from ..services import (
    broadcast_message,
    check_can_send,
    create_message,
    get_membership,
)

router = APIRouter(prefix="/api", tags=["messages"])

router = APIRouter(prefix="/api", tags=["polls"])


class PollIn(BaseModel):
    question: str = Field(min_length=1, max_length=200)
    options: list[str] = Field(min_length=2, max_length=10)
    allow_multiple: bool = False
    client_id: str | None = None


class VoteIn(BaseModel):
    option_ids: list[int] = []


# Stickers come from the app's own packs in frontend/public/stickers/<pack>/<n>.svg.


@router.post("/conversations/{conv_id}/polls")
async def create_poll(
    conv_id: int,
    body: PollIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Send a poll: a message plus a polls row and one row per option."""
    get_membership(db, conv_id, user.id)
    conv = db.get(Conversation, conv_id)
    check_can_send(db, conv, user.id)
    options = [o.strip() for o in body.options if o.strip()]
    if len(options) < 2:
        raise HTTPException(status_code=422, detail="A poll needs at least 2 options")
    if len({o.lower() for o in options}) != len(options):
        raise HTTPException(status_code=422, detail="Options must be different")
    msg = create_message(
        db, conv, user.id, body.question.strip(), client_id=body.client_id
    )
    poll = Poll(
        message_id=msg.id,
        question=body.question.strip(),
        allow_multiple=body.allow_multiple,
    )
    poll.options = [PollOption(position=i, text=t[:100]) for i, t in enumerate(options)]
    db.add(poll)
    db.commit()
    db.refresh(msg)
    await broadcast_message(db, msg)
    return message_out(db, msg, user.id)


def _poll_for_member(db: DBSession, poll_id: int, user_id: int) -> Poll:
    poll = db.get(Poll, poll_id)
    if not poll or poll.message.deleted_at:
        raise HTTPException(status_code=404, detail="Poll not found")
    get_membership(db, poll.message.conversation_id, user_id)
    return poll


@router.put("/polls/{poll_id}/vote")
async def vote(
    poll_id: int,
    body: VoteIn,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    """Replace my votes in a poll (empty list = remove my vote)."""
    poll = _poll_for_member(db, poll_id, user.id)
    if poll.ended_at:
        raise HTTPException(status_code=400, detail="This poll has ended")
    valid = {o.id for o in poll.options}
    chosen = [i for i in dict.fromkeys(body.option_ids) if i in valid]
    if len(chosen) > 1 and not poll.allow_multiple:
        raise HTTPException(status_code=422, detail="Only one option can be chosen")
    db.query(PollVote).filter(
        PollVote.option_id.in_(valid), PollVote.user_id == user.id
    ).delete(synchronize_session=False)
    for oid in chosen:
        db.add(PollVote(option_id=oid, user_id=user.id))
    db.commit()
    db.refresh(poll)
    for o in poll.options:
        db.refresh(o)
    await broadcast_message(db, poll.message, event="message:updated")
    return message_out(db, poll.message, user.id)


@router.post("/polls/{poll_id}/end")
async def end_poll(
    poll_id: int,
    user: User = Depends(get_current_user),
    db: DBSession = Depends(get_db),
):
    poll = _poll_for_member(db, poll_id, user.id)
    if poll.message.sender_id != user.id:
        raise HTTPException(
            status_code=403, detail="Only the person who made the poll can end it"
        )
    if not poll.ended_at:
        poll.ended_at = utcnow()
        db.commit()
    await broadcast_message(db, poll.message, event="message:updated")
    return message_out(db, poll.message, user.id)
