// SunoDekho app: first-run setup, the ride (talk, wait, board, ride, arrive), the journal and settings.
// Phases of a ride: setup -> confirm -> waiting -> boarding -> riding -> arrived.
// Two modes share one flow: "live" uses the phone's GPS, microphone and camera; "demo" plays the
// recorded Tin Factory stop. The confidence engine on the server decides in both.

import { createVoice, speakAsStop } from "./voice.js";
import { createScene } from "./scene.js";
import { signal, unlockAudio, setHaptics, stopSound } from "./feedback.js";
import { settings, journal, clock, mapLink, caregiverMessage, whatsappLink, getLastFix } from "./store.js";
import { createLocator, createEar, createEye, distanceM } from "./live.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const showEngine = params.has("demo");
const LANG_ORDER = ["hi", "en", "kn", "ta"];

const ui = {
  app: $("app"), splash: $("splash"), notice: $("notice"),
  modeChip: $("mode-chip"), lang: $("lang"), langName: $("lang-name"),
  rideView: $("view-ride"), whereLabel: $("where-label"), whereName: $("where-name"), picker: $("stop-picker"),
  journey: $("journey"), tripRoute: $("trip-route"), tripDest: $("trip-dest"), tripMeta: $("trip-meta"),
  cam: $("cam"), video: $("video"), sceneSvg: $("scene-svg"), vpTag: $("vp-tag"), clock: $("scene-clock"), play: $("scene-play"),
  lamps: $("lamps"), lampSub: { ear: $("lamp-ear-sub"), eye: $("lamp-eye-sub"), eta: $("lamp-eta-sub") },
  feed: $("feed"), orb: document.querySelector(".orb"),
  arrival: $("arrival"), arrRoute: $("arr-route"), arrDest: $("arr-dest"), arrArrow: $("arr-arrow"),
  arrClock: $("arr-clock"), arrSteps: $("arr-steps"), arrAgree: $("arr-agree"),
  stops: $("stops"), btnOnboard: $("btn-onboard"), btnEnd: $("btn-end"),
  talkArea: $("talk-area"), talk: $("talk"), state: $("state"), heard: $("heard"), said: $("said"),
  typed: $("typed"), typedInput: $("typed-input"),
  journalList: $("journal-list"), journalEmpty: $("journal-empty"), journalSub: $("journal-sub"),
  console: $("console"), log: $("log"), eyeSource: $("eye-source"),
};

const s = {
  lang: settings.lang,
  phase: "setup",
  greeted: false,
  busy: false,
  expecting: null,          // "route" | "destination" | "origin" | "yes_no" | null
  pending: {},
  trip: null,
  origin: null,             // the stop the rider is at
  originSource: null,       // "gps" | "picked" | "demo"
  failures: 0,
  paused: false,
  lastSaid: "",
  lastAnnouncement: null,
  earHeardAt: null,
  eta: null,
  frames: [],
  lastSpokenBus: null,
  rideTimer: null,
  ridePos: 0,
  nextStopWarned: false,
  history: [],
  events: [],
  companionDown: false,
  inputMode: "voice",
  startedAt: 0,
};

let status, M, routeData, sceneData, allStops, voice, scene, locator, ear, eye;

// ====================================================================== boot
async function boot() {
  [status, M, sceneData, routeData, { stops: allStops }] = await Promise.all([
    getJSON("/api/status"), getJSON("/api/messages"), getJSON("/api/scene"),
    getJSON("/data/route_500D.json"), getJSON("/api/stops"),
  ]);
  // Phones start live (GPS, microphone, camera). Laptops start at the demo stop, since nobody
  // carries a laptop to a bus stop. ?demo=1 always starts at the demo stop.
  const touch = matchMedia("(pointer: coarse)").matches;
  if (showEngine) settings.save({ mode: "demo" });
  else if (!settings.mode) settings.save({ mode: touch ? "live" : "demo" });
  setHaptics(settings.haptics);
  voice = createVoice({
    sarvam: status.sarvam, bcp47: status.bcp47,
    onInterim: (t) => (ui.heard.textContent = t),
    onLevel: (rms) => ui.orb.style.setProperty("--lvl", Math.min(1, rms * 7).toFixed(3)),
  });
  drawDial();
  scene = createScene({
    data: sceneData, video: ui.video, svg: ui.sceneSvg, clock: ui.clock,
    useVision: status.vision, onAnnouncement, onFrame: (t, buses) => onBuses(buses, t), onEnd: () => { log("decide", "The recording ended."); if (s.phase === "waiting") ui.play.hidden = false; },
  });
  locator = createLocator({ onFix, onError: onLocationError });

  setLang(s.lang, false);
  fillPicker();
  wireTabs();
  wireRide();
  wireJournal();
  wireSettings();
  renderJournal();
  journal.onChange = renderJournal;

  if (showEngine) {
    ui.console.hidden = false;
    ui.eyeSource.textContent = status.vision && sceneData.has_video
      ? "Eye: a vision model reading the recorded video."
      : "Eye: hand-labelled frames from the recording.";
  }
  if (!(window.SpeechRecognition || window.webkitSpeechRecognition) && !status.sarvam) {
    showNotice("This browser can't recognise speech. Open SunoDekho in Chrome, or type below.");
  }

  applyMode(settings.mode, { silent: true });
  ui.splash.addEventListener("click", openApp, { once: true });
  ui.splash.focus();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
}

async function getJSON(url, body) {
  const res = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res.json();
}

function showNotice(html) {
  ui.notice.hidden = !html;
  ui.notice.innerHTML = html || "";
}

