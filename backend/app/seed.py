"""Seed data so the app is usable immediately.

Run `python -m app.seed --reset` to wipe and re-seed.
Every seeded account logs in with its phone number and the code 123456.
"""

import os
import sys
from datetime import timedelta

from .db import Base, SessionLocal, engine
from .models import (
    Story,
    Contact,
    Conversation,
    ConversationMember,
    Message,
    MessageReceipt,
    Reaction,
    User,
    utcnow,
)

USERS = [
    # phone,            name,             username,   color,  about
    ("+919000000001", "Aarav Sharma", "aarav.01", "A110", "Building things 🚀"),
    ("+919000000002", "Diya Patel", "diya.02", "A150", "Coffee first ☕"),
    ("+919000000003", "Kabir Singh", "kabir.03", "A170", "On the trail"),
    ("+919000000004", "Meera Iyer", "meera.04", "A130", "Available"),
    ("+919000000005", "Rohan Verma", "rohan.05", "A190", "Busy"),
    ("+919000000006", "Ananya Gupta", "ananya.06", "A200", "Speak freely"),
    ("+919000000007", "Vikram Rao", "vikram.07", "A120", ""),
    ("+919000000008", "Sara Khan", "sara.08", "A160", "🎧"),
]


def seed(db) -> None:
    now = utcnow()
    users = []
    for i, (phone, name, uname, color, about) in enumerate(USERS):
        u = User(
            phone=phone,
            display_name=name,
            username=uname,
            avatar_color=color,
            about=about,
            created_at=now - timedelta(days=60),
            last_seen_at=now - timedelta(minutes=7 * (i + 1)),
        )
        db.add(u)
        users.append(u)
    db.flush()
    aarav, diya, kabir, meera, rohan, ananya, vikram, sara = users

    # Everyone has everyone else as a contact.
    for a in users:
        for b in users:
            if a.id != b.id:
                db.add(Contact(owner_id=a.id, contact_user_id=b.id))

    def direct(a, b):
        c = Conversation(
            type="direct",
            direct_key=f"{min(a.id, b.id)}:{max(a.id, b.id)}",
            created_by=a.id,
        )
        c.members = [ConversationMember(user_id=a.id), ConversationMember(user_id=b.id)]
        db.add(c)
        db.flush()
        return c

    def group(name, admin, members, color, description=""):
        c = Conversation(
            type="group",
            name=name,
            avatar_color=color,
            created_by=admin.id,
            description=description,
        )
        c.members = [ConversationMember(user_id=admin.id, role="admin")] + [
            ConversationMember(user_id=m.id) for m in members
        ]
        db.add(c)
        db.flush()
        return c

    def say(conv, sender, body, minutes_ago, *, read=True, kind="text", reply_to=None):
        """Insert a message `minutes_ago`. read=False leaves it unread for the recipients."""
        at = now - timedelta(minutes=minutes_ago)
        m = Message(
            conversation_id=conv.id,
            sender_id=sender.id if sender else None,
            body=body,
            kind=kind,
            created_at=at,
            reply_to_id=reply_to.id if reply_to else None,
        )
        db.add(m)
        db.flush()
        for mem in conv.members:
            if sender and mem.user_id == sender.id:
                mem.last_read_message_id = m.id
            elif kind == "text":
                db.add(
                    MessageReceipt(
                        message_id=m.id,
                        user_id=mem.user_id,
                        delivered_at=at + timedelta(seconds=2),
                        read_at=(at + timedelta(minutes=1)) if read else None,
                    )
                )
                if read:
                    mem.last_read_message_id = m.id
        conv.last_activity_at = at
        return m

    # --- Aarav <-> Diya -------------------------------------------------
    c = direct(aarav, diya)
    say(c, diya, "Hey! Are we still on for the project review tomorrow?", 60 * 26)
    say(c, aarav, "Yes, 11am in the lab", 60 * 26 - 3)
    say(c, diya, "Perfect. I'll bring the updated slides", 60 * 26 - 5)
    m = say(c, aarav, "Can you also add the database schema slide?", 60 * 3)
    say(c, diya, "Done ✅ check the group drive", 42, read=False, reply_to=m)
    say(c, diya, "Also, lunch after?", 41, read=False)

    # --- Aarav <-> Kabir -------------------------------------------------
    c = direct(aarav, kabir)
    say(c, kabir, "Bro the trek photos came out amazing", 60 * 50)
    say(c, aarav, "Send them!!", 60 * 50 - 2)
    say(c, kabir, "Uploading now, the hill-top one is my favourite", 60 * 50 - 4)
    say(c, aarav, "Sounds good, see you Saturday", 60 * 20)

    # --- Aarav <-> Meera -------------------------------------------------
    c = direct(aarav, meera)
    say(c, meera, "Did you submit the DBMS assignment?", 60 * 72)
    say(c, aarav, "Yes, last night", 60 * 72 - 10)
    say(c, meera, "Thanks! Could you share the ER diagram once?", 60 * 5, read=False)

    # --- Aarav <-> Rohan (Aarav's last message delivered, not read) -------
    c = direct(aarav, rohan)
    say(c, rohan, "Are you coming to the hackathon?", 60 * 30)
    m = say(c, aarav, "Probably! Registering today", 60 * 2, read=False)

    # --- Diya <-> Meera ---------------------------------------------------
    c = direct(diya, meera)
    say(c, meera, "Library at 4?", 60 * 8)
    say(c, diya, "See you there", 60 * 8 - 1)

    # --- Groups -----------------------------------------------------------
    g = group(
        "Weekend Trek 🏔️",
        kabir,
        [aarav, diya, meera, rohan],
        "A170",
        "Planning for Saturday's trek. Meet at the main gate.",
    )
    say(g, kabir, "{actor} created the group.", 60 * 24 * 4, kind="system")
    say(g, kabir, "Okay team, Saturday 6am at the main gate", 60 * 24 * 2)
    m1 = say(g, diya, "Who's bringing snacks?", 60 * 24 * 2 - 5)
    say(g, rohan, "I'll get them 🍪", 60 * 24 * 2 - 7, reply_to=m1)
    m2 = say(g, meera, "Weather looks clear, 22°C", 60 * 10)
    m2.pinned_at = now - timedelta(minutes=9)
    db.add(Reaction(message_id=m2.id, user_id=kabir.id, emoji="👍"))
    db.add(Reaction(message_id=m2.id, user_id=diya.id, emoji="❤️"))
    say(g, kabir, "Don't forget water bottles", 33, read=False)
    say(g, diya, "And a power bank!", 30, read=False)

    g = group(
        "CSE Batch 2024",
        aarav,
        [diya, kabir, meera, rohan, ananya, vikram, sara],
        "A110",
        "Class updates and notes",
    )
    say(g, aarav, "{actor} created the group.", 60 * 24 * 30, kind="system")
    say(g, ananya, "Mid-sem timetable is out", 60 * 24)
    say(g, vikram, "Uploaded the OS notes in the drive", 60 * 6)
    m = say(g, sara, "Is the lab tomorrow cancelled?", 60 * 2)
    say(g, aarav, "No, it's on. 2pm", 60 * 2 - 3, reply_to=m)

    g = group("Project Team", diya, [aarav, sara], "A150")
    say(g, diya, "{actor} created the group.", 60 * 24 * 10, kind="system")
    say(g, sara, "Pushed the login screen", 60 * 4)
    say(g, diya, "Nice, reviewing now", 60 * 4 - 15)

    # A few stories so the Stories tab has something to show (they expire 24 h after posting).
    def story(user, text, background, minutes_ago):
        at = now - timedelta(minutes=minutes_ago)
        db.add(
            Story(
                user_id=user.id,
                kind="text",
                text=text,
                background=background,
                created_at=at,
                expires_at=at + timedelta(hours=24),
            )
        )

    story(diya, "Finished the project slides! 🎉", "purple", 90)
    story(diya, "Coffee break ☕", "orange", 40)
    story(kabir, "Trek prep: shoes ✅ bag ✅ snacks ✅", "green", 180)
    story(sara, "Exam week mode 📚", "ocean", 300)

    db.commit()


def seed_if_empty() -> None:
    db = SessionLocal()
    try:
        if db.query(User).count() == 0:
            seed(db)
            print("Seeded demo data.")
    finally:
        db.close()


if __name__ == "__main__":
    if "--reset" in sys.argv:
        # Tables reference each other in a cycle (messages ↔ stories via attachments),
        # so for SQLite the simplest clean reset is a fresh database file.
        if engine.url.get_backend_name() == "sqlite" and engine.url.database:
            engine.dispose()
            for suffix in ("", "-wal", "-shm"):
                if os.path.exists(engine.url.database + suffix):
                    os.remove(engine.url.database + suffix)
        else:
            Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    seed_if_empty()
