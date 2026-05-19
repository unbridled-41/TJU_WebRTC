from __future__ import annotations

import json
from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class SignalingHub:
    def __init__(self) -> None:
        self.rooms: dict[str, dict[str, WebSocket]] = defaultdict(dict)

    async def connect(self, room_id: str, peer_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self.rooms[room_id][peer_id] = websocket
        await self.broadcast(
            room_id,
            {
                "type": "peer-joined",
                "roomId": room_id,
                "peerId": peer_id,
                "peers": list(self.rooms[room_id].keys()),
            },
            exclude=peer_id,
        )
        await websocket.send_json(
            {
                "type": "room-state",
                "roomId": room_id,
                "peerId": peer_id,
                "peers": [pid for pid in self.rooms[room_id].keys() if pid != peer_id],
            }
        )

    def disconnect(self, room_id: str, peer_id: str) -> None:
        room = self.rooms.get(room_id)
        if not room:
            return
        room.pop(peer_id, None)
        if not room:
            self.rooms.pop(room_id, None)

    async def broadcast(self, room_id: str, message: dict[str, Any], exclude: str | None = None) -> None:
        room = self.rooms.get(room_id, {})
        stale_peers: list[str] = []
        for peer_id, websocket in room.items():
            if peer_id == exclude:
                continue
            try:
                await websocket.send_json(message)
            except RuntimeError:
                stale_peers.append(peer_id)
        for peer_id in stale_peers:
            self.disconnect(room_id, peer_id)

    async def relay(self, room_id: str, sender_id: str, message_text: str) -> None:
        try:
            message = json.loads(message_text)
        except json.JSONDecodeError:
            message = {"type": "raw", "payload": message_text}
        message.setdefault("roomId", room_id)
        message.setdefault("peerId", sender_id)
        target = message.get("targetPeerId")
        if target and target in self.rooms.get(room_id, {}):
            await self.rooms[room_id][target].send_json(message)
            return
        await self.broadcast(room_id, message, exclude=sender_id)

