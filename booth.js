/* The booth: grid, countdown, sounds, photo strip and window. */
/* ---- Backdrops ---- */
let ready = false, failed = false, busy = false, recorder = null, viewing = null;
const updateShutter = () => { $('shoot').disabled = !ready || gridOpen || busy || !!viewing; };
function picture(it) {                                          // redraw at most ~30 times a second, slower in the grid
  if (!it.draw) return it.media || it.canvas;
  const now = performance.now();
  if (now - (it.drawn ?? -1e9) > (gridOpen ? 90 : 30)) { it.draw(now / 1000); it.drawn = now; }
  return it.canvas;
}

function load(it) {                                             // a photo or video of your own
  const bad = () => { $('msg').textContent = "That file wouldn't open. Try an MP4, JPG or PNG."; setTimeout(() => $('msg').textContent = '', 4000); };
  if (it.type.startsWith('video')) {
    const v = Object.assign(document.createElement('video'), { loop: true, muted: true, playsInline: true });
    v.onerror = bad; v.oncanplay = () => { v.oncanplay = null; it.media = v; };
    v.src = it.url; v.play().catch(() => {});
  } else {
    const im = new Image();
    im.onerror = bad; im.onload = () => { it.media = im; }; im.src = it.url;
  }
}
const found = Object.fromEntries(BACKDROPS.map(b => [b.name, b]));
const tiles = ['Clouds', 'Color Dots', 'Earthrise', 'City', 'Normal', 'Aquarium', 'Road Trip', 'Sunset', 'Snow Day'].map((name, i) => {
  const it = found[name] || null;
  const el = Object.assign(document.createElement('button'), { className: 'tile' });
  const c = makeCanvas(330, 220);
  el.append(c, Object.assign(document.createElement('span'), { textContent: name }));
  $('grid').append(el);
  const t = { el, ctx: c.getContext('2d'), it, name, i };
  if (it) setTimeout(() => cover(t.ctx, picture(it), 330, 220), i * 10);       // show the art before the camera is ready
  el.onclick = () => enter(t);
  return t;
});
let lastTile = tiles[4];
const tiny = makeCanvas(330, 220), tctx = tiny.getContext('2d');
function drawGrid() {
  tctx.globalCompositeOperation = 'copy';
  tctx.drawImage(person, 0, 0, 330, 220);
  for (const t of tiles) {
    if (t.it) { cover(t.ctx, picture(t.it), 330, 220); if (cutout) t.ctx.drawImage(tiny, 0, 0); }
    else if (t.name === 'Normal') t.ctx.drawImage(look, 0, 0, 330, 220);
  }
}

/* The grid zooms in on the tile you click, and back out from it */
function aim(t) { $('grid').style.transformOrigin = (t.i % 3) * 50 + '% ' + (t.i / 3 | 0) * 50 + '%'; }
let closing = 0;
function enter(t) {
  current = t.it; lastTile = t;
  tiles.forEach(x => x.el.classList.toggle('on', x === t));
  closeGrid();
}
function closeGrid() {
  aim(lastTile);
  $('grid').classList.add('zoomed');
  $('effects').setAttribute('aria-expanded', false); $('own').hidden = true;
  clearTimeout(closing);
  closing = setTimeout(() => { $('grid').classList.add('gone'); gridOpen = false; updateShutter(); }, 330);
}
function openGrid() {
  clearTimeout(closing);
  newRoom(); held.fill(0); hole.fill(2);                                      // a fresh glitch every time you come back
  gridOpen = true; aim(lastTile); drawGrid(); updateShutter();
  $('grid').classList.remove('gone'); void $('grid').offsetWidth; $('grid').classList.remove('zoomed');
  $('effects').setAttribute('aria-expanded', true); $('own').hidden = false;
}
$('effects').onclick = () => { if (recorder || busy) return; closeViewer(); $('effects').getAttribute('aria-expanded') === 'true' ? closeGrid() : openGrid(); };
$('own').hidden = false;
$('file').onchange = e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  if (current?.mine) { current.media?.pause?.(); URL.revokeObjectURL(current.url); }
  current = { mine: true, url: URL.createObjectURL(f), type: f.type, canvas: makeCanvas(3, 2) };
  load(current);
  tiles.forEach(x => x.el.classList.remove('on')); lastTile = tiles[4];
  closeGrid();
};
newRoom();

