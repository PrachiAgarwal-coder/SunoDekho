// Listening and speaking. Two engines, one interface:
//   Sarvam (when SARVAM_API_KEY is set): record -> 16 kHz WAV -> /api/stt, and Bulbul voices via /api/tts
//   Browser (no key): Web Speech API recognition and speechSynthesis
// Either way listen() resolves to {text, confidence} or {error: "silence"|"network"|"permission"|"unsupported"}.

import { audioContext } from "./feedback.js";

const SILENCE_MS = 5000;
const TTS_TIMEOUT_MS = 7000;

export function createVoice({ sarvam, bcp47, onInterim, onLevel }) {
  let currentAudio = null;
  let currentSource = null;
  let activeRecognition = null;
  let micStream = null;

  // ---------- speaking ----------
  async function speak(text, lang) {
    stop();
    if (!text) return;
    const spoken = text.replace(/(\d)-([A-Z])/g, "$1 $2"); // "500-D" reads as "500 D"
    if (sarvam) {
      try {
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), TTS_TIMEOUT_MS);
        const res = await fetch("/api/tts", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: spoken, lang }), signal: abort.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const { audio_b64 } = await res.json();
          if (await playWav(audio_b64)) return;
        }
      } catch { /* slow or offline: use the phone's own voice */ }
    }
    await browserSpeak(spoken, lang);
  }

  // Plays through the audio channel the rider's tap opened, so no browser blocks it.
  // Returns false if it could not play, so the caller can fall back to the browser voice.
  async function playWav(b64) {
    const ctx = audioContext();
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (ctx && ctx.state !== "closed") {
      try {
        if (ctx.state === "suspended") await ctx.resume();
        const buffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
        return await new Promise((resolve) => {
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);
          src.onended = () => { if (currentSource === src) currentSource = null; resolve(true); };
          currentSource = src;
          src.start(0);
        });
      } catch { /* try the plain audio element */ }
    }
    return new Promise((resolve) => {
      currentAudio = new Audio(`data:audio/wav;base64,${b64}`);
      currentAudio.onended = () => { currentAudio = null; resolve(true); };
      currentAudio.onerror = () => { currentAudio = null; resolve(false); };
      currentAudio.play().catch(() => resolve(false));
    });
  }

  function browserSpeak(text, lang) {
    return new Promise((resolve) => {
      if (!("speechSynthesis" in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = bcp47[lang] || "en-IN";
      const voices = speechSynthesis.getVoices();
      const voice = voices.find((v) => v.lang === u.lang) || voices.find((v) => v.lang.startsWith(lang));
      if (voice) u.voice = voice;
      u.rate = 1.02;
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      u.onend = u.onerror = finish;
      setTimeout(finish, 1500 + text.length * 110); // Chrome sometimes never fires onend
      speechSynthesis.speak(u);
    });
  }

  function stop() {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    if (currentAudio) { currentAudio.pause(); currentAudio = null; }
    if (currentSource) { try { currentSource.stop(); } catch {} currentSource = null; }
  }

  // ---------- listening ----------
  function listen(lang) {
    stop();
    return sarvam ? sarvamListen(lang) : browserListen(lang);
  }

  function browserListen(lang) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return Promise.resolve({ error: "unsupported" });
    return new Promise((resolve) => {
      const rec = new SR();
      activeRecognition = rec;
      rec.lang = bcp47[lang] || "hi-IN";
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let settled = false, heardSomething = false;
      const settle = (value) => { if (!settled) { settled = true; clearTimeout(timer); activeRecognition = null; resolve(value); } };
      const timer = setTimeout(() => { if (!heardSomething) { rec.abort(); settle({ error: "silence" }); } }, SILENCE_MS);

      rec.onresult = (e) => {
        heardSomething = true;
        const result = e.results[e.results.length - 1];
        const alt = result[0];
        if (result.isFinal) settle({ text: alt.transcript.trim(), confidence: alt.confidence });
        else onInterim?.(alt.transcript);
      };
      rec.onerror = (e) => {
        const map = { "no-speech": "silence", network: "network", "not-allowed": "permission", "service-not-allowed": "permission", "audio-capture": "permission" };
        if (e.error !== "aborted") settle({ error: map[e.error] || "silence" });
      };
      rec.onend = () => settle({ error: "silence" });
      rec.start();
    });
  }

  async function sarvamListen(lang) {
    try {
      micStream ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return { error: "permission" };
    }
    const blob = await recordUntilPause(micStream);
    if (!blob) return { error: "silence" };
    const wav = await toWav16k(blob);
    const form = new FormData();
    form.append("audio", wav, "speech.wav");
    try {
      const res = await fetch("/api/stt", { method: "POST", body: form });
      if (!res.ok) return res.status === 503 ? browserListen(lang) : { error: "network" };
      const data = await res.json();
      if (!data.transcript) return { error: "silence" };
      return { text: data.transcript.trim(), confidence: 1, lang: data.language_code };
    } catch {
      return { error: "network" };
    }
  }

  // Record until 1.2 s of quiet after speech, 5 s of nothing at all, or 8 s total.
  function recordUntilPause(stream) {
    return new Promise((resolve) => {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const rec = new MediaRecorder(stream);
      const chunks = [];
      let spoke = false, quietSince = performance.now();
      const started = performance.now();
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => { ctx.close(); resolve(spoke && chunks.length ? new Blob(chunks, { type: rec.mimeType }) : null); };
      rec.start();
      const tick = () => {
        if (rec.state !== "recording") return;
        analyser.getFloatTimeDomainData(buf);
        const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
        const now = performance.now();
        onLevel?.(rms);
        if (rms > 0.025) { spoke = true; quietSince = now; onInterim?.("…"); }
        const tooQuiet = !spoke && now - started > SILENCE_MS;
        const doneSpeaking = spoke && now - quietSince > 1200;
        if (tooQuiet || doneSpeaking || now - started > 8000) { onLevel?.(0); rec.stop(); }
        else requestAnimationFrame(tick);
      };
      tick();
    });
  }

  function cancelListening() {
    activeRecognition?.abort();
  }

  return { speak, listen, stop, cancelListening };
}

