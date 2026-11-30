"""Understand what the rider said: set a trip, answer yes/no, or one of the anytime commands.

Rule-based first, because it is instant, works offline and never invents a route number.
When a Sarvam key is set, the LLM is consulted only if these rules find nothing.
"""

import re

from .normalize import find_route

# Order matters: the first matching command wins. Phrases cover romanised and native scripts.
COMMANDS = [
    ("switch_language", [
        r"english (mein|me|lo|alli|la) (bolo|boliye|heli|pesu|matadi)", r"speak english", r"in english",
        r"हिंदी में", r"hindi (mein|me) bolo", r"speak hindi",
        r"kannadadalli", r"ಕನ್ನಡದಲ್ಲಿ", r"speak kannada", r"kannada (mein|me) bolo",
        r"tamizh ?la", r"tamil ?la", r"தமிழில்", r"தமிழ்ல", r"speak tamil", r"tamil (mein|me) bolo",
    ]),
    ("on_board", [
        r"bus (mein|me|main) (hoon|hun|hu|baith)", r"बस में (हूँ|हूं|बैठ)", r"i'?m on the bus", r"i am on the bus",
        r"on board", r"boarded", r"bus hatti", r"ಬಸ್ ಹತ್ತಿ", r"பஸ்ல ஏறி", r"பஸ்ஸில் ஏறி", r"bus la eri",
    ]),
    ("what_was_announced", [
        r"kya announce", r"क्या (अनाउंस|घोषणा|बोला)", r"what was (just )?announced", r"announcement",
        r"ಏನು (ಅನೌನ್ಸ್|ಘೋಷಣೆ)", r"என்ன அறிவிப்பு", r"enna announce",
    ]),
    ("where_is_bus", [
        r"(meri|mera) bus kahan", r"bus kahan", r"बस कहाँ", r"बस कहां", r"where is my bus", r"how long",
        r"kitni der", r"कितनी देर", r"ನನ್ನ ಬಸ್ ಎಲ್ಲಿ", r"ಬಸ್ ಎಲ್ಲಿ", r"bus elli", r"என் பஸ் எங்கே", r"பஸ் எங்கே", r"bus enga",
    ]),
    ("repeat", [
        r"\brepeat\b", r"phir se bolo", r"फिर से बोलो", r"दोबारा", r"dobara", r"say (that )?again",
        r"ಮತ್ತೊಮ್ಮೆ", r"innondu sala", r"மீண்டும் சொல்லு", r"marupadi",
    ]),
    ("pause", [
        r"^\s*(stop|ruko|ruk jao|bas karo|chup)\b", r"^\s*(रुको|रुक जाओ|बस करो|चुप)", r"ನಿಲ್ಲಿಸು", r"நிறுத்து", r"niruthu",
    ]),
]

YES = [r"\b(haan|ha|haa|han|ji|jee|yes|yeah|yep|correct|right|ok|okay|sahi|theek)\b", r"हाँ", r"हां", r"सही", r"ठीक",
       r"\bhowdu\b", r"ಹೌದು", r"ಸರಿ", r"\baamaa?\b", r"ஆமா", r"சரி", r"\bsari\b", r"\bavunu\b", r"అవును"]
NO = [r"\b(nahi|nahin|na|no|nope|wrong|galat)\b", r"नहीं", r"ना\b", r"गलत", r"\billa\b", r"ಇಲ್ಲ", r"\billai\b", r"இல்லை", r"\bkaadu\b", r"కాదు"]

LANG_HINTS = {
    "en": r"english",
    "hi": r"hindi|हिंदी",
    "kn": r"kannada|ಕನ್ನಡ",
    "ta": r"tamil|tamizh|தமிழ்",
}


def _any(patterns: list[str], text: str) -> bool:
    return any(re.search(p, text, re.IGNORECASE) for p in patterns)


def is_ack(text: str) -> bool:
    """"ठीक है", "haan", "ok", "ಸರಿ": an acknowledgement, not an answer to a question."""
    return _any(YES, text) or _any(NO, text)


def detect_script(text: str) -> str | None:
    """Guess the rider's language from the script they spoke in (as the recogniser wrote it)."""
    if re.search(r"[ಀ-೿]", text):
        return "kn"
    if re.search(r"[஀-௿]", text):
        return "ta"
    if re.search(r"[ऀ-ॿ]", text):
        return "hi"
    return None


def parse(text: str, expecting: str | None = None) -> dict:
    """Return {intent, route?, lang?}. `expecting` is "yes_no" while a trip awaits confirmation."""
    t = text.strip()
    if not t:
        return {"intent": "silence"}

    for intent, patterns in COMMANDS:
        if _any(patterns, t):
            out = {"intent": intent}
            if intent == "switch_language":
                out["lang"] = next((code for code, p in LANG_HINTS.items() if re.search(p, t, re.I)), "en")
            return out

    route = find_route(t)
    if re.search(r"\b(change|badlo|badal)\b|बदलो|बदल", t, re.I) and route:
        return {"intent": "change_route", "route": route}

    if expecting == "yes_no":
        if _any(NO, t):
            # "nahi, 500 DG" corrects the route in the same breath.
            return {"intent": "no", "route": route} if route else {"intent": "no"}
        if _any(YES, t):
            return {"intent": "yes"}

    if route:
        return {"intent": "set_trip", "route": route}
    # No route said: the API looks for a place name and suggests the bus.
    return {"intent": "set_trip"} if expecting == "destination" else {"intent": "unknown"}
