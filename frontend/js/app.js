// SunoDekho: the conversation and the journey.
// Phases: setup -> confirm -> waiting -> boarding -> riding -> arrived.
// Anytime commands (repeat, where is my bus, what was announced, stop, change route,
// change language) work in every phase.

import { createVoice } from "./voice.js";
import { createScene } from "./scene.js";
import { signal, unlockAudio } from "./feedback.js";

const $ = (id) => document.getElementById(id);
const demo = new URLSearchParams(location.search).has("demo");
const LANG_ORDER = ["hi", "en", "kn", "ta"];

const ui = {
  device: $("device"), screen: $("screen"), talk: $("talk"), state: $("state"),
  heard: $("heard"), said: $("said"), notice: $("notice"), lang: $("lang"), langName: $("lang-name"),
  trip: $("trip"), tripRoute: $("trip-route"), tripDest: $("trip-dest"), tripMeta: $("trip-meta"),
  lamps: $("lamps"), typed: $("typed"), typedInput: $("typed-input"),
  console: $("console"), log: $("log"), play: $("scene-play"), eyeSource: $("eye-source"),
};

const s = {
  lang: localStorage.getItem("sd-lang") || "hi",
  phase: "setup",
  greeted: false,
  busy: false,
  expecting: null,          // "route" | "destination" | "yes_no" | null
  pending: {},              // route / destination being collected
  trip: null,               // {route, headsign, destination, stops, ...}
  failures: 0,
  paused: false,
  lastSaid: "",
  lastAnnouncement: null,
  earHeardAt: null,
  eta: null,
  frames: [],
  lastSpokenBus: null,
  rideTimer: null,
  history: [],              // the conversation, for the companion model
  events: [],               // what happened at the stop, so the companion can talk about it
  companionDown: false,
};

let status, M, routeData, sceneData, voice, scene;

// ---------- boot ----------
async function boot() {
  [status, M, sceneData, routeData] = await Promise.all([
    getJSON("/api/status"), getJSON("/api/messages"), getJSON("/api/scene"), getJSON("/data/route_500D.json"),
  ]);
  voice = createVoice({ sarvam: status.sarvam, bcp47: status.bcp47, onInterim: (t) => (ui.heard.textContent = t) });
  showNotice();
  setLang(s.lang, false);
  if (demo) {
    document.body.classList.add("demo");
    ui.console.hidden = false;
  }
  ui.eyeSource.textContent = status.vision && sceneData.has_video
    ? "Eye: reading the recorded video with the vision model"
    : "Eye: hand-labelled frames (vision key not set or no video)";
  scene = createScene({
    data: sceneData, video: $("video"), svg: $("scene-svg"), clock: $("scene-clock"),
    useVision: status.vision, onAnnouncement, onFrame, onEnd: () => log("decide", "The stop recording ended."),
  });
  ui.play.addEventListener("click", () => startWaiting(true));
  ui.talk.addEventListener("click", onTap);
  ui.lang.addEventListener("click", () => {
    const next = LANG_ORDER[(LANG_ORDER.indexOf(s.lang) + 1) % LANG_ORDER.length];
    setLang(next);
    reply("lang_switched");
  });
  ui.typed.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = ui.typedInput.value.trim();
    if (!text) return;
    ui.typedInput.value = "";
    s.inputMode = "typed";
    unlockAudio();
    handle(text, 1);
  });
  ui.state.textContent = "Tap anywhere to talk";
  ui.talk.querySelector("#talk-label").textContent = "Tap to talk to SunoDekho";
}

async function getJSON(url, body) {
  const res = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

function showNotice() {
  const lines = [];
  if (!status.sarvam) lines.push("<strong>Sarvam key not set:</strong> using browser voice (demo mode).");
  if (!status.vision) lines.push("<strong>Vision key not set:</strong> using demo labels.");
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition) && !status.sarvam) {
    lines.push("This browser can't recognise speech. Open it in Chrome, or type below.");
  }
  ui.notice.hidden = !lines.length;
  ui.notice.innerHTML = lines.join("<br>");
}

function setLang(lang, persist = true) {
  s.lang = lang;
  ui.langName.textContent = status.languages[lang] || lang;
  ui.lang.setAttribute("aria-label", `Language: ${status.languages[lang]}. Tap to change.`);
  document.documentElement.lang = lang;
  if (persist) localStorage.setItem("sd-lang", lang);
}

// ---------- speaking ----------
function text(key, params = {}) {
  const table = M[key];
  const template = table[s.lang] || table.en;
  return template.replace(/\{(\w+)\}/g, (_, k) => params[k] ?? "");
}

