// Doodle cam: live camera with a doodle filter, plus optional Claude-drawn doodles.
const $ = (id) => document.getElementById(id);
const NS = "http://www.w3.org/2000/svg";
const store = {
  get: (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } },
  set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} },
};

const LINE = "Black ink on plain white paper, thick rounded marker strokes, slightly wobbly hand-drawn lines with small gaps where lines meet, no shading, no colour, no background";
const styles = [
  { id: "cute", name: "Cute doodle",
    note: "chibi style: big round head, tiny body, small solid oval dot eyes, tiny dot nose, a short flat or tiny curved mouth, simplified hair as a few flowing outline strokes with 2-4 strand lines for bangs",
    gem: `Redraw this photo as a cute minimalist doodle. ${LINE}. People become chibi characters from about the shoulders up: big round head, small solid oval dot eyes, a tiny dot nose, a tiny short mouth, hair drawn as a few flowing outline strokes with 2-4 strand lines for bangs. Keep each person's hairstyle, glasses, hats and clothing details so they are recognisable. Pets and objects get the same cute treatment. Square image.` },
  { id: "scribble", name: "Crayon scribble",
    note: "chibi style with dot eyes and simple shapes",
    gem: "Redraw this photo as if a 5-year-old drew it with wax crayons on white paper. Messy scribbled colour fills, wobbly outlines, stick-like arms and legs, round faces with big black dot eyes and a little red smile, scribbled sky and ground in matching colours. Keep the same people, animals and objects in the same places with their real colours (hair, clothes, toys). Visible crayon texture, bright and joyful. Square image." },
  { id: "min", name: "Super simple",
    note: "as few strokes as possible, very minimal, like a 10-second doodle, still recognisable",
    gem: `Redraw this photo as a super minimal 10-second doodle with as few strokes as possible, still recognisable. ${LINE}. Faces get dot eyes and a tiny mouth. Square image.` },
];
let style = store.get("style") || "cute";
if (!["cute", "scribble", "min"].includes(style)) style = "cute";
let facing = "user";
let stream = null;
let busy = false;
let shots = [];

const video = $("video"), live = $("live"), lctx = live.getContext("2d", { willReadFrequently: true });
const work = document.createElement("canvas"), wctx = work.getContext("2d", { willReadFrequently: true });

// ---------- UI bits ----------
const say = (t, err) => { $("msg").textContent = t || ""; $("msg").className = "msg" + (err ? " err" : ""); };
const hasKey = () => !!store.get("apiKey") || !!store.get("gemKey");
const engine = () => (store.get("gemKey") ? "gemini" : store.get("apiKey") ? "claude" : "sketch");
const thick = () => store.get("thin") !== "1";
function renderMode() { $("modeTag").textContent = stream && $("result").hidden ? ({ gemini: "Gemini mode", claude: "Claude mode", sketch: "Sketch mode" })[engine()] : ""; }

$("opts").innerHTML = styles.map((s) => `<button class="chip" data-s="${s.id}" aria-pressed="${s.id === style}">${s.name}</button>`).join("");
$("opts").addEventListener("click", (e) => {
  const b = e.target.closest("[data-s]"); if (!b) return;
  style = b.dataset.s; store.set("style", style);
  for (const c of $("opts").children) c.setAttribute("aria-pressed", c.dataset.s === style);
});

