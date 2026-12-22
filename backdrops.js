/* The backdrops. Every one is drawn in code, so there are no image or video files to load.
   Each entry has a name and a draw(ctx, t) that paints one frame at t seconds. */
(() => {
  const W = 720, H = 480, TAU = Math.PI * 2;
  const sheet = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const once = make => { let kept; return () => kept ??= make(); };           // draw the still parts a single time
  const rng = seed => () => (seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 1831565813 | 0, ((seed ^ seed >>> 13) >>> 0) / 4294967296);
  const mix = (a, b, t) => a + (b - a) * t, clamp = v => Math.max(0, Math.min(1, v));
  const smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  const fade = (g, stops) => { for (const [p, c] of stops) g.addColorStop(p, c); return g; };
  const sky = (x, stops, y0 = 0, y1 = H, w = W) => { x.fillStyle = fade(x.createLinearGradient(0, y0, 0, y1), stops); x.fillRect(0, y0, w, y1 - y0); };
  const glow = (x, cx, cy, r, stops) => { x.fillStyle = fade(x.createRadialGradient(cx, cy, 0, cx, cy, r), stops); x.fillRect(cx - r, cy - r, r * 2, r * 2); };

  /* Cloudy noise that repeats every `wrap` cells sideways */
  function noise(seed) {
    const r = rng(seed), g = Float32Array.from({ length: 65536 }, r);
    const one = (x, y, wrap) => {
      const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const at = (a, b) => g[(((a % wrap) + wrap) % wrap + ((b & 255) << 8)) & 65535];
      return mix(mix(at(xi, yi), at(xi + 1, yi), u), mix(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
    };
    return (x, y, wrap, octaves = 5) => { let s = 0, a = 0.5, n = 0; for (let o = 0; o < octaves; o++) { s += one(x, y + o * 37, wrap) * a; n += a; a *= 0.5; x *= 2; y *= 2; wrap *= 2; } return s / n; };
  }
  /* Paint pixel by pixel at half size, then scale up */
  function pixels(w, h, shade) {
    const [c, x] = sheet(w, h), im = x.createImageData(w, h);
    for (let y = 0, i = 0; y < h; y++) for (let px = 0; px < w; px++, i += 4) { const p = shade(px / w, y / h); im.data[i] = p[0]; im.data[i + 1] = p[1]; im.data[i + 2] = p[2]; im.data[i + 3] = p[3] ?? 255; }
    x.putImageData(im, 0, 0); return c;
  }
  const slide = (x, img, shift, w, h, y = 0) => { shift = ((shift % w) + w) % w; x.drawImage(img, -shift, y, w, h); if (w - shift < W) x.drawImage(img, w - shift, y, w, h); };

  /* ---- Clouds: above the cloud deck, drifting ---- */
  const cloudFar = once(() => { const n = noise(3); return pixels(512, 240, (u, v) => {
    const d = n(u * 9, v * 5, 9), a = smooth(0.5, 0.72, d + (0.5 - Math.abs(v - 0.5)) * 0.18) * smooth(0, 0.25, v) * smooth(1, 0.6, v);
    return [255, 250, 246, a * 215]; }); });
  const cloudNear = once(() => { const n = noise(11); return pixels(720, 240, (u, v) => {
    const puff = n(u * 13, v * 3.6, 13, 6), lit = n(u * 13 - 0.12, v * 3.6 - 0.16, 13, 6);
    const edge = smooth(0.47, 0.56, puff + (v - 0.38) * 0.85), light = clamp(0.62 + (puff - lit) * 3.4 - v * 0.22);
    return [mix(112, 255, light), mix(128, 250, light), mix(166, 243, light), edge * 255]; }); });
  function clouds(x, t) {
    sky(x, [[0, '#1c4f9c'], [.45, '#5b9ad6'], [.8, '#cfe3f2'], [1, '#f6efe6']]);
    glow(x, 570, 90, 260, [[0, 'rgba(255,252,235,1)'], [.09, 'rgba(255,250,225,.95)'], [.2, 'rgba(255,244,214,.4)'], [1, 'rgba(255,240,210,0)']]);
    slide(x, cloudFar(), t * 5, 1024, 260, 20); slide(x, cloudNear(), t * 14, 1440, 350, 130);
  }

  /* ---- Confetti ---- */
  const bits = (() => { const r = rng(21), cols = ['#ff4f79', '#ffc93c', '#34c3a6', '#3f8efc', '#a45bea', '#ff8a3d']; return Array.from({ length: 150 }, () => ({ x: r() * W, y: r() * 560, s: 7 + r() ** 2 * 22, v: 24 + r() * 46, w: r() * TAU, k: 1 + r() * 2.4, c: cols[r() * 6 | 0], round: r() < .3 })).sort((a, b) => a.s - b.s); })();
  function confetti(x, t) {
    glow(x, W / 2, H / 2, 480, [[0, '#fffdf8'], [.6, '#ffeef0'], [1, '#ffd9e2']]);
    for (const b of bits) {
      const y = (b.y + t * b.v * (0.5 + b.s / 24)) % 560 - 40, px = b.x + Math.sin(t * b.k * .7 + b.w) * 22;
      x.save(); x.translate(px, y); x.rotate(b.w + t * b.k * .6); x.scale(1, Math.cos(t * b.k * 1.7 + b.w)); x.fillStyle = b.c;
      if (b.round) { x.beginPath(); x.arc(0, 0, b.s * .55, 0, TAU); x.fill(); } else x.fillRect(-b.s / 2, -b.s * .3, b.s, b.s * .6);
      x.restore();
    }
  }

  /* ---- Saturn: a ringed planet over an icy moon ---- */
  const space = once(() => {
    const [c, x] = sheet(), r = rng(8), n = noise(5);
    x.fillStyle = '#04040b'; x.fillRect(0, 0, W, H);
    x.globalAlpha = .5; x.drawImage(pixels(240, 160, (u, v) => { const d = smooth(.45, .85, n(u * 5, v * 4, 64)); return [d * 90, d * 45, d * 130]; }), 0, 0, W, H); x.globalAlpha = 1;
    for (let i = 0; i < 420; i++) { x.fillStyle = `rgba(255,${230 + r() * 25 | 0},${210 + r() * 45 | 0},${.25 + r() * .75})`; const s = r() ** 6 * 2.2 + .6; x.fillRect(r() * W, r() * H, s, s); }
    const ring = front => { x.save(); x.translate(455, 175); x.rotate(-.34); x.scale(1, .24); for (let i = 150; i < 262; i += 1.3) { const gap = i > 214 && i < 222; const d = n(i * .13, 2, 200, 3); x.strokeStyle = `rgba(${226 - d * 40 | 0},${200 - d * 46 | 0},${160 - d * 40 | 0},${gap ? .06 : .25 + d * .7})`; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, i, front ? 0 : Math.PI, front ? Math.PI : TAU); x.stroke(); } x.restore(); };
    ring(false);
    x.save(); x.beginPath(); x.arc(455, 175, 112, 0, TAU); x.clip(); x.translate(455, 175); x.rotate(-.34);
    for (let y = -120; y < 120; y++) { const d = n(1, y * .05 + 9, 200, 4); x.fillStyle = `rgb(${200 + d * 55 | 0},${160 + d * 60 | 0},${100 + d * 62 | 0})`; x.fillRect(-120, y, 240, 2); }
    x.rotate(.34); x.fillStyle = fade(x.createRadialGradient(-52, -44, 20, -20, -16, 158), [[0, 'rgba(255,245,215,.28)'], [.45, 'rgba(20,8,20,.12)'], [.85, 'rgba(6,2,16,.9)'], [1, 'rgba(4,2,10,.97)']]); x.fillRect(-130, -130, 260, 260); x.restore();
    ring(true);
    x.drawImage(pixels(360, 90, (u, v) => { const top = .26 + n(u * 9, 3, 200, 5) * .42 - Math.sin(u * 3.1) * .22, a = v > top ? 255 : 0, h = n(u * 20, v * 6, 200, 5), h2 = n(u * 20 - .25, v * 6 - .25, 200, 5), l = clamp(.42 + (h - h2) * 3.6 - (v - top) * .25); return [60 + l * 150, 66 + l * 154, 92 + l * 160, a]; }), 0, 300, W, 180);
    return c;
  });
  function saturn(x, t) {
    x.drawImage(space(), 0, 0);
    for (let i = 0; i < 14; i++) { const a = .5 + .5 * Math.sin(t * (1 + i % 4 * .6) + i * 2.1); x.fillStyle = `rgba(255,255,255,${a * .9})`; x.fillRect((i * 197) % W, (i * 71) % 270, 2, 2); }
    const s = (t % 9) / .9; if (s < 1) { const px = 60 + s * 260, py = 40 + s * 90; x.strokeStyle = fade(x.createLinearGradient(px - 70, py - 24, px, py), [[0, 'rgba(255,255,255,0)'], [1, `rgba(255,255,255,${1 - s})`]]); x.lineWidth = 2; x.beginPath(); x.moveTo(px - 70, py - 24); x.lineTo(px, py); x.stroke(); }
  }

  /* ---- City: night skyline over water ---- */
  const lamps = [];
  const skyline = once(() => {
    const [c, x] = sheet(W, 330), r = rng(33);
    sky(x, [[0, '#0b1033'], [.5, '#3a2a68'], [.85, '#c0577a'], [1, '#f39a72']], 0, 330);
    glow(x, 130, 70, 90, [[0, '#fffbe8'], [.24, '#fff6d8'], [.27, 'rgba(255,240,200,.25)'], [1, 'rgba(255,240,200,0)']]);
    for (const [shade, low, high, lit] of [['#3b2c60', 90, 190, .16], ['#211a42', 70, 245, .34], ['#100d26', 40, 165, .42]])
      for (let px = -10; px < W;) {
        const w = 26 + r() * 46, h = mix(low, high, r() ** 1.5), y = 330 - h; x.fillStyle = shade; x.fillRect(px, y, w, h);
        if (r() < .3) x.fillRect(px + w / 2 - 1.5, y - 28, 3, 28); if (r() < .3) x.fillRect(px + w * .2, y - 10, w * .6, 10);
        for (let wy = y + 8; wy < 322; wy += 9) for (let wx = px + 5; wx < px + w - 6; wx += 8) if (r() < lit) { x.fillStyle = ['#ffd98a', '#ffe9b8', '#ffc06a', '#bfe0ff'][r() * 4 | 0]; x.globalAlpha = .45 + r() * .55; x.fillRect(wx, wy, 4, 5); x.globalAlpha = 1; if (r() < .05) lamps.push([wx, wy, r() * 9]); }
        px += w + (r() < .3 ? r() * 10 : 0);
      }
    return c;
  });
  function city(x, t) {
    const s = skyline(); x.drawImage(s, 0, 0);
    x.fillStyle = '#100d26'; for (const [a, b, k] of lamps) if (Math.sin(t * .8 + k * 7) > .2) x.fillRect(a, b, 4, 5);
    for (let y = 0; y < 150; y += 3) { const sway = Math.sin(y * .5 + t * 2.2) * (1.5 + y * .05) + Math.sin(y * .17 - t * 1.4) * 3; x.drawImage(s, 0, Math.max(0, 327 - y * 2.1), W, 3, sway, 330 + y, W, 3); }
    sky(x, [[0, 'rgba(10,8,34,.15)'], [1, 'rgba(6,6,26,.85)']], 330, H);
  }

  /* ---- Aquarium ---- */
  const reef = once(() => {
    const [c, x] = sheet(), r = rng(14), n = noise(9);
    for (let i = 0; i < 46; i++) { const px = r() * W, h = 26 + r() * 80 * (.35 + Math.abs(px - W / 2) / 360), cols = [['#ff7e8a', '#7c2450'], ['#ffb35c', '#8c3a2c'], ['#c878e8', '#3d2370'], ['#5fd0b0', '#14505e']][r() * 4 | 0];
      for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * .2 + (r() - .5) * .2, l = h * (.6 + r() * .4), g = x.createLinearGradient(0, H, 0, H - h); x.strokeStyle = fade(g, [[0, cols[1]], [1, cols[0]]]); x.lineWidth = 5 + r() * 8; x.lineCap = 'round'; x.beginPath(); x.moveTo(px, H - 12); x.quadraticCurveTo(px + Math.cos(a) * l * .3, H - l * .6, px + Math.cos(a) * l, H - 12 + Math.sin(a) * l); x.stroke(); } }
    x.drawImage(pixels(360, 40, (u, v) => { const top = .3 + n(u * 6, 1, 99) * .5, l = n(u * 40, v * 9, 256); return [150 + l * 80, 140 + l * 66, 110 + l * 50, v > top ? 255 : 0]; }), 0, H - 60, W, 60);
    return c;
  });
  const school = (() => { const r = rng(77), kinds = [['#ffd02e', '#e88a00', '#1b2a52'], ['#ff6a3d', '#c92a1a', '#ffffff'], ['#3fd0ff', '#1560c4', '#ffe66b'], ['#c58bff', '#5a2ab8', '#ffd1f2']]; return Array.from({ length: 17 }, (_, i) => ({ y: 50 + r() * 300, s: 11 + (i / 17) ** 2 * 40, v: (18 + r() * 34) * (r() < .5 ? -1 : 1), p: r() * 1000, k: kinds[r() * 4 | 0] })); })();
  function fish(x, f, t) {
    const span = W + 240, px = (((f.p + t * f.v) % span) + span) % span - 120, s = f.s, wag = Math.sin(t * 7 + f.p) * .35;
    x.save(); x.translate(px, f.y + Math.sin(t * .9 + f.p) * 9); x.scale(f.v < 0 ? -1 : 1, 1); x.globalAlpha = .45 + Math.min(.55, s / 45);
    x.fillStyle = f.k[1]; x.beginPath(); x.moveTo(-s * .8, 0); x.quadraticCurveTo(-s * 1.2, -s * .3, -s * 1.55, -s * (.62 + wag * .4)); x.quadraticCurveTo(-s * 1.3, 0, -s * 1.55, s * (.62 - wag * .4)); x.quadraticCurveTo(-s * 1.2, s * .3, -s * .8, 0); x.fill();
    x.beginPath(); x.moveTo(-s * .5, -s * .45); x.quadraticCurveTo(-s * .1, -s * 1.15, s * .35, -s * .48); x.fill(); x.beginPath(); x.moveTo(-s * .3, s * .45); x.quadraticCurveTo(-s * .2, s * .98, s * .2, s * .5); x.fill();
    x.beginPath(); x.ellipse(0, 0, s, s * .6, 0, 0, TAU); x.fillStyle = fade(x.createLinearGradient(0, -s * .6, 0, s * .6), [[0, f.k[1]], [.4, f.k[0]], [1, f.k[1]]]); x.fill(); x.save(); x.clip(); x.fillStyle = f.k[2]; x.globalAlpha *= .85; x.fillRect(s * .18, -s, s * .16, s * 2); x.fillRect(-s * .42, -s, s * .14, s * 2); x.restore();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(s * .62, -s * .12, s * .13, 0, TAU); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(s * .65, -s * .12, s * .075, 0, TAU); x.fill(); x.restore();
  }
  function aquarium(x, t) {
    sky(x, [[0, '#4fd0ee'], [.35, '#1487c9'], [1, '#062a62']]);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) { const a = 40 + i * 95 + Math.sin(t * .35 + i * 1.7) * 32, w = 18 + (i % 3) * 16; x.fillStyle = fade(x.createLinearGradient(0, 0, 0, 390), [[0, 'rgba(190,245,255,.15)'], [1, 'rgba(160,230,255,0)']]); x.beginPath(); x.moveTo(a, 0); x.lineTo(a + w, 0); x.lineTo(a + w * 2.4 - 80, 400); x.lineTo(a - w - 80, 400); x.fill(); }
    x.globalCompositeOperation = 'source-over';
    school.slice(0, 9).forEach(f => fish(x, f, t)); x.drawImage(reef(), 0, 0); school.slice(9).forEach(f => fish(x, f, t));
    for (let i = 0; i < 26; i++) { const y = H - ((t * (28 + i % 5 * 11) + i * 83) % (H + 40)), px = (i * 131) % W + Math.sin(t * 2 + i) * 6, s = 2 + i % 4 * 1.6; x.strokeStyle = 'rgba(225,250,255,.7)'; x.lineWidth = 1.2; x.beginPath(); x.arc(px, y, s, 0, TAU); x.stroke(); }
  }

  /* ---- Road Trip: down a desert highway ---- */
  const mesas = once(() => { const [c, x] = sheet(1440, 120), n = noise(41); for (const [amp, col, k, base] of [[70, '#b98a94', 9, 60], [58, '#8c4d4a', 14, 84]]) { x.fillStyle = col; x.beginPath(); x.moveTo(0, 120); for (let px = 0; px <= 1440; px += 4) { const v = n(px / 1440 * k, k, k, 4), step = smooth(.46, .53, v) * .8 + smooth(.6, .64, v) * .35; x.lineTo(px, base + 30 - step * amp - v * 14); } x.lineTo(1440, 120); x.fill(); } return c; });
  function road(x, t) {
    const hz = 205, bend = Math.sin(t * .22) * 95;
    sky(x, [[0, '#2f7fc4'], [.6, '#9fd0e6'], [1, '#fbe7c6']], 0, hz + 2); slide(x, mesas(), 400 + bend * 1.6, 1440, 120, hz - 112);
    const run = t * 9;
    for (let y = hz; y < H; y += 2) {
      const d = (y - hz + 1) / (H - hz), z = 1 / d, cx = W / 2 + bend * (1 - d) ** 2.2 + Math.sin(t * 7) * d, half = 8 + d * 330, band = Math.floor(z * 1.6 + run) & 1;
      x.fillStyle = band ? '#d49a5f' : '#cb8f55'; x.fillRect(0, y, W, 2); x.fillStyle = band ? '#f4f1ea' : '#e8e2d6'; x.fillRect(cx - half * 1.05, y, half * 2.1, 2);
      const g = 72 + d * 12 + band * 3; x.fillStyle = `rgb(${g},${g},${g + 5})`; x.fillRect(cx - half, y, half * 2, 2);
      if (Math.floor(z * 1.2 + run * .75) % 2) { x.fillStyle = '#f7c93a'; x.fillRect(cx - half * .022, y, Math.max(1.4, half * .044), 2); }
    }
    for (let i = 9; i >= 0; i--) {
      const z = 1 + ((i * 1.1 - run * .55 % 11 + 22) % 11), d = 1 / z, y = hz + d * (H - hz), side = i % 2 ? 1 : -1, px = W / 2 + bend * (1 - d) ** 2.2 + side * (30 + d * 520), s = d * 150;
      x.strokeStyle = '#3f6b3c'; x.lineCap = 'round'; x.lineJoin = 'round'; x.lineWidth = s * .16; x.beginPath(); x.moveTo(px, y); x.lineTo(px, y - s); x.stroke(); x.lineWidth = s * .11; x.beginPath(); x.moveTo(px, y - s * .4); x.lineTo(px - s * .28, y - s * .4); x.lineTo(px - s * .28, y - s * .7); x.moveTo(px, y - s * .52); x.lineTo(px + s * .26, y - s * .52); x.lineTo(px + s * .26, y - s * .84); x.stroke();
    }
  }

  /* ---- Sunset: a quiet beach with palms ---- */
  const dusk = once(() => {
    const [c, x] = sheet(), n = noise(27);
    sky(x, [[0, '#2b3a78'], [.35, '#a0568f'], [.7, '#ff8a5c'], [1, '#ffd98c']], 0, 292);
    glow(x, 250, 262, 250, [[0, '#fffbe0'], [.13, '#fff2b8'], [.17, 'rgba(255,214,120,.65)'], [1, 'rgba(255,170,90,0)']]);
    x.drawImage(pixels(360, 146, (u, v) => { const d = smooth(.52, .78, n(u * 3, v * 13, 99, 6)) * smooth(0, .2, v); return [mix(120, 255, v), mix(60, 170, v), mix(120, 120, v), d * 190]; }), 0, 0, W, 292);
    x.fillStyle = '#4a2c55'; x.beginPath(); x.moveTo(W, 293); x.lineTo(470, 293); x.quadraticCurveTo(560, 262, 640, 268); x.quadraticCurveTo(690, 258, W, 270); x.fill();
    return c;
  });
  function palm(x, bx, by, tx, ty, size, t) {
    x.strokeStyle = x.fillStyle = '#150c1e'; x.lineCap = 'round'; const mx = mix(bx, tx, .35), my = mix(by, ty, .6);
    for (let i = 0; i < 26; i++) { const p = i / 26, q = (i + 1.2) / 26, at = k => [(1 - k) ** 2 * bx + 2 * k * (1 - k) * mx + k * k * tx, (1 - k) ** 2 * by + 2 * k * (1 - k) * my + k * k * ty]; x.lineWidth = mix(size * .13, size * .06, p); x.beginPath(); x.moveTo(...at(p)); x.lineTo(...at(q)); x.stroke(); }
    for (let i = 0; i < 11; i++) {
      const a = -2.95 + i * .285 + Math.sin(t * 1.1 + i) * .035, l = size * (.85 + (i * 7 % 5) * .07), ex = tx + Math.cos(a) * l, ey = ty + Math.sin(a) * l * .55 + l * .42, qx = tx + Math.cos(a) * l * .55, qy = ty + Math.sin(a) * l * .72 - l * .04;
      x.lineWidth = size * .02; x.beginPath(); x.moveTo(tx, ty); x.quadraticCurveTo(qx, qy, ex, ey); x.stroke(); x.lineWidth = size * .016;
      for (let k = .12; k < 1; k += .045) { const px = (1 - k) ** 2 * tx + 2 * k * (1 - k) * qx + k * k * ex, py = (1 - k) ** 2 * ty + 2 * k * (1 - k) * qy + k * k * ey, w = size * .26 * Math.sin(Math.min(1, k * 1.15 + .12) * Math.PI * .86), dir = Math.sign(ex - tx) || 1; x.beginPath(); x.moveTo(px, py); x.lineTo(px + dir * w * .45, py + w); x.moveTo(px, py); x.lineTo(px + dir * w * .85, py + w * .15); x.stroke(); }
    }
  }
  function sunset(x, t) {
    x.drawImage(dusk(), 0, 0); sky(x, [[0, '#f59a66'], [.3, '#a8567c'], [1, '#2c2756']], 292, 440);
    for (let y = 294; y < 420; y += 3) { const d = (y - 292) / 128; for (let k = 0; k < 5; k++) { const w = (6 + d * 40) * (.4 + .6 * Math.abs(Math.sin(y * 1.7 + k * 2.3 + t * 1.6))), px = 250 + Math.sin(y * 2.9 + k * 4.1 + t * .9) * (16 + d * 78); x.fillStyle = `rgba(255,${226 - d * 40 | 0},${160 - d * 40 | 0},${.5 - d * .22})`; x.fillRect(px - w / 2, y, w, 1.8); } }
    const wash = 402 + Math.sin(t * .7) * 9, shore = off => { x.beginPath(); x.moveTo(0, H); for (let px = 0; px <= W; px += 12) x.lineTo(px, wash + off + px * .035 + Math.sin(px * .017 + t * .5) * 6); x.lineTo(W, H); x.fill(); };
    x.fillStyle = 'rgba(255,226,206,.75)'; shore(0); x.fillStyle = '#7a4a55'; shore(6); x.fillStyle = fade(x.createLinearGradient(0, 415, 0, H), [[0, '#6d404f'], [1, '#2a1830']]); shore(22);
    palm(x, 650, 480, 560, 120, 165, t); palm(x, 705, 480, 672, 205, 130, t + 2);
  }

  /* ---- Snow day: pines under falling snow ---- */
  const pines = once(() => {
    const [c, x] = sheet(), r = rng(52), n = noise(18);
    sky(x, [[0, '#7f9cc0'], [.7, '#dfe6ef'], [1, '#f7f3f1']]);
    x.drawImage(pixels(360, 120, (u, v) => { const top = .75 - n(u * 5, 4, 99, 6) * .95 + Math.abs(u - .5) * .25, l = clamp(.55 + (n(u * 9, v * 6, 99) - n(u * 9 - .25, v * 6 - .1, 99)) * 4); return [mix(130, 236, l), mix(152, 241, l), mix(188, 250, l), v > top ? 235 : 0]; }), 0, 70, W, 240);
    const tree = (px, by, h, dark, snow) => { x.fillStyle = '#3a2c2a'; x.fillRect(px - h * .025, by - h * .1, h * .05, h * .12); for (let k = 0; k < 7; k++) { const y = by - h * .08 - k * h * .125, w = h * .27 * (1 - k / 7.6); x.fillStyle = dark; x.beginPath(); x.moveTo(px, y - h * .24); x.lineTo(px + w, y); x.quadraticCurveTo(px, y + h * .045, px - w, y); x.fill(); x.fillStyle = snow; x.beginPath(); x.moveTo(px, y - h * .24); x.lineTo(px + w * .92, y - h * .015); x.quadraticCurveTo(px + w * .45, y - h * .1, px + w * .1, y - h * .05); x.quadraticCurveTo(px - w * .3, y - h * .12, px - w * .8, y - h * .025); x.fill(); } };
    for (const [count, y, h, dark, snow] of [[26, 312, 75, '#8ba3b8', '#dfe8f0'], [18, 352, 130, '#4f7080', '#e9f0f5'], [9, 425, 235, '#1f4046', '#f6fafc']]) for (let i = 0; i < count; i++) { const px = (i + .2 + r() * .6) / count * W; if (count < 10 && Math.abs(px - W / 2) < 120) continue; tree(px, y + r() * 14, h * (.75 + r() * .45), dark, snow); }
    x.fillStyle = fade(x.createLinearGradient(0, 350, 0, H), [[0, '#eef3f8'], [1, '#c3d2e4']]); x.beginPath(); x.moveTo(0, 415); x.bezierCurveTo(180, 365, 300, 425, 450, 392); x.bezierCurveTo(560, 370, 640, 405, W, 385); x.lineTo(W, H); x.lineTo(0, H); x.fill();
    return c;
  });
  const flakes = (() => { const r = rng(61); return Array.from({ length: 170 }, () => [r() * W, r() * H, .8 + r() ** 3 * 5, r() * TAU]); })();
  function snow(x, t) { x.drawImage(pines(), 0, 0); for (const [a, b, s, w] of flakes) { x.fillStyle = `rgba(255,255,255,${s > 3.4 ? .55 : .92})`; x.beginPath(); x.arc((((a + Math.sin(t * .8 + w) * 16 + t * 9) % W) + W) % W, (b + t * (22 + s * 17)) % (H + 12) - 6, s, 0, TAU); x.fill(); } }

  window.BACKDROPS = Object.entries({ 'Clouds': clouds, 'Confetti': confetti, 'Saturn': saturn, 'City': city, 'Aquarium': aquarium, 'Road Trip': road, 'Sunset': sunset, 'Snow Day': snow })
    .map(([name, draw]) => { const [canvas, ctx] = sheet(); return { name, canvas, draw: t => { ctx.globalAlpha = 1; draw(ctx, t); } }; });
})();
