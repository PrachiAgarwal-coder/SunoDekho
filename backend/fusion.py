"""The confidence engine. SunoDekho would rather stay silent than send someone to the wrong bus.

Three signals:
  Eye  - route number and destination read off the bus board, majority vote over 3 frames
  Ear  - the route was heard in a public announcement in the last few minutes
  ETA  - the timetable says the bus is due within 2 minutes

A bus is called "yours" only when the Eye matches route AND direction, and at least one other
signal agrees. Every other case maps to a specific, short sentence (or silence).
"""

from collections import Counter

from .normalize import canonical, display, similar_route

CLOCK = {"left": 10, "centre": 12, "center": 12, "right": 2}
STEPS = {"large": 5, "medium": 10, "small": 20}
ETA_AGREES_MINUTES = 2


def vote(frames: list[dict | None]) -> dict | None:
    """Majority vote over the last 3 frames. A frame is {route, headsign, position, size} or None.

    Returns the winning bus, {"unreadable": True} if a bus is there but no reading wins,
    or None if no bus is in view.
    """
    recent = frames[-3:]
    # Only the bus in front of the camera right now matters. A bus that just left is gone.
    if not recent or not recent[-1]:
        return None
    present = [f for f in recent if f]
    readable = [f for f in present if f.get("route")]
    if not recent[-1].get("route"):
        # Say "can't read it" only once the board has been unreadable for two frames.
        return {"unreadable": True} if len(present) - len(readable) >= 2 else None
    counts = Counter((canonical(f["route"]), (f.get("headsign") or "").lower()) for f in readable)
    (route_c, headsign), n = counts.most_common(1)[0]
    if n < 2:
        return None  # Still reading: one frame is not a majority. Stay silent.
    # Use the most recent frame that agrees with the vote for position and size.
    winner = next(
        f for f in reversed(readable)
        if canonical(f["route"]) == route_c and (f.get("headsign") or "").lower() == headsign
    )
    return winner


def decide(target_route: str, target_headsign: str, frames: list[dict | None],
           ear_heard: bool, eta_minutes: float | None) -> dict:
    """Decide what to say about the bus in view right now.

    Returns {"key": message key or None, "params": {...}, "signals": {...}, "bus": ...}.
    """
    eta_ok = eta_minutes is not None and eta_minutes <= ETA_AGREES_MINUTES
    seen = vote(frames)
    signals = {"ear": ear_heard, "eye": False, "eta": eta_ok}
    base = {"params": {"route": display(target_route)}, "signals": signals, "bus": seen}

    if seen is None:
        return {**base, "key": None}
    if seen.get("unreadable"):
        return {**base, "key": "cant_read"}

    seen_route = display(seen["route"])
    same_route = canonical(seen["route"]) == canonical(target_route)
    params = {**base["params"], "seen": seen_route, "headsign": seen.get("headsign") or ""}

    if not same_route:
        if similar_route(seen["route"], target_route):
            return {**base, "params": params, "key": "similar"}
        if ear_heard:
            # The Ear says your bus is coming, the Eye sees another one: trust the Eye, explain.
            return {**base, "params": params, "key": "disagree"}
        return {**base, "params": params, "key": "other_bus"}

    if target_headsign and seen.get("headsign") and seen["headsign"].lower() != target_headsign.lower():
        return {**base, "params": params, "key": "wrong_dir"}

    signals["eye"] = True
    if not (ear_heard or eta_ok):
        return {**base, "params": params, "key": "eye_only"}

    params.update(
        clock=CLOCK.get(seen.get("position", "centre"), 12),
        steps=STEPS.get(seen.get("size", "medium"), 10),
    )
    return {**base, "params": params, "key": "bus_here", "confirmed": True}