function stopName(name) {
  if (s.lang !== "kn") return name;
  for (const d of routeData.directions) for (const st of d.stops) if (st.name === name && st.name_kn) return st.name_kn;
  return name;
}

// Replies to the rider interrupt whatever is playing. Alerts from the stop (queue: true) wait
// their turn, so "your bus was announced" is never cut off by "this is 500-DG".
let alertChain = Promise.resolve();

function say(line, { state = "speaking", feel, queue = false } = {}) {
  const run = async () => {
    if (queue) {
      ui.heard.textContent = ""; // an alert from the stop, not a reply to the rider
      s.events.push(line);
    }
    remember("assistant", line);
    s.lastSaid = line;
    ui.said.textContent = line;
    setState(state);
    if (feel) signal(feel);
    await voice.speak(line, s.lang);
    if (ui.screen.dataset.state === state) setState(s.phase === "boarding" ? "confirmed" : "idle");
  };
  if (queue) return (alertChain = alertChain.then(run, run));
  alertChain = Promise.resolve();
  return run();
}

const reply = (key, params, opts) => say(text(key, params), opts);

function setState(state) {
  ui.screen.dataset.state = state;
  const labels = {
    idle: s.paused ? "Paused. Tap to talk" : idleLabel(),
    listening: "Listening",
    thinking: "Thinking",
    speaking: "Speaking",
    error: "Didn't catch that",
    confirmed: `${s.trip?.route ?? "Your bus"} is here`,
  };
  ui.state.textContent = labels[state] ?? "";
}

function idleLabel() {
  if (s.phase === "waiting") return `Waiting for ${s.trip.route}`;
  if (s.phase === "riding") return `On ${s.trip.route}`;
  if (s.phase === "arrived") return "You've arrived";
  return "Tap anywhere to talk";
}

// ---------- listening ----------
async function onTap() {
  unlockAudio();
  if (s.busy) { voice.stop(); voice.cancelListening(); return; }
  s.inputMode = "voice";
  s.paused = false;
  if (!s.greeted) {
    s.greeted = true;
    s.expecting = "destination";
    await reply("greet");
  }
  await listenOnce();
}

// After asking a question, listen again only if the rider is speaking. A rider typing or
// using a braille keyboard answers in the text box instead.
function maybeListen() {
  return s.inputMode === "voice" ? listenOnce() : undefined;
}

async function listenOnce() {
  s.busy = true;
  ui.heard.textContent = "";
  setState("listening");
  signal("listen");
  const result = await voice.listen(s.lang);
  s.busy = false;
  if (result.error) return onListenError(result.error);
  if (result.confidence > 0 && result.confidence < 0.6) {
    ui.heard.textContent = result.text;
    return failure("noise");
  }
  await handle(result.text, result.confidence);
}

async function onListenError(kind) {
  if (kind === "silence") return failure("silence");
  if (kind === "network") return reply("no_network", {}, { state: "error", feel: "error" });
  if (kind === "permission") {
    return say("I need the microphone. Allow it in the browser, then tap again.", { state: "error", feel: "error" });
  }
  return say("This browser can't recognise speech. Use Chrome, or type below.", { state: "error", feel: "error" });
}

async function failure(kind) {
  s.failures += 1;
  if (s.failures >= 2 && s.expecting !== "yes_no" && !s.trip) {
    s.failures = 0;
    await reply(s.expecting === "route" ? "spell" : "unknown_place", {}, { state: "error", feel: "error" });
  } else {
    await reply(kind, {}, { state: "error", feel: "error" });
  }
}

// ---------- understanding ----------
function remember(role, content) {
  s.history.push({ role, content });
  if (s.history.length > 24) s.history.splice(0, s.history.length - 24);
}

function scriptLang(text) {
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  return null;
}

async function handle(said, confidence = 1) {
  ui.heard.textContent = said;
  setState("thinking");
  const detected = scriptLang(said);
  if (detected && detected !== s.lang) setLang(detected);
  if (status.sarvam && !s.companionDown && (await converse(said))) return;
  return handleWithRules(said);
}