// ---------- Camera ----------
async function startCam() {
  if (!navigator.mediaDevices?.getUserMedia) { $("startMsg").textContent = "This browser can't use the camera. Try Safari or Chrome."; return; }
  try {
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
    video.srcObject = stream;
    await video.play();
    $("start").hidden = true; $("shutter").disabled = false;
    renderMode(); say("");
    requestAnimationFrame(loop);
  } catch (e) {
    $("startMsg").textContent = e && e.name === "NotAllowedError"
      ? "Camera access was blocked. Allow it in your browser settings, then try again."
      : "Couldn't start the camera.";
  }
}
$("startBtn").onclick = startCam;
$("flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; if (stream) startCam(); };

// Draw the square centre of the video into a canvas of size n, mirrored for the selfie camera.
function grab(ctx, n) {
  const vw = video.videoWidth, vh = video.videoHeight, s = Math.min(vw, vh);
  ctx.canvas.width = ctx.canvas.height = n;
  ctx.save();
  if (facing === "user") { ctx.translate(n, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, (vw - s) / 2, (vh - s) / 2, s, s, 0, 0, n, n);
  ctx.restore();
}

// ---------- Built-in doodle filter ----------
// Grayscale -> blur -> difference-of-blurs edges -> threshold -> thicken. Black ink on white.
function doodleFilter(ctx, n, radius) {
  const img = ctx.getImageData(0, 0, n, n), d = img.data, N = n * n;
  const g = new Float32Array(N);
  for (let i = 0; i < N; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  const blur = (src, r) => {
    const tmp = new Float32Array(N), out = new Float32Array(N), w = 2 * r + 1;
    for (let y = 0; y < n; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * n + Math.min(n - 1, Math.max(0, x))];
      for (let x = 0; x < n; x++) { tmp[y * n + x] = s / w; s += src[y * n + Math.min(n - 1, x + r + 1)] - src[y * n + Math.max(0, x - r)]; } }
    for (let x = 0; x < n; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(n - 1, Math.max(0, y)) * n + x];
      for (let y = 0; y < n; y++) { out[y * n + x] = s / w; s += tmp[Math.min(n - 1, y + r + 1) * n + x] - tmp[Math.max(0, y - r) * n + x]; } }
    return out;
  };
  const k = Math.max(1, Math.round(n / 240));
  const a = blur(g, k), b = blur(g, 3 * k);
  let ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) ink[i] = b[i] - a[i] > 4.5 ? 1 : 0; // darker than surroundings = a line
  // remove specks
  const clean = new Uint8Array(N);
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = y * n + x; if (!ink[i]) continue;
    const c = ink[i - 1] + ink[i + 1] + ink[i - n] + ink[i + n] + ink[i - n - 1] + ink[i - n + 1] + ink[i + n - 1] + ink[i + n + 1];
    if (c >= 2) clean[i] = 1;
  }
  ink = clean;
  // thicken
  for (let p = 0; p < radius; p++) {
    const t = ink.slice();
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; if (ink[i - 1] || ink[i + 1] || ink[i - n] || ink[i + n]) t[i] = 1; }
    ink = t;
  }
  for (let i = 0; i < N; i++) { const v = ink[i] ? 17 : 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
}

let last = 0;
function loop(t) {
  if (!stream || !stream.active) return;
  if ($("result").hidden && t - last > 66 && video.videoWidth) {
    last = t;
    grab(wctx, 240);
    doodleFilter(wctx, 240, thick() ? 1 : 0);
    const n = live.clientWidth * (window.devicePixelRatio || 1) | 0;
    if (live.width !== n) live.width = live.height = n;
    lctx.imageSmoothingEnabled = true;
    lctx.filter = "blur(0.6px)";
    lctx.drawImage(work, 0, 0, n, n);
    lctx.filter = "none";
  }
  requestAnimationFrame(loop);
}

// ---------- Claude doodles ----------
let Anthropic = null;
async function client() {
  if (!Anthropic) Anthropic = (await import("https://esm.sh/@anthropic-ai/sdk@1.17.0")).default;
  return new Anthropic({ apiKey: store.get("apiKey"), dangerouslyAllowBrowser: true });
}

const prompt = () => `You are a doodle artist. Look at the attached photo and redraw its main subject as a cute hand-drawn doodle.

STYLE (very important): black ink line art on white, like a quick marker doodle. Thick rounded strokes, no shading, no color, no fills except small solid dots/ovals for eyes and nose. Lines feel loose and hand-drawn, slightly imperfect, with gentle curves. Leave small gaps where lines meet, like a real sketch. Simplify everything. ${styles.find((s) => s.id === style).note}.
If the subject is a person or people, draw each as a cute character, usually from the shoulders up, capturing hairstyle, glasses, hats, collar or clothing details so they're recognisable. If it's a pet, object, food or place, draw that in the same cute style.

CANVAS: 400 x 400, origin top-left. Centre the subject with about 40px margin.

OUTPUT: only JSON, no prose, no code fences, in this shape:
{"title":"2-5 word cute caption","shapes":[ ... ]}
Each shape is one of:
{"t":"path","d":"SVG path data using only M L C Q S A Z commands and numbers"}
{"t":"dot","cx":number,"cy":number,"rx":number,"ry":number}   (solid black oval, for eyes/nose)
Use 15 to 60 shapes. Prefer smooth C/Q curves over straight lines.`;

