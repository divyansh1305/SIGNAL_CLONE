# Signal Clone — secure messaging web app

A full-stack messaging app that recreates the look, feel and workflows of the Signal messenger:
registration, contacts, 1:1 and group chats in real time with delivery/read ticks, typing
indicators, reactions, replies, disappearing messages, stories, linked devices and settings.

- **Frontend:** Next.js 15 (App Router) + React 19 + TypeScript — `frontend/`
- **Backend:** Python FastAPI + SQLAlchemy 2 + SQLite — `backend/`
- **Real time:** WebSockets (FastAPI) — one socket per browser tab
- **Live demo:** https://signal-clone-web-ten.vercel.app · **API:** https://signal-clone-api-ed6o.onrender.com

> Phone verification and end-to-end encryption are **simulated** (the brief allows this).
> Every account accepts the code **123456**.

---

## Contents

1. [Quick start](#1-quick-start)
2. [Demo accounts and sample data](#2-demo-accounts-and-sample-data)
3. [Features](#3-features) (mapped to the brief)
4. [Tech stack](#4-tech-stack)
5. [Architecture](#5-architecture)
6. [Database schema](#6-database-schema)
7. [API overview](#7-api-overview)
8. [Real-time events (WebSocket)](#8-real-time-events-websocket)
9. [Project structure](#9-project-structure)
10. [Testing](#10-testing)
11. [Deployment](#11-deployment)
12. [Assumptions and limitations](#12-assumptions-and-limitations)
13. [Original work](#13-original-work)

---

## 1. Quick start

Requirements: **Python 3.11+** and **Node.js 18.18+** (20 LTS recommended).

### Backend (http://localhost:8000)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # optional: add GIPHY_API_KEY for GIF search
uvicorn app.main:app --reload --port 8000
```

On first start the server creates `signal.db` and seeds demo data.
Reset everything with `python -m app.seed --reset`. Interactive API docs: http://localhost:8000/docs

### Frontend (http://localhost:3000)

```bash
cd frontend
npm install
cp .env.example .env.local         # NEXT_PUBLIC_API_URL=http://localhost:8000
npm run dev
```

Open http://localhost:3000 in two browser windows (e.g. a normal and a private window), sign in
as two different demo users and chat between them to see real-time delivery, ticks and typing.

### Environment variables

| Where | Variable | Default | Purpose |
|---|---|---|---|
| backend | `DATABASE_URL` | `sqlite:///./signal.db` | SQLAlchemy URL |
| backend | `UPLOAD_DIR` | `./uploads` | where attachments are stored |
| backend | `CORS_ORIGINS` | `*` | comma-separated allowed origins |
| backend | `SEED_ON_START` | `1` | seed demo data when the database is empty |
| backend | `GIPHY_API_KEY` | _(empty)_ | optional — enables GIF search (kept on the server) |
| frontend | `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | backend URL (WebSocket URL is derived from it) |

### GIF search (optional GIPHY API key)

Everything works without a key except GIF search; the GIF tab then says GIFs aren't set up.

1. Sign up at [developers.giphy.com](https://developers.giphy.com) → **Create an API Key** → choose **API** (not SDK)
   → fill in an app name and description → accept the terms → copy the key.
2. **Local:** put it in `backend/.env` as `GIPHY_API_KEY=your_key` and restart the backend.
   **Render:** service → **Environment** → add `GIPHY_API_KEY` → save (the service restarts).
3. Never commit the key: `.env` is in `.gitignore`, and `render.yaml` marks it `sync: false` (entered in the dashboard).

How it is built: the browser only calls our own `/api/gifs/trending` and `/api/gifs/search`; the server adds the
key, calls GIPHY, trims the response to the six fields the picker needs, and caches each query for 10 minutes
(new GIPHY keys allow 100 calls an hour). No key → `503`, GIPHY unreachable → `502`; sent GIFs are only
accepted from GIPHY's own media hosts.

---

## 2. Demo accounts and sample data

All demo accounts use the code **123456** (the sign-in screen also lists them for one-click login).

| Name | Phone | Username |
|---|---|---|
| Aarav Sharma | +91 90000 00001 | aarav.01 |
| Diya Patel | +91 90000 00002 | diya.02 |
| Kabir Singh | +91 90000 00003 | kabir.03 |
| Meera Iyer | +91 90000 00004 | meera.04 |
| Rohan Verma | +91 90000 00005 | rohan.05 |
| Ananya Gupta | +91 90000 00006 | ananya.06 |
| Vikram Rao | +91 90000 00007 | vikram.07 |
| Sara Khan | +91 90000 00008 | sara.08 |

The seed (`backend/app/seed.py`) creates contacts between everyone, several 1:1 chats with history
across days, three groups (**Weekend Trek 🏔️**, **CSE Batch 2024**, **Project Team**) with admins,
a pinned message, reactions, replies, system notices, read/delivered receipts and a few stories,
so the app is usable immediately. New phone numbers can also register through the full sign-up flow.

---

## 3. Features

### Core (must have)

| Brief | Implementation |
|---|---|
| **Register / login** with phone + fixed OTP | Phone number with country picker → confirmation sheet → 6-digit code (`123456`, resend/call timers) → create PIN (stored as a salted PBKDF2 hash) → profile |
| Display name + avatar | First/last name, photo upload or colour avatar; editable later in Settings › Profile |
| Logout + session persistence | Token in `localStorage`, restored on refresh; Log out; **Delete account** (confirm with your number) |
| Conversation list sorted by activity | `conversations.last_activity_at`; pinned chats first; archived view |
| Search conversations and contacts | List search (chats, contacts, people by name/@username/phone); search inside a chat with jump-to-result |
| Add a new contact | By phone number or `@username`, optional nickname; "Find by phone number / username" screens |
| Unread indicators + last message preview | Unread count from `last_read_message_id`; "mark as unread"; unread-only filter; formatted previews |
| Online / last seen | Live presence from open WebSockets; "last seen" stored on disconnect |
| Real-time 1:1 messaging | REST to send, WebSocket push to receive; optimistic UI |
| Timestamps | Per message, day separators ("Today", "Yesterday", dates) |
| Delivery / read receipts | One receipt row per recipient; ✓ sent, ✓✓ delivered, filled ✓✓ read; message info shows per-person times |
| Typing indicators | Throttled `typing` events, animated dots in the chat and the list |
| Message status | sending → sent → delivered → read (+ failed with retry); status never moves backwards |
| Persistence | Everything is in SQLite |
| Groups: create, send, view members | Name, photo, members; group header, member list with roles |
| Add / remove members (admin) | Admins add/remove, make admin; permissions (who can add members, edit info, send); leave, end group |
| Signal experience | Tab rail + chat list + chat pane on desktop; iPhone layout on phones; bubbles, menus, modals, toasts, settings |

### Placeholders in the brief — built for real

- **Stories:** text (9 backgrounds) and photo stories, 24-hour expiry, viewer with progress bars,
  replies (arrive as a direct message with a story preview), "Viewed by", delete; live updates.
- **Linked devices:** a new browser shows a QR + pairing code; a signed-in device approves it and the
  new browser is signed in to the same account; list with "last active"; unlink signs it out.
- **Calls:** Signal-style Calls tab, "Coming soon" (allowed by the brief).
- **Encryption:** simulated — safety number screen; messages are not end-to-end encrypted.

### Bonus (all done)

Attachments (images, files, voice messages, view-once media) · emoji reactions · reply/quote ·
**disappearing messages** (server deletes on expiry and pushes `message:expired`) · dark mode
(Light/Dark/System) · responsive (phone / tablet / desktop) · keyboard shortcuts (⌘/Ctrl+N, ⌘F,
Alt+↑/↓, ⌘⇧M, ⌘,, ⌘/ for the full list).

### Extra Signal features

Edit · delete for me / for everyone · forward (up to 5 chats) · pin messages · select multiple ·
**text formatting** (bold, italic, strikethrough, spoiler, monospace) · **@mentions** · **polls** ·
**stickers** (original pack) · **GIFs** (GIPHY) · **contact cards** · **link previews** (server-side,
SSRF-protected) · **group invite links** (QR, reset, admin approval) · block / unblock · mute ·
archive · Note to Self · chat colours · notification settings (sounds, badge, while-muted rules) ·
phone-number privacy · data-usage settings · export chat history (JSON).

---

## 4. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend framework | **Next.js 15**, React 19, TypeScript | Required by the brief; App Router for the two link routes (`/join/[token]`, `/link/[code]`) |
| Styling | Plain CSS with design tokens (CSS variables), split by area | Precise control to match Signal's spacing and colours; light/dark by swapping variables |
| Icons | Own icon set (`components/iconset.tsx`) + `lucide-react` fallback | Consistent rounded style without copying Signal's icon files |
| State | React context + reducer (`store/AppStore.tsx`) | One store for chats, messages, typing, presence; no extra library to explain |
| Backend | **FastAPI** + Pydantic v2 | Typed request validation, async WebSockets, automatic `/docs` |
| ORM / DB | **SQLAlchemy 2** + **SQLite** (WAL mode, foreign keys ON) | Required DB; WAL lets readers and the writer work at the same time |
| Real time | **WebSockets** (native browser API + FastAPI) | Two-way, low latency; enough for a single server |
| Other | `qrcode` (QR codes), Web Audio API (sounds), MediaRecorder (voice) | Small, no paid services |

---

## 5. Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (Next.js / React)"]
    UI[Components] --> Store[AppStore: context + reducer]
    Store -->|REST fetch| API
    WS[WebSocket client] -->|events| Store
  end
  subgraph Server["FastAPI"]
    API[Routers /api/*] --> SVC[services.py: rules + broadcasting]
    SVC --> DB[(SQLite)]
    SVC --> CM[ConnectionManager: user_id → sockets]
    CM -->|push JSON| WS
    JOB[Background job: every 1s] -->|delete expired messages and stories| DB
    JOB --> CM
  end
```

**Separation of concerns (backend)**

| Module | Responsibility |
|---|---|
| `routers/*.py` | HTTP endpoints only: validate input (Pydantic), check access, call services, return JSON |
| `services.py` | Business rules shared by routers: membership/permission checks, creating messages + receipts, broadcasting to members, read/delivered marking, system messages |
| `serializers.py` | Turns rows into JSON **per viewer** (nicknames, "You", my unread count, my mute/pin, hidden phone numbers) |
| `models.py` | SQLAlchemy tables and relationships |
| `realtime.py` | `ConnectionManager`: which sockets belong to which user; send to users |
| `auth.py` | Token sessions (`Authorization: Bearer …`), mocked OTP |
| `main.py` | App setup, CORS, WebSocket endpoint, background expiry job, startup seeding |

**Separation of concerns (frontend)**

| Folder | Responsibility |
|---|---|
| `lib/` | No UI: `api.ts` (typed REST client), `types.ts`, `format.ts` (dates, timers), `richtext.ts` (formatting/mentions parser), `media.ts`, `sounds.ts`, `countries.ts`, `emoji.ts`, `exportChats.ts` |
| `store/AppStore.tsx` | Single source of truth; handles every WebSocket event; actions such as `sendMessage`, `markRead`, `createGroup` |
| `components/ui.tsx` | Reusable building blocks: Popover, MenuItem, Modal, Dialog, Switch, SelectPill, Toasts |
| `components/left/` · `conversation/` · `settings/` · `stories/` · `onboarding/` | One folder per area of the app |
| `styles/` | CSS split by area, imported in order by `app/layout.tsx` |

**Sending a message (what happens, step by step)**

1. The composer calls `actions.sendMessage`. The message appears immediately with status *sending*
   and a temporary negative id plus a random `client_id` (optimistic UI).
2. `POST /api/conversations/{id}/messages` → the server checks membership/permissions/blocks,
   saves the message, creates **one receipt row per recipient**, bumps `last_activity_at`.
3. The server pushes `message:new` to every member's sockets. The sender's copy is matched by `client_id`
   and replaced (status *sent*).
4. Each recipient's browser sends `delivered` over the socket; when the chat is open it calls
   `POST /read`. The server updates the receipt rows and pushes `message:status` to the sender:
   ✓✓ when every recipient has it, filled ✓✓ when every recipient has read it.
5. Statuses only move forward (`sending < sent < delivered < read`), so out-of-order events can't undo a tick.

**Why REST for writes and WebSocket for pushes?** Each write gets a normal HTTP response (errors,
validation, retries are simple), and the socket is only used for server→client events and tiny
client signals (`typing`, `delivered`, `ping`).

---

## 6. Database schema

19 tables. Foreign keys are enforced (`PRAGMA foreign_keys=ON`), deletes cascade where the child
can't exist alone, and the database runs in WAL mode.

```mermaid
erDiagram
  users ||--o{ sessions : "signed in on"
  users ||--o{ contacts : "saves"
  users ||--o{ blocks : "blocks"
  users ||--o{ conversation_members : "is member"
  conversations ||--o{ conversation_members : "has"
  conversations ||--o{ messages : "contains"
  users ||--o{ messages : "sends"
  messages ||--o| messages : "replies to"
  messages ||--o{ message_receipts : "delivered/read by"
  messages ||--o{ reactions : "has"
  messages ||--o{ message_hides : "deleted for me"
  messages ||--o{ attachments : "carries"
  messages ||--o| polls : "is a poll"
  polls ||--o{ poll_options : "offers"
  poll_options ||--o{ poll_votes : "receives"
  messages ||--o{ view_once_opens : "opened by"
  users ||--o{ stories : "posts"
  stories ||--o{ story_views : "viewed by"
  messages }o--o| stories : "replies to story"
  conversations ||--o{ group_join_requests : "join requests"
  sessions ||--o| device_links : "created by linking"

  users {
    int id PK
    string phone UK
    string username UK
    string display_name
    string about
    string avatar_color
    string avatar_url
    int default_disappearing_seconds
    string phone_sharing "everyone | nobody"
    bool discoverable_by_phone
    bool keep_muted_archived
    string pin_hash "salted PBKDF2"
    datetime last_seen_at
    datetime deleted_at
  }
  sessions {
    int id PK
    int user_id FK
    string token UK
    string device_name
    datetime last_active_at
  }
  contacts {
    int id PK
    int owner_id FK
    int contact_user_id FK
    string nickname
  }
  blocks {
    int blocker_id PK,FK
    int blocked_id PK,FK
  }
  conversations {
    int id PK
    string type "direct | group | note"
    string name
    string description
    string avatar_url
    string direct_key UK "smallId:bigId"
    string perm_add_members "all | admins"
    string perm_edit_info "all | admins"
    string perm_send_messages "all | admins"
    int disappearing_seconds
    string invite_token UK
    bool invite_requires_approval
    datetime ended_at
    datetime last_activity_at
  }
  conversation_members {
    int id PK
    int conversation_id FK
    int user_id FK
    string role "admin | member"
    int last_read_message_id
    datetime muted_until
    bool pinned
    bool archived
    bool marked_unread
  }
  messages {
    int id PK
    int conversation_id FK
    int sender_id FK
    string kind "text | system"
    text body "with *formatting* and @[id] mentions"
    int reply_to_id FK
    string client_id
    datetime expires_at
    datetime edited_at
    datetime deleted_at
    datetime pinned_at
    bool forwarded
    string sticker
    int shared_user_id FK
    bool view_once
    int story_reply_id FK
    string link_url
    string gif_url
  }
  message_receipts {
    int message_id PK,FK
    int user_id PK,FK
    datetime delivered_at
    datetime read_at
  }
  reactions {
    int message_id PK,FK
    int user_id PK,FK
    string emoji
  }
  message_hides {
    int message_id PK,FK
    int user_id PK,FK
  }
  attachments {
    int id PK
    int message_id FK
    int uploader_id FK
    string file_name
    string mime_type
    int size
    string storage_path
  }
  polls {
    int id PK
    int message_id FK,UK
    string question
    bool allow_multiple
    datetime ended_at
  }
  poll_options {
    int id PK
    int poll_id FK
    int position
    string text
  }
  poll_votes {
    int option_id PK,FK
    int user_id PK,FK
  }
  view_once_opens {
    int message_id PK,FK
    int user_id PK,FK
    string token
    datetime opened_at
  }
  stories {
    int id PK
    int user_id FK
    string kind "text | image"
    string text
    string background
    int attachment_id FK
    datetime expires_at
  }
  story_views {
    int story_id PK,FK
    int user_id PK,FK
    datetime viewed_at
  }
  group_join_requests {
    int conversation_id PK,FK
    int user_id PK,FK
  }
  device_links {
    int id PK
    string code UK
    string secret UK
    string device_name
    datetime expires_at
    int session_id FK
    bool claimed
  }
```

### Design decisions

- **One `conversations` table for every chat type** (`direct`, `group`, `note` for Note to Self).
  Messages, members and receipts work the same way everywhere. `direct_key` ("smallId:bigId", unique)
  guarantees two people can never get two separate 1:1 chats.
- **Anything that differs per person lives in a join table keyed by user**, never on the shared row:
  mute, pin, archive, last read position (`conversation_members`), delivery/read times
  (`message_receipts`), "delete for me" (`message_hides`), reactions, poll votes, story views.
  That is what makes per-viewer unread counts and group read receipts possible.
- **Composite primary keys enforce rules in the database itself:** one reaction per person per message
  `(message_id, user_id)`, one vote per option per person, one receipt per recipient, one view per story.
- **Unread count** = messages after `last_read_message_id` (one integer per member instead of a row per
  message), plus a `marked_unread` flag.
- **System messages store templates** (`{actor} added {user:7}.`) instead of final text, so each viewer
  sees "You added Diya." or "Aarav added you." and renamed people show their current name.
- **Soft deletes where history matters:** `messages.deleted_at` ("This message was deleted"),
  `users.deleted_at` (old messages keep a sender shown as "Deleted account"; the phone number is freed).
- **Expiry columns** (`messages.expires_at`, `stories.expires_at`) are indexed; a background job deletes
  expired rows every second and notifies clients.
- **Secrets are never stored in plain text:** PINs are salted PBKDF2 hashes; group-link and
  device-link codes are random tokens with expiry; view-once downloads need a short-lived token.
- **Indexes** on every foreign key used for lookups, `conversations.last_activity_at` (list sorting),
  `sessions.token`, unique phone/username.
- `attachments → messages → stories → attachments` forms a reference loop; the story → attachment key
  is declared with `use_alter` so the table creation order is well defined.

---

## 7. API overview

REST under `/api`, JSON in and out, `Authorization: Bearer <token>` on everything except sign-in,
health and device-link start/poll. Full interactive docs at **`/docs`** (generated by FastAPI).
Errors use HTTP status codes with `{"detail": "..."}`. 65 endpoints, grouped by router:

| Area | Endpoints |
|---|---|
| **Auth & profile** (`routers/auth.py`) | `POST /auth/request-code` · `POST /auth/verify` · `POST /auth/logout` · `GET/PATCH /me` · `PUT /me/pin` · `POST /me/pin/verify` · `POST /me/delete` |
| **Contacts & blocking** (`contacts.py`) | `GET/POST /contacts` · `DELETE /contacts/{id}` · `GET /users/search?q=` · `GET /blocks` · `PUT/DELETE /blocks/{user_id}` |
| **Conversations** (`conversations.py`) | `GET /conversations` · `POST /conversations/direct` · `POST /conversations/group` · `GET/PATCH/DELETE /conversations/{id}` · `POST /conversations/{id}/members` · `DELETE/PATCH /conversations/{id}/members/{user_id}` · `POST /conversations/{id}/end` |
| **Messages** (`messages.py`) | `GET/POST /conversations/{id}/messages` · `GET /conversations/{id}/search?q=` · `GET /conversations/{id}/media` · `POST /conversations/{id}/read` · `PATCH/DELETE /messages/{id}` · `PUT/DELETE /messages/{id}/reaction` · `PUT/DELETE /messages/{id}/pin` · `POST /messages/{id}/forward` · `GET /messages/{id}/info` |
| **Attachments** (`attachments.py`) | `POST /attachments` (multipart, 25 MB max) · `GET /attachments/{id}` · `POST /messages/{id}/view-once` |
| **Polls** (`polls.py`) | `POST /conversations/{id}/polls` · `PUT /polls/{id}/vote` · `POST /polls/{id}/end` |
| **Group links** (`grouplinks.py`) | `PUT /conversations/{id}/link` · `POST /conversations/{id}/link/reset` · `GET/POST/DELETE /join/{token}` · `POST /conversations/{id}/requests/{user_id}/{approve\|deny}` |
| **Stories** (`stories.py`) | `GET/POST /stories` · `DELETE /stories/{id}` · `POST /stories/{id}/view` · `GET /stories/{id}/views` |
| **Linked devices** (`devices.py`) | `POST /devices/link/start` · `GET /devices/link/{secret}` · `GET /devices/link/preview/{code}` · `POST /devices/link/approve` · `GET /devices` · `DELETE /devices/{id}` |
| **Extras** | `GET /link-preview?url=` (SSRF-safe) · `GET /gifs/trending`, `GET /gifs/search?q=` (GIPHY proxy) · `GET /health` |

### Design principles

- **Resource-oriented URLs:** nouns and nested resources (`/conversations/{id}/messages`, `/messages/{id}/reaction`),
  HTTP verbs for actions (`PUT` to set a reaction or pin, `DELETE` to remove it), so each action is idempotent where it can be.
- **One router per domain** (auth, contacts, conversations, messages, attachments, polls, stories, …); routers stay thin
  and shared rules (membership, permissions, blocking, broadcasting) live in `services.py`.
- **Validated input, shaped output:** Pydantic models with length/limit checks on every body; responses are built by
  `serializers.py` per viewer, so the API never leaks another user's private fields (e.g. hidden phone numbers).
- **Authorization on every request:** bearer token → user; every conversation/message route checks membership, and
  admin-only actions check the role. Not a member → `404`, not allowed → `403`, bad input → `422`.
- **Pagination:** message history uses a `before` cursor (message id) + `limit`, so it stays fast in long chats.
- **Idempotent sends:** each message carries a client-generated `client_id`, so a retried request doesn't create a duplicate.
- **Writes over REST, pushes over WebSocket:** every change is a normal HTTP request with a clear response; the
  server then broadcasts the result to the members who need it.
- **Secrets stay on the server:** the GIPHY key, link-preview fetching (with private-IP blocking) and PIN hashing
  all happen server-side.

Examples:

```http
POST /api/auth/verify            {"phone": "+919000000001", "code": "123456"}
→ 200 {"token": "…", "user": {...}, "needs_profile": false}

POST /api/conversations/3/messages
     {"body": "Hi *there*", "reply_to_id": 41, "attachment_ids": [], "client_id": "c-8f2…"}
→ 201 {"id": 57, "status": "sent", "sender": {...}, "reply_to": {...}, ...}

PATCH /api/conversations/7       {"disappearing_seconds": 3600}
→ 200 conversation (and a system message "Aarav set the disappearing message timer to 1 hour.")
```

---

## 8. Real-time events (WebSocket)

Connect to `ws(s)://<api>/ws?token=<token>`. Messages are JSON objects with a `type`.

| Direction | Type | Meaning |
|---|---|---|
| client → server | `typing` `{conversation_id, typing}` | started/stopped typing (throttled) |
| client → server | `delivered` `{message_ids}` | this browser received messages |
| client → server | `ping` | keep-alive |
| server → client | `message:new` | a message was sent in one of my chats |
| server → client | `message:updated` | edited, deleted, reacted, pinned, poll vote, view-once opened |
| server → client | `message:status` | a message of mine was delivered / read |
| server → client | `message:expired` | a disappearing message expired and was deleted |
| server → client | `typing` | someone is typing in a chat |
| server → client | `presence` | someone came online / went offline (last seen) |
| server → client | `conversation:updated` / `conversation:removed` / `conversation:read` | group changes, removal, read sync across tabs |
| server → client | `stories:updated` | a story was posted, viewed, deleted or expired |
| server → client | `account:deleted` | sign out every tab of a deleted account |

The `ConnectionManager` keeps `user_id → set of sockets`, so several tabs/devices of the same user all
receive events. The browser reconnects automatically with back-off and re-syncs after reconnecting.

---

## 9. Project structure

```
backend/
  app/
    main.py            app, CORS, /ws endpoint, background expiry job, startup seed
    models.py          19 SQLAlchemy tables
    serializers.py     rows → JSON for a given viewer
    services.py        shared business rules + broadcasting
    realtime.py        WebSocket connection manager
    auth.py            token sessions, mocked OTP
    db.py              engine, session, SQLite pragmas, small column migration
    seed.py            demo users, chats, groups, stories (python -m app.seed --reset)
    routers/           auth, contacts, conversations, messages, attachments, polls,
                       grouplinks, stories, devices, linkpreview, gifs
  requirements.txt
frontend/
  src/
    app/               layout.tsx, page.tsx, join/[token], link/[code]
    store/AppStore.tsx global state + WebSocket event handling
    lib/               api client, types, formatting, rich text, media, sounds, ...
    components/
      ui.tsx           Popover, Menu, Modal, Dialog, Switch, Toasts …
      iconset.tsx      app icon set
      left/            chat list, new chat / group / find
      conversation/    header, timeline, bubble, composer, chat settings, panels, extras
      settings/        settings view + pages (profile, account, privacy, appearance)
      stories/         stories list, composer, viewer
      onboarding/      registration flow
    styles/            CSS by area (tokens, shell, conversation, settings, phone layout, …)
  public/stickers/     original sticker pack (SVG)
render.yaml            Render blueprint for the backend
```

---

## 10. Testing

- **Type and lint checks:** `npx tsc --noEmit` (frontend), `ruff check app` (backend).
- **End-to-end:** during development the app was tested with Playwright driving two browsers at once
  (75 checks), covering real-time messaging, ticks, typing, reactions, replies, attachments, edit/delete,
  forward, pins, disappearing messages, search, archive, groups and permissions, sign-up with PIN,
  block, delete account, formatting, mentions, voice messages, shortcuts, polls, stickers, contact
  cards, view-once, group links, stories and linked devices.
- **Database:** `PRAGMA integrity_check` and `PRAGMA foreign_key_check` both pass on the seeded database.

---

## 11. Deployment

**Backend → Render** (free web service): New → Blueprint → pick this repo (`render.yaml`), or create a
Web Service with root directory `backend`, build `pip install -r requirements.txt`, start
`uvicorn app.main:app --host 0.0.0.0 --port $PORT`. Optionally add the secret `GIPHY_API_KEY`.

**Frontend → Vercel:** import the repo, set **Root Directory** to `frontend`, add
`NEXT_PUBLIC_API_URL=https://<your-render-app>.onrender.com`, deploy.

Notes: Render's free instance sleeps after ~15 minutes idle (first request takes ~30–50 s) and its disk
is reset on redeploy — the app re-seeds demo data on start, so the demo always works.

---

## 12. Assumptions and limitations

- **Verification and encryption are mocked.** The OTP is always `123456`; no SMS is sent. Messages are
  stored in plain text on the server; the safety-number screen is illustrative.
- **Single server instance.** Live sockets are kept in memory; scaling out would need a shared pub/sub
  (e.g. Redis) between instances.
- **SQLite** is ideal for this assignment; for production you'd switch `DATABASE_URL` to PostgreSQL
  (the ORM code doesn't change) and use Alembic migrations instead of the small startup column migration.
- **Files on local disk.** Attachment downloads use unguessable ids (no auth header so `<img>` works);
  view-once media uses short-lived tokens. Production would use object storage with signed URLs.
- **Calls** are a "Coming soon" placeholder; backups and chat folders are placeholders too.
- **Web vs. app:** desktop-only settings (open at login, auto-update) are shown but labelled as such.
- **GIFs** need a free GIPHY key (Tenor's API was shut down in June 2026); without it the GIF tab says so.
- **Desktop / phone layouts:** on a computer the UI follows Signal Desktop; on a phone it follows the
  iPhone app. Registration uses the phone screens on both, since Signal Desktop itself only links to a phone.

---

## 13. Original work

All code in this repository was written for this assignment. Signal's design was studied from the
running app (layout, spacing and colours were measured from screenshots), but **no code, icons,
illustrations, sticker art or other assets were copied** from Signal or any other repository.
The icon set, the welcome illustration and the "Blip" sticker pack are original, and Signal's name and
logo are not used in the app. "Signal" is a trademark of Signal Technology Foundation; this project is
an independent student exercise and is not affiliated with it.