// The companion holds a natural conversation; the code checks every action it proposes.
async function converse(said) {
  const ride = s.phase === "riding" && s.trip
    ? { next_stop: s.trip.stops[Math.min(s.ridePos + 1, s.trip.stops.length - 1)].name, stops_left: s.trip.stops.length - 1 - s.ridePos }
    : null;
  const state = {
    origin: sceneData.stop,
    phase: s.phase,
    trip: s.trip && { route: s.trip.route, destination: s.trip.destination, direction: s.trip.headsign },
    pending: s.pending.trip ? { route: s.pending.trip.route, destination: s.pending.trip.destination } : null,
    eta: s.trip && s.eta !== null ? Math.max(1, Math.ceil(s.eta)) : null,
    last_announcement: s.lastAnnouncement?.text ?? null,
    ride,
    events: s.events,
  };
  let r;
  try {
    const res = await fetch("/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: said, lang: s.lang, history: s.history, state }),
    });
    if (res.status === 503) { s.companionDown = true; return false; }
    if (!res.ok) return false;
    r = await res.json();
  } catch {
    return false;
  }
  remember("user", said);
  s.failures = 0;
  const action = r.action ?? { type: "none" };

  switch (action.type) {
    case "switch_language": setLang(action.lang); break;
    case "pause": s.paused = true; break;
    case "cancel_trip": resetTrip(); break;
    case "set_destination":
      s.pending = { route: r.plan.route, destination: r.plan.destination, trip: r.plan };
      s.expecting = "yes_no";
      break;
  }

  if (action.type === "repeat" || !r.reply) await say(s.lastSaid || text("greet"));
  else await say(r.reply);

  if (action.type === "confirm_trip") return confirmTrip({ silent: true }), true;
  if (action.type === "on_board") return startRide({ silent: true }), true;
  if (s.expecting === "yes_no" || (!s.trip && action.type !== "pause")) maybeListen();
  return true;
}

function resetTrip() {
  scene.stop();
  clearInterval(s.rideTimer);
  s.trip = null;
  s.pending = {};
  s.phase = "setup";
  s.expecting = "destination";
  ui.trip.hidden = true;
  ui.device.classList.remove("arrived");
  ui.lamps.classList.remove("agree");
  setLamps({ ear: false, eye: false, eta: false });
}

async function handleWithRules(said) {
  remember("user", said);
  let r;
  try {
    r = await getJSON("/api/understand", { text: said, lang: s.lang, expecting: s.expecting, route: s.pending.route, origin: sceneData.stop });
  } catch {
    return reply("no_network", {}, { state: "error", feel: "error" });
  }
  if (r.detected_lang && r.detected_lang !== s.lang && LANG_ORDER.includes(r.detected_lang)) setLang(r.detected_lang);

  switch (r.intent) {
    case "silence": return failure("silence");
    case "switch_language": setLang(r.lang); return reply("lang_switched");
    case "repeat": return say(s.lastSaid || text("greet"));
    case "pause":
      s.paused = true;
      voice.stop();
      return reply("paused");
    case "where_is_bus":
      if (!s.trip) return reply("no_trip");
      if (s.phase === "riding") return say(rideStatus());
      return reply("eta", { route: s.trip.route, eta: Math.max(1, Math.ceil(s.eta ?? 1)) });
    case "what_was_announced": return replayAnnouncement();
    case "on_board": return startRide();
    case "yes":
      if (s.expecting === "yes_no" && s.pending.trip) return confirmTrip();
      return reply("didnt_understand");
    case "no":
      s.pending = r.route ? { route: r.route } : {};
      if (r.route || r.destination) return collect(r);
      s.expecting = "destination";
      return reply("ask_dest").then(maybeListen);
    case "change_route":
      s.pending = { route: r.route, destination: r.destination || s.trip?.destination };
      return collect({ ...r, destination: s.pending.destination });
    case "set_trip": return collect(r);
    case "ack":
      // "ठीक है" / "ok" with no question pending: gently ask what we need next.
      if (s.phase === "waiting") return reply("eta", { route: s.trip.route, eta: Math.max(1, Math.ceil(s.eta ?? 1)) });
      if (s.phase === "boarding") return say(s.lastSaid);
      if (s.phase === "riding") return say(rideStatus());
      s.expecting = "destination";
      return reply("ask_dest").then(maybeListen);
    default:
      return failure(s.expecting === "destination" ? "unknown_place" : "didnt_understand");
  }
}