// Any recording to 16 kHz mono WAV, the format Sarvam reads best.
export async function toWav16k(blob) {
  const decoded = await new AudioContext().decodeAudioData(await blob.arrayBuffer());
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const str = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); view.setUint32(4, 36 + pcm.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true); view.setUint32(28, 32000, true); view.setUint16(32, 2, true);
  view.setUint16(34, 16, true); str(36, "data"); view.setUint32(40, pcm.length * 2, true);
  pcm.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return new Blob([view], { type: "audio/wav" });
}

// A voice that belongs to the bus stop, not to SunoDekho: the announcer and the conductors.
// It plays through a loudspeaker filter so it sounds like a PA or a shout, not like SunoDekho,
// and nothing SunoDekho does cuts it off. If Sarvam rejects the requested voice, it uses the default one.
export async function speakAsStop(text, lang, speaker, { sarvam }) {
  const ctx = audioContext();
  if (!ctx) return false;
  const attempts = sarvam ? [speaker, null] : [];
  for (const who of attempts) {
    try {
      const res = await fetch("/api/tts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang, ...(who ? { speaker: who } : {}) }),
      });
      if (!res.ok) continue;
      const { audio_b64 } = await res.json();
      const bytes = Uint8Array.from(atob(audio_b64), (c) => c.charCodeAt(0));
      const buffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
      if (ctx.state === "suspended") await ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = who ? 1 : 0.94; // the default voice, a little lower, so it isn't SunoDekho's
      const band = ctx.createBiquadFilter();
      band.type = "bandpass"; band.frequency.value = 1500; band.Q.value = 0.7;
      const drive = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(2.2 * x); }
      drive.curve = curve;
      const g = ctx.createGain();
      g.gain.value = 1.4;
      src.connect(band).connect(drive).connect(g).connect(ctx.destination);
      src.start(0);
      return true;
    } catch { /* try the next voice */ }
  }
  return false;
}
