"""SunoDekho API and static file server.

Starts with no keys at all. Features that need a key answer with {"error": "key_not_set"} and
the browser falls back to its own speech engine and to labelled demo frames.
"""

import json
from pathlib import Path

from fastapi import FastAPI, File, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import companion, config, fusion, intent, messages, sarvam, transit, vision
from .normalize import display

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
DATA = ROOT / "data"

app = FastAPI(title="SunoDekho", docs_url="/api/docs", redoc_url=None)
app.mount("/static", StaticFiles(directory=FRONTEND), name="static")
app.mount("/data", StaticFiles(directory=DATA), name="data")


def key_not_set(service: str) -> JSONResponse:
    return JSONResponse({"error": "key_not_set", "service": service}, status_code=503)


def service_failed(service: str, detail: str) -> JSONResponse:
    return JSONResponse({"error": "service_failed", "service": service, "detail": detail}, status_code=502)


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(FRONTEND / "index.html")


# The app installs to the home screen. The service worker must be served from the root so it
# can look after every page.
@app.get("/sw.js", include_in_schema=False)
def service_worker() -> FileResponse:
    return FileResponse(FRONTEND / "sw.js", media_type="text/javascript",
                        headers={"Cache-Control": "no-cache"})


@app.get("/manifest.webmanifest", include_in_schema=False)
def manifest() -> FileResponse:
    return FileResponse(FRONTEND / "manifest.webmanifest", media_type="application/manifest+json")


@app.get("/api/status")
def status() -> dict:
    return {
        "sarvam": config.has_sarvam(),
        "vision": config.has_vision(),
        "routes": [display(r) for r in transit.known_routes()],
        "languages": messages.LANG_NAMES,
        "bcp47": messages.BCP47,
    }


@app.get("/api/messages")
def all_messages() -> dict:
    return messages.M


@app.get("/api/scene")
def scene() -> dict:
    data = json.loads((DATA / "demo_scene.json").read_text(encoding="utf-8"))
    data["has_video"] = (DATA / data.get("video", "")).is_file()
    data["has_announcement_audio"] = (DATA / data.get("announcement_audio", "")).is_file()
    return data


class UnderstandIn(BaseModel):
    text: str
    lang: str = "hi"
    expecting: str | None = None  # "yes_no" | "destination" | "route" | None
    route: str | None = None  # route already known from an earlier turn
    origin: str | None = None  # the stop the rider is at


@app.post("/api/understand")
async def understand(body: UnderstandIn) -> dict:
    """Rules first; the Sarvam LLM only when rules find nothing and a key is set."""
    result = intent.parse(body.text, body.expecting)
    result["detected_lang"] = intent.detect_script(body.text)
    result["source"] = "rules"

    route = result.get("route") or body.route
    if result["intent"] in ("set_trip", "change_route", "no") and route:
        data = transit.load_route(route)
        if data:
            result["destination"] = transit.match_stop(body.text, data)
        result["route"] = display(route)
        result["route_known"] = data is not None
    elif result["intent"] in ("set_trip", "unknown") and body.expecting == "destination" and body.route:
        data = transit.load_route(body.route)
        result["destination"] = transit.match_stop(body.text, data) if data else None
        result["route"] = display(body.route)
        result["route_known"] = data is not None
        result["intent"] = "set_trip"

    # Most riders know where they are going, not the bus number. Find the place, then the bus.
    if not route and result["intent"] in ("set_trip", "unknown"):
        for r in transit.known_routes():
            destination = transit.match_stop(body.text, transit.load_route(r))
            if destination:
                result.update(intent="set_trip", destination=destination,
                              at_origin=destination == body.origin)
                if body.origin:
                    result["suggested_routes"] = [
                        display(x) for x in transit.known_routes()
                        if transit.plan_trip(x, body.origin, destination)
                    ]
                break

    # "ठीक है" or "haan" when no yes/no question is pending: not a failure, just an acknowledgement.
    if result["intent"] in ("unknown", "set_trip") and not result.get("destination") \
            and not result.get("route") and intent.is_ack(body.text):
        result["intent"] = "ack"

    if result["intent"] == "unknown" and config.has_sarvam():
        stops = sorted({s["name"] for r in transit.known_routes()
                        for d in transit.load_route(r)["directions"] for s in d["stops"]})
        try:
            llm = await sarvam.extract_intent(body.text, stops)
        except sarvam.SarvamError:
            llm = {}
        if llm.get("intent") == "set_trip" and llm.get("route"):
            result.update(intent="set_trip", route=display(llm["route"]), source="sarvam",
                          destination=llm.get("destination"),
                          route_known=transit.load_route(llm["route"]) is not None)
    return result


class ChatIn(BaseModel):
    text: str
    lang: str = "hi"
    history: list[dict] = []
    state: dict = {}


