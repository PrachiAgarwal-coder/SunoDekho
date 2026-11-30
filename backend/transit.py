"""Route knowledge from BMTC GTFS: which stops a route serves, in which direction, and roughly when."""

import difflib
import math
import json
import re
from functools import lru_cache
from pathlib import Path

from .normalize import canonical
from .phonetic import sound_key

DATA_DIR = Path(__file__).resolve().parent.parent / "data"

# How riders actually say the big stops on 500-D, in scripts the GTFS feed does not carry.
SPOKEN_ALIASES = {
    "Central Silk Board": ["silk board", "silkboard", "सिल्क बोर्ड", "सिल्क बोर्ड़", "சில்க் போர்டு", "சில்க் போர்ட்", "ಸಿಲ್ಕ್ ಬೋರ್ಡ್", "సిల్క్ బోర్డ్"],
    "Hebbala": ["hebbal", "hebbala", "हेब्बाल", "हेब्बल", "ஹெப்பாள்", "ஹெப்பால்", "ಹೆಬ್ಬಾಳ", "హెబ్బాల్"],
    "Marathahalli Multiplex": ["marathahalli", "marathalli", "मराठाहल्ली", "मारथहल्ली", "मराठहल्ली", "மாரத்தஹள்ளி", "ಮಾರತಹಳ್ಳಿ"],
    "KR Pura Railway Station": ["kr puram", "k r puram", "kr pura", "केआर पुरम", "के आर पुरम", "கே ஆர் புரம்", "ಕೆಆರ್ ಪುರ", "ಕೆ ಆರ್ ಪುರ"],
    "Tin Factory": ["tin factory", "टिन फैक्ट्री", "டின் ஃபேக்டரி", "ಟಿನ್ ಫ್ಯಾಕ್ಟರಿ"],
    "Bellanduru Petrol Bunk": ["bellandur", "bellanduru", "बेलंदूर", "बेल्लंदूर", "பெல்லந்தூர்", "ಬೆಳ್ಳಂದೂರು"],
    "Depot-25 HSR Layout": ["hsr layout", "hsr", "एचएसआर", "எச்எஸ்ஆர்", "ಎಚ್ಎಸ್ಆರ್"],
    "Agara Junction": ["agara", "अगरा", "அகரா", "ಅಗರ"],
    "Ibbalur": ["ibbalur", "इब्बलूर", "இப்பலூர்", "ಇಬ್ಬಲೂರು"],
    "Nagawara Junction": ["nagawara", "nagavara", "नागवारा", "நாகவாரா", "ನಾಗವಾರ"],
    "Manyatha Tech Park": ["manyata", "manyatha", "मान्यता", "மான்யதா", "ಮಾನ್ಯತಾ"],
    "ECO Space (Intel)": ["ecospace", "eco space", "intel", "इकोस्पेस", "ஈகோஸ்பேஸ்", "ಇಕೋ ಸ್ಪೇಸ್"],
    "Kadubisanahalli": ["kadubeesanahalli", "kadubisanahalli", "कडुबीसनहल्ली", "ಕಾಡುಬಿಸನಹಳ್ಳಿ"],
    "Mahadevapura Ring Road": ["mahadevapura", "महादेवपुरा", "மகாதேவபுரா", "ಮಹದೇವಪುರ"],
    "HBR Layout": ["hbr layout", "hbr", "एचबीआर", "ಹೆಚ್‌ಬಿಆರ್"],
    "Kalyananagara": ["kalyan nagar", "kalyananagar", "कल्याण नगर", "கல்யாண் நகர்", "ಕಲ್ಯಾಣನಗರ"],
}

_FILLER = re.compile(r"\b(central|junction|ring road|bridge|signal|station|railway|layout|road)\b")


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", text.lower())).strip()


@lru_cache(maxsize=None)
def load_route(route: str) -> dict | None:
    path = DATA_DIR / f"route_{canonical(route)}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def known_routes() -> list[str]:
    return sorted(p.stem.replace("route_", "") for p in DATA_DIR.glob("route_*.json"))


