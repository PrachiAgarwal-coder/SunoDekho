<p align="center"><img src="docs/screens.png" alt="SunoDekho screens: opening, greeting, wrong buses refused, your bus confirmed, riding stop by stop, caregiver journal" width="100%"></p>

# SunoDekho · सुनो देखो

**A voice-first companion that helps blind and low-vision commuters catch the right BMTC bus in Bengaluru, in Hindi, Kannada, Tamil or English.**

> "SunoDekho! आपकी बस आ गई है। 500-D, 2 बजे की तरफ़, 10 कदम, आगे का दरवाज़ा।"

Built for **India Runs on Voice** (Scaler × Wispr Flow), theme *Everyday access for all*.

| | |
|---|---|
| ▶ **Demo video (3 min)** | `DEMO_VIDEO_LINK` |
| 🌐 **Try it live, no keys needed** | **https://sunodekho.onrender.com/?demo=1** (free server: the first visit can take ~50 s to wake up) |
| 🖥 **Run it yourself** | `docker compose up --build` → http://localhost:3000/?demo=1 |

## The problem

At a Bengaluru bus stop, a blind commuter can't read the lit route board on the front of a bus, and the stop announcement, when there is one, is drowned out by traffic. Today they ask strangers *"Yeh kaunsi bus hai?"* and hope someone answers before the bus leaves. A near-miss like **500-DG** instead of **500-D** takes them across the city.

## What SunoDekho does

1. **One touch anywhere** opens it. It finds the stop from GPS and greets the rider: *"Namaste! Aap Tin Factory stop par hain. Kahan jaana hai?"*
2. **Say a place, not a bus number.** *"Mujhe Marathahalli jaana hai"* → it finds 500-D from real BMTC data. Hindi, Kannada, Tamil, English and any mix; it answers in whatever language the rider speaks.
3. **Three senses watch the stop:** the **Ear** hears announcements and conductors, the **Eye** reads each bus's route board and direction through the camera, the **ETA** knows when the bus is due.
4. **It never guesses.** Similar number, a different bus right after an announcement, the right number going the wrong way, a board it can't read: each is called out and refused. Your bus is confirmed only when **two signals agree**, with one long buzz, a full-screen green alert, a clock direction and a step count.
5. **On the bus** it follows the real stop list, warns one stop before yours, and says when you've arrived.
6. **A journal for family:** every step is logged with time and place, and *"Maa ko location bhejo"* sends it on WhatsApp.

It never says a bus is "safe to board". The cane and the rider's judgment stay in charge.

## Try it in 60 seconds (for judges)

Open the live link or `http://localhost:3000/?demo=1` in **Chrome on a laptop**, sound on:

1. Click anywhere. Listen to the greeting.
2. Type (or say) **"mujhe marathahalli jaana hai"**, then **"haan"**.
3. Watch the demo stop for 30 seconds: station chime, buses pulling in, conductors shouting. Four wrong buses get refused with reasons; then the screen turns green for your 500-D. The right-hand panel shows the engine's decision every second.
4. Click **I'm on the bus**, ride to Marathahalli, then open **Journal**.

## Run it

```bash
docker compose up --build
```

Open **http://localhost:3000**. No `.env` and no keys needed: without keys it uses the browser's speech and voices and the labelled demo stop. Add `SARVAM_API_KEY` to `.env` (copy `.env.example`) for Sarvam's Indian voices, code-mixed speech recognition and natural conversation.

### Deploy (free, one click)

