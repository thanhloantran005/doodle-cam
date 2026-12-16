// Sticker booth: full-screen camera, snap a photo, get 3 sticker layouts on it, keep your favourite.
{
const $ = (id) => document.getElementById(id);
const NAMES = ["star", "flower", "bunny", "swirl", "pet", "milk", "candy", "lime"];
const stickers = {};
let facing = "user", stream = null, photo = null, W = 1080, H = 1920, layouts = [], chosen = 0, busy = false;

const video = $("video"), out = $("out");
const say = (t) => { $("msg").textContent = t || ""; };
const status = (t) => { $("status").textContent = t; };
const rand = (a, b) => a + Math.random() * (b - a);
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const ready = Promise.all([
  ...NAMES.map((n) => new Promise((res) => { const im = new Image(); im.onload = () => { stickers[n] = im; res(); }; im.onerror = res; im.src = `stickers/${n}.png`; })),
  document.fonts ? document.fonts.load("700 40px Silkscreen").catch(() => {}) : null,
]);

// ---------- views ----------
function view(v) {
  $("liveCtl").hidden = v !== "live";
  $("pickCtl").hidden = v !== "pick";
  $("doneCtl").hidden = v !== "done";
  $("picks").hidden = v !== "pick";
  out.hidden = v === "live";
  video.hidden = v !== "live";
  status({ live: stream ? "smile!" : "ready", pick: "pick one", done: "kept ♡" }[v]);
}

// ---------- camera ----------
async function startCam() {
  if (!navigator.mediaDevices?.getUserMedia) { $("startMsg").textContent = "this browser can't use the camera"; return; }
  try {
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
    video.srcObject = stream; await video.play();
    video.classList.toggle("mirror", facing === "user");
    $("start").hidden = true; $("shutter").disabled = false; status("smile!");
  } catch (e) {
    $("startMsg").textContent = e?.name === "NotAllowedError" ? "camera blocked. allow it in your browser settings" : "couldn't start the camera";
  }
}
$("startBtn").onclick = startCam;
$("flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; if (stream) startCam(); };

// Crop the source the same way the screen shows it (object-fit: cover), at the screen's shape.
function capture(src, sw, sh, mirror) {
  const cam = $("cam"), a = cam.clientWidth / cam.clientHeight;
  W = 1080; H = Math.round(W / a);
  if (H > 2400) { H = 2400; W = Math.round(H * a); }
  let cw = sw, ch = sw / a;
  if (ch > sh) { ch = sh; cw = sh * a; }
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  if (mirror) { x.translate(W, 0); x.scale(-1, 1); }
  x.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, W, H);
  return c;
}

$("shutter").onclick = async () => {
  if (busy || !video.videoWidth) return;
  busy = true; $("shutter").disabled = true;
  const c = $("count"); c.hidden = false;
  for (const n of [3, 2, 1]) { c.textContent = n; status(n + "..."); await wait(800); }
  c.hidden = true; flash();
  photo = capture(video, video.videoWidth, video.videoHeight, facing === "user");
  busy = false; $("shutter").disabled = false;
  makeLayouts();
};

$("pick").addEventListener("change", (e) => {
  const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
  const im = new Image();
  im.onload = () => { photo = capture(im, im.width, im.height, false); URL.revokeObjectURL(im.src); $("start").hidden = true; flash(); makeLayouts(); };
  im.onerror = () => say("couldn't open that photo");
  im.src = URL.createObjectURL(f);
});

function flash() { const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go"); }

// ---------- sticker layouts (all inside the photo) ----------
function place(list, spot, sMin, sMax, gap) {
  const m = Math.min(W, H), placed = [];
  // keep the middle clear so faces stay visible
  const clear = (x, y) => x > W * 0.27 && x < W * 0.73 && y > H * 0.16 && y < H * 0.66;
  for (const name of list) {
    for (let t = 0; t < 120; t++) {
      const [x, y] = spot(), size = rand(sMin, sMax) * m, r = size * 0.42;
      if (clear(x, y)) continue;
      if (x < r || x > W - r || y < r || y > H - r) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < gap * (p.size + size) / 2)) continue;
      placed.push({ name, x, y, size, rot: rand(-25, 25) });
      break;
    }
  }
  return placed;
}