@app.post("/api/chat")
async def chat(body: ChatIn):
    """Natural conversation through the companion model. Needs SARVAM_API_KEY; the browser
    falls back to the rule-based /api/understand when this answers key_not_set or fails."""
    if not config.has_sarvam():
        return key_not_set("sarvam")
    try:
        return await companion.respond(body.text, body.lang, body.history, body.state)
    except sarvam.SarvamError as exc:
        return service_failed("sarvam", str(exc))


class PlanIn(BaseModel):
    route: str
    destination: str
    origin: str


@app.post("/api/plan")
def plan(body: PlanIn) -> dict:
    trip = transit.plan_trip(body.route, body.origin, body.destination)
    if trip:
        return {"ok": True, "trip": trip}
    if not transit.load_route(body.route):
        return {"ok": False, "reason": "unknown_route"}
    return {"ok": False, "reason": "not_served"}


@app.get("/api/stop-name")
def stop_name(name: str, lang: str, route: str = "500D") -> dict:
    return {"name": transit.localized_stop(name, lang, transit.load_route(route))}


@app.get("/api/stops")
def stops() -> dict:
    return {"stops": transit.all_stops()}


@app.get("/api/nearest")
def nearest(lat: float, lon: float) -> dict:
    """The rider's closest stops, from the phone's GPS. Within 400 m counts as 'at the stop'."""
    found = transit.nearest_stops(lat, lon)
    at = found[0] if found and found[0]["distance_m"] <= 400 else None
    return {"at": at, "nearest": found}


class FindStopIn(BaseModel):
    text: str


@app.post("/api/find-stop")
def find_stop(body: FindStopIn) -> dict:
    return {"stop": transit.find_stop(body.text)}


class FuseIn(BaseModel):
    route: str
    headsign: str = ""
    frames: list[dict | None]
    ear_heard: bool = False
    eta_minutes: float | None = None


@app.post("/api/fuse")
def fuse(body: FuseIn) -> dict:
    return fusion.decide(body.route, body.headsign, body.frames, body.ear_heard, body.eta_minutes)


@app.post("/api/stt")
async def stt(audio: UploadFile = File(...)):
    if not config.has_sarvam():
        return key_not_set("sarvam")
    try:
        return await sarvam.speech_to_text(await audio.read(), audio.filename or "speech.wav",
                                           audio.content_type or "audio/wav")
    except sarvam.SarvamError as exc:
        return service_failed("sarvam", str(exc))


class TtsIn(BaseModel):
    text: str
    lang: str = "hi"
    speaker: str | None = None  # the demo stop's announcer and conductor use their own voices


@app.post("/api/tts")
async def tts(body: TtsIn):
    if not config.has_sarvam():
        return key_not_set("sarvam")
    try:
        return {"audio_b64": await sarvam.text_to_speech(body.text, body.lang, body.speaker), "format": "wav"}
    except sarvam.SarvamError as exc:
        return service_failed("sarvam", str(exc))


class TranslateIn(BaseModel):
    text: str
    target: str
    source: str = "en"


@app.post("/api/translate")
async def translate(body: TranslateIn):
    if not config.has_sarvam():
        return key_not_set("sarvam")
    try:
        return {"text": await sarvam.translate(body.text, body.target, body.source)}
    except sarvam.SarvamError as exc:
        return service_failed("sarvam", str(exc))


@app.post("/api/ear")
async def ear() -> dict:
    """Transcribe the stop's announcement. Sarvam when possible, the scene's transcript otherwise."""
    scene_data = scene()
    ann = scene_data["announcement"]
    if config.has_sarvam() and scene_data["has_announcement_audio"]:
        path = DATA / scene_data["announcement_audio"]
        try:
            out = await sarvam.speech_to_text(path.read_bytes(), path.name, "audio/mpeg", mode="transcribe")
            from .normalize import find_route
            heard = find_route(out["transcript"])
            return {"text": out["transcript"], "lang": out.get("language_code") or ann["lang"],
                    "routes": [display(heard)] if heard else [], "source": "sarvam"}
        except sarvam.SarvamError:
            pass
    return {"text": ann["text"], "lang": ann["lang"], "routes": ann["routes"], "source": "transcript"}


@app.post("/api/ear-live")
async def ear_live(audio: UploadFile = File(...)):
    """The Ear on a real phone: a few seconds of what the microphone heard at the stop.
    Returns any route numbers that were announced."""
    if not config.has_sarvam():
        return key_not_set("sarvam")
    try:
        out = await sarvam.speech_to_text(await audio.read(), audio.filename or "ear.wav",
                                          audio.content_type or "audio/wav", mode="codemix")
    except sarvam.SarvamError as exc:
        return service_failed("sarvam", str(exc))
    from .normalize import find_route
    text = out.get("transcript") or ""
    heard = find_route(text) if text else None
    return {"text": text, "lang": (out.get("language_code") or "en-IN").split("-")[0],
            "routes": [display(heard)] if heard else []}


@app.post("/api/vision")
async def read_board(frame: UploadFile = File(...)):
    if not config.has_vision():
        return key_not_set("vision")
    try:
        return {"buses": await vision.read_frame(await frame.read())}
    except vision.VisionError as exc:
        return service_failed("vision", str(exc))