async function collect(r) {
  s.failures = 0;
  if (r.route) s.pending.route = r.route;
  if (r.destination) s.pending.destination = r.destination;
  const origin = sceneData.stop;
  let suggested = false;

  if (s.pending.destination === origin) {
    s.pending = {};
    s.expecting = "destination";
    return reply("already_here", { origin: stopName(origin) }).then(maybeListen);
  }
  if (r.route_known === false) {
    s.pending = {};
    s.expecting = "destination";
    return reply("unknown_route", { route: r.route });
  }
  if (!s.pending.destination) {
    s.expecting = "destination";
    return reply("ask_dest").then(maybeListen);
  }
  if (!s.pending.route) {
    // The rider named a place, not a bus. Find the bus that goes there from here.
    const options = r.suggested_routes ?? [];
    if (!options.length) {
      s.pending = {};
      s.expecting = "destination";
      return reply("unknown_place", {}, { state: "error", feel: "error" });
    }
    s.pending.route = options[0];
    suggested = true;
  }

  const { route, destination } = s.pending;
  const plan = await getJSON("/api/plan", { route, destination, origin });
  if (!plan.ok) {
    s.pending = {};
    s.expecting = "destination";
    return reply(plan.reason, { route, dest: stopName(destination) }, { state: "error", feel: "error" });
  }
  s.pending.trip = plan.trip;
  s.expecting = "yes_no";
  await reply(suggested ? "confirm_suggest" : "confirm",
    { route: plan.trip.route, dest: stopName(destination), origin: stopName(origin) });
  return maybeListen();
}

async function confirmTrip({ silent = false } = {}) {
  const trip = s.pending.trip;
  s.trip = { ...trip, route: trip.route };
  s.pending = {};
  s.expecting = null;
  s.eta = sceneData.eta_start_minutes;
  showTrip();
  if (!silent) await reply("confirmed", { route: s.trip.route, eta: Math.ceil(s.eta) });
  startWaiting();
}

function showTrip() {
  ui.trip.hidden = false;
  ui.tripRoute.textContent = s.trip.route;
  ui.tripDest.textContent = `to ${stopName(s.trip.destination)}`;
  ui.tripMeta.textContent = `From ${stopName(s.trip.origin)} · about ${Math.max(1, Math.ceil(s.eta))} min`;
}

// ---------- waiting at the stop ----------
function startWaiting(fromButton = false) {
  if (!s.trip) {
    if (fromButton) say("Set a trip first: tap the phone and say your bus and where you're going.");
    return;
  }
  s.phase = "waiting";
  s.frames = [];
  s.earHeardAt = null;
  s.lastSpokenBus = null;
  setLamps({ ear: false, eye: false, eta: false });
  ui.lamps.classList.remove("agree");
  ui.device.classList.remove("arrived");
  ui.log.replaceChildren();
  setState("idle");
  log("decide", `Trip set: ${s.trip.route} towards ${s.trip.headsign}. Watching and listening.`);
  scene.play();
}

function onAnnouncement(ann) {
  s.lastAnnouncement = ann;
  const ours = ann.routes.some((r) => r.replace("-", "") === s.trip?.route.replace("-", ""));
  log("ear", `Heard: "${ann.text}"`);
  if (!ours || s.phase !== "waiting") return;
  s.earHeardAt = performance.now();
  setLamps({ ear: true });
  if (!s.paused) reply("announced", { route: s.trip.route, eta: Math.max(1, Math.ceil(s.eta)) }, { feel: "notice", queue: true });
}

async function onFrame(t, buses) {
  if (s.phase !== "waiting") return;
  s.eta = Math.max(0, sceneData.eta_start_minutes - t * sceneData.eta_minutes_per_second);
  ui.tripMeta.textContent = `From ${stopName(s.trip.origin)} · about ${Math.max(1, Math.ceil(s.eta))} min`;
  setLamps({ eta: s.eta <= 2 });

  // The bus that matters most: ours if visible, otherwise the closest one.
  const order = { large: 0, medium: 1, small: 2 };
  const bus = buses.find((b) => b.route && b.route.replace("-", "") === s.trip.route.replace("-", ""))
    ?? [...buses].sort((a, b) => order[a.size] - order[b.size])[0] ?? null;
  s.frames.push(bus);
  if (bus) log("eye", bus.route ? `Board reads ${bus.route} · ${bus.headsign ?? "?"} · ${bus.position}, ${bus.size}` : `A bus, board unreadable (${bus.position})`, t);

  const decision = await getJSON("/api/fuse", {
    route: s.trip.route, headsign: s.trip.headsign, frames: s.frames.slice(-3),
    ear_heard: s.earHeardAt !== null && performance.now() - s.earHeardAt < 5 * 60 * 1000,
    eta_minutes: s.eta,
  });
  setLamps({ eye: decision.signals.eye });

  if (!decision.key) { s.lastSpokenBus = null; return; }
  const id = `${decision.key}|${decision.bus?.route ?? ""}|${decision.bus?.headsign ?? ""}`;
  if (id === s.lastSpokenBus) return;
  s.lastSpokenBus = id;

  const why = { ear: decision.signals.ear, eye: decision.signals.eye, eta: decision.signals.eta };
  const lit = Object.entries(why).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(" + ") || "none";
  if (decision.confirmed) {
    log("go", `Confirmed on ${lit}. Two signals agree.`, t);
    return arrived(decision);
  }
  log("hold", `${holdReason(decision.key)} Signals: ${lit}.`, t);
  if (s.paused) return;
  const params = { ...decision.params, headsign: stopName(decision.params.headsign || "") };
  reply(decision.key, params, { feel: decision.key === "other_bus" ? undefined : "notice", queue: true });
}

