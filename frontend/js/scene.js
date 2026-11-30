// The bus stop. Plays data/demo_scene.json one second at a time: what the microphone hears
// (announcements) and what the camera sees (buses and their boards).
// With a recorded video and VISION_API_KEY, the Eye reads real frames; otherwise it uses the labels.

const SVG_NS = "http://www.w3.org/2000/svg";
const X = { left: 36, centre: 210, center: 210, right: 372 };
const SCALE = { small: 0.62, medium: 0.82, large: 1 };

export function createScene({ data, video, svg, clock, useVision, onAnnouncement, onFrame, onEnd }) {
  let t = 0, timer = null, announcementShownUntil = -1;
  const lastT = data.frames.at(-1).t + 4;

  if (data.has_video) {
    video.src = `/data/${data.video}`;
    video.hidden = false;
    svg.style.display = "none";
  }
  render([]);

  async function step() {
    clock.textContent = `0:${String(t).padStart(2, "0")}`;
    const ann = data.announcement;
    if (t === ann.t) {
      announcementShownUntil = t + 4;
      if (data.has_announcement_audio) new Audio(`/data/${data.announcement_audio}`).play().catch(() => {});
      onAnnouncement(ann);
    }
    let buses = data.frames.find((f) => f.t === t)?.buses ?? [];
    if (useVision && data.has_video) buses = (await readFrame()) ?? buses;
    render(buses, t <= announcementShownUntil ? ann.text : "");
    await onFrame(t, buses);
    t += 1;
    if (t > lastT) { stop(); onEnd?.(); }
  }

  async function readFrame() {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = Math.round((video.videoHeight / video.videoWidth) * 768) || 432;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.8));
    const form = new FormData();
    form.append("frame", jpeg, "frame.jpg");
    try {
      const res = await fetch("/api/vision", { method: "POST", body: form });
      return res.ok ? (await res.json()).buses : null;
    } catch { return null; }
  }

  function play() {
    stop();
    t = 0;
    if (data.has_video) { video.currentTime = 0; video.play().catch(() => {}); }
    step();
    timer = setInterval(step, 1000);
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    if (data.has_video) video.pause();
  }

  // ---------- drawing the simulated chest-camera view ----------
  function el(name, attrs, parent) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent?.appendChild(node);
    return node;
  }

  function render(buses, announcement = "") {
    if (data.has_video) return;
    svg.replaceChildren();
    const sky = el("linearGradient", { id: "sky", x1: 0, y1: 0, x2: 0, y2: 1 }, el("defs", {}, svg));
    el("stop", { offset: 0, "stop-color": "#2a2a26" }, sky);
    el("stop", { offset: 1, "stop-color": "#17160f" }, sky);
    el("rect", { x: 0, y: 0, width: 640, height: 300, fill: "url(#sky)" }, svg);
    el("rect", { x: 0, y: 196, width: 640, height: 104, fill: "#1f1e1a" }, svg);
    el("rect", { x: 0, y: 236, width: 640, height: 6, fill: "#3a382f" }, svg);
    for (let i = 0; i < 8; i++) el("rect", { x: 18 + i * 84, y: 268, width: 44, height: 4, rx: 2, fill: "#4b4839" }, svg);
    // Stop pole and sign
    el("rect", { x: 616, y: 70, width: 5, height: 170, fill: "#6d6a5c" }, svg);
    el("rect", { x: 578, y: 58, width: 58, height: 30, rx: 5, fill: "#ffc72c" }, svg);
    text("STOP", 607, 78, { size: 11, weight: 700, fill: "#0e0d0b", anchor: "middle" });

    for (const bus of buses) drawBus(bus);

    if (announcement) {
      el("rect", { x: 18, y: 16, width: 520, height: 40, rx: 8, fill: "rgba(14,13,11,0.86)", stroke: "#ffc72c", "stroke-width": 1.5 }, svg);
      text(`PA: ${announcement}`, 32, 41, { size: 12.5, fill: "#f6f2e6", clip: 500 });
    }
  }

  function drawBus(bus) {
    const s = SCALE[bus.size] ?? 0.8;
    const w = 210 * s, h = 130 * s;
    const x = X[bus.position] ?? 225, y = 236 - h;
    const g = el("g", {}, svg);
    el("rect", { x, y, width: w, height: h, rx: 12 * s, fill: "#2f6f9f" }, g);
    el("rect", { x, y: y + h * 0.62, width: w, height: h * 0.14, fill: "#e9e4d3" }, g);
    el("rect", { x: x + w * 0.08, y: y + h * 0.3, width: w * 0.84, height: h * 0.28, rx: 4, fill: "#9fc3d9", opacity: 0.85 }, g);
    el("circle", { cx: x + w * 0.2, cy: y + h, r: 13 * s, fill: "#0e0d0b" }, g);
    el("circle", { cx: x + w * 0.8, cy: y + h, r: 13 * s, fill: "#0e0d0b" }, g);
    // The route board
    el("rect", { x: x + w * 0.06, y: y + h * 0.06, width: w * 0.88, height: h * 0.2, rx: 3, fill: "#0b0a07" }, g);
    if (bus.route) {
      text(`${bus.route}  ${bus.headsign ?? ""}`, x + w * 0.1, y + h * 0.205, { size: 15 * s, weight: 700, fill: "#ffb020", clip: w * 0.8 });
    } else {
      const glare = el("radialGradient", { id: `glare${x}` }, el("defs", {}, g));
      el("stop", { offset: 0, "stop-color": "#fffbe8", "stop-opacity": 0.95 }, glare);
      el("stop", { offset: 1, "stop-color": "#fffbe8", "stop-opacity": 0 }, glare);
      el("ellipse", { cx: x + w * 0.5, cy: y + h * 0.16, rx: w * 0.5, ry: h * 0.3, fill: `url(#glare${x})` }, g);
    }
  }

  function text(str, x, y, { size = 12, weight = 400, fill = "#fff", anchor = "start", clip } = {}) {
    const node = el("text", { x, y, fill, "font-size": size, "font-weight": weight, "text-anchor": anchor, "font-family": "Atkinson, system-ui, sans-serif" }, svg);
    node.textContent = clip && str.length * size * 0.52 > clip ? `${str.slice(0, Math.floor(clip / (size * 0.52)) - 1)}…` : str;
    return node;
  }

  return { play, stop, isPlaying: () => timer !== null };
}
