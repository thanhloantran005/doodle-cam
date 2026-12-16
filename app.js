// Meme cam: make a face, the matching meme appears over it.
const LIB = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3";

const $ = (id) => document.getElementById(id);
const video = $("video"), view = $("view"), ctx = view.getContext("2d");

// Each meme and the face that triggers it.
const MEMES = [
  { id: "shocked", file: "turtle", label: "shocked", hint: "open mouth" },
  { id: "happy", file: "cat", label: "happy", hint: "big smile" },
  { id: "unimpressed", file: "fox", label: "unimpressed", hint: "half-closed eyes" },
  { id: "sideeye", file: "monkey", label: "side-eye", hint: "look sideways" },
  { id: "angry", file: "fist", label: "angry", hint: "frown" },
];
for (const m of MEMES) { m.img = new Image(); m.img.src = `memes/full/${m.file}.jpg`; }
const HOLD = 2000; // ms to hold a face before its meme shows

$("legend").innerHTML = MEMES.map((m) => `<li id="lg-${m.id}"><img src="memes/${m.file}.png" alt="">${m.hint}</li>`).join("");

let landmarker = null, stream = null, facing = "user", running = false, frozen = false;
let shown = null, candidate = null, streak = 0, popAt = 0, pending = null, pendingAt = 0;
let pos = null; // smoothed overlay position

const chip = (t, on) => { $("chip").textContent = t; $("chip").classList.toggle("on", !!on); };

// ---------- face model ----------
let useCPU = false;
async function loadModel() {
  const { FaceLandmarker, FilesetResolver } = await import(LIB + "/vision_bundle.mjs");
  const files = await FilesetResolver.forVisionTasks(LIB + "/wasm");
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", delegate },
    outputFaceBlendshapes: true, runningMode: "VIDEO", numFaces: 1,
  });
  if (!useCPU) { try { return await FaceLandmarker.createFromOptions(files, opts("GPU")); } catch (e) { console.warn("GPU failed", e); } }
  return await FaceLandmarker.createFromOptions(files, opts("CPU"));
}
function initModel() {
  landmarker = null;
  loadModel().then((l) => { landmarker = l; if (stream) chip("make a face"); })
    .catch((e) => { console.error(e); chip("face tracking didn't load"); $("startMsg").textContent = "Face tracking didn't load. Check your connection and reload."; });
}
initModel();

// ---------- expressions ----------
function classify(cats) {
  const s = {}; for (const c of cats) s[c.categoryName] = c.score;
  const avg = (a, b) => ((s[a] || 0) + (s[b] || 0)) / 2;
  const smile = avg("mouthSmileLeft", "mouthSmileRight");
  const blink = avg("eyeBlinkLeft", "eyeBlinkRight");
  const look = Math.max(avg("eyeLookOutLeft", "eyeLookInRight"), avg("eyeLookInLeft", "eyeLookOutRight"));
  if ((s.jawOpen || 0) > 0.45 || avg("eyeWideLeft", "eyeWideRight") > 0.5) return "shocked";
  if (smile > 0.5) return "happy";
  if (look > 0.5) return "sideeye";
  if (avg("browDownLeft", "browDownRight") > 0.4) return "angry";
  if (smile < 0.3 && ((blink > 0.35 && blink < 0.85) || avg("eyeSquintLeft", "eyeSquintRight") > 0.55)) return "unimpressed";
  return null;
}

function setShown(id) {
  shown = id; popAt = performance.now();
  for (const m of MEMES) $("lg-" + m.id).classList.toggle("on", m.id === shown);
  const m = MEMES.find((x) => x.id === shown);
  chip(m ? m.label + "!" : "make a face", !!m);
}

function settle(label) {
  if (label === candidate) streak++; else { candidate = label; streak = 1; }
  if (!label) {
    if (streak >= 8 && (shown || pending)) { pending = null; setShown(null); }
    return;
  }
  if (streak < 3 || label === shown) return;
  const now = performance.now();
  if (pending !== label) { pending = label; pendingAt = now; }
  const left = HOLD - (now - pendingAt);
  if (left <= 0) { pending = null; setShown(label); }
  else if (!shown) chip(`${MEMES.find((x) => x.id === label).label}… ${Math.ceil(left / 1000)}`);
}