/* ---- Dragging the window around the page by its title bar ---- */
let dragX = 0, dragY = 0;
const place = () => {
  if (document.fullscreenElement) { document.querySelector('main').style.translate = ''; return; }
  const m = document.querySelector('main'), w = innerWidth, h = innerHeight, x0 = (w - m.offsetWidth) / 2, y0 = Math.max(0, (h - m.offsetHeight) / 2);
  dragX = Math.max(80 - m.offsetWidth - x0, Math.min(w - 80 - x0, dragX));      // the title bar always stays reachable
  dragY = Math.max(-y0, Math.min(h - 38 - y0, dragY));
  m.style.translate = dragX + 'px ' + dragY + 'px';
};
{
  const bar = document.querySelector('header'); let from = null;
  bar.onpointerdown = e => {
    if (e.target.closest('button') || e.button || document.fullscreenElement) return;
    from = [e.clientX - dragX, e.clientY - dragY]; bar.setPointerCapture(e.pointerId); bar.classList.add('held');
  };
  bar.onpointermove = e => { if (from) { dragX = e.clientX - from[0]; dragY = e.clientY - from[1]; place(); } };
  bar.onpointerup = bar.onpointercancel = () => { from = null; bar.classList.remove('held'); };
  bar.ondblclick = e => { if (!e.target.closest('button')) { dragX = dragY = 0; place(); } };
  addEventListener('resize', place);
}

/* ---- Own window: snap to the picture's shape after resizing, so nothing is cropped ---- */
if (location.hash === '#window') {
  const bars = 146;                                             // photo strip + toolbar
  let lastW = innerWidth, lastH = innerHeight, timer = 0;
  const snap = () => {
    if (outerHeight >= screen.height || document.fullscreenElement) return;     // full screen just fills
    const frameW = outerWidth - innerWidth, frameH = outerHeight - innerHeight;
    let w = innerWidth, h = innerHeight;
    if (Math.abs(w - lastW) >= Math.abs(h - lastH)) h = w / 1.5 + bars; else w = (h - bars) * 1.5;     // follow the side you dragged
    w = Math.max(480, w); h = w / 1.5 + bars;
    const maxH = screen.availHeight - frameH, maxW = screen.availWidth - frameW;
    if (h > maxH) { h = maxH; w = (h - bars) * 1.5; }
    if (w > maxW) { w = maxW; h = w / 1.5 + bars; }
    lastW = Math.round(w); lastH = Math.round(h);
    if (Math.abs(lastW - innerWidth) > 2 || Math.abs(lastH - innerHeight) > 2) resizeTo(lastW + frameW, lastH + frameH);
  };
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(snap, 200); });
  setTimeout(snap, 300);
}

/* ---- Full screen ---- */
const toggleFull = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {});
$('full').onclick = toggleFull;
document.onfullscreenchange = () => { $('full').textContent = document.fullscreenElement ? 'Exit Full Screen' : 'Full Screen'; place(); };
if (!document.fullscreenEnabled) $('full').hidden = true;

/* ---- Shooting ---- */
let mode = 'photo';
$('modes').onclick = e => {
  const b = e.target.closest('button');
  if (!b || recorder || busy) return;
  mode = b.dataset.mode;
  for (const x of $('modes').children) x.setAttribute('aria-pressed', x === b);
  $('shoot').setAttribute('aria-label', { four: 'Take four photos', photo: 'Take photo', video: 'Record video' }[mode]);
};
/* Countdown beep and camera shutter, made from scratch */
const audio = new AudioContext();
function play(name) {
  const now = audio.currentTime + 0.01, vol = audio.createGain();
  vol.connect(audio.destination);
  if (name === 'beep') {
    const o = audio.createOscillator();
    o.type = 'triangle'; o.frequency.value = 1046;
    vol.gain.setValueAtTime(0, now); vol.gain.linearRampToValueAtTime(0.35, now + 0.004); vol.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    o.connect(vol); o.start(now); o.stop(now + 0.1);
    return;
  }
  for (const [at, pitch, loud] of [[0, 2600, 0.8], [0.035, 1300, 0.35], [0.11, 1900, 0.6]]) {      // open, mirror, close
    const len = audio.sampleRate * 0.05 | 0, buf = audio.createBuffer(1, len, audio.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / len * 9);
    const n = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
    n.buffer = buf; f.type = 'bandpass'; f.frequency.value = pitch; f.Q.value = 0.8; g.gain.value = loud;
    n.connect(f).connect(g).connect(vol); n.start(now + at);
  }
}
const wait = ms => new Promise(r => setTimeout(r, ms));
function flash() { $('flash').classList.remove('go'); void $('flash').offsetWidth; $('flash').classList.add('go'); }
function keep(blob, ext) {
  const video = ext !== 'png';
  const shot = { blob, video, url: URL.createObjectURL(blob), name: 'photob00th-' + Date.now() + '.' + ext };
  shot.el = Object.assign(document.createElement('button'), { title: 'Click to open' });
  shot.el.setAttribute('aria-label', video ? 'Open video' : 'Open photo');
  shot.el.append(Object.assign(document.createElement(video ? 'video' : 'img'), { src: shot.url, muted: true }));
  shot.el.onclick = () => view(shot);
  $('strip').prepend(shot.el);
}

