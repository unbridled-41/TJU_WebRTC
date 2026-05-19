from __future__ import annotations

import os
import time
from typing import Any

import jwt

from .env_loader import load_local_env
from .schemas import LiveKitTokenIn


DEFAULT_TOKEN_TTL_SECONDS = 60 * 60

load_local_env()


class LiveKitConfigError(RuntimeError):
    pass


def get_livekit_url() -> str:
    return os.getenv("LIVEKIT_URL", "").strip()


def create_livekit_token(payload: LiveKitTokenIn, ttl_seconds: int = DEFAULT_TOKEN_TTL_SECONDS) -> dict[str, Any]:
    url = get_livekit_url()
    api_key = os.getenv("LIVEKIT_API_KEY", "").strip()
    api_secret = os.getenv("LIVEKIT_API_SECRET", "").strip()
    if not url or not api_key or not api_secret:
        raise LiveKitConfigError("LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET must be configured")

    now = int(time.time())
    identity = f"{payload.role}-{payload.peer_id}"
    claims = {
        "iss": api_key,
        "sub": identity,
        "name": identity,
        "nbf": now,
        "exp": now + ttl_seconds,
        "video": {
            "room": payload.room_id,
            "roomJoin": True,
            "canPublish": payload.role == "sender",
            "canSubscribe": True,
            "canPublishData": True,
        },
    }
    token = jwt.encode(claims, api_secret, algorithm="HS256")
    return {
        "url": url,
        "token": token,
        "room_id": payload.room_id,
        "identity": identity,
        "expires_in": ttl_seconds,
    }