// ---------- camera + render loop ----------
async function startCam() {
  if (!navigator.mediaDevices?.getUserMedia) { $("startMsg").textContent = "This browser can't use the camera."; return; }
  try {
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
    video.srcObject = stream; await video.play();
    $("start").hidden = true; $("shutter").disabled = false;
    chip(landmarker ? "make a face" : "loading…");
    if (!running) { running = true; requestAnimationFrame(loop); }
  } catch (e) {
    $("startMsg").textContent = e?.name === "NotAllowedError" ? "Camera access is blocked. Allow it in your browser settings." : "Couldn't start the camera.";
  }
}
$("startBtn").onclick = startCam;
$("flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; pos = null; startCam(); };

let lastT = -1;
function loop() {
  requestAnimationFrame(loop);
  if (frozen || !video.videoWidth) return;
  const W = video.videoWidth, H = video.videoHeight, mirror = facing === "user";
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
  ctx.save();
  if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, 0, 0, W, H);
  ctx.restore();

  let face = null;
  if (landmarker && video.currentTime !== lastT) {
    lastT = video.currentTime;
    let r;
    try { r = landmarker.detectForVideo(video, performance.now()); }
    catch (e) { console.error(e); if (!useCPU) { useCPU = true; initModel(); chip("loading…"); } return; }
    if (r.faceLandmarks?.length) {
      face = r.faceLandmarks[0];
      settle(classify(r.faceBlendshapes[0].categories));
    } else { settle(null); pos = null; }
  }
  if (face) {
    const px = (p) => (mirror ? (1 - p.x) : p.x) * W, py = (p) => p.y * H;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of face) { const x = px(p), y = py(p); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const a = face[33], b = face[263]; // outer eye corners
    const target = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, s: Math.max(x1 - x0, y1 - y0) * 1.15, r: Math.atan2(py(b) - py(a), px(b) - px(a)) };
    if (mirror) target.r = Math.atan2(py(a) - py(b), px(a) - px(b));
    pos = pos ? { x: pos.x + (target.x - pos.x) * 0.5, y: pos.y + (target.y - pos.y) * 0.5, s: pos.s + (target.s - pos.s) * 0.4, r: pos.r + (target.r - pos.r) * 0.4 } : target;
  }
  const m = MEMES.find((x) => x.id === shown);
  if (m && pos && m.img.complete && m.img.naturalWidth) {
    const t = Math.min(1, (performance.now() - popAt) / 200), pop = 0.6 + 0.4 * (1 - (1 - t) ** 3);
    const iw = m.img.naturalWidth, ih = m.img.naturalHeight;
    const w = pos.s * 1.25 * pop, h = w * ih / iw, b = w * 0.025, r = w * 0.06;
    ctx.save(); ctx.translate(pos.x, pos.y); ctx.rotate(pos.r);
    ctx.shadowColor = "#0009"; ctx.shadowBlur = w * 0.06; ctx.shadowOffsetY = w * 0.02;
    ctx.beginPath(); ctx.roundRect(-w / 2 - b, -h / 2 - b, w + 2 * b, h + 2 * b, r + b); ctx.fillStyle = "#fff"; ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, r); ctx.clip();
    ctx.drawImage(m.img, -w / 2, -h / 2, w, h); ctx.restore();
  }
}

// ---------- shutter ----------
$("shutter").onclick = () => {
  if (!video.videoWidth) return;
  const f = $("flash"); f.classList.remove("go"); void f.offsetWidth; f.classList.add("go");
  const url = view.toDataURL("image/png");
  frozen = true;
  $("shot").src = url; $("shot").hidden = false;
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  $("save").href = url;
  $("save").download = `meme-cam-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.png`;
  $("liveCtl").hidden = true; $("doneCtl").hidden = false; $("legend").hidden = true;
};
$("retake").onclick = () => {
  frozen = false; $("shot").hidden = true;
  $("liveCtl").hidden = false; $("doneCtl").hidden = true; $("legend").hidden = false;
};

navigator.permissions?.query({ name: "camera" }).then((p) => { if (p.state === "granted") startCam(); }).catch(() => {});
