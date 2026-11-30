// What SunoDekho keeps on the phone: the rider's settings and the journey journal.
// Nothing leaves the phone unless the rider shares it with their caregiver.

const SETTINGS_KEY = "sd-settings";
const JOURNAL_KEY = "sd-journal";
const JOURNAL_LIMIT = 300;

const DEFAULTS = {
  onboarded: false,
  lang: "hi",
  mode: "demo",          // "live": GPS, microphone, camera | "demo": the recorded Tin Factory stop
  haptics: true,
  caregiverName: "",
  caregiverPhone: "",
  homeStop: "",          // the stop picked by hand when GPS can't place the rider
};

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep going */ }
}

export const settings = {
  ...DEFAULTS,
  ...read(SETTINGS_KEY, {}),
  save(patch) {
    Object.assign(this, patch);
    const { save, reset, ...plain } = this;
    write(SETTINGS_KEY, plain);
  },
  reset() {
    Object.assign(this, DEFAULTS);
    write(SETTINGS_KEY, { ...DEFAULTS });
  },
};

// ---------- the journal ----------
// Every entry: {at: ISO time, kind, text, lat?, lon?}
// kinds: trip, announce, bus, board, ride, arrive, share, note

let lastFix = null;
export function setLastFix(fix) { lastFix = fix; }
export function getLastFix() { return lastFix; }

export const journal = {
  entries: read(JOURNAL_KEY, []),
  add(kind, text) {
    const entry = { at: new Date().toISOString(), kind, text };
    if (lastFix && Date.now() - lastFix.at < 5 * 60 * 1000) {
      entry.lat = +lastFix.lat.toFixed(5);
      entry.lon = +lastFix.lon.toFixed(5);
    }
    this.entries.unshift(entry);
    if (this.entries.length > JOURNAL_LIMIT) this.entries.length = JOURNAL_LIMIT;
    write(JOURNAL_KEY, this.entries);
    this.onChange?.();
    return entry;
  },
  clear() {
    this.entries = [];
    write(JOURNAL_KEY, []);
    this.onChange?.();
  },
  today() {
    const day = new Date().toDateString();
    return this.entries.filter((e) => new Date(e.at).toDateString() === day);
  },
  onChange: null,
};

export function mapLink(lat, lon) {
  return `https://maps.google.com/?q=${lat},${lon}`;
}

export function clock(iso) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

// A plain-text summary the caregiver can read on WhatsApp.
export function caregiverMessage({ withLocation = true } = {}) {
  const lines = ["SunoDekho update"];
  const recent = journal.today().slice(0, 6).reverse();
  for (const e of recent) lines.push(`${clock(e.at)}: ${e.text}`);
  if (withLocation && lastFix) lines.push(`Location now: ${mapLink(lastFix.lat.toFixed(5), lastFix.lon.toFixed(5))}`);
  return lines.join("\n");
}

export function whatsappLink(phone, message) {
  const digits = (phone || "").replace(/\D/g, "");
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