function holdReason(key) {
  return {
    similar: "Similar number, different route.",
    wrong_dir: "Right number, wrong direction.",
    cant_read: "Board unreadable, not guessing.",
    eye_only: "Eye matches but nothing else agrees yet.",
    disagree: "Ear expects our bus, Eye sees another. Trusting the Eye.",
    other_bus: "Another route.",
  }[key] ?? key;
}

async function arrived(decision) {
  s.phase = "boarding";
  ui.heard.textContent = "";
  ui.lamps.classList.add("agree");
  ui.device.classList.add("arrived");
  setTimeout(() => scene.stop(), 2500);
  await say(text("bus_here", decision.params), { state: "confirmed", feel: "confirmed" });
  setState("confirmed");
}

// ---------- riding ----------
async function startRide({ silent = false } = {}) {
  if (!s.trip) return reply("no_trip");
  scene.stop();
  clearInterval(s.rideTimer);
  s.phase = "riding";
  s.ridePos = 0;
  ui.device.classList.remove("arrived");
  ui.lamps.classList.remove("agree");
  setLamps({ ear: false, eye: false, eta: false });
  if (!silent) await reply("onboard_ack", { dest: stopName(s.trip.destination) });
  updateRide();
  // Simulated GPS: one stop every 2.5 seconds along the real GTFS stop list.
  s.rideTimer = setInterval(async () => {
    s.ridePos += 1;
    const stops = s.trip.stops;
    updateRide();
    if (s.ridePos === stops.length - 2) {
      log("go", `GPS: ${stops[s.ridePos].name}. Next stop is the destination.`);
      if (!s.paused) reply("next_stop", { dest: stopName(s.trip.destination) }, { feel: "notice", queue: true });
    }
    if (s.ridePos >= stops.length - 1) {
      clearInterval(s.rideTimer);
      s.phase = "arrived";
      ui.device.classList.add("arrived");
      await reply("arrived", { dest: stopName(s.trip.destination) }, { feel: "confirmed" });
    }
  }, 2500);
}

function updateRide() {
  const stops = s.trip.stops;
  const next = stops[Math.min(s.ridePos + 1, stops.length - 1)];
  const left = stops.length - 1 - s.ridePos;
  ui.tripMeta.textContent = left > 0 ? `Next: ${stopName(next.name)} · ${left} stop${left === 1 ? "" : "s"} to go` : "Arrived";
  setState("idle");
}

function rideStatus() {
  const left = s.trip.stops.length - 1 - s.ridePos;
  return `${left} stop${left === 1 ? "" : "s"} to ${stopName(s.trip.destination)}.`;
}

// ---------- anytime ----------
async function replayAnnouncement() {
  const ann = s.lastAnnouncement;
  if (!ann) return reply("no_announcement");
  if (ann.lang === s.lang) return say(ann.text);
  if (status.sarvam) {
    try {
      const { text: translated } = await getJSON("/api/translate", { text: ann.text, target: s.lang });
      return say(translated);
    } catch { /* fall back to the original words */ }
  }
  s.lastSaid = ann.text;
  ui.said.textContent = ann.text;
  setState("speaking");
  await voice.speak(ann.text, ann.lang);
  setState("idle");
}

// ---------- signal lamps + demo log ----------
function setLamps(state) {
  for (const [signalName, on] of Object.entries(state)) {
    ui.lamps.querySelector(`[data-signal="${signalName}"]`).classList.toggle("on", Boolean(on));
  }
}

function log(kind, message, t) {
  if (!demo) return;
  const li = document.createElement("li");
  const tag = { ear: "Ear", eye: "Eye", decide: "Engine", go: "Confirm", hold: "Hold" }[kind];
  li.innerHTML = `<time>${t === undefined ? "" : `0:${String(t).padStart(2, "0")}`}</time><span class="tag ${kind}">${tag}</span><span></span>`;
  li.lastChild.textContent = message;
  ui.log.prepend(li);
}

boot().catch((err) => {
  ui.state.textContent = "SunoDekho couldn't start. Check that the server is running.";
  console.error(err);
});
