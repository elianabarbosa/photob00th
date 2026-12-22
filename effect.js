/* The glitch: finds you, decides which parts of you 'match the wall', and tears them out. */
if (location.hash === '#window') document.documentElement.classList.add('window');
const $ = id => document.getElementById(id);
const W = 1080, H = 720;                   // output
const MW = 540, MH = 360, N = MW * MH;     // mask
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/';

const FACE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/face_detection@0.4.1646425229/';

const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const out = $('out'), octx = out.getContext('2d');
const small = makeCanvas(MW, MH), sctx = small.getContext('2d', { willReadFrequently: true });
const work = makeCanvas(MW, MH), wctx = work.getContext('2d', { willReadFrequently: true });
const soft = makeCanvas(320, 213), fctx = soft.getContext('2d');       // throws away detail, like an old webcam
const look = makeCanvas(MW, MH), lctx = look.getContext('2d');
const maskC = makeCanvas(MW, MH), mctx = maskC.getContext('2d');
const person = makeCanvas(W, H), pctx = person.getContext('2d');
const maskImg = mctx.createImageData(MW, MH);
const cam = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
const F = () => new Float32Array(N);
const R = F(), G = F(), B = F(), S = F(), M = F(), E = F(), P = F(), L = F(), motion = F(), held = F(), tmp = F();

let current = null;                        // the chosen backdrop, null = Normal
let gridOpen = true, segmenter = null, cutout = null;

