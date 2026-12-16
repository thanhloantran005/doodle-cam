// Sticker booth: snap a photo, get 3 sticker layouts, keep your favourite.
{
const $ = (id) => document.getElementById(id);
const W = 1080, H = 1300, P = { x: 60, y: 60, s: 960 }; // print size and photo square
const NAMES = ["star", "flower", "bunny", "swirl", "pet", "milk", "candy", "lime"];
const stickers = {};
let facing = "user", stream = null, photo = null, layouts = [], chosen = 0, busy = false;

const video = $("video"), out = $("out");
const say = (t) => { $("msg").textContent = t || ""; };
const status = (t) => { $("status").textContent = t; };
const rand = (a, b) => a + Math.random() * (b - a);
const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

const ready = Promise.all([
  ...NAMES.map((n) => new Promise((res) => { const im = new Image(); im.onload = () => { stickers[n] = im; res(); }; im.onerror = res; im.src = `stickers/${n}.png`; })),
  document.fonts ? Promise.all([document.fonts.load('60px "Rubik Bubbles"'), document.fonts.load('700 30px Silkscreen')]).catch(() => {}) : null,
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
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
    video.srcObject = stream; await video.play();
    video.classList.toggle("mirror", facing === "user");
    $("start").hidden = true; $("shutter").disabled = false; status("smile!");
  } catch (e) {
    $("startMsg").textContent = e?.name === "NotAllowedError" ? "camera blocked. allow it in your browser settings" : "couldn't start the camera";
  }
}
$("startBtn").onclick = startCam;
$("flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; if (stream) startCam(); };

// Square crop of a source into a canvas, mirrored for selfies.
function squareFrom(src, sw, sh, mirror) {
  const c = document.createElement("canvas"); c.width = c.height = P.s;
  const x = c.getContext("2d"), s = Math.min(sw, sh);
  if (mirror) { x.translate(P.s, 0); x.scale(-1, 1); }
  x.drawImage(src, (sw - s) / 2, (sh - s) / 2, s, s, 0, 0, P.s, P.s);
  return c;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
$("shutter").onclick = async () => {
  if (busy || !video.videoWidth) return;
  busy = true; $("shutter").disabled = true;
  const c = $("count"); c.hidden = false;
  for (const n of [3, 2, 1]) { c.textContent = n; status(n + "..."); await wait(800); }
  c.hidden = true; flash();
  photo = squareFrom(video, video.videoWidth, video.videoHeight, facing === "user");
  busy = false; $("shutter").disabled = false;
  makeLayouts();
};

$("pick").addEventListener("change", (e) => {
  const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
  const im = new Image();
  im.onload = () => { photo = squareFrom(im, im.width, im.height, false); URL.revokeObjectURL(im.src); $("start").hidden = true; flash(); makeLayouts(); };
  im.onerror = () => say("couldn't open that photo");
  im.src = URL.createObjectURL(f);
});

function flash() { const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go"); }

// ---------- sticker layouts ----------
// Keep the middle of the photo clear so faces stay visible.
const clearZone = { x0: P.x + 250, x1: P.x + P.s - 250, y0: P.y + 150, y1: P.y + P.s - 230 };
const inClear = (x, y) => x > clearZone.x0 && x < clearZone.x1 && y > clearZone.y0 && y < clearZone.y1;

function place(list, spots, sizeMin, sizeMax, gap) {
  const placed = [];
  for (const name of list) {
    for (let tries = 0; tries < 80; tries++) {
      const [x, y] = spots();
      const size = rand(sizeMin, sizeMax);
      if (inClear(x, y)) continue;
      if (x < size * 0.4 || x > W - size * 0.4 || y < size * 0.4 || y > H - size * 0.4) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < gap * (p.size + size) / 2)) continue;
      placed.push({ name, x, y, size, rot: rand(-28, 28) });
      break;
    }
  }
  return placed;
}

const L = P.x, R = P.x + P.s, T = P.y, B = P.y + P.s;
const recipes = [
  { label: "corners", make: (set) => {
      const corners = shuffle([[L + 40, T + 40], [R - 40, T + 40], [L + 40, B - 20], [R - 40, B - 20]]);
      let i = 0;
      return place(set.slice(0, 4), () => { const [cx, cy] = corners[i++ % 4]; return [cx + rand(-35, 35), cy + rand(-35, 35)]; }, 230, 300, 0.7);
    } },
  { label: "cluster", make: (set) => {
      const [cx, cy] = shuffle([[L + 110, B - 60], [R - 110, B - 60], [R - 110, T + 110], [L + 110, T + 110]])[0];
      const extra = place(set.slice(4, 5), () => [cx > W / 2 ? L + 60 : R - 60, cy > H / 2 ? T + 60 : B - 40], 160, 200, 0.8);
      return place(set.slice(0, 4), () => [cx + rand(-190, 190), cy + rand(-170, 170)], 190, 280, 0.55).concat(extra);
    } },
  { label: "sprinkle", make: (set) => {
      const edge = () => { const t = Math.random(); switch ((Math.random() * 4) | 0) {
        case 0: return [L + t * P.s, T + rand(-10, 40)];
        case 1: return [L + t * P.s, B + rand(-30, 20)];
        case 2: return [L + rand(-10, 40), T + t * P.s];
        default: return [R + rand(-40, 10), T + t * P.s]; } };
      return place(set.concat(set.slice(0, 2)).slice(0, 7), edge, 160, 220, 0.75);
    } },
];

function makeLayouts() {
  ready.then(() => {
    const names = NAMES.filter((n) => stickers[n]);
    layouts = recipes.map((r) => ({ label: r.label, items: r.make(shuffle(names)) }));
    chosen = 0;
    renderPicks();
    view("pick");
    say("");
  });
}

// ---------- drawing ----------
function drawPrint(ctx, items, withStickers = true) {
  ctx.clearRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#ffd1ee"); g.addColorStop(0.5, "#e6d4ff"); g.addColorStop(1, "#c9ecff");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sparkles
  ctx.fillStyle = "#ffffff";
  for (const [x, y, r] of [[30, 1100, 10], [1040, 1080, 12], [120, 1250, 8], [980, 1240, 9], [540, 1270, 6], [30, 640, 7], [1050, 420, 8]]) sparkle(ctx, x, y, r);
  // photo with white border
  ctx.save();
  ctx.shadowColor = "#7a4fbf44"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  rounded(ctx, P.x - 14, P.y - 14, P.s + 28, P.s + 28, 40); ctx.fillStyle = "#fff"; ctx.fill();
  ctx.restore();
  ctx.save(); rounded(ctx, P.x, P.y, P.s, P.s, 28); ctx.clip(); ctx.drawImage(photo, P.x, P.y, P.s, P.s); ctx.restore();
  // caption
  ctx.textAlign = "center";
  ctx.font = '84px "Rubik Bubbles", system-ui, sans-serif';
  ctx.lineJoin = "round"; ctx.lineWidth = 14; ctx.strokeStyle = "#ff3fa4"; ctx.strokeText("sticker booth", W / 2, 1150);
  ctx.fillStyle = "#ffffff"; ctx.fillText("sticker booth", W / 2, 1150);
  const d = new Date();
  ctx.font = '700 32px Silkscreen, monospace'; ctx.fillStyle = "#7a4fbf";
  ctx.fillText(`♡ ${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}.${String(d.getFullYear()).slice(2)} ♡`, W / 2, 1225);
  if (!withStickers) return;
  for (const s of items) {
    const im = stickers[s.name]; if (!im) continue;
    const k = s.size / Math.max(im.width, im.height), w = im.width * k, h = im.height * k;
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot * Math.PI / 180);
    ctx.shadowColor = "#5a2f8a55"; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
    ctx.drawImage(im, -w / 2, -h / 2, w, h); ctx.restore();
  }
}
function rounded(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
function sparkle(ctx, x, y, r) { ctx.beginPath(); ctx.moveTo(x, y - r * 2); ctx.quadraticCurveTo(x, y, x + r * 2, y); ctx.quadraticCurveTo(x, y, x, y + r * 2); ctx.quadraticCurveTo(x, y, x - r * 2, y); ctx.quadraticCurveTo(x, y, x, y - r * 2); ctx.fill(); }

function renderMain() {
  out.width = W; out.height = H;
  drawPrint(out.getContext("2d"), layouts[chosen].items);
}

function renderPicks() {
  const box = $("picks"); box.textContent = "";
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  layouts.forEach((l, i) => {
    drawPrint(c.getContext("2d"), l.items);
    const b = document.createElement("button");
    b.setAttribute("aria-pressed", i === chosen);
    b.setAttribute("aria-label", "Layout " + (i + 1) + ", " + l.label);
    b.append(Object.assign(new Image(), { src: c.toDataURL("image/jpeg", 0.8), alt: "" }), document.createTextNode(["A", "B", "C"][i] + " · " + l.label));
    b.onclick = () => { chosen = i; for (const x of box.children) x.setAttribute("aria-pressed", x === b); renderMain(); };
    box.appendChild(b);
  });
  renderMain();
}

// ---------- pick / keep ----------
$("shuffle").onclick = makeLayouts;
$("retake").onclick = () => { photo = null; view("live"); if (!stream) $("start").hidden = false; };
$("keep").onclick = () => {
  renderMain();
  const url = out.toDataURL("image/png");
  const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}`;
  $("save").href = url; $("save").download = `sticker-booth-${stamp}.png`;
  const a = Object.assign(document.createElement("a"), { href: url, download: `sticker-booth-${stamp}.png`, title: "Save this pic" });
  a.append(Object.assign(new Image(), { src: url, alt: "Kept sticker photo" }));
  $("album").prepend(a); $("albumBox").hidden = false;
  view("done");
  say("saved to your kept pics ♡ tap save to download");
};
$("change").onclick = () => { view("pick"); say(""); };
$("again").onclick = () => { photo = null; view("live"); say(""); if (!stream) $("start").hidden = false; };

view("live");
navigator.permissions?.query({ name: "camera" }).then((p) => { if (p.state === "granted") startCam(); }).catch(() => {});
}
