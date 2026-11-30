"""Tests for the parts that decide what a blind rider hears. Run: pytest -q"""

import pytest

from backend import fusion, intent, transit
from backend.normalize import canonical, display, find_route, similar_route


@pytest.mark.parametrize("said,expected", [
    ("Mujhe 500D se Silk Board jaana hai", "500D"),
    ("mujhe 500 डी से सिल्क बोर्ड जाना है", "500D"),
    ("paanch sau D", "500D"),
    ("पाँच सौ डी", "500D"),
    ("aidu nooru D", "500D"),
    ("ಐನೂರು ಡಿ", "500D"),
    ("ainnooru D", "500D"),
    ("five zero zero D", "500D"),
    ("five hundred D", "500D"),
    ("500-D", "500D"),
    ("५०० डी", "500D"),
    ("500 DG", "500DG"),
    ("route 335 E please", "335E"),
])
def test_find_route_in_many_languages(said, expected):
    assert find_route(said) == expected


def test_no_route_when_none_said():
    assert find_route("mujhe silk board jaana hai") is None


def test_hyphen_does_not_change_route_but_suffix_does():
    assert canonical("500-D") == canonical("500D") == "500D"
    assert display("500D") == "500-D"
    assert similar_route("500-D", "500-DG")
    assert not similar_route("500-D", "500D")


def test_stop_matching_across_scripts():
    data = transit.load_route("500-D")
    assert transit.match_stop("mujhe silk board jaana hai", data) == "Central Silk Board"
    assert transit.match_stop("सिल्क बोर्ड जाना है", data) == "Central Silk Board"
    assert transit.match_stop("ಸೆಂಟ್ರಲ್‌ ಸಿಲ್ಕ್‌ ಬೋರ್ಡ್", data) == "Central Silk Board"
    assert transit.match_stop("சில்க் போர்டு போகணும்", data) == "Central Silk Board"
    assert transit.match_stop("hebbal", data) == "Hebbala"


def test_trip_direction_comes_from_gtfs():
    trip = transit.plan_trip("500D", "Marathahalli Multiplex", "Central Silk Board")
    assert trip["headsign"] == "Central Silk Board"
    trip = transit.plan_trip("500D", "Marathahalli Multiplex", "Hebbala")
    assert trip["headsign"] == "Hebbala"


@pytest.mark.parametrize("said,expecting,expected", [
    ("haan", "yes_no", "yes"),
    ("ಹೌದು", "yes_no", "yes"),
    ("ஆமா", "yes_no", "yes"),
    ("nahi", "yes_no", "no"),
    ("ಇಲ್ಲ", "yes_no", "no"),
    ("main bus mein hoon", None, "on_board"),
    ("meri bus kahan hai", None, "where_is_bus"),
    ("abhi kya announce hua", None, "what_was_announced"),
    ("phir se bolo", None, "repeat"),
    ("ruko", None, "pause"),
    ("English mein bolo", None, "switch_language"),
    ("", None, "silence"),
])
def test_intents(said, expecting, expected):
    assert intent.parse(said, expecting)["intent"] == expected


def test_language_switch_target():
    assert intent.parse("Kannadadalli heli")["lang"] == "kn"
    assert intent.parse("Tamizhla pesu")["lang"] == "ta"


SILK = "Central Silk Board"
ours = {"route": "500-D", "headsign": SILK, "position": "right", "size": "large"}


def test_never_confirms_on_one_signal():
    d = fusion.decide("500D", SILK, [ours, ours, ours], ear_heard=False, eta_minutes=9)
    assert d["key"] == "eye_only" and not d.get("confirmed")


def test_confirms_with_two_signals_and_gives_direction():
    d = fusion.decide("500D", SILK, [ours, ours, ours], ear_heard=True, eta_minutes=9)
    assert d["key"] == "bus_here" and d["params"]["clock"] == 2 and d["params"]["steps"] == 5


def test_similar_route_is_called_out():
    dg = {**ours, "route": "500-DG"}
    assert fusion.decide("500D", SILK, [dg, dg, dg], True, 1)["key"] == "similar"


def test_wrong_direction_is_not_yours():
    back = {**ours, "headsign": "Hebbala"}
    assert fusion.decide("500D", SILK, [back, back, back], True, 1)["key"] == "wrong_dir"


def test_unreadable_board_never_guesses():
    blur = {"route": None, "position": "right", "size": "small"}
    assert fusion.decide("500D", SILK, [None, blur, blur], True, 1)["key"] == "cant_read"
    # One good frame is not a majority: keep reading, say nothing yet.
    assert fusion.decide("500D", SILK, [blur, blur, ours], True, 1)["key"] is None


def test_bus_arriving_or_leaving_stays_silent():
    assert fusion.decide("500D", SILK, [None, None, ours], True, 1)["key"] is None
    assert fusion.decide("500D", SILK, [ours, ours, None], True, 1)["key"] is None


def test_ear_and_eye_disagree_trusts_the_eye():
    other = {**ours, "route": "201-G", "headsign": "Banashankari"}
    assert fusion.decide("500D", SILK, [other, other, other], True, 1)["key"] == "disagree"