function cover(ctx, src, w, h, mirror) {
  const sw = src.videoWidth || src.naturalWidth || src.width;
  const sh = src.videoHeight || src.naturalHeight || src.height;
  if (!sw) return;
  const s = Math.max(w / sw, h / sh);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  if (mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(src, (w - sw * s) / 2, (h - sh * s) / 2, sw * s, sh * s);
  ctx.restore();
}

function blur(src, r) {                    // fast box blur
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < MH; y++) {
    const o = y * MW;
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[o + Math.min(MW - 1, Math.max(0, i))];
    for (let x = 0; x < MW; x++) {
      tmp[o + x] = s * k;
      s += src[o + Math.min(MW - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < MW; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += tmp[Math.min(MH - 1, Math.max(0, i)) * MW + x];
    for (let y = 0; y < MH; y++) {
      src[y * MW + x] = s * k;
      s += tmp[Math.min(MH - 1, y + r + 1) * MW + x] - tmp[Math.max(0, y - r) * MW + x];
    }
  }
}

/* ---- The pretend memory of your room ----
   The old app compared you to a photo of your empty room and dropped every pixel that
   matched. This makes up a room instead: uneven patches close to your skin tone, fixed in
   place. You move through them, so the holes land differently with every pose.
   Picking a backdrop makes up a new room, like re-learning the background used to. */
let room;
const tmpMotion = F();
function lumps(rx, ry = rx) {              // random smooth pattern, average 0, spread 1, wraps at edges
  let a = F();
  for (let i = 0; i < N; i++) a[i] = Math.random() - 0.5;
  for (let pass = 0; pass < 3; pass++) {
    let b = F();
    for (let y = 0; y < MH; y++) {
      let t = 0;
      for (let i = -rx; i <= rx; i++) t += a[y * MW + (i + MW) % MW];
      for (let x = 0; x < MW; x++) { b[y * MW + x] = t; t += a[y * MW + (x + rx + 1) % MW] - a[y * MW + (x - rx + MW) % MW]; }
    }
    a = F();
    for (let x = 0; x < MW; x++) {
      let t = 0;
      for (let i = -ry; i <= ry; i++) t += b[((i + MH) % MH) * MW + x];
      for (let y = 0; y < MH; y++) { a[y * MW + x] = t; t += b[((y + ry + 1) % MH) * MW + x] - b[((y - ry + MH) % MH) * MW + x]; }
    }
  }
  let m = 0, v = 0;
  for (const x of a) m += x; m /= N;
  for (const x of a) v += (x - m) ** 2; v = Math.sqrt(v / N);
  for (let i = 0; i < N; i++) a[i] = (a[i] - m) / v;
  return a;
}
function newRoom() {
  const fine = lumps(1, 2), mid = lumps(3, 4);
  const torn = F();                        // ragged at several sizes, like the original's edges
  for (let i = 0; i < N; i++) torn[i] = fine[i] * 0.55 + mid[i] * 0.85;
  const big = lumps(26, 38), small = lumps(8, 14), patch = F();
  for (let i = 0; i < N; i++) patch[i] = big[i] * 0.95 + small[i] * 0.45;     // holes from tiny to half a face
  // Some areas crumble into specks and shreds, others drop out in clean chunks
  const grit = lumps(20, 26), crumble = F(), shred = lumps(1, 7), crumb = lumps(2);
  for (let i = 0; i < N; i++) crumble[i] = Math.max(0.25, Math.min(3, 1 + grit[i] * 0.95));
  const mixed = F(), kind = lumps(28);
  for (let i = 0; i < N; i++) { const k = Math.max(0, Math.min(1, kind[i] + 0.5)); mixed[i] = shred[i] * k + crumb[i] * (1 - k); }
  room = { crumble, mixed, jolts: [], nextJolt: 0, clock: 0, moving: true, wake: 30, sawEyes: false, patch, cluster: lumps(22, 30), scrap: lumps(9, 16), torn,
           typical: 0.18,                             // how much of you goes missing on average, not a quota
           leaks: 0.012 + Math.random() * 0.018,       // share of the real room that shows
           limit: null, bodyLimit: null, chin: null, skin: null, cloth: null,
           wander: Array.from({ length: 6 }, () => Math.random() * 6.28), pose: null,
           seenR: F(), seenG: F(), seenB: F(), seen: new Uint8Array(N),      // real wall, remembered as you uncover it
           odd: F(), leakLimit: null, tick: 0 };
}

// First value below which `share` of the counted pixels fall
function cutoff(hist, total, share) {
  let seen = 0, k = 0;
  while (k < hist.length - 1 && (seen += hist[k]) < total * share) k++;
  return k;
}

// The app mostly failed on whatever stood out in the room: lamps, folds, frames, edges.
// Measure how much each room pixel differs from its surroundings, ignoring you.
const aR = F(), aG = F(), aB = F(), aW = F();
function studyRoom() {
  for (let i = 0; i < N; i++) {
    const w = S[i] < 0.08 ? 1 : 0.0001;
    aR[i] = R[i] * w; aG[i] = G[i] * w; aB[i] = B[i] * w; aW[i] = w;
  }
  for (const a of [aR, aG, aB, aW]) { blur(a, 38); blur(a, 38); }
  const hist = new Uint32Array(500), first = room.leakLimit === null;
  let total = 0;
  for (let i = 0; i < N; i++) {
    if (S[i] >= 0.08) continue;            // remember what was there before you covered it
    const w = aW[i], d = Math.abs(R[i] - aR[i] / w) + Math.abs(G[i] - aG[i] / w) + Math.abs(B[i] - aB[i] / w);
    const score = Math.min(d, 150) + room.scrap[i] * 28 + room.cluster[i] * 14 + room.torn[i] * 24;
    room.odd[i] = first || !room.odd[i] ? score : room.odd[i] + (score - room.odd[i]) * 0.15;
    hist[Math.max(0, Math.min(499, 400 - room.odd[i] | 0))]++; total++;
  }
  const limit = 400 - cutoff(hist, total, room.leaks);
  room.leakLimit = first ? limit : room.leakLimit + (limit - room.leakLimit) * 0.1;
}

function buildMask(px, seg) {
  for (let i = 0, a = 0; i < N; i++, a += 4) {
    R[i] = px[a]; G[i] = px[a + 1]; B[i] = px[a + 2]; S[i] = seg[a + 3] / 255;
  }
  blur(R, 1); blur(G, 1); blur(B, 1); blur(S, 2);
  if (room.tick++ % 12 === 0 && room.moving) studyRoom();

  // Your skin tone: the brighter, warmer pixels inside your outline
  let n = 0, lum = 0, count = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < N; i += 7) if (S[i] > 0.8) { n++; lum += R[i] + G[i] + B[i]; }
  const avg = lum / (n || 1);
  for (let i = 0; i < N; i += 7)
    if (S[i] > 0.8 && R[i] > G[i] && G[i] > B[i] * 0.85 && R[i] - B[i] > 22 && R[i] - B[i] < 110 && R[i] + G[i] + B[i] > avg) {
      count++; r += R[i]; g += G[i]; b += B[i];
    }
  if (count > 40) {
    const now = [r / count, g / count, b / count];
    room.skin = room.skin ? room.skin.map((v, c) => v + (now[c] - v) * 0.05) : now;
  }
  const [sr, sg, sb] = room.skin || [170, 135, 120];

  // Where your head ends. Head and body get their own share of the damage
  const chin = eyes ? (eyes[1] + eyes[3]) / 2 + Math.hypot(eyes[0] - eyes[2], eyes[1] - eyes[3]) * 1.9 : room.chin ?? MH * 0.6;
  room.chin = room.chin === null ? chin : room.chin + (chin - room.chin) * 0.3;

  // Remember the real wall wherever you aren't, and notice where things are moving
  let stir = 0, inside = 0;
  for (let i = 0; i < N; i++) {
    const l = (R[i] + G[i] + B[i]) / 3, d = Math.max(0, Math.abs(l - L[i]) - 5);
    L[i] = l; tmpMotion[i] = Math.min(60, d);
    if (S[i] < 0.03) {
      const w = room.seen[i] ? 0.15 : 1;
      room.seenR[i] += (R[i] - room.seenR[i]) * w; room.seenG[i] += (G[i] - room.seenG[i]) * w; room.seenB[i] += (B[i] - room.seenB[i]) * w;
      room.seen[i] = 1;
    }
  }
  blur(tmpMotion, 5);
  for (let i = 0; i < N; i++) {
    motion[i] = Math.max(motion[i] * 0.86, tmpMotion[i]);        // breaks at once, heals over about half a second
    if (S[i] > 0.5) { stir += motion[i]; inside++; }
  }
  stir /= inside || 1;

  // Moving or not? Needs a clear push to start and has to calm right down to stop
  if (eyes && !room.sawEyes) { room.sawEyes = true; room.wake = room.tick + 15; }
  room.moving = room.tick < room.wake || stir > (room.moving ? 0.8 : 1.6);
  if (room.moving) shakeUp(stir);

  // The old camera re-exposed whenever you moved, so what matched kept changing.
  // Lean, turn or come closer and the matching shade slides across you.
  if (eyes) {
    const now = [(eyes[0] + eyes[2]) / 2 / MW, (eyes[1] + eyes[3]) / 2 / MH, Math.hypot(eyes[0] - eyes[2], eyes[1] - eyes[3]) / 100, (eyes[3] - eyes[1]) / 60];
    room.pose = room.pose ? room.pose.map((v, c) => v + (now[c] - v) * 0.35) : now;
  }
  const [px0, py0, near, tilt] = room.pose || [0.5, 0.4, 0.6, 0], w = room.wander;
  const drift = 0.16 * Math.sin(px0 * 17 + w[0]) + 0.14 * Math.sin(py0 * 21 + w[1]) + 0.14 * Math.sin(near * 14 + w[2]) + 0.06 * Math.sin(tilt * 9 + w[3]);
  const drift2 = 0.19 * Math.sin(px0 * 14 + w[4]) + 0.15 * Math.sin(py0 * 18 + w[5]) + 0.09 * Math.sin(near * 11 + w[0]);

  // Some poses barely break, others lose half a cheek
  const luck = 13 * Math.sin(px0 * 23 + w[5]) + 9 * Math.sin((py0 + near) * 19 + w[1]);
  const luckB = 13 * Math.sin(px0 * 19 + w[3]) + 9 * Math.sin((py0 - near) * 16 + w[4]);

  // Light rarely falls evenly, so one side of you matches more than the other
  const slant = 0.10 * Math.sin(px0 * 20 + w[4]) + 0.08 * Math.sin((near + tilt) * 13 + w[1]), midX = px0 * MW, wide = near * 100 || 60;

  // Typical shade of your clothes
  let cn = 0, cr = 0, cg = 0, cb = 0;
  for (let i = Math.max(0, room.chin | 0) * MW; i < N; i += 5) if (S[i] > 0.8) { cn++; cr += R[i]; cg += G[i]; cb += B[i]; }
  if (cn > 60) {
    const now = [cr / cn, cg / cn, cb / cn];
    room.cloth = room.cloth ? room.cloth.map((v, c) => v + (now[c] - v) * 0.02) : now;
  }
  const [kr, kg, kb] = room.cloth || [sr, sg, sb];

  // How closely does each pixel match the wall behind it? Low = about to vanish
  const far = (dr, dg, db) => { const l = (dr + dg + db) / 3; return (Math.abs(dr - l) + Math.abs(dg - l) + Math.abs(db - l)) * 2 + Math.abs(l) * 1.25; };
  const hist = new Uint32Array(400), histB = new Uint32Array(400);
  let head = 0, body = 0;
  for (let i = 0; i < N; i++) {
    if (S[i] < 0.5) continue;
    const k = 0.98 + room.patch[i] * 0.15 + drift + slant * Math.max(-1.6, Math.min(1.6, (i % MW - midX) / wide)), k2 = 0.98 + room.patch[i] * 0.17 + drift2;
    const rough = 85 + (room.torn[i] * 7 + room.mixed[i] * 7) * room.crumble[i] - room.cluster[i] * 5 - Math.min(26, motion[i] * 1.5) - jolt[i];
    const skin = far(R[i] - sr * k, G[i] - sg * k, B[i] - sb * k);
    const wall = room.seen[i] ? far(R[i] - room.seenR[i], G[i] - room.seenG[i], B[i] - room.seenB[i]) * 1.4 + 6 : 999;
    E[i] = rough + Math.min(skin, wall, 78);                    // the cap lets random breaks reach hair too
    P[i] = rough + Math.min(skin, wall, far(R[i] - kr * k2, G[i] - kg * k2, B[i] - kb * k2));
    if ((i / MW | 0) < room.chin) { hist[Math.max(0, Math.min(399, E[i] | 0))]++; head++; }
    else { histB[Math.max(0, Math.min(399, P[i] | 0))]++; body++; }
  }
  guardEyes();
  // The cutoff barely moves, so damage comes and goes with your pose. Only the extremes are capped.
  const settle = (old, h, n) => {
    if (!n) return old;
    const mid = cutoff(h, n, room.typical);
    return old === null ? mid : old + (mid - old) * (room.tick < 25 ? 0.15 : 0.006);
  };
  const cap = (v, h, n) => v === null ? 0 : Math.max(cutoff(h, n, 0.012), Math.min(cutoff(h, n, 0.42), v));
  if (room.moving) { room.limit = settle(room.limit, hist, head); room.bodyLimit = settle(room.bodyLimit, histB, body); }
  const headCut = cap(room.limit === null ? null : room.limit + luck, hist, head);
  const bodyCut = cap(room.bodyLimit === null ? null : room.bodyLimit + luckB, histB, body);
  const leakCut = room.leakLimit;

  for (let i = 0; i < N; i++) {
    const you = S[i] + room.torn[i] * 0.1 - Math.max(0, jolt[i]) * 0.004 > 0.5;      // torn outline
    if (!you) { hole[i] = 2; M[i] = room.odd[i] > leakCut ? 1 : 0; continue; }
    if (S[i] < 0.5) { M[i] = 1; continue; }
    if (!room.moving && motion[i] < 9 && hole[i] !== 2) { M[i] = 1 - hole[i]; continue; }     // still: keep it exactly as it was
    const t = Math.max(0, Math.min(1, ((i / MW | 0) - room.chin) / 40 + 0.5));   // blend at the neck, no seam
    M[i] = (E[i] - headCut) * (1 - t) + (P[i] - bodyCut) * t < 0 ? 0 : 1;
    hole[i] = 1 - M[i];
  }
  blur(M, 1);                              // removes single specks, keeps the jagged edges
  for (let i = 0; i < N; i++) {
    held[i] = held[i] * 0.2 + M[i] * 0.8;
    maskImg.data[i * 4 + 3] = Math.max(0, Math.min(1, (held[i] - 0.5) * 5 + 0.5)) * 255;
  }
  mctx.putImageData(maskImg, 0, 0);
}

/* ---- The old laptop camera ----
   Low resolution, grain and a bit of smear when you move. Colours are left alone. */
const GRAIN = N * 2;
const grain = new Float32Array(GRAIN), blotR = F(), blotB = F();
(() => {
  for (let i = 0; i < GRAIN; i++) grain[i] = (Math.random() + Math.random() + Math.random() - 1.5) * 1.9;
  const a = lumps(1), b = lumps(1), c = lumps(3), d = lumps(3);
  for (let i = 0; i < N; i++) { blotR[i] = a[i] * 0.7 + c[i] * 0.6; blotB[i] = b[i] * 0.7 + d[i] * 0.6; }
})();
const Y = F(), Ysoft = F(), smear = new Float32Array(N * 3), lookImg = lctx.createImageData(MW, MH);
let smearReady = false;
function oldCamera(px) {
  const keep = smearReady ? 0.3 : 0; smearReady = true;
  for (let i = 0, a = 0, j = 0; i < N; i++, a += 4, j += 3) {
    for (let c = 0; c < 3; c++) smear[j + c] = smear[j + c] * keep + px[a + c] * (1 - keep);
    Ysoft[i] = Y[i] = smear[j] * 0.3 + smear[j + 1] * 0.59 + smear[j + 2] * 0.11;
  }
  blur(Ysoft, 2);
  const g0 = Math.random() * N | 0, b0 = Math.random() * N | 0, d = lookImg.data;
  for (let i = 0, a = 0, j = 0; i < N; i++, a += 4, j += 3) {
    const dark = 1 - Math.min(1, Y[i] / 255), edge = (Y[i] - Ysoft[i]) * 0.3;
    const n = edge + grain[g0 + i] * (4 + 6 * dark);             // more grain in the shadows
    const blot = 2.5 + 3 * dark;                                 // faint colour speckle, averages to zero
    let k = i + b0; if (k >= N) k -= N;
    d[a]     = smear[j] + n + blotR[k] * blot;
    d[a + 1] = smear[j + 1] + n;
    d[a + 2] = smear[j + 2] + n + blotB[k] * blot * 1.3;
    d[a + 3] = 255;
  }
  lctx.putImageData(lookImg, 0, 0);
}

/* ---- Your eyes stay (mostly) safe ---- */
let faceFinder = null, eyes = null, faceTick = 0;
async function findEyes() {
  if (!faceFinder || faceTick++ % 3) return;
  try { await faceFinder.send({ image: small }); }
  catch (e) { console.warn('Eye tracking is off:', e); faceFinder = null; eyes = null; }
}
function onFace(r) {
  const f = r.detections[0];
  if (!f) { eyes = null; return; }
  const now = f.landmarks.slice(0, 2).flatMap(p => [p.x * MW, p.y * MH]);
  eyes = eyes ? eyes.map((v, i) => v + (now[i] - v) * 0.6) : now;
}
function guardEyes() {                     // makes pixels around each eye harder to erase
  if (!eyes) return;
  const gap = Math.hypot(eyes[0] - eyes[2], eyes[1] - eyes[3]), pose = room.pose || [0.5, 0.4, 0.6, 0];
  // One brow is always well covered. The other may get nibbled, and which one depends on your pose
  const lean = Math.sin(pose[0] * 15 + pose[1] * 9 + room.wander[2]);
  [[eyes[0], eyes[1], lean], [eyes[2], eyes[3], -lean]].forEach(([ex, ey, side]) => {
    const rx = gap * (0.62 + side * 0.08), up = gap * (0.80 + side * 0.10), down = gap * (0.42 - side * 0.08);
    for (let y = Math.max(0, ey - up * 1.3 | 0); y < Math.min(MH, ey + down * 1.3); y++)
      for (let x = Math.max(0, ex - rx * 1.3 | 0); x < Math.min(MW, ex + rx * 1.3); x++) {
        const i = y * MW + x, ry = y < ey ? up : down;
        const core = ((x - ex) / (gap * 0.36)) ** 2 + ((y - ey) / (gap * 0.24)) ** 2;
        // Bumpy, fading border, so damage never traces a neat outline
        const q = ((x - ex) / rx) ** 2 + ((y - ey) / ry) ** 2 + room.patch[i] * 0.34 + room.mixed[i] * 0.12;
        E[i] += Math.max(core < 1 ? 230 * Math.min(1, Math.max(0, 1 - core + room.torn[i] * 0.12) * 1.8) : 0, q < 1 ? (62 + side * 26) * Math.sqrt(1 - Math.max(0, q)) : 0);
      }
  });
}

/* ---- Breaks caused by movement ----
   Moving knocks pieces out of you, or puts them back, around the parts that moved.
   They run on a clock that only ticks while you move, so holding still freezes everything. */
const hole = new Uint8Array(N).fill(2);    // 0 = there, 1 = gone, 2 = not you, so not decided yet
const jolt = F();
function shakeUp(stir) {
  room.clock += Math.min(50, 8 + stir * 3);
  const now = room.clock, any = (a, b) => a + Math.random() * (b - a);
  room.jolts = room.jolts.filter(j => j.until > now);
  if (now > room.nextJolt) {
    const burst = stir > 9 ? 3 : 1;                              // big moves break more at once
    for (let n = 0; n < burst && room.jolts.length < 9; n++) for (let tries = 0; tries < 30; tries++) {
      const i = Math.random() * N | 0;
      if (S[i] < 0.6 || motion[i] < 4 + Math.random() * 14) continue;      // only where you actually moved
      const size = 9 + 62 * Math.random() ** 2.2, long = any(0.45, 2.4), a = any(-0.6, 0.6) + (Math.random() < 0.6 ? 1.57 : 0);
      room.jolts.push({ x: i % MW, y: i / MW | 0, rx: size * Math.sqrt(long), ry: size / Math.sqrt(long), cos: Math.cos(a), sin: Math.sin(a),
        amp: Math.random() < 0.68 ? any(25, 85) : -any(30, 80), bumpy: any(0.15, 0.75), from: Math.random() * N | 0,
        until: now + 150 + 4200 * Math.random() ** 2 });
      break;
    }
    room.nextJolt = now + any(80, 700);
  }
  jolt.fill(0);
  for (const j of room.jolts) {
    const reach = Math.max(j.rx, j.ry) * 1.5;
    for (let y = Math.max(0, j.y - reach | 0); y < Math.min(MH, j.y + reach); y++)
      for (let x = Math.max(0, j.x - reach | 0); x < Math.min(MW, j.x + reach); x++) {
        const dx = x - j.x, dy = y - j.y, u = (dx * j.cos + dy * j.sin) / j.rx, v = (dy * j.cos - dx * j.sin) / j.ry;
        const i = y * MW + x, k = (i + j.from) % N;
        const q = u * u + v * v + (room.torn[k] * 0.45 + room.patch[k] * 0.7) * j.bumpy;
        if (q < 1) jolt[i] += j.amp * Math.min(1, (1 - q) * 2.2);
      }
  }
}

const fail = t => { $('msg').textContent = t; ready = false; failed = true; updateShutter(); };

async function frame() {
  if (cam.readyState >= 2) {
    try {
      cover(fctx, cam, 320, 213, true);
      cover(sctx, cam, MW, MH, true);      // clean copy, only used to find you
      wctx.globalCompositeOperation = 'copy';
      wctx.imageSmoothingQuality = 'high';
      wctx.drawImage(soft, 0, 0, MW, MH);
      oldCamera(wctx.getImageData(0, 0, MW, MH).data);
      pctx.globalCompositeOperation = 'copy';
      pctx.imageSmoothingQuality = 'high';
      pctx.drawImage(look, 0, 0, W, H);
      const needCutout = current || gridOpen;
      if (needCutout && segmenter) {
        await segmenter.send({ image: small });
        await findEyes();
      }
      if (needCutout && segmenter && cutout) {
        wctx.globalCompositeOperation = 'copy';
        wctx.drawImage(cutout, 0, 0, MW, MH);
        buildMask(sctx.getImageData(0, 0, MW, MH).data, wctx.getImageData(0, 0, MW, MH).data);
        pctx.globalCompositeOperation = 'destination-in';
        pctx.drawImage(maskC, 0, 0, W, H);
      }
      if (current) { cover(octx, picture(current), W, H); if (cutout) octx.drawImage(person, 0, 0); }
      else octx.drawImage(look, 0, 0, W, H);
      if (gridOpen) drawGrid();
      if (!ready && !failed && (cutout || !needCutout)) { $('msg').textContent = ''; ready = true; updateShutter(); }
    } catch (e) {
      console.error(e); segmenter = null;
      fail("The person detector couldn't load.\nCheck your internet connection and reload.");
    }
  }
  requestAnimationFrame(frame);
}