// ====================================================================== opening
// The whole screen is one button: browsers allow no sound before the first touch.
// After that one touch, SunoDekho greets, says where you are, and listens. No forms, no menus.
async function openApp() {
  unlockAudio();
  ui.splash.classList.add("leaving");
  setTimeout(() => (ui.splash.hidden = true), 650);
  s.greeted = true;
  s.inputMode = "voice";
  if (settings.mode === "live" && !s.origin) await waitForOrigin(4000);
  if (s.origin) {
    s.expecting = "destination";
    await reply("greet_at", { origin: stopName(s.origin) });
  } else {
    s.expecting = "origin";
    await reply("greet_where");
  }
  listenOnce();
}

function waitForOrigin(ms) {
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => (s.origin || Date.now() - started > ms ? resolve() : setTimeout(check, 250));
    check();
  });
}

// ====================================================================== language
function setLang(lang, persist = true) {
  s.lang = lang;
  ui.langName.textContent = status.languages[lang] || lang;
  ui.lang.setAttribute("aria-label", `Language: ${status.languages[lang]}. Tap to change.`);
  document.documentElement.lang = lang;
  if (persist) settings.save({ lang });
  document.querySelectorAll(".choice-grid [data-lang]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.lang === lang)));
  renderWhere();
}

function buildLangButtons(container, onPick) {
  container.replaceChildren();
  for (const lang of LANG_ORDER) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.dataset.lang = lang;
    b.setAttribute("aria-checked", String(lang === s.lang));
    b.textContent = status.languages[lang];
    b.addEventListener("click", () => { unlockAudio(); onPick(lang); });
    container.appendChild(b);
  }
}

