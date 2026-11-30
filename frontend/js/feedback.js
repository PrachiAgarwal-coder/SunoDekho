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
