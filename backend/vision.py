"""Read bus boards from a camera frame with any OpenAI-compatible vision model.

Without VISION_API_KEY the app uses hand-labelled frames from data/demo_scene.json instead.
"""

import base64
import json

import httpx

from . import config

PROMPT = (
    "You are the eyes of a blind commuter at a Bengaluru BMTC bus stop. Look only at buses in "
    "this photo. For each bus whose front or side route board is visible, return the route number "
    "exactly as written (e.g. 500-D, 335-E), the destination text on the board, where the bus is "
    "in the frame (left, centre or right) and how big it is in the frame (small, medium, large). "
    "If a bus is visible but its board cannot be read, return it with route null. Never guess a "
    "route number. Reply with JSON only: "
    '{"buses": [{"route": string|null, "headsign": string|null, "position": "left"|"centre"|"right", '
    '"size": "small"|"medium"|"large"}]}'
)


class VisionError(Exception):
    pass


async def read_frame(jpeg: bytes) -> list[dict]:
    if not config.has_vision():
        raise VisionError("VISION_API_KEY not set")
    image = base64.b64encode(jpeg).decode()
    body = {
        "model": config.VISION_MODEL,
        "temperature": 0,
        "max_tokens": 2000,
        "messages": [{
            "role": "user",
            "content": [
                {"type": "text", "text": PROMPT},
                {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image}"}},
            ],
        }],
    }
    if "googleapis.com" in config.VISION_API_BASE:
        body["reasoning_effort"] = "low"  # Gemini thinks by default; a bus board needs a quick look
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{config.VISION_API_BASE.rstrip('/')}/chat/completions",
                headers={"Authorization": f"Bearer {config.VISION_API_KEY}"},
                json=body,
            )
    except httpx.HTTPError as exc:
        raise VisionError(f"network: {exc}") from exc
    if resp.status_code >= 400:
        raise VisionError(f"{resp.status_code}: {resp.text[:300]}")
    try:
        content = resp.json()["choices"][0]["message"]["content"]
        start, end = content.find("{"), content.rfind("}")
        return json.loads(content[start : end + 1]).get("buses", [])
    except (KeyError, IndexError, ValueError) as exc:
        raise VisionError("unreadable model reply") from exc