def _all_stop_names(route_data: dict) -> list[dict]:
    seen, out = set(), []
    for d in route_data["directions"]:
        for s in d["stops"]:
            if s["name"] not in seen:
                seen.add(s["name"])
                out.append(s)
    return out


def match_stop(text: str, route_data: dict, cutoff: float = 0.8) -> str | None:
    """Find which stop of this route an utterance mentions. Returns the GTFS stop name."""
    said = _norm(text)
    stops = _all_stop_names(route_data)

    # 1. Spoken aliases, any script, plain substring.
    for name, aliases in SPOKEN_ALIASES.items():
        if any(s["name"] == name for s in stops) and any(_norm(a) in said for a in aliases):
            return name
    # 2. Kannada names straight from GTFS translations.
    for s in stops:
        if s["name_kn"] and _norm(s["name_kn"]) in said:
            return s["name"]
    # 3. English names, with filler words removed, as a substring.
    for s in stops:
        core = _norm(_FILLER.sub(" ", s["name"].lower()))
        if core and core in said:
            return s["name"]

    # 4. By sound, in any script: "मराठाहल्ली", "maratahalli", "ಮಾರತಹಳ್ಳಿ" all reach Marathahalli.
    heard = sound_key(text).split()
    best, best_score = None, 0.0
    for s in stops:
        candidates = [_FILLER.sub(" ", s["name"].lower()), s["name"]]
        candidates += SPOKEN_ALIASES.get(s["name"], [])
        for cand in candidates:
            key = sound_key(cand)
            if len(key) < 3:
                continue
            n = len(key.split())
            for i in range(len(heard)):
                chunk = " ".join(heard[i : i + n])
                score = difflib.SequenceMatcher(None, key, chunk).ratio()
                if score > best_score:
                    best, best_score = s["name"], score
    return best if best_score >= cutoff else None


def plan_trip(route: str, origin: str, destination: str) -> dict | None:
    """Pick the direction where destination comes after origin. None if the route can't do it."""
    data = load_route(route)
    if not data:
        return None
    for d in data["directions"]:
        names = [s["name"] for s in d["stops"]]
        if origin in names and destination in names:
            o, t = names.index(origin), names.index(destination)
            if t > o:
                ride = d["stops"][o : t + 1]
                return {
                    "route": data["route"],
                    "headsign": d["headsign"],
                    "origin": origin,
                    "destination": destination,
                    "stops": ride,
                    "ride_minutes": round((ride[-1]["offset_s"] - ride[0]["offset_s"]) / 60),
                    "headway_minutes": max(3, round(20 * 60 / max(d["daily_trips"], 1))),
                }
    return None


def serves(route: str, destination: str) -> bool:
    data = load_route(route)
    return bool(data) and any(
        destination == s["name"] for d in data["directions"] for s in d["stops"]
    )


def localized_stop(name: str, lang: str, route_data: dict | None = None) -> str:
    """Kannada riders hear the Kannada stop name; everyone else hears the English one."""
    if lang == "kn" and route_data:
        for s in _all_stop_names(route_data):
            if s["name"] == name and s["name_kn"]:
                return s["name_kn"]
    return name


def _distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def all_stops() -> list[dict]:
    """Every stop on every known route, once each, in route order."""
    seen, out = {}, []
    for route in known_routes():
        data = load_route(route)
        for d in data["directions"]:
            for s in d["stops"]:
                if s["name"] not in seen:
                    seen[s["name"]] = {"name": s["name"], "name_kn": s.get("name_kn"),
                                       "lat": s["lat"], "lon": s["lon"], "routes": []}
                    out.append(seen[s["name"]])
                if data["route"] not in seen[s["name"]]["routes"]:
                    seen[s["name"]]["routes"].append(data["route"])
    return out


def nearest_stops(lat: float, lon: float, limit: int = 3) -> list[dict]:
    stops = [{**s, "distance_m": round(_distance_m(lat, lon, s["lat"], s["lon"]))} for s in all_stops()]
    return sorted(stops, key=lambda s: s["distance_m"])[:limit]


def find_stop(text: str) -> str | None:
    """Which stop on any known route does this utterance name?"""
    for route in known_routes():
        name = match_stop(text, load_route(route))
        if name:
            return name
    return None