The repo includes `render.yaml`. On [Render](https://render.com): **New → Blueprint →** pick this repo → paste the Sarvam key when asked (optional) → **Apply**. Render builds the same Docker image and serves it over HTTPS, so microphone and location work on phones.

### Two modes, one flow

| | Demo stop | Live stop |
|---|---|---|
| Where you are | Tin Factory, a recorded morning with sound | Your phone's GPS finds the nearest 500-D stop (within 400 m), or say or pick your stop |
| Ear | Station announcement and conductors | The microphone, in 6-second clips, transcribed by Sarvam; silent clips are never sent |
| Eye | Labelled frames: 500-DG, 335-E, wrong direction, glare, then yours | The rear camera, one frame every 2 s, read by a vision model |
| ETA | Counts down from 6 minutes | No live BMTC feed exists, so it is never used as proof; the timetable frequency is shown |
| Ride | One real stop every 2.5 s | Real GPS, stop by stop; warns one stop before, confirms within 120 m |

Phones start in live mode, laptops at the demo stop. Without a vision key, live mode says so and asks the rider to have someone confirm the board: it never confirms a bus on the Ear alone.

## A companion, not a form

With a Sarvam key, a language model holds the conversation (`backend/companion.py`). It gets the chat history and live context (the rider's stop, trip, ETA, last announcement, the real stops ahead) and replies like a friend who knows the buses, in the rider's own mix of Hindi, Kannada, Tamil and English: "theek hai", "kitni der aur?", "bore ho raha hoon", "kya main sahi stop pe hoon?" all get natural answers.

The model talks; the code decides. Every action it proposes (set a destination, confirm the trip, "I'm on the bus") is checked against BMTC data before anything happens. It cannot confirm a trip nobody suggested, cannot invent a stop, and is never allowed to say a bus is safe to board. Which bus is the rider's is decided only by the confidence engine. Without a key, or if the model is unreachable, SunoDekho falls back to its rule-based understanding.

## Demo mode vs full mode

| | Demo mode (no keys) | Full mode |
|---|---|---|
| Hearing the rider | Browser speech recognition (Chrome) | Sarvam Saaras v3, code-mixed Indian speech |
| Speaking | Browser voices | Sarvam Bulbul v3 voices in 11 languages |
| Conversation | Rule-based replies | Natural conversation with the Sarvam LLM, every action checked by code |
| Understanding | Rules: route numbers in 5 languages and scripts, stop names matched by sound in any script (मराठाहल्ली = Marathahalli), yes/no, commands | Same rules, plus a Sarvam LLM fallback for anything the rules miss |
| Reading bus boards | Hand-labelled frames in `data/demo_scene.json` | Any OpenAI-compatible vision model reading `data/bus_video.mp4` |
| Announcements | Transcript in `data/demo_scene.json` | Sarvam transcribes `data/announcement.mp3` |

When a key is missing, Settings → Services shows what is off, and the app keeps working.

### Adding keys

```bash
cp .env.example .env     # then edit .env
docker compose up --build
```

- `SARVAM_API_KEY` from https://dashboard.sarvam.ai
- `VISION_API_KEY` for an OpenAI-compatible vision model. Optional: `VISION_API_BASE` (default `https://api.openai.com/v1`) and `VISION_MODEL` (default `gpt-4o`). A free Gemini key from Google AI Studio works with `VISION_API_BASE=https://generativelanguage.googleapis.com/v1beta/openai` and the current Flash model name.

## How it decides (the confidence engine)

`backend/fusion.py` is the part that keeps riders safe. Three signals:

- **Ear**: the route was heard in a public announcement.
- **Eye**: the route number *and* direction were read off the bus board, majority vote over 3 frames.
- **ETA**: the timetable says the bus is due within 2 minutes.

The Eye is required. The Ear and the ETA can each support it, but even both together cannot confirm a bus the Eye has not read. The ETA counts only in the demo, where the arrival time is simulated. At a live stop no live BMTC feed exists, so the two signals are always the **Eye and the Ear**.

A bus is "yours" only when the Eye matches route and direction **and** at least one other signal agrees. Everything else gets a specific short sentence or silence:

| What the camera sees | What SunoDekho says |
|---|---|
| Your route, right direction, plus Ear or ETA | "500-D. 2 o'clock. 10 steps. Front door." (long vibration) |
| Your route, but only the Eye agrees | "Looks like 500-D. Checking, wait." |
| Same number, different suffix (500-DG) | "This is 500-DG, not yours." |
| Your route, going the other way | "500-D, but going to Hebbala. Not yours." |
| Board unreadable for 2 frames | "A bus is coming, I can't read it yet. Wait." |
| Another route while the Ear expects yours | "This is 201-G. 500-D isn't here yet." |
| A bus arriving or leaving (fewer than 2 matching frames) | Nothing yet |

**When the signals disagree, the Eye wins and the bus is not confirmed.** If the announcement says 500-D but the board reads 201-G, the rider hears that this is 201-G and that 500-D isn't here yet. An announcement counts for 5 minutes after it is heard.

**Known gaps**
- If the board gives the route number but no destination, the direction check is skipped, and the bus can be confirmed on the number plus one other signal. It could then be the right route going the wrong way.
- The Ear hears that a route was announced, not which direction it is going or which bus was meant. Agreement is evidence, not proof, which is why SunoDekho never says a bus is safe to board.

## Real BMTC data

`data/route_500D.json` holds all 72 stops of route 500-D (Central Silk Board ⇔ Hebbala), both directions, with Kannada stop names, extracted from the BMTC GTFS feed by `scripts/extract_route.py`. Note that BMTC writes routes with a hyphen ("500-D"), so SunoDekho treats 500D and 500-D as the same route, while 500-DG, 500-DC and 500-DJ (which all stop at Marathahalli Multiplex) are different routes.

To add another route:

```bash
python scripts/extract_route.py path/to/bmtc.zip 335-E data/route_335E.json
```

The GTFS feed is unofficial and its timetables are approximate, so ETAs are always said as "about". Live bus positions are not public yet; the demo simulates them.

## Use your own recording

Replace the demo with a real stop:

1. Record buses arriving at chest height and save it as `data/bus_video.mp4` (keep it under 20 MB).
2. Save an announcement as `data/announcement.mp3`.
3. Edit `data/demo_scene.json`: the stop name, the announcement text and time, and for each second of video the buses visible (`route`, `headsign`, `position`, `size`; `route: null` for an unreadable board).

With `VISION_API_KEY` set, the Eye reads the video frames itself and the labels are only a fallback.

## Project layout

```
backend/
  main.py        API and static files (FastAPI)
  fusion.py      the confidence engine
  normalize.py   route numbers from speech in Hindi, Kannada, Tamil, Telugu, English
  intent.py      what the rider said: trip, yes/no, anytime commands
  transit.py     stops, directions and stop names from GTFS
  phonetic.py    matches place names by sound in any Indian script
  companion.py   natural conversation through the Sarvam LLM, with every action checked
  messages.py    everything SunoDekho says, in 4 languages
  sarvam.py      Sarvam speech-to-text, text-to-speech, translation, chat
  vision.py      reading bus boards from a camera frame
frontend/
  index.html, css/app.css
  js/app.js      the conversation and the journey
  js/voice.js    listening and speaking (Sarvam or browser)
  js/scene.js    the bus stop simulation and camera view
  js/feedback.js vibration patterns and sounds
data/            route 500-D and the demo scene
scripts/         GTFS extraction
tests/           pytest suite for the parts that decide what a rider hears
```

## Accessibility

- The whole screen is one button; it works with TalkBack's double-tap.
- Every state has its own vibration pattern and sound: one soft buzz when listening, one long buzz when your bus is confirmed, three buzzes for an error.
- Large captions in Atkinson Hyperlegible (designed for low vision) and Noto Sans in the rider's script, on high-contrast black and yellow.
- The text box accepts typing and TalkBack's braille keyboard, for when it's too noisy to speak.

## Tests

```bash
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest -q
```

All 55 tests pass (checked on 1 January 2027 with Python 3.13). They are automated checks of the decision code, mostly unit tests, and run in about a second with no API keys. pytest counts each example phrase as one test, so the 55 come from 26 test functions:

| What is tested | Tests |
|---|---|
| Understanding phrases: 13 route-number phrases, 12 rider intents and 7 place names, in several languages and scripts | 32 |
| The confidence engine: when a bus is confirmed, refused or left unspoken | 7 |
| Route, stop and language rules | 5 |
| API endpoints, called in-process: understanding a request, GPS and stop lookup, app install, missing keys | 9 |
| The companion: its proposed actions are checked against BMTC data, and its replies are parsed safely | 2 |

**What the tests do not show.** They feed the confidence engine hand-written board readings, so they check its rules and not how well the camera or microphone works. No test calls the real speech, language or vision models. This repository has no measurement of how often boards are read correctly, how often announcements are heard correctly, or how often the right bus is confirmed at a real stop, and no record of a trial with blind commuters.

## Built with

Sarvam AI (speech and language), BMTC GTFS data by Vonter (github.com/Vonter/bmtc-gtfs), Atkinson Hyperlegible and Noto Sans fonts (SIL Open Font License), FastAPI. Built for the India Runs on Voice hackathon.

Translations of Kannada and Tamil phrases should be reviewed by native speakers before a public launch.
