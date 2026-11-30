# SunoDekho

**A voice companion that helps blind and visually impaired commuters catch the right BMTC bus in Bengaluru.**

Today a blind commuter at a bus stop asks strangers *"Yeh kaunsi bus hai?"* and hopes someone answers before the bus leaves. SunoDekho ("listen, look") runs on the phone they already own. They tell it where they want to go in Hindi, Kannada, Tamil or English; they don't need to know the bus number. It listens to the stop's announcements, reads the route boards of arriving buses through the camera, and speaks only when two independent signals agree:

> "500-D. 2 o'clock. 10 steps. Front door."

On the bus, it tells them before their stop. It never says a bus is "safe to board". The cane and the rider's judgment stay in charge.

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:3000** in Chrome. No `.env` file and no API keys are needed.

- **http://localhost:3000** is the app: a first-run setup (language, caregiver, live or demo), then three tabs: **Ride**, **Journal** and **Settings**. It installs to a phone's home screen (Add to Home Screen) and opens full screen.
- **http://localhost:3000/?demo=1** skips setup, starts at the demo stop, and shows the confidence engine's decision every second beside the phone. Use this for judging and for the video.

### Two modes, one flow

| | Demo stop | Live stop |
|---|---|---|
| Where you are | Tin Factory, a recorded 8:42 am | Your phone's GPS finds the nearest 500-D stop (within 400 m), or say or pick your stop |
| Ear | The recorded announcement | The microphone, in 6-second clips, transcribed by Sarvam; silent clips are never sent |
| Eye | Hand-labelled frames (500-DG, wrong direction, unreadable board, then yours) | The rear camera, one frame every 2 s, read by a vision model |
| ETA | Counts down from 6 minutes | No live BMTC feed exists, so it is never used as a confirming signal; the timetable frequency is shown |
| Ride | Moves one real stop every 2.5 s | Real GPS, stop by stop; warns one stop before, confirms within 120 m |

Without a vision key, live mode says so and asks the rider to have someone confirm the board: it never confirms a bus on the Ear alone.

### Journal and caregiver

Every trip is logged on the phone with time and location: waiting, announcements, wrong buses called out, boarding, each ride, arrival. The Journal tab sends today's journal or the current location to the caregiver on WhatsApp, and the rider can say *"Maa ko location bhejo"* at any time. Nothing is stored on a server.

### Try it on your phone

The microphone, camera and location need HTTPS. With the app running on your laptop:

```bash
ssh -R 80:localhost:3000 nokey@localhost.run
```

Open the `https://….lhr.life` link it prints on your phone in Chrome (Android) or Safari (iPhone). No account or install needed.

### Try the flow

1. Tap anywhere on the screen and say where you want to go: *"Mujhe Silk Board jaana hai"*. No bus number needed. You can also type it, or use a braille keyboard in the text box. (The demo puts you at the Tin Factory stop; Marathahalli, Silk Board, Bellandur, HSR and the other stops towards Silk Board all work.)
2. SunoDekho finds the bus: *"Tin Factory से Central Silk Board के लिए 500-D लीजिए। इसका इंतज़ार करूँ?"* Say *"haan"*. If you already know the bus, say it too: *"500D se Silk Board"*.
3. The stop starts playing: an announcement, then a 500-DG (similar number, not yours), then a 335-E right after your bus was announced (it trusts the camera over the speaker), then a 500-D going the wrong way, then a bus whose board can't be read, then your 500-D. Listen to what SunoDekho says for each.
4. When it confirms your bus, say *"main bus mein hoon"*. It follows the real 500-D stop list and tells you before Central Silk Board.

Anytime commands: *"phir se bolo"* (repeat), *"meri bus kahan hai"* (ETA), *"abhi kya announce hua"* (replay the announcement), *"ruko"* (pause), *"English mein bolo"* / *"Kannadadalli heli"* / *"Tamizhla pesu"* (switch language). The language button at the top also cycles Hindi, English, Kannada and Tamil.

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
pytest -q
```

## Built with

Sarvam AI (speech and language), BMTC GTFS data by Vonter (github.com/Vonter/bmtc-gtfs), Atkinson Hyperlegible and Noto Sans fonts (SIL Open Font License), FastAPI. Built for the India Runs on Voice hackathon.

Translations of Kannada and Tamil phrases should be reviewed by native speakers before a public launch.
