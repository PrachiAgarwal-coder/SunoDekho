// Live mode: the phone's real senses.
//   Where:  GPS -> the nearest 500-D stop, and stop-by-stop progress on the ride
//   Ear:    short microphone clips at the stop -> Sarvam speech-to-text -> any route number announced
//   Eye:    the rear camera, one frame every 2 s -> vision model -> route boards
// Each sense reports through a callback; the confidence engine on the server decides.

import { toWav16k } from "./voice.js";
import { setLastFix } from "./store.js";

// ---------- where ----------
export function createLocator({ onFix, onError }) {
  let watchId = null;
  function start() {
    if (!("geolocation" in navigator)) { onError?.("unsupported"); return; }
    if (watchId !== null) return;
    watchId = navigator.geolocation.watchPosition(
      (p) => {
        const fix = { lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, at: Date.now() };
        setLastFix(fix);
        onFix(fix);
      },
      (err) => onError?.(err.code === 1 ? "permission" : "unavailable"),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }
  function stop() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }
  return { start, stop };
}

export function distanceM(a, b) {
  const r = 6371000, rad = Math.PI / 180;
  const dp = (b.lat - a.lat) * rad, dl = (b.lon - a.lon) * rad;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

// ---------- ear ----------
// Listens in 6-second clips. Clips with no loud sound are never uploaded, so a quiet stop costs nothing.
const CLIP_MS = 6000;
const LOUD = 0.04;

export function createEar({ onHeard, onError }) {
  let stream = null, running = false, held = false, recorder = null;

  async function start() {
    if (running) return;
    try {
      stream ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false } });
    } catch {
      onError?.("permission");
      return;
    }
    running = true;
    loop();
  }

  async function loop() {
    while (running) {
      if (held) { await wait(400); continue; }
      const clip = await recordClip();
      if (!running || !clip || held) continue;
      try {
        const form = new FormData();
        form.append("audio", await toWav16k(clip), "ear.wav");
        const res = await fetch("/api/ear-live", { method: "POST", body: form });
        if (res.status === 503) { onError?.("key_not_set"); stop(); return; }
        if (!res.ok) continue;
        const heard = await res.json();
        if (heard.text) onHeard(heard);
      } catch { /* a dropped clip is fine: the next one is six seconds away */ }
    }
  }

  function recordClip() {
    return new Promise((resolve) => {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      let loud = false;
      const chunks = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => { ctx.close(); resolve(loud && chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : null); };
      recorder.start();
      const started = performance.now();
      const tick = () => {
        if (recorder.state !== "recording") return;
        analyser.getFloatTimeDomainData(buf);
        const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
        if (rms > LOUD) loud = true;
        if (performance.now() - started > CLIP_MS || !running || held) recorder.stop();
        else requestAnimationFrame(tick);
      };
      tick();
    });
  }

  // Pause while SunoDekho itself is talking or listening to the rider, so it never hears itself.
  const hold = (on) => { held = on; };
  function stop() {
    running = false;
    if (recorder?.state === "recording") recorder.stop();
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  return { start, stop, hold, isRunning: () => running };
}

// ---------- eye ----------
export function createEye({ video, onFrame, onError, everyMs = 2000 }) {
  let stream = null, timer = null, busy = false;

  async function start() {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
    } catch {
      onError?.("permission");
      return false;
    }
    video.srcObject = stream;
    video.hidden = false;
    await video.play().catch(() => {});
    timer = setInterval(tick, everyMs);
    return true;
  }

  async function tick() {
    if (busy || !video.videoWidth) return;
    busy = true;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 768;
      canvas.height = Math.round((video.videoHeight / video.videoWidth) * 768);
      canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.75));
      const form = new FormData();
      form.append("frame", jpeg, "frame.jpg");
      const res = await fetch("/api/vision", { method: "POST", body: form });
      if (res.status === 503) { onError?.("key_not_set"); return stop(); }
      if (res.ok) await onFrame((await res.json()).buses ?? []);
    } catch { /* skip this frame */ } finally {
      busy = false;
    }
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
  }
  return { start, stop, isRunning: () => timer !== null };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