const recipes = [
  { label: "corners", make: (set) => {
      const pts = shuffle([[0.17, 0.12], [0.83, 0.12], [0.17, 0.86], [0.83, 0.86]]); let i = 0;
      return place(set.slice(0, 4), () => { const [px, py] = pts[i++ % 4]; return [W * px + rand(-30, 30), H * py + rand(-30, 30)]; }, 0.26, 0.34, 0.7);
    } },
  { label: "cluster", make: (set) => {
      const [px, py] = shuffle([[0.2, 0.84], [0.8, 0.84], [0.8, 0.14], [0.2, 0.14]])[0];
      const main = place(set.slice(0, 4), () => [W * px + rand(-0.17, 0.17) * W, H * py + rand(-0.1, 0.1) * H], 0.22, 0.32, 0.55);
      const one = place(set.slice(4, 5), () => [W * (1 - px) + rand(-30, 30), H * (1 - py) + rand(-30, 30)], 0.18, 0.22, 0.8);
      return main.concat(one);
    } },
  { label: "sprinkle", make: (set) => {
      const edge = () => { const t = Math.random(); switch ((Math.random() * 4) | 0) {
        case 0: return [t * W, rand(0.04, 0.12) * H];
        case 1: return [t * W, rand(0.84, 0.95) * H];
        case 2: return [rand(0.05, 0.16) * W, t * H];
        default: return [rand(0.84, 0.95) * W, t * H]; } };
      return place(set.concat(set.slice(0, 2)).slice(0, 7), edge, 0.16, 0.22, 0.75);
    } },
];

function makeLayouts() {
  ready.then(() => {
    const names = NAMES.filter((n) => stickers[n]);
    layouts = recipes.map((r) => ({ label: r.label, items: r.make(shuffle(names)) }));
    chosen = 0; renderPicks(); view("pick"); say("");
  });
}

// ---------- drawing ----------
function draw(ctx, items) {
  ctx.drawImage(photo, 0, 0, W, H);
  for (const s of items) {
    const im = stickers[s.name]; if (!im) continue;
    const k = s.size / Math.max(im.width, im.height), w = im.width * k, h = im.height * k;
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot * Math.PI / 180);
    ctx.shadowColor = "#2a0f4a66"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
    ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore();
  }
  // digicam date stamp
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  ctx.save();
  ctx.font = `700 ${Math.round(W * 0.04)}px Silkscreen, monospace`; ctx.textAlign = "right";
  ctx.fillStyle = "#ff9a3c"; ctx.shadowColor = "#ff5a00"; ctx.shadowBlur = 10;
  ctx.fillText(`'${String(d.getFullYear()).slice(2)} ${z(d.getMonth() + 1)} ${z(d.getDate())}`, W * 0.95, H * 0.975);
  ctx.restore();
}

function renderMain() { out.width = W; out.height = H; draw(out.getContext("2d"), layouts[chosen].items); }

function renderPicks() {
  const box = $("picks"); box.textContent = "";
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  layouts.forEach((l, i) => {
    draw(c.getContext("2d"), l.items);
    const b = document.createElement("button");
    b.setAttribute("aria-pressed", i === chosen);
    b.setAttribute("aria-label", "Layout " + (i + 1) + ", " + l.label);
    b.append(Object.assign(new Image(), { src: c.toDataURL("image/jpeg", 0.7), alt: "" }), document.createTextNode(l.label));
    b.onclick = () => { chosen = i; for (const x of box.children) x.setAttribute("aria-pressed", x === b); renderMain(); };
    box.appendChild(b);
  });
  renderMain();
}

// ---------- pick / keep ----------
$("shuffle").onclick = makeLayouts;
const backToCam = () => { photo = null; view("live"); say(""); if (!stream) $("start").hidden = false; };
$("retake").onclick = backToCam;
$("again").onclick = backToCam;
$("keep").onclick = () => {
  renderMain();
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  $("save").href = out.toDataURL("image/png");
  $("save").download = `sticker-booth-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.png`;
  view("done"); say("tap save to download ♡");
};
$("change").onclick = () => { view("pick"); say(""); };

view("live");
navigator.permissions?.query({ name: "camera" }).then((p) => { if (p.state === "granted") startCam(); }).catch(() => {});
}
