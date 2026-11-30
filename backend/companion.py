"""The travel companion: natural conversation, held by a language model, fenced in by code.

The model talks. The code decides. Every action the model proposes (a destination, a confirmed
trip, "I'm on the bus") is checked against BMTC data before anything happens, and the model never
decides which bus is the rider's: that stays in fusion.py.
"""

import json

from . import sarvam, transit
from .messages import LANG_NAMES
from .normalize import display

ACTIONS = {"none", "set_destination", "confirm_trip", "cancel_trip", "on_board", "switch_language", "pause", "repeat"}

SYSTEM = """You are SunoDekho, a warm, calm travel companion for a blind or visually impaired commuter \
in Bengaluru. You speak into one earbud while they stand at a noisy bus stop or ride a BMTC bus.

How you talk:
- Reply in the rider's language and script: {lang_name}. If they mix Hindi and English, mix the same way.
- Short: one or two sentences, under 25 words. They are listening, not reading.
- Warm and human, like a friend who knows the buses. Acknowledge feelings ("I'm here, I'll tell you the moment it comes").
- Use only the facts in CONTEXT. Never invent a bus, an arrival time or a stop.
- Never say a bus is safe to board, or that it is safe to cross. Never claim to see or hear something CONTEXT does not report.
- You only know route 500-D. For other places, say kindly you don't know a bus there yet and name a few stops you do know.
- Spoken route numbers: say "500-D".

What you can do (put it in "action"):
- set_destination: the rider named a place. "destination" must be copied exactly from CONTEXT's stop lists. \
In the reply, suggest the bus from CONTEXT ("Tin Factory se Silk Board ke liye 500-D. Iska intezaar karun?").
- confirm_trip: ONLY when a suggestion is pending in CONTEXT and the rider agrees (haan, theek hai, ok, chalo, yes...).
- cancel_trip: the rider wants to change or cancel.
- on_board: the rider says they got on the bus.
- switch_language: the rider asks for another language. Set "lang" to hi, en, kn or ta.
- pause: the rider wants quiet. repeat: they want the last thing said again.
- none: just talking, reassuring or answering a question.

If the rider just says "theek hai" or "ok" with nothing pending, don't interrogate them; respond like a companion \
and, if no trip is set, invite them to say where they're headed, with two or three example places.

Reply with JSON only, no other text:
{{"reply": "...", "action": {{"type": "...", "destination": null, "lang": null}}}}

CONTEXT:
{context}"""


def build_context(state: dict) -> dict:
    """The facts the model may use. Stop lists come from GTFS, from the rider's stop onwards."""
    origin = state.get("origin")
    route = transit.load_route("500D")
    ahead = {}
    for d in route["directions"]:
        names = [s["name"] for s in d["stops"]]
        if origin in names:
            ahead[f"500-D towards {d['headsign']}"] = names[names.index(origin) + 1:]
    return {
        "rider_is_at": origin,
        "phase": state.get("phase"),
        "trip": state.get("trip"),
        "suggestion_pending": state.get("pending"),
        "bus_eta_minutes": state.get("eta"),
        "last_announcement": state.get("last_announcement"),
        "ride": state.get("ride"),
        "recent_events": state.get("events", [])[-6:],
        "stops_reachable_from_here": ahead,
    }


async def respond(text: str, lang: str, history: list[dict], state: dict) -> dict:
    """Returns {"reply", "action", "plan"?}. Raises sarvam.SarvamError when the model is unavailable."""
    context = build_context(state)
    system = SYSTEM.format(lang_name=LANG_NAMES.get(lang, "English"),
                           context=json.dumps(context, ensure_ascii=False, indent=1))
    messages = [{"role": "system", "content": system}]
    for turn in history[-10:]:
        if turn.get("role") in ("user", "assistant") and turn.get("content"):
            messages.append({"role": turn["role"], "content": turn["content"][:400]})
    messages.append({"role": "user", "content": text})

    raw = await sarvam.chat(messages, max_tokens=300)
    out = _parse(raw)
    return validate(out, state)


def _parse(raw: str) -> dict:
    try:
        start, end = raw.find("{"), raw.rfind("}")
        data = json.loads(raw[start:end + 1])
    except ValueError:
        # The model answered in plain text: still a usable reply, with no action.
        return {"reply": raw.strip()[:300], "action": {"type": "none"}}
    action = data.get("action") or {}
    if isinstance(action, str):
        action = {"type": action}
    return {"reply": str(data.get("reply", "")).strip(), "action": action}


def validate(out: dict, state: dict) -> dict:
    """Check the model's proposed action against BMTC data. Anything unverifiable becomes "none"."""
    action = out.get("action") or {}
    kind = action.get("type") if action.get("type") in ACTIONS else "none"
    clean = {"type": kind}
    result = {"reply": out.get("reply", ""), "action": clean}

    if kind == "set_destination":
        route = transit.load_route("500D")
        dest = transit.match_stop(str(action.get("destination") or ""), route)
        origin = state.get("origin")
        plan = transit.plan_trip("500D", origin, dest) if dest and origin else None
        if plan:
            clean["destination"] = dest
            result["plan"] = plan
        else:
            result["action"] = {"type": "none"}
            result["unverified_destination"] = action.get("destination")
    elif kind == "confirm_trip":
        if not state.get("pending"):
            result["action"] = {"type": "none"}
    elif kind == "switch_language":
        lang = action.get("lang")
        if lang in LANG_NAMES:
            clean["lang"] = lang
        else:
            result["action"] = {"type": "none"}

    # A last guard on what gets spoken.
    lowered = result["reply"].lower()
    if "safe to board" in lowered or "safe to cross" in lowered:
        result["reply"] = ""
    if result.get("plan"):
        result["plan"]["route"] = display(result["plan"]["route"])
    return result
