"""In-memory WebSocket connection registry.

Every logged-in browser tab opens one WebSocket. We keep a map of
user_id -> set of open sockets, so the server can push an event to
every device of a user. (A single server process is assumed; to scale
out you would put Redis pub/sub behind `send_to_users`.)
"""

import asyncio
import json
from collections import defaultdict

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self._sockets: dict[int, set[WebSocket]] = defaultdict(set)

    async def connect(self, user_id: int, ws: WebSocket) -> bool:
        """Register a socket. Returns True if this is the user's first one (came online)."""
        first = not self._sockets.get(user_id)
        self._sockets[user_id].add(ws)
        return first

    def disconnect(self, user_id: int, ws: WebSocket) -> bool:
        """Remove a socket. Returns True if the user has no sockets left (went offline)."""
        socks = self._sockets.get(user_id)
        if socks:
            socks.discard(ws)
            if not socks:
                del self._sockets[user_id]
                return True
        return False

    def is_online(self, user_id: int) -> bool:
        return bool(self._sockets.get(user_id))

    async def send_to_users(self, user_ids, event: dict) -> None:
        data = json.dumps(event, default=str)
        targets = [
            ws for uid in set(user_ids) for ws in list(self._sockets.get(uid, ()))
        ]
        if targets:
            await asyncio.gather(*(self._safe_send(ws, data) for ws in targets))

    @staticmethod
    async def _safe_send(ws: WebSocket, data: str) -> None:
        try:
            await ws.send_text(data)
        except Exception:
            pass  # socket is closing; its own handler will clean up


manager = ConnectionManager()