/* ---- Looking at a shot ---- */
let noteTimer = 0;
function note(t) { $('note').textContent = t; clearTimeout(noteTimer); noteTimer = setTimeout(() => $('note').textContent = '', 3500); }
function view(shot) {
  if (recorder || busy) return;
  if (viewing) viewing.el.classList.remove('on');
  viewing = shot; shot.el.classList.add('on'); $('note').textContent = '';
  $('shot').replaceChildren(Object.assign(document.createElement(shot.video ? 'video' : 'img'),
    shot.video ? { src: shot.url, controls: true, loop: true, autoplay: true, muted: true } : { src: shot.url, alt: 'Your photo' }));
  $('copy').hidden = shot.video;                                // browsers can only copy pictures
  $('viewer').hidden = false; updateShutter(); $('save').focus({ preventScroll: true });
}
function closeViewer() {
  if (!viewing) return;
  viewing.el.classList.remove('on'); viewing = null;
  $('viewer').hidden = true; $('shot').replaceChildren(); updateShutter();
}
$('done').onclick = closeViewer;
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': viewing.blob })]);
    note('Copied. Paste it anywhere.');
  } catch (e) { note('Copy was blocked. Right-click the photo and choose Copy Image.'); }
};
$('save').onclick = () => {
  Object.assign(document.createElement('a'), { href: viewing.url, download: viewing.name }).click();
  note('Saved to your downloads.');
};
$('trash').onclick = () => {
  if (!confirming) { confirming = true; $('trash').textContent = 'Sure?'; setTimeout(resetTrash, 2500); return; }
  const gone = viewing; resetTrash(); closeViewer(); gone.el.remove(); URL.revokeObjectURL(gone.url);
};
let confirming = false;
function resetTrash() { confirming = false; $('trash').textContent = 'Delete'; }
document.onkeydown = e => {
  if (!viewing) return;
  if (e.key === 'Escape') closeViewer();
  const next = { ArrowLeft: 'previousElementSibling', ArrowRight: 'nextElementSibling' }[e.key];
  if (next && e.target.tagName !== 'VIDEO') viewing.el[next]?.click();
};
$('shoot').onclick = async () => {
  if (recorder) { recorder.stop(); return; }
  if (busy) return;
  busy = true; updateShutter();
  await audio.resume();                                         // browsers keep sound off until you click
  for (let n = 3; n; n--) { $('count').textContent = n; play('beep'); await wait(1000); }
  $('count').textContent = '';
  if (mode === 'photo') {
    play('snap'); out.toBlob(b => keep(b, 'png')); flash();
  } else if (mode === 'four') {
    const sheet = makeCanvas(W, H), x = sheet.getContext('2d');
    for (let i = 0; i < 4; i++) {
      x.drawImage(out, (i % 2) * W / 2, (i >> 1) * H / 2, W / 2, H / 2); play('snap'); flash();
      if (i < 3) await wait(1000);
    }
    sheet.toBlob(b => keep(b, 'png'));
  } else {
    const chunks = [];
    recorder = new MediaRecorder(out.captureStream(30), { videoBitsPerSecond: 8e6 });
    recorder.ondataavailable = e => chunks.push(e.data);
    recorder.onstop = () => {
      keep(new Blob(chunks, { type: recorder.mimeType }), recorder.mimeType.includes('mp4') ? 'mp4' : 'webm');
      recorder = null; $('shoot').classList.remove('live');
    };
    recorder.start(); $('shoot').classList.add('live');
  }
  busy = false; updateShutter();
};

// The camera and the detector start together instead of one after the other
(async () => {
  try {
    cam.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
    await cam.play();
  } catch (e) { fail('No camera access. Open this in Chrome, allow the camera, then reload.\n(' + (e.name || e) + ')'); }
})();
const script = (name, file) => new Promise((ok, no) => {
  if (window[name]) return ok();
  const tag = document.querySelector('script[src$="' + file + '"]');
  tag.addEventListener('load', ok); tag.addEventListener('error', no);
});
(async () => {
  try {
    await script('SelfieSegmentation', 'selfie_segmentation.js');
    const s = new SelfieSegmentation({ locateFile: f => CDN + f });
    s.setOptions({ modelSelection: 1 });
    s.onResults(() => {});
    await s.send({ image: makeCanvas(MW, MH) });                // warm up on a blank picture
    s.onResults(r => { cutout = r.segmentationMask; });
    segmenter = s;
  } catch (e) { console.error(e); return fail("The person detector couldn't load.\nCheck your internet connection and reload."); }
  try {                                                         // eye tracking can follow a moment later
    await script('FaceDetection', 'face_detection.js');
    const f = new FaceDetection({ locateFile: n => FACE_CDN + n });
    f.setOptions({ model: 'short', minDetectionConfidence: 0.5 });
    f.onResults(() => {});
    await f.send({ image: makeCanvas(MW, MH) });
    f.onResults(onFace);
    faceFinder = f;
  } catch (e) { console.warn('Eye tracking is off:', e); }
})();
frame();