async function askClaude(jpegB64) {
  const c = await client();
  const res = await c.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "medium" },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    messages: [{ role: "user", content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpegB64 } },
      { type: "text", text: prompt() },
    ] }],
  });
  if (res.stop_reason === "refusal") throw new Error("Claude didn't want to draw that one. Try another photo?");
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("Claude didn't send a doodle back. Try again?");
  return JSON.parse(m[0]);
}

async function askGemini(jpegB64) {
  const res = await fetch("https://generativelanguage.googleapis.com/v1/models/gemini-3.1-flash-image:generateContent", {
    method: "POST",
    headers: { "x-goog-api-key": store.get("gemKey"), "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [
      { text: styles.find((s) => s.id === style).gem },
      { inline_data: { mime_type: "image/jpeg", data: jpegB64 } },
    ] }] }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(res.status === 400 || res.status === 403 ? "That Gemini key didn't work. Check it in settings." : data?.error?.message || "Gemini had a problem. Try again?");
    e.status = res.status === 429 ? 429 : 0; throw e;
  }
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const img = parts.filter((p) => !p.thought).map((p) => p.inline_data || p.inlineData).filter(Boolean).pop();
  if (!img?.data) throw new Error("Gemini didn't send a picture back. Try another photo?");
  return `data:${img.mime_type || img.mimeType || "image/png"};base64,${img.data}`;
}

const safeD = (d) => (typeof d === "string" && d.length < 4000 && /^[MLCQSAZmlcqsaz0-9\s,.\-eE]+$/.test(d) ? d : null);
const num = (v) => (Number.isFinite(+v) ? Math.max(-50, Math.min(450, +v)) : null);

function buildSvg(data) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 400 400"); svg.setAttribute("xmlns", NS);
  svg.innerHTML = `<defs><filter id="w" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="${(Math.random() * 99) | 0}"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter></defs><rect width="400" height="400" fill="#fff"/>`;
  const g = document.createElementNS(NS, "g");
  for (const [k, v] of Object.entries({ filter: "url(#w)", fill: "none", stroke: "#111", "stroke-width": thick() ? 7 : 5, "stroke-linecap": "round", "stroke-linejoin": "round" })) g.setAttribute(k, v);
  for (const s of (Array.isArray(data?.shapes) ? data.shapes : []).slice(0, 150)) {
    if (s.t === "path") { const d = safeD(s.d); if (!d) continue; const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); g.appendChild(p); }
    else if (s.t === "dot") {
      const v = [s.cx, s.cy, s.rx ?? s.r, s.ry ?? s.r].map(num); if (v.includes(null)) continue;
      const e = document.createElementNS(NS, "ellipse");
      e.setAttribute("cx", v[0]); e.setAttribute("cy", v[1]);
      e.setAttribute("rx", Math.min(Math.abs(v[2]), 14)); e.setAttribute("ry", Math.min(Math.abs(v[3]), 18));
      e.setAttribute("fill", "#111"); e.setAttribute("stroke", "none"); g.appendChild(e);
    }
  }
  svg.appendChild(g);
  return g.childNodes.length ? svg : null;
}

function svgToPng(svg) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => { const c = document.createElement("canvas"); c.width = c.height = 1000; c.getContext("2d").drawImage(img, 0, 0, 1000, 1000); res(c.toDataURL("image/png")); };
    img.onerror = () => res(null);
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  });
}

// ---------- Taking a shot ----------
function showResult(png, title) {
  const r = $("result"); r.textContent = "";
  r.appendChild(Object.assign(new Image(), { src: png, alt: title || "Your doodle" }));
  r.hidden = false; $("back").hidden = false; $("flip").hidden = true; $("pickLbl").hidden = true;
  renderMode();
}
function backToCam() {
  $("result").hidden = true; $("back").hidden = true; $("flip").hidden = false; $("pickLbl").hidden = false;
  renderMode(); say("");
}
$("back").onclick = backToCam;

