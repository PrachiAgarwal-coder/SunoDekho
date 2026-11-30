// Sound and touch. A blind rider never needs the screen: every state has its own vibration
// pattern and its own short sound. Sounds are synthesised, so there are no audio files to load.

const PATTERNS = {
  listen: [40],                    // one soft buzz
  confirmed: [600],                // one long buzz: your bus
  error: [110, 70, 110, 70, 110],  // three buzzes
  notice: [60, 90, 60],            // an announcement or a bus worth knowing about
};

let ctx = null;
let haptics = true;

export function setHaptics(on) { haptics = on; }

// Called on every tap. Browsers only allow sound after a touch, so this one audio channel is
// opened by the tap and every voice line plays through it later, even after a network wait.
let speechPrimed = false;
export function unlockAudio() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  const silent = ctx.createBuffer(1, 1, 22050);
  const src = ctx.createBufferSource();
  src.buffer = silent;
  src.connect(ctx.destination);
  src.start(0);
  if (!speechPrimed && "speechSynthesis" in window) {
    speechPrimed = true;
    speechSynthesis.speak(new SpeechSynthesisUtterance(" "));
  }
}

export function audioContext() { return ctx; }

function tone(freq, start, length, gain = 0.12, type = "sine") {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = ctx.currentTime + start;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + length + 0.05);
}

const SOUNDS = {
  listen: () => tone(880, 0, 0.12),
  confirmed: () => { tone(660, 0, 0.18); tone(880, 0.14, 0.18); tone(1320, 0.28, 0.42, 0.14); },
  error: () => { tone(330, 0, 0.12, 0.1, "triangle"); tone(330, 0.18, 0.12, 0.1, "triangle"); tone(330, 0.36, 0.12, 0.1, "triangle"); },
  notice: () => { tone(740, 0, 0.12); tone(988, 0.12, 0.16); },
};

export function signal(kind) {
  if (haptics && navigator.vibrate && PATTERNS[kind]) navigator.vibrate(PATTERNS[kind]);
  SOUNDS[kind]?.();
}


// ---------- the demo stop's own sounds: a station chime, a bus pulling in, a horn ----------
function noise(seconds) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  return src;
}

export function stopSound(kind) {
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume();
  const now = ctx.currentTime;
  if (kind === "chime") {
    tone(659, 0, 0.7, 0.3); tone(523, 0.6, 1.0, 0.3);
  } else if (kind === "horn") {
    tone(392, 0, 0.7, 0.14, "square"); tone(494, 0, 0.7, 0.12, "square");
    tone(392, 0.85, 0.4, 0.14, "square"); tone(494, 0.85, 0.4, 0.12, "square");
  } else if (kind === "bus") {
    // An engine laptops can actually play: a growling sawtooth plus road noise, swelling in,
    // then the air brakes.
    const engine = ctx.createOscillator();
    engine.type = "sawtooth";
    engine.frequency.setValueAtTime(70, now); engine.frequency.linearRampToValueAtTime(110, now + 1.6); engine.frequency.linearRampToValueAtTime(60, now + 3);
    const eFilter = ctx.createBiquadFilter(); eFilter.type = "lowpass"; eFilter.frequency.value = 700;
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0, now); eg.gain.linearRampToValueAtTime(0.35, now + 1.4); eg.gain.linearRampToValueAtTime(0, now + 3.1);
    engine.connect(eFilter).connect(eg).connect(ctx.destination);
    engine.start(now); engine.stop(now + 3.2);
    const road = noise(3.2);
    const rf = ctx.createBiquadFilter(); rf.type = "bandpass"; rf.frequency.value = 500; rf.Q.value = 0.6;
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0, now); rg.gain.linearRampToValueAtTime(0.4, now + 1.6); rg.gain.linearRampToValueAtTime(0, now + 3.1);
    road.connect(rf).connect(rg).connect(ctx.destination);
    road.start(now);
    const hiss = noise(1.0);
    const high = ctx.createBiquadFilter(); high.type = "highpass"; high.frequency.value = 2500;
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0, now + 2.4); hg.gain.linearRampToValueAtTime(0.45, now + 2.5); hg.gain.exponentialRampToValueAtTime(0.001, now + 3.4);
    hiss.connect(high).connect(hg).connect(ctx.destination);
    hiss.start(now + 2.4);
  }
}
