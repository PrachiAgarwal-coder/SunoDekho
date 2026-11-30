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
  const now = ctx.currentTime;
  if (kind === "chime") {
    tone(659, 0, 0.6, 0.12); tone(523, 0.55, 0.9, 0.12);
  } else if (kind === "horn") {
    tone(392, 0, 0.55, 0.05, "square"); tone(494, 0, 0.55, 0.04, "square");
  } else if (kind === "bus") {
    // a diesel rumble that swells as the bus pulls in, then the air brakes
    const rumble = noise(3.2);
    const low = ctx.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = 160;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(0.5, now + 1.8); g.gain.linearRampToValueAtTime(0, now + 3.2);
    rumble.connect(low).connect(g).connect(ctx.destination);
    rumble.start(now);
    const hiss = noise(0.9);
    const high = ctx.createBiquadFilter(); high.type = "highpass"; high.frequency.value = 3000;
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0, now + 2.3); hg.gain.linearRampToValueAtTime(0.18, now + 2.4); hg.gain.exponentialRampToValueAtTime(0.001, now + 3.2);
    hiss.connect(high).connect(hg).connect(ctx.destination);
    hiss.start(now + 2.3);
  }
}