function flash() { const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go"); }

async function process(srcCanvas) {
  busy = true; $("shutter").disabled = true; say("");
  try {
    let png, title = "";
    if (hasKey()) {
      $("busy").hidden = false;
      const small = document.createElement("canvas"); small.width = small.height = 768;
      small.getContext("2d").drawImage(srcCanvas, 0, 0, 768, 768);
      const b64 = small.toDataURL("image/jpeg", 0.85).split(",")[1];
      if (engine() === "gemini") { png = await askGemini(b64); }
      else {
      const data = await askClaude(b64);
      const svg = buildSvg(data);
      if (!svg) throw new Error("Claude couldn't find something to draw. Try another photo?");
      png = await svgToPng(svg);
      title = typeof data.title === "string" ? data.title.slice(0, 60) : "";
      }
    } else {
      const c = document.createElement("canvas"), ctx = c.getContext("2d", { willReadFrequently: true });
      c.width = c.height = 720; ctx.drawImage(srcCanvas, 0, 0, 720, 720);
      doodleFilter(ctx, 720, thick() ? 3 : 1);
      png = c.toDataURL("image/png");
    }
    if (!png) throw new Error("Something went wrong drawing that. Try again?");
    showResult(png, title); say(title);
    shots.unshift({ png, title, at: new Date() }); renderRoll();
  } catch (e) {
    const s = e?.status;
    say(s === 401 ? "That Anthropic key didn't work. Check it in settings." : s === 429 ? "Too many doodles at once. Wait a minute and try again." : e?.message || "Something went wrong. Try again?", true);
  } finally {
    busy = false; $("busy").hidden = true; $("shutter").disabled = !stream;
  }
}

$("shutter").onclick = () => {
  if (busy || !video.videoWidth) return;
  if (!$("result").hidden) { backToCam(); return; }
  flash();
  const c = document.createElement("canvas"); grab(c.getContext("2d"), 1024);
  process(c);
};

$("pick").addEventListener("change", (e) => {
  const f = e.target.files?.[0]; e.target.value = ""; if (!f || busy) return;
  const img = new Image();
  img.onload = () => {
    const s = Math.min(img.width, img.height), c = document.createElement("canvas"); c.width = c.height = 1024;
    c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 1024, 1024);
    URL.revokeObjectURL(img.src); flash(); process(c);
  };
  img.onerror = () => say("Couldn't open that photo.", true);
  img.src = URL.createObjectURL(f);
});

// ---------- Gallery ----------
function renderRoll() {
  $("rollBox").hidden = !shots.length;
  const r = $("roll"); r.textContent = "";
  shots.forEach((s, i) => {
    const wrap = document.createElement("div"); wrap.className = "shot";
    const b = document.createElement("button"); b.setAttribute("aria-label", "Show doodle " + (i + 1));
    b.appendChild(Object.assign(new Image(), { src: s.png, alt: s.title || "Doodle" }));
    b.onclick = () => { showResult(s.png, s.title); say(s.title); };
    const stamp = s.at.toTimeString().slice(0, 8).replace(/:/g, "");
    const a = Object.assign(document.createElement("a"), { href: s.png, download: `doodle-${stamp}.png`, textContent: "Save" });
    wrap.append(b, a); r.appendChild(wrap);
  });
}

// ---------- Settings ----------
$("gear").onclick = () => { $("key").value = store.get("apiKey"); $("gkey").value = store.get("gemKey"); $("thick").checked = thick(); $("settings").showModal(); };
$("setForm").addEventListener("submit", () => {
  store.set("apiKey", $("key").value.trim());
  store.set("gemKey", $("gkey").value.trim());
  store.set("thin", $("thick").checked ? "" : "1");
  renderMode();
  say({ gemini: "Gemini mode is on. Snap a photo!", claude: "Claude mode is on. Snap a photo!", sketch: "Using the built-in sketch filter." }[engine()]);
});
$("clearKey").onclick = () => { $("key").value = ""; $("gkey").value = ""; };

renderMode();
// Start right away if the camera was already allowed before.
navigator.permissions?.query({ name: "camera" }).then((p) => { if (p.state === "granted") startCam(); }).catch(() => {});