// ====================================================================== mode + where am I
async function applyMode(mode, { silent = false } = {}) {
  if (s.trip) endTrip({ quiet: true });
  settings.save({ mode });
  ui.modeChip.dataset.mode = mode;
  ui.modeChip.textContent = mode === "live" ? "Live" : "Demo stop";
  ui.modeChip.setAttribute("aria-label", mode === "live"
    ? "Live mode, using your location, microphone and camera. Tap to switch to the demo stop."
    : "Demo stop mode. Tap to switch to live mode.");
  document.querySelectorAll(".seg [data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === mode)));
  $("mode-hint").textContent = mode === "live"
    ? "Your location finds the nearest 500-D stop. The microphone listens for announcements and the camera reads bus boards while you wait."
    : "A recorded morning at Tin Factory, with three wrong buses before the right one. No permissions needed.";

  if (mode === "demo") {
    locator.stop();
    setOrigin(sceneData.stop, "demo");
  } else {
    setOrigin(settings.homeStop || null, settings.homeStop ? "picked" : null);
    locator.start();
    if (!silent) ui.whereLabel.textContent = "Finding your stop";
  }
}

function setOrigin(name, source) {
  s.origin = name;
  s.originSource = source;
  renderWhere();
}

let lastNearest = null;
async function onFix(fix) {
  if (settings.mode !== "live") return;
  if (s.phase === "riding") return rideProgress(fix);
  if (s.phase !== "setup" && s.phase !== "confirm") return;
  try {
    const near = await getJSON(`/api/nearest?lat=${fix.lat}&lon=${fix.lon}`);
    lastNearest = near;
    if (near.at && s.originSource !== "picked") {
      const changed = s.origin !== near.at.name;
      setOrigin(near.at.name, "gps");
      if (changed && s.greeted && !s.trip) journal.add("note", `At ${near.at.name}`);
    } else {
      renderWhere();
    }
  } catch { /* keep the last answer */ }
}

function onLocationError(kind) {
  if (settings.mode !== "live") return;
  ui.whereLabel.textContent = kind === "permission" ? "Location is off. Pick your stop" : "Can't get your location. Pick your stop";
  if (!s.origin) ui.whereName.textContent = "No stop yet";
}

function renderWhere() {
  if (!ui.whereName) return;
  if (s.origin) {
    ui.whereName.textContent = stopName(s.origin);
    ui.whereLabel.textContent = {
      demo: "Demo stop · route 500-D",
      gps: `You're at · ${Math.max(5, lastNearest?.at?.distance_m ?? 0)} m away`,
      picked: "Your stop · chosen by you",
    }[s.originSource] ?? "Your stop";
  } else if (settings.mode === "live" && lastNearest?.nearest?.[0]) {
    const n = lastNearest.nearest[0];
    ui.whereLabel.textContent = `Nearest 500-D stop · ${(n.distance_m / 1000).toFixed(1)} km`;
    ui.whereName.textContent = stopName(n.name);
  }
  ui.picker.value = s.origin ?? "";
}

function fillPicker() {
  ui.picker.replaceChildren(new Option("Choose your stop…", ""));
  for (const st of allStops) ui.picker.add(new Option(st.name, st.name));
  ui.picker.addEventListener("change", () => {
    const name = ui.picker.value;
    if (!name) return;
    if (settings.mode === "demo") applyMode("live", { silent: true });
    settings.save({ homeStop: name });
    setOrigin(name, "picked");
    if (s.expecting === "origin") { s.expecting = "destination"; reply("origin_set", { origin: stopName(name) }); }
  });
}

// ====================================================================== tabs
function wireTabs() {
  document.querySelectorAll(".tabs [data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
}

function showTab(tab) {
  ui.app.dataset.view = tab;
  for (const name of ["ride", "journal", "settings"]) $(`view-${name}`).hidden = name !== tab;
  document.querySelectorAll(".tabs [data-tab]").forEach((b) => (b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  if (tab === "settings") syncSettingsForm();
}

// ====================================================================== speaking
function text(key, p = {}) {
  const table = M[key];
  if (!table) return key;
  const template = table[s.lang] || table.en;
  return template.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? "");
}

function stopName(name) {
  if (!name || s.lang !== "kn") return name;
  for (const d of routeData.directions) for (const st of d.stops) if (st.name === name && st.name_kn) return st.name_kn;
  return name;
}

// Replies to the rider interrupt whatever is playing. Alerts from the stop (queue: true) wait their turn.
let alertChain = Promise.resolve();

function say(line, { state = "speaking", feel, queue = false } = {}) {
  const run = async () => {
    if (queue) { ui.heard.textContent = ""; s.events.push(line); }
    remember("assistant", line);
    s.lastSaid = line;
    ui.said.textContent = line;
    setState(state);
    if (feel) signal(feel);
    ear?.hold(true);
    await voice.speak(line, s.lang);
    ear?.hold(false);
    if (ui.talkArea.dataset.state === state) setState(s.phase === "boarding" ? "confirmed" : "idle");
  };
  if (queue) return (alertChain = alertChain.then(run, run));
  alertChain = Promise.resolve();
  return run();
}

const reply = (key, p, opts) => say(text(key, p), opts);

function setState(state) {
  ui.talkArea.dataset.state = state;
  const labels = {
    idle: s.paused ? "Paused · tap to talk" : idleLabel(),
    listening: "Listening…",
    thinking: "Thinking…",
    speaking: "Speaking",
    error: "Didn't catch that",
    confirmed: `${s.trip?.route ?? "Your bus"} is here`,
  };
  ui.state.textContent = labels[state] ?? "";
}

function idleLabel() {
  if (s.phase === "waiting") return `Waiting for ${s.trip.route} · tap to talk`;
  if (s.phase === "riding") return `On ${s.trip.route} · tap to talk`;
  if (s.phase === "arrived") return "You've arrived";
  return "Tap to talk";
}

// ====================================================================== listening
function wireRide() {
  ui.talk.addEventListener("click", onTap);
  ui.modeChip.addEventListener("click", () => { unlockAudio(); applyMode(settings.mode === "live" ? "demo" : "live"); });
  ui.lang.addEventListener("click", () => {
    unlockAudio();
    setLang(LANG_ORDER[(LANG_ORDER.indexOf(s.lang) + 1) % LANG_ORDER.length]);
    reply("lang_switched");
  });
  ui.typed.addEventListener("submit", (e) => {
    e.preventDefault();
    const said = ui.typedInput.value.trim();
    if (!said) return;
    ui.typedInput.value = "";
    s.inputMode = "typed";
    unlockAudio();
    handle(said);
  });
  ui.play.addEventListener("click", () => { unlockAudio(); startDemoStop(); });
  ui.btnOnboard.addEventListener("click", () => { unlockAudio(); startRide(); });
  ui.btnEnd.addEventListener("click", () => endTrip());
  $("arr-board").addEventListener("click", () => { unlockAudio(); startRide(); });
  $("arr-close").addEventListener("click", () => hideArrival());
}

async function onTap() {
  unlockAudio();
  if (s.busy) { voice.stop(); voice.cancelListening(); return; }
  s.inputMode = "voice";
  s.paused = false;
  if (!s.greeted) {
    s.greeted = true;
    if (!s.origin) {
      s.expecting = "origin";
      await reply("ask_origin");
    } else {
      s.expecting = "destination";
      await reply("greet");
    }
  }
  await listenOnce();
}

function maybeListen() {
  return s.inputMode === "voice" ? listenOnce() : undefined;
}

async function listenOnce() {
  s.busy = true;
  ui.heard.textContent = "";
  setState("listening");
  signal("listen");
  ear?.hold(true);
  const result = await voice.listen(s.lang);
  ear?.hold(false);
  s.busy = false;
  if (result.error) return onListenError(result.error);
  if (result.confidence > 0 && result.confidence < 0.6) {
    ui.heard.textContent = result.text;
    return failure("noise");
  }
  await handle(result.text, result.lang);
}

async function onListenError(kind) {
  if (kind === "silence") return failure("silence");
  if (kind === "network") return reply("no_network", {}, { state: "error", feel: "error" });
  if (kind === "permission") return say("I need the microphone. Allow it for this site, then tap again.", { state: "error", feel: "error" });
  return say("This browser can't recognise speech. Use Chrome, or type below.", { state: "error", feel: "error" });
}

async function failure(kind) {
  s.failures += 1;
  if (s.failures >= 2 && s.expecting === "destination" && !s.trip) {
    s.failures = 0;
    await reply("unknown_place", {}, { state: "error", feel: "error" });
  } else {
    await reply(kind, {}, { state: "error", feel: "error" });
  }
}

// ====================================================================== understanding
function remember(role, content) {
  s.history.push({ role, content });
  if (s.history.length > 24) s.history.splice(0, s.history.length - 24);
}

function scriptLang(t) {
  if (/[ಀ-೿]/.test(t)) return "kn";
  if (/[஀-௿]/.test(t)) return "ta";
  if (/[ऀ-ॿ]/.test(t)) return "hi";
  return null;
}

const SHARE_RE = /(location|लोकेशन|लोकेशन|ठिकाना|ಸ್ಥಳ|ಲೊಕೇಶನ್|இருப்பிட|லொகேஷன்|caregiver|whatsapp|share)/i;

// The rider never picks a language: SunoDekho answers in whatever they just spoke.
const SPOKEN = { "hi-IN": "hi", "en-IN": "en", "kn-IN": "kn", "ta-IN": "ta" };

async function handle(said, heardLang) {
  ui.heard.textContent = said;
  setState("thinking");
  const detected = scriptLang(said) || SPOKEN[heardLang] || null;
  if (detected && detected !== s.lang) setLang(detected);

  if (SHARE_RE.test(said)) { remember("user", said); return shareWithCaregiver({ spoken: true }); }

  // Where is the rider? Everything else depends on it.
  if (!s.origin || s.expecting === "origin") {
    remember("user", said);
    const { stop } = await getJSON("/api/find-stop", { text: said }).catch(() => ({ stop: null }));
    if (stop) {
      settings.save({ homeStop: stop });
      setOrigin(stop, "picked");
      s.expecting = "destination";
      await reply("origin_set", { origin: stopName(stop) });
      return maybeListen();
    }
    s.expecting = "origin";
    await reply("ask_origin", {}, { state: "error", feel: "error" });
    return maybeListen();
  }

  // Clear requests (a place, yes or no, a command) are understood instantly by rules, in any
  // script or spelling. The companion model handles everything else: small talk, odd phrasing.
  let r = null;
  try {
    r = await getJSON("/api/understand", { text: said, lang: s.lang, expecting: s.expecting, route: s.pending.route, origin: s.origin });
  } catch { /* fall through */ }
  const CLEAR = ["set_trip", "yes", "no", "change_route", "switch_language", "repeat", "pause", "where_is_bus", "what_was_announced", "on_board", "silence"];
  if (r && CLEAR.includes(r.intent)) return handleWithRules(said, r);
  if (status.sarvam && !s.companionDown && (await converse(said))) return;
  return handleWithRules(said, r);
}

// The companion holds a natural conversation; the code checks every action it proposes.
async function converse(said) {
  const ride = s.phase === "riding" && s.trip
    ? { next_stop: s.trip.stops[Math.min(s.ridePos + 1, s.trip.stops.length - 1)].name, stops_left: s.trip.stops.length - 1 - s.ridePos }
    : null;
  const state = {
    origin: s.origin,
    phase: s.phase,
    trip: s.trip && { route: s.trip.route, destination: s.trip.destination, direction: s.trip.headsign },
    pending: s.pending.trip ? { route: s.pending.trip.route, destination: s.pending.trip.destination } : null,
    eta: s.trip && s.eta !== null ? Math.max(1, Math.ceil(s.eta)) : null,
    last_announcement: s.lastAnnouncement?.text ?? null,
    ride,
    events: s.events.slice(-8),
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
    case "cancel_trip": endTrip({ quiet: true }); break;
    case "set_destination":
      s.pending = { route: r.plan.route, destination: r.plan.destination, trip: r.plan };
      s.expecting = "yes_no";
      s.phase = "confirm";
      break;
  }

  if (action.type === "repeat" || !r.reply) await say(s.lastSaid || text("greet"));
  else await say(r.reply);

  if (action.type === "confirm_trip") return confirmTrip({ silent: true }), true;
  if (action.type === "on_board") return startRide({ silent: true }), true;
  if (s.expecting === "yes_no" || (!s.trip && action.type !== "pause")) maybeListen();
  return true;
}

async function handleWithRules(said, known = null) {
  remember("user", said);
  let r = known;
  if (!r) {
    try {
      r = await getJSON("/api/understand", { text: said, lang: s.lang, expecting: s.expecting, route: s.pending.route, origin: s.origin });
    } catch {
      return reply("no_network", {}, { state: "error", feel: "error" });
    }
  }
  if (r.detected_lang && r.detected_lang !== s.lang && LANG_ORDER.includes(r.detected_lang)) setLang(r.detected_lang);

  switch (r.intent) {
    case "silence": return failure("silence");
    case "switch_language": setLang(r.lang); return reply("lang_switched");
    case "repeat": return say(s.lastSaid || text("greet"));
    case "pause": s.paused = true; voice.stop(); return reply("paused");
    case "where_is_bus":
      if (!s.trip) return reply("no_trip");
      if (s.phase === "riding") return say(rideStatus());
      return say(etaLine());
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
      if (s.phase === "waiting") return say(etaLine());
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
  const origin = s.origin;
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
  s.phase = "confirm";
  await reply(suggested ? "confirm_suggest" : "confirm", { route: plan.trip.route, dest: stopName(destination), origin: stopName(origin) });
  return maybeListen();
}

// ====================================================================== the trip
async function confirmTrip({ silent = false } = {}) {
  const trip = s.pending.trip;
  if (!trip) return;
  s.trip = { ...trip };
  s.pending = {};
  s.expecting = null;
  s.eta = settings.mode === "demo" ? sceneData.eta_start_minutes : null;
  journal.add("trip", `Waiting at ${trip.origin} for ${trip.route} to ${trip.destination}`);
  showJourney();
  if (!silent) await reply("confirmed", { route: s.trip.route, eta: s.eta ? Math.ceil(s.eta) : trip.headway_minutes });
  startWaiting();
}

function showJourney() {
  ui.rideView.classList.add("on-trip");
  ui.journey.hidden = false;
  ui.tripRoute.textContent = s.trip.route;
  ui.tripDest.textContent = `to ${stopName(s.trip.destination)}`;
  ui.stops.hidden = true;
  ui.btnOnboard.hidden = false;
  updateMeta();
}

function updateMeta() {
  if (!s.trip) return;
  if (s.phase === "riding" || s.phase === "arrived") return;
  ui.tripMeta.textContent = s.eta !== null
    ? `From ${stopName(s.trip.origin)} · about ${Math.max(1, Math.ceil(s.eta))} min`
    : `From ${stopName(s.trip.origin)} · every ~${s.trip.headway_minutes} min (timetable)`;
}

function startWaiting() {
  s.phase = "waiting";
  s.frames = [];
  s.earHeardAt = null;
  s.lastSpokenBus = null;
  s.startedAt = performance.now();
  setLamps({ ear: false, eye: false, eta: false });
  ui.lamps.classList.remove("agree");
  ui.app.classList.remove("arrived");
  ui.log.replaceChildren();
  ui.feed.replaceChildren();
  setState("idle");
  log("decide", `Trip set: ${s.trip.route} towards ${s.trip.headsign}. Watching and listening.`);

  if (settings.mode === "demo") {
    ui.vpTag.textContent = "Demo stop · Tin Factory";
    ui.sceneSvg.style.display = "";
    ui.clock.hidden = false;
    ui.lampSub.ear.textContent = "listening";
    ui.lampSub.eye.textContent = "watching";
    ui.lampSub.eta.textContent = `${Math.ceil(s.eta)} min`;
    startDemoStop();
  } else {
    startLiveSenses();
  }
}

function startDemoStop() {
  if (!s.trip || s.phase !== "waiting") return;
  playedSounds.clear();
  ui.play.hidden = true;
  s.frames = [];
  s.lastSpokenBus = null;
  scene.play();
}

async function startLiveSenses() {
  ui.vpTag.textContent = "Live camera";
  ui.sceneSvg.style.display = "none";
  ui.clock.hidden = true;
  ui.play.hidden = true;
  ui.lampSub.eta.textContent = `every ~${s.trip.headway_minutes} min`;

  ear = createEar({
    onHeard: (heard) => {
      log("ear", `Heard: "${heard.text}"`);
      ui.lampSub.ear.textContent = heard.routes.length ? `heard ${heard.routes[0]}` : "listening";
      if (heard.routes.length) onAnnouncement({ text: heard.text, lang: heard.lang, routes: heard.routes });
    },
    onError: (kind) => { ui.lampSub.ear.textContent = kind === "key_not_set" ? "needs Sarvam key" : "mic off"; },
  });
  if (status.sarvam) ear.start();
  else ui.lampSub.ear.textContent = "needs Sarvam key";

  if (status.vision) {
    eye = createEye({
      video: ui.cam,
      onFrame: (buses) => onBuses(buses),
      onError: (kind) => { ui.lampSub.eye.textContent = kind === "permission" ? "camera off" : "needs vision key"; },
    });
    const ok = await eye.start();
    ui.lampSub.eye.textContent = ok ? "watching" : "camera off";
  } else {
    ui.lampSub.eye.textContent = "needs vision key";
    ui.sceneSvg.style.display = "none";
    ui.vpTag.textContent = "Camera reading off";
    reply("no_eye", { route: s.trip.route }, { queue: true });
  }
}

function stopLiveSenses() {
  ear?.stop(); ear = null;
  eye?.stop(); eye = null;
}

function onAnnouncement(ann) {
  s.lastAnnouncement = ann;
  const ours = ann.routes.some((r) => r.replace("-", "") === s.trip?.route.replace("-", ""));
  if (settings.mode === "demo") log("ear", `Heard: "${ann.text}"`);
  if (!ours || s.phase !== "waiting") return;
  s.earHeardAt = performance.now();
  setLamps({ ear: true });
  ui.lampSub.ear.textContent = `heard ${s.trip.route}`;
  journal.add("announce", `Announcement heard: ${s.trip.route}`);
  addFeed("ear", s.trip.route, ann.conductor ? "Conductor is calling your bus" : "Announced: your bus is coming", `Ear · "${ann.text.slice(0, 70)}${ann.text.length > 70 ? "…" : ""}"`);
  if (!s.paused) reply("announced", { route: s.trip.route, eta: Math.max(1, Math.ceil(s.eta ?? 1)) }, { feel: "notice", queue: true });
}

const playedSounds = new Set();

function playStopSounds(t) {
  for (const [i, e] of (sceneData.sounds ?? []).entries()) {
    if (e.t !== t || playedSounds.has(i)) continue;
    playedSounds.add(i);
    if (e.kind === "pa") speakAsStop(e.text, e.lang, e.speaker, status).then((ok) => !ok && log("decide", "Stop voice unavailable (needs the Sarvam key)."));
    else if (e.kind === "conductor") {
      stopSound("horn");
      setTimeout(() => speakAsStop(e.text, e.lang, e.speaker, status), 400);
      log("ear", `Conductor: "${e.text}"`, t);
      if (e.ours) onAnnouncement({ text: e.text, lang: e.lang, routes: e.routes, conductor: true });
    } else stopSound(e.kind);
  }
}

async function onBuses(buses, t) {
  if (s.phase !== "waiting") return;
  if (settings.mode === "demo" && t !== undefined) {
    playStopSounds(t);
    s.eta = Math.max(0, sceneData.eta_start_minutes - t * sceneData.eta_minutes_per_second);
    ui.lampSub.eta.textContent = `${Math.max(1, Math.ceil(s.eta))} min`;
    setLamps({ eta: s.eta <= 2 });
    updateMeta();
  }

  const order = { large: 0, medium: 1, small: 2 };
  const bus = buses.find((b) => b.route && b.route.replace("-", "") === s.trip.route.replace("-", ""))
    ?? [...buses].sort((a, b) => (order[a.size] ?? 1) - (order[b.size] ?? 1))[0] ?? null;
  s.frames.push(bus);
  if (s.frames.length > 6) s.frames.shift();
  if (bus) {
    log("eye", bus.route ? `Board reads ${bus.route} · ${bus.headsign ?? "?"} · ${bus.position}, ${bus.size}` : `A bus, board unreadable (${bus.position})`, t);
    ui.lampSub.eye.textContent = bus.route ? `sees ${bus.route}` : "can't read board";
  } else if (settings.mode === "live") {
    ui.lampSub.eye.textContent = "watching";
  }

  const decision = await getJSON("/api/fuse", {
    route: s.trip.route, headsign: s.trip.headsign, frames: s.frames.slice(-3),
    ear_heard: s.earHeardAt !== null && performance.now() - s.earHeardAt < 5 * 60 * 1000,
    eta_minutes: s.eta,
  });
  if (s.phase !== "waiting") return;
  setLamps({ eye: decision.signals.eye });

  if (!decision.key) { s.lastSpokenBus = null; return; }
  const id = `${decision.key}|${decision.bus?.route ?? ""}|${decision.bus?.headsign ?? ""}`;
  if (id === s.lastSpokenBus) return;
  s.lastSpokenBus = id;

  const lit = Object.entries(decision.signals).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(" + ") || "none";
  if (decision.confirmed) {
    log("go", `Confirmed on ${lit}. Two signals agree.`, t);
    return arrived(decision);
  }
  log("hold", `${holdReason(decision.key)} Signals: ${lit}.`, t);
  const seen = decision.bus?.route ? `board reads ${decision.bus.route}${decision.bus.headsign ? ` to ${decision.bus.headsign}` : ""}` : "glare on the board";
  if (decision.key === "eye_only") addFeed("wait", decision.bus?.route ?? s.trip.route, "Looks like yours. Waiting for a second signal", `Eye · ${seen}`);
  else if (decision.key !== "other_bus" || decision.bus?.route) {
    addFeed("no", decision.bus?.route ?? "???", FEED_WHY[decision.key] ?? holdReason(decision.key), `Eye · ${seen}`);
  }
  if (["similar", "wrong_dir", "cant_read", "disagree"].includes(decision.key)) {
    journal.add("bus", `${holdReason(decision.key)} (${decision.bus?.route ?? "unreadable board"})`);
  }
  if (s.paused) return;
  const p = { ...decision.params, headsign: stopName(decision.params.headsign || "") };
  reply(decision.key, p, { feel: decision.key === "other_bus" ? undefined : "notice", queue: true });
}

function holdReason(key) {
  return {
    similar: "Similar number, different route.",
    wrong_dir: "Right number, wrong direction.",
    cant_read: "Board unreadable, not guessing.",
    eye_only: "Eye matches, nothing else agrees yet.",
    disagree: "Ear expects our bus, Eye sees another. Trusting the Eye.",
    other_bus: "Another route.",
  }[key] ?? key;
}

async function arrived(decision) {
  s.phase = "boarding";
  ui.heard.textContent = "";
  ui.lamps.classList.add("agree");
  ui.app.classList.add("arrived");
  journal.add("board", `${s.trip.route} to ${s.trip.headsign} arrived and was confirmed`);
  setTimeout(() => scene.stop(), 2500);
  stopLiveSenses();
  showArrival(decision);
  await say(text("bus_here", decision.params), { state: "confirmed", feel: "confirmed" });
  setState("confirmed");
}

// ---------- the moment: full screen, one glance or one sentence is enough ----------
const FEED_WHY = {
  similar: "Similar number. Not yours",
  wrong_dir: "Right number, wrong direction",
  cant_read: "Can't read the board. Not guessing",
  disagree: "Announcement said yours, board says otherwise",
  other_bus: "Different route",
};

function addFeed(kind, badge, why, how) {
  const li = document.createElement("li");
  li.className = kind;
  li.innerHTML = '<span class="f-badge"></span><span class="f-text"><span class="f-why"></span><span class="f-how"></span></span>';
  li.querySelector(".f-badge").textContent = badge;
  li.querySelector(".f-why").textContent = why;
  li.querySelector(".f-how").textContent = how;
  ui.feed.prepend(li);
  while (ui.feed.children.length > 6) ui.feed.lastChild.remove();
}

function drawDial() {
  const g = document.querySelector(".dial-ticks");
  const NS = "http://www.w3.org/2000/svg";
  for (let h = 1; h <= 12; h++) {
    const a = (h * 30 - 90) * Math.PI / 180;
    if (h % 3 === 0) {
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", 110 + Math.cos(a) * 78); t.setAttribute("y", 115 + Math.sin(a) * 78);
      t.textContent = h;
      g.appendChild(t);
    }
    const l = document.createElementNS(NS, "line");
    l.setAttribute("x1", 110 + Math.cos(a) * 92); l.setAttribute("y1", 110 + Math.sin(a) * 92);
    l.setAttribute("x2", 110 + Math.cos(a) * 99); l.setAttribute("y2", 110 + Math.sin(a) * 99);
    g.appendChild(l);
  }
}

function showArrival(decision) {
  const p = decision.params;
  ui.arrRoute.textContent = p.route;
  ui.arrDest.textContent = `to ${stopName(s.trip.headsign)}`;
  ui.arrClock.textContent = `${p.clock} o'clock`;
  ui.arrSteps.textContent = p.steps;
  const agreed = Object.entries(decision.signals).filter(([, v]) => v).map(([k]) => ({ ear: "Ear", eye: "Eye", eta: "ETA" }[k]));
  ui.arrAgree.textContent = `Confirmed by ${agreed.join(" + ")}. ${agreed.length} signals agree.`;
  ui.arrArrow.style.transform = "rotate(0deg)";
  ui.arrival.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => (ui.arrArrow.style.transform = `rotate(${(p.clock % 12) * 30}deg)`)));
  $("arr-board").focus();
}

function hideArrival() {
  ui.arrival.hidden = true;
}

// ====================================================================== riding
async function startRide({ silent = false } = {}) {
  if (!s.trip) return reply("no_trip");
  hideArrival();
  scene.stop();
  stopLiveSenses();
  clearInterval(s.rideTimer);
  s.phase = "riding";
  s.ridePos = 0;
  s.nextStopWarned = false;
  ui.app.classList.remove("arrived");
  ui.lamps.classList.remove("agree");
  setLamps({ ear: false, eye: false, eta: false });
  ui.btnOnboard.hidden = true;
  ui.stops.hidden = false;
  ui.rideView.classList.add("riding");
  ui.vpTag.textContent = settings.mode === "demo" ? "On the bus" : "Live location";
  journal.add("ride", `On ${s.trip.route}, ${s.trip.stops.length - 1} stops to ${s.trip.destination}`);
  if (!silent) await reply("onboard_ack", { dest: stopName(s.trip.destination) });
  renderStops();

  if (settings.mode === "demo") {
    // The recorded stop has no real ride, so the demo moves one stop every 2.5 seconds
    // along the real BMTC stop list.
    s.rideTimer = setInterval(() => advanceTo(s.ridePos + 1), 2500);
  } else {
    locator.start();
    const fix = getLastFix();
    if (fix) rideProgress(fix);
  }
}

function rideProgress(fix) {
  if (s.phase !== "riding" || !s.trip) return;
  const stops = s.trip.stops;
  let best = s.ridePos, bestD = Infinity;
  for (let i = s.ridePos; i < stops.length; i++) {
    const d = distanceM(fix, stops[i]);
    if (d < bestD) { best = i; bestD = d; }
  }
  const dest = stops.at(-1);
  if (distanceM(fix, dest) < 120) return advanceTo(stops.length - 1);
  if (best > s.ridePos && bestD < 250) advanceTo(best);
}

async function advanceTo(pos) {
  if (s.phase !== "riding") return;
  const stops = s.trip.stops;
  s.ridePos = Math.min(pos, stops.length - 1);
  renderStops();
  if (s.ridePos >= stops.length - 2 && !s.nextStopWarned && s.ridePos < stops.length - 1) {
    s.nextStopWarned = true;
    log("go", `At ${stops[s.ridePos].name}. Next stop is the destination.`);
    if (!s.paused) reply("next_stop", { dest: stopName(s.trip.destination) }, { feel: "notice", queue: true });
  }
  if (s.ridePos >= stops.length - 1) {
    clearInterval(s.rideTimer);
    s.phase = "arrived";
    ui.app.classList.add("arrived");
    journal.add("arrive", `Reached ${s.trip.destination}`);
    await reply("arrived", { dest: stopName(s.trip.destination) }, { feel: "confirmed", queue: true });
  }
}

function renderStops() {
  const stops = s.trip.stops;
  ui.stops.replaceChildren(...stops.map((st, i) => {
    const li = document.createElement("li");
    li.textContent = stopName(st.name);
    if (i < s.ridePos) li.className = "done";
    if (i === s.ridePos) li.className = "here";
    if (i === stops.length - 1 && i !== s.ridePos) li.classList.add("dest");
    if (i === s.ridePos) li.setAttribute("aria-current", "location");
    return li;
  }));
  ui.stops.querySelector(".here")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  const left = stops.length - 1 - s.ridePos;
  const next = stops[Math.min(s.ridePos + 1, stops.length - 1)];
  ui.tripMeta.textContent = left > 0 ? `Next: ${stopName(next.name)} · ${left} stop${left === 1 ? "" : "s"} to go` : "You've arrived";
  setState("idle");
}

function rideStatus() {
  const left = s.trip.stops.length - 1 - s.ridePos;
  return `${left} stop${left === 1 ? "" : "s"} to ${stopName(s.trip.destination)}.`;
}

function etaLine() {
  if (s.eta !== null) return text("eta", { route: s.trip.route, eta: Math.max(1, Math.ceil(s.eta)) });
  return `${s.trip.route}: every ${s.trip.headway_minutes} minutes or so. I'm listening and watching for it.`;
}

function endTrip({ quiet = false } = {}) {
  hideArrival();
  scene.stop();
  stopLiveSenses();
  clearInterval(s.rideTimer);
  if (s.trip && !quiet && s.phase !== "arrived") journal.add("note", `Trip to ${s.trip.destination} ended`);
  s.trip = null;
  s.pending = {};
  s.phase = "setup";
  s.expecting = "destination";
  s.eta = null;
  ui.rideView.classList.remove("on-trip", "riding");
  ui.journey.hidden = true;
  ui.app.classList.remove("arrived");
  ui.lamps.classList.remove("agree");
  ui.said.textContent = "";
  ui.heard.textContent = "";
  setLamps({ ear: false, eye: false, eta: false });
  setState("idle");
  if (settings.mode === "live") locator.start();
}

// ====================================================================== anytime
async function replayAnnouncement() {
  const ann = s.lastAnnouncement;
  if (!ann) return reply("no_announcement");
  if (ann.lang === s.lang) return say(ann.text);
  if (status.sarvam) {
    try {
      const { text: translated } = await getJSON("/api/translate", { text: ann.text, target: s.lang, source: ann.lang });
      return say(translated);
    } catch { /* fall back to the original words */ }
  }
  return say(ann.text);
}

// ====================================================================== caregiver + journal
async function shareWithCaregiver({ spoken = false, journalOnly = false } = {}) {
  const fix = getLastFix();
  const name = settings.caregiverName || "your caregiver";
  if (!journalOnly) journal.add("share", fix ? `Shared location with ${name}` : `Shared journal with ${name}`);
  const message = caregiverMessage({ withLocation: !journalOnly });
  if (spoken) {
    if (!settings.caregiverPhone && !navigator.share) return reply("no_caregiver", {}, { state: "error", feel: "error" });
    await reply("location_shared", { name });
  }
  if (settings.caregiverPhone) {
    location.href = whatsappLink(settings.caregiverPhone, message);
  } else if (navigator.share) {
    navigator.share({ title: "SunoDekho", text: message }).catch(() => {});
  } else {
    navigator.clipboard?.writeText(message);
    showNotice("Copied the journal. Add a caregiver in Settings to send it on WhatsApp.");
  }
}

function wireJournal() {
  $("share-journal").addEventListener("click", () => shareWithCaregiver({ journalOnly: true }));
  $("share-location").addEventListener("click", () => {
    if (settings.mode === "live" || getLastFix()) return shareWithCaregiver();
    locator.start();
    setTimeout(() => shareWithCaregiver(), 1500);
  });
  $("journal-clear").addEventListener("click", () => { if (confirm("Clear the whole journal?")) journal.clear(); });
}

const KIND_LABEL = { trip: "Trip", announce: "Ear", bus: "Not your bus", board: "Boarded", ride: "Riding", arrive: "Arrived", share: "Shared", note: "Note" };

function renderJournal() {
  const items = [];
  let day = "";
  for (const e of journal.entries.slice(0, 120)) {
    const d = new Date(e.at).toDateString();
    if (d !== day) {
      day = d;
      const h = document.createElement("li");
      h.className = "j-day";
      h.textContent = d === new Date().toDateString() ? "Today" : new Date(e.at).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
      items.push(h);
    }
    const li = document.createElement("li");
    const time = document.createElement("time");
    time.dateTime = e.at;
    time.textContent = clock(e.at);
    const body = document.createElement("div");
    body.className = "j-text";
    const kind = document.createElement("span");
    kind.className = "j-kind";
    kind.dataset.kind = e.kind;
    kind.textContent = KIND_LABEL[e.kind] ?? e.kind;
    const t = document.createElement("span");
    t.textContent = e.text;
    body.append(kind, t);
    if (e.lat !== undefined) {
      const a = document.createElement("a");
      a.href = mapLink(e.lat, e.lon);
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "Open on map";
      body.append(a);
    }
    li.append(time, body);
    items.push(li);
  }
  ui.journalList.replaceChildren(...items);
  ui.journalEmpty.hidden = journal.entries.length > 0;
  ui.journalSub.textContent = settings.caregiverName
    ? `Every trip, with the time and place. Send it to ${settings.caregiverName} on WhatsApp.`
    : "Every trip, with the time and place. Add a caregiver in Settings to send it on WhatsApp.";
}

// ====================================================================== settings
function wireSettings() {
  buildLangButtons($("set-langs"), (lang) => { setLang(lang); reply("lang_switched"); });
  document.querySelectorAll(".seg [data-mode]").forEach((b) => b.addEventListener("click", () => { unlockAudio(); applyMode(b.dataset.mode); }));
  $("set-cg-save").addEventListener("click", () => {
    settings.save({ caregiverName: $("set-cg-name").value.trim(), caregiverPhone: $("set-cg-phone").value.trim() });
    renderJournal();
    $("set-cg-save").textContent = "Saved";
    setTimeout(() => ($("set-cg-save").textContent = "Save caregiver"), 1500);
  });
  $("set-haptics").addEventListener("change", (e) => { settings.save({ haptics: e.target.checked }); setHaptics(e.target.checked); });
}

function syncSettingsForm() {
  $("set-cg-name").value = settings.caregiverName;
  $("set-cg-phone").value = settings.caregiverPhone;
  $("set-haptics").checked = settings.haptics;
  const row = (name, ok, onText, offText) => `<li><span>${name}</span><span class="${ok ? "ok" : "off"}">${ok ? onText : offText}</span></li>`;
  $("services").innerHTML = [
    row("Voice (Sarvam Bulbul, Saaras)", status.sarvam, "Connected", "Browser voice"),
    row("Conversation (Sarvam 105B)", status.sarvam && !s.companionDown, "Connected", "Simple rules"),
    row("Ear at a live stop", status.sarvam, "Ready", "Needs Sarvam key"),
    row("Eye: reading bus boards", status.vision, "Ready", "Needs vision key"),
    row("Location", "geolocation" in navigator, "Available", "Not available"),
  ].join("");
}

// ====================================================================== lamps + engine log
function setLamps(state) {
  for (const [name, on] of Object.entries(state)) {
    ui.lamps.querySelector(`[data-signal="${name}"]`)?.classList.toggle("on", Boolean(on));
  }
}

function log(kind, message, t) {
  if (!showEngine) return;
  const li = document.createElement("li");
  const tag = { ear: "Ear", eye: "Eye", decide: "Engine", go: "Confirm", hold: "Hold" }[kind];
  const secs = t ?? Math.round((performance.now() - s.startedAt) / 1000);
  li.innerHTML = `<time>0:${String(secs).padStart(2, "0")}</time><span class="tag ${kind}">${tag}</span><span></span>`;
  li.lastChild.textContent = message;
  ui.log.prepend(li);
}

boot().catch((err) => {
  ui.state.textContent = "SunoDekho couldn't start. Check that the server is running.";
  console.error(err);
});
