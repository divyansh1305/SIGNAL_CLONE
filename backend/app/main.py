"""FastAPI entry point: REST routers, the WebSocket endpoint and background jobs."""

import asyncio
import json
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .auth import user_from_token
from .db import Base, SessionLocal, add_missing_columns, engine
from .models import Message, Story, User, utcnow
from .realtime import manager
from .routers import (
    attachments,
    auth,
    contacts,
    conversations,
    devices,
    gifs,
    grouplinks,
    linkpreview,
    messages,
    polls,
    stories,
)
from .services import get_membership, mark_delivered, mark_read, member_ids


async def expire_messages_forever() -> None:
    """Disappearing messages: every second, delete what has expired and tell clients."""
    while True:
        await asyncio.sleep(1)
        db = SessionLocal()
        try:
            expired = (
                db.query(Message)
                .filter(Message.expires_at.isnot(None), Message.expires_at <= utcnow())
                .all()
            )
            for m in expired:
                targets = member_ids(db, m.conversation_id)
                event = {
                    "type": "message:expired",
                    "conversation_id": m.conversation_id,
                    "message_id": m.id,
                }
                db.delete(m)
                db.commit()
                await manager.send_to_users(targets, event)
            # Stories older than 24 h
            old = db.query(Story).filter(Story.expires_at <= utcnow()).all()
            if old:
                authors = {s.user_id for s in old}
                for s in old:
                    db.delete(s)
                db.commit()
                for a in authors:
                    await manager.send_to_users(
                        stories.audience(db, a), {"type": "stories:updated"}
                    )
        except Exception as exc:  # keep the loop alive no matter what
            print("expiry job error:", exc)
        finally:
            db.close()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    add_missing_columns()
    if os.getenv("SEED_ON_START", "1") == "1":
        from .seed import seed_if_empty

        seed_if_empty()
    task = asyncio.create_task(expire_messages_forever())
    yield
    task.cancel()


app = FastAPI(title="Signal Clone API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (
    auth.router,
    contacts.router,
    conversations.router,
    messages.router,
    polls.router,
    attachments.router,
    linkpreview.router,
    gifs.router,
    grouplinks.router,
    stories.router,
    devices.router,
):
    app.include_router(r)


@app.get("/api/health")
def health():
    return {"ok": True}


async def broadcast_presence(db, user: User, online: bool) -> None:
    """Tell everyone who shares a chat with `user` that they came online / went offline."""
    from .models import ConversationMember

    conv_ids = [
        r[0]
        for r in db.query(ConversationMember.conversation_id).filter(
            ConversationMember.user_id == user.id
        )
    ]
    peers = {uid for cid in conv_ids for uid in member_ids(db, cid)} - {user.id}
    await manager.send_to_users(
        peers,
        {
            "type": "presence",
            "user_id": user.id,
            "online": online,
            "last_seen_at": user.last_seen_at.isoformat() + "Z",
        },
    )


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: str | None = None):
    """One socket per tab. Client -> server events:
    {"type": "typing",    "conversation_id": 1, "typing": true}
    {"type": "delivered", "message_ids": [1, 2]}
    {"type": "read",      "conversation_id": 1, "up_to_message_id": 9}
    {"type": "ping"}
    """
    db = SessionLocal()
    user = user_from_token(db, token)
    if not user:
        await ws.close(code=4401)
        db.close()
        return
    await ws.accept()
    came_online = await manager.connect(user.id, ws)
    try:
        if came_online:
            await broadcast_presence(db, user, True)
        # Anything sent while we were offline has now reached this device.
        await mark_delivered(db, user.id)

        while True:
            try:
                event = json.loads(await ws.receive_text())
            except (ValueError, TypeError):
                continue
            kind = event.get("type")
            if kind == "ping":
                await ws.send_text('{"type":"pong"}')
            elif kind == "typing":
                cid = int(event.get("conversation_id", 0))
                get_membership(db, cid, user.id)
                others = [u for u in member_ids(db, cid) if u != user.id]
                await manager.send_to_users(
                    others,
                    {
                        "type": "typing",
                        "conversation_id": cid,
                        "user_id": user.id,
                        "typing": bool(event.get("typing")),
                    },
                )
            elif kind == "delivered":
                await mark_delivered(
                    db, user.id, [int(i) for i in event.get("message_ids", [])]
                )
            elif kind == "read":
                await mark_read(
                    db,
                    int(event["conversation_id"]),
                    user.id,
                    int(event["up_to_message_id"]),
                )
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        print("ws error:", exc)
    finally:
        went_offline = manager.disconnect(user.id, ws)
        if went_offline:
            u = db.get(User, user.id)
            u.last_seen_at = utcnow()
            db.commit()
            await broadcast_presence(db, u, False)
        db.close()