def test_rider_can_name_a_place_without_a_bus_number():
    from fastapi.testclient import TestClient
    from backend.main import app

    client = TestClient(app)
    ask = lambda text: client.post("/api/understand", json={
        "text": text, "lang": "hi", "expecting": "destination", "origin": "Marathahalli Multiplex"}).json()
    r = ask("mujhe silk board jaana hai")
    assert r["destination"] == "Central Silk Board" and r["suggested_routes"] == ["500-D"]
    assert ask("mujhe marathahalli jaana hai")["at_origin"] is True
    assert ask("mujhe koramangala jaana hai").get("destination") is None


@pytest.mark.parametrize("said,expected", [
    ("मुझे मराठाहल्ली जाना है", "Marathahalli Multiplex"),
    ("मुझे माराथहल्ली जाना है", "Marathahalli Multiplex"),
    ("i want to go to marathahalli please", "Marathahalli Multiplex"),
    ("आई वांट टू गो टू सिल्क बोर्ड", "Central Silk Board"),
    ("ನನಗೆ ಮಾರತಹಳ್ಳಿಗೆ ಹೋಗಬೇಕು", "Marathahalli Multiplex"),
    ("bellandur jaana hai", "Bellanduru Petrol Bunk"),
    ("कडुबीसनहल्ली", "Kadubisanahalli"),
])
def test_places_by_sound_in_any_script(said, expected):
    assert transit.match_stop(said, transit.load_route("500-D")) == expected


def test_acknowledgement_is_not_a_failure():
    from fastapi.testclient import TestClient
    from backend.main import app

    r = TestClient(app).post("/api/understand", json={"text": "ठीक है", "lang": "hi", "expecting": "destination", "origin": "Tin Factory"}).json()
    assert r["intent"] == "ack"


def test_companion_actions_are_checked_against_bmtc_data():
    from backend import companion

    state = {"origin": "Tin Factory", "pending": None}
    ok = companion.validate({"reply": "Tin Factory se Silk Board ke liye 500-D.", "action": {"type": "set_destination", "destination": "Silk Board"}}, state)
    assert ok["action"] == {"type": "set_destination", "destination": "Central Silk Board"} and ok["plan"]["route"] == "500-D"

    # A place the model made up, or one 500-D can't reach from here, does nothing.
    assert companion.validate({"reply": "x", "action": {"type": "set_destination", "destination": "Koramangala"}}, state)["action"]["type"] == "none"

    # It can't confirm a trip nobody suggested.
    assert companion.validate({"reply": "x", "action": {"type": "confirm_trip"}}, state)["action"]["type"] == "none"

    # It is never allowed to say a bus is safe to board.
    assert companion.validate({"reply": "Yes it's safe to board now", "action": {"type": "none"}}, state)["reply"] == ""


def test_companion_reply_parsing_is_forgiving():
    from backend import companion

    assert companion._parse('Sure! {"reply": "Haan ji", "action": {"type": "none"}}')["reply"] == "Haan ji"
    assert companion._parse("Bas thodi der aur, main yahin hoon.")["action"] == {"type": "none"}


def test_chat_without_key_falls_back():
    from fastapi.testclient import TestClient
    from backend.main import app

    assert TestClient(app).post("/api/chat", json={"text": "theek hai"}).status_code == 503


# ---------- live mode: GPS, stop lookup, app install ----------
def _client():
    from fastapi.testclient import TestClient
    from backend.main import app
    return TestClient(app)


def test_nearest_stop_from_gps():
    # Standing at Tin Factory's coordinates puts the rider at Tin Factory.
    from backend import transit
    tin = next(s for s in transit.all_stops() if s["name"] == "Tin Factory")
    r = _client().get(f"/api/nearest?lat={tin['lat']}&lon={tin['lon']}").json()
    assert r["at"]["name"] == "Tin Factory"
    assert r["at"]["distance_m"] == 0


def test_far_away_is_not_at_a_stop():
    r = _client().get("/api/nearest?lat=28.61&lon=77.21").json()  # Delhi
    assert r["at"] is None
    assert r["nearest"][0]["distance_m"] > 1_000_000


def test_find_stop_any_script():
    c = _client()
    assert c.post("/api/find-stop", json={"text": "main Tin Factory pe hoon"}).json()["stop"] == "Tin Factory"
    assert c.post("/api/find-stop", json={"text": "मैं मराठाहल्ली पर हूँ"}).json()["stop"].startswith("Marathahalli")
    assert c.post("/api/find-stop", json={"text": "kuch nahi"}).json()["stop"] is None


def test_every_stop_listed_once():
    stops = _client().get("/api/stops").json()["stops"]
    names = [s["name"] for s in stops]
    assert len(names) == len(set(names)) > 30


def test_app_installs():
    c = _client()
    assert c.get("/manifest.webmanifest").json()["display"] == "standalone"
    assert c.get("/sw.js").status_code == 200
    assert c.get("/static/icons/icon-512.png").status_code == 200


def test_live_ear_without_key():
    r = _client().post("/api/ear-live", files={"audio": ("a.wav", b"RIFF", "audio/wav")})
    assert r.status_code == 503
