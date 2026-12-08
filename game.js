/* زيزو — اقفز واجمع | levels, enemies, sound, new places */
(() => {
'use strict';

// ---------------------------------------------------------------- constants
const VH = 1000;              // virtual world height in units
const GROUND = 766;           // ground line
const CHAR_H = 244;           // on-screen character height in units
const GRAV = 4100;
const JUMP_V = 1420;
const JUMP2_V = 1180;
const SPEED0 = 470;
const SPEED_ACC = 15;
const COIN_R = 21;
const METER = 10;             // world units per metre

const CELL_W = 392, CELL_H = 597, CELLS = 7;
const RUN_FRAMES = 6;
const RUN_SCALE = CHAR_H / 589;
const TILE = 2200;

// ---------------------------------------------------------------- dom
const cv = document.getElementById('game');
const ctx = cv.getContext('2d', { alpha: false });
const $ = (id) => document.getElementById(id);
const hud = $('hud'), elScore = $('score'), elCoins = $('coinCount'), elHearts = $('hearts');
const menuEl = $('menu'), pauseEl = $('pause'), overEl = $('over'), upEl = $('levelup');
const elLvlLabel = $('lvlLabel'), elLvlFill = $('lvlFill'), elLvlGoal = $('lvlGoal');
const elPowers = $('powers'), elGems = $('gemCount');

// ---------------------------------------------------------------- sizing
let CW = 0, CH = 0, DPR = 1, SCALE = 1, WW = 0; // css size, dpr, world scale, world width
let charX = 240;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 3);
  CW = w; CH = h;
  cv.width = Math.round(w * DPR);
  cv.height = Math.round(h * DPR);
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  SCALE = h / VH;
  WW = w / SCALE;
  charX = Math.max(170, Math.min(WW * 0.26, 330));
  clearPaints();
  LAY = {};
  buildLayers();
}
window.addEventListener('resize', () => { resize(); }, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(resize, 120), { passive: true });

// ---------------------------------------------------------------- cached paints
const P = {};
function clearPaints() { for (const k in P) delete P[k]; }

// ---------------------------------------------------------------- rng
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rnd(a, b) { return a + Math.random() * (b - a); }

// ---------------------------------------------------------------- audio
const AudioKit = (() => {
  let ac = null, master = null;
  let muted = localStorage.getItem('zizoRunMuted') === '1';
  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          ac = new AC();
          master = ac.createGain();
          master.gain.value = 0.85;
          master.connect(ac.destination);
        } catch (e) { ac = null; master = null; }
      }
    }
    if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
    return ac;
  }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted) return;
    const a = ensure(); if (!a) return;
    const t0 = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.14, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(dur, vol, hz) {
    if (muted) return;
    const a = ensure(); if (!a) return;
    const n = Math.max(1, Math.floor(a.sampleRate * dur));
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
    const s = a.createBufferSource(), g = a.createGain();
    s.buffer = buf; g.gain.value = vol || 0.2;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hz || 900;
    s.connect(f).connect(g).connect(master); s.start();
  }
  return {
    get ctx() { return ac; },
    get out() { return master; },
    get muted() { return muted; },
    set muted(v) { muted = v; localStorage.setItem('zizoRunMuted', v ? '1' : '0'); },
    unlock() { ensure(); },
    jump() { tone(420, 0.16, 'triangle', 0.12, 760); },
    jump2() { tone(620, 0.15, 'triangle', 0.11, 980); },
    coin() { tone(1180, 0.07, 'triangle', 0.10, 1560); tone(1560, 0.09, 'triangle', 0.07, 1760, 0.06); },
    gem() { tone(1320, 0.09, 'sine', 0.11, 1760); tone(1760, 0.12, 'sine', 0.09, 2200, 0.07); tone(2200, 0.1, 'triangle', 0.05, 2600, 0.14); },
    hit() { tone(190, 0.22, 'sawtooth', 0.16, 70); noise(0.18, 0.18); },
    stomp() { tone(300, 0.1, 'square', 0.10, 120); noise(0.1, 0.12, 1400); },
    power() { tone(520, 0.1, 'triangle', 0.1, 780); tone(780, 0.12, 'triangle', 0.09, 1040, 0.08); tone(1040, 0.14, 'sine', 0.08, 1400, 0.16); },
    heart() { tone(660, 0.1, 'sine', 0.11, 880); tone(880, 0.16, 'sine', 0.10, 1180, 0.09); },
    levelup() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.11, f * 1.01, i * 0.09)); },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.26, 'triangle', 0.10, f, i * 0.1)); noise(0.5, 0.05, 3000); },
    over() { tone(520, 0.16, 'triangle', 0.12, 400); tone(390, 0.18, 'triangle', 0.12, 300, 0.15); tone(280, 0.34, 'triangle', 0.12, 160, 0.31); },
    start() { tone(520, 0.1, 'triangle', 0.09, 660); tone(780, 0.14, 'triangle', 0.08, 990, 0.09); }
  };
})();

// ---------------------------------------------------------------- music
const MUSIC = {
  street: {
    bpm: 104, root: 146.83, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, null, 4, null, 3, null, 2, 1, 0, null, 4, 5, 4, null, 2, null],
    bass: [-8, null, null, null, -8, null, null, null, -5, null, null, null, -7, null, null, null],
    hat: 2, kick: [0, 8]
  },
  souq: {
    bpm: 116, root: 155.56, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, 2, 3, 4, 3, 2, 0, null, 4, 5, 6, 5, 4, 2, 1, null],
    bass: [-12, null, null, null, -7, null, null, null, -12, null, null, null, -5, null, null, null],
    hat: 1, kick: [0, 6, 10]
  },
  corniche: {
    bpm: 92, root: 130.81, scale: [0, 2, 3, 5, 7, 8, 10],
    mel: [4, null, 3, null, 2, null, 0, null, 4, null, 6, null, 5, 3, 2, null],
    bass: [-8, null, null, null, null, null, null, null, -5, null, null, null, -3, null, null, null],
    hat: 4, kick: [0]
  },
  desert: {
    bpm: 84, root: 138.59, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, null, 1, null, 4, null, 3, null, 2, null, 1, null, 0, null, null, null],
    bass: [-12, null, null, null, null, null, null, null, -9, null, null, null, null, null, null, null],
    hat: 4, kick: [0, 10]
  }
};

const Music = (() => {
  let envKey = 'street', step = 0, nextT = 0, on = false;
  function freq(root, semi) { return root * Math.pow(2, semi / 12); }
  function pluck(t, f, dur, vol, type) {
    const a = AudioKit.ctx, out = AudioKit.out;
    if (!a || !out) return;
    const o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(f, t);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(6000, f * 6), t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function drum(t, kind) {
    const a = AudioKit.ctx, out = AudioKit.out;
    if (!a || !out) return;
    if (kind === 'hat') {
      const n = Math.floor(a.sampleRate * 0.035);
      const b = a.createBuffer(1, n, a.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      const s = a.createBufferSource(), g = a.createGain(), hp = a.createBiquadFilter();
      s.buffer = b; hp.type = 'highpass'; hp.frequency.value = 6500; g.gain.value = 0.055;
      s.connect(hp).connect(g).connect(out); s.start(t);
    } else {
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.13);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
    }
  }
  function schedule(i, t) {
    const cfg = MUSIC[envKey] || MUSIC.street;
    const bar = i % 16;
    const m = cfg.mel[bar];
    if (m !== null && m !== undefined) pluck(t, freq(cfg.root * 2, cfg.scale[m % cfg.scale.length] + (m >= cfg.scale.length ? 12 : 0)), 0.30, 0.075);
    const b = cfg.bass[bar];
    if (b !== null && b !== undefined) pluck(t, freq(cfg.root, b), 0.42, 0.085, 'sine');
    if (cfg.hat && i % cfg.hat === 0) drum(t, 'hat');
    if (cfg.kick.indexOf(bar) >= 0) drum(t, 'kick');
  }
  return {
    start(key) {
      envKey = key || 'street';
      on = true; step = 0; nextT = 0;
      AudioKit.unlock();
    },
    stop() { on = false; },
    setEnv(key) { if (key && key !== envKey) { envKey = key; step = 0; nextT = 0; } },
    get on() { return on; },
    tick() {
      if (!on || AudioKit.muted) return;
      const a = AudioKit.ctx;
      if (!a) return;
      const cfg = MUSIC[envKey] || MUSIC.street;
      const sd = 60 / cfg.bpm / 4;
      if (nextT < a.currentTime) nextT = a.currentTime + 0.06;
      let guard = 0;
      while (nextT < a.currentTime + 0.25 && guard < 32) {
        schedule(step, nextT);
        step++; nextT += sd; guard++;
      }
    }
  };
})();
// ---------------------------------------------------------------- sprite + outfits
const hero = new Image();
let heroReady = false;
hero.onload = () => {
  heroReady = true;
  buildCells();
};
(() => {
  const bin = atob(window.HERO_P1 + window.HERO_P2);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  hero.src = URL.createObjectURL(new Blob([buf], { type: 'image/webp' }));
})();

// hood = [hue deg, saturation, value multiplier]; null keeps the original art
const OUTFITS = [
  { id: 'base', name: 'الأساسي', hood: null, jeans: null, shoe: null, tag: '' },
  { id: 'black', name: 'ليلي', hood: [42, 0.10, 0.30], jeans: [230, 0.16, 0.42], shoe: [0, 0.0, 0.52], tag: 'أسود' },
  { id: 'red', name: 'أحمر', hood: [3, 0.60, 0.74], jeans: [228, 0.30, 0.32], shoe: [0, 0.0, 1.0], tag: 'أحمر' },
  { id: 'green', name: 'أخضر', hood: [150, 0.42, 0.60], jeans: [222, 0.12, 0.40], shoe: [0, 0.0, 1.0], tag: 'أخضر' },
  { id: 'white', name: 'أبيض', hood: [46, 0.08, 1.08], jeans: [216, 0.42, 0.52], shoe: [28, 0.50, 1.0], tag: 'أبيض' }
];
let outfitIdx = Math.max(0, Math.min(OUTFITS.length - 1, +(localStorage.getItem('zizoRunOutfit') || 0)));
let cells = [];
let cellsReady = false;

function classifyPx(r, g, b) {
  const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
  const v = mx / 255;
  const s = mx === 0 ? 0 : (mx - mn) / mx;
  let h = 0;
  if (mx !== mn) {
    const d = mx - mn;
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  if (s < 0.14 && v > 0.62) return 'shoe';
  if (h >= 185 && h <= 255 && s >= 0.10 && v < 0.75) return 'jeans';
  if (h >= 15 && h <= 52 && s >= 0.12 && s <= 0.50 && v > 0.50) return 'hood';
  return null;
}

function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function recolorCanvas(g, pal, w, h) {
  if (!pal.hood && !pal.jeans && !pal.shoe) return;
  let img;
  try { img = g.getImageData(0, 0, w, h); } catch (e) { return; }
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    const kind = classifyPx(d[i], d[i + 1], d[i + 2]);
    if (!kind) continue;
    const t = pal[kind];
    if (!t) continue;
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    const v = mx, s = mx === 0 ? 0 : (mx - mn) / mx;
    const ns = t[1] > 0 ? Math.min(1, t[1] * (s / 0.28)) : s * 0.2;
    const nv = Math.min(1, v * t[2]);
    const c = hsvToRgb(t[0], ns, nv);
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
  }
  g.putImageData(img, 0, 0);
}

function buildCells() {
  if (!heroReady) return;
  const pal = OUTFITS[outfitIdx];
  const next = [];
  for (let i = 0; i < CELLS; i++) {
    const c = document.createElement('canvas');
    c.width = CELL_W; c.height = CELL_H;
    const g = c.getContext('2d');
    g.drawImage(hero, i * CELL_W, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    recolorCanvas(g, pal, CELL_W, CELL_H);
    next.push(c);
  }
  cells = next;
  cellsReady = true;
}

function thumbFor(pal, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  if (!heroReady) return c;
  const t = document.createElement('canvas');
  t.width = CELL_W; t.height = CELL_H;
  const tg = t.getContext('2d');
  tg.drawImage(hero, 0, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
  recolorCanvas(tg, pal, CELL_W, CELL_H);
  // head + shoulders crop, centred
  const sw = 190, sh = 190, sx = 90, sy = 0;
  g.drawImage(t, sx, sy, sw, sh, 0, 0, size, size);
  return c;
}

function drawPickerThumbs() {
  const host = $('outfits');
  if (!host) return;
  host.innerHTML = '';
  OUTFITS.forEach((o, i) => {
    const b = document.createElement('button');
    const locked = !outfitOwned(o.id);
    b.className = 'of' + (i === outfitIdx ? ' sel' : '') + (locked ? ' lock' : '');
    b.type = 'button';
    b.setAttribute('aria-label', o.name);
    const c = thumbFor(o, 72);
    b.appendChild(c);
    const sp = document.createElement('span');
    sp.textContent = locked ? '🔒 ' + o.name : o.name;
    b.appendChild(sp);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      selectOutfit(i);
    });
    host.appendChild(b);
  });
}

function selectOutfit(i) {
  if (OUTFITS[i] && !outfitOwned(OUTFITS[i].id)) { openShop('menu'); return; }
  if (i === outfitIdx) return;
  outfitIdx = i;
  localStorage.setItem('zizoRunOutfit', String(i));
  buildCells();
  const host = $('outfits');
  if (host) [...host.children].forEach((el, k) => el.classList.toggle('sel', k === i));
  AudioKit.coin();
}
// ---------------------------------------------------------------- vehicles (machine mode)
// every vehicle is a modifier on the same runner: speed, jump weight, how many hits it eats,
// how far and how fast it can lean sideways. 'foot' is the game exactly as it was.
const VEHICLES = [
  { id: 'foot', name: 'على رجليا', tag: 'زي الأول', spd: 1.00, jump: 1.00, grav: 1.00, dbl: true, armor: 0, dmg: 1, steer: 0, reach: 0 },
  { id: 'bike', name: 'الموتوسيكل', tag: 'سريع', spd: 1.15, jump: 1.10, grav: 1.05, dbl: true, armor: 0, dmg: 1, steer: 640, reach: 96 },
  { id: 'car', name: 'العربية', tag: 'تستحمل', spd: 0.90, jump: 0.92, grav: 1.18, dbl: false, armor: 2, dmg: 1, steer: 320, reach: 74 },
  { id: 'bicycle', name: 'العجلة', tag: 'خفيفة', spd: 1.03, jump: 1.02, grav: 0.94, dbl: true, armor: 0, dmg: 2, steer: 500, reach: 96 }
];
const VEH_IDS = VEHICLES.map((v) => v.id);
let vehIdx = VEH_IDS.indexOf(localStorage.getItem('zizoRunVeh') || 'bike');
if (vehIdx < 0) vehIdx = 1;
function veh() { return VEHICLES[vehIdx] || VEHICLES[0]; }
function mounted() { return veh().id !== 'foot'; }

// ---------------------------------------------------------------- parallax layers
let LAY = {};
function makeTile(w, h, drawFn) {
  const c = document.createElement('canvas');
  const s = 2;
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d');
  g.scale(s, s);
  drawFn(g, w, h);
  return c;
}
function wrapX(x, w, W) {
  const out = [x];
  if (x + w > W) out.push(x - W);
  if (x < 0) out.push(x + W);
  return out;
}
function bldGrad(g, y, h, top, bottom) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bottom);
  return gr;
}

// rooftop clutter: stair rooms, water tanks, antennas, satellite dishes
function roofClutter(g, x, y, bw, r, col) {
  g.fillStyle = col;
  if (r() < 0.55) {
    const sw = 12 + r() * 18, sh = 9 + r() * 13;
    g.fillRect(x + bw * (0.08 + r() * 0.3), y - sh, sw, sh);
  }
  if (r() < 0.6) {
    const tx = x + bw * (0.5 + r() * 0.34), th = 9 + r() * 9;
    g.fillRect(tx, y - th, 7, th);
    g.fillRect(tx + 2.5, y - th - 3, 2, 3);
  }
  if (r() < 0.4) {
    const ax = x + bw * (0.25 + r() * 0.5), ah = 14 + r() * 20;
    g.fillRect(ax, y - ah, 2, ah);
    g.fillRect(ax - 4, y - ah + 2, 10, 1.6);
  }
  if (r() < 0.34) {
    const dx = x + bw * (0.3 + r() * 0.4), dy = y - 10 - r() * 6;
    g.strokeStyle = col; g.lineWidth = 1.6;
    g.beginPath(); g.arc(dx, dy, 5, Math.PI * 1.05, Math.PI * 2.05); g.stroke();
    g.beginPath(); g.moveTo(dx + 2, dy + 1); g.lineTo(dx + 5, dy + 6); g.stroke();
  }
}

function windowGrid(g, x, y, bw, bh, r, warmBias, cellW, cellH, p) {
  const cols = Math.max(1, Math.round(bw / cellW));
  const rows = Math.max(1, Math.round(bh / cellH));
  const padX = 7, padTop = 10;
  const gw = (bw - padX * 2) / cols;
  const gh = (bh - padTop - 8) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (r() > p) continue;
      const warm = r() < warmBias;
      const a = (0.24 + r() * 0.5).toFixed(2);
      g.fillStyle = warm
        ? 'rgba(255,' + (168 + Math.round(r() * 44)) + ',' + (94 + Math.round(r() * 46)) + ',' + a + ')'
        : 'rgba(148,198,255,' + (0.12 + r() * 0.24).toFixed(2) + ')';
      const ww2 = Math.min(gw * 0.62, 7.5);
      const hh2 = Math.min(gh * 0.55, 9);
      const wx = x + padX + i * gw + (gw - ww2) / 2;
      const wy = y + padTop + j * gh + (gh - hh2) / 2;
      g.fillRect(wx, wy, ww2, hh2);
      if (r() < 0.16) {
        g.fillStyle = 'rgba(120,145,200,.12)';
        g.fillRect(wx - 2, wy + hh2 + 1.5, ww2 + 4, 1.4);
      }
    }
  }
}

function drawMosque(g, x, baseY, r) {
  const col = '#04070f';
  g.fillStyle = col;
  const cx = x + 58, dw = 66;
  g.fillRect(cx - dw / 2, baseY - 44, dw, 44);
  g.beginPath(); g.arc(cx, baseY - 44, dw / 2, Math.PI, 0); g.fill();
  g.fillRect(cx - 1.2, baseY - 44 - dw / 2 - 9, 2.4, 9);
  g.beginPath(); g.arc(cx, baseY - 44 - dw / 2 - 10, 2.6, 0, 7); g.fill();
  const mx = cx + dw / 2 + 20;
  g.fillRect(mx, baseY - 126, 8, 126);
  g.fillRect(mx - 3, baseY - 96, 14, 3);
  g.fillRect(mx - 2, baseY - 70, 12, 3);
  g.beginPath();
  g.moveTo(mx - 2, baseY - 126);
  g.lineTo(mx + 4, baseY - 146);
  g.lineTo(mx + 10, baseY - 126);
  g.closePath(); g.fill();
  g.beginPath(); g.arc(mx + 4, baseY - 148, 2, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,180,100,.16)';
  g.fillRect(cx - 7, baseY - 26, 14, 26);
}

function drawTower(g, x, baseY, bw, r) {
  const bh = 300 + r() * 92;
  const y = baseY - bh;
  g.fillStyle = bldGrad(g, y, bh, '#13224a', '#03060f');
  g.fillRect(x, y, bw, bh);
  g.fillStyle = 'rgba(255,160,100,.26)';
  g.fillRect(x + bw - 2, y, 2, bh);
  g.fillStyle = 'rgba(255,205,140,.55)';
  g.fillRect(x + 3, y + 6, bw - 6, 3);
  g.fillStyle = 'rgba(255,205,140,.22)';
  g.fillRect(x + 3, y + 12, bw - 6, 1.5);
  roofClutter(g, x, y, bw, r, '#04070f');
  windowGrid(g, x, y + 18, bw, bh - 18, r, 0.5, 16, 20, 0.4);
}

function drawMidBld(g, x, baseY, bw, bh, r) {
  const y = baseY - bh;
  g.fillStyle = bldGrad(g, y, bh, '#0e1a3c', '#03060f');
  g.fillRect(x, y, bw, bh);
  g.fillStyle = 'rgba(255,150,95,.13)';
  g.fillRect(x + bw - 1.6, y, 1.6, bh);
  g.fillStyle = 'rgba(120,160,255,.05)';
  g.fillRect(x, y, 1.5, bh);
  roofClutter(g, x, y, bw, r, '#04070f');
  g.fillStyle = 'rgba(140,170,220,.045)';
  for (let fy = y + 26; fy < baseY - 8; fy += 26) g.fillRect(x, fy, bw, 1);
  windowGrid(g, x, y, bw, bh, r, 0.72, 22, 26, 0.36);
  if (r() < 0.42) {
    const sw = bw * (0.4 + r() * 0.4);
    const sx = x + (bw - sw) * r();
    const gg = g.createLinearGradient(0, baseY - 30, 0, baseY);
    gg.addColorStop(0, 'rgba(255,190,110,.3)');
    gg.addColorStop(1, 'rgba(255,150,80,.04)');
    g.fillStyle = gg;
    g.fillRect(sx, baseY - 30, sw, 30);
  }
}

function drawShopBand(g, w, h, r) {
  let x = -20;
  while (x < w + 20) {
    const sw = 70 + r() * 92;
    const sh = 26 + r() * 16;
    g.fillStyle = 'rgba(4,7,16,.98)';
    g.fillRect(x, h - sh, sw, sh);
    if (r() < 0.55) {
      g.fillStyle = 'rgba(10,14,28,.99)';
      g.fillRect(x + 4, h - sh - 7, sw - 8, 7);
    }
    const ww2 = sw * (0.34 + r() * 0.34);
    const wx = x + 8 + r() * Math.max(1, sw - ww2 - 16);
    const gg = g.createLinearGradient(0, h - sh + 6, 0, h - 3);
    gg.addColorStop(0, 'rgba(255,198,130,' + (0.3 + r() * 0.22).toFixed(2) + ')');
    gg.addColorStop(1, 'rgba(255,150,80,.05)');
    g.fillStyle = gg;
    g.fillRect(wx, h - sh + 7, ww2, sh - 12);
    if (r() < 0.42) {
      g.fillStyle = 'rgba(255,120,90,' + (0.16 + r() * 0.22).toFixed(2) + ')';
      g.fillRect(x + 6, h - sh - 4, sw * 0.5, 2);
    }
    x += sw + 6 + r() * 18;
  }
}

// ================================================================ street
function streetFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(7);
    const items = [];
    let x = -30;
    while (x < w + 30) {
      const bw = 44 + r() * 100;
      const bh = 80 + r() * 260;
      items.push({ x, bw, bh, k: r(), s: r() * 999 });
      x += bw + 5 + r() * 24;
    }
    for (const it of items) {
      for (const xx of wrapX(it.x, it.bw, w)) {
        const q = mulberry(it.s);
        const y = h - it.bh;
        g.fillStyle = bldGrad(g, y, it.bh, 'rgba(38,44,98,.88)', 'rgba(18,24,62,.93)');
        g.fillRect(xx, y, it.bw, it.bh);
        roofClutter(g, xx, y, it.bw, q, 'rgba(26,32,76,.9)');
        windowGrid(g, xx, y, it.bw, it.bh, q, 0.78, 17, 24, 0.3);
      }
    }
    const hz = g.createLinearGradient(0, h - 230, 0, h);
    hz.addColorStop(0, 'rgba(70,66,140,0)');
    hz.addColorStop(0.6, 'rgba(86,76,150,.14)');
    hz.addColorStop(1, 'rgba(255,150,90,.22)');
    g.fillStyle = hz;
    g.fillRect(0, h - 230, w, 230);
  });
}

function streetMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(23);
    const items = [];
    let x = -20;
    while (x < w + 20) {
      const roll = r();
      if (roll < 0.13) {
        const sp = 200 + r() * 60;
        items.push({ t: 'mosque', x, s: r() * 999, sp });
        x += sp;
        continue;
      }
      if (roll < 0.19) {
        const sp = 120 + r() * 70;
        items.push({ t: 'tower', x, s: r() * 999, sp });
        x += sp;
        continue;
      }
      const bw = 62 + r() * 116;
      const bh = 92 + Math.pow(r(), 1.5) * 190;
      items.push({ t: 'bld', x, bw, bh, s: r() * 999 });
      x += bw + 9 + r() * 24;
    }
    for (const it of items) {
      const q = mulberry(it.s);
      if (it.t === 'mosque') {
        for (const xx of wrapX(it.x, it.sp, w)) drawMosque(g, xx, h, q);
      } else if (it.t === 'tower') {
        for (const xx of wrapX(it.x, it.sp, w)) drawTower(g, xx, h, it.sp, q);
      } else {
        for (const xx of wrapX(it.x, it.bw, w)) drawMidBld(g, xx, h, it.bw, it.bh, q);
      }
    }
    drawShopBand(g, w, h, mulberry(88));
  });
}

function streetNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    const r = mulberry(41);
    for (let px = 340; px < w; px += 700) {
      const ph = 150 + (px % 3) * 16;
      const base = h - 4;
      g.strokeStyle = '#03060f'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(px, base); g.quadraticCurveTo(px + 7, base - ph * 0.6, px + 2, base - ph); g.stroke();
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.42;
        g.beginPath();
        g.moveTo(px + 2, base - ph);
        g.quadraticCurveTo(
          px + 2 + Math.cos(a) * 30, base - ph + Math.sin(a) * 22 - 6,
          px + 2 + Math.cos(a) * 54, base - ph + Math.sin(a) * 32 + 8
        );
        g.lineWidth = 4; g.strokeStyle = '#03060f'; g.stroke();
      }
    }
    const gap = 430;
    for (let lx = 120; lx < w; lx += gap) {
      g.strokeStyle = '#03060f'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(lx, h); g.lineTo(lx, h - 216); g.quadraticCurveTo(lx, h - 254, lx - 42, h - 256); g.stroke();
      const gx = lx - 52, gy = h - 252;
      const grd = g.createRadialGradient(gx, gy, 2, gx, gy, 78);
      grd.addColorStop(0, 'rgba(255,214,150,.95)');
      grd.addColorStop(0.18, 'rgba(255,170,80,.55)');
      grd.addColorStop(1, 'rgba(255,150,60,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(gx, gy, 78, 0, 7); g.fill();
      g.fillStyle = '#ffe6b8'; g.beginPath(); g.ellipse(gx, gy, 9, 6, 0, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.fillRect(0, h - 6, w, 6);
  });
}
// ================================================================ souq
function souqFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(117);
    let x = -30;
    const items = [];
    while (x < w + 30) {
      const bw = 60 + r() * 120;
      const bh = 60 + r() * 150;
      items.push({ x, bw, bh, s: r() * 999, min: r() < 0.16 });
      x += bw + 4 + r() * 18;
    }
    for (const it of items) {
      for (const xx of wrapX(it.x, it.bw, w)) {
        const q = mulberry(it.s);
        const y = h - it.bh;
        g.fillStyle = bldGrad(g, y, it.bh, 'rgba(58,34,58,.9)', 'rgba(30,18,38,.95)');
        g.fillRect(xx, y, it.bw, it.bh);
        roofClutter(g, xx, y, it.bw, q, 'rgba(38,24,44,.92)');
        windowGrid(g, xx, y, it.bw, it.bh, q, 0.92, 16, 22, 0.34);
        if (it.min) {
          const mx = xx + it.bw * 0.5;
          g.fillStyle = 'rgba(34,20,40,.95)';
          g.fillRect(mx - 3, y - 46, 6, 46);
          g.beginPath(); g.moveTo(mx - 5, y - 46); g.lineTo(mx, y - 62); g.lineTo(mx + 5, y - 46); g.closePath(); g.fill();
        }
      }
    }
    const hz = g.createLinearGradient(0, h - 240, 0, h);
    hz.addColorStop(0, 'rgba(120,60,90,0)');
    hz.addColorStop(0.55, 'rgba(160,80,90,.16)');
    hz.addColorStop(1, 'rgba(255,150,80,.3)');
    g.fillStyle = hz;
    g.fillRect(0, h - 240, w, 240);
  });
}

function souqMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(211);
    let x = -20;
    const spots = [];
    while (x < w + 20) {
      const bw = 110 + r() * 130;
      const bh = 120 + Math.pow(r(), 1.3) * 150;
      const y = h - bh;
      // building body
      g.fillStyle = bldGrad(g, y, bh, '#2a1a30', '#0a0712');
      g.fillRect(x, y, bw, bh);
      g.fillStyle = 'rgba(255,170,110,.14)';
      g.fillRect(x + bw - 2, y, 2, bh);
      roofClutter(g, x, y, bw, mulberry(x | 0), '#0a0712');
      // mashrabiya windows: warm lattice
      const rows = Math.max(1, Math.floor((bh - 46) / 42));
      const cols = Math.max(1, Math.floor(bw / 52));
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          if (r() < 0.34) continue;
          const wx = x + 12 + i * (bw - 24) / cols;
          const wy = y + 18 + j * 42;
          const ww2 = Math.min(28, (bw - 24) / cols - 8);
          g.fillStyle = 'rgba(255,186,110,' + (0.18 + r() * 0.4).toFixed(2) + ')';
          g.fillRect(wx, wy, ww2, 26);
          g.fillStyle = 'rgba(20,10,20,.85)';
          for (let k = 1; k < 4; k++) g.fillRect(wx + k * ww2 / 4, wy, 1.6, 26);
          g.fillRect(wx, wy + 12, ww2, 1.6);
        }
      }
      // ground floor shop: awning + glow
      const sh = 40;
      g.fillStyle = 'rgba(6,4,12,.98)';
      g.fillRect(x + 4, h - sh, bw - 8, sh);
      const gg = g.createLinearGradient(0, h - sh + 4, 0, h - 2);
      gg.addColorStop(0, 'rgba(255,196,120,.42)');
      gg.addColorStop(1, 'rgba(255,150,80,.06)');
      g.fillStyle = gg;
      g.fillRect(x + 14, h - sh + 5, bw - 28, sh - 10);
      // striped awning
      g.save();
      g.beginPath();
      g.moveTo(x + 2, h - sh - 2);
      g.lineTo(x + bw - 2, h - sh - 2);
      g.lineTo(x + bw + 6, h - sh + 16);
      g.lineTo(x - 6, h - sh + 16);
      g.closePath(); g.clip();
      for (let s2 = 0; s2 < bw + 20; s2 += 22) {
        g.fillStyle = (s2 / 22) % 2 ? 'rgba(176,80,58,.8)' : 'rgba(232,214,186,.66)';
        g.fillRect(x - 8 + s2, h - sh - 4, 22, 24);
      }
      g.restore();
      spots.push({ x: x + bw * 0.5, y: y + 4 });
      x += bw + 12 + r() * 26;
    }
    // strings of lanterns between the roofs
    const lr = mulberry(77);
    for (let sx = 0; sx < w; sx += 320) {
      const x0 = sx, x1 = sx + 320, y0 = h - 210 - lr() * 40;
      g.strokeStyle = 'rgba(20,12,24,.9)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, y0 + 44, x1, y0); g.stroke();
      for (let i = 1; i < 7; i++) {
        const p = i / 7;
        const lx = x0 + (x1 - x0) * p;
        const ly = y0 + Math.sin(Math.PI * p) * 34;
        const rr = 2.2 + lr() * 1.4;
        const grd = g.createRadialGradient(lx, ly + 4, 0.5, lx, ly + 4, 13);
        grd.addColorStop(0, 'rgba(255,225,160,.95)');
        grd.addColorStop(0.35, 'rgba(255,170,80,.55)');
        grd.addColorStop(1, 'rgba(255,140,60,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(lx, ly + 4, 13, 0, 7); g.fill();
        g.fillStyle = '#ffdca6';
        g.beginPath(); g.ellipse(lx, ly + 4, rr, rr * 1.35, 0, 0, 7); g.fill();
      }
    }
  });
}

function souqNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    const r = mulberry(311);
    // lantern posts
    for (let lx = 200; lx < w; lx += 620) {
      g.strokeStyle = '#08060e'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(lx, h); g.lineTo(lx, h - 250); g.quadraticCurveTo(lx, h - 276, lx + 34, h - 278); g.stroke();
      const gx = lx + 44, gy = h - 272;
      const grd = g.createRadialGradient(gx, gy, 2, gx, gy, 92);
      grd.addColorStop(0, 'rgba(255,226,170,.95)');
      grd.addColorStop(0.18, 'rgba(255,170,80,.6)');
      grd.addColorStop(1, 'rgba(255,140,60,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(gx, gy, 92, 0, 7); g.fill();
      // hanging lantern shape
      g.fillStyle = '#3a1a0c';
      g.fillRect(gx - 3, gy - 26, 6, 10);
      g.fillStyle = '#ffd79a';
      g.beginPath(); g.ellipse(gx, gy, 11, 15, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(120,50,10,.5)';
      g.fillRect(gx - 11, gy - 1, 22, 2);
      g.fillRect(gx - 1, gy - 15, 2, 30);
    }
    // pottery jars and sacks
    for (let px = 90; px < w; px += 520) {
      const base = h - 6;
      for (let i = 0; i < 3; i++) {
        const jx = px + i * 36, jh = 36 + (i % 2) * 12;
        const jg = g.createLinearGradient(jx - 16, base - jh, jx + 16, base);
        jg.addColorStop(0, 'rgba(196,104,58,.95)');
        jg.addColorStop(0.55, 'rgba(140,66,38,.95)');
        jg.addColorStop(1, 'rgba(74,32,22,.98)');
        g.fillStyle = jg;
        g.beginPath();
        g.ellipse(jx, base - jh * 0.42, 16, jh * 0.48, 0, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(48,22,14,.98)';
        g.fillRect(jx - 7, base - jh - 6, 14, 9);
        g.fillStyle = 'rgba(255,205,150,.3)';
        g.beginPath(); g.ellipse(jx - 5, base - jh * 0.5, 5, jh * 0.24, 0, 0, 7); g.fill();
      }
      // stacked crates
      g.fillStyle = 'rgba(58,36,20,.98)';
      g.fillRect(px + 120, base - 46, 54, 46);
      g.fillRect(px + 128, base - 82, 44, 36);
      g.strokeStyle = 'rgba(255,190,130,.22)'; g.lineWidth = 2;
      g.strokeRect(px + 120, base - 46, 54, 46);
      g.strokeRect(px + 128, base - 82, 44, 36);
    }
    g.fillStyle = 'rgba(255,255,255,.05)';
    g.fillRect(0, h - 6, w, 6);
  });
}
// ================================================================ corniche
function cornicheFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(313);
    let x = -30;
    const items = [];
    while (x < w + 30) {
      const bw = 46 + r() * 96;
      const bh = 70 + r() * 210;
      items.push({ x, bw, bh, s: r() * 999, tower: r() < 0.09 });
      x += bw + 6 + r() * 26;
    }
    for (const it of items) {
      for (const xx of wrapX(it.x, it.bw, w)) {
        const q = mulberry(it.s);
        const y = h - it.bh;
        g.fillStyle = bldGrad(g, y, it.bh, 'rgba(44,74,116,.97)', 'rgba(20,38,68,.99)');
        g.fillRect(xx, y, it.bw, it.bh);
        g.fillStyle = 'rgba(180,215,255,.16)';
        g.fillRect(xx, y, it.bw, 1.6);
        roofClutter(g, xx, y, it.bw, q, 'rgba(24,44,76,.96)');
        windowGrid(g, xx, y, it.bw, it.bh, q, 0.55, 15, 20, 0.42);
        if (it.tower) {
          const tx = xx + it.bw * 0.5, ty = y - 78;
          g.fillStyle = 'rgba(30,56,92,.98)';
          g.fillRect(tx - 5, ty, 10, 78);
          g.beginPath(); g.ellipse(tx, ty, 20, 12, 0, 0, 7); g.fill();
          g.fillRect(tx - 2, ty - 30, 4, 30);
          g.fillStyle = 'rgba(255,200,140,.65)';
          g.beginPath(); g.ellipse(tx, ty - 2, 13, 6, 0, 0, 7); g.fill();
          g.fillStyle = 'rgba(255,220,160,.9)';
          g.beginPath(); g.arc(tx, ty - 32, 2.4, 0, 7); g.fill();
        }
      }
    }
    // glow where the city meets the river
    const hz = g.createLinearGradient(0, h - 110, 0, h);
    hz.addColorStop(0, 'rgba(140,190,240,0)');
    hz.addColorStop(0.65, 'rgba(150,190,230,.1)');
    hz.addColorStop(1, 'rgba(200,225,250,.26)');
    g.fillStyle = hz;
    g.fillRect(0, h - 110, w, 110);
  });
}

function cornicheMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(419);
    const top = h - 158;
    // river
    const water = g.createLinearGradient(0, top, 0, h);
    water.addColorStop(0, 'rgba(46,86,130,1)');
    water.addColorStop(0.4, 'rgba(18,44,74,1)');
    water.addColorStop(1, 'rgba(6,14,28,1)');
    g.fillStyle = water;
    g.fillRect(0, top, w, 158);
    // horizon line where the city meets the water
    g.fillStyle = 'rgba(200,228,255,.3)';
    g.fillRect(0, top, w, 1.3);
    // city light columns reflecting on the water
    for (let i = 0; i < 26; i++) {
      const x = r() * w;
      const ww2 = 3 + r() * 7;
      const hh2 = 30 + r() * 120;
      const warm = r() < 0.6;
      const col = warm ? '255,190,130,' : '170,215,255,';
      const grd = g.createLinearGradient(0, top, 0, top + hh2);
      grd.addColorStop(0, 'rgba(' + col + '0.22)');
      grd.addColorStop(0.5, 'rgba(' + col + '0.07)');
      grd.addColorStop(1, 'rgba(' + col + '0)');
      g.fillStyle = grd;
      g.fillRect(x, top, ww2, hh2);
    }
    // ripples
    for (let i = 0; i < 120; i++) {
      const y = top + 4 + r() * 150;
      const x = r() * w;
      const len = 10 + r() * 70;
      g.fillStyle = 'rgba(200,230,255,' + (0.05 + r() * 0.16).toFixed(2) + ')';
      g.fillRect(x, y, len, 1.4);
    }
    // moon column
    const rx = w * 0.52;
    for (let i = 0; i < 22; i++) {
      const y = top + 3 + i * 7;
      const ww2 = 18 + Math.sin(i * 0.7) * 12 + i * 1.3;
      g.fillStyle = 'rgba(232,242,255,' + Math.max(0, 0.16 - i * 0.006).toFixed(3) + ')';
      g.fillRect(rx - ww2 / 2, y, ww2, 1.6);
    }
    // feluccas
    for (let bx = 260; bx < w; bx += 780) {
      const by = h - 116 - (bx % 3) * 8;
      const sc = 1.05 + (bx % 4) * 0.07;
      g.save();
      g.translate(bx, by);
      g.scale(sc, sc);
      // hull
      g.fillStyle = 'rgba(6,12,24,.99)';
      g.beginPath();
      g.moveTo(-60, 0); g.quadraticCurveTo(0, 18, 62, -3);
      g.quadraticCurveTo(0, 9, -60, 0);
      g.fill();
      // mast
      g.strokeStyle = 'rgba(8,14,26,.99)'; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(3, -132); g.stroke();
      // lateen sail
      const sail = g.createLinearGradient(3, -130, 50, -6);
      sail.addColorStop(0, 'rgba(246,246,250,.95)');
      sail.addColorStop(0.55, 'rgba(226,230,240,.9)');
      sail.addColorStop(1, 'rgba(196,208,226,.88)');
      g.fillStyle = sail;
      g.beginPath();
      g.moveTo(3, -128);
      g.quadraticCurveTo(58, -84, 50, -8);
      g.quadraticCurveTo(14, -22, 3, -128);
      g.fill();
      g.strokeStyle = 'rgba(120,140,170,.5)'; g.lineWidth = 1.6; g.stroke();
      // lantern on deck
      const lg = g.createRadialGradient(-26, -12, 1, -26, -12, 26);
      lg.addColorStop(0, 'rgba(255,215,150,.9)');
      lg.addColorStop(1, 'rgba(255,170,90,0)');
      g.fillStyle = lg; g.beginPath(); g.arc(-26, -12, 26, 0, 7); g.fill();
      g.restore();
      // reflection
      const grd = g.createRadialGradient(bx, by + 6, 2, bx, by + 6, 90);
      grd.addColorStop(0, 'rgba(190,220,255,.12)');
      grd.addColorStop(1, 'rgba(190,220,255,0)');
      g.fillStyle = grd; g.beginPath(); g.ellipse(bx, by + 6, 90, 16, 0, 0, 7); g.fill();
    }
    // bank wall at the water's edge
    g.fillStyle = 'rgba(8,14,28,.99)';
    g.fillRect(0, h - 16, w, 16);
    g.fillStyle = 'rgba(200,230,255,.22)';
    g.fillRect(0, h - 16, w, 2);
  });
}

function cornicheNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    // low railing so the river stays visible
    g.fillStyle = '#060c1c';
    g.fillRect(0, h - 88, w, 4.5);
    g.fillRect(0, h - 58, w, 3);
    for (let x = 0; x < w; x += 52) {
      g.fillStyle = '#060c1c';
      g.fillRect(x, h - 94, 4.5, 94);
      g.fillStyle = 'rgba(190,225,255,.10)';
      g.fillRect(x + 1, h - 94, 1.4, 88);
    }
    // palms
    for (let px = 320; px < w; px += 720) {
      const ph = 168;
      const base = h - 6;
      g.strokeStyle = '#04070f'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(px, base); g.quadraticCurveTo(px - 9, base - ph * 0.6, px + 1, base - ph); g.stroke();
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * 0.4;
        g.beginPath();
        g.moveTo(px + 1, base - ph);
        g.quadraticCurveTo(
          px + 1 + Math.cos(a) * 34, base - ph + Math.sin(a) * 24 - 8,
          px + 1 + Math.cos(a) * 62, base - ph + Math.sin(a) * 34 + 10
        );
        g.lineWidth = 4.5; g.strokeStyle = '#04070f'; g.stroke();
      }
    }
    // lamps
    for (let lx = 560; lx < w; lx += 720) {
      g.strokeStyle = '#04070f'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(lx, h - 6); g.lineTo(lx, h - 250); g.stroke();
      const gx = lx, gy = h - 258;
      const grd = g.createRadialGradient(gx, gy, 2, gx, gy, 96);
      grd.addColorStop(0, 'rgba(214,238,255,.92)');
      grd.addColorStop(0.2, 'rgba(150,200,255,.5)');
      grd.addColorStop(1, 'rgba(120,180,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(gx, gy, 96, 0, 7); g.fill();
      g.fillStyle = '#f6fbff';
      g.beginPath(); g.ellipse(gx, gy, 11, 8, 0, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(190,220,255,.08)';
    g.fillRect(0, h - 8, w, 8);
  });
}
// ================================================================ desert
function desertFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(631);
    // pyramids
    const pyr = [];
    for (let x = 150; x < w; x += 700) {
      pyr.push({ x, base: h - 44, w: 260 + r() * 70, h: 196 + r() * 40 });
      pyr.push({ x: x + 250, base: h - 40, w: 170 + r() * 40, h: 128 + r() * 30 });
      pyr.push({ x: x + 420, base: h - 38, w: 104, h: 74 });
    }
    for (const p of pyr) {
      for (const xx of wrapX(p.x, p.w, w)) {
        g.fillStyle = bldGrad(g, p.base - p.h, p.h, 'rgba(24,14,30,.99)', 'rgba(14,9,20,1)');
        g.beginPath();
        g.moveTo(xx, p.base);
        g.lineTo(xx + p.w * 0.5, p.base - p.h);
        g.lineTo(xx + p.w, p.base);
        g.closePath(); g.fill();
        // lit face
        g.fillStyle = 'rgba(255,170,120,.2)';
        g.beginPath();
        g.moveTo(xx + p.w * 0.5, p.base - p.h);
        g.lineTo(xx + p.w, p.base);
        g.lineTo(xx + p.w * 0.58, p.base);
        g.closePath(); g.fill();
        // rim
        g.strokeStyle = 'rgba(255,195,145,.34)'; g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(xx + p.w * 0.5, p.base - p.h);
        g.lineTo(xx + p.w, p.base);
        g.stroke();
      }
    }
    // dune ridges in front of the pyramids
    const dune = (y0, amp, col, seed) => {
      const q = mulberry(seed);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, h);
      let y = y0;
      for (let x = 0; x <= w; x += 60) {
        y = y0 + Math.sin(x * 0.004 + q() * 0.6) * amp + Math.sin(x * 0.011) * amp * 0.4;
        g.lineTo(x, y);
      }
      g.lineTo(w, h); g.closePath(); g.fill();
    };
    dune(h - 104, 14, 'rgba(56,34,58,.98)', 11);
    dune(h - 58, 10, 'rgba(36,22,42,1)', 12);
    const hz = g.createLinearGradient(0, h - 240, 0, h);
    hz.addColorStop(0, 'rgba(140,80,120,0)');
    hz.addColorStop(0.6, 'rgba(170,90,110,.14)');
    hz.addColorStop(1, 'rgba(255,150,90,.26)');
    g.fillStyle = hz;
    g.fillRect(0, h - 240, w, 240);
  });
}

function desertMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(733);
    const dune = (y0, amp, col, seed, rim) => {
      const q = mulberry(seed);
      const pts = [];
      for (let x = 0; x <= w; x += 40) {
        pts.push([x, y0 + Math.sin(x * 0.0035 + q() * 0.8) * amp + Math.sin(x * 0.009 + 1.2) * amp * 0.45]);
      }
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, h);
      for (const p of pts) g.lineTo(p[0], p[1]);
      g.lineTo(w, h); g.closePath(); g.fill();
      if (rim) {
        g.strokeStyle = rim; g.lineWidth = 2.2;
        g.beginPath();
        for (let i = 0; i < pts.length; i++) i ? g.lineTo(pts[i][0], pts[i][1]) : g.moveTo(pts[i][0], pts[i][1]);
        g.stroke();
      }
    };
    dune(h - 168, 30, 'rgba(66,40,58,.98)', 21, 'rgba(255,180,130,.18)');
    dune(h - 108, 22, 'rgba(44,26,44,1)', 22, 'rgba(255,170,120,.14)');
    dune(h - 48, 14, 'rgba(28,17,30,1)', 23, 'rgba(255,170,120,.1)');
    // camel caravan
    for (let cx = 300; cx < w; cx += 1080) {
      const cy = h - 140;
      g.fillStyle = 'rgba(12,7,16,.98)';
      for (let i = 0; i < 4; i++) {
        const x = cx + i * 60, s = 0.95 + i * 0.05;
        g.save(); g.translate(x, cy); g.scale(s, s);
        g.beginPath(); g.ellipse(0, -24, 22, 12, 0, 0, 7); g.fill();
        g.beginPath(); g.ellipse(-2, -34, 11, 8, 0, 0, 7); g.fill();
        g.beginPath();
        g.moveTo(17, -28); g.quadraticCurveTo(26, -44, 33, -42);
        g.quadraticCurveTo(28, -33, 24, -24); g.closePath(); g.fill();
        g.fillRect(-15, -15, 4.5, 17); g.fillRect(9, -15, 4.5, 17);
        g.beginPath(); g.arc(34, -43, 4.4, 0, 7); g.fill();
        g.restore();
      }
      // camel driver
      g.fillStyle = 'rgba(12,7,16,.98)';
      const dx = cx - 42, dy = cy + 4;
      g.fillRect(dx - 3, dy - 26, 7, 26);
      g.beginPath(); g.arc(dx, dy - 32, 5.4, 0, 7); g.fill();
    }
    // oasis + campfire
    for (let px = 900; px < w; px += 1260) {
      for (let i = 0; i < 3; i++) {
        const x = px + i * 30, ph = 128 + i * 20, base = h - 44;
        g.strokeStyle = 'rgba(12,8,18,.98)'; g.lineWidth = 5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + 8, base - ph * 0.6, x + 3, base - ph); g.stroke();
        for (let k = 0; k < 7; k++) {
          const a = -Math.PI / 2 + (k - 3) * 0.44;
          g.beginPath();
          g.moveTo(x + 3, base - ph);
          g.quadraticCurveTo(x + 3 + Math.cos(a) * 28, base - ph + Math.sin(a) * 18 - 6, x + 3 + Math.cos(a) * 50, base - ph + Math.sin(a) * 26 + 10);
          g.lineWidth = 3.6; g.strokeStyle = 'rgba(12,8,18,.98)'; g.stroke();
        }
      }
      const fx = px + 110, fy = h - 30;
      const grd = g.createRadialGradient(fx, fy, 2, fx, fy, 110);
      grd.addColorStop(0, 'rgba(255,196,120,.6)');
      grd.addColorStop(0.4, 'rgba(255,140,60,.24)');
      grd.addColorStop(1, 'rgba(255,120,50,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(fx, fy, 110, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,235,180,.95)';
      g.beginPath(); g.moveTo(fx - 8, fy); g.quadraticCurveTo(fx, fy - 26, fx + 8, fy); g.closePath(); g.fill();
    }
  });
}

function desertNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    const r = mulberry(837);
    // rocks
    for (let rx = 240; rx < w; rx += 520) {
      const s = 0.9 + (rx % 5) * 0.14;
      g.fillStyle = 'rgba(14,9,18,.98)';
      g.beginPath();
      g.moveTo(rx - 44 * s, h - 4);
      g.quadraticCurveTo(rx - 28 * s, h - 50 * s, rx + 2 * s, h - 52 * s);
      g.quadraticCurveTo(rx + 34 * s, h - 44 * s, rx + 48 * s, h - 4);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,180,130,.12)';
      g.beginPath();
      g.moveTo(rx + 2 * s, h - 52 * s);
      g.quadraticCurveTo(rx + 34 * s, h - 44 * s, rx + 48 * s, h - 4);
      g.lineTo(rx + 6 * s, h - 4); g.closePath(); g.fill();
    }
    // dry shrubs
    for (let sx = 90; sx < w; sx += 300) {
      g.strokeStyle = 'rgba(12,8,16,.98)'; g.lineWidth = 2.8; g.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * 0.32 + r() * 0.1;
        g.beginPath();
        g.moveTo(sx, h - 4);
        g.quadraticCurveTo(sx + Math.cos(a) * 12, h - 26, sx + Math.cos(a) * 28, h - 36 - r() * 12);
        g.stroke();
      }
    }
    // dune ridge line with warm rim
    const q = mulberry(9);
    g.strokeStyle = 'rgba(255,190,140,.16)'; g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= w; x += 40) {
      const y = h - 12 + Math.sin(x * 0.006 + q() * 0.5) * 7;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  });
}

// ================================================================ grounds
function drawGroundStreet() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#141d3a');
    g.addColorStop(0.18, '#0a1128');
    g.addColorStop(1, '#04060f');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 110);
    r.addColorStop(0, 'rgba(255,150,80,.22)');
    r.addColorStop(1, 'rgba(255,150,80,0)');
    const walk = ctx.createLinearGradient(0, GROUND, 0, GROUND + 44);
    walk.addColorStop(0, 'rgba(255,205,160,.14)');
    walk.addColorStop(1, 'rgba(255,205,160,0)');
    P.ground = [g, r, walk];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 110);
  ctx.fillStyle = P.ground[2];
  ctx.fillRect(-40, GROUND, WW + 80, 44);
  ctx.fillStyle = 'rgba(255,215,170,.55)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  const seg = 96, gap = 78, total = seg + gap;
  const off = game.dist % total;
  ctx.fillStyle = 'rgba(255,235,205,.16)';
  for (let x = -off - total; x < WW + total; x += total) {
    roundRect(ctx, x, GROUND + 88, seg, 9, 4.5);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,235,205,.05)';
  const pw = 64, poff = (game.dist * 0.66) % pw;
  for (let x = -poff - pw; x < WW + pw; x += pw) ctx.fillRect(x, GROUND + 2, 1.5, 40);
  ctx.fillRect(-40, GROUND + 42, WW + 80, 1.5);
  ctx.fillStyle = 'rgba(255,170,90,.05)';
  for (let x = -((game.dist * 0.62) % 430) + 70; x < WW + 200; x += 430) {
    ctx.beginPath(); ctx.ellipse(x, GROUND + 60, 46, 16, 0, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 3; i++) {
    const px = ((i * 331 + 150 - game.dist * 0.45) % (WW + 420) + (WW + 420)) % (WW + 420) - 210;
    ctx.fillStyle = 'rgba(255,168,108,' + (0.05 + i * 0.012) + ')';
    ctx.beginPath(); ctx.ellipse(px, GROUND + 64 + i * 16, 56 - i * 9, 11 - i * 2, 0, 0, 7); ctx.fill();
  }
}

function drawGroundSouq() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#3b2a30');
    g.addColorStop(0.22, '#211520');
    g.addColorStop(1, '#0b070d');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 150);
    r.addColorStop(0, 'rgba(255,170,100,.3)');
    r.addColorStop(1, 'rgba(255,140,70,0)');
    P.ground = [g, r];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 150);
  // stone slabs
  const sw = 118, sh = 52;
  const ox = game.dist % sw;
  ctx.fillStyle = 'rgba(255,225,190,.07)';
  for (let i = 0; i < 5; i++) {
    const y = GROUND + 6 + i * sh;
    for (let x = -ox - sw; x < WW + sw; x += sw) ctx.fillRect(x + (i % 2 ? sw / 2 : 0), y, sw - 3, 2);
    ctx.fillRect(-40, y + sh - 2, WW + 80, 1.5);
  }
  // market mats
  const mats = ['rgba(160,60,60,.22)', 'rgba(60,110,120,.22)', 'rgba(150,110,50,.22)'];
  for (let i = 0; i < 3; i++) {
    const mx = ((i * 430 + 120 - game.dist * 0.55) % (WW + 520) + (WW + 520)) % (WW + 520) - 260;
    ctx.fillStyle = mats[i % 3];
    ctx.fillRect(mx, GROUND + 52 + i * 30, 168, 24);
    ctx.fillStyle = 'rgba(255,220,180,.1)';
    ctx.fillRect(mx, GROUND + 52 + i * 30, 168, 2.5);
  }
  ctx.fillStyle = 'rgba(255,210,160,.45)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  // lantern pools
  for (let i = 0; i < 4; i++) {
    const px = ((i * 421 + 210 - game.dist * 0.8) % (WW + 500) + (WW + 500)) % (WW + 500) - 250;
    const grd = ctx.createRadialGradient(px, GROUND + 46, 4, px, GROUND + 46, 130);
    grd.addColorStop(0, 'rgba(255,196,130,.18)');
    grd.addColorStop(1, 'rgba(255,170,100,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.ellipse(px, GROUND + 46, 130, 36, 0, 0, 7); ctx.fill();
  }
}

function drawGroundCorniche() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#243046');
    g.addColorStop(0.22, '#121b2c');
    g.addColorStop(1, '#05080f');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 130);
    r.addColorStop(0, 'rgba(180,215,255,.2)');
    r.addColorStop(1, 'rgba(150,200,255,0)');
    P.ground = [g, r];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 130);
  const sw = 150, sh = 58;
  const ox = game.dist % sw;
  ctx.fillStyle = 'rgba(215,232,255,.09)';
  for (let i = 0; i < 4; i++) {
    const y = GROUND + 8 + i * sh;
    for (let x = -ox - sw; x < WW + sw; x += sw) ctx.fillRect(x + (i % 2 ? sw / 2 : 0), y, sw - 4, 2);
    ctx.fillRect(-40, y + sh - 2, WW + 80, 1.4);
  }
  ctx.fillStyle = 'rgba(220,238,255,.5)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  for (let i = 0; i < 4; i++) {
    const px = ((i * 397 + 160 - game.dist * 0.7) % (WW + 460) + (WW + 460)) % (WW + 460) - 230;
    const grd = ctx.createRadialGradient(px, GROUND + 40, 4, px, GROUND + 40, 120);
    grd.addColorStop(0, 'rgba(180,215,255,.14)');
    grd.addColorStop(1, 'rgba(150,190,255,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.ellipse(px, GROUND + 40, 120, 32, 0, 0, 7); ctx.fill();
  }
}

function drawGroundDesert() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#4a3038');
    g.addColorStop(0.16, '#2e1c28');
    g.addColorStop(0.6, '#1a1018');
    g.addColorStop(1, '#0c070e');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 150);
    r.addColorStop(0, 'rgba(255,175,120,.26)');
    r.addColorStop(1, 'rgba(255,150,90,0)');
    P.ground = [g, r];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 150);
  // sand ripples
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 8; i++) {
    const y = GROUND + 14 + i * 26;
    const off = (game.dist * (0.35 + i * 0.05)) % 280;
    ctx.strokeStyle = 'rgba(255,205,170,' + (0.1 - i * 0.008).toFixed(3) + ')';
    ctx.beginPath();
    for (let x = -off - 280; x < WW + 280; x += 40) {
      const yy = y + Math.sin((x + i * 37) * 0.02) * 4;
      if (x === -off - 280) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,215,175,.45)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  // pebbles
  const r2 = mulberry(5);
  for (let i = 0; i < 46; i++) {
    const x = (r2() * WW + game.dist * 0.5) % (WW + 60) - 30;
    const y = GROUND + 20 + r2() * 180;
    ctx.fillStyle = 'rgba(255,205,170,' + (0.05 + r2() * 0.06).toFixed(2) + ')';
    ctx.beginPath(); ctx.ellipse(x, y, 2 + r2() * 4, 1.4 + r2() * 2, 0, 0, 7); ctx.fill();
  }
}
// ================================================================ environments
const ENVS = {
  street: {
    key: 'street', name: 'الشارع', where: 'شارع بالليل',
    sky: [[0, '#04081c'], [0.35, '#0b1338'], [0.62, '#2a2350'], [0.82, '#7c3a3f'], [1, '#d4703a']],
    sun: { x: 0.68, y: -26, r: 300, c1: 'rgba(255,196,120,.95)', c2: 'rgba(255,150,70,.55)', c3: 'rgba(255,110,60,.16)' },
    moon: { x: 0.52, y: 118, r: 46 },
    stars: 70, amb: { col: '255,178,96', n: 26, up: 26, side: 22 },
    obst: ['pothole', 'barrier', 'cone', 'crate', 'bin'], groundEnemy: 'cat', airEnemy: 'pigeon',
    ground: drawGroundStreet, far: streetFar, mid: streetMid, near: streetNear, music: 'street'
  },
  souq: {
    key: 'souq', name: 'السوق', where: 'سوق شعبي',
    sky: [[0, '#0a0716'], [0.34, '#1c1030'], [0.66, '#40203a'], [0.88, '#8a4326'], [1, '#c4642e']],
    sun: { x: 0.3, y: 40, r: 280, c1: 'rgba(255,170,90,.6)', c2: 'rgba(255,140,70,.35)', c3: 'rgba(255,110,50,.1)' },
    moon: { x: 0.72, y: 96, r: 34 },
    stars: 34, amb: { col: '255,196,120', n: 34, up: 34, side: 16 },
    obst: ['sack', 'basket', 'roll', 'jar', 'stack'], groundEnemy: 'cat', airEnemy: 'pigeon',
    ground: drawGroundSouq, far: souqFar, mid: souqMid, near: souqNear, music: 'souq'
  },
  corniche: {
    key: 'corniche', name: 'الكورنيش', where: 'كورنيش النيل',
    sky: [[0, '#020616'], [0.36, '#061027'], [0.66, '#0e2a4e'], [0.86, '#1e4a72'], [1, '#3d7396']],
    sun: null,
    moon: { x: 0.52, y: 108, r: 62 },
    stars: 90, amb: { col: '200,225,255', n: 22, up: 12, side: 30 },
    obst: ['netpile', 'bench', 'railing', 'icebox', 'bollard'], groundEnemy: 'cat', airEnemy: 'gull',
    ground: drawGroundCorniche, far: cornicheFar, mid: cornicheMid, near: cornicheNear, music: 'corniche'
  },
  desert: {
    key: 'desert', name: 'الصحرا', where: 'صحرا بالليل',
    sky: [[0, '#04040e'], [0.32, '#0c1030'], [0.62, '#2a1e42'], [0.84, '#5e3040'], [1, '#8c4a34']],
    sun: null,
    moon: { x: 0.62, y: 130, r: 74 },
    stars: 130, amb: { col: '255,200,150', n: 18, up: 18, side: 46 },
    obst: ['dune', 'thorn', 'log', 'rock', 'cactus', 'deadpalm'], groundEnemy: 'scorpion', airEnemy: 'vulture',
    ground: drawGroundDesert, far: desertFar, mid: desertMid, near: desertNear, music: 'desert'
  }
};
const ENV_ORDER = ['street', 'souq', 'corniche', 'desert'];

function env() { return ENVS[game.env] || ENVS.street; }

function layersFor(k) {
  if (!LAY[k]) {
    const e = ENVS[k] || ENVS.street;
    LAY[k] = { far: e.far(), mid: e.mid(), near: e.near() };
  }
  return LAY[k];
}
function buildLayers() { layersFor(game ? game.env : 'street'); }

// ---------------------------------------------------------------- sky
const moonCv = (() => {
  const c = document.createElement('canvas');
  c.width = 220; c.height = 220;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(240,246,255,.97)';
  g.beginPath(); g.arc(110, 110, 92, 0, 7); g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.arc(148, 84, 84, 0, 7); g.fill();
  return c;
})();

const stars = (() => {
  const r = mulberry(99), a = [];
  for (let i = 0; i < 150; i++) a.push({ x: r(), y: r() * 0.58, s: 0.6 + r() * 1.7, p: r() * 6.28 });
  return a;
})();

function drawSky() {
  const e = env();
  const k = 'sky_' + e.key;
  if (!P[k]) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND + 40);
    for (const s of e.sky) g.addColorStop(s[0], s[1]);
    P[k] = g;
  }
  ctx.fillStyle = P[k];
  ctx.fillRect(-40, -40, WW + 80, GROUND + 60);

  if (e.sun) {
    const sx = WW * e.sun.x, sy = GROUND + e.sun.y;
    const kk = 'sun_' + e.key;
    if (!P[kk]) {
      const rg = ctx.createRadialGradient(sx, sy, 4, sx, sy, e.sun.r);
      rg.addColorStop(0, e.sun.c1);
      rg.addColorStop(0.18, e.sun.c2);
      rg.addColorStop(0.6, e.sun.c3);
      rg.addColorStop(1, 'rgba(255,110,60,0)');
      P[kk] = rg;
    }
    ctx.fillStyle = P[kk];
    ctx.beginPath(); ctx.arc(sx, sy, e.sun.r, 0, 7); ctx.fill();
  }

  if (e.moon) {
    const mx = WW * e.moon.x, my = e.moon.y, r = e.moon.r;
    ctx.save();
    ctx.shadowColor = 'rgba(190,210,255,.45)'; ctx.shadowBlur = 26;
    ctx.drawImage(moonCv, mx - r, my - r, r * 2, r * 2);
    ctx.restore();
  }

  for (let i = 0; i < e.stars; i++) {
    const s = stars[i];
    const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(game.t * 1.7 + s.p));
    ctx.fillStyle = 'rgba(255,255,255,' + a * 0.8 + ')';
    ctx.fillRect(s.x * WW, s.y * GROUND, s.s, s.s);
  }

  const amb = e.amb;
  for (let i = 0; i < amb.n; i++) {
    const sp = 0.25 + (i % 7) * 0.06;
    const x = ((i * 137.7 + game.t * amb.side * sp + game.dist * 0.06) % (WW + 80)) - 40;
    const y = GROUND - ((game.t * amb.up * sp + i * 61) % (GROUND * 0.92));
    const a = 0.22 + 0.4 * (0.5 + 0.5 * Math.sin(game.t * 2 + i));
    ctx.fillStyle = 'rgba(' + amb.col + ',' + a + ')';
    ctx.beginPath(); ctx.arc(x, y, 1.6 + (i % 3) * 0.9, 0, 7); ctx.fill();
  }
}

function tileDraw(cv2, offset, bottomY, alpha) {
  const h = cv2.height / 2, w = cv2.width / 2;
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  let x = -offset;
  while (x < WW + 40) {
    ctx.drawImage(cv2, x, bottomY - h, w, h);
    x += w;
  }
  ctx.globalAlpha = 1;
}

function drawForeground() {
  const off = (game.dist * 1.3) % 240;
  ctx.fillStyle = '#01030a';
  ctx.fillRect(-40, VH - 26, WW + 80, 60);
  for (let x = -off - 240; x < WW + 240; x += 240) {
    ctx.beginPath();
    ctx.ellipse(x, VH - 18, 96, 40, 0, 0, 7);
    ctx.ellipse(x + 118, VH - 12, 74, 30, 0, 0, 7);
    ctx.fill();
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
// ---------------------------------------------------------------- state
const S = { menu: 'menu', play: 'play', pause: 'pause', over: 'over', up: 'levelup' };
let state = S.menu;

const LEVELS = [
  { env: 'street', goal: 550, speedMax: 780, enemies: 0.16 },
  { env: 'souq', goal: 700, speedMax: 860, enemies: 0.28 },
  { env: 'corniche', goal: 850, speedMax: 940, enemies: 0.38 },
  { env: 'desert', goal: 1000, speedMax: 1010, enemies: 0.46 }
];

function levelCfg(n) {
  const base = LEVELS[(n - 1) % LEVELS.length];
  const cycle = Math.floor((n - 1) / LEVELS.length);
  return {
    env: base.env,
    goal: base.goal + cycle * 140,
    speedMax: Math.min(1180, base.speedMax + cycle * 70),
    enemies: Math.min(0.8, base.enemies + cycle * 0.06)
  };
}

const game = {
  t: 0, dist: 0, levelDist: 0, speed: SPEED0, score: 0, coins: 0, gems: 0, bonus: 0, lives: 3,
  y: 0, vy: 0, onGround: true, jumps: 0, coyote: 0, buffer: 0,
  runPhase: 0, squash: 0, invuln: 0, shake: 0,
  obstacles: [], pickups: [], enemies: [], parts: [], pops: [],
  nextSpawn: 900,
  best: +(localStorage.getItem('zizoRunBest') || 0),
  bestLevel: +(localStorage.getItem('zizoRunLevel') || 1),
  newBest: false,
  level: 1, cfg: levelCfg(1), goalDist: 5500, levelStart: 0, hits: 0, stars: 0, levelDone: 0,
  env: 'street', shield: 0, magnet: 0, boostT: 0, maxHearts: 3,
  menuScroll: 0, dead: false,
  px: 0, steer: 0, armor: 0, carUsed: false
};

function setEnvKey(k) {
  if (!ENVS[k]) k = 'street';
  if (game.env === k && LAY[k]) return;
  game.env = k;
  clearPaints();
  layersFor(k);
  Music.setEnv(ENVS[k].music);
}

function resetRun() {
  game.t = 0; game.dist = 0; game.levelDist = 0; game.speed = SPEED0;
  game.score = 0; game.coins = 0; game.gems = 0; game.bonus = 0; game.lives = 3;
  game.y = 0; game.vy = 0; game.onGround = true; game.jumps = 0; game.coyote = 0; game.buffer = 0;
  game.runPhase = 0; game.squash = 0; game.invuln = 0; game.shake = 0;
  game.obstacles = []; game.pickups = []; game.enemies = []; game.parts = []; game.pops = [];
  game.nextSpawn = 820; game.newBest = false; game.dead = false;
  game.level = 1; game.cfg = levelCfg(1);
  game.goalDist = game.cfg.goal * METER; game.levelStart = 0;
  game.hits = 0; game.stars = 0; game.shield = 0; game.magnet = 0;
  game.boostT = 0; game.maxHearts = 3;
  game.px = 0; game.steer = 0; game.armor = veh().armor; game.carUsed = veh().armor > 0;
  applyPerks();
  setEnvKey(game.cfg.env);
  renderHearts();
  paintLevel();
}

// ---------------------------------------------------------------- hearts
const HEART = '<svg viewBox="0 0 24 24"><path fill="#ff5d6c" d="M12 21s-7.5-4.6-9.3-9A5.6 5.6 0 0 1 12 5.6 5.6 5.6 0 0 1 21.3 12C19.5 16.4 12 21 12 21z"/><path fill="rgba(255,255,255,.35)" d="M8.4 8.1a2.6 2.6 0 0 1 2.3-1.2 2.6 2.6 0 0 0-2.6 2.4z"/></svg>';
function renderHearts() {
  const n = Math.max(3, game.maxHearts || 3, game.lives);
  elHearts.innerHTML = HEART.repeat(n);
  [...elHearts.children].forEach((el, i) => { if (i >= game.lives) el.classList.add('gone'); });
}

function paintLevel() {
  elLvlLabel.textContent = 'المستوى ' + game.level;
  elLvlGoal.textContent = game.cfg.goal + ' م';
  elLvlFill.style.width = '0%';
}

// ---------------------------------------------------------------- spawning
const ENEMY = {
  cat: { w: 80, h: 58, y: 0, speed: 120, air: false },
  scorpion: { w: 70, h: 42, y: 0, speed: 95, air: false },
  pigeon: { w: 70, h: 44, y: 106, speed: 45, air: true },
  gull: { w: 78, h: 46, y: 116, speed: 65, air: true },
  vulture: { w: 88, h: 50, y: 124, speed: 78, air: true }
};

const OBST = {
  // street
  pothole: { w: 120, h: 26 }, barrier: { w: 124, h: 58 }, cone: { w: 52, h: 66 },
  crate: { w: 76, h: 84 }, bin: { w: 64, h: 104 },
  // souq
  sack: { w: 108, h: 48 }, basket: { w: 88, h: 64 }, roll: { w: 96, h: 72 },
  jar: { w: 58, h: 98 }, stack: { w: 84, h: 122 },
  // corniche
  netpile: { w: 100, h: 42 }, bench: { w: 116, h: 62 }, railing: { w: 124, h: 76 },
  icebox: { w: 86, h: 80 }, bollard: { w: 46, h: 92 },
  // desert
  dune: { w: 136, h: 40 }, thorn: { w: 84, h: 50 }, log: { w: 104, h: 54 },
  rock: { w: 96, h: 58 }, cactus: { w: 52, h: 112 }, deadpalm: { w: 54, h: 124 }
};

// a shuffled bag so every obstacle of a place shows up before any repeats
let kindBag = [], kindBagEnv = '';
function pickKind(list) {
  if (kindBagEnv !== game.env || !kindBag.length) {
    kindBag = list.slice();
    for (let i = kindBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = kindBag[i]; kindBag[i] = kindBag[j]; kindBag[j] = t;
    }
    kindBagEnv = game.env;
  }
  return kindBag.pop();
}

function addObstacle(wx, kind) {
  const d = OBST[kind] || OBST.crate;
  game.obstacles.push({ wx, w: d.w, h: d.h, kind, hit: false });
}
function addCoin(wx, y) { game.pickups.push({ wx, y, kind: 'coin', taken: false, phase: Math.random() * 6.28 }); }
function addPickup(wx, y, kind) { game.pickups.push({ wx, y, kind, taken: false, phase: Math.random() * 6.28 }); }
function addCoinArc(wx, count, baseY, span) {
  for (let i = 0; i < count; i++) {
    const p = count === 1 ? 0.5 : i / (count - 1);
    addCoin(wx + i * span, baseY - Math.sin(p * Math.PI) * 105);
  }
}
function addEnemy(wx, kind) {
  const d = ENEMY[kind] || ENEMY.cat;
  game.enemies.push({
    wx, kind, w: d.w, h: d.h,
    y: d.y + (d.air ? rnd(-24, 34) : 0),
    vx: d.speed, dead: false, phase: Math.random() * 6.28, air: d.air
  });
}

function spawnPattern() {
  const cfg = game.cfg;
  const e = env();
  const d = Math.min(1, Math.max(0, (game.speed - SPEED0) / Math.max(1, cfg.speedMax - SPEED0)));
  const base = game.dist + WW + 140;
  const gap = () => game.speed * rnd(1.15, 1.72 - d * 0.28);
  const list = e.obst;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const maxH = Math.max.apply(null, list.map((k) => OBST[k].h));
  const sorted = list.slice().sort((a, b) => OBST[b].h - OBST[a].h);
  const tallK = () => pick(sorted.slice(0, Math.min(3, sorted.length)));
  const lowK = () => {
    const c = list.filter((k) => OBST[k].h <= maxH * 0.62);
    return pick(c.length ? c : list);
  };
  const wideLowK = () => {
    const c = list.filter((k) => OBST[k].h <= maxH * 0.5);
    return pick(c.length ? c : list);
  };

  if (Math.random() < cfg.enemies) {
    addEnemy(base, Math.random() < 0.64 ? e.groundEnemy : e.airEnemy);
    if (Math.random() < 0.45) addCoinArc(base - 30, 4, 158, 44);
    game.nextSpawn = base + gap();
    return;
  }
  const r = Math.random();
  if (r < 0.30) {
    // one obstacle, any kind from this place
    addObstacle(base, pickKind(list));
    if (Math.random() < 0.55) addCoinArc(base - 30, 4, 132, 42);
    game.nextSpawn = base + gap();
  } else if (r < 0.44) {
    // a tall one: jump early
    addObstacle(base, tallK());
    if (Math.random() < 0.5) addCoinArc(base - 34, 3, 172, 38);
    game.nextSpawn = base + gap() * 1.06;
  } else if (r < 0.54) {
    // a low, wide one: a long jump
    addObstacle(base, wideLowK());
    game.nextSpawn = base + gap();
  } else if (r < 0.66) {
    // two of the same, close together
    const k = lowK();
    addObstacle(base, k);
    addObstacle(base + 102, k);
    game.nextSpawn = base + 102 + gap();
  } else if (r < 0.78) {
    // low then tall: two different jumps
    addObstacle(base, lowK());
    addObstacle(base + 128, tallK());
    if (Math.random() < 0.6) addCoinArc(base + 50, 5, 176, 44);
    game.nextSpawn = base + 128 + gap();
  } else if (r < 0.86 && d > 0.22) {
    // three in a row, mixed
    addObstacle(base, lowK());
    addObstacle(base + 110, tallK());
    addObstacle(base + 220, lowK());
    game.nextSpawn = base + 220 + gap();
  } else if (r < 0.94) {
    const n = 4 + Math.floor(Math.random() * 4);
    if (Math.random() < 0.5) addCoinArc(base, n, 210, 56);
    else for (let i = 0; i < n; i++) addCoin(base + i * 56, 62);
    if (Math.random() < 0.4) addPickup(base + n * 56 * 0.5, 128, 'gem');
    game.nextSpawn = base + n * 56 + game.speed * rnd(0.7, 1.1);
  } else {
    const kinds2 = ['gem', 'gem', 'heart', 'shield', 'magnet'];
    addPickup(base, 120, kinds2[Math.floor(Math.random() * kinds2.length)]);
    addCoinArc(base + 96, 3, 132, 46);
    game.nextSpawn = base + 210 + gap() * 0.8;
  }
}

// ---------------------------------------------------------------- particles
function puff(x, y, n, opt) {
  opt = opt || {};
  for (let i = 0; i < n; i++) {
    game.parts.push({
      x, y,
      vx: rnd(-1, 1) * (opt.spread || 90) - (opt.push || 0),
      vy: rnd(-1, 0.2) * (opt.up || 120),
      life: rnd(0.35, 0.8), age: 0,
      size: rnd(2.5, 6.5) * (opt.size || 1),
      col: opt.col || 'rgba(220,200,180,',
      grav: opt.grav === undefined ? 260 : opt.grav
    });
  }
}
function popText(x, y, txt, col) {
  game.pops.push({ x, y, txt, age: 0, life: 0.75, col: col || '#ffd98a' });
}

// ---------------------------------------------------------------- input
function jumpPress() {
  if (state === S.menu) { startRun(); return; }
  if (state !== S.play) return;
  game.buffer = 0.14;
}
function jumpRelease() {}

function doJump() {
  const VV = veh();
  const pw = (1 + 0.08 * (wallet.jump || 0) + (game.boostT > 0 ? 0.24 : 0)) * VV.jump;
  const px = charX + (game.px || 0);
  const canGround = game.onGround || game.coyote > 0;
  if (canGround) {
    game.vy = -JUMP_V * pw; game.onGround = false; game.coyote = 0; game.jumps = 1;
    game.squash = -0.12; AudioKit.jump();
    puff(px - 14, GROUND - 4, 5, { col: 'rgba(255,200,150,', up: 90, spread: 70 });
  } else if (game.jumps < 2 && VV.dbl) {
    game.vy = -JUMP2_V * pw; game.jumps = 2; AudioKit.jump2();
    game.squash = -0.14;
    puff(px, GROUND - game.y - 40, 7, { col: 'rgba(255,180,120,', up: 130, spread: 120, grav: 120 });
  }
}
// ---------------------------------------------------------------- autopilot (used for capture + demo)
let autoPlay = false;
function autoDrive() {
  if (state !== S.play) return;
  const lead = game.speed * 0.235;
  const airborne = !game.onGround;
  let near = 0;
  const scan = (sx, l) => { if (sx > charX - 16 && sx < charX + l) near = 1; };
  for (const o of game.obstacles) {
    if (o.hit) continue;
    scan(charX + (o.wx - game.dist), airborne ? lead * 0.5 : lead);
  }
  for (const e of game.enemies) {
    if (e.dead) continue;
    scan(charX + (e.wx - game.dist), airborne ? lead * 0.5 : lead * (e.air ? 1.22 : 1));
  }
  if (!near) return;
  if (!airborne) { game.buffer = 0.12; return; }
  if (game.jumps < 2 && game.vy > 60 && Math.random() < 0.2) game.buffer = 0.12;
}

// ---------------------------------------------------------------- update
let hudT = 0;

function update(dt) {
  game.t += dt;
  Music.tick();

  if (state === S.menu) {
    game.menuScroll += dt * 150;
    game.runPhase += dt * 9;
    return;
  }
  if (state !== S.play) return;

  if (autoPlay) autoDrive();

  const cfg = game.cfg;
  const VV = veh();
  game.speed = Math.min(cfg.speedMax * VV.spd, game.speed + SPEED_ACC * VV.spd * dt);
  const v = game.speed;
  game.dist += v * dt;
  game.levelDist = game.dist - game.levelStart;

  // vertical physics
  if (!game.onGround) {
    game.vy += GRAV * VV.grav * dt;
    game.y -= game.vy * dt;
    if (game.y <= 0) {
      game.y = 0; game.onGround = true; game.jumps = 0;
      if (game.vy > 500) {
        game.squash = Math.min(0.22, game.vy / 5200);
        puff(charX - 8, GROUND - 2, 8, { col: 'rgba(230,215,195,', up: 100, spread: 150, size: 1.1 });
        if (game.vy > 900) game.shake = Math.max(game.shake, 3);
      }
      game.vy = 0;
    }
  } else {
    game.coyote = 0.09;
    game.runPhase += dt * (8 + v / 120);
  }
  game.coyote = Math.max(0, game.coyote - dt);
  game.buffer = Math.max(0, game.buffer - dt);
  if (game.buffer > 0 && (game.onGround || game.coyote > 0 || game.jumps < 2)) { doJump(); game.buffer = 0; }

  // sideways lean, machine mode only: hold to ride across, release to drift back
  const reach = VV.reach || 0;
  if (reach > 0) {
    const tgt = game.steer ? game.steer * reach : 0;
    const step = (VV.steer || 0) * dt * (game.steer ? 1 : 0.5);
    if (game.px < tgt) game.px = Math.min(tgt, game.px + step);
    else if (game.px > tgt) game.px = Math.max(tgt, game.px - step);
  } else {
    game.px = 0;
  }
  const PX = charX + game.px;

  game.squash *= Math.pow(0.0015, dt);
  game.invuln = Math.max(0, game.invuln - dt);
  game.shield = Math.max(0, game.shield - dt);
  game.boostT = Math.max(0, game.boostT - dt);
  walletFlush(dt);
  game.magnet = Math.max(0, game.magnet - dt);
  game.shake *= Math.pow(0.002, dt);

  // dust while running
  if (game.onGround && Math.random() < dt * (mounted() ? 34 : 26)) {
    const m = mounted();
    puff(PX - 18, GROUND - 3, 1, {
      col: m ? (VV.id === 'car' ? 'rgba(190,190,205,' : 'rgba(240,214,180,') : 'rgba(220,200,180,',
      up: m ? 26 : 45, spread: m ? 62 : 45, size: m ? 0.9 : 0.75, grav: 60
    });
  }

  // spawn (stop a little before the gate so the finish is clean)
  const nearGoal = game.levelDist > game.goalDist - 620;
  if (!nearGoal) {
    while (game.nextSpawn < game.dist + WW + 220) spawnPattern();
  }

  // obstacles
  const cTop = GROUND - game.y - CHAR_H * 0.93;
  const cBot = GROUND - game.y - 6;
  const cL = PX - 40, cR = PX + 40;
  for (let i = game.obstacles.length - 1; i >= 0; i--) {
    const o = game.obstacles[i];
    const sx = charX + (o.wx - game.dist);
    if (sx < -260) { game.obstacles.splice(i, 1); continue; }
    if (o.hit) continue;
    const oL = sx - o.w / 2 + 7, oR = sx + o.w / 2 - 7;
    const oT = GROUND - o.h, oB = GROUND;
    if (cR > oL && cL < oR && cBot > oT && cTop < oB) {
      if (game.shield > 0) {
        o.hit = true;
        game.shield = 0;
        game.shake = 10;
        AudioKit.power();
        puff(sx, GROUND - o.h / 2, 14, { col: 'rgba(150,220,255,', up: 240, spread: 220, size: 1.1, grav: 480 });
        popText(sx, GROUND - o.h - 20, 'الدرع اتكسر', '#a8e4ff');
        continue;
      }
      if (game.invuln > 0) continue;
      o.hit = true;
      if (game.armor > 0) {
        // the car eats the hit instead of a heart
        game.armor--;
        game.shake = 12;
        game.speed = Math.max(SPEED0, game.speed * 0.86);
        AudioKit.hit();
        puff(sx, GROUND - o.h / 2, 13, { col: 'rgba(255,220,140,', up: 230, spread: 210, size: 1.05, grav: 500 });
        popText(sx, GROUND - o.h - 18, 'خبطة اتستحملت', '#ffd98a');
        if (navigator.vibrate) navigator.vibrate(35);
        continue;
      }
      game.lives -= VV.dmg;
      game.hits++;
      renderHearts();
      game.invuln = 1.5;
      game.shake = 16;
      game.speed = Math.max(SPEED0, game.speed * 0.7);
      AudioKit.hit();
      puff(sx, GROUND - o.h / 2, 16, { col: 'rgba(255,150,90,', up: 260, spread: 240, size: 1.15, grav: 520 });
      if (navigator.vibrate) navigator.vibrate(60);
      if (game.lives <= 0) { endRun(); return; }
    }
  }

  // enemies
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];
    e.wx -= e.vx * dt;
    e.phase += dt * (e.air ? 6 : 9);
    const sx = charX + (e.wx - game.dist);
    if (sx < -200 || e.dead) { if (e.dead || sx < -200) game.enemies.splice(i, 1); continue; }
    const eT = GROUND - e.y - e.h, eB = GROUND - e.y;
    const eL = sx - e.w / 2 + 10, eR = sx + e.w / 2 - 10;
    if (cR > eL && cL < eR && cBot > eT + 6 && cTop < eB) {
      const feet = GROUND - game.y;
      if (game.vy > 100 && feet < eT + e.h * 0.7) {
        // stomp
        e.dead = true;
        game.vy = -820;
        game.jumps = 1;
        game.bonus += 40;
        AudioKit.stomp();
        puff(sx, eT + e.h * 0.4, 12, { col: 'rgba(255,190,140,', up: 200, spread: 200, size: 1, grav: 420 });
        popText(sx, eT - 14, '+40', '#ffd98a');
        game.shake = Math.max(game.shake, 6);
        game.enemies.splice(i, 1);
        continue;
      }
      if (game.invuln > 0) continue;
      if (game.shield > 0) {
        game.shield = 0;
        AudioKit.power();
        puff(sx, eT + e.h / 2, 12, { col: 'rgba(150,220,255,', up: 220, spread: 200, size: 1.1, grav: 460 });
        popText(sx, eT - 20, 'الدرع اتكسر', '#a8e4ff');
        game.enemies.splice(i, 1);
        continue;
      }
      if (game.armor > 0) {
        game.armor--;
        game.shake = 12;
        game.speed = Math.max(SPEED0, game.speed * 0.88);
        AudioKit.hit();
        puff(sx, eT + e.h / 2, 12, { col: 'rgba(255,220,140,', up: 220, spread: 200, size: 1.05, grav: 480 });
        popText(sx, eT - 20, 'خبطة اتستحملت', '#ffd98a');
        game.enemies.splice(i, 1);
        if (navigator.vibrate) navigator.vibrate(35);
        continue;
      }
      game.lives -= VV.dmg;
      game.hits++;
      renderHearts();
      game.invuln = 1.5;
      game.shake = 16;
      game.speed = Math.max(SPEED0, game.speed * 0.72);
      AudioKit.hit();
      puff(sx, eT + e.h / 2, 14, { col: 'rgba(255,150,90,', up: 240, spread: 220, size: 1.1, grav: 500 });
      game.enemies.splice(i, 1);
      if (navigator.vibrate) navigator.vibrate(60);
      if (game.lives <= 0) { endRun(); return; }
    }
  }

  // pickups
  const magnetOn = game.magnet > 0;
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const p = game.pickups[i];
    let sx = charX + (p.wx - game.dist);
    if (sx < -120) { game.pickups.splice(i, 1); continue; }
    p.phase += dt * 5;
    if (magnetOn && p.kind === 'coin' && sx > PX + 20 && sx < PX + 330) {
      p.wx -= 520 * dt;
      p.y += ((GROUND - game.y - CHAR_H * 0.5) - (GROUND - p.y)) * dt * 2.6;
      sx = charX + (p.wx - game.dist);
    }
    const py = GROUND - p.y;
    const dx = sx - PX, dy = py - (GROUND - game.y - CHAR_H * 0.52);
    const rad = (p.kind === 'coin' ? COIN_R + 46 : 52);
    if (!p.taken && dx * dx + dy * dy < rad * rad) {
      p.taken = true;
      game.pickups.splice(i, 1);
      if (p.kind === 'coin') {
        game.coins++;
        wallet.coins += 1; walletDirty = true;
        AudioKit.coin();
        puff(sx, py, 5, { col: 'rgba(255,215,130,', up: 140, spread: 110, size: 0.9, grav: 80 });
        popText(sx + 6, py - 34, '+10');
      } else if (p.kind === 'gem') {
        game.gems++;
        wallet.gems += 1; walletDirty = true;
        game.bonus += 40;
        AudioKit.gem();
        puff(sx, py, 10, { col: 'rgba(140,220,255,', up: 190, spread: 160, size: 1, grav: 120 });
        popText(sx + 6, py - 34, '+50', '#a8e4ff');
      } else if (p.kind === 'heart') {
        if (game.lives < Math.max(5, game.maxHearts || 3)) game.lives++;
        renderHearts();
        AudioKit.heart();
        popText(sx, py - 30, 'قلب +', '#ff8fa0');
      } else if (p.kind === 'shield') {
        game.shield = 8;
        AudioKit.power();
        popText(sx, py - 30, 'درع', '#a8e4ff');
      } else if (p.kind === 'magnet') {
        game.magnet = 8;
        AudioKit.power();
        popText(sx, py - 30, 'مغناطيس', '#ffd98a');
      }
    }
  }

  // particles
  for (let i = game.parts.length - 1; i >= 0; i--) {
    const p = game.parts[i];
    p.age += dt;
    if (p.age > p.life) { game.parts.splice(i, 1); continue; }
    p.x += (p.vx - game.speed * 0.18) * dt;
    p.y += p.vy * dt;
    p.vy += p.grav * dt;
  }
  for (let i = game.pops.length - 1; i >= 0; i--) {
    const p = game.pops[i];
    p.age += dt; p.y -= 42 * dt;
    if (p.age > p.life) game.pops.splice(i, 1);
  }

  // score + hud
  game.score = Math.floor(game.dist / METER) + game.coins * 10 + game.gems * 40 + game.bonus;
  const sc = String(game.score);
  if (elScore.textContent !== sc) elScore.textContent = sc;
  const cc = String(game.coins);
  if (elCoins.textContent !== cc) elCoins.textContent = cc;
  const gc = String(game.gems);
  if (elGems.textContent !== gc) elGems.textContent = gc;
  const pct = Math.min(100, (game.levelDist / game.goalDist) * 100);
  elLvlFill.style.width = pct.toFixed(1) + '%';

  hudT += dt;
  if (hudT > 0.2) { hudT = 0; paintPowers(); }

  if (game.levelDist >= game.goalDist) completeLevel();
}

function paintPowers() {
  if (!elPowers) return;
  const parts = [];
  if (game.armor > 0) parts.push('<span class="pill gold">بودي <b>' + game.armor + '</b></span>');
  if (game.shield > 0) parts.push('<span class="pill blue">درع <b>' + Math.ceil(game.shield) + '</b></span>');
  if (game.magnet > 0) parts.push('<span class="pill gold">مغناطيس <b>' + Math.ceil(game.magnet) + '</b></span>');
  if (game.boostT > 0) parts.push('<span class="pill gold">نطة <b>' + Math.ceil(game.boostT) + '</b></span>');
  const html = parts.join('');
  if (elPowers.innerHTML !== html) elPowers.innerHTML = html;
}

// ---------------------------------------------------------------- level flow
function completeLevel() {
  if (state !== S.play) return;
  state = S.up;
  const stars = Math.max(1, 3 - game.hits);
  game.stars = stars;
  game.bonus += stars * 50;
  game.coins += 25;
  wallet.coins += 25; walletDirty = true;
  game.levelDone = game.level;
  const before = game.lives;
  game.lives = Math.min(Math.max(5, game.maxHearts || 3), game.lives + 1);
  renderHearts();
  const nextLevelNo = game.level + 1;
  if (nextLevelNo > game.bestLevel) {
    game.bestLevel = nextLevelNo;
    localStorage.setItem('zizoRunLevel', String(game.bestLevel));
  }
  const nx = levelCfg(nextLevelNo);
  $('lvNum').textContent = String(game.levelDone);
  $('lvStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('lvCoins').textContent = String(game.coins);
  $('lvScore').textContent = String(game.score);
  if (game.score > game.best) { game.best = game.score; localStorage.setItem('zizoRunBest', String(game.best)); }
  $('lvNext').textContent = 'المستوى الجاي: ' + ENVS[nx.env].name;
  $('lvReward').textContent = game.lives > before ? 'كسبت قلب زيادة ❤️' : 'قلوبك مليانة ❤️';
  $('lvPlace').textContent = ENVS[game.env].name;
  hud.classList.remove('on');
  show(upEl, true);
  AudioKit.levelup();
  if (navigator.vibrate) navigator.vibrate([30, 50, 30]);
}

function nextLevel() {
  game.level++;
  game.levelStart = game.dist;
  game.levelDist = 0;
  game.cfg = levelCfg(game.level);
  game.goalDist = game.cfg.goal * METER;
  game.hits = 0;
  game.speed = Math.max(SPEED0, game.cfg.speedMax * 0.6);
  game.obstacles = []; game.pickups = []; game.enemies = [];
  game.nextSpawn = game.dist + WW + 240;
  setEnvKey(game.cfg.env);
  state = S.play;
  show(upEl, false);
  hud.classList.add('on');
  paintLevel();
  paintPowers();
  Music.start(ENVS[game.cfg.env].music);
  AudioKit.start();
  try { history.pushState({ zr: 'play' }, ''); } catch (e) {}
  last = performance.now();
}
// ---------------------------------------------------------------- pickup art
const coinCv = (() => {
  const S2 = 160, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.24;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.3);
  halo.addColorStop(0, 'rgba(255,196,90,.5)');
  halo.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.3, 0, 7); g.fill();
  const disc = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  disc.addColorStop(0, '#fff0bb');
  disc.addColorStop(0.42, '#ffc94e');
  disc.addColorStop(1, '#cf7a10');
  g.fillStyle = disc; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  g.strokeStyle = 'rgba(120,64,6,.45)'; g.lineWidth = 3;
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  g.fillStyle = 'rgba(255,248,214,.92)';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? R * 0.2 : R * 0.46;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    i ? g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  return c;
})();

const gemCv = (() => {
  const S2 = 160, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.3;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.2);
  halo.addColorStop(0, 'rgba(120,220,255,.55)');
  halo.addColorStop(1, 'rgba(90,190,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.2, 0, 7); g.fill();
  const grd = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  grd.addColorStop(0, '#e8fbff');
  grd.addColorStop(0.45, '#63c8ff');
  grd.addColorStop(1, '#1b6fd6');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(cx, cy - R);
  g.lineTo(cx + R * 0.78, cy - R * 0.24);
  g.lineTo(cx, cy + R);
  g.lineTo(cx - R * 0.78, cy - R * 0.24);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(cx - R * 0.78, cy - R * 0.24); g.lineTo(cx + R * 0.78, cy - R * 0.24);
  g.moveTo(cx, cy - R); g.lineTo(cx, cy + R);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.75)';
  g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx - R * 0.78, cy - R * 0.24); g.lineTo(cx - R * 0.2, cy - R * 0.2); g.closePath(); g.fill();
  return c;
})();

const heartCv = (() => {
  const S2 = 140, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.3;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.4);
  halo.addColorStop(0, 'rgba(255,120,150,.5)');
  halo.addColorStop(1, 'rgba(255,90,130,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.4, 0, 7); g.fill();
  g.fillStyle = '#ff5d7c';
  g.beginPath();
  g.moveTo(cx, cy + R * 0.95);
  g.bezierCurveTo(cx - R * 1.5, cy - R * 0.2, cx - R * 0.55, cy - R * 1.25, cx, cy - R * 0.45);
  g.bezierCurveTo(cx + R * 0.55, cy - R * 1.25, cx + R * 1.5, cy - R * 0.2, cx, cy + R * 0.95);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.4)';
  g.beginPath(); g.ellipse(cx - R * 0.45, cy - R * 0.4, R * 0.22, R * 0.16, -0.5, 0, 7); g.fill();
  return c;
})();

const shieldCv = (() => {
  const S2 = 140, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.3;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.3);
  halo.addColorStop(0, 'rgba(120,200,255,.55)');
  halo.addColorStop(1, 'rgba(90,170,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.3, 0, 7); g.fill();
  const grd = g.createLinearGradient(cx, cy - R, cx, cy + R);
  grd.addColorStop(0, '#dff4ff');
  grd.addColorStop(0.5, '#63b8ff');
  grd.addColorStop(1, '#2a63c8');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(cx, cy - R * 1.1);
  g.lineTo(cx + R, cy - R * 0.6);
  g.lineTo(cx + R * 0.86, cy + R * 0.3);
  g.quadraticCurveTo(cx, cy + R * 1.2, cx - R * 0.86, cy + R * 0.3);
  g.lineTo(cx - R, cy - R * 0.6);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2.5; g.stroke();
  return c;
})();

const magnetCv = (() => {
  const S2 = 140, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.28;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.4);
  halo.addColorStop(0, 'rgba(255,190,110,.5)');
  halo.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.4, 0, 7); g.fill();
  g.strokeStyle = '#e8452c'; g.lineWidth = R * 0.62; g.lineCap = 'butt';
  g.beginPath(); g.arc(cx, cy, R, Math.PI * 0.85, Math.PI * 2.15); g.stroke();
  g.strokeStyle = '#f2f4f8'; g.lineWidth = R * 0.62;
  g.beginPath(); g.moveTo(cx - R * 0.98, cy + R * 0.1); g.lineTo(cx - R * 0.98, cy + R * 0.6); g.stroke();
  g.beginPath(); g.moveTo(cx + R * 0.98, cy + R * 0.1); g.lineTo(cx + R * 0.98, cy + R * 0.6); g.stroke();
  return c;
})();

function drawPickup(p) {
  const x = charX + (p.wx - game.dist);
  const bob = Math.sin(game.t * 3 + p.phase) * 5;
  const y = GROUND - p.y + bob;
  ctx.save();
  ctx.translate(x, y);
  if (p.kind === 'coin') {
    const k = 0.3 + 0.7 * Math.abs(Math.cos(p.phase));
    const d = COIN_R * 4.6;
    ctx.scale(Math.max(0.46, k), 1);
    ctx.drawImage(coinCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'gem') {
    const d = 86;
    const pulse = 1 + Math.sin(game.t * 5 + p.phase) * 0.06;
    ctx.scale(pulse, pulse);
    ctx.drawImage(gemCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'heart') {
    const d = 74;
    ctx.scale(1 + Math.sin(game.t * 6) * 0.07, 1 + Math.sin(game.t * 6) * 0.07);
    ctx.drawImage(heartCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'shield') {
    const d = 80;
    ctx.drawImage(shieldCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'magnet') {
    const d = 78;
    ctx.rotate(Math.sin(game.t * 2) * 0.2);
    ctx.drawImage(magnetCv, -d / 2, -d / 2, d, d);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- obstacles
function _gr(x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  return g;
}
function _rr(x, y, w, h, r) { roundRect(ctx, x, y, w, h, r); }

const OBST_NOSHADOW = { pothole: 1, dune: 1, netpile: 1, thorn: 1 };

const OBST_DRAW = {
  /* ------------------------------------------------ street */
  pothole(x, y, w, h) {
    const cy = y + h * 0.5;
    ctx.fillStyle = '#07060d';
    ctx.beginPath(); ctx.ellipse(x, cy, w / 2, h * 0.58, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,140,.42)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, cy, w / 2, h * 0.58, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(26,20,36,.8)'; ctx.lineWidth = 2.5;
    const cr = [[-0.42, -0.1], [0.3, -0.5], [-0.1, 0.4], [0.44, 0.22]];
    for (const c of cr) {
      ctx.beginPath();
      ctx.moveTo(x + c[0] * w * 0.48, cy + c[1] * h * 0.5);
      ctx.lineTo(x + c[0] * w * 0.92, cy + c[1] * h * 2.1);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(150,140,170,.55)';
    ctx.beginPath(); ctx.ellipse(x - w * 0.2, y + h * 0.16, 5, 3, 0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w * 0.26, y + h * 0.2, 4, 2.5, -0.3, 0, 7); ctx.fill();
  },
  barrier(x, y, w, h) {
    ctx.fillStyle = '#2a3350';
    ctx.fillRect(x - w / 2 + 10, y + 14, 9, h - 14);
    ctx.fillRect(x + w / 2 - 19, y + 14, 9, h - 14);
    const barY = y + 6, barH = 26;
    ctx.save();
    _rr(x - w / 2, barY, w, barH, 5); ctx.clip();
    ctx.fillStyle = '#f4f6fb'; ctx.fillRect(x - w / 2, barY, w, barH);
    ctx.fillStyle = '#f2641d';
    for (let i = -2; i < 8; i++) {
      ctx.save();
      ctx.translate(x - w / 2 + i * 30, barY);
      ctx.rotate(-0.5);
      ctx.fillRect(0, -10, 16, 60);
      ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2.5;
    _rr(x - w / 2, barY, w, barH, 5); ctx.stroke();
  },
  cone(x, y, w, h) {
    ctx.fillStyle = '#f26a1d';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w / 2, y + h - 8);
    ctx.lineTo(x - w / 2, y + h - 8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.19, y + h * 0.42);
    ctx.lineTo(x + w * 0.19, y + h * 0.42);
    ctx.lineTo(x + w * 0.26, y + h * 0.62);
    ctx.lineTo(x - w * 0.26, y + h * 0.62);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1b2135';
    _rr(x - w * 0.62, y + h - 10, w * 1.24, 10, 3); ctx.fill();
  },
  crate(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#a86c33'], [0.5, '#7d4a20'], [1, '#5a3315']]);
    _rr(x - w / 2, y, w, h, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,20,6,.6)'; ctx.lineWidth = 3;
    _rr(x - w / 2, y, w, h, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,200,140,.28)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + 6, y + h * 0.34); ctx.lineTo(x + w / 2 - 6, y + h * 0.34);
    ctx.moveTo(x - w / 2 + 6, y + h * 0.68); ctx.lineTo(x + w / 2 - 6, y + h * 0.68);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,120,.22)';
    ctx.fillRect(x - w / 2 + 3, y + 3, 5, h - 6);
  },
  bin(x, y, w, h) {
    const bt = y + 16;
    ctx.fillStyle = _gr(x - w / 2, bt, x + w / 2, y + h, [[0, '#33503f'], [0.5, '#223a2e'], [1, '#16261e']]);
    _rr(x - w / 2, bt, w, h - 16, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.34)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      const bx = x - w / 2 + (w * i) / 4;
      ctx.beginPath(); ctx.moveTo(bx, bt + 8); ctx.lineTo(bx, y + h - 6); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(190,255,220,.16)';
    ctx.fillRect(x - w / 2 + 3, bt + 5, 4, h - 26);
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + 16, [[0, '#4f7159'], [1, '#2a4436']]);
    _rr(x - w / 2 - 4, y, w + 8, 16, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2.5; _rr(x - w / 2 - 4, y, w + 8, 16, 6); ctx.stroke();
    ctx.fillStyle = '#93aca4'; _rr(x - 9, y - 8, 18, 9, 4); ctx.fill();
  },

  /* ------------------------------------------------ souq */
  sack(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#cdb88e'], [0.6, '#a48f68'], [1, '#7d6a49']]);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.22, y + 16);
    ctx.quadraticCurveTo(x - w * 0.52, y + h * 0.5, x - w * 0.46, y + h * 0.84);
    ctx.quadraticCurveTo(x - w * 0.22, y + h, x, y + h);
    ctx.quadraticCurveTo(x + w * 0.22, y + h, x + w * 0.46, y + h * 0.84);
    ctx.quadraticCurveTo(x + w * 0.52, y + h * 0.5, x + w * 0.22, y + 16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a7654'; _rr(x - w * 0.24, y + 2, w * 0.48, 15, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,205,.28)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - w * 0.3, y + h * 0.42); ctx.lineTo(x + w * 0.3, y + h * 0.42); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - w * 0.34, y + h * 0.66); ctx.lineTo(x + w * 0.34, y + h * 0.66); ctx.stroke();
    ctx.fillStyle = 'rgba(255,245,215,.18)';
    ctx.beginPath(); ctx.ellipse(x - w * 0.16, y + h * 0.55, w * 0.1, h * 0.2, -0.2, 0, 7); ctx.fill();
  },
  basket(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#c9a05a'], [0.6, '#a3762f'], [1, '#7d5520']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + 10);
    ctx.quadraticCurveTo(x, y - 8, x + w / 2, y + 10);
    ctx.lineTo(x + w / 2 - 8, y + h);
    ctx.lineTo(x - w / 2 + 8, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,45,10,.5)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 6, y + 10 + (i * (h - 10)) / 4);
      ctx.lineTo(x + w / 2 - 6, y + 10 + (i * (h - 10)) / 4);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,210,150,.18)';
    ctx.beginPath(); ctx.ellipse(x, y + 6, w * 0.34, 6, 0, 0, 7); ctx.fill();
  },
  roll(x, y, w, h) {
    ctx.fillStyle = _gr(0, y, 0, y + h, [[0, '#bf4a31'], [0.5, '#8e2f22'], [1, '#5e1d15']]);
    _rr(x - w / 2, y, w, h, 9); ctx.fill();
    ctx.fillStyle = 'rgba(255,205,150,.45)';
    ctx.fillRect(x - w / 2 + 12, y + 9, 7, h - 18);
    ctx.fillRect(x + w / 2 - 30, y + 9, 7, h - 18);
    ctx.fillStyle = 'rgba(255,225,180,.22)';
    ctx.fillRect(x - w / 2 + 4, y + 4, w - 8, 3);
    ctx.fillStyle = '#e8c79a';
    ctx.beginPath(); ctx.ellipse(x + w / 2 - 8, y + h / 2, 10, h / 2 - 4, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8e2f22'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 3.6; a += 0.25) {
      const r = (a / (Math.PI * 3.6)) * (h / 2 - 6);
      const px = x + w / 2 - 8 + Math.cos(a) * r;
      const py = y + h / 2 + Math.sin(a) * r * 0.92;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  },
  jar(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#c87343'], [0.55, '#9c4f28'], [1, '#6e331a']]);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.2, y + 6);
    ctx.quadraticCurveTo(x - w * 0.56, y + h * 0.42, x - w * 0.46, y + h * 0.78);
    ctx.quadraticCurveTo(x - w * 0.3, y + h, x, y + h);
    ctx.quadraticCurveTo(x + w * 0.3, y + h, x + w * 0.46, y + h * 0.78);
    ctx.quadraticCurveTo(x + w * 0.56, y + h * 0.42, x + w * 0.2, y + 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d98a52'; _rr(x - w * 0.25, y - 3, w * 0.5, 11, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,190,.32)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.4, y + h * 0.5);
    ctx.quadraticCurveTo(x, y + h * 0.63, x + w * 0.4, y + h * 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,180,.22)';
    ctx.beginPath(); ctx.ellipse(x - w * 0.17, y + h * 0.44, w * 0.1, h * 0.2, -0.28, 0, 7); ctx.fill();
  },
  stack(x, y, w, h) {
    const box = (bx, by, bw, bh, c1, c2) => {
      ctx.fillStyle = _gr(bx, by, bx + bw, by + bh, [[0, c1], [1, c2]]);
      _rr(bx, by, bw, bh, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(40,22,6,.55)'; ctx.lineWidth = 2.5; _rr(bx, by, bw, bh, 5); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,210,150,.22)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx + 4, by + bh * 0.5); ctx.lineTo(bx + bw - 4, by + bh * 0.5);
      ctx.stroke();
    };
    box(x - w / 2, y + h * 0.44, w, h * 0.56, '#8a5a2a', '#5c3716');
    box(x - w * 0.4, y, w * 0.8, h * 0.46, '#ad7137', '#7a4a1e');
    ctx.fillStyle = 'rgba(255,215,160,.18)';
    ctx.fillRect(x - w * 0.4 + 4, y + 4, 4, h * 0.46 - 8);
  },

  /* ------------------------------------------------ corniche */
  netpile(x, y, w, h) {
    ctx.fillStyle = _gr(x, y, x, y + h, [[0, 'rgba(58,80,96,.95)'], [1, 'rgba(24,38,52,.98)']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.34, y + h * 0.1, x, y + 2);
    ctx.quadraticCurveTo(x + w * 0.36, y + h * 0.1, x + w / 2, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(190,225,245,.3)'; ctx.lineWidth = 1.6;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * w * 0.12, y + h);
      ctx.quadraticCurveTo(x + i * w * 0.2, y + h * 0.4, x + i * w * 0.08, y + h * 0.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 4, y + h * (0.4 + i * 0.08));
      ctx.quadraticCurveTo(x, y + h * (0.28 + i * 0.08), x + w / 2 - 4, y + h * (0.4 + i * 0.08));
      ctx.stroke();
    }
    const fl = [[-0.3, 0.35], [0.12, 0.22], [0.34, 0.5], [-0.05, 0.6]];
    for (const f of fl) {
      ctx.fillStyle = '#f2a23c';
      ctx.beginPath(); ctx.arc(x + f[0] * w, y + f[1] * h, 5, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,.7)';
      ctx.beginPath(); ctx.arc(x + f[0] * w - 1.5, y + f[1] * h - 1.5, 1.8, 0, 7); ctx.fill();
    }
  },
  bench(x, y, w, h) {
    ctx.fillStyle = '#2f3a52';
    ctx.fillRect(x - w / 2 + 8, y + 22, 10, h - 22);
    ctx.fillRect(x + w / 2 - 18, y + 22, 10, h - 22);
    ctx.fillStyle = _gr(0, y, 0, y + 20, [[0, '#7b5a3a'], [1, '#4c3620']]);
    _rr(x - w / 2, y + 2, w, 16, 4); ctx.fill();
    _rr(x - w / 2, y + 24, w, 12, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,170,.16)';
    ctx.fillRect(x - w / 2 + 3, y + 3, w - 6, 2.5);
  },
  railing(x, y, w, h) {
    ctx.fillStyle = '#33405c';
    ctx.fillRect(x - w / 2 + 4, y + 4, 11, h - 4);
    ctx.fillRect(x + w / 2 - 15, y + 4, 11, h - 4);
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    ctx.fillRect(x - w / 2 + 5, y + 6, 3, h - 8);
    ctx.fillRect(x + w / 2 - 14, y + 6, 3, h - 8);
    ctx.fillStyle = _gr(0, y, 0, y + 14, [[0, '#5b6c92'], [1, '#38445f']]);
    _rr(x - w / 2, y, w, 14, 4); ctx.fill();
    _rr(x - w / 2, y + h * 0.46, w, 10, 3); ctx.fill();
    ctx.fillStyle = '#4a5673';
    const n = Math.max(4, Math.round(w / 24));
    for (let i = 1; i < n; i++) {
      const bx = x - w / 2 + (w * i) / n;
      ctx.fillRect(bx - 2.5, y + 14, 5, h - 14);
    }
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(x - w / 2 + 9.5, y + 7, 3, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x + w / 2 - 9.5, y + 7, 3, 0, 7); ctx.fill();
  },
  icebox(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y + 18, x + w / 2, y + h, [[0, '#e6eef6'], [0.6, '#b9c8d8'], [1, '#8496ab']]);
    _rr(x - w / 2, y + 18, w, h - 18, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,55,75,.4)'; ctx.lineWidth = 2.5; _rr(x - w / 2, y + 18, w, h - 18, 7); ctx.stroke();
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + 20, [[0, '#3f7fc0'], [1, '#265a90']]);
    _rr(x - w / 2 - 3, y, w + 6, 20, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(10,30,60,.45)'; ctx.lineWidth = 2.5; _rr(x - w / 2 - 3, y, w + 6, 20, 6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; _rr(x - w * 0.2, y + 5, w * 0.4, 6, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(60,80,105,.5)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.16, y + 24); ctx.lineTo(x - w * 0.16, y + 42);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.fillRect(x - w / 2 + 5, y + 24, 4, h - 32);
  },
  bollard(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, 0, x + w / 2, 0, [[0, '#39445f'], [0.45, '#5f6f92'], [1, '#2a3346']]);
    _rr(x - w / 2, y + 10, w, h - 10, 6); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x, y + 11, w / 2, 10, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,120,.9)';
    ctx.fillRect(x - w / 2, y + h * 0.3, w, 9);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(x - w / 2 + 3, y + 14, 3, h - 22);
    ctx.strokeStyle = 'rgba(205,220,245,.45)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y + h * 0.58, 7, 0, 7); ctx.stroke();
  },

  /* ------------------------------------------------ desert */
  dune(x, y, w, h) {
    ctx.fillStyle = _gr(x, y, x, y + h, [[0, '#a8763f'], [0.55, '#8a5c30'], [1, '#63401f']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.22, y - 4, x + w * 0.1, y + 4);
    ctx.quadraticCurveTo(x + w * 0.34, y + 10, x + w / 2, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,150,.35)'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.42, y + h * 0.86);
    ctx.quadraticCurveTo(x - w * 0.18, y + 4, x + w * 0.08, y + 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(70,44,20,.4)'; ctx.lineWidth = 2;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x - w * 0.3 + i * w * 0.16, y + h * (0.5 + i * 0.16));
      ctx.quadraticCurveTo(x, y + h * (0.42 + i * 0.16), x + w * 0.3, y + h * (0.5 + i * 0.16));
      ctx.stroke();
    }
  },
  thorn(x, y, w, h) {
    ctx.strokeStyle = '#6d5a3a'; ctx.lineWidth = 3;
    const arms = [[-0.4, 0.1], [-0.22, -0.6], [0.02, 0.02], [0.24, -0.5], [0.42, 0.12]];
    for (const a of arms) {
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.quadraticCurveTo(x + a[0] * w * 0.5, y + h * 0.5, x + a[0] * w * 0.9, y + a[1] * h * 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = '#8a7550'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 14; i++) {
      const t = i / 14;
      const bx = x + Math.sin(i * 2.1) * w * 0.34;
      const by = y + h - t * h * 0.9;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 6, by - 5); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,190,130,.18)';
    ctx.beginPath(); ctx.ellipse(x, y + h - 4, w * 0.42, 6, 0, 0, 7); ctx.fill();
  },
  log(x, y, w, h) {
    ctx.fillStyle = _gr(0, y, 0, y + h, [[0, '#9b7546'], [0.5, '#7a5731'], [1, '#4d341c']]);
    _rr(x - w / 2, y + 6, w, h - 6, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(50,32,14,.45)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 10 + i * w * 0.22, y + 12);
      ctx.lineTo(x - w / 2 + 4 + i * w * 0.22, y + h - 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#c9a56c';
    ctx.beginPath(); ctx.ellipse(x + w / 2 - 6, y + 6 + (h - 6) / 2, 8, (h - 6) / 2, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7a5731'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x + w / 2 - 6, y + 6 + (h - 6) / 2, 4, (h - 6) / 4, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,225,180,.2)';
    ctx.fillRect(x - w / 2 + 8, y + 9, w - 26, 3);
  },
  rock(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y + h, x + w / 2, y, [[0, '#3a3040'], [0.6, '#2a2434'], [1, '#4a3d4e']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.42, y + h * 0.2, x - w * 0.1, y);
    ctx.quadraticCurveTo(x + w * 0.3, y - h * 0.1, x + w * 0.5, y + h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,140,.16)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.1, y);
    ctx.quadraticCurveTo(x + w * 0.3, y - h * 0.1, x + w * 0.5, y + h);
    ctx.lineTo(x + w * 0.1, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,14,24,.5)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.12, y + h * 0.2);
    ctx.lineTo(x + w * 0.02, y + h * 0.62);
    ctx.stroke();
  },
  cactus(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, 0, x + w / 2, 0, [[0, '#1f5c3a'], [0.45, '#2f7d4c'], [1, '#17492e']]);
    _rr(x - w / 2, y + 14, w, h - 14, 14); ctx.fill();
    _rr(x - w * 0.2, y + 30, w * 0.4, 10, 5); ctx.fill();
    _rr(x - w * 0.2, y + h * 0.55, w * 0.4, 10, 5); ctx.fill();
    // arms
    _rr(x - w / 2 - 14, y + h * 0.32, 18, 12, 6); ctx.fill();
    _rr(x - w / 2 - 14, y + h * 0.16, 12, h * 0.22, 6); ctx.fill();
    _rr(x + w / 2 - 4, y + h * 0.46, 18, 12, 6); ctx.fill();
    _rr(x + w / 2 + 2, y + h * 0.24, 12, h * 0.28, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - w * 0.16, y + 22); ctx.lineTo(x - w * 0.16, y + h - 8); ctx.stroke();
    ctx.strokeStyle = '#e9f2c8'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 7; i++) {
      const sx = x - w / 2 - 4 + (i % 2) * (w + 4);
      const sy = y + h * 0.24 + i * h * 0.1;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (i % 2 ? 5 : -5), sy - 4); ctx.stroke();
    }
    ctx.fillStyle = '#ff7d9a';
    ctx.beginPath(); ctx.arc(x, y + 10, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.arc(x, y + 10, 2.6, 0, 7); ctx.fill();
  },
  deadpalm(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, 0, x + w / 2, 0, [[0, '#6b4f2e'], [0.45, '#8d6b3d'], [1, '#543c22']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.28, y + h * 0.5, x - w * 0.1, y + 6);
    ctx.lineTo(x + w * 0.16, y);
    ctx.quadraticCurveTo(x + w * 0.2, y + h * 0.5, x + w / 2, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,26,12,.5)'; ctx.lineWidth = 2;
    for (let i = 1; i < 5; i++) {
      const yy = y + (h * i) / 5;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.4, yy);
      ctx.quadraticCurveTo(x, yy - 6, x + w * 0.4, yy + 2);
      ctx.stroke();
    }
    // dry fronds at the top
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3;
    const fr = [[-0.9, -0.5], [-0.5, -0.9], [0.2, -1], [0.8, -0.6], [0.95, -0.1]];
    for (const f of fr) {
      ctx.beginPath();
      ctx.moveTo(x, y + 6);
      ctx.quadraticCurveTo(x + f[0] * w * 0.7, y - 18, x + f[0] * w * 1.1, y - 22 + f[1] * 14);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,225,180,.16)';
    ctx.fillRect(x - w * 0.2, y + 10, 4, h * 0.7);
  }
};

function drawObstacle(o) {
  const x = charX + (o.wx - game.dist);
  const y = GROUND - o.h;
  const fn = OBST_DRAW[o.kind] || OBST_DRAW.crate;
  if (!OBST_NOSHADOW[o.kind]) {
    ctx.fillStyle = 'rgba(0,0,0,.26)';
    ctx.beginPath();
    ctx.ellipse(x, GROUND + 2, o.w * 0.54, 7, 0, 0, 7);
    ctx.fill();
  }
  ctx.save();
  fn(x, y, o.w, o.h);
  ctx.restore();
}
// ---------------------------------------------------------------- enemies
function drawCat(x, feet, e) {
  const body = '#0b0a14';
  const wag = Math.sin(e.phase) * 10;
  ctx.fillStyle = 'rgba(0,0,0,.42)';
  ctx.beginPath(); ctx.ellipse(x, feet + 2, 40, 8, 0, 0, 7); ctx.fill();
  // tail
  ctx.strokeStyle = body; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 26, feet - 34);
  ctx.quadraticCurveTo(x + 46, feet - 44 + wag * 0.4, x + 44, feet - 66 + wag);
  ctx.stroke();
  // legs
  ctx.lineWidth = 8;
  const l1 = Math.sin(e.phase) * 7, l2 = Math.sin(e.phase + Math.PI) * 7;
  ctx.beginPath(); ctx.moveTo(x - 14, feet - 24); ctx.lineTo(x - 14 + l1, feet - 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 12, feet - 24); ctx.lineTo(x + 12 + l2, feet - 2); ctx.stroke();
  // body
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(x, feet - 34, 32, 18, 0, 0, 7); ctx.fill();
  // head
  ctx.beginPath(); ctx.arc(x - 26, feet - 44, 16, 0, 7); ctx.fill();
  // ears
  ctx.beginPath(); ctx.moveTo(x - 34, feet - 56); ctx.lineTo(x - 30, feet - 70); ctx.lineTo(x - 22, feet - 58); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 20, feet - 58); ctx.lineTo(x - 14, feet - 70); ctx.lineTo(x - 12, feet - 55); ctx.closePath(); ctx.fill();
  // eyes
  const glow = 0.55 + 0.45 * Math.sin(e.phase * 1.6);
  ctx.fillStyle = 'rgba(255,190,90,' + glow + ')';
  ctx.beginPath(); ctx.arc(x - 32, feet - 46, 2.6, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 22, feet - 46, 2.6, 0, 7); ctx.fill();
  // rim light
  ctx.strokeStyle = 'rgba(255,180,120,.22)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x - 26, feet - 44, 16, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke();
}

function drawScorpion(x, feet, e) {
  const body = '#120c16';
  ctx.fillStyle = 'rgba(0,0,0,.42)';
  ctx.beginPath(); ctx.ellipse(x, feet + 2, 34, 7, 0, 0, 7); ctx.fill();
  ctx.fillStyle = body;
  // legs
  ctx.strokeStyle = body; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 11;
    const sw = Math.sin(e.phase + i) * 3;
    ctx.beginPath();
    ctx.moveTo(x + off, feet - 16);
    ctx.lineTo(x + off - 10, feet - 6 + sw);
    ctx.lineTo(x + off - 16, feet - 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + off, feet - 16);
    ctx.lineTo(x + off + 10, feet - 6 - sw);
    ctx.lineTo(x + off + 16, feet - 1);
    ctx.stroke();
  }
  // body segments
  ctx.beginPath(); ctx.ellipse(x + 4, feet - 20, 20, 10, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - 12, feet - 22, 11, 8, 0, 0, 7); ctx.fill();
  // claws
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x - 20, feet - 24); ctx.lineTo(x - 32, feet - 30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 20, feet - 18); ctx.lineTo(x - 33, feet - 14); ctx.stroke();
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(x - 34, feet - 31, 4.6, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 35, feet - 13, 4.6, 0, 7); ctx.fill();
  // tail
  const wob = Math.sin(e.phase * 1.4) * 4;
  ctx.strokeStyle = body; ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + 20, feet - 24);
  ctx.quadraticCurveTo(x + 34, feet - 34, x + 28 + wob * 0.4, feet - 48);
  ctx.quadraticCurveTo(x + 22, feet - 60, x + 14 + wob, feet - 56);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,170,90,.85)';
  ctx.beginPath(); ctx.arc(x + 13 + wob, feet - 57, 3.4, 0, 7); ctx.fill();
}

function drawBird(x, feet, e) {
  const isGull = e.kind === 'gull';
  const body = isGull ? 'rgba(228,236,248,.9)' : (e.kind === 'vulture' ? '#0c0a12' : '#1a1722');
  const cy = feet - e.h * 0.5;
  const flap = Math.sin(e.phase * 2.4);
  ctx.save();
  ctx.translate(x, cy);
  // wings
  ctx.fillStyle = body;
  const wl = e.w * 0.62, wh = e.h * 0.52;
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.quadraticCurveTo(-wl * 0.5, -wh * (0.9 + flap * 0.6), -wl, -wh * (0.15 + flap * 0.5));
  ctx.quadraticCurveTo(-wl * 0.5, -wh * 0.1 + 6, -4, 6);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, -2);
  ctx.quadraticCurveTo(wl * 0.5, -wh * (0.9 - flap * 0.6), wl, -wh * (0.15 - flap * 0.5));
  ctx.quadraticCurveTo(wl * 0.5, -wh * 0.1 + 6, 4, 6);
  ctx.closePath(); ctx.fill();
  // body
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, e.w * 0.34, e.h * 0.3, 0, 0, 7); ctx.fill();
  // head + beak (facing the runner: to the left)
  ctx.beginPath(); ctx.arc(-e.w * 0.3, -e.h * 0.1, e.h * 0.2, 0, 7); ctx.fill();
  ctx.fillStyle = isGull ? '#f0a33a' : '#e8a24a';
  ctx.beginPath();
  ctx.moveTo(-e.w * 0.4, -e.h * 0.12);
  ctx.lineTo(-e.w * 0.56, -e.h * 0.06);
  ctx.lineTo(-e.w * 0.4, -e.h * 0.02);
  ctx.closePath(); ctx.fill();
  // eye
  ctx.fillStyle = isGull ? '#20304a' : 'rgba(255,190,90,.9)';
  ctx.beginPath(); ctx.arc(-e.w * 0.34, -e.h * 0.14, 2.2, 0, 7); ctx.fill();
  ctx.restore();
}

function drawEnemy(e) {
  const x = charX + (e.wx - game.dist);
  const feet = GROUND - e.y;
  if (e.kind === 'cat') drawCat(x, feet, e);
  else if (e.kind === 'scorpion') drawScorpion(x, feet, e);
  else drawBird(x, feet, e);
}

// ---------------------------------------------------------------- hero
function drawHero() {
  if (!cellsReady) return;
  const feetY = GROUND - game.y;
  const px = charX + (game.px || 0);
  const VV = veh();
  const mountedNow = VV.id !== 'foot';
  const fi = mountedNow ? 0 : (game.onGround ? (Math.floor(game.runPhase) % RUN_FRAMES) : RUN_FRAMES);
  const img = cells[Math.min(fi, cells.length - 1)];

  const sh = Math.max(0.1, 1 - game.y / 560);
  ctx.fillStyle = 'rgba(0,0,0,' + 0.5 * sh + ')';
  ctx.beginPath();
  const sw0 = VV.id === 'foot' ? 54 : VV.id === 'car' ? 104 : 78;
  ctx.ellipse(px + 2, GROUND + 3, sw0 * sh + 10, 11 * sh + 3, 0, 0, 7);
  ctx.fill();

  const w = CELL_W * RUN_SCALE, h = CELL_H * RUN_SCALE;
  const bob = game.onGround ? Math.sin(game.runPhase * 2.094) * 2.2 : 0;

  ctx.save();
  ctx.translate(px, feetY + bob);
  if (game.shield > 0) {
    const r = h * 0.62;
    const a = 0.22 + 0.12 * Math.sin(game.t * 6);
    const grd = ctx.createRadialGradient(0, -h * 0.5, r * 0.2, 0, -h * 0.5, r);
    grd.addColorStop(0, 'rgba(120,210,255,0)');
    grd.addColorStop(0.72, 'rgba(120,210,255,' + a * 0.5 + ')');
    grd.addColorStop(1, 'rgba(170,235,255,' + a + ')');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(0, -h * 0.5, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(190,240,255,' + (0.35 + 0.2 * Math.sin(game.t * 6)) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, -h * 0.5, r, 0, 7); ctx.stroke();
  }
  if (game.invuln > 0 && Math.floor(game.t * 22) % 2 === 0) ctx.globalAlpha = 0.42;
  const sq = game.squash;
  if (VV.id === 'foot') {
    ctx.scale(1 + sq * 0.5, 1 - sq);
    if (!game.onGround) ctx.rotate(Math.max(-0.1, Math.min(0.14, game.vy / 9500)));
    ctx.drawImage(img, -w / 2, -h, w, h);
  } else {
    drawMounted(VV, img, w, h);
  }
  ctx.restore();

  if (game.magnet > 0) {
    ctx.strokeStyle = 'rgba(255,200,120,' + (0.18 + 0.1 * Math.sin(game.t * 8)) + ')';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const r = 70 + i * 34 + Math.sin(game.t * 4 + i) * 6;
      ctx.beginPath(); ctx.arc(px, feetY - h * 0.5, r, 0.2, Math.PI - 0.2); ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------- vehicle art
const RIDE = {
  bike:    { seat: 116, scale: 0.90, cut: 0.62, lean: 0.16, wheelR: 48, hipX: -10, kneeX: 30, kneeY: -74, footX: 4, footY: -50, handX: 30, handY: -148, barX: 88, barY: -124 },
  car:     { seat: 108, scale: 0.80, cut: 0.38, lean: 0.01, wheelR: 52, dx: 16 },
  bicycle: { seat: 120, scale: 0.90, cut: 0.60, lean: 0.24, wheelR: 44, hipX: -10, kneeX: 34, kneeY: -86, footX: 10, footY: -44, handX: 26, handY: -152, barX: 74, barY: -132 }
};

// short forearm from the rider's hand to the grip
function drawForearm(g, R) {
  if (!R.barX) return;
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(232,224,208,.92)';
  g.lineWidth = 12;
  g.beginPath(); g.moveTo(R.handX, R.handY); g.lineTo(R.barX, R.barY); g.stroke();
  g.strokeStyle = 'rgba(120,100,80,.35)';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(R.handX + 2, R.handY + 5); g.lineTo(R.barX, R.barY + 4); g.stroke();
  g.fillStyle = 'rgba(58,44,34,.95)';
  g.beginPath(); g.arc(R.barX, R.barY, 7.5, 0, 7); g.fill();
}

// legs in denim so the rider sits on the bike instead of hovering over it
function drawLegs(g, R) {
  if (!R.footX && R.footX !== 0) return;
  const hip = [R.hipX, -R.seat + 8], knee = [R.kneeX, R.kneeY], foot = [R.footX, R.footY];
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#3d4d69';
  g.lineWidth = 22;
  g.beginPath(); g.moveTo(hip[0], hip[1]); g.lineTo(knee[0], knee[1]); g.lineTo(foot[0], foot[1]); g.stroke();
  g.strokeStyle = 'rgba(16,22,36,.45)';
  g.lineWidth = 9;
  g.beginPath(); g.moveTo(hip[0], hip[1] + 2); g.lineTo(knee[0], knee[1]); g.stroke();
  g.fillStyle = '#e9e4da';
  roundRect(g, foot[0] - 10, foot[1] - 5, 32, 15, 7); g.fill();
}

function drawWheel(g, x, y, r, spin) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#100c16';
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.fillStyle = '#241d2e';
  g.beginPath(); g.arc(0, 0, r * 0.72, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,206,150,.75)';
  g.lineWidth = Math.max(1.6, r * 0.09);
  g.beginPath(); g.arc(0, 0, r * 0.54, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(255,232,190,.42)';
  g.lineWidth = Math.max(1, r * 0.055);
  for (let i = 0; i < 5; i++) {
    const a = spin + i * 1.2566;
    g.beginPath(); g.moveTo(0, 0);
    g.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); g.stroke();
  }
  g.restore();
}

function lightCone(g, x, y, len, spread, a) {
  const grd = g.createLinearGradient(x, y, x + len, y + spread * 0.4);
  grd.addColorStop(0, 'rgba(255,226,160,' + a + ')');
  grd.addColorStop(1, 'rgba(255,226,160,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(x, y - 14);
  g.lineTo(x + len, y + spread);
  g.lineTo(x + len, y + spread + 46);
  g.lineTo(x, y + 20);
  g.closePath(); g.fill();
}

function drawVehArt(g, id, o) {
  o = o || {};
  const spin = o.spin || 0, bob = o.bob || 0;
  g.save();
  g.translate(0, -bob);

  if (id === 'bike') {
    lightCone(g, 78, -96, 380, -70, 0.24);
    drawWheel(g, -96, -48, 48, spin);
    drawWheel(g, 96, -48, 48, spin);
    g.strokeStyle = '#2a2333'; g.lineWidth = 13; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-96, -48); g.lineTo(-26, -76); g.stroke();
    g.beginPath(); g.moveTo(96, -48); g.lineTo(74, -112); g.stroke();
    const bg = g.createLinearGradient(0, -122, 0, -62);
    bg.addColorStop(0, '#ffab54'); bg.addColorStop(0.5, '#e2551a'); bg.addColorStop(1, '#78220a');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(-78, -84);
    g.quadraticCurveTo(-50, -102, -6, -102);
    g.quadraticCurveTo(50, -102, 76, -88);
    g.quadraticCurveTo(42, -66, -14, -68);
    g.quadraticCurveTo(-56, -70, -78, -84);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,214,150,.7)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-68, -88); g.quadraticCurveTo(-38, -100, 6, -100); g.stroke();
    g.fillStyle = '#191320';
    roundRect(g, -88, -108, 64, 15, 7); g.fill();
    g.fillStyle = 'rgba(255,240,200,.35)';
    roundRect(g, -6, -116, 54, 7, 4); g.fill();
    const hl = g.createRadialGradient(84, -96, 2, 84, -96, 26);
    hl.addColorStop(0, 'rgba(255,246,210,.95)');
    hl.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = hl;
    g.beginPath(); g.arc(84, -96, 26, 0, 7); g.fill();
    g.fillStyle = '#ffe9b0';
    g.beginPath(); g.arc(84, -96, 9, 0, 7); g.fill();
    g.strokeStyle = '#efe2cf'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(74, -112); g.lineTo(88, -124); g.stroke();
    g.beginPath(); g.moveTo(88, -124); g.lineTo(66, -128); g.stroke();
    g.fillStyle = '#3a3244';
    roundRect(g, -104, -74, 34, 11, 5); g.fill();
    g.fillStyle = 'rgba(255,90,70,.85)';
    g.beginPath(); g.arc(-84, -96, 6, 0, 7); g.fill();
  } else if (id === 'car') {
    lightCone(g, 150, -74, 340, -40, 0.22);
    const bg = g.createLinearGradient(0, -190, 0, -26);
    bg.addColorStop(0, '#4a5f9e'); bg.addColorStop(0.45, '#2a3a68'); bg.addColorStop(1, '#151d38');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(-158, -30);
    g.lineTo(-164, -84);
    g.quadraticCurveTo(-150, -100, -104, -104);
    g.lineTo(-64, -158);
    g.quadraticCurveTo(-40, -172, 30, -170);
    g.lineTo(66, -150);
    g.lineTo(96, -108);
    g.lineTo(152, -100);
    g.quadraticCurveTo(166, -92, 166, -62);
    g.lineTo(166, -30);
    g.closePath(); g.fill();
    const wg = g.createLinearGradient(0, -166, 0, -112);
    wg.addColorStop(0, 'rgba(255,214,150,.32)');
    wg.addColorStop(1, 'rgba(120,160,220,.18)');
    g.fillStyle = wg;
    g.beginPath();
    g.moveTo(-56, -150); g.lineTo(-40, -160); g.lineTo(24, -158); g.lineTo(54, -142);
    g.lineTo(50, -112); g.lineTo(-52, -114);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(220,240,255,.35)'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(255,190,120,.55)'; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(-60, -156); g.quadraticCurveTo(-30, -172, 32, -168); g.stroke();
    drawWheel(g, -106, -42, 52, spin);
    drawWheel(g, 106, -42, 52, spin);
    const hl = g.createRadialGradient(160, -76, 2, 160, -76, 24);
    hl.addColorStop(0, 'rgba(255,250,225,.95)'); hl.addColorStop(1, 'rgba(255,210,120,0)');
    g.fillStyle = hl; g.beginPath(); g.arc(160, -76, 24, 0, 7); g.fill();
    g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(160, -76, 8, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,80,64,.9)'; g.beginPath(); g.arc(-160, -80, 7, 0, 7); g.fill();
    g.strokeStyle = 'rgba(10,14,28,.5)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-8, -110); g.lineTo(-8, -34); g.stroke();
  } else if (id === 'bicycle') {
    drawWheel(g, -80, -44, 44, spin);
    drawWheel(g, 80, -44, 44, spin);
    g.strokeStyle = '#8fd6ff'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-80, -44); g.lineTo(-6, -118); g.lineTo(62, -108); g.lineTo(80, -44);
    g.stroke();
    g.beginPath(); g.moveTo(-6, -118); g.lineTo(28, -46); g.stroke();
    g.beginPath(); g.moveTo(62, -108); g.lineTo(28, -46); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-6, -118); g.lineTo(62, -108); g.stroke();
    g.fillStyle = '#1a1522';
    roundRect(g, -26, -128, 42, 13, 6); g.fill();
    g.strokeStyle = '#efe2cf'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(62, -108); g.lineTo(74, -132); g.stroke();
    g.beginPath(); g.moveTo(58, -134); g.lineTo(88, -130); g.stroke();
    g.fillStyle = 'rgba(255,230,160,.9)';
    g.beginPath(); g.arc(78, -104, 7, 0, 7); g.fill();
    lightCone(g, 78, -104, 240, -46, 0.12);
  }
  g.restore();
}

function drawMounted(VV, img, w, h) {
  const R = RIDE[VV.id] || RIDE.bike;
  const spin = (game.dist || 0) / (R.wheelR * 1.3);
  const bob = game.onGround ? Math.sin(game.t * 9 + game.dist / 240) * (VV.id === 'car' ? 2.2 : 1.5) : 0;
  const tilt = game.onGround ? 0 : Math.max(-0.10, Math.min(0.13, game.vy / 9000));
  const lean = ((game.px || 0) / 96) * 0.12;

  ctx.save();
  ctx.rotate(tilt + lean);
  drawVehArt(ctx, VV.id, { spin, bob });
  drawForearm(ctx, R);
  drawLegs(ctx, R);
  const rw = w * R.scale, rh = h * R.scale;
  const ty = -(R.seat + bob - 8) + rh * (1 - R.cut);
  ctx.save();
  ctx.translate((R.dx || 0) - 4, ty);
  ctx.rotate(R.lean + lean * 0.6);
  ctx.beginPath(); ctx.rect(-rw / 2, -rh, rw, rh * R.cut); ctx.clip();
  ctx.drawImage(img, -rw / 2, -rh, rw, rh);
  ctx.restore();
  ctx.restore();
}

function vehThumb(id, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.save();
  g.translate(size * 0.5, size * 0.84);
  const k = size / 320;
  g.scale(k, k);
  if (id === 'foot') {
    if (heroReady) {
      const t = document.createElement('canvas');
      t.width = CELL_W; t.height = CELL_H;
      const tg = t.getContext('2d');
      tg.drawImage(hero, 0, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
      recolorCanvas(tg, OUTFITS[outfitIdx], CELL_W, CELL_H);
      g.drawImage(t, -140, -400, 280, 426);
    }
  } else {
    drawVehArt(g, id, { spin: 0.4 });
  }
  g.restore();
  return c;
}

function buildVehicleThumbs() {
  const host = $('vehicles');
  if (!host) return;
  host.innerHTML = '';
  VEHICLES.forEach((v, i) => {
    const b = document.createElement('button');
    b.className = 'of' + (i === vehIdx ? ' sel' : '');
    b.type = 'button';
    b.setAttribute('aria-label', v.name);
    b.appendChild(vehThumb(v.id, 72));
    const sp = document.createElement('span');
    sp.textContent = v.name;
    b.appendChild(sp);
    b.addEventListener('click', (ev) => { ev.stopPropagation(); selectVehicle(i); });
    host.appendChild(b);
  });
}

function selectVehicle(i, quiet) {
  if (!VEHICLES[i]) return;
  vehIdx = i;
  localStorage.setItem('zizoRunVeh', VEHICLES[i].id);
  if (state === S.play) {
    if (VEHICLES[i].armor > 0 && !game.carUsed) { game.armor = VEHICLES[i].armor; game.carUsed = true; }
    else game.armor = Math.min(game.armor, VEHICLES[i].armor);
  } else {
    game.armor = VEHICLES[i].armor;
    game.carUsed = VEHICLES[i].armor > 0;
  }
  game.px = 0; game.steer = 0;
  const host = $('vehicles');
  if (host) [...host.children].forEach((el, k) => el.classList.toggle('sel', k === i));
  paintVehBtn();
  syncSteerUI();
  if (!quiet) { AudioKit.unlock(); AudioKit.coin(); }
  if (state === S.play) popText(charX + (game.px || 0), GROUND - 300, VEHICLES[i].name, '#ffd98a');
}

function cycleVehicle() { selectVehicle((vehIdx + 1) % VEHICLES.length); }

function paintVehBtn() {
  const c2 = $('vehIco');
  if (!c2) return;
  const g = c2.getContext('2d');
  g.clearRect(0, 0, c2.width, c2.height);
  g.save();
  g.translate(c2.width * 0.5, c2.height * 0.84);
  const k = c2.width / 340;
  g.scale(k, k);
  if (veh().id === 'foot') {
    g.fillStyle = '#ffd98a';
    g.font = '700 150px sans-serif';
    g.textAlign = 'center';
    g.fillText('🏃', 0, -40);
  } else {
    drawVehArt(g, veh().id, { spin: 0.5 });
  }
  g.restore();
}

function syncSteerUI() {
  const el = $('steer');
  if (el) el.classList.toggle('on', state === S.play && mounted());
}

// ---------------------------------------------------------------- finish gate
function drawGate() {
  const gx = charX + ((game.levelStart + game.goalDist) - game.dist);
  if (gx < -260 || gx > WW + 420) return;
  const pulse = 0.7 + 0.3 * Math.sin(game.t * 4);
  const topY = GROUND - 470;
  // light curtain
  const grd = ctx.createLinearGradient(gx, topY, gx, GROUND);
  grd.addColorStop(0, 'rgba(255,220,150,0)');
  grd.addColorStop(0.4, 'rgba(255,210,130,' + (0.16 * pulse) + ')');
  grd.addColorStop(1, 'rgba(255,190,110,' + (0.34 * pulse) + ')');
  ctx.fillStyle = grd;
  ctx.fillRect(gx - 118, topY, 236, GROUND - topY);
  // pillars
  for (const dx of [-118, 118]) {
    const px = gx + dx;
    const pg = ctx.createLinearGradient(px - 14, 0, px + 14, 0);
    pg.addColorStop(0, 'rgba(255,200,120,.35)');
    pg.addColorStop(0.5, 'rgba(255,240,200,.95)');
    pg.addColorStop(1, 'rgba(255,180,100,.35)');
    ctx.fillStyle = pg;
    ctx.fillRect(px - 12, topY, 24, GROUND - topY);
    const gg = ctx.createRadialGradient(px, topY, 4, px, topY, 150);
    gg.addColorStop(0, 'rgba(255,220,150,.5)');
    gg.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(px, topY, 150, 0, 7); ctx.fill();
  }
  // arch
  ctx.strokeStyle = 'rgba(255,235,190,.9)';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(gx - 130, topY + 90);
  ctx.quadraticCurveTo(gx, topY - 90, gx + 130, topY + 90);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,110,.5)';
  ctx.lineWidth = 30;
  ctx.beginPath();
  ctx.moveTo(gx - 130, topY + 90);
  ctx.quadraticCurveTo(gx, topY - 90, gx + 130, topY + 90);
  ctx.stroke();
  // star on top
  ctx.save();
  ctx.translate(gx, topY - 30);
  ctx.rotate(Math.sin(game.t * 1.6) * 0.12);
  ctx.fillStyle = 'rgba(255,240,190,' + (0.85 + 0.15 * pulse) + ')';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 20 : 48;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // ground glow
  const bg = ctx.createRadialGradient(gx, GROUND, 6, gx, GROUND, 190);
  bg.addColorStop(0, 'rgba(255,215,150,' + (0.34 * pulse) + ')');
  bg.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(gx, GROUND, 190, 46, 0, 0, 7); ctx.fill();
}

// ---------------------------------------------------------------- particles
function drawParts() {
  for (const p of game.parts) {
    const a = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.col + (a * 0.75) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.7), 0, 7); ctx.fill();
  }
  for (const p of game.pops) {
    const a = Math.max(0, 1 - p.age / p.life);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.col;
    ctx.font = '700 26px Almarai, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(120,60,10,.95)'; ctx.shadowBlur = 10;
    ctx.fillText(p.txt, p.x, p.y);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- render
function render() {
  const sh = game.shake;
  const ox = sh ? (Math.random() - 0.5) * sh : 0;
  const oy = sh ? (Math.random() - 0.5) * sh : 0;
  ctx.setTransform(SCALE * DPR, 0, 0, SCALE * DPR, ox * SCALE * DPR, oy * SCALE * DPR);

  const e = env();
  const L = layersFor(game.env);
  const cool = game.env === 'corniche';
  drawSky();

  const scroll = state === S.menu ? game.menuScroll : game.dist;
  tileDraw(L.far, (scroll * 0.10) % TILE, GROUND - 18, 1);

  const k2 = 'haze2_' + game.env;
  if (!P[k2]) {
    const hz2 = ctx.createLinearGradient(0, GROUND - 320, 0, GROUND - 20);
    hz2.addColorStop(0, cool ? 'rgba(60,110,170,0)' : 'rgba(120,84,150,0)');
    hz2.addColorStop(0.55, cool ? 'rgba(60,110,170,.15)' : 'rgba(120,84,150,.15)');
    hz2.addColorStop(1, cool ? 'rgba(150,200,240,.12)' : 'rgba(255,140,90,.13)');
    P[k2] = hz2;
  }
  ctx.fillStyle = P[k2];
  ctx.fillRect(-40, GROUND - 320, WW + 80, 300);

  tileDraw(L.mid, (scroll * 0.28) % TILE, GROUND + 2, 1);

  const k3 = 'haze_' + game.env;
  if (!P[k3]) {
    const haze = ctx.createLinearGradient(0, GROUND - 170, 0, GROUND + 10);
    haze.addColorStop(0, cool ? 'rgba(120,180,240,0)' : 'rgba(255,130,70,0)');
    haze.addColorStop(1, cool ? 'rgba(140,190,240,.14)' : 'rgba(255,140,80,.16)');
    P[k3] = haze;
  }
  ctx.fillStyle = P[k3];
  ctx.fillRect(-40, GROUND - 170, WW + 80, 180);

  e.ground();
  tileDraw(L.near, (scroll * 0.66) % TILE, GROUND + 6, 1);

  if (state === S.play && game.levelDist > game.goalDist - 1400) drawGate();

  for (const p of game.pickups) drawPickup(p);
  for (const o of game.obstacles) drawObstacle(o);
  for (const en of game.enemies) drawEnemy(en);
  drawHero();
  drawParts();

  if (state === S.play && game.speed > 720) {
    const a = Math.min(0.16, (game.speed - 720) / 1800);
    ctx.strokeStyle = 'rgba(255,220,190,' + a + ')';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const y = 260 + ((i * 133 + game.t * 240) % 520);
      const len = 40 + (i % 3) * 26;
      const x = ((i * 211 + game.t * 900) % (WW + 200)) - 100;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
    }
  }

  drawForeground();

  if (!P.vig) {
    const vg = ctx.createRadialGradient(WW / 2, VH * 0.45, VH * 0.28, WW / 2, VH * 0.5, VH * 0.86);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.5)');
    P.vig = vg;
  }
  ctx.fillStyle = P.vig;
  ctx.fillRect(-40, -40, WW + 80, VH + 80);
}
// ---------------------------------------------------------------- wallet + shop
const SHOP_KEY = 'zizoRunWallet';
const wallet = (() => {
  const def = { coins: 0, gems: 0, hearts: 0, jump: 0, boost: 0, shield: 0, magnet: 0, owned: ['base', 'black'] };
  try {
    const raw = JSON.parse(localStorage.getItem(SHOP_KEY) || '{}');
    for (const k in def) if (raw[k] !== undefined) def[k] = raw[k];
  } catch (e) {}
  if (!Array.isArray(def.owned) || !def.owned.length) def.owned = ['base', 'black'];
  const clean = {};
  for (const k in def) clean[k] = def[k];
  return clean;
})();
let walletDirty = false, walletT = 0;
function saveWallet() {
  try { localStorage.setItem(SHOP_KEY, JSON.stringify(wallet)); } catch (e) {}
  walletDirty = false;
}
function walletFlush(dt) {
  if (!walletDirty) return;
  walletT += dt;
  if (walletT > 0.7) { walletT = 0; saveWallet(); }
}
function bankRun() { saveWallet(); }
function outfitOwned(id) { return wallet.owned.indexOf(id) >= 0; }

const SHOP_ITEMS = [
  { id: 'heart', key: 'hearts', icon: '❤️', name: 'قلب زيادة', desc: 'قلب زيادة معاك على الطول', cost: { coins: 150 }, max: 2, count: () => wallet.hearts },
  { id: 'jump', icon: '⬆️', name: 'تربو أقوى', desc: 'التربو يبقى أطول وأسرع', cost: { coins: 220 }, max: 3, count: () => wallet.jump },
  { id: 'boost', icon: '🚀', name: 'تربو في الأول', desc: 'تربو في أول الجولة الجاية', cost: { coins: 110 }, max: 0, count: () => wallet.boost },
  { id: 'shield', icon: '🛡️', name: 'درع', desc: 'يصد أول خبطة في الجولة الجاية', cost: { coins: 130 }, max: 0, count: () => wallet.shield },
  { id: 'magnet', icon: '🧲', name: 'مغناطيس', desc: 'يجمع الدهب لوحده في الجولة الجاية', cost: { coins: 110 }, max: 0, count: () => wallet.magnet }
];

const OUTFIT_PRICE = { base: null, black: null, red: { gems: 4 }, green: { gems: 6 }, white: { gems: 8 } };

function canAfford(c) {
  if (!c) return true;
  return wallet.coins >= (c.coins || 0) && wallet.gems >= (c.gems || 0);
}
function priceText(c) {
  if (!c) return 'مجاناً';
  const p = [];
  if (c.coins) p.push(c.coins + ' دهب');
  if (c.gems) p.push(c.gems + ' جواهر');
  return p.join(' + ');
}
function payFor(c) {
  wallet.coins -= (c.coins || 0);
  wallet.gems -= (c.gems || 0);
  saveWallet();
}
function buyItem(id) {
  const it = SHOP_ITEMS.find((x) => x.id === id);
  if (!it) return;
  if (it.max && it.count() >= it.max) return;
  if (!canAfford(it.cost)) return;
  payFor(it.cost);
  wallet[it.key || it.id] += 1;
  saveWallet();
  AudioKit.power();
  paintShop();
}
function buyOutfit(idx) {
  const o = OUTFITS[idx];
  if (!o) return;
  if (outfitOwned(o.id)) { selectOutfit(idx); paintShop(); return; }
  const c = OUTFIT_PRICE[o.id];
  if (!canAfford(c)) return;
  payFor(c);
  wallet.owned.push(o.id);
  saveWallet();
  AudioKit.levelup();
  selectOutfit(idx);
  paintShop();
}

function applyPerks() {
  game.maxHearts = 3 + wallet.hearts;
  game.lives = game.maxHearts;
  game.boostT = 0;
  if (wallet.boost > 0) { wallet.boost -= 1; game.boostT = 20; }
  if (wallet.shield > 0) { wallet.shield -= 1; game.shield = 10; }
  if (wallet.magnet > 0) { wallet.magnet -= 1; game.magnet = 15; }
  saveWallet();
}

// ---------------------------------------------------------------- shop ui
let shopOpen = false;
let shopFrom = 'menu';

function openShop(from) {
  shopFrom = from || 'menu';
  shopOpen = true;
  paintShop();
  if (shopFrom === 'over') show(overEl, false); else show(menuEl, false);
  show(pauseEl, false); show(upEl, false);
  show($('shop'), true);
  AudioKit.unlock();
  AudioKit.coin();
}
function closeShop() {
  shopOpen = false;
  show($('shop'), false);
  if (shopFrom === 'over') { show(overEl, true); }
  else { show(menuEl, true); drawPickerThumbs(); }
}

function paintShop() {
  const cEl = $('shopCoins'), gEl = $('shopGems');
  if (cEl) cEl.textContent = String(wallet.coins);
  if (gEl) gEl.textContent = String(wallet.gems);
  const host = $('shopList');
  if (!host) return;
  host.innerHTML = '';

  const mkBtn = (label, cls, disabled, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'buy' + (cls ? ' ' + cls : '');
    b.textContent = label;
    b.disabled = !!disabled;
    if (!disabled) b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); });
    return b;
  };
  const addRow = (icon, name, desc, right) => {
    const d = document.createElement('div');
    d.className = 'sitem';
    const ic = document.createElement('div'); ic.className = 'ico'; ic.textContent = icon;
    const tx = document.createElement('div'); tx.className = 'txt';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = name;
    const ds = document.createElement('div'); ds.className = 'ds'; ds.textContent = desc;
    tx.appendChild(nm); tx.appendChild(ds);
    d.appendChild(ic); d.appendChild(tx); d.appendChild(right);
    host.appendChild(d);
  };

  SHOP_ITEMS.forEach((it) => {
    const n = it.count();
    const maxed = it.max && n >= it.max;
    const sub = it.max ? (it.desc + ' · ' + n + '/' + it.max) : (it.desc + (n > 0 ? ' · عندك ' + n : ''));
    let btn;
    if (maxed) btn = mkBtn('خلص', 'ok', true);
    else btn = mkBtn(priceText(it.cost), '', !canAfford(it.cost), () => buyItem(it.id));
    addRow(it.icon, it.name, sub, btn);
  });

  OUTFITS.forEach((o, idx) => {
    const price = OUTFIT_PRICE[o.id];
    const owned = outfitOwned(o.id);
    let btn;
    if (owned && idx === outfitIdx) btn = mkBtn('مختار', 'ok', true);
    else if (owned) btn = mkBtn('البس', '', false, () => buyOutfit(idx));
    else btn = mkBtn(priceText(price), '', !canAfford(price), () => buyOutfit(idx));
    addRow('👕', 'طقم ' + o.name, owned ? 'معاك' : 'طقم جديد لزيزو', btn);
  });
}

function initShop() {
  const b1 = $('menuShop'), b2 = $('overShop'), b3 = $('shopClose');
  if (b1) b1.addEventListener('click', (e) => { e.stopPropagation(); openShop('menu'); });
  if (b2) b2.addEventListener('click', (e) => { e.stopPropagation(); openShop('over'); });
  if (b3) b3.addEventListener('click', (e) => { e.stopPropagation(); closeShop(); });
  window.addEventListener('pagehide', () => { if (walletDirty) saveWallet(); });
  paintShop();
}
// ---------------------------------------------------------------- screens
function show(el, on) { if (el) el.classList.toggle('on', on); }

function startRun() {
  AudioKit.unlock();
  resetRun();
  state = S.play;
  syncSteerUI();
  show(menuEl, false); show(pauseEl, false); show(overEl, false); show(upEl, false);
  hud.classList.add('on');
  AudioKit.start();
  Music.start(ENVS[game.cfg.env].music);
  elScore.textContent = '0'; elCoins.textContent = '0'; elGems.textContent = '0';
  paintPowers();
  last = performance.now();
  acc = 0;
  try { history.pushState({ zr: 'play' }, ''); } catch (e) {}
}

function pauseGame() {
  if (state !== S.play) return;
  state = S.pause;
  game.steer = 0;
  syncSteerUI();
  show(pauseEl, true);
}
function resumeGame() {
  if (state !== S.pause) return;
  state = S.play;
  syncSteerUI();
  show(pauseEl, false);
  last = performance.now();
  acc = 0;
}
function endRun() {
  state = S.over;
  syncSteerUI();
  bankRun();
  game.dead = true;
  game.newBest = game.score > game.best;
  if (game.newBest) { game.best = game.score; localStorage.setItem('zizoRunBest', String(game.best)); }
  $('finalScore').textContent = String(game.score);
  $('finalCoins').textContent = String(game.coins);
  $('finalGems').textContent = String(game.gems);
  $('finalBest').textContent = String(game.best);
  $('finalLevel').textContent = String(game.level);
  $('newBest').style.display = game.newBest ? 'block' : 'none';
  hud.classList.remove('on');
  show(overEl, true);
  Music.stop();
  AudioKit.over();
  if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
}
function goHome() {
  state = S.menu;
  syncSteerUI();
  bankRun();
  game.menuScroll = 0;
  show(pauseEl, false); show(overEl, false); show(upEl, false); show(menuEl, true);
  hud.classList.remove('on');
  Music.stop();
  $('menuBest').textContent = String(game.best);
  $('menuLevel').textContent = String(game.bestLevel);
  game.obstacles = []; game.pickups = []; game.enemies = []; game.parts = []; game.pops = [];
  game.y = 0; game.vy = 0; game.onGround = true;
  setEnvKey('street');
}

// ---------------------------------------------------------------- input
let last = performance.now();
let acc = 0;
const STEP = 1 / 60;
let frozen = false;

function isUI(t) {
  return !!(t && t.closest && t.closest('button'));
}

document.addEventListener('pointerdown', (e) => {
  if (shopOpen) return;
  if (isUI(e.target)) return;
  if (state === S.menu) { startRun(); return; }
  if (state === S.over) return;
  if (state === S.pause) return;
  if (state === S.up) return;
  jumpPress();
}, { passive: true });

document.addEventListener('pointerup', () => { jumpRelease(); }, { passive: true });
document.addEventListener('pointercancel', () => {}, { passive: true });

window.addEventListener('keydown', (e) => {
  if (shopOpen) { if (e.code === 'Escape') closeShop(); return; }
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    if (state === S.menu) startRun();
    else if (state === S.play) jumpPress();
    else if (state === S.pause) resumeGame();
  }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') { if (state === S.play) game.steer = -1; }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { if (state === S.play) game.steer = 1; }
  if (e.code === 'KeyV') { if (state === S.play || state === S.menu) cycleVehicle(); }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === S.play) pauseGame();
    else if (state === S.pause) resumeGame();
  }
});

$('vehBtn').addEventListener('click', (ev) => { ev.stopPropagation(); cycleVehicle(); });
(function wireSteer() {
  const L = $('steerL'), R2 = $('steerR');
  const set = (v) => { game.steer = v; };
  [[L, -1], [R2, 1]].forEach((pair) => {
    const btn = pair[0], dir = pair[1];
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); set(dir); });
    btn.addEventListener('pointerup', () => set(0));
    btn.addEventListener('pointerleave', () => set(0));
    btn.addEventListener('pointercancel', () => set(0));
  });
})();

window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD') game.steer = 0;
});

$('playBtn').addEventListener('click', startRun);
$('againBtn').addEventListener('click', startRun);
$('resumeBtn').addEventListener('click', resumeGame);
$('restartBtn').addEventListener('click', startRun);
$('homeBtn').addEventListener('click', goHome);
$('overHomeBtn').addEventListener('click', goHome);
$('pauseBtn').addEventListener('click', pauseGame);
$('nextBtn').addEventListener('click', nextLevel);

function paintSound() {
  document.querySelectorAll('.s-on').forEach((e) => { e.style.display = AudioKit.muted ? 'none' : 'block'; });
  document.querySelectorAll('.s-off').forEach((e) => { e.style.display = AudioKit.muted ? 'block' : 'none'; });
  const m = $('menuSound');
  if (m) m.textContent = 'الصوت: ' + (AudioKit.muted ? 'مقفول' : 'مفتوح');
}
function toggleSound() {
  AudioKit.muted = !AudioKit.muted;
  paintSound();
  if (!AudioKit.muted) { AudioKit.unlock(); AudioKit.coin(); }
}
$('soundBtn2').addEventListener('click', toggleSound);
$('menuSound').addEventListener('click', toggleSound);

// back button stays inside the game
window.addEventListener('popstate', () => {
  if (state === S.play) {
    pauseGame();
    try { history.pushState({ zr: 'play' }, ''); } catch (e) {}
  } else if (state === S.pause) {
    resumeGame();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === S.play) pauseGame();
});

// ---------------------------------------------------------------- loop
function frame(now) {
  const dtReal = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!frozen) {
    acc += dtReal;
    let guard = 0;
    while (acc >= STEP && guard < 5) { update(STEP); acc -= STEP; guard++; }
    if (guard >= 5) acc = 0;
    render();
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
function boot() {
  resize();
  $('menuBest').textContent = String(game.best);
  $('menuLevel').textContent = String(game.bestLevel);
  renderHearts();
  paintSound();
  paintPowers();
  initShop();
  buildVehicleThumbs();
  paintVehBtn();
  syncSteerUI();
  try { document.fonts.load('700 22px Almarai'); document.fonts.load('400 17px Almarai'); } catch (e) {}
  requestAnimationFrame((t) => { last = t; frame(t); });
  if ('serviceWorker' in navigator && /[?&]dev/.test(location.search)) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/[?&]dev/.test(location.search)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
  hero.addEventListener('load', () => { setTimeout(drawPickerThumbs, 0); });
  if (heroReady) setTimeout(drawPickerThumbs, 0);

  // capture + debug hooks
  window.__zr = {
    game,
    startRun, pauseGame, resumeGame, goHome, nextLevel,
    state: () => state,
    freeze: (v) => { frozen = !!v; if (!v) { last = performance.now(); acc = 0; } },
    step: (dt) => { update(dt || 1 / 30); render(); },
    auto: (v) => { autoPlay = !!v; },
    setLevel: (n) => {
      game.level = Math.max(1, n | 0);
      game.cfg = levelCfg(game.level);
      game.goalDist = game.cfg.goal * METER;
      game.levelStart = game.dist;
      game.levelDist = 0;
      game.hits = 0;
      game.obstacles = []; game.pickups = []; game.enemies = [];
      game.nextSpawn = game.dist + WW + 240;
      game.speed = Math.max(SPEED0, game.cfg.speedMax * 0.6);
      setEnvKey(game.cfg.env);
      paintLevel();
      Music.setEnv(ENVS[game.cfg.env].music);
    },
    completeNow: () => { game.levelDist = game.goalDist; completeLevel(); },
    outfit: (i) => selectOutfit(i),
    vehicles: VEHICLES,
    veh: () => veh(),
    pick: (i) => selectVehicle(i, true),
    cycle: () => cycleVehicle(),
    steer: (v) => { game.steer = v; },
    setLives: (n) => { game.lives = Math.max(1, n | 0); renderHearts(); },
    spawn: (k) => addObstacle(game.dist + WW * 0.55, k),
    kinds: () => env().obst.slice(),
    wallet: () => wallet,
    shop: (f) => openShop(f || 'menu'),
    jump: () => jumpPress(),
    cfg: levelCfg
  };
}


// ===== ROAD BUILD: top_a.js =====

// ================================================================ TOP-DOWN ROAD BUILD
// The whole world section above is the side-scroller. Everything below re-implements
// the world as a vertical race track seen from above and behind: the player drives up
// the screen, the road runs to the horizon, and traffic comes down at him.
// Function declarations are reassigned, so the shop, wallet, hearts, level flow,
// audio, outfits and menu keep working untouched.

const HORIZON = 330;            // screen y of the horizon in world units
const VIEW_K = 1500;            // depth curve: s = K / (K + d)
const VIEW_D = 4600;            // furthest drawn distance
const LANES = 3;
const LANE_U = 0.66;            // lane centre in road coords (-1..1)
const ROAD_HALF = 0.44;         // half road width as a fraction of WW at the player
const PLAYER_Y = 862;           // player's y on screen
const PLAYER_U_MAX = 0.80;

let CX = 231, PLAYER_S = 1, camX = 0;
function layoutRoad() {
  CX = WW / 2;
  PLAYER_S = 1;
}
function proj(d) {
  const s = VIEW_K / (VIEW_K + Math.max(-VIEW_K * 0.78, d));
  return { s, y: HORIZON + (PLAYER_Y - HORIZON) * s, half: ROAD_HALF * WW * s };
}
function roadX(u, d) { const p = proj(d); return CX + u * p.half - camX; }

// ---- vehicle handling on a road (lateral feel replaces the old jump feel)
const ROAD_VEH = {
  foot:    { lat: 3.0, maxU: 1.55, boost: 1.0, halfU: 0.055, halfD: 90 },
  bike:    { lat: 3.4, maxU: 1.90, boost: 1.34, halfU: 0.052, halfD: 85 },
  car:     { lat: 1.7, maxU: 1.15, boost: 1.18, halfU: 0.078, halfD: 120 },
  bicycle: { lat: 2.7, maxU: 1.50, boost: 1.10, halfU: 0.048, halfD: 80 }
};
function rv() { return ROAD_VEH[veh().id] || ROAD_VEH.foot; }

// ---- traffic that comes at him
const TRAFFIC = {
  taxi:     { w: 0.20, d: 150, vz: 260, col: '#e8c04a', kind: 'taxi' },
  microbus: { w: 0.24, d: 210, vz: 150, col: '#d8dbe6', kind: 'microbus' },
  lorry:    { w: 0.28, d: 300, vz: 90, col: '#6b7ea8', kind: 'lorry' },
  tuk:      { w: 0.15, d: 110, vz: 120, col: '#3fae8a', kind: 'tuk' }
};

// ---- init that the old resetRun does not know about
function roadReset() {
  game.u = 0; game.uV = 0; game.laneT = 0;
  // the shop's "start boost" item used to last a whole jump arc; on the road it is a launch burst
  game.boostT = game.boostT > 0 ? 1.8 : 0;
  game.obstacles = []; game.pickups = []; game.enemies = [];
  game.dash = 0;
}
const _resetRun = resetRun;
resetRun = function () {
  _resetRun();
  roadReset();
};

// ---------------------------------------------------------------- spawning
function spawnRoad(kind, u, d, extra) {
  const o = Object.assign({ kind, u, d, dep: 60, taken: false, hit: false, phase: Math.random() * 6.28 }, extra || {});
  if (kind === 'coin' || kind === 'gem' || kind === 'heart' || kind === 'shield' || kind === 'magnet') {
    game.pickups.push(o);
  } else if (kind === 'traffic') {
    game.enemies.push(o);
  } else {
    game.obstacles.push(o);
  }
  return o;
}

const OBST_ROAD = {
  pothole:  { w: 0.13, d: 60 }, barrier: { w: 0.22, d: 34 }, cone: { w: 0.09, d: 34 },
  crate:   { w: 0.13, d: 60 }, bin:     { w: 0.12, d: 60 },
  sack:    { w: 0.16, d: 52 }, basket:  { w: 0.14, d: 52 }, roll: { w: 0.16, d: 60 },
  jar:     { w: 0.10, d: 44 }, stack:   { w: 0.16, d: 66 },
  netpile: { w: 0.18, d: 44 }, bench:   { w: 0.20, d: 40 }, railing: { w: 0.22, d: 34 },
  icebox:  { w: 0.14, d: 52 }, bollard: { w: 0.08, d: 30 },
  dune:    { w: 0.24, d: 60 }, thorn:   { w: 0.14, d: 40 }, log: { w: 0.20, d: 44 },
  rock:    { w: 0.17, d: 52 }, cactus:  { w: 0.10, d: 40 }, deadpalm: { w: 0.11, d: 40 }
};

spawnPattern = function () {
  const cfg = game.cfg;
  const e = env();
  const hard = Math.min(1, Math.max(0, (game.speed - SPEED0) / Math.max(1, cfg.speedMax - SPEED0)));
  const base = game.dist + VIEW_D * 0.95;
  const laneU = () => (Math.floor(Math.random() * LANES) - 1) * LANE_U;
  const r = Math.random();

  if (r < 0.30 + cfg.enemies * 0.34) {
    // oncoming traffic in a lane, sometimes a second one
    const keys = ['taxi', 'microbus', 'tuk', 'lorry'];
    const k = keys[Math.floor(Math.random() * keys.length)];
    const t = TRAFFIC[k];
    const u = laneU();
    spawnRoad('traffic', u, base, { w: t.w, dep: t.d, vz: t.vz + hard * 90, tk: k });
    if (Math.random() < 0.35 + hard * 0.2) {
      const u2 = u === 0 ? LANE_U : 0;
      spawnRoad('traffic', u2, base + 260, { w: t.w, dep: t.d, vz: t.vz + hard * 80, tk: k });
    }
    if (Math.random() < 0.4) {
      const cu = laneU();
      for (let i = 0; i < 4; i++) spawnRoad('coin', cu, base - 220 + i * 130, {});
    }
    game.nextSpawn = base + 900 + Math.random() * 500 - hard * 200;
    return;
  }
  if (r < 0.52) {
    // a road hazard in one lane
    const list = e.obst;
    const kind = list[Math.floor(Math.random() * list.length)];
    const o = OBST_ROAD[kind] || OBST_ROAD.crate;
    spawnRoad(kind, laneU(), base, { w: o.w, dep: o.d });
    if (Math.random() < 0.45) {
      const cu = laneU();
      for (let i = 0; i < 3; i++) spawnRoad('coin', cu, base - 160 + i * 140, {});
    }
    game.nextSpawn = base + 820 + Math.random() * 560;
  } else if (r < 0.70) {
    // a wall of hazards across two lanes, one gap
    const gap = Math.floor(Math.random() * LANES);
    for (let i = 0; i < LANES; i++) {
      if (i === gap) continue;
      const kind = e.obst[Math.floor(Math.random() * e.obst.length)];
      const o = OBST_ROAD[kind] || OBST_ROAD.crate;
      spawnRoad(kind, (i - 1) * LANE_U, base, { w: o.w, dep: o.d });
    }
    const cu = (gap - 1) * LANE_U;
    for (let i = 0; i < 4; i++) spawnRoad('coin', cu, base - 120 + i * 130, {});
    game.nextSpawn = base + 1000 + Math.random() * 500;
  } else if (r < 0.86) {
    // coin run down a lane, sometimes with a gem at the end
    const cu = laneU();
    const n = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) spawnRoad('coin', cu, base - 300 + i * 140, {});
    if (Math.random() < 0.4) spawnRoad('gem', cu, base - 300 + n * 140, {});
    game.nextSpawn = base + 780 + Math.random() * 420;
  } else {
    const kinds = ['gem', 'heart', 'shield', 'magnet'];
    spawnRoad(kinds[Math.floor(Math.random() * kinds.length)], laneU(), base, {});
    game.nextSpawn = base + 1100 + Math.random() * 520;
  }
};

// ---------------------------------------------------------------- input
jumpPress = function () {
  if (state === S.menu) { startRun(); return; }
  if (state !== S.play) return;
  // tap = a short burst of speed, the road version of the old jump
  if (game.boostT <= 0) {
    game.boostT = 0.95 + (wallet.jump || 0) * 0.18;
    AudioKit.jump();
    puff(roadX(game.u, 40), PLAYER_Y - 10, 7, { col: 'rgba(255,220,150,', up: 90, spread: 120, size: 0.9, grav: 40 });
  }
};
jumpRelease = function () {};
doJump = function () { jumpPress(); };

autoDrive = function () {
  if (state !== S.play) return;
  // look ahead for the nearest thing in the player's path and steer around it
  let best = null, bestD = 1e9;
  const scan = (list) => {
    for (const o of list) {
      if (o.hit || o.taken) continue;
      if (o.d < 60 || o.d > 1500) continue;
      if (Math.abs(o.u - game.u) > (o.w || 0.1) * 0.5 + 0.10) continue;
      if (o.d < bestD) { bestD = o.d; best = o; }
    }
  };
  scan(game.obstacles); scan(game.enemies);
  if (!best) {
    // nothing in the way: drift over to the nearest coin
    let coin = null, cd = 1e9;
    for (const p of game.pickups) {
      if (p.taken || p.kind !== 'coin') continue;
      if (p.d < 90 || p.d > 1100) continue;
      if (p.d < cd) { cd = p.d; coin = p; }
    }
    if (coin && Math.abs(coin.u - game.u) > 0.10) game.steer = coin.u > game.u ? 1 : -1;
    else game.steer = 0;
    return;
  }
  const dir = best.u > game.u ? -1 : 1;
  let target = game.u + dir * 0.9;
  if (target > 0.9) target = game.u - 0.9;
  if (target < -0.9) target = game.u + 0.9;
  game.steer = target > game.u ? 1 : -1;
};

// ---------------------------------------------------------------- update
update = function (dt) {
  CX = WW / 2;
  game.t += dt;
  Music.tick();

  if (state === S.menu) {
    game.menuScroll += dt * 150;
    game.runPhase += dt * 9;
    game.dist += dt * 260;          // keep the road moving behind the menu
    return;
  }
  if (state !== S.play) return;

  if (autoPlay) autoDrive();

  const cfg = game.cfg;
  const VV = veh();
  const RV = rv();
  const boost = game.boostT > 0 ? RV.boost : 1;
  game.speed = Math.min(cfg.speedMax * VV.spd * boost, game.speed + SPEED_ACC * VV.spd * dt);
  const v = game.speed;
  game.dist += v * dt;
  game.levelDist = game.dist - game.levelStart;
  game.boostT = Math.max(0, game.boostT - dt);
  game.dash = (game.dash + v * dt * 0.5) % 240;

  // lateral
  const steer = game.steer;
  game.uV += steer * RV.lat * dt * 1.9;
  if (!steer) game.uV *= Math.pow(0.0009, dt);
  game.uV = Math.max(-RV.maxU, Math.min(RV.maxU, game.uV));
  game.u += game.uV * dt;
  if (game.u > PLAYER_U_MAX) { game.u = PLAYER_U_MAX; game.uV *= -0.25; }
  if (game.u < -PLAYER_U_MAX) { game.u = -PLAYER_U_MAX; game.uV *= -0.25; }
  game.px = game.u * ROAD_HALF * WW;
  camX = game.px * 0.55;   // the chase camera follows him, so the road slides under the bike

  game.invuln = Math.max(0, game.invuln - dt);
  game.shield = Math.max(0, game.shield - dt);
  walletFlush(dt);
  game.magnet = Math.max(0, game.magnet - dt);
  game.shake *= Math.pow(0.002, dt);

  // exhaust / tyre dust behind the machine
  if (Math.random() < dt * (mounted() ? 34 : 20)) {
    puff(roadX(game.u, -20) + (Math.random() - 0.5) * 30, PLAYER_Y + 16, 1, {
      col: VV.id === 'car' ? 'rgba(190,190,205,' : 'rgba(235,205,170,',
      up: -30, spread: 50, size: 0.8, grav: -30
    });
  }

  // spawn ahead
  const nearGoal = game.levelDist > game.goalDist - 900;
  if (!nearGoal) {
    while (game.nextSpawn < game.dist + VIEW_D) spawnPattern();
  }

  const PU = rv().halfU, PD = rv().halfD;

  // obstacles
  for (let i = game.obstacles.length - 1; i >= 0; i--) {
    const o = game.obstacles[i];
    o.d -= v * dt;
    if (o.d < -240) { game.obstacles.splice(i, 1); continue; }
    if (o.hit) continue;
    if (Math.abs(o.u - game.u) > (o.w * 0.5 + PU) || Math.abs(o.d) > (o.dep * 0.5 + PD)) continue;
    o.hit = true;
    if (game.shield > 0) {
      game.shield = 0; game.shake = 10; AudioKit.power();
      puff(roadX(o.u, 0), proj(o.d).y, 14, { col: 'rgba(150,220,255,', up: 200, spread: 200, size: 1.1, grav: 300 });
      popText(roadX(o.u, 0), proj(o.d).y - 20, 'الدرع اتكسر', '#a8e4ff');
      continue;
    }
    if (game.invuln > 0) continue;
    if (game.armor > 0) {
      game.armor--; game.shake = 12; game.speed = Math.max(SPEED0, game.speed * 0.88); AudioKit.hit();
      puff(roadX(o.u, 0), proj(o.d).y, 13, { col: 'rgba(255,220,140,', up: 200, spread: 200, size: 1, grav: 300 });
      popText(roadX(o.u, 0), proj(o.d).y - 18, 'خبطة اتستحملت', '#ffd98a');
      if (navigator.vibrate) navigator.vibrate(35);
      continue;
    }
    game.lives -= VV.dmg;
    game.hits++;
    renderHearts();
    game.invuln = 1.5;
    game.shake = 16;
    game.speed = Math.max(SPEED0, game.speed * 0.7);
    AudioKit.hit();
    puff(roadX(o.u, 0), proj(o.d).y, 16, { col: 'rgba(255,150,90,', up: 240, spread: 240, size: 1.15, grav: 400 });
    if (navigator.vibrate) navigator.vibrate(60);
    if (game.lives <= 0) { endRun(); return; }
  }

  // traffic
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];
    e.d -= (v + (e.vz || 0)) * dt;
    e.phase += dt * 4;
    if (e.d < -260) { game.enemies.splice(i, 1); continue; }
    if (Math.abs(e.u - game.u) > (e.w * 0.5 + PU) || Math.abs(e.d) > (e.dep * 0.5 + PD)) continue;
    if (game.invuln > 0) continue;
    if (game.shield > 0) {
      game.shield = 0; AudioKit.power();
      puff(roadX(e.u, 0), proj(e.d).y, 12, { col: 'rgba(150,220,255,', up: 200, spread: 190, size: 1.1, grav: 300 });
      popText(roadX(e.u, 0), proj(e.d).y - 20, 'الدرع اتكسر', '#a8e4ff');
      game.enemies.splice(i, 1);
      continue;
    }
    if (game.armor > 0) {
      game.armor--; game.shake = 12; game.speed = Math.max(SPEED0, game.speed * 0.88); AudioKit.hit();
      puff(roadX(e.u, 0), proj(e.d).y, 13, { col: 'rgba(255,220,140,', up: 200, spread: 200, size: 1, grav: 300 });
      popText(roadX(e.u, 0), proj(e.d).y - 18, 'خبطة اتستحملت', '#ffd98a');
      game.enemies.splice(i, 1);
      if (navigator.vibrate) navigator.vibrate(35);
      continue;
    }
    game.lives -= VV.dmg;
    game.hits++;
    renderHearts();
    game.invuln = 1.5;
    game.shake = 16;
    game.speed = Math.max(SPEED0, game.speed * 0.72);
    AudioKit.hit();
    puff(roadX(e.u, 0), proj(e.d).y, 14, { col: 'rgba(255,150,90,', up: 230, spread: 220, size: 1.1, grav: 380 });
    game.enemies.splice(i, 1);
    if (navigator.vibrate) navigator.vibrate(60);
    if (game.lives <= 0) { endRun(); return; }
  }

  // pickups
  const magnetOn = game.magnet > 0;
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const p = game.pickups[i];
    p.d -= v * dt;
    if (p.d < -160) { game.pickups.splice(i, 1); continue; }
    p.phase += dt * 5;
    if (magnetOn && p.kind === 'coin' && p.d > -60 && p.d < 900) {
      p.u += (game.u - p.u) * dt * 2.4;
      p.d -= 320 * dt;
    }
    const pj = proj(p.d);
    const dx = (p.u - game.u) * pj.half;
    if (!p.taken && Math.abs(dx) < 54 && Math.abs(p.d) < 105) {
      p.taken = true;
      game.pickups.splice(i, 1);
      const px = roadX(p.u, p.d), py = pj.y;
      if (p.kind === 'coin') {
        game.coins++; wallet.coins += 1; walletDirty = true;
        AudioKit.coin();
        puff(px, py, 5, { col: 'rgba(255,215,130,', up: 120, spread: 90, size: 0.9, grav: 60 });
        popText(px + 6, py - 26, '+10');
      } else if (p.kind === 'gem') {
        game.gems++; wallet.gems += 1; walletDirty = true; game.bonus += 40;
        AudioKit.gem();
        puff(px, py, 10, { col: 'rgba(140,220,255,', up: 160, spread: 140, size: 1, grav: 100 });
        popText(px + 6, py - 26, '+50', '#a8e4ff');
      } else if (p.kind === 'heart') {
        if (game.lives < Math.max(5, game.maxHearts || 3)) game.lives++;
        renderHearts(); AudioKit.heart();
        popText(px, py - 26, 'قلب +', '#ff8fa0');
      } else if (p.kind === 'shield') {
        game.shield = 8; AudioKit.power();
        popText(px, py - 26, 'درع', '#a8e4ff');
      } else if (p.kind === 'magnet') {
        game.magnet = 8; AudioKit.power();
        popText(px, py - 26, 'مغناطيس', '#ffd98a');
      }
    }
  }

  // particles + popups
  for (let i = game.parts.length - 1; i >= 0; i--) {
    const p = game.parts[i];
    p.age += dt;
    if (p.age > p.life) { game.parts.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.grav * dt;
  }
  for (let i = game.pops.length - 1; i >= 0; i--) {
    const p = game.pops[i];
    p.age += dt; p.y -= 42 * dt;
    if (p.age > p.life) game.pops.splice(i, 1);
  }

  // hud
  game.score = Math.floor(game.dist / METER) + game.coins * 10 + game.gems * 40 + game.bonus;
  const sc = String(game.score);
  if (elScore.textContent !== sc) elScore.textContent = sc;
  const cc = String(game.coins);
  if (elCoins.textContent !== cc) elCoins.textContent = cc;
  const gc = String(game.gems);
  if (elGems.textContent !== gc) elGems.textContent = gc;
  const pct = Math.min(100, (game.levelDist / game.goalDist) * 100);
  elLvlFill.style.width = pct.toFixed(1) + '%';

  hudT += dt;
  if (hudT > 0.2) { hudT = 0; paintPowers(); }

  if (game.levelDist >= game.goalDist) completeLevel();
};

paintPowers = function () {
  if (!elPowers) return;
  const parts = [];
  if (game.armor > 0) parts.push('<span class="pill gold">بودي <b>' + game.armor + '</b></span>');
  if (game.shield > 0) parts.push('<span class="pill blue">درع <b>' + Math.ceil(game.shield) + '</b></span>');
  if (game.magnet > 0) parts.push('<span class="pill gold">مغناطيس <b>' + Math.ceil(game.magnet) + '</b></span>');
  if (game.boostT > 0) parts.push('<span class="pill gold">تيربو <b>' + Math.ceil(game.boostT) + '</b></span>');
  const html = parts.join('');
  if (elPowers.innerHTML !== html) elPowers.innerHTML = html;
};


// ===== ROAD BUILD: top_b.js =====

// ---------------------------------------------------------------- chase-camera road art
layersFor = function () { return {}; };
buildLayers = function () {};

function skyPaint() {
  const e = env();
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 30);
  for (const [t, c] of e.sky) g.addColorStop(t, c);
  ctx.fillStyle = g;
  ctx.fillRect(-60, -40, WW + 120, HORIZON + 60);
  const n = e.stars | 0;
  for (let i = 0; i < n; i++) {
    const r1 = mulberry(i * 7 + 3), r2 = mulberry(i * 13 + 11);
    const x = r1() * WW, y = r2() * HORIZON * 0.78;
    const tw = 0.35 + 0.45 * Math.abs(Math.sin(game.t * 1.6 + i));
    ctx.fillStyle = 'rgba(255,240,220,' + (tw * 0.7).toFixed(2) + ')';
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  if (e.moon) {
    const mx = e.moon.x * WW, my = e.moon.y, mr = e.moon.r;
    const gl = ctx.createRadialGradient(mx, my, mr * 0.3, mx, my, mr * 2.3);
    gl.addColorStop(0, 'rgba(255,248,225,.24)');
    gl.addColorStop(1, 'rgba(255,248,225,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(mx, my, mr * 2.3, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6de';
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(226,214,180,.30)';
    ctx.beginPath(); ctx.arc(mx - mr * 0.25, my - mr * 0.2, mr * 0.22, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.3, my + mr * 0.25, mr * 0.16, 0, 7); ctx.fill();
  }
  if (e.sun) {
    const sx = e.sun.x * WW, sy = e.sun.y + 140, sr = e.sun.r * 0.4;
    const gs = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
    gs.addColorStop(0, e.sun.c1); gs.addColorStop(0.45, e.sun.c2); gs.addColorStop(1, e.sun.c3);
    ctx.fillStyle = gs;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill();
  }
}

function skyline() {
  const e = env();
  const key = e.key;
  const baseY = HORIZON + 4;
  const layers = [
    { step: 92, hmin: 10, hmax: 34, par: 0.016, col: 'rgba(18,20,44,.88)', win: 0 },
    { step: 64, hmin: 14, hmax: 54, par: 0.038, col: 'rgba(9,10,24,.97)', win: 1 }
  ];
  for (const L of layers) {
    const span = L.step * 6;
    const o = (game.dist * L.par) % span;
    const startIdx = Math.floor((game.dist * L.par) / L.step);
    for (let i = -1; i < WW / L.step + 2; i++) {
      const seed = mulberry((startIdx + i) * 37 + L.step);
      const x = i * L.step - o;
      if (key === 'desert') {
        const h = L.hmin + seed() * L.hmax;
        ctx.fillStyle = L.col;
        ctx.beginPath();
        ctx.moveTo(x - L.step, baseY);
        ctx.quadraticCurveTo(x + L.step * 0.5, baseY - h * 1.4, x + L.step * 2, baseY);
        ctx.fill();
        continue;
      }
      const h = L.hmin + seed() * L.hmax;
      const bw = L.step * (0.62 + seed() * 0.34);
      ctx.fillStyle = L.col;
      ctx.fillRect(x, baseY - h, bw, h);
      if (seed() > 0.72) ctx.fillRect(x + bw * 0.35, baseY - h - 7, bw * 0.24, 7);
      if (L.win) {
        for (let wy = baseY - h + 6; wy < baseY - 5; wy += 10) {
          for (let wx = x + 4; wx < x + bw - 4; wx += 8) {
            if (seed() > 0.58) {
              ctx.fillStyle = 'rgba(255,198,112,.32)';
              ctx.fillRect(wx, wy, 2.6, 3);
              ctx.fillStyle = L.col;
            }
          }
        }
      }
    }
  }
  const hz = ctx.createLinearGradient(0, baseY - 30, 0, baseY + 30);
  hz.addColorStop(0, 'rgba(255,176,116,0)');
  hz.addColorStop(0.5, 'rgba(255,168,108,.16)');
  hz.addColorStop(1, 'rgba(255,168,108,0)');
  ctx.fillStyle = hz;
  ctx.fillRect(-40, baseY - 30, WW + 80, 60);
}

// the road polygon, from just behind the camera to the horizon
const ROAD_D0 = -300;
function roadPts() {
  const pts = [];
  const pf = proj(VIEW_D);
  for (let t = 1; t >= 0; t -= 0.25) {
    pts.push([CX - (2 + (pf.half - 2) * (1 - t)) - camX, HORIZON + (pf.y - HORIZON) * (1 - t)]);
  }
  for (let i = 18; i >= 0; i--) {
    const d = ROAD_D0 + (VIEW_D - ROAD_D0) * (i / 18);
    const p = proj(d);
    pts.push([CX - p.half - camX, p.y]);
  }
  for (let i = 0; i <= 18; i++) {
    const d = ROAD_D0 + (VIEW_D - ROAD_D0) * (i / 18);
    const p = proj(d);
    pts.push([CX + p.half - camX, p.y]);
  }
  for (let t = 0; t <= 1; t += 0.25) {
    pts.push([CX + (2 + (pf.half - 2) * (1 - t)) - camX, HORIZON + (pf.y - HORIZON) * (1 - t)]);
  }
  return pts;
}
function roadPath() {
  const pts = roadPts();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function roadPaint() {
  const e = env();
  const dark = { street: '#282d40', souq: '#2d2529', corniche: '#252d3f', desert: '#43362a' }[e.key] || '#282d40';
  const lit = { street: '#565e7c', souq: '#5a4a4d', corniche: '#48566e', desert: '#7b6042' }[e.key] || '#565e7c';
  // ground either side
  const gg = ctx.createLinearGradient(0, HORIZON, 0, CH);
  if (e.key === 'desert') { gg.addColorStop(0, '#4a3a28'); gg.addColorStop(1, '#241c14'); }
  else if (e.key === 'corniche') { gg.addColorStop(0, '#121a24'); gg.addColorStop(1, '#080c12'); }
  else { gg.addColorStop(0, '#111320'); gg.addColorStop(1, '#07080d'); }
  ctx.fillStyle = gg;
  ctx.fillRect(-60, HORIZON, WW + 120, CH - HORIZON + 80);

  // asphalt with depth: darker at the horizon, warmer near the camera
  const g = ctx.createLinearGradient(0, HORIZON, 0, CH + 40);
  g.addColorStop(0, dark);
  g.addColorStop(0.30, dark);
  g.addColorStop(0.72, lit);
  g.addColorStop(1, lit);
  roadPath();
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  roadPath();
  ctx.clip();

  // tonal patches so the surface is not a flat wedge
  for (let d = ROAD_D0; d < VIEW_D; d += 420) {
    const seed = mulberry(Math.floor((d - (game.dist % 420)) / 420) * 91 + 7);
    const a = proj(d), b2 = proj(d + 210);
    if (b2.y >= a.y) continue;
    const u0 = -1 + seed() * 0.9, u1 = u0 + 0.35 + seed() * 0.6;
    ctx.fillStyle = seed() > 0.5 ? 'rgba(255,255,255,' + (0.018 + 0.02 * a.s).toFixed(3) + ')' : 'rgba(0,0,0,' + (0.03 + 0.05 * a.s).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(CX + u0 * a.half - camX, a.y);
    ctx.lineTo(CX + u1 * a.half - camX, a.y);
    ctx.lineTo(CX + u1 * b2.half - camX, b2.y);
    ctx.lineTo(CX + u0 * b2.half - camX, b2.y);
    ctx.closePath(); ctx.fill();
  }
  // kerb blocks
  for (const u of [-1, 1]) {
    for (let d = -((game.dash || 0) % 240); d < VIEW_D; d += 240) {
      const a = proj(d), b2 = proj(d + 120);
      if (b2.y >= a.y) continue;
      ctx.fillStyle = (Math.floor((d + (game.dash || 0)) / 240) % 2)
        ? 'rgba(250,246,232,' + (0.18 + 0.5 * a.s).toFixed(2) + ')'
        : 'rgba(214,78,54,' + (0.16 + 0.42 * a.s).toFixed(2) + ')';
      ctx.beginPath();
      ctx.moveTo(CX + u * a.half - camX, a.y);
      ctx.lineTo(CX + u * (a.half - 0.06 * a.half) - camX, a.y);
      ctx.lineTo(CX + u * (b2.half - 0.06 * b2.half) - camX, b2.y);
      ctx.lineTo(CX + u * b2.half - camX, b2.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // lane dashes, narrowing with distance
  for (const u of [-LANE_U * 0.5, LANE_U * 0.5]) {
    for (let d = -(game.dash || 0); d < VIEW_D; d += 280) {
      const a = proj(d), b2 = proj(d + 140);
      if (b2.y >= a.y) continue;
      ctx.fillStyle = 'rgba(255,250,235,' + Math.min(0.94, 0.34 + 0.58 * a.s).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(CX + (u - 0.020) * a.half - camX, a.y);
      ctx.lineTo(CX + (u + 0.020) * a.half - camX, a.y);
      ctx.lineTo(CX + (u + 0.020) * b2.half - camX, b2.y);
      ctx.lineTo(CX + (u - 0.020) * b2.half - camX, b2.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // finish line
  const left = game.goalDist - game.levelDist;
  if (left > -160 && left < VIEW_D) {
    const a = proj(Math.max(0, left)), b2 = proj(Math.max(0, left) + 80);
    const hh = Math.max(5, a.y - b2.y);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillRect(CX - a.half - camX, a.y - hh, a.half * 2, hh);
    ctx.fillStyle = 'rgba(18,20,28,.9)';
    for (let i = 0; i < 12; i += 2) ctx.fillRect(CX - a.half + (a.half * 2 / 12) * i - camX, a.y - hh, a.half * 2 / 12, hh);
  }
  // haze where the road meets the horizon
  const hz = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 150);
  hz.addColorStop(0, 'rgba(255,170,110,.22)');
  hz.addColorStop(1, 'rgba(255,170,110,0)');
  ctx.fillStyle = hz;
  ctx.fillRect(-40, HORIZON, WW + 80, 150);
  ctx.restore();
}

// lamp posts, railings and palms that rush past
function roadside() {
  const e = env();
  const spacing = 620;
  const off = (game.dist * 0.72) % spacing;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 8; i >= 0; i--) {
      const d = i * spacing - off;
      if (d < -260) continue;
      const p = proj(d);
      if (p.s < 0.10) continue;
      const x = CX + side * (p.half + 26 * p.s) - camX;
      const H = 2 * p.half * 0.58;
      // ground shadow of the post
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(x, p.y, 10 * p.s, 3.5 * p.s, 0, 0, 7); ctx.fill();
      if (e.key === 'corniche' && side < 0) {
        ctx.fillStyle = 'rgba(44,92,136,' + (0.12 + 0.34 * p.s).toFixed(2) + ')';
        ctx.beginPath(); ctx.ellipse(x - 30 * p.s, p.y, 92 * p.s, 20 * p.s, 0, 0, 7); ctx.fill();
        continue;
      }
      // the post, standing up from the road edge
      const topY = p.y - H * 0.86;
      ctx.strokeStyle = 'rgba(38,42,58,.95)';
      ctx.lineWidth = Math.max(1, 3.2 * p.s);
      ctx.beginPath(); ctx.moveTo(x, p.y); ctx.lineTo(x, topY); ctx.stroke();
      // arm reaching over the road
      ctx.beginPath(); ctx.moveTo(x, topY); ctx.lineTo(x - side * 16 * p.s, topY - 2 * p.s); ctx.stroke();
      const lx = x - side * 16 * p.s, ly = topY;
      const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 34 * p.s);
      glow.addColorStop(0, 'rgba(255,214,150,' + (0.32 * p.s).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(lx, ly, 34 * p.s, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,244,206,.95)';
      ctx.beginPath(); ctx.arc(lx, ly, Math.max(1.2, 3.4 * p.s), 0, 7); ctx.fill();
      // pool of light on the shoulder
      ctx.fillStyle = 'rgba(255,206,140,' + (0.07 * p.s).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(lx, p.y, 26 * p.s, 7 * p.s, 0, 0, 7); ctx.fill();
      if (e.key === 'desert' || e.key === 'corniche') {
        ctx.strokeStyle = 'rgba(58,80,56,.8)';
        ctx.lineWidth = Math.max(1, 2.4 * p.s);
        for (let k = 0; k < 5; k++) {
          const a = k * 1.2566 + d * 0.001;
          ctx.beginPath();
          ctx.moveTo(x + side * 14 * p.s, p.y);
          ctx.lineTo(x + side * 14 * p.s + Math.cos(a) * 26 * p.s, p.y - H * 0.7 + Math.sin(a) * 12 * p.s);
          ctx.stroke();
        }
      }
    }
  }
}

// ---------------------------------------------------------------- objects on the road
function shadowAt(x, y, w, h, a) {
  ctx.fillStyle = 'rgba(0,0,0,' + a + ')';
  ctx.beginPath(); ctx.ellipse(x, y, w, h, 0, 0, 7); ctx.fill();
}

// an oncoming vehicle, seen from the front, growing as it comes
function drawTraffic(e) {
  const p = proj(e.d);
  const x = roadX(e.u, e.d);
  const w = Math.max(10, e.w * p.half * 1.85);
  const h = Math.max(10, (e.dep || 150) * p.half * 0.0022);
  const base = p.y;
  const col = (TRAFFIC[e.tk] || TRAFFIC.taxi).col;
  // light pool in front of it
  const beam = ctx.createRadialGradient(x, base - h * 0.1, 2, x, base + h * 0.5, w * 1.5);
  beam.addColorStop(0, 'rgba(255,236,180,.18)');
  beam.addColorStop(1, 'rgba(255,236,180,0)');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.ellipse(x, base + h * 0.3, w * 1.4, h * 0.7, 0, 0, 7); ctx.fill();
  shadowAt(x, base, w * 0.55, h * 0.10, 0.45);
  // body
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, 'rgba(0,0,0,.55)');
  g.addColorStop(0.28, col);
  g.addColorStop(0.72, col);
  g.addColorStop(1, 'rgba(0,0,0,.6)');
  ctx.fillStyle = g;
  roundRect(ctx, x - w / 2, base - h * 0.92, w, h * 0.92, Math.max(2.5, w * 0.12)); ctx.fill();
  // roof / upper box for the tall ones
  if (e.tk === 'lorry' || e.tk === 'microbus') {
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    roundRect(ctx, x - w * 0.44, base - h * 1.25, w * 0.88, h * 0.4, Math.max(2, w * 0.08)); ctx.fill();
  }
  // windscreen
  ctx.fillStyle = 'rgba(140,180,220,.55)';
  roundRect(ctx, x - w * 0.34, base - h * 0.74, w * 0.68, h * 0.26, Math.max(2, w * 0.06)); ctx.fill();
  // grille
  ctx.fillStyle = 'rgba(20,22,30,.55)';
  roundRect(ctx, x - w * 0.24, base - h * 0.34, w * 0.48, h * 0.14, Math.max(1.5, w * 0.04)); ctx.fill();
  // headlights
  const hl = Math.max(1.8, w * 0.10);
  for (const sx of [-1, 1]) {
    const hx = x + sx * w * 0.31, hy = base - h * 0.40;
    const gl = ctx.createRadialGradient(hx, hy, 0.5, hx, hy, hl * 3.4);
    gl.addColorStop(0, 'rgba(255,250,220,.55)');
    gl.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(hx, hy, hl * 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,252,232,.98)';
    ctx.beginPath(); ctx.arc(hx, hy, hl, 0, 7); ctx.fill();
  }
}

function drawHazard(o) {
  const p = proj(o.d);
  const x = roadX(o.u, o.d);
  const w = Math.max(8, o.w * p.half * 1.8);
  const h = Math.max(7, (o.dep || 40) * p.half * 0.0035);
  const base = p.y;
  const k = o.kind;
  if (k === 'pothole' || k === 'dune') {
    ctx.fillStyle = k === 'pothole' ? 'rgba(6,6,12,.8)' : 'rgba(146,110,72,.85)';
    ctx.beginPath(); ctx.ellipse(x, base, w * 0.6, h * 0.4, 0, 0, 7); ctx.fill();
    return;
  }
  shadowAt(x, base, w * 0.5, h * 0.18, 0.4);
  if (k === 'barrier' || k === 'railing') {
    ctx.fillStyle = 'rgba(30,32,40,.9)';
    ctx.fillRect(x - w * 0.42, base - h * 0.2, w * 0.08, h * 0.2);
    ctx.fillRect(x + w * 0.34, base - h * 0.2, w * 0.08, h * 0.2);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(248,248,248,.96)' : 'rgba(232,110,40,.96)';
      ctx.fillRect(x - w / 2 + (w / 6) * i, base - h * 0.62, w / 6, h * 0.44);
    }
    return;
  }
  if (k === 'cone' || k === 'bollard' || k === 'thorn' || k === 'cactus') {
    ctx.fillStyle = k === 'cone' ? 'rgba(255,140,40,.96)' : k === 'cactus' ? 'rgba(74,124,84,.96)' : 'rgba(232,226,210,.96)';
    ctx.beginPath();
    ctx.moveTo(x, base - h);
    ctx.lineTo(x + w * 0.32, base);
    ctx.lineTo(x - w * 0.32, base);
    ctx.closePath(); ctx.fill();
    if (k === 'cone') {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.fillRect(x - w * 0.20, base - h * 0.42, w * 0.40, h * 0.12);
    }
    return;
  }
  const base2 = { crate: '#8a6238', bin: '#3c4a52', sack: '#b08a58', basket: '#a8823f', roll: '#7d6a52', jar: '#9aa8b4', stack: '#6f5a3c', netpile: '#4a6b74', bench: '#7a5a3a', icebox: '#d8dde2', log: '#6b4c30', rock: '#6a6570', deadpalm: '#5a4630' }[k] || '#8a6238';
  const bw = w * 0.9, bh = Math.max(8, h);
  // box with a lit top face
  ctx.fillStyle = base2;
  roundRect(ctx, x - bw / 2, base - bh, bw, bh, Math.max(1.5, bw * 0.10)); ctx.fill();
  ctx.fillStyle = 'rgba(255,222,176,.30)';
  roundRect(ctx, x - bw / 2, base - bh, bw, bh * 0.26, Math.max(1.5, bw * 0.10)); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.fillRect(x - bw * 0.06, base - bh, bw * 0.12, bh);
}

function drawPickupRoad(p) {
  const pj = proj(p.d);
  const x = roadX(p.u, p.d);
  const base = pj.y;
  const r = Math.max(6, 22 * pj.s);
  const bob = Math.sin(p.phase) * r * 0.18;
  const img = p.kind === 'coin' ? coinCv : p.kind === 'gem' ? gemCv : p.kind === 'heart' ? heartCv : p.kind === 'shield' ? shieldCv : magnetCv;
  const lift = r * 1.15 + bob;
  shadowAt(x, base, r * 0.5, r * 0.16, 0.30);
  const gl = ctx.createRadialGradient(x, base - lift, 1, x, base - lift, r * 1.7);
  gl.addColorStop(0, 'rgba(255,226,150,.28)');
  gl.addColorStop(1, 'rgba(255,226,150,0)');
  ctx.fillStyle = gl;
  ctx.beginPath(); ctx.arc(x, base - lift, r * 1.7, 0, 7); ctx.fill();
  if (img && img.width) ctx.drawImage(img, x - r, base - lift - r, r * 2, r * 2);
}

// ---------------------------------------------------------------- the player, seen from behind
function outfitColor(which) {
  const pal = OUTFITS[outfitIdx] || OUTFITS[0];
  const t = pal[which];
  if (!t) return which === 'hood' ? '#efe6d2' : '#3d4d69';
  const c = hsvToRgb(t[0], Math.min(1, t[1] * 1.6), Math.min(1, t[2]));
  return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
}

function riderBack(g, w, h, kind, skin) {
  const hood = outfitColor('hood');
  const bob = Math.sin(game.t * 9) * h * 0.006;
  // back
  g.fillStyle = hood;
  roundRect(g, -w * 0.30, -h * 0.88 + bob, w * 0.60, h * 0.40, w * 0.16); g.fill();
  // hood line
  g.fillStyle = 'rgba(0,0,0,.14)';
  roundRect(g, -w * 0.16, -h * 0.90 + bob, w * 0.32, h * 0.10, w * 0.08); g.fill();
  // arms out to the bars
  g.strokeStyle = hood;
  g.lineWidth = Math.max(4, w * 0.13);
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(-w * 0.26, -h * 0.78 + bob); g.lineTo(-w * 0.42, -h * 0.62 + bob); g.stroke();
  g.beginPath(); g.moveTo(w * 0.26, -h * 0.78 + bob); g.lineTo(w * 0.42, -h * 0.62 + bob); g.stroke();
  // hands on the grips
  g.fillStyle = '#2a2b34';
  roundRect(g, -w * 0.50, -h * 0.66 + bob, w * 0.16, h * 0.05, 2); g.fill();
  roundRect(g, w * 0.34, -h * 0.66 + bob, w * 0.16, h * 0.05, 2); g.fill();
  // head / helmet from behind
  g.fillStyle = skin || '#d8a273';
  g.beginPath(); g.arc(0, -h * 0.98 + bob, w * 0.155, 0, 7); g.fill();
  if (kind === 'bike' || kind === 'car') {
    g.fillStyle = '#20263a';
    g.beginPath(); g.arc(0, -h * 0.99 + bob, w * 0.175, 0, 7); g.fill();
    g.fillStyle = 'rgba(150,200,255,.22)';
    g.beginPath(); g.arc(0, -h * 1.01 + bob, w * 0.10, 0, 7); g.fill();
  } else if (kind === 'bicycle' || kind === 'foot') {
    g.fillStyle = '#2a2118';
    g.beginPath(); g.arc(0, -h * 1.00 + bob, w * 0.15, Math.PI, Math.PI * 2); g.fill();
  }
}

function drawMachine(g, id, w, h, skin) {
  g.save();
  const bob = Math.sin(game.t * 9) * h * 0.006;
  if (id === 'foot') {
    // legs running away from us
    const sw = Math.sin(game.t * 12) * h * 0.10;
    g.fillStyle = '#2b3550';
    roundRect(g, -w * 0.22 + sw, -h * 0.42, w * 0.18, h * 0.42, w * 0.08); g.fill();
    roundRect(g, w * 0.04 - sw, -h * 0.42, w * 0.18, h * 0.42, w * 0.08); g.fill();
    g.fillStyle = '#e9e4d6';
    roundRect(g, -w * 0.24 + sw, -h * 0.10, w * 0.22, h * 0.10, w * 0.05); g.fill();
    roundRect(g, w * 0.02 - sw, -h * 0.10, w * 0.22, h * 0.10, w * 0.05); g.fill();
    riderBack(g, w, h * 1.08, 'foot', skin);
    g.restore();
    return;
  }
  if (id === 'bike') {
    // rear tyre
    g.fillStyle = '#141218';
    roundRect(g, -w * 0.15, -h * 0.46, w * 0.30, h * 0.46, w * 0.12); g.fill();
    g.fillStyle = 'rgba(255,255,255,.06)';
    roundRect(g, -w * 0.10, -h * 0.42, w * 0.20, h * 0.10, w * 0.05); g.fill();
    // exhausts
    g.fillStyle = '#9aa0aa';
    roundRect(g, -w * 0.30, -h * 0.26, w * 0.10, h * 0.10, 3); g.fill();
    roundRect(g, w * 0.20, -h * 0.26, w * 0.10, h * 0.10, 3); g.fill();
    // body / tail
    const bg = g.createLinearGradient(-w * 0.3, 0, w * 0.3, 0);
    bg.addColorStop(0, '#a83208'); bg.addColorStop(0.35, '#ff8a30'); bg.addColorStop(0.7, '#ff9a3c'); bg.addColorStop(1, '#9c2c06');
    g.fillStyle = bg;
    roundRect(g, -w * 0.24, -h * 0.62, w * 0.48, h * 0.28, w * 0.14); g.fill();
    // tail light
    const tl = ctx.createRadialGradient(0, -h * 0.50, 1, 0, -h * 0.50, w * 0.22);
    tl.addColorStop(0, 'rgba(255,70,50,.75)');
    tl.addColorStop(1, 'rgba(255,70,50,0)');
    g.fillStyle = tl;
    g.beginPath(); g.arc(0, -h * 0.50, w * 0.22, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,86,60,.95)';
    roundRect(g, -w * 0.10, -h * 0.54, w * 0.20, h * 0.055, 2); g.fill();
    // mirrors
    g.strokeStyle = '#c9ccd4';
    g.lineWidth = Math.max(1.4, w * 0.02);
    g.beginPath(); g.moveTo(-w * 0.42, -h * 0.70); g.lineTo(-w * 0.52, -h * 0.76); g.stroke();
    g.beginPath(); g.moveTo(w * 0.42, -h * 0.70); g.lineTo(w * 0.52, -h * 0.76); g.stroke();
    riderBack(g, w, h, 'bike', skin);
  } else if (id === 'car') {
    // rear wheels
    g.fillStyle = '#101018';
    roundRect(g, -w * 0.50, -h * 0.26, w * 0.16, h * 0.26, w * 0.05); g.fill();
    roundRect(g, w * 0.34, -h * 0.26, w * 0.16, h * 0.26, w * 0.05); g.fill();
    // body
    const bg = g.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
    bg.addColorStop(0, '#16203a'); bg.addColorStop(0.30, '#43649f'); bg.addColorStop(0.62, '#3d5a9e'); bg.addColorStop(1, '#111a2c');
    g.fillStyle = bg;
    roundRect(g, -w * 0.47, -h * 0.60 + bob, w * 0.94, h * 0.54, w * 0.10); g.fill();
    // roof + rear pillars
    g.fillStyle = 'rgba(12,18,30,.92)';
    roundRect(g, -w * 0.38, -h * 0.90 + bob, w * 0.76, h * 0.34, w * 0.08); g.fill();
    // rear window with him inside
    g.fillStyle = 'rgba(58,86,120,.95)';
    roundRect(g, -w * 0.31, -h * 0.85 + bob, w * 0.62, h * 0.24, w * 0.05); g.fill();
    g.fillStyle = '#d8a273';
    g.beginPath(); g.arc(0, -h * 0.74 + bob, w * 0.085, 0, 7); g.fill();
    g.fillStyle = '#20263a';
    g.beginPath(); g.arc(0, -h * 0.755 + bob, w * 0.095, Math.PI, Math.PI * 2); g.fill();
    // tail lights
    for (const sx of [-1, 1]) {
      const tx = sx * w * 0.33, ty = -h * 0.44 + bob;
      const gl = g.createRadialGradient(tx, ty, 1, tx, ty, w * 0.20);
      gl.addColorStop(0, 'rgba(255,60,44,.65)');
      gl.addColorStop(1, 'rgba(255,60,44,0)');
      g.fillStyle = gl;
      g.beginPath(); g.arc(tx, ty, w * 0.20, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,74,52,.96)';
      roundRect(g, tx - w * 0.10, ty - h * 0.035, w * 0.20, h * 0.075, 2); g.fill();
    }
    // plate + bumper
    g.fillStyle = 'rgba(232,232,220,.9)';
    roundRect(g, -w * 0.10, -h * 0.30 + bob, w * 0.20, h * 0.07, 1.5); g.fill();
    g.fillStyle = 'rgba(10,14,22,.55)';
    roundRect(g, -w * 0.46, -h * 0.18 + bob, w * 0.92, h * 0.12, w * 0.04); g.fill();
    // mirrors
    g.fillStyle = '#2b3550';
    roundRect(g, -w * 0.56, -h * 0.62 + bob, w * 0.10, h * 0.05, 2); g.fill();
    roundRect(g, w * 0.46, -h * 0.62 + bob, w * 0.10, h * 0.05, 2); g.fill();
  } else {
    // bicycle: rear wheel, frame, saddle
    g.strokeStyle = '#20242e';
    g.lineWidth = Math.max(2.5, w * 0.07);
    g.beginPath(); g.arc(0, -h * 0.24, h * 0.24, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(200,215,230,.55)';
    g.lineWidth = 1;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + game.dist * 0.02;
      g.beginPath();
      g.moveTo(0, -h * 0.24);
      g.lineTo(Math.cos(a) * h * 0.22, -h * 0.24 + Math.sin(a) * h * 0.22);
      g.stroke();
    }
    g.strokeStyle = '#7fd0ff';
    g.lineWidth = Math.max(3, w * 0.075);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, -h * 0.46); g.lineTo(0, -h * 0.66); g.stroke();
    g.beginPath(); g.moveTo(-w * 0.20, -h * 0.50); g.lineTo(w * 0.20, -h * 0.50); g.stroke();
    g.fillStyle = '#1a1a22';
    roundRect(g, -w * 0.10, -h * 0.72, w * 0.20, h * 0.06, 3); g.fill();
    riderBack(g, w, h, 'bicycle', skin);
  }
  g.restore();
}

drawHero = function () {
  const VV = veh();
  const dims = VV.id === 'car' ? [176, 150] : VV.id === 'foot' ? [104, 132] : VV.id === 'bicycle' ? [120, 132] : [126, 138];
  const w = dims[0], h = dims[1];
  const x = CX + game.px * 0.45;
  const baseY = PLAYER_Y;
  // the road under him
  shadowAt(x, baseY + 4, w * 0.52, h * 0.10, 0.5);
  // headlight cone up the road
  if (VV.id !== 'foot') {
    const beam = ctx.createLinearGradient(x, baseY - h, x, baseY - h * 4.2);
    beam.addColorStop(0, 'rgba(255,242,196,.15)');
    beam.addColorStop(1, 'rgba(255,242,196,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.34, baseY - h * 0.55);
    ctx.lineTo(x - w * 1.7, baseY - h * 4.2);
    ctx.lineTo(x + w * 1.7, baseY - h * 4.2);
    ctx.lineTo(x + w * 0.34, baseY - h * 0.55);
    ctx.closePath(); ctx.fill();
  }
  ctx.save();
  ctx.translate(x, baseY);
  ctx.rotate(-game.uV * 0.05);
  if (game.shield > 0) {
    const a = 0.16 + 0.09 * Math.sin(game.t * 6);
    const r = w * 0.85;
    const grd = ctx.createRadialGradient(0, -h * 0.5, r * 0.3, 0, -h * 0.5, r);
    grd.addColorStop(0, 'rgba(120,210,255,0)');
    grd.addColorStop(1, 'rgba(170,235,255,' + a + ')');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(0, -h * 0.5, r, 0, 7); ctx.fill();
  }
  if (game.invuln > 0 && Math.floor(game.t * 22) % 2 === 0) ctx.globalAlpha = 0.45;
  drawMachine(ctx, VV.id, w, h, '#d8a273');
  ctx.restore();
};

drawParts = function () {
  for (const p of game.parts) {
    const k = 1 - p.age / p.life;
    ctx.fillStyle = p.col + (k * 0.8).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + k * 0.9), 0, 7); ctx.fill();
  }
  for (const p of game.pops) {
    const k = 1 - p.age / p.life;
    ctx.globalAlpha = Math.max(0, k);
    ctx.fillStyle = p.col;
    ctx.font = '700 22px Almarai, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.txt, p.x, p.y);
    ctx.globalAlpha = 1;
  }
};

render = function () {
  CX = WW / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(DPR, DPR);
  ctx.setTransform(DPR * SCALE, 0, 0, DPR * SCALE, 0, 0);
  const sh = game.shake;
  if (sh > 0.4) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);

  const D = window.__rdbg || {};
  if (D.sky !== 0) skyPaint();
  if (D.skyline !== 0) skyline();
  if (D.road !== 0) roadPaint();
  if (D.side !== 0) roadside();

  const items = [];
  for (const o of game.obstacles) items.push([o.d, 'h', o]);
  for (const o of game.enemies) items.push([o.d, 't', o]);
  for (const o of game.pickups) items.push([o.d, 'p', o]);
  items.sort((a, b) => b[0] - a[0]);
  if (D.items !== 0) for (const it of items) {
    if (it[1] === 'h') drawHazard(it[2]);
    else if (it[1] === 't') drawTraffic(it[2]);
(() => {
'use strict';

// ---------------------------------------------------------------- constants
const VH = 1000;              // virtual world height in units
const GROUND = 766;           // ground line
const CHAR_H = 244;           // on-screen character height in units
const GRAV = 4100;
const JUMP_V = 1420;
const JUMP2_V = 1180;
const SPEED0 = 470;
const SPEED_ACC = 15;
const COIN_R = 21;
const METER = 10;             // world units per metre

const CELL_W = 392, CELL_H = 597, CELLS = 7;
const RUN_FRAMES = 6;
const RUN_SCALE = CHAR_H / 589;
const TILE = 2200;

// ---------------------------------------------------------------- dom
const cv = document.getElementById('game');
const ctx = cv.getContext('2d', { alpha: false });
const $ = (id) => document.getElementById(id);
const hud = $('hud'), elScore = $('score'), elCoins = $('coinCount'), elHearts = $('hearts');
const menuEl = $('menu'), pauseEl = $('pause'), overEl = $('over'), upEl = $('levelup');
const elLvlLabel = $('lvlLabel'), elLvlFill = $('lvlFill'), elLvlGoal = $('lvlGoal');
const elPowers = $('powers'), elGems = $('gemCount');

// ---------------------------------------------------------------- sizing
let CW = 0, CH = 0, DPR = 1, SCALE = 1, WW = 0; // css size, dpr, world scale, world width
let charX = 240;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 3);
  CW = w; CH = h;
  cv.width = Math.round(w * DPR);
  cv.height = Math.round(h * DPR);
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  SCALE = h / VH;
  WW = w / SCALE;
  charX = Math.max(170, Math.min(WW * 0.26, 330));
  clearPaints();
  LAY = {};
  buildLayers();
}
window.addEventListener('resize', () => { resize(); }, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(resize, 120), { passive: true });

// ---------------------------------------------------------------- cached paints
const P = {};
function clearPaints() { for (const k in P) delete P[k]; }

// ---------------------------------------------------------------- rng
function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function rnd(a, b) { return a + Math.random() * (b - a); }

// ---------------------------------------------------------------- audio
const AudioKit = (() => {
  let ac = null, master = null;
  let muted = localStorage.getItem('zizoRunMuted') === '1';
  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          ac = new AC();
          master = ac.createGain();
          master.gain.value = 0.85;
          master.connect(ac.destination);
        } catch (e) { ac = null; master = null; }
      }
    }
    if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
    return ac;
  }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted) return;
    const a = ensure(); if (!a) return;
    const t0 = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.14, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function noise(dur, vol, hz) {
    if (muted) return;
    const a = ensure(); if (!a) return;
    const n = Math.max(1, Math.floor(a.sampleRate * dur));
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
    const s = a.createBufferSource(), g = a.createGain();
    s.buffer = buf; g.gain.value = vol || 0.2;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hz || 900;
    s.connect(f).connect(g).connect(master); s.start();
  }
  return {
    get ctx() { return ac; },
    get out() { return master; },
    get muted() { return muted; },
    set muted(v) { muted = v; localStorage.setItem('zizoRunMuted', v ? '1' : '0'); },
    unlock() { ensure(); },
    jump() { tone(420, 0.16, 'triangle', 0.12, 760); },
    jump2() { tone(620, 0.15, 'triangle', 0.11, 980); },
    coin() { tone(1180, 0.07, 'triangle', 0.10, 1560); tone(1560, 0.09, 'triangle', 0.07, 1760, 0.06); },
    gem() { tone(1320, 0.09, 'sine', 0.11, 1760); tone(1760, 0.12, 'sine', 0.09, 2200, 0.07); tone(2200, 0.1, 'triangle', 0.05, 2600, 0.14); },
    hit() { tone(190, 0.22, 'sawtooth', 0.16, 70); noise(0.18, 0.18); },
    stomp() { tone(300, 0.1, 'square', 0.10, 120); noise(0.1, 0.12, 1400); },
    power() { tone(520, 0.1, 'triangle', 0.1, 780); tone(780, 0.12, 'triangle', 0.09, 1040, 0.08); tone(1040, 0.14, 'sine', 0.08, 1400, 0.16); },
    heart() { tone(660, 0.1, 'sine', 0.11, 880); tone(880, 0.16, 'sine', 0.10, 1180, 0.09); },
    levelup() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.11, f * 1.01, i * 0.09)); },
    win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.26, 'triangle', 0.10, f, i * 0.1)); noise(0.5, 0.05, 3000); },
    over() { tone(520, 0.16, 'triangle', 0.12, 400); tone(390, 0.18, 'triangle', 0.12, 300, 0.15); tone(280, 0.34, 'triangle', 0.12, 160, 0.31); },
    start() { tone(520, 0.1, 'triangle', 0.09, 660); tone(780, 0.14, 'triangle', 0.08, 990, 0.09); }
  };
})();

// ---------------------------------------------------------------- music
const MUSIC = {
  street: {
    bpm: 104, root: 146.83, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, null, 4, null, 3, null, 2, 1, 0, null, 4, 5, 4, null, 2, null],
    bass: [-8, null, null, null, -8, null, null, null, -5, null, null, null, -7, null, null, null],
    hat: 2, kick: [0, 8]
  },
  souq: {
    bpm: 116, root: 155.56, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, 2, 3, 4, 3, 2, 0, null, 4, 5, 6, 5, 4, 2, 1, null],
    bass: [-12, null, null, null, -7, null, null, null, -12, null, null, null, -5, null, null, null],
    hat: 1, kick: [0, 6, 10]
  },
  corniche: {
    bpm: 92, root: 130.81, scale: [0, 2, 3, 5, 7, 8, 10],
    mel: [4, null, 3, null, 2, null, 0, null, 4, null, 6, null, 5, 3, 2, null],
    bass: [-8, null, null, null, null, null, null, null, -5, null, null, null, -3, null, null, null],
    hat: 4, kick: [0]
  },
  desert: {
    bpm: 84, root: 138.59, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, null, 1, null, 4, null, 3, null, 2, null, 1, null, 0, null, null, null],
    bass: [-12, null, null, null, null, null, null, null, -9, null, null, null, null, null, null, null],
    hat: 4, kick: [0, 10]
  }
};

const Music = (() => {
  let envKey = 'street', step = 0, nextT = 0, on = false;
  function freq(root, semi) { return root * Math.pow(2, semi / 12); }
  function pluck(t, f, dur, vol, type) {
    const a = AudioKit.ctx, out = AudioKit.out;
    if (!a || !out) return;
    const o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(f, t);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(6000, f * 6), t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(out);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function drum(t, kind) {
    const a = AudioKit.ctx, out = AudioKit.out;
    if (!a || !out) return;
    if (kind === 'hat') {
      const n = Math.floor(a.sampleRate * 0.035);
      const b = a.createBuffer(1, n, a.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      const s = a.createBufferSource(), g = a.createGain(), hp = a.createBiquadFilter();
      s.buffer = b; hp.type = 'highpass'; hp.frequency.value = 6500; g.gain.value = 0.055;
      s.connect(hp).connect(g).connect(out); s.start(t);
    } else {
      const o = a.createOscillator(), g = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.13);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
    }
  }
  function schedule(i, t) {
    const cfg = MUSIC[envKey] || MUSIC.street;
    const bar = i % 16;
    const m = cfg.mel[bar];
    if (m !== null && m !== undefined) pluck(t, freq(cfg.root * 2, cfg.scale[m % cfg.scale.length] + (m >= cfg.scale.length ? 12 : 0)), 0.30, 0.075);
    const b = cfg.bass[bar];
    if (b !== null && b !== undefined) pluck(t, freq(cfg.root, b), 0.42, 0.085, 'sine');
    if (cfg.hat && i % cfg.hat === 0) drum(t, 'hat');
    if (cfg.kick.indexOf(bar) >= 0) drum(t, 'kick');
  }
  return {
    start(key) {
      envKey = key || 'street';
      on = true; step = 0; nextT = 0;
      AudioKit.unlock();
    },
    stop() { on = false; },
    setEnv(key) { if (key && key !== envKey) { envKey = key; step = 0; nextT = 0; } },
    get on() { return on; },
    tick() {
      if (!on || AudioKit.muted) return;
      const a = AudioKit.ctx;
      if (!a) return;
      const cfg = MUSIC[envKey] || MUSIC.street;
      const sd = 60 / cfg.bpm / 4;
      if (nextT < a.currentTime) nextT = a.currentTime + 0.06;
      let guard = 0;
      while (nextT < a.currentTime + 0.25 && guard < 32) {
        schedule(step, nextT);
        step++; nextT += sd; guard++;
      }
    }
  };
})();
// ---------------------------------------------------------------- sprite + outfits
const hero = new Image();
let heroReady = false;
hero.onload = () => {
  heroReady = true;
  buildCells();
};
(() => {
  const bin = atob(window.HERO_P1 + window.HERO_P2);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  hero.src = URL.createObjectURL(new Blob([buf], { type: 'image/webp' }));
})();

// hood = [hue deg, saturation, value multiplier]; null keeps the original art
const OUTFITS = [
  { id: 'base', name: 'الأساسي', hood: null, jeans: null, shoe: null, tag: '' },
  { id: 'black', name: 'ليلي', hood: [42, 0.10, 0.30], jeans: [230, 0.16, 0.42], shoe: [0, 0.0, 0.52], tag: 'أسود' },
  { id: 'red', name: 'أحمر', hood: [3, 0.60, 0.74], jeans: [228, 0.30, 0.32], shoe: [0, 0.0, 1.0], tag: 'أحمر' },
  { id: 'green', name: 'أخضر', hood: [150, 0.42, 0.60], jeans: [222, 0.12, 0.40], shoe: [0, 0.0, 1.0], tag: 'أخضر' },
  { id: 'white', name: 'أبيض', hood: [46, 0.08, 1.08], jeans: [216, 0.42, 0.52], shoe: [28, 0.50, 1.0], tag: 'أبيض' }
];
let outfitIdx = Math.max(0, Math.min(OUTFITS.length - 1, +(localStorage.getItem('zizoRunOutfit') || 0)));
let cells = [];
let cellsReady = false;

function classifyPx(r, g, b) {
  const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
  const mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
  const v = mx / 255;
  const s = mx === 0 ? 0 : (mx - mn) / mx;
  let h = 0;
  if (mx !== mn) {
    const d = mx - mn;
    if (mx === r) h = 60 * (((g - b) / d) % 6);
    else if (mx === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  if (s < 0.14 && v > 0.62) return 'shoe';
  if (h >= 185 && h <= 255 && s >= 0.10 && v < 0.75) return 'jeans';
  if (h >= 15 && h <= 52 && s >= 0.12 && s <= 0.50 && v > 0.50) return 'hood';
  return null;
}

function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
  let r = 0, g = 0, b = 0;
  if (h < 60) { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) { g = c; b = x; }
  else if (h < 240) { g = x; b = c; }
  else if (h < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

function recolorCanvas(g, pal, w, h) {
  if (!pal.hood && !pal.jeans && !pal.shoe) return;
  let img;
  try { img = g.getImageData(0, 0, w, h); } catch (e) { return; }
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    const kind = classifyPx(d[i], d[i + 1], d[i + 2]);
    if (!kind) continue;
    const t = pal[kind];
    if (!t) continue;
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255;
    const mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
    const v = mx, s = mx === 0 ? 0 : (mx - mn) / mx;
    const ns = t[1] > 0 ? Math.min(1, t[1] * (s / 0.28)) : s * 0.2;
    const nv = Math.min(1, v * t[2]);
    const c = hsvToRgb(t[0], ns, nv);
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2];
  }
  g.putImageData(img, 0, 0);
}

function buildCells() {
  if (!heroReady) return;
  const pal = OUTFITS[outfitIdx];
  const next = [];
  for (let i = 0; i < CELLS; i++) {
    const c = document.createElement('canvas');
    c.width = CELL_W; c.height = CELL_H;
    const g = c.getContext('2d');
    g.drawImage(hero, i * CELL_W, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
    recolorCanvas(g, pal, CELL_W, CELL_H);
    next.push(c);
  }
  cells = next;
  cellsReady = true;
}

function thumbFor(pal, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  if (!heroReady) return c;
  const t = document.createElement('canvas');
  t.width = CELL_W; t.height = CELL_H;
  const tg = t.getContext('2d');
  tg.drawImage(hero, 0, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
  recolorCanvas(tg, pal, CELL_W, CELL_H);
  // head + shoulders crop, centred
  const sw = 190, sh = 190, sx = 90, sy = 0;
  g.drawImage(t, sx, sy, sw, sh, 0, 0, size, size);
  return c;
}

function drawPickerThumbs() {
  const host = $('outfits');
  if (!host) return;
  host.innerHTML = '';
  OUTFITS.forEach((o, i) => {
    const b = document.createElement('button');
    const locked = !outfitOwned(o.id);
    b.className = 'of' + (i === outfitIdx ? ' sel' : '') + (locked ? ' lock' : '');
    b.type = 'button';
    b.setAttribute('aria-label', o.name);
    const c = thumbFor(o, 72);
    b.appendChild(c);
    const sp = document.createElement('span');
    sp.textContent = locked ? '🔒 ' + o.name : o.name;
    b.appendChild(sp);
    b.addEventListener('click', (ev) => {
      ev.stopPropagation();
      selectOutfit(i);
    });
    host.appendChild(b);
  });
}

function selectOutfit(i) {
  if (OUTFITS[i] && !outfitOwned(OUTFITS[i].id)) { openShop('menu'); return; }
  if (i === outfitIdx) return;
  outfitIdx = i;
  localStorage.setItem('zizoRunOutfit', String(i));
  buildCells();
  const host = $('outfits');
  if (host) [...host.children].forEach((el, k) => el.classList.toggle('sel', k === i));
  AudioKit.coin();
}
// ---------------------------------------------------------------- vehicles (machine mode)
// every vehicle is a modifier on the same runner: speed, jump weight, how many hits it eats,
// how far and how fast it can lean sideways. 'foot' is the game exactly as it was.
const VEHICLES = [
  { id: 'foot', name: 'على رجليا', tag: 'زي الأول', spd: 1.00, jump: 1.00, grav: 1.00, dbl: true, armor: 0, dmg: 1, steer: 0, reach: 0 },
  { id: 'bike', name: 'الموتوسيكل', tag: 'سريع', spd: 1.15, jump: 1.10, grav: 1.05, dbl: true, armor: 0, dmg: 1, steer: 640, reach: 96 },
  { id: 'car', name: 'العربية', tag: 'تستحمل', spd: 0.90, jump: 0.92, grav: 1.18, dbl: false, armor: 2, dmg: 1, steer: 320, reach: 74 },
  { id: 'bicycle', name: 'العجلة', tag: 'خفيفة', spd: 1.03, jump: 1.02, grav: 0.94, dbl: true, armor: 0, dmg: 2, steer: 500, reach: 96 }
];
const VEH_IDS = VEHICLES.map((v) => v.id);
let vehIdx = VEH_IDS.indexOf(localStorage.getItem('zizoRunVeh') || 'bike');
if (vehIdx < 0) vehIdx = 1;
function veh() { return VEHICLES[vehIdx] || VEHICLES[0]; }
function mounted() { return veh().id !== 'foot'; }

// ---------------------------------------------------------------- parallax layers
let LAY = {};
function makeTile(w, h, drawFn) {
  const c = document.createElement('canvas');
  const s = 2;
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d');
  g.scale(s, s);
  drawFn(g, w, h);
  return c;
}
function wrapX(x, w, W) {
  const out = [x];
  if (x + w > W) out.push(x - W);
  if (x < 0) out.push(x + W);
  return out;
}
function bldGrad(g, y, h, top, bottom) {
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, top);
  gr.addColorStop(1, bottom);
  return gr;
}

// rooftop clutter: stair rooms, water tanks, antennas, satellite dishes
function roofClutter(g, x, y, bw, r, col) {
  g.fillStyle = col;
  if (r() < 0.55) {
    const sw = 12 + r() * 18, sh = 9 + r() * 13;
    g.fillRect(x + bw * (0.08 + r() * 0.3), y - sh, sw, sh);
  }
  if (r() < 0.6) {
    const tx = x + bw * (0.5 + r() * 0.34), th = 9 + r() * 9;
    g.fillRect(tx, y - th, 7, th);
    g.fillRect(tx + 2.5, y - th - 3, 2, 3);
  }
  if (r() < 0.4) {
    const ax = x + bw * (0.25 + r() * 0.5), ah = 14 + r() * 20;
    g.fillRect(ax, y - ah, 2, ah);
    g.fillRect(ax - 4, y - ah + 2, 10, 1.6);
  }
  if (r() < 0.34) {
    const dx = x + bw * (0.3 + r() * 0.4), dy = y - 10 - r() * 6;
    g.strokeStyle = col; g.lineWidth = 1.6;
    g.beginPath(); g.arc(dx, dy, 5, Math.PI * 1.05, Math.PI * 2.05); g.stroke();
    g.beginPath(); g.moveTo(dx + 2, dy + 1); g.lineTo(dx + 5, dy + 6); g.stroke();
  }
}

function windowGrid(g, x, y, bw, bh, r, warmBias, cellW, cellH, p) {
  const cols = Math.max(1, Math.round(bw / cellW));
  const rows = Math.max(1, Math.round(bh / cellH));
  const padX = 7, padTop = 10;
  const gw = (bw - padX * 2) / cols;
  const gh = (bh - padTop - 8) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (r() > p) continue;
      const warm = r() < warmBias;
      const a = (0.24 + r() * 0.5).toFixed(2);
      g.fillStyle = warm
        ? 'rgba(255,' + (168 + Math.round(r() * 44)) + ',' + (94 + Math.round(r() * 46)) + ',' + a + ')'
        : 'rgba(148,198,255,' + (0.12 + r() * 0.24).toFixed(2) + ')';
      const ww2 = Math.min(gw * 0.62, 7.5);
      const hh2 = Math.min(gh * 0.55, 9);
      const wx = x + padX + i * gw + (gw - ww2) / 2;
      const wy = y + padTop + j * gh + (gh - hh2) / 2;
      g.fillRect(wx, wy, ww2, hh2);
      if (r() < 0.16) {
        g.fillStyle = 'rgba(120,145,200,.12)';
        g.fillRect(wx - 2, wy + hh2 + 1.5, ww2 + 4, 1.4);
      }
    }
  }
}

function drawMosque(g, x, baseY, r) {
  const col = '#04070f';
  g.fillStyle = col;
  const cx = x + 58, dw = 66;
  g.fillRect(cx - dw / 2, baseY - 44, dw, 44);
  g.beginPath(); g.arc(cx, baseY - 44, dw / 2, Math.PI, 0); g.fill();
  g.fillRect(cx - 1.2, baseY - 44 - dw / 2 - 9, 2.4, 9);
  g.beginPath(); g.arc(cx, baseY - 44 - dw / 2 - 10, 2.6, 0, 7); g.fill();
  const mx = cx + dw / 2 + 20;
  g.fillRect(mx, baseY - 126, 8, 126);
  g.fillRect(mx - 3, baseY - 96, 14, 3);
  g.fillRect(mx - 2, baseY - 70, 12, 3);
  g.beginPath();
  g.moveTo(mx - 2, baseY - 126);
  g.lineTo(mx + 4, baseY - 146);
  g.lineTo(mx + 10, baseY - 126);
  g.closePath(); g.fill();
  g.beginPath(); g.arc(mx + 4, baseY - 148, 2, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,180,100,.16)';
  g.fillRect(cx - 7, baseY - 26, 14, 26);
}

function drawTower(g, x, baseY, bw, r) {
  const bh = 300 + r() * 92;
  const y = baseY - bh;
  g.fillStyle = bldGrad(g, y, bh, '#13224a', '#03060f');
  g.fillRect(x, y, bw, bh);
  g.fillStyle = 'rgba(255,160,100,.26)';
  g.fillRect(x + bw - 2, y, 2, bh);
  g.fillStyle = 'rgba(255,205,140,.55)';
  g.fillRect(x + 3, y + 6, bw - 6, 3);
  g.fillStyle = 'rgba(255,205,140,.22)';
  g.fillRect(x + 3, y + 12, bw - 6, 1.5);
  roofClutter(g, x, y, bw, r, '#04070f');
  windowGrid(g, x, y + 18, bw, bh - 18, r, 0.5, 16, 20, 0.4);
}

function drawMidBld(g, x, baseY, bw, bh, r) {
  const y = baseY - bh;
  g.fillStyle = bldGrad(g, y, bh, '#0e1a3c', '#03060f');
  g.fillRect(x, y, bw, bh);
  g.fillStyle = 'rgba(255,150,95,.13)';
  g.fillRect(x + bw - 1.6, y, 1.6, bh);
  g.fillStyle = 'rgba(120,160,255,.05)';
  g.fillRect(x, y, 1.5, bh);
  roofClutter(g, x, y, bw, r, '#04070f');
  g.fillStyle = 'rgba(140,170,220,.045)';
  for (let fy = y + 26; fy < baseY - 8; fy += 26) g.fillRect(x, fy, bw, 1);
  windowGrid(g, x, y, bw, bh, r, 0.72, 22, 26, 0.36);
  if (r() < 0.42) {
    const sw = bw * (0.4 + r() * 0.4);
    const sx = x + (bw - sw) * r();
    const gg = g.createLinearGradient(0, baseY - 30, 0, baseY);
    gg.addColorStop(0, 'rgba(255,190,110,.3)');
    gg.addColorStop(1, 'rgba(255,150,80,.04)');
    g.fillStyle = gg;
    g.fillRect(sx, baseY - 30, sw, 30);
  }
}

function drawShopBand(g, w, h, r) {
  let x = -20;
  while (x < w + 20) {
    const sw = 70 + r() * 92;
    const sh = 26 + r() * 16;
    g.fillStyle = 'rgba(4,7,16,.98)';
    g.fillRect(x, h - sh, sw, sh);
    if (r() < 0.55) {
      g.fillStyle = 'rgba(10,14,28,.99)';
      g.fillRect(x + 4, h - sh - 7, sw - 8, 7);
    }
    const ww2 = sw * (0.34 + r() * 0.34);
    const wx = x + 8 + r() * Math.max(1, sw - ww2 - 16);
    const gg = g.createLinearGradient(0, h - sh + 6, 0, h - 3);
    gg.addColorStop(0, 'rgba(255,198,130,' + (0.3 + r() * 0.22).toFixed(2) + ')');
    gg.addColorStop(1, 'rgba(255,150,80,.05)');
    g.fillStyle = gg;
    g.fillRect(wx, h - sh + 7, ww2, sh - 12);
    if (r() < 0.42) {
      g.fillStyle = 'rgba(255,120,90,' + (0.16 + r() * 0.22).toFixed(2) + ')';
      g.fillRect(x + 6, h - sh - 4, sw * 0.5, 2);
    }
    x += sw + 6 + r() * 18;
  }
}

// ================================================================ street
function streetFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(7);
    const items = [];
    let x = -30;
    while (x < w + 30) {
      const bw = 44 + r() * 100;
      const bh = 80 + r() * 260;
      items.push({ x, bw, bh, k: r(), s: r() * 999 });
      x += bw + 5 + r() * 24;
    }
    for (const it of items) {
      for (const xx of wrapX(it.x, it.bw, w)) {
        const q = mulberry(it.s);
        const y = h - it.bh;
        g.fillStyle = bldGrad(g, y, it.bh, 'rgba(38,44,98,.88)', 'rgba(18,24,62,.93)');
        g.fillRect(xx, y, it.bw, it.bh);
        roofClutter(g, xx, y, it.bw, q, 'rgba(26,32,76,.9)');
        windowGrid(g, xx, y, it.bw, it.bh, q, 0.78, 17, 24, 0.3);
      }
    }
    const hz = g.createLinearGradient(0, h - 230, 0, h);
    hz.addColorStop(0, 'rgba(70,66,140,0)');
    hz.addColorStop(0.6, 'rgba(86,76,150,.14)');
    hz.addColorStop(1, 'rgba(255,150,90,.22)');
    g.fillStyle = hz;
    g.fillRect(0, h - 230, w, 230);
  });
}

function streetMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(23);
    const items = [];
    let x = -20;
    while (x < w + 20) {
      const roll = r();
      if (roll < 0.13) {
        const sp = 200 + r() * 60;
        items.push({ t: 'mosque', x, s: r() * 999, sp });
        x += sp;
        continue;
      }
      if (roll < 0.19) {
        const sp = 120 + r() * 70;
        items.push({ t: 'tower', x, s: r() * 999, sp });
        x += sp;
        continue;
      }
      const bw = 62 + r() * 116;
      const bh = 92 + Math.pow(r(), 1.5) * 190;
      items.push({ t: 'bld', x, bw, bh, s: r() * 999 });
      x += bw + 9 + r() * 24;
    }
    for (const it of items) {
      const q = mulberry(it.s);
      if (it.t === 'mosque') {
        for (const xx of wrapX(it.x, it.sp, w)) drawMosque(g, xx, h, q);
      } else if (it.t === 'tower') {
        for (const xx of wrapX(it.x, it.sp, w)) drawTower(g, xx, h, it.sp, q);
      } else {
        for (const xx of wrapX(it.x, it.bw, w)) drawMidBld(g, xx, h, it.bw, it.bh, q);
      }
    }
    drawShopBand(g, w, h, mulberry(88));
  });
}

function streetNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    const r = mulberry(41);
    for (let px = 340; px < w; px += 700) {
      const ph = 150 + (px % 3) * 16;
      const base = h - 4;
      g.strokeStyle = '#03060f'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(px, base); g.quadraticCurveTo(px + 7, base - ph * 0.6, px + 2, base - ph); g.stroke();
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.42;
        g.beginPath();
        g.moveTo(px + 2, base - ph);
        g.quadraticCurveTo(
          px + 2 + Math.cos(a) * 30, base - ph + Math.sin(a) * 22 - 6,
          px + 2 + Math.cos(a) * 54, base - ph + Math.sin(a) * 32 + 8
        );
        g.lineWidth = 4; g.strokeStyle = '#03060f'; g.stroke();
      }
    }
    const gap = 430;
    for (let lx = 120; lx < w; lx += gap) {
      g.strokeStyle = '#03060f'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(lx, h); g.lineTo(lx, h - 216); g.quadraticCurveTo(lx, h - 254, lx - 42, h - 256); g.stroke();
      const gx = lx - 52, gy = h - 252;
      const grd = g.createRadialGradient(gx, gy, 2, gx, gy, 78);
      grd.addColorStop(0, 'rgba(255,214,150,.95)');
      grd.addColorStop(0.18, 'rgba(255,170,80,.55)');
      grd.addColorStop(1, 'rgba(255,150,60,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(gx, gy, 78, 0, 7); g.fill();
      g.fillStyle = '#ffe6b8'; g.beginPath(); g.ellipse(gx, gy, 9, 6, 0, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.fillRect(0, h - 6, w, 6);
  });
}
// ================================================================ souq
function souqFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(117);
    let x = -30;
    const items = [];
    while (x < w + 30) {
      const bw = 60 + r() * 120;
      const bh = 60 + r() * 150;
      items.push({ x, bw, bh, s: r() * 999, min: r() < 0.16 });
      x += bw + 4 + r() * 18;
    }
    for (const it of items) {
      for (const xx of wrapX(it.x, it.bw, w)) {
        const q = mulberry(it.s);
        const y = h - it.bh;
        g.fillStyle = bldGrad(g, y, it.bh, 'rgba(58,34,58,.9)', 'rgba(30,18,38,.95)');
        g.fillRect(xx, y, it.bw, it.bh);
        roofClutter(g, xx, y, it.bw, q, 'rgba(38,24,44,.92)');
        windowGrid(g, xx, y, it.bw, it.bh, q, 0.92, 16, 22, 0.34);
        if (it.min) {
          const mx = xx + it.bw * 0.5;
          g.fillStyle = 'rgba(34,20,40,.95)';
          g.fillRect(mx - 3, y - 46, 6, 46);
          g.beginPath(); g.moveTo(mx - 5, y - 46); g.lineTo(mx, y - 62); g.lineTo(mx + 5, y - 46); g.closePath(); g.fill();
        }
      }
    }
    const hz = g.createLinearGradient(0, h - 240, 0, h);
    hz.addColorStop(0, 'rgba(120,60,90,0)');
    hz.addColorStop(0.55, 'rgba(160,80,90,.16)');
    hz.addColorStop(1, 'rgba(255,150,80,.3)');
    g.fillStyle = hz;
    g.fillRect(0, h - 240, w, 240);
  });
}

function souqMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(211);
    let x = -20;
    const spots = [];
    while (x < w + 20) {
      const bw = 110 + r() * 130;
      const bh = 120 + Math.pow(r(), 1.3) * 150;
      const y = h - bh;
      // building body
      g.fillStyle = bldGrad(g, y, bh, '#2a1a30', '#0a0712');
      g.fillRect(x, y, bw, bh);
      g.fillStyle = 'rgba(255,170,110,.14)';
      g.fillRect(x + bw - 2, y, 2, bh);
      roofClutter(g, x, y, bw, mulberry(x | 0), '#0a0712');
      // mashrabiya windows: warm lattice
      const rows = Math.max(1, Math.floor((bh - 46) / 42));
      const cols = Math.max(1, Math.floor(bw / 52));
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          if (r() < 0.34) continue;
          const wx = x + 12 + i * (bw - 24) / cols;
          const wy = y + 18 + j * 42;
          const ww2 = Math.min(28, (bw - 24) / cols - 8);
          g.fillStyle = 'rgba(255,186,110,' + (0.18 + r() * 0.4).toFixed(2) + ')';
          g.fillRect(wx, wy, ww2, 26);
          g.fillStyle = 'rgba(20,10,20,.85)';
          for (let k = 1; k < 4; k++) g.fillRect(wx + k * ww2 / 4, wy, 1.6, 26);
          g.fillRect(wx, wy + 12, ww2, 1.6);
        }
      }
      // ground floor shop: awning + glow
      const sh = 40;
      g.fillStyle = 'rgba(6,4,12,.98)';
      g.fillRect(x + 4, h - sh, bw - 8, sh);
      const gg = g.createLinearGradient(0, h - sh + 4, 0, h - 2);
      gg.addColorStop(0, 'rgba(255,196,120,.42)');
      gg.addColorStop(1, 'rgba(255,150,80,.06)');
      g.fillStyle = gg;
      g.fillRect(x + 14, h - sh + 5, bw - 28, sh - 10);
      // striped awning
      g.save();
      g.beginPath();
      g.moveTo(x + 2, h - sh - 2);
      g.lineTo(x + bw - 2, h - sh - 2);
      g.lineTo(x + bw + 6, h - sh + 16);
      g.lineTo(x - 6, h - sh + 16);
      g.closePath(); g.clip();
      for (let s2 = 0; s2 < bw + 20; s2 += 22) {
        g.fillStyle = (s2 / 22) % 2 ? 'rgba(176,80,58,.8)' : 'rgba(232,214,186,.66)';
        g.fillRect(x - 8 + s2, h - sh - 4, 22, 24);
      }
      g.restore();
      spots.push({ x: x + bw * 0.5, y: y + 4 });
      x += bw + 12 + r() * 26;
    }
    // strings of lanterns between the roofs
    const lr = mulberry(77);
    for (let sx = 0; sx < w; sx += 320) {
      const x0 = sx, x1 = sx + 320, y0 = h - 210 - lr() * 40;
      g.strokeStyle = 'rgba(20,12,24,.9)'; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, y0 + 44, x1, y0); g.stroke();
      for (let i = 1; i < 7; i++) {
        const p = i / 7;
        const lx = x0 + (x1 - x0) * p;
        const ly = y0 + Math.sin(Math.PI * p) * 34;
        const rr = 2.2 + lr() * 1.4;
        const grd = g.createRadialGradient(lx, ly + 4, 0.5, lx, ly + 4, 13);
        grd.addColorStop(0, 'rgba(255,225,160,.95)');
        grd.addColorStop(0.35, 'rgba(255,170,80,.55)');
        grd.addColorStop(1, 'rgba(255,140,60,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(lx, ly + 4, 13, 0, 7); g.fill();
        g.fillStyle = '#ffdca6';
        g.beginPath(); g.ellipse(lx, ly + 4, rr, rr * 1.35, 0, 0, 7); g.fill();
      }
    }
  });
}

function souqNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    const r = mulberry(311);
    // lantern posts
    for (let lx = 200; lx < w; lx += 620) {
      g.strokeStyle = '#08060e'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(lx, h); g.lineTo(lx, h - 250); g.quadraticCurveTo(lx, h - 276, lx + 34, h - 278); g.stroke();
      const gx = lx + 44, gy = h - 272;
      const grd = g.createRadialGradient(gx, gy, 2, gx, gy, 92);
      grd.addColorStop(0, 'rgba(255,226,170,.95)');
      grd.addColorStop(0.18, 'rgba(255,170,80,.6)');
      grd.addColorStop(1, 'rgba(255,140,60,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(gx, gy, 92, 0, 7); g.fill();
      // hanging lantern shape
      g.fillStyle = '#3a1a0c';
      g.fillRect(gx - 3, gy - 26, 6, 10);
      g.fillStyle = '#ffd79a';
      g.beginPath(); g.ellipse(gx, gy, 11, 15, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(120,50,10,.5)';
      g.fillRect(gx - 11, gy - 1, 22, 2);
      g.fillRect(gx - 1, gy - 15, 2, 30);
    }
    // pottery jars and sacks
    for (let px = 90; px < w; px += 520) {
      const base = h - 6;
      for (let i = 0; i < 3; i++) {
        const jx = px + i * 36, jh = 36 + (i % 2) * 12;
        const jg = g.createLinearGradient(jx - 16, base - jh, jx + 16, base);
        jg.addColorStop(0, 'rgba(196,104,58,.95)');
        jg.addColorStop(0.55, 'rgba(140,66,38,.95)');
        jg.addColorStop(1, 'rgba(74,32,22,.98)');
        g.fillStyle = jg;
        g.beginPath();
        g.ellipse(jx, base - jh * 0.42, 16, jh * 0.48, 0, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(48,22,14,.98)';
        g.fillRect(jx - 7, base - jh - 6, 14, 9);
        g.fillStyle = 'rgba(255,205,150,.3)';
        g.beginPath(); g.ellipse(jx - 5, base - jh * 0.5, 5, jh * 0.24, 0, 0, 7); g.fill();
      }
      // stacked crates
      g.fillStyle = 'rgba(58,36,20,.98)';
      g.fillRect(px + 120, base - 46, 54, 46);
      g.fillRect(px + 128, base - 82, 44, 36);
      g.strokeStyle = 'rgba(255,190,130,.22)'; g.lineWidth = 2;
      g.strokeRect(px + 120, base - 46, 54, 46);
      g.strokeRect(px + 128, base - 82, 44, 36);
    }
    g.fillStyle = 'rgba(255,255,255,.05)';
    g.fillRect(0, h - 6, w, 6);
  });
}
// ================================================================ corniche
function cornicheFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(313);
    let x = -30;
    const items = [];
    while (x < w + 30) {
      const bw = 46 + r() * 96;
      const bh = 70 + r() * 210;
      items.push({ x, bw, bh, s: r() * 999, tower: r() < 0.09 });
      x += bw + 6 + r() * 26;
    }
    for (const it of items) {
      for (const xx of wrapX(it.x, it.bw, w)) {
        const q = mulberry(it.s);
        const y = h - it.bh;
        g.fillStyle = bldGrad(g, y, it.bh, 'rgba(44,74,116,.97)', 'rgba(20,38,68,.99)');
        g.fillRect(xx, y, it.bw, it.bh);
        g.fillStyle = 'rgba(180,215,255,.16)';
        g.fillRect(xx, y, it.bw, 1.6);
        roofClutter(g, xx, y, it.bw, q, 'rgba(24,44,76,.96)');
        windowGrid(g, xx, y, it.bw, it.bh, q, 0.55, 15, 20, 0.42);
        if (it.tower) {
          const tx = xx + it.bw * 0.5, ty = y - 78;
          g.fillStyle = 'rgba(30,56,92,.98)';
          g.fillRect(tx - 5, ty, 10, 78);
          g.beginPath(); g.ellipse(tx, ty, 20, 12, 0, 0, 7); g.fill();
          g.fillRect(tx - 2, ty - 30, 4, 30);
          g.fillStyle = 'rgba(255,200,140,.65)';
          g.beginPath(); g.ellipse(tx, ty - 2, 13, 6, 0, 0, 7); g.fill();
          g.fillStyle = 'rgba(255,220,160,.9)';
          g.beginPath(); g.arc(tx, ty - 32, 2.4, 0, 7); g.fill();
        }
      }
    }
    // glow where the city meets the river
    const hz = g.createLinearGradient(0, h - 110, 0, h);
    hz.addColorStop(0, 'rgba(140,190,240,0)');
    hz.addColorStop(0.65, 'rgba(150,190,230,.1)');
    hz.addColorStop(1, 'rgba(200,225,250,.26)');
    g.fillStyle = hz;
    g.fillRect(0, h - 110, w, 110);
  });
}

function cornicheMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(419);
    const top = h - 158;
    // river
    const water = g.createLinearGradient(0, top, 0, h);
    water.addColorStop(0, 'rgba(46,86,130,1)');
    water.addColorStop(0.4, 'rgba(18,44,74,1)');
    water.addColorStop(1, 'rgba(6,14,28,1)');
    g.fillStyle = water;
    g.fillRect(0, top, w, 158);
    // horizon line where the city meets the water
    g.fillStyle = 'rgba(200,228,255,.3)';
    g.fillRect(0, top, w, 1.3);
    // city light columns reflecting on the water
    for (let i = 0; i < 26; i++) {
      const x = r() * w;
      const ww2 = 3 + r() * 7;
      const hh2 = 30 + r() * 120;
      const warm = r() < 0.6;
      const col = warm ? '255,190,130,' : '170,215,255,';
      const grd = g.createLinearGradient(0, top, 0, top + hh2);
      grd.addColorStop(0, 'rgba(' + col + '0.22)');
      grd.addColorStop(0.5, 'rgba(' + col + '0.07)');
      grd.addColorStop(1, 'rgba(' + col + '0)');
      g.fillStyle = grd;
      g.fillRect(x, top, ww2, hh2);
    }
    // ripples
    for (let i = 0; i < 120; i++) {
      const y = top + 4 + r() * 150;
      const x = r() * w;
      const len = 10 + r() * 70;
      g.fillStyle = 'rgba(200,230,255,' + (0.05 + r() * 0.16).toFixed(2) + ')';
      g.fillRect(x, y, len, 1.4);
    }
    // moon column
    const rx = w * 0.52;
    for (let i = 0; i < 22; i++) {
      const y = top + 3 + i * 7;
      const ww2 = 18 + Math.sin(i * 0.7) * 12 + i * 1.3;
      g.fillStyle = 'rgba(232,242,255,' + Math.max(0, 0.16 - i * 0.006).toFixed(3) + ')';
      g.fillRect(rx - ww2 / 2, y, ww2, 1.6);
    }
    // feluccas
    for (let bx = 260; bx < w; bx += 780) {
      const by = h - 116 - (bx % 3) * 8;
      const sc = 1.05 + (bx % 4) * 0.07;
      g.save();
      g.translate(bx, by);
      g.scale(sc, sc);
      // hull
      g.fillStyle = 'rgba(6,12,24,.99)';
      g.beginPath();
      g.moveTo(-60, 0); g.quadraticCurveTo(0, 18, 62, -3);
      g.quadraticCurveTo(0, 9, -60, 0);
      g.fill();
      // mast
      g.strokeStyle = 'rgba(8,14,26,.99)'; g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(3, -132); g.stroke();
      // lateen sail
      const sail = g.createLinearGradient(3, -130, 50, -6);
      sail.addColorStop(0, 'rgba(246,246,250,.95)');
      sail.addColorStop(0.55, 'rgba(226,230,240,.9)');
      sail.addColorStop(1, 'rgba(196,208,226,.88)');
      g.fillStyle = sail;
      g.beginPath();
      g.moveTo(3, -128);
      g.quadraticCurveTo(58, -84, 50, -8);
      g.quadraticCurveTo(14, -22, 3, -128);
      g.fill();
      g.strokeStyle = 'rgba(120,140,170,.5)'; g.lineWidth = 1.6; g.stroke();
      // lantern on deck
      const lg = g.createRadialGradient(-26, -12, 1, -26, -12, 26);
      lg.addColorStop(0, 'rgba(255,215,150,.9)');
      lg.addColorStop(1, 'rgba(255,170,90,0)');
      g.fillStyle = lg; g.beginPath(); g.arc(-26, -12, 26, 0, 7); g.fill();
      g.restore();
      // reflection
      const grd = g.createRadialGradient(bx, by + 6, 2, bx, by + 6, 90);
      grd.addColorStop(0, 'rgba(190,220,255,.12)');
      grd.addColorStop(1, 'rgba(190,220,255,0)');
      g.fillStyle = grd; g.beginPath(); g.ellipse(bx, by + 6, 90, 16, 0, 0, 7); g.fill();
    }
    // bank wall at the water's edge
    g.fillStyle = 'rgba(8,14,28,.99)';
    g.fillRect(0, h - 16, w, 16);
    g.fillStyle = 'rgba(200,230,255,.22)';
    g.fillRect(0, h - 16, w, 2);
  });
}

function cornicheNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    // low railing so the river stays visible
    g.fillStyle = '#060c1c';
    g.fillRect(0, h - 88, w, 4.5);
    g.fillRect(0, h - 58, w, 3);
    for (let x = 0; x < w; x += 52) {
      g.fillStyle = '#060c1c';
      g.fillRect(x, h - 94, 4.5, 94);
      g.fillStyle = 'rgba(190,225,255,.10)';
      g.fillRect(x + 1, h - 94, 1.4, 88);
    }
    // palms
    for (let px = 320; px < w; px += 720) {
      const ph = 168;
      const base = h - 6;
      g.strokeStyle = '#04070f'; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(px, base); g.quadraticCurveTo(px - 9, base - ph * 0.6, px + 1, base - ph); g.stroke();
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * 0.4;
        g.beginPath();
        g.moveTo(px + 1, base - ph);
        g.quadraticCurveTo(
          px + 1 + Math.cos(a) * 34, base - ph + Math.sin(a) * 24 - 8,
          px + 1 + Math.cos(a) * 62, base - ph + Math.sin(a) * 34 + 10
        );
        g.lineWidth = 4.5; g.strokeStyle = '#04070f'; g.stroke();
      }
    }
    // lamps
    for (let lx = 560; lx < w; lx += 720) {
      g.strokeStyle = '#04070f'; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(lx, h - 6); g.lineTo(lx, h - 250); g.stroke();
      const gx = lx, gy = h - 258;
      const grd = g.createRadialGradient(gx, gy, 2, gx, gy, 96);
      grd.addColorStop(0, 'rgba(214,238,255,.92)');
      grd.addColorStop(0.2, 'rgba(150,200,255,.5)');
      grd.addColorStop(1, 'rgba(120,180,255,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(gx, gy, 96, 0, 7); g.fill();
      g.fillStyle = '#f6fbff';
      g.beginPath(); g.ellipse(gx, gy, 11, 8, 0, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(190,220,255,.08)';
    g.fillRect(0, h - 8, w, 8);
  });
}
// ================================================================ desert
function desertFar() {
  return makeTile(TILE, 430, (g, w, h) => {
    const r = mulberry(631);
    // pyramids
    const pyr = [];
    for (let x = 150; x < w; x += 700) {
      pyr.push({ x, base: h - 44, w: 260 + r() * 70, h: 196 + r() * 40 });
      pyr.push({ x: x + 250, base: h - 40, w: 170 + r() * 40, h: 128 + r() * 30 });
      pyr.push({ x: x + 420, base: h - 38, w: 104, h: 74 });
    }
    for (const p of pyr) {
      for (const xx of wrapX(p.x, p.w, w)) {
        g.fillStyle = bldGrad(g, p.base - p.h, p.h, 'rgba(24,14,30,.99)', 'rgba(14,9,20,1)');
        g.beginPath();
        g.moveTo(xx, p.base);
        g.lineTo(xx + p.w * 0.5, p.base - p.h);
        g.lineTo(xx + p.w, p.base);
        g.closePath(); g.fill();
        // lit face
        g.fillStyle = 'rgba(255,170,120,.2)';
        g.beginPath();
        g.moveTo(xx + p.w * 0.5, p.base - p.h);
        g.lineTo(xx + p.w, p.base);
        g.lineTo(xx + p.w * 0.58, p.base);
        g.closePath(); g.fill();
        // rim
        g.strokeStyle = 'rgba(255,195,145,.34)'; g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(xx + p.w * 0.5, p.base - p.h);
        g.lineTo(xx + p.w, p.base);
        g.stroke();
      }
    }
    // dune ridges in front of the pyramids
    const dune = (y0, amp, col, seed) => {
      const q = mulberry(seed);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, h);
      let y = y0;
      for (let x = 0; x <= w; x += 60) {
        y = y0 + Math.sin(x * 0.004 + q() * 0.6) * amp + Math.sin(x * 0.011) * amp * 0.4;
        g.lineTo(x, y);
      }
      g.lineTo(w, h); g.closePath(); g.fill();
    };
    dune(h - 104, 14, 'rgba(56,34,58,.98)', 11);
    dune(h - 58, 10, 'rgba(36,22,42,1)', 12);
    const hz = g.createLinearGradient(0, h - 240, 0, h);
    hz.addColorStop(0, 'rgba(140,80,120,0)');
    hz.addColorStop(0.6, 'rgba(170,90,110,.14)');
    hz.addColorStop(1, 'rgba(255,150,90,.26)');
    g.fillStyle = hz;
    g.fillRect(0, h - 240, w, 240);
  });
}

function desertMid() {
  return makeTile(TILE, 380, (g, w, h) => {
    const r = mulberry(733);
    const dune = (y0, amp, col, seed, rim) => {
      const q = mulberry(seed);
      const pts = [];
      for (let x = 0; x <= w; x += 40) {
        pts.push([x, y0 + Math.sin(x * 0.0035 + q() * 0.8) * amp + Math.sin(x * 0.009 + 1.2) * amp * 0.45]);
      }
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(0, h);
      for (const p of pts) g.lineTo(p[0], p[1]);
      g.lineTo(w, h); g.closePath(); g.fill();
      if (rim) {
        g.strokeStyle = rim; g.lineWidth = 2.2;
        g.beginPath();
        for (let i = 0; i < pts.length; i++) i ? g.lineTo(pts[i][0], pts[i][1]) : g.moveTo(pts[i][0], pts[i][1]);
        g.stroke();
      }
    };
    dune(h - 168, 30, 'rgba(66,40,58,.98)', 21, 'rgba(255,180,130,.18)');
    dune(h - 108, 22, 'rgba(44,26,44,1)', 22, 'rgba(255,170,120,.14)');
    dune(h - 48, 14, 'rgba(28,17,30,1)', 23, 'rgba(255,170,120,.1)');
    // camel caravan
    for (let cx = 300; cx < w; cx += 1080) {
      const cy = h - 140;
      g.fillStyle = 'rgba(12,7,16,.98)';
      for (let i = 0; i < 4; i++) {
        const x = cx + i * 60, s = 0.95 + i * 0.05;
        g.save(); g.translate(x, cy); g.scale(s, s);
        g.beginPath(); g.ellipse(0, -24, 22, 12, 0, 0, 7); g.fill();
        g.beginPath(); g.ellipse(-2, -34, 11, 8, 0, 0, 7); g.fill();
        g.beginPath();
        g.moveTo(17, -28); g.quadraticCurveTo(26, -44, 33, -42);
        g.quadraticCurveTo(28, -33, 24, -24); g.closePath(); g.fill();
        g.fillRect(-15, -15, 4.5, 17); g.fillRect(9, -15, 4.5, 17);
        g.beginPath(); g.arc(34, -43, 4.4, 0, 7); g.fill();
        g.restore();
      }
      // camel driver
      g.fillStyle = 'rgba(12,7,16,.98)';
      const dx = cx - 42, dy = cy + 4;
      g.fillRect(dx - 3, dy - 26, 7, 26);
      g.beginPath(); g.arc(dx, dy - 32, 5.4, 0, 7); g.fill();
    }
    // oasis + campfire
    for (let px = 900; px < w; px += 1260) {
      for (let i = 0; i < 3; i++) {
        const x = px + i * 30, ph = 128 + i * 20, base = h - 44;
        g.strokeStyle = 'rgba(12,8,18,.98)'; g.lineWidth = 5; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + 8, base - ph * 0.6, x + 3, base - ph); g.stroke();
        for (let k = 0; k < 7; k++) {
          const a = -Math.PI / 2 + (k - 3) * 0.44;
          g.beginPath();
          g.moveTo(x + 3, base - ph);
          g.quadraticCurveTo(x + 3 + Math.cos(a) * 28, base - ph + Math.sin(a) * 18 - 6, x + 3 + Math.cos(a) * 50, base - ph + Math.sin(a) * 26 + 10);
          g.lineWidth = 3.6; g.strokeStyle = 'rgba(12,8,18,.98)'; g.stroke();
        }
      }
      const fx = px + 110, fy = h - 30;
      const grd = g.createRadialGradient(fx, fy, 2, fx, fy, 110);
      grd.addColorStop(0, 'rgba(255,196,120,.6)');
      grd.addColorStop(0.4, 'rgba(255,140,60,.24)');
      grd.addColorStop(1, 'rgba(255,120,50,0)');
      g.fillStyle = grd; g.beginPath(); g.arc(fx, fy, 110, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,235,180,.95)';
      g.beginPath(); g.moveTo(fx - 8, fy); g.quadraticCurveTo(fx, fy - 26, fx + 8, fy); g.closePath(); g.fill();
    }
  });
}

function desertNear() {
  return makeTile(TILE, 320, (g, w, h) => {
    const r = mulberry(837);
    // rocks
    for (let rx = 240; rx < w; rx += 520) {
      const s = 0.9 + (rx % 5) * 0.14;
      g.fillStyle = 'rgba(14,9,18,.98)';
      g.beginPath();
      g.moveTo(rx - 44 * s, h - 4);
      g.quadraticCurveTo(rx - 28 * s, h - 50 * s, rx + 2 * s, h - 52 * s);
      g.quadraticCurveTo(rx + 34 * s, h - 44 * s, rx + 48 * s, h - 4);
      g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,180,130,.12)';
      g.beginPath();
      g.moveTo(rx + 2 * s, h - 52 * s);
      g.quadraticCurveTo(rx + 34 * s, h - 44 * s, rx + 48 * s, h - 4);
      g.lineTo(rx + 6 * s, h - 4); g.closePath(); g.fill();
    }
    // dry shrubs
    for (let sx = 90; sx < w; sx += 300) {
      g.strokeStyle = 'rgba(12,8,16,.98)'; g.lineWidth = 2.8; g.lineCap = 'round';
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + (i - 3.5) * 0.32 + r() * 0.1;
        g.beginPath();
        g.moveTo(sx, h - 4);
        g.quadraticCurveTo(sx + Math.cos(a) * 12, h - 26, sx + Math.cos(a) * 28, h - 36 - r() * 12);
        g.stroke();
      }
    }
    // dune ridge line with warm rim
    const q = mulberry(9);
    g.strokeStyle = 'rgba(255,190,140,.16)'; g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= w; x += 40) {
      const y = h - 12 + Math.sin(x * 0.006 + q() * 0.5) * 7;
      x ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
  });
}

// ================================================================ grounds
function drawGroundStreet() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#141d3a');
    g.addColorStop(0.18, '#0a1128');
    g.addColorStop(1, '#04060f');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 110);
    r.addColorStop(0, 'rgba(255,150,80,.22)');
    r.addColorStop(1, 'rgba(255,150,80,0)');
    const walk = ctx.createLinearGradient(0, GROUND, 0, GROUND + 44);
    walk.addColorStop(0, 'rgba(255,205,160,.14)');
    walk.addColorStop(1, 'rgba(255,205,160,0)');
    P.ground = [g, r, walk];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 110);
  ctx.fillStyle = P.ground[2];
  ctx.fillRect(-40, GROUND, WW + 80, 44);
  ctx.fillStyle = 'rgba(255,215,170,.55)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  const seg = 96, gap = 78, total = seg + gap;
  const off = game.dist % total;
  ctx.fillStyle = 'rgba(255,235,205,.16)';
  for (let x = -off - total; x < WW + total; x += total) {
    roundRect(ctx, x, GROUND + 88, seg, 9, 4.5);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,235,205,.05)';
  const pw = 64, poff = (game.dist * 0.66) % pw;
  for (let x = -poff - pw; x < WW + pw; x += pw) ctx.fillRect(x, GROUND + 2, 1.5, 40);
  ctx.fillRect(-40, GROUND + 42, WW + 80, 1.5);
  ctx.fillStyle = 'rgba(255,170,90,.05)';
  for (let x = -((game.dist * 0.62) % 430) + 70; x < WW + 200; x += 430) {
    ctx.beginPath(); ctx.ellipse(x, GROUND + 60, 46, 16, 0, 0, 7); ctx.fill();
  }
  for (let i = 0; i < 3; i++) {
    const px = ((i * 331 + 150 - game.dist * 0.45) % (WW + 420) + (WW + 420)) % (WW + 420) - 210;
    ctx.fillStyle = 'rgba(255,168,108,' + (0.05 + i * 0.012) + ')';
    ctx.beginPath(); ctx.ellipse(px, GROUND + 64 + i * 16, 56 - i * 9, 11 - i * 2, 0, 0, 7); ctx.fill();
  }
}

function drawGroundSouq() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#3b2a30');
    g.addColorStop(0.22, '#211520');
    g.addColorStop(1, '#0b070d');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 150);
    r.addColorStop(0, 'rgba(255,170,100,.3)');
    r.addColorStop(1, 'rgba(255,140,70,0)');
    P.ground = [g, r];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 150);
  // stone slabs
  const sw = 118, sh = 52;
  const ox = game.dist % sw;
  ctx.fillStyle = 'rgba(255,225,190,.07)';
  for (let i = 0; i < 5; i++) {
    const y = GROUND + 6 + i * sh;
    for (let x = -ox - sw; x < WW + sw; x += sw) ctx.fillRect(x + (i % 2 ? sw / 2 : 0), y, sw - 3, 2);
    ctx.fillRect(-40, y + sh - 2, WW + 80, 1.5);
  }
  // market mats
  const mats = ['rgba(160,60,60,.22)', 'rgba(60,110,120,.22)', 'rgba(150,110,50,.22)'];
  for (let i = 0; i < 3; i++) {
    const mx = ((i * 430 + 120 - game.dist * 0.55) % (WW + 520) + (WW + 520)) % (WW + 520) - 260;
    ctx.fillStyle = mats[i % 3];
    ctx.fillRect(mx, GROUND + 52 + i * 30, 168, 24);
    ctx.fillStyle = 'rgba(255,220,180,.1)';
    ctx.fillRect(mx, GROUND + 52 + i * 30, 168, 2.5);
  }
  ctx.fillStyle = 'rgba(255,210,160,.45)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  // lantern pools
  for (let i = 0; i < 4; i++) {
    const px = ((i * 421 + 210 - game.dist * 0.8) % (WW + 500) + (WW + 500)) % (WW + 500) - 250;
    const grd = ctx.createRadialGradient(px, GROUND + 46, 4, px, GROUND + 46, 130);
    grd.addColorStop(0, 'rgba(255,196,130,.18)');
    grd.addColorStop(1, 'rgba(255,170,100,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.ellipse(px, GROUND + 46, 130, 36, 0, 0, 7); ctx.fill();
  }
}

function drawGroundCorniche() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#243046');
    g.addColorStop(0.22, '#121b2c');
    g.addColorStop(1, '#05080f');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 130);
    r.addColorStop(0, 'rgba(180,215,255,.2)');
    r.addColorStop(1, 'rgba(150,200,255,0)');
    P.ground = [g, r];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 130);
  const sw = 150, sh = 58;
  const ox = game.dist % sw;
  ctx.fillStyle = 'rgba(215,232,255,.09)';
  for (let i = 0; i < 4; i++) {
    const y = GROUND + 8 + i * sh;
    for (let x = -ox - sw; x < WW + sw; x += sw) ctx.fillRect(x + (i % 2 ? sw / 2 : 0), y, sw - 4, 2);
    ctx.fillRect(-40, y + sh - 2, WW + 80, 1.4);
  }
  ctx.fillStyle = 'rgba(220,238,255,.5)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  for (let i = 0; i < 4; i++) {
    const px = ((i * 397 + 160 - game.dist * 0.7) % (WW + 460) + (WW + 460)) % (WW + 460) - 230;
    const grd = ctx.createRadialGradient(px, GROUND + 40, 4, px, GROUND + 40, 120);
    grd.addColorStop(0, 'rgba(180,215,255,.14)');
    grd.addColorStop(1, 'rgba(150,190,255,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.ellipse(px, GROUND + 40, 120, 32, 0, 0, 7); ctx.fill();
  }
}

function drawGroundDesert() {
  if (!P.ground) {
    const g = ctx.createLinearGradient(0, GROUND, 0, VH);
    g.addColorStop(0, '#4a3038');
    g.addColorStop(0.16, '#2e1c28');
    g.addColorStop(0.6, '#1a1018');
    g.addColorStop(1, '#0c070e');
    const r = ctx.createLinearGradient(0, GROUND, 0, GROUND + 150);
    r.addColorStop(0, 'rgba(255,175,120,.26)');
    r.addColorStop(1, 'rgba(255,150,90,0)');
    P.ground = [g, r];
  }
  ctx.fillStyle = P.ground[0];
  ctx.fillRect(-40, GROUND, WW + 80, VH - GROUND + 40);
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 150);
  // sand ripples
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 8; i++) {
    const y = GROUND + 14 + i * 26;
    const off = (game.dist * (0.35 + i * 0.05)) % 280;
    ctx.strokeStyle = 'rgba(255,205,170,' + (0.1 - i * 0.008).toFixed(3) + ')';
    ctx.beginPath();
    for (let x = -off - 280; x < WW + 280; x += 40) {
      const yy = y + Math.sin((x + i * 37) * 0.02) * 4;
      if (x === -off - 280) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,215,175,.45)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);
  // pebbles
  const r2 = mulberry(5);
  for (let i = 0; i < 46; i++) {
    const x = (r2() * WW + game.dist * 0.5) % (WW + 60) - 30;
    const y = GROUND + 20 + r2() * 180;
    ctx.fillStyle = 'rgba(255,205,170,' + (0.05 + r2() * 0.06).toFixed(2) + ')';
    ctx.beginPath(); ctx.ellipse(x, y, 2 + r2() * 4, 1.4 + r2() * 2, 0, 0, 7); ctx.fill();
  }
}
// ================================================================ environments
const ENVS = {
  street: {
    key: 'street', name: 'الشارع', where: 'شارع بالليل',
    sky: [[0, '#04081c'], [0.35, '#0b1338'], [0.62, '#2a2350'], [0.82, '#7c3a3f'], [1, '#d4703a']],
    sun: { x: 0.68, y: -26, r: 300, c1: 'rgba(255,196,120,.95)', c2: 'rgba(255,150,70,.55)', c3: 'rgba(255,110,60,.16)' },
    moon: { x: 0.52, y: 118, r: 46 },
    stars: 70, amb: { col: '255,178,96', n: 26, up: 26, side: 22 },
    obst: ['pothole', 'barrier', 'cone', 'crate', 'bin'], groundEnemy: 'cat', airEnemy: 'pigeon',
    ground: drawGroundStreet, far: streetFar, mid: streetMid, near: streetNear, music: 'street'
  },
  souq: {
    key: 'souq', name: 'السوق', where: 'سوق شعبي',
    sky: [[0, '#0a0716'], [0.34, '#1c1030'], [0.66, '#40203a'], [0.88, '#8a4326'], [1, '#c4642e']],
    sun: { x: 0.3, y: 40, r: 280, c1: 'rgba(255,170,90,.6)', c2: 'rgba(255,140,70,.35)', c3: 'rgba(255,110,50,.1)' },
    moon: { x: 0.72, y: 96, r: 34 },
    stars: 34, amb: { col: '255,196,120', n: 34, up: 34, side: 16 },
    obst: ['sack', 'basket', 'roll', 'jar', 'stack'], groundEnemy: 'cat', airEnemy: 'pigeon',
    ground: drawGroundSouq, far: souqFar, mid: souqMid, near: souqNear, music: 'souq'
  },
  corniche: {
    key: 'corniche', name: 'الكورنيش', where: 'كورنيش النيل',
    sky: [[0, '#020616'], [0.36, '#061027'], [0.66, '#0e2a4e'], [0.86, '#1e4a72'], [1, '#3d7396']],
    sun: null,
    moon: { x: 0.52, y: 108, r: 62 },
    stars: 90, amb: { col: '200,225,255', n: 22, up: 12, side: 30 },
    obst: ['netpile', 'bench', 'railing', 'icebox', 'bollard'], groundEnemy: 'cat', airEnemy: 'gull',
    ground: drawGroundCorniche, far: cornicheFar, mid: cornicheMid, near: cornicheNear, music: 'corniche'
  },
  desert: {
    key: 'desert', name: 'الصحرا', where: 'صحرا بالليل',
    sky: [[0, '#04040e'], [0.32, '#0c1030'], [0.62, '#2a1e42'], [0.84, '#5e3040'], [1, '#8c4a34']],
    sun: null,
    moon: { x: 0.62, y: 130, r: 74 },
    stars: 130, amb: { col: '255,200,150', n: 18, up: 18, side: 46 },
    obst: ['dune', 'thorn', 'log', 'rock', 'cactus', 'deadpalm'], groundEnemy: 'scorpion', airEnemy: 'vulture',
    ground: drawGroundDesert, far: desertFar, mid: desertMid, near: desertNear, music: 'desert'
  }
};
const ENV_ORDER = ['street', 'souq', 'corniche', 'desert'];

function env() { return ENVS[game.env] || ENVS.street; }

function layersFor(k) {
  if (!LAY[k]) {
    const e = ENVS[k] || ENVS.street;
    LAY[k] = { far: e.far(), mid: e.mid(), near: e.near() };
  }
  return LAY[k];
}
function buildLayers() { layersFor(game ? game.env : 'street'); }

// ---------------------------------------------------------------- sky
const moonCv = (() => {
  const c = document.createElement('canvas');
  c.width = 220; c.height = 220;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(240,246,255,.97)';
  g.beginPath(); g.arc(110, 110, 92, 0, 7); g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.arc(148, 84, 84, 0, 7); g.fill();
  return c;
})();

const stars = (() => {
  const r = mulberry(99), a = [];
  for (let i = 0; i < 150; i++) a.push({ x: r(), y: r() * 0.58, s: 0.6 + r() * 1.7, p: r() * 6.28 });
  return a;
})();

function drawSky() {
  const e = env();
  const k = 'sky_' + e.key;
  if (!P[k]) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND + 40);
    for (const s of e.sky) g.addColorStop(s[0], s[1]);
    P[k] = g;
  }
  ctx.fillStyle = P[k];
  ctx.fillRect(-40, -40, WW + 80, GROUND + 60);

  if (e.sun) {
    const sx = WW * e.sun.x, sy = GROUND + e.sun.y;
    const kk = 'sun_' + e.key;
    if (!P[kk]) {
      const rg = ctx.createRadialGradient(sx, sy, 4, sx, sy, e.sun.r);
      rg.addColorStop(0, e.sun.c1);
      rg.addColorStop(0.18, e.sun.c2);
      rg.addColorStop(0.6, e.sun.c3);
      rg.addColorStop(1, 'rgba(255,110,60,0)');
      P[kk] = rg;
    }
    ctx.fillStyle = P[kk];
    ctx.beginPath(); ctx.arc(sx, sy, e.sun.r, 0, 7); ctx.fill();
  }

  if (e.moon) {
    const mx = WW * e.moon.x, my = e.moon.y, r = e.moon.r;
    ctx.save();
    ctx.shadowColor = 'rgba(190,210,255,.45)'; ctx.shadowBlur = 26;
    ctx.drawImage(moonCv, mx - r, my - r, r * 2, r * 2);
    ctx.restore();
  }

  for (let i = 0; i < e.stars; i++) {
    const s = stars[i];
    const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(game.t * 1.7 + s.p));
    ctx.fillStyle = 'rgba(255,255,255,' + a * 0.8 + ')';
    ctx.fillRect(s.x * WW, s.y * GROUND, s.s, s.s);
  }

  const amb = e.amb;
  for (let i = 0; i < amb.n; i++) {
    const sp = 0.25 + (i % 7) * 0.06;
    const x = ((i * 137.7 + game.t * amb.side * sp + game.dist * 0.06) % (WW + 80)) - 40;
    const y = GROUND - ((game.t * amb.up * sp + i * 61) % (GROUND * 0.92));
    const a = 0.22 + 0.4 * (0.5 + 0.5 * Math.sin(game.t * 2 + i));
    ctx.fillStyle = 'rgba(' + amb.col + ',' + a + ')';
    ctx.beginPath(); ctx.arc(x, y, 1.6 + (i % 3) * 0.9, 0, 7); ctx.fill();
  }
}

function tileDraw(cv2, offset, bottomY, alpha) {
  const h = cv2.height / 2, w = cv2.width / 2;
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  let x = -offset;
  while (x < WW + 40) {
    ctx.drawImage(cv2, x, bottomY - h, w, h);
    x += w;
  }
  ctx.globalAlpha = 1;
}

function drawForeground() {
  const off = (game.dist * 1.3) % 240;
  ctx.fillStyle = '#01030a';
  ctx.fillRect(-40, VH - 26, WW + 80, 60);
  for (let x = -off - 240; x < WW + 240; x += 240) {
    ctx.beginPath();
    ctx.ellipse(x, VH - 18, 96, 40, 0, 0, 7);
    ctx.ellipse(x + 118, VH - 12, 74, 30, 0, 0, 7);
    ctx.fill();
  }
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
// ---------------------------------------------------------------- state
const S = { menu: 'menu', play: 'play', pause: 'pause', over: 'over', up: 'levelup' };
let state = S.menu;

const LEVELS = [
  { env: 'street', goal: 550, speedMax: 780, enemies: 0.16 },
  { env: 'souq', goal: 700, speedMax: 860, enemies: 0.28 },
  { env: 'corniche', goal: 850, speedMax: 940, enemies: 0.38 },
  { env: 'desert', goal: 1000, speedMax: 1010, enemies: 0.46 }
];

function levelCfg(n) {
  const base = LEVELS[(n - 1) % LEVELS.length];
  const cycle = Math.floor((n - 1) / LEVELS.length);
  return {
    env: base.env,
    goal: base.goal + cycle * 140,
    speedMax: Math.min(1180, base.speedMax + cycle * 70),
    enemies: Math.min(0.8, base.enemies + cycle * 0.06)
  };
}

const game = {
  t: 0, dist: 0, levelDist: 0, speed: SPEED0, score: 0, coins: 0, gems: 0, bonus: 0, lives: 3,
  y: 0, vy: 0, onGround: true, jumps: 0, coyote: 0, buffer: 0,
  runPhase: 0, squash: 0, invuln: 0, shake: 0,
  obstacles: [], pickups: [], enemies: [], parts: [], pops: [],
  nextSpawn: 900,
  best: +(localStorage.getItem('zizoRunBest') || 0),
  bestLevel: +(localStorage.getItem('zizoRunLevel') || 1),
  newBest: false,
  level: 1, cfg: levelCfg(1), goalDist: 5500, levelStart: 0, hits: 0, stars: 0, levelDone: 0,
  env: 'street', shield: 0, magnet: 0, boostT: 0, maxHearts: 3,
  menuScroll: 0, dead: false,
  px: 0, steer: 0, armor: 0, carUsed: false
};

function setEnvKey(k) {
  if (!ENVS[k]) k = 'street';
  if (game.env === k && LAY[k]) return;
  game.env = k;
  clearPaints();
  layersFor(k);
  Music.setEnv(ENVS[k].music);
}

function resetRun() {
  game.t = 0; game.dist = 0; game.levelDist = 0; game.speed = SPEED0;
  game.score = 0; game.coins = 0; game.gems = 0; game.bonus = 0; game.lives = 3;
  game.y = 0; game.vy = 0; game.onGround = true; game.jumps = 0; game.coyote = 0; game.buffer = 0;
  game.runPhase = 0; game.squash = 0; game.invuln = 0; game.shake = 0;
  game.obstacles = []; game.pickups = []; game.enemies = []; game.parts = []; game.pops = [];
  game.nextSpawn = 820; game.newBest = false; game.dead = false;
  game.level = 1; game.cfg = levelCfg(1);
  game.goalDist = game.cfg.goal * METER; game.levelStart = 0;
  game.hits = 0; game.stars = 0; game.shield = 0; game.magnet = 0;
  game.boostT = 0; game.maxHearts = 3;
  game.px = 0; game.steer = 0; game.armor = veh().armor; game.carUsed = veh().armor > 0;
  applyPerks();
  setEnvKey(game.cfg.env);
  renderHearts();
  paintLevel();
}

// ---------------------------------------------------------------- hearts
const HEART = '<svg viewBox="0 0 24 24"><path fill="#ff5d6c" d="M12 21s-7.5-4.6-9.3-9A5.6 5.6 0 0 1 12 5.6 5.6 5.6 0 0 1 21.3 12C19.5 16.4 12 21 12 21z"/><path fill="rgba(255,255,255,.35)" d="M8.4 8.1a2.6 2.6 0 0 1 2.3-1.2 2.6 2.6 0 0 0-2.6 2.4z"/></svg>';
function renderHearts() {
  const n = Math.max(3, game.maxHearts || 3, game.lives);
  elHearts.innerHTML = HEART.repeat(n);
  [...elHearts.children].forEach((el, i) => { if (i >= game.lives) el.classList.add('gone'); });
}

function paintLevel() {
  elLvlLabel.textContent = 'المستوى ' + game.level;
  elLvlGoal.textContent = game.cfg.goal + ' م';
  elLvlFill.style.width = '0%';
}

// ---------------------------------------------------------------- spawning
const ENEMY = {
  cat: { w: 80, h: 58, y: 0, speed: 120, air: false },
  scorpion: { w: 70, h: 42, y: 0, speed: 95, air: false },
  pigeon: { w: 70, h: 44, y: 106, speed: 45, air: true },
  gull: { w: 78, h: 46, y: 116, speed: 65, air: true },
  vulture: { w: 88, h: 50, y: 124, speed: 78, air: true }
};

const OBST = {
  // street
  pothole: { w: 120, h: 26 }, barrier: { w: 124, h: 58 }, cone: { w: 52, h: 66 },
  crate: { w: 76, h: 84 }, bin: { w: 64, h: 104 },
  // souq
  sack: { w: 108, h: 48 }, basket: { w: 88, h: 64 }, roll: { w: 96, h: 72 },
  jar: { w: 58, h: 98 }, stack: { w: 84, h: 122 },
  // corniche
  netpile: { w: 100, h: 42 }, bench: { w: 116, h: 62 }, railing: { w: 124, h: 76 },
  icebox: { w: 86, h: 80 }, bollard: { w: 46, h: 92 },
  // desert
  dune: { w: 136, h: 40 }, thorn: { w: 84, h: 50 }, log: { w: 104, h: 54 },
  rock: { w: 96, h: 58 }, cactus: { w: 52, h: 112 }, deadpalm: { w: 54, h: 124 }
};

// a shuffled bag so every obstacle of a place shows up before any repeats
let kindBag = [], kindBagEnv = '';
function pickKind(list) {
  if (kindBagEnv !== game.env || !kindBag.length) {
    kindBag = list.slice();
    for (let i = kindBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = kindBag[i]; kindBag[i] = kindBag[j]; kindBag[j] = t;
    }
    kindBagEnv = game.env;
  }
  return kindBag.pop();
}

function addObstacle(wx, kind) {
  const d = OBST[kind] || OBST.crate;
  game.obstacles.push({ wx, w: d.w, h: d.h, kind, hit: false });
}
function addCoin(wx, y) { game.pickups.push({ wx, y, kind: 'coin', taken: false, phase: Math.random() * 6.28 }); }
function addPickup(wx, y, kind) { game.pickups.push({ wx, y, kind, taken: false, phase: Math.random() * 6.28 }); }
function addCoinArc(wx, count, baseY, span) {
  for (let i = 0; i < count; i++) {
    const p = count === 1 ? 0.5 : i / (count - 1);
    addCoin(wx + i * span, baseY - Math.sin(p * Math.PI) * 105);
  }
}
function addEnemy(wx, kind) {
  const d = ENEMY[kind] || ENEMY.cat;
  game.enemies.push({
    wx, kind, w: d.w, h: d.h,
    y: d.y + (d.air ? rnd(-24, 34) : 0),
    vx: d.speed, dead: false, phase: Math.random() * 6.28, air: d.air
  });
}

function spawnPattern() {
  const cfg = game.cfg;
  const e = env();
  const d = Math.min(1, Math.max(0, (game.speed - SPEED0) / Math.max(1, cfg.speedMax - SPEED0)));
  const base = game.dist + WW + 140;
  const gap = () => game.speed * rnd(1.15, 1.72 - d * 0.28);
  const list = e.obst;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const maxH = Math.max.apply(null, list.map((k) => OBST[k].h));
  const sorted = list.slice().sort((a, b) => OBST[b].h - OBST[a].h);
  const tallK = () => pick(sorted.slice(0, Math.min(3, sorted.length)));
  const lowK = () => {
    const c = list.filter((k) => OBST[k].h <= maxH * 0.62);
    return pick(c.length ? c : list);
  };
  const wideLowK = () => {
    const c = list.filter((k) => OBST[k].h <= maxH * 0.5);
    return pick(c.length ? c : list);
  };

  if (Math.random() < cfg.enemies) {
    addEnemy(base, Math.random() < 0.64 ? e.groundEnemy : e.airEnemy);
    if (Math.random() < 0.45) addCoinArc(base - 30, 4, 158, 44);
    game.nextSpawn = base + gap();
    return;
  }
  const r = Math.random();
  if (r < 0.30) {
    // one obstacle, any kind from this place
    addObstacle(base, pickKind(list));
    if (Math.random() < 0.55) addCoinArc(base - 30, 4, 132, 42);
    game.nextSpawn = base + gap();
  } else if (r < 0.44) {
    // a tall one: jump early
    addObstacle(base, tallK());
    if (Math.random() < 0.5) addCoinArc(base - 34, 3, 172, 38);
    game.nextSpawn = base + gap() * 1.06;
  } else if (r < 0.54) {
    // a low, wide one: a long jump
    addObstacle(base, wideLowK());
    game.nextSpawn = base + gap();
  } else if (r < 0.66) {
    // two of the same, close together
    const k = lowK();
    addObstacle(base, k);
    addObstacle(base + 102, k);
    game.nextSpawn = base + 102 + gap();
  } else if (r < 0.78) {
    // low then tall: two different jumps
    addObstacle(base, lowK());
    addObstacle(base + 128, tallK());
    if (Math.random() < 0.6) addCoinArc(base + 50, 5, 176, 44);
    game.nextSpawn = base + 128 + gap();
  } else if (r < 0.86 && d > 0.22) {
    // three in a row, mixed
    addObstacle(base, lowK());
    addObstacle(base + 110, tallK());
    addObstacle(base + 220, lowK());
    game.nextSpawn = base + 220 + gap();
  } else if (r < 0.94) {
    const n = 4 + Math.floor(Math.random() * 4);
    if (Math.random() < 0.5) addCoinArc(base, n, 210, 56);
    else for (let i = 0; i < n; i++) addCoin(base + i * 56, 62);
    if (Math.random() < 0.4) addPickup(base + n * 56 * 0.5, 128, 'gem');
    game.nextSpawn = base + n * 56 + game.speed * rnd(0.7, 1.1);
  } else {
    const kinds2 = ['gem', 'gem', 'heart', 'shield', 'magnet'];
    addPickup(base, 120, kinds2[Math.floor(Math.random() * kinds2.length)]);
    addCoinArc(base + 96, 3, 132, 46);
    game.nextSpawn = base + 210 + gap() * 0.8;
  }
}

// ---------------------------------------------------------------- particles
function puff(x, y, n, opt) {
  opt = opt || {};
  for (let i = 0; i < n; i++) {
    game.parts.push({
      x, y,
      vx: rnd(-1, 1) * (opt.spread || 90) - (opt.push || 0),
      vy: rnd(-1, 0.2) * (opt.up || 120),
      life: rnd(0.35, 0.8), age: 0,
      size: rnd(2.5, 6.5) * (opt.size || 1),
      col: opt.col || 'rgba(220,200,180,',
      grav: opt.grav === undefined ? 260 : opt.grav
    });
  }
}
function popText(x, y, txt, col) {
  game.pops.push({ x, y, txt, age: 0, life: 0.75, col: col || '#ffd98a' });
}

// ---------------------------------------------------------------- input
function jumpPress() {
  if (state === S.menu) { startRun(); return; }
  if (state !== S.play) return;
  game.buffer = 0.14;
}
function jumpRelease() {}

function doJump() {
  const VV = veh();
  const pw = (1 + 0.08 * (wallet.jump || 0) + (game.boostT > 0 ? 0.24 : 0)) * VV.jump;
  const px = charX + (game.px || 0);
  const canGround = game.onGround || game.coyote > 0;
  if (canGround) {
    game.vy = -JUMP_V * pw; game.onGround = false; game.coyote = 0; game.jumps = 1;
    game.squash = -0.12; AudioKit.jump();
    puff(px - 14, GROUND - 4, 5, { col: 'rgba(255,200,150,', up: 90, spread: 70 });
  } else if (game.jumps < 2 && VV.dbl) {
    game.vy = -JUMP2_V * pw; game.jumps = 2; AudioKit.jump2();
    game.squash = -0.14;
    puff(px, GROUND - game.y - 40, 7, { col: 'rgba(255,180,120,', up: 130, spread: 120, grav: 120 });
  }
}
// ---------------------------------------------------------------- autopilot (used for capture + demo)
let autoPlay = false;
function autoDrive() {
  if (state !== S.play) return;
  const lead = game.speed * 0.235;
  const airborne = !game.onGround;
  let near = 0;
  const scan = (sx, l) => { if (sx > charX - 16 && sx < charX + l) near = 1; };
  for (const o of game.obstacles) {
    if (o.hit) continue;
    scan(charX + (o.wx - game.dist), airborne ? lead * 0.5 : lead);
  }
  for (const e of game.enemies) {
    if (e.dead) continue;
    scan(charX + (e.wx - game.dist), airborne ? lead * 0.5 : lead * (e.air ? 1.22 : 1));
  }
  if (!near) return;
  if (!airborne) { game.buffer = 0.12; return; }
  if (game.jumps < 2 && game.vy > 60 && Math.random() < 0.2) game.buffer = 0.12;
}

// ---------------------------------------------------------------- update
let hudT = 0;

function update(dt) {
  game.t += dt;
  Music.tick();

  if (state === S.menu) {
    game.menuScroll += dt * 150;
    game.runPhase += dt * 9;
    return;
  }
  if (state !== S.play) return;

  if (autoPlay) autoDrive();

  const cfg = game.cfg;
  const VV = veh();
  game.speed = Math.min(cfg.speedMax * VV.spd, game.speed + SPEED_ACC * VV.spd * dt);
  const v = game.speed;
  game.dist += v * dt;
  game.levelDist = game.dist - game.levelStart;

  // vertical physics
  if (!game.onGround) {
    game.vy += GRAV * VV.grav * dt;
    game.y -= game.vy * dt;
    if (game.y <= 0) {
      game.y = 0; game.onGround = true; game.jumps = 0;
      if (game.vy > 500) {
        game.squash = Math.min(0.22, game.vy / 5200);
        puff(charX - 8, GROUND - 2, 8, { col: 'rgba(230,215,195,', up: 100, spread: 150, size: 1.1 });
        if (game.vy > 900) game.shake = Math.max(game.shake, 3);
      }
      game.vy = 0;
    }
  } else {
    game.coyote = 0.09;
    game.runPhase += dt * (8 + v / 120);
  }
  game.coyote = Math.max(0, game.coyote - dt);
  game.buffer = Math.max(0, game.buffer - dt);
  if (game.buffer > 0 && (game.onGround || game.coyote > 0 || game.jumps < 2)) { doJump(); game.buffer = 0; }

  // sideways lean, machine mode only: hold to ride across, release to drift back
  const reach = VV.reach || 0;
  if (reach > 0) {
    const tgt = game.steer ? game.steer * reach : 0;
    const step = (VV.steer || 0) * dt * (game.steer ? 1 : 0.5);
    if (game.px < tgt) game.px = Math.min(tgt, game.px + step);
    else if (game.px > tgt) game.px = Math.max(tgt, game.px - step);
  } else {
    game.px = 0;
  }
  const PX = charX + game.px;

  game.squash *= Math.pow(0.0015, dt);
  game.invuln = Math.max(0, game.invuln - dt);
  game.shield = Math.max(0, game.shield - dt);
  game.boostT = Math.max(0, game.boostT - dt);
  walletFlush(dt);
  game.magnet = Math.max(0, game.magnet - dt);
  game.shake *= Math.pow(0.002, dt);

  // dust while running
  if (game.onGround && Math.random() < dt * (mounted() ? 34 : 26)) {
    const m = mounted();
    puff(PX - 18, GROUND - 3, 1, {
      col: m ? (VV.id === 'car' ? 'rgba(190,190,205,' : 'rgba(240,214,180,') : 'rgba(220,200,180,',
      up: m ? 26 : 45, spread: m ? 62 : 45, size: m ? 0.9 : 0.75, grav: 60
    });
  }

  // spawn (stop a little before the gate so the finish is clean)
  const nearGoal = game.levelDist > game.goalDist - 620;
  if (!nearGoal) {
    while (game.nextSpawn < game.dist + WW + 220) spawnPattern();
  }

  // obstacles
  const cTop = GROUND - game.y - CHAR_H * 0.93;
  const cBot = GROUND - game.y - 6;
  const cL = PX - 40, cR = PX + 40;
  for (let i = game.obstacles.length - 1; i >= 0; i--) {
    const o = game.obstacles[i];
    const sx = charX + (o.wx - game.dist);
    if (sx < -260) { game.obstacles.splice(i, 1); continue; }
    if (o.hit) continue;
    const oL = sx - o.w / 2 + 7, oR = sx + o.w / 2 - 7;
    const oT = GROUND - o.h, oB = GROUND;
    if (cR > oL && cL < oR && cBot > oT && cTop < oB) {
      if (game.shield > 0) {
        o.hit = true;
        game.shield = 0;
        game.shake = 10;
        AudioKit.power();
        puff(sx, GROUND - o.h / 2, 14, { col: 'rgba(150,220,255,', up: 240, spread: 220, size: 1.1, grav: 480 });
        popText(sx, GROUND - o.h - 20, 'الدرع اتكسر', '#a8e4ff');
        continue;
      }
      if (game.invuln > 0) continue;
      o.hit = true;
      if (game.armor > 0) {
        // the car eats the hit instead of a heart
        game.armor--;
        game.shake = 12;
        game.speed = Math.max(SPEED0, game.speed * 0.86);
        AudioKit.hit();
        puff(sx, GROUND - o.h / 2, 13, { col: 'rgba(255,220,140,', up: 230, spread: 210, size: 1.05, grav: 500 });
        popText(sx, GROUND - o.h - 18, 'خبطة اتستحملت', '#ffd98a');
        if (navigator.vibrate) navigator.vibrate(35);
        continue;
      }
      game.lives -= VV.dmg;
      game.hits++;
      renderHearts();
      game.invuln = 1.5;
      game.shake = 16;
      game.speed = Math.max(SPEED0, game.speed * 0.7);
      AudioKit.hit();
      puff(sx, GROUND - o.h / 2, 16, { col: 'rgba(255,150,90,', up: 260, spread: 240, size: 1.15, grav: 520 });
      if (navigator.vibrate) navigator.vibrate(60);
      if (game.lives <= 0) { endRun(); return; }
    }
  }

  // enemies
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];
    e.wx -= e.vx * dt;
    e.phase += dt * (e.air ? 6 : 9);
    const sx = charX + (e.wx - game.dist);
    if (sx < -200 || e.dead) { if (e.dead || sx < -200) game.enemies.splice(i, 1); continue; }
    const eT = GROUND - e.y - e.h, eB = GROUND - e.y;
    const eL = sx - e.w / 2 + 10, eR = sx + e.w / 2 - 10;
    if (cR > eL && cL < eR && cBot > eT + 6 && cTop < eB) {
      const feet = GROUND - game.y;
      if (game.vy > 100 && feet < eT + e.h * 0.7) {
        // stomp
        e.dead = true;
        game.vy = -820;
        game.jumps = 1;
        game.bonus += 40;
        AudioKit.stomp();
        puff(sx, eT + e.h * 0.4, 12, { col: 'rgba(255,190,140,', up: 200, spread: 200, size: 1, grav: 420 });
        popText(sx, eT - 14, '+40', '#ffd98a');
        game.shake = Math.max(game.shake, 6);
        game.enemies.splice(i, 1);
        continue;
      }
      if (game.invuln > 0) continue;
      if (game.shield > 0) {
        game.shield = 0;
        AudioKit.power();
        puff(sx, eT + e.h / 2, 12, { col: 'rgba(150,220,255,', up: 220, spread: 200, size: 1.1, grav: 460 });
        popText(sx, eT - 20, 'الدرع اتكسر', '#a8e4ff');
        game.enemies.splice(i, 1);
        continue;
      }
      if (game.armor > 0) {
        game.armor--;
        game.shake = 12;
        game.speed = Math.max(SPEED0, game.speed * 0.88);
        AudioKit.hit();
        puff(sx, eT + e.h / 2, 12, { col: 'rgba(255,220,140,', up: 220, spread: 200, size: 1.05, grav: 480 });
        popText(sx, eT - 20, 'خبطة اتستحملت', '#ffd98a');
        game.enemies.splice(i, 1);
        if (navigator.vibrate) navigator.vibrate(35);
        continue;
      }
      game.lives -= VV.dmg;
      game.hits++;
      renderHearts();
      game.invuln = 1.5;
      game.shake = 16;
      game.speed = Math.max(SPEED0, game.speed * 0.72);
      AudioKit.hit();
      puff(sx, eT + e.h / 2, 14, { col: 'rgba(255,150,90,', up: 240, spread: 220, size: 1.1, grav: 500 });
      game.enemies.splice(i, 1);
      if (navigator.vibrate) navigator.vibrate(60);
      if (game.lives <= 0) { endRun(); return; }
    }
  }

  // pickups
  const magnetOn = game.magnet > 0;
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const p = game.pickups[i];
    let sx = charX + (p.wx - game.dist);
    if (sx < -120) { game.pickups.splice(i, 1); continue; }
    p.phase += dt * 5;
    if (magnetOn && p.kind === 'coin' && sx > PX + 20 && sx < PX + 330) {
      p.wx -= 520 * dt;
      p.y += ((GROUND - game.y - CHAR_H * 0.5) - (GROUND - p.y)) * dt * 2.6;
      sx = charX + (p.wx - game.dist);
    }
    const py = GROUND - p.y;
    const dx = sx - PX, dy = py - (GROUND - game.y - CHAR_H * 0.52);
    const rad = (p.kind === 'coin' ? COIN_R + 46 : 52);
    if (!p.taken && dx * dx + dy * dy < rad * rad) {
      p.taken = true;
      game.pickups.splice(i, 1);
      if (p.kind === 'coin') {
        game.coins++;
        wallet.coins += 1; walletDirty = true;
        AudioKit.coin();
        puff(sx, py, 5, { col: 'rgba(255,215,130,', up: 140, spread: 110, size: 0.9, grav: 80 });
        popText(sx + 6, py - 34, '+10');
      } else if (p.kind === 'gem') {
        game.gems++;
        wallet.gems += 1; walletDirty = true;
        game.bonus += 40;
        AudioKit.gem();
        puff(sx, py, 10, { col: 'rgba(140,220,255,', up: 190, spread: 160, size: 1, grav: 120 });
        popText(sx + 6, py - 34, '+50', '#a8e4ff');
      } else if (p.kind === 'heart') {
        if (game.lives < Math.max(5, game.maxHearts || 3)) game.lives++;
        renderHearts();
        AudioKit.heart();
        popText(sx, py - 30, 'قلب +', '#ff8fa0');
      } else if (p.kind === 'shield') {
        game.shield = 8;
        AudioKit.power();
        popText(sx, py - 30, 'درع', '#a8e4ff');
      } else if (p.kind === 'magnet') {
        game.magnet = 8;
        AudioKit.power();
        popText(sx, py - 30, 'مغناطيس', '#ffd98a');
      }
    }
  }

  // particles
  for (let i = game.parts.length - 1; i >= 0; i--) {
    const p = game.parts[i];
    p.age += dt;
    if (p.age > p.life) { game.parts.splice(i, 1); continue; }
    p.x += (p.vx - game.speed * 0.18) * dt;
    p.y += p.vy * dt;
    p.vy += p.grav * dt;
  }
  for (let i = game.pops.length - 1; i >= 0; i--) {
    const p = game.pops[i];
    p.age += dt; p.y -= 42 * dt;
    if (p.age > p.life) game.pops.splice(i, 1);
  }

  // score + hud
  game.score = Math.floor(game.dist / METER) + game.coins * 10 + game.gems * 40 + game.bonus;
  const sc = String(game.score);
  if (elScore.textContent !== sc) elScore.textContent = sc;
  const cc = String(game.coins);
  if (elCoins.textContent !== cc) elCoins.textContent = cc;
  const gc = String(game.gems);
  if (elGems.textContent !== gc) elGems.textContent = gc;
  const pct = Math.min(100, (game.levelDist / game.goalDist) * 100);
  elLvlFill.style.width = pct.toFixed(1) + '%';

  hudT += dt;
  if (hudT > 0.2) { hudT = 0; paintPowers(); }

  if (game.levelDist >= game.goalDist) completeLevel();
}

function paintPowers() {
  if (!elPowers) return;
  const parts = [];
  if (game.armor > 0) parts.push('<span class="pill gold">بودي <b>' + game.armor + '</b></span>');
  if (game.shield > 0) parts.push('<span class="pill blue">درع <b>' + Math.ceil(game.shield) + '</b></span>');
  if (game.magnet > 0) parts.push('<span class="pill gold">مغناطيس <b>' + Math.ceil(game.magnet) + '</b></span>');
  if (game.boostT > 0) parts.push('<span class="pill gold">نطة <b>' + Math.ceil(game.boostT) + '</b></span>');
  const html = parts.join('');
  if (elPowers.innerHTML !== html) elPowers.innerHTML = html;
}

// ---------------------------------------------------------------- level flow
function completeLevel() {
  if (state !== S.play) return;
  state = S.up;
  const stars = Math.max(1, 3 - game.hits);
  game.stars = stars;
  game.bonus += stars * 50;
  game.coins += 25;
  wallet.coins += 25; walletDirty = true;
  game.levelDone = game.level;
  const before = game.lives;
  game.lives = Math.min(Math.max(5, game.maxHearts || 3), game.lives + 1);
  renderHearts();
  const nextLevelNo = game.level + 1;
  if (nextLevelNo > game.bestLevel) {
    game.bestLevel = nextLevelNo;
    localStorage.setItem('zizoRunLevel', String(game.bestLevel));
  }
  const nx = levelCfg(nextLevelNo);
  $('lvNum').textContent = String(game.levelDone);
  $('lvStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('lvCoins').textContent = String(game.coins);
  $('lvScore').textContent = String(game.score);
  if (game.score > game.best) { game.best = game.score; localStorage.setItem('zizoRunBest', String(game.best)); }
  $('lvNext').textContent = 'المستوى الجاي: ' + ENVS[nx.env].name;
  $('lvReward').textContent = game.lives > before ? 'كسبت قلب زيادة ❤️' : 'قلوبك مليانة ❤️';
  $('lvPlace').textContent = ENVS[game.env].name;
  hud.classList.remove('on');
  show(upEl, true);
  AudioKit.levelup();
  if (navigator.vibrate) navigator.vibrate([30, 50, 30]);
}

function nextLevel() {
  game.level++;
  game.levelStart = game.dist;
  game.levelDist = 0;
  game.cfg = levelCfg(game.level);
  game.goalDist = game.cfg.goal * METER;
  game.hits = 0;
  game.speed = Math.max(SPEED0, game.cfg.speedMax * 0.6);
  game.obstacles = []; game.pickups = []; game.enemies = [];
  game.nextSpawn = game.dist + WW + 240;
  setEnvKey(game.cfg.env);
  state = S.play;
  show(upEl, false);
  hud.classList.add('on');
  paintLevel();
  paintPowers();
  Music.start(ENVS[game.cfg.env].music);
  AudioKit.start();
  try { history.pushState({ zr: 'play' }, ''); } catch (e) {}
  last = performance.now();
}
// ---------------------------------------------------------------- pickup art
const coinCv = (() => {
  const S2 = 160, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.24;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.3);
  halo.addColorStop(0, 'rgba(255,196,90,.5)');
  halo.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.3, 0, 7); g.fill();
  const disc = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  disc.addColorStop(0, '#fff0bb');
  disc.addColorStop(0.42, '#ffc94e');
  disc.addColorStop(1, '#cf7a10');
  g.fillStyle = disc; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  g.strokeStyle = 'rgba(120,64,6,.45)'; g.lineWidth = 3;
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  g.fillStyle = 'rgba(255,248,214,.92)';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? R * 0.2 : R * 0.46;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    i ? g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r) : g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  return c;
})();

const gemCv = (() => {
  const S2 = 160, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.3;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.2);
  halo.addColorStop(0, 'rgba(120,220,255,.55)');
  halo.addColorStop(1, 'rgba(90,190,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.2, 0, 7); g.fill();
  const grd = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  grd.addColorStop(0, '#e8fbff');
  grd.addColorStop(0.45, '#63c8ff');
  grd.addColorStop(1, '#1b6fd6');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(cx, cy - R);
  g.lineTo(cx + R * 0.78, cy - R * 0.24);
  g.lineTo(cx, cy + R);
  g.lineTo(cx - R * 0.78, cy - R * 0.24);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(cx - R * 0.78, cy - R * 0.24); g.lineTo(cx + R * 0.78, cy - R * 0.24);
  g.moveTo(cx, cy - R); g.lineTo(cx, cy + R);
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.75)';
  g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx - R * 0.78, cy - R * 0.24); g.lineTo(cx - R * 0.2, cy - R * 0.2); g.closePath(); g.fill();
  return c;
})();

const heartCv = (() => {
  const S2 = 140, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.3;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.4);
  halo.addColorStop(0, 'rgba(255,120,150,.5)');
  halo.addColorStop(1, 'rgba(255,90,130,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.4, 0, 7); g.fill();
  g.fillStyle = '#ff5d7c';
  g.beginPath();
  g.moveTo(cx, cy + R * 0.95);
  g.bezierCurveTo(cx - R * 1.5, cy - R * 0.2, cx - R * 0.55, cy - R * 1.25, cx, cy - R * 0.45);
  g.bezierCurveTo(cx + R * 0.55, cy - R * 1.25, cx + R * 1.5, cy - R * 0.2, cx, cy + R * 0.95);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.4)';
  g.beginPath(); g.ellipse(cx - R * 0.45, cy - R * 0.4, R * 0.22, R * 0.16, -0.5, 0, 7); g.fill();
  return c;
})();

const shieldCv = (() => {
  const S2 = 140, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.3;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.3);
  halo.addColorStop(0, 'rgba(120,200,255,.55)');
  halo.addColorStop(1, 'rgba(90,170,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.3, 0, 7); g.fill();
  const grd = g.createLinearGradient(cx, cy - R, cx, cy + R);
  grd.addColorStop(0, '#dff4ff');
  grd.addColorStop(0.5, '#63b8ff');
  grd.addColorStop(1, '#2a63c8');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(cx, cy - R * 1.1);
  g.lineTo(cx + R, cy - R * 0.6);
  g.lineTo(cx + R * 0.86, cy + R * 0.3);
  g.quadraticCurveTo(cx, cy + R * 1.2, cx - R * 0.86, cy + R * 0.3);
  g.lineTo(cx - R, cy - R * 0.6);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2.5; g.stroke();
  return c;
})();

const magnetCv = (() => {
  const S2 = 140, c = document.createElement('canvas');
  c.width = S2; c.height = S2;
  const g = c.getContext('2d');
  const cx = S2 / 2, cy = S2 / 2, R = S2 * 0.28;
  const halo = g.createRadialGradient(cx, cy, 2, cx, cy, R * 2.4);
  halo.addColorStop(0, 'rgba(255,190,110,.5)');
  halo.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(cx, cy, R * 2.4, 0, 7); g.fill();
  g.strokeStyle = '#e8452c'; g.lineWidth = R * 0.62; g.lineCap = 'butt';
  g.beginPath(); g.arc(cx, cy, R, Math.PI * 0.85, Math.PI * 2.15); g.stroke();
  g.strokeStyle = '#f2f4f8'; g.lineWidth = R * 0.62;
  g.beginPath(); g.moveTo(cx - R * 0.98, cy + R * 0.1); g.lineTo(cx - R * 0.98, cy + R * 0.6); g.stroke();
  g.beginPath(); g.moveTo(cx + R * 0.98, cy + R * 0.1); g.lineTo(cx + R * 0.98, cy + R * 0.6); g.stroke();
  return c;
})();

function drawPickup(p) {
  const x = charX + (p.wx - game.dist);
  const bob = Math.sin(game.t * 3 + p.phase) * 5;
  const y = GROUND - p.y + bob;
  ctx.save();
  ctx.translate(x, y);
  if (p.kind === 'coin') {
    const k = 0.3 + 0.7 * Math.abs(Math.cos(p.phase));
    const d = COIN_R * 4.6;
    ctx.scale(Math.max(0.46, k), 1);
    ctx.drawImage(coinCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'gem') {
    const d = 86;
    const pulse = 1 + Math.sin(game.t * 5 + p.phase) * 0.06;
    ctx.scale(pulse, pulse);
    ctx.drawImage(gemCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'heart') {
    const d = 74;
    ctx.scale(1 + Math.sin(game.t * 6) * 0.07, 1 + Math.sin(game.t * 6) * 0.07);
    ctx.drawImage(heartCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'shield') {
    const d = 80;
    ctx.drawImage(shieldCv, -d / 2, -d / 2, d, d);
  } else if (p.kind === 'magnet') {
    const d = 78;
    ctx.rotate(Math.sin(game.t * 2) * 0.2);
    ctx.drawImage(magnetCv, -d / 2, -d / 2, d, d);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- obstacles
function _gr(x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  return g;
}
function _rr(x, y, w, h, r) { roundRect(ctx, x, y, w, h, r); }

const OBST_NOSHADOW = { pothole: 1, dune: 1, netpile: 1, thorn: 1 };

const OBST_DRAW = {
  /* ------------------------------------------------ street */
  pothole(x, y, w, h) {
    const cy = y + h * 0.5;
    ctx.fillStyle = '#07060d';
    ctx.beginPath(); ctx.ellipse(x, cy, w / 2, h * 0.58, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,196,140,.42)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, cy, w / 2, h * 0.58, 0, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(26,20,36,.8)'; ctx.lineWidth = 2.5;
    const cr = [[-0.42, -0.1], [0.3, -0.5], [-0.1, 0.4], [0.44, 0.22]];
    for (const c of cr) {
      ctx.beginPath();
      ctx.moveTo(x + c[0] * w * 0.48, cy + c[1] * h * 0.5);
      ctx.lineTo(x + c[0] * w * 0.92, cy + c[1] * h * 2.1);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(150,140,170,.55)';
    ctx.beginPath(); ctx.ellipse(x - w * 0.2, y + h * 0.16, 5, 3, 0.4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w * 0.26, y + h * 0.2, 4, 2.5, -0.3, 0, 7); ctx.fill();
  },
  barrier(x, y, w, h) {
    ctx.fillStyle = '#2a3350';
    ctx.fillRect(x - w / 2 + 10, y + 14, 9, h - 14);
    ctx.fillRect(x + w / 2 - 19, y + 14, 9, h - 14);
    const barY = y + 6, barH = 26;
    ctx.save();
    _rr(x - w / 2, barY, w, barH, 5); ctx.clip();
    ctx.fillStyle = '#f4f6fb'; ctx.fillRect(x - w / 2, barY, w, barH);
    ctx.fillStyle = '#f2641d';
    for (let i = -2; i < 8; i++) {
      ctx.save();
      ctx.translate(x - w / 2 + i * 30, barY);
      ctx.rotate(-0.5);
      ctx.fillRect(0, -10, 16, 60);
      ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2.5;
    _rr(x - w / 2, barY, w, barH, 5); ctx.stroke();
  },
  cone(x, y, w, h) {
    ctx.fillStyle = '#f26a1d';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + w / 2, y + h - 8);
    ctx.lineTo(x - w / 2, y + h - 8);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.19, y + h * 0.42);
    ctx.lineTo(x + w * 0.19, y + h * 0.42);
    ctx.lineTo(x + w * 0.26, y + h * 0.62);
    ctx.lineTo(x - w * 0.26, y + h * 0.62);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1b2135';
    _rr(x - w * 0.62, y + h - 10, w * 1.24, 10, 3); ctx.fill();
  },
  crate(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#a86c33'], [0.5, '#7d4a20'], [1, '#5a3315']]);
    _rr(x - w / 2, y, w, h, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,20,6,.6)'; ctx.lineWidth = 3;
    _rr(x - w / 2, y, w, h, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,200,140,.28)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + 6, y + h * 0.34); ctx.lineTo(x + w / 2 - 6, y + h * 0.34);
    ctx.moveTo(x - w / 2 + 6, y + h * 0.68); ctx.lineTo(x + w / 2 - 6, y + h * 0.68);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,120,.22)';
    ctx.fillRect(x - w / 2 + 3, y + 3, 5, h - 6);
  },
  bin(x, y, w, h) {
    const bt = y + 16;
    ctx.fillStyle = _gr(x - w / 2, bt, x + w / 2, y + h, [[0, '#33503f'], [0.5, '#223a2e'], [1, '#16261e']]);
    _rr(x - w / 2, bt, w, h - 16, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.34)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      const bx = x - w / 2 + (w * i) / 4;
      ctx.beginPath(); ctx.moveTo(bx, bt + 8); ctx.lineTo(bx, y + h - 6); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(190,255,220,.16)';
    ctx.fillRect(x - w / 2 + 3, bt + 5, 4, h - 26);
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + 16, [[0, '#4f7159'], [1, '#2a4436']]);
    _rr(x - w / 2 - 4, y, w + 8, 16, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 2.5; _rr(x - w / 2 - 4, y, w + 8, 16, 6); ctx.stroke();
    ctx.fillStyle = '#93aca4'; _rr(x - 9, y - 8, 18, 9, 4); ctx.fill();
  },

  /* ------------------------------------------------ souq */
  sack(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#cdb88e'], [0.6, '#a48f68'], [1, '#7d6a49']]);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.22, y + 16);
    ctx.quadraticCurveTo(x - w * 0.52, y + h * 0.5, x - w * 0.46, y + h * 0.84);
    ctx.quadraticCurveTo(x - w * 0.22, y + h, x, y + h);
    ctx.quadraticCurveTo(x + w * 0.22, y + h, x + w * 0.46, y + h * 0.84);
    ctx.quadraticCurveTo(x + w * 0.52, y + h * 0.5, x + w * 0.22, y + 16);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a7654'; _rr(x - w * 0.24, y + 2, w * 0.48, 15, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,205,.28)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - w * 0.3, y + h * 0.42); ctx.lineTo(x + w * 0.3, y + h * 0.42); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - w * 0.34, y + h * 0.66); ctx.lineTo(x + w * 0.34, y + h * 0.66); ctx.stroke();
    ctx.fillStyle = 'rgba(255,245,215,.18)';
    ctx.beginPath(); ctx.ellipse(x - w * 0.16, y + h * 0.55, w * 0.1, h * 0.2, -0.2, 0, 7); ctx.fill();
  },
  basket(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#c9a05a'], [0.6, '#a3762f'], [1, '#7d5520']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + 10);
    ctx.quadraticCurveTo(x, y - 8, x + w / 2, y + 10);
    ctx.lineTo(x + w / 2 - 8, y + h);
    ctx.lineTo(x - w / 2 + 8, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(70,45,10,.5)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 6, y + 10 + (i * (h - 10)) / 4);
      ctx.lineTo(x + w / 2 - 6, y + 10 + (i * (h - 10)) / 4);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,210,150,.18)';
    ctx.beginPath(); ctx.ellipse(x, y + 6, w * 0.34, 6, 0, 0, 7); ctx.fill();
  },
  roll(x, y, w, h) {
    ctx.fillStyle = _gr(0, y, 0, y + h, [[0, '#bf4a31'], [0.5, '#8e2f22'], [1, '#5e1d15']]);
    _rr(x - w / 2, y, w, h, 9); ctx.fill();
    ctx.fillStyle = 'rgba(255,205,150,.45)';
    ctx.fillRect(x - w / 2 + 12, y + 9, 7, h - 18);
    ctx.fillRect(x + w / 2 - 30, y + 9, 7, h - 18);
    ctx.fillStyle = 'rgba(255,225,180,.22)';
    ctx.fillRect(x - w / 2 + 4, y + 4, w - 8, 3);
    ctx.fillStyle = '#e8c79a';
    ctx.beginPath(); ctx.ellipse(x + w / 2 - 8, y + h / 2, 10, h / 2 - 4, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8e2f22'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 3.6; a += 0.25) {
      const r = (a / (Math.PI * 3.6)) * (h / 2 - 6);
      const px = x + w / 2 - 8 + Math.cos(a) * r;
      const py = y + h / 2 + Math.sin(a) * r * 0.92;
      if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  },
  jar(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + h, [[0, '#c87343'], [0.55, '#9c4f28'], [1, '#6e331a']]);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.2, y + 6);
    ctx.quadraticCurveTo(x - w * 0.56, y + h * 0.42, x - w * 0.46, y + h * 0.78);
    ctx.quadraticCurveTo(x - w * 0.3, y + h, x, y + h);
    ctx.quadraticCurveTo(x + w * 0.3, y + h, x + w * 0.46, y + h * 0.78);
    ctx.quadraticCurveTo(x + w * 0.56, y + h * 0.42, x + w * 0.2, y + 6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#d98a52'; _rr(x - w * 0.25, y - 3, w * 0.5, 11, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,190,.32)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.4, y + h * 0.5);
    ctx.quadraticCurveTo(x, y + h * 0.63, x + w * 0.4, y + h * 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,220,180,.22)';
    ctx.beginPath(); ctx.ellipse(x - w * 0.17, y + h * 0.44, w * 0.1, h * 0.2, -0.28, 0, 7); ctx.fill();
  },
  stack(x, y, w, h) {
    const box = (bx, by, bw, bh, c1, c2) => {
      ctx.fillStyle = _gr(bx, by, bx + bw, by + bh, [[0, c1], [1, c2]]);
      _rr(bx, by, bw, bh, 5); ctx.fill();
      ctx.strokeStyle = 'rgba(40,22,6,.55)'; ctx.lineWidth = 2.5; _rr(bx, by, bw, bh, 5); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,210,150,.22)'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx + 4, by + bh * 0.5); ctx.lineTo(bx + bw - 4, by + bh * 0.5);
      ctx.stroke();
    };
    box(x - w / 2, y + h * 0.44, w, h * 0.56, '#8a5a2a', '#5c3716');
    box(x - w * 0.4, y, w * 0.8, h * 0.46, '#ad7137', '#7a4a1e');
    ctx.fillStyle = 'rgba(255,215,160,.18)';
    ctx.fillRect(x - w * 0.4 + 4, y + 4, 4, h * 0.46 - 8);
  },

  /* ------------------------------------------------ corniche */
  netpile(x, y, w, h) {
    ctx.fillStyle = _gr(x, y, x, y + h, [[0, 'rgba(58,80,96,.95)'], [1, 'rgba(24,38,52,.98)']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.34, y + h * 0.1, x, y + 2);
    ctx.quadraticCurveTo(x + w * 0.36, y + h * 0.1, x + w / 2, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(190,225,245,.3)'; ctx.lineWidth = 1.6;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * w * 0.12, y + h);
      ctx.quadraticCurveTo(x + i * w * 0.2, y + h * 0.4, x + i * w * 0.08, y + h * 0.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 4, y + h * (0.4 + i * 0.08));
      ctx.quadraticCurveTo(x, y + h * (0.28 + i * 0.08), x + w / 2 - 4, y + h * (0.4 + i * 0.08));
      ctx.stroke();
    }
    const fl = [[-0.3, 0.35], [0.12, 0.22], [0.34, 0.5], [-0.05, 0.6]];
    for (const f of fl) {
      ctx.fillStyle = '#f2a23c';
      ctx.beginPath(); ctx.arc(x + f[0] * w, y + f[1] * h, 5, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,240,200,.7)';
      ctx.beginPath(); ctx.arc(x + f[0] * w - 1.5, y + f[1] * h - 1.5, 1.8, 0, 7); ctx.fill();
    }
  },
  bench(x, y, w, h) {
    ctx.fillStyle = '#2f3a52';
    ctx.fillRect(x - w / 2 + 8, y + 22, 10, h - 22);
    ctx.fillRect(x + w / 2 - 18, y + 22, 10, h - 22);
    ctx.fillStyle = _gr(0, y, 0, y + 20, [[0, '#7b5a3a'], [1, '#4c3620']]);
    _rr(x - w / 2, y + 2, w, 16, 4); ctx.fill();
    _rr(x - w / 2, y + 24, w, 12, 4); ctx.fill();
    ctx.fillStyle = 'rgba(255,220,170,.16)';
    ctx.fillRect(x - w / 2 + 3, y + 3, w - 6, 2.5);
  },
  railing(x, y, w, h) {
    ctx.fillStyle = '#33405c';
    ctx.fillRect(x - w / 2 + 4, y + 4, 11, h - 4);
    ctx.fillRect(x + w / 2 - 15, y + 4, 11, h - 4);
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    ctx.fillRect(x - w / 2 + 5, y + 6, 3, h - 8);
    ctx.fillRect(x + w / 2 - 14, y + 6, 3, h - 8);
    ctx.fillStyle = _gr(0, y, 0, y + 14, [[0, '#5b6c92'], [1, '#38445f']]);
    _rr(x - w / 2, y, w, 14, 4); ctx.fill();
    _rr(x - w / 2, y + h * 0.46, w, 10, 3); ctx.fill();
    ctx.fillStyle = '#4a5673';
    const n = Math.max(4, Math.round(w / 24));
    for (let i = 1; i < n; i++) {
      const bx = x - w / 2 + (w * i) / n;
      ctx.fillRect(bx - 2.5, y + 14, 5, h - 14);
    }
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(x - w / 2 + 9.5, y + 7, 3, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(x + w / 2 - 9.5, y + 7, 3, 0, 7); ctx.fill();
  },
  icebox(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y + 18, x + w / 2, y + h, [[0, '#e6eef6'], [0.6, '#b9c8d8'], [1, '#8496ab']]);
    _rr(x - w / 2, y + 18, w, h - 18, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,55,75,.4)'; ctx.lineWidth = 2.5; _rr(x - w / 2, y + 18, w, h - 18, 7); ctx.stroke();
    ctx.fillStyle = _gr(x - w / 2, y, x + w / 2, y + 20, [[0, '#3f7fc0'], [1, '#265a90']]);
    _rr(x - w / 2 - 3, y, w + 6, 20, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(10,30,60,.45)'; ctx.lineWidth = 2.5; _rr(x - w / 2 - 3, y, w + 6, 20, 6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; _rr(x - w * 0.2, y + 5, w * 0.4, 6, 3); ctx.fill();
    ctx.strokeStyle = 'rgba(60,80,105,.5)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.16, y + 24); ctx.lineTo(x - w * 0.16, y + 42);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.22)';
    ctx.fillRect(x - w / 2 + 5, y + 24, 4, h - 32);
  },
  bollard(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, 0, x + w / 2, 0, [[0, '#39445f'], [0.45, '#5f6f92'], [1, '#2a3346']]);
    _rr(x - w / 2, y + 10, w, h - 10, 6); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x, y + 11, w / 2, 10, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,120,.9)';
    ctx.fillRect(x - w / 2, y + h * 0.3, w, 9);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    ctx.fillRect(x - w / 2 + 3, y + 14, 3, h - 22);
    ctx.strokeStyle = 'rgba(205,220,245,.45)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y + h * 0.58, 7, 0, 7); ctx.stroke();
  },

  /* ------------------------------------------------ desert */
  dune(x, y, w, h) {
    ctx.fillStyle = _gr(x, y, x, y + h, [[0, '#a8763f'], [0.55, '#8a5c30'], [1, '#63401f']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.22, y - 4, x + w * 0.1, y + 4);
    ctx.quadraticCurveTo(x + w * 0.34, y + 10, x + w / 2, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,150,.35)'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.42, y + h * 0.86);
    ctx.quadraticCurveTo(x - w * 0.18, y + 4, x + w * 0.08, y + 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(70,44,20,.4)'; ctx.lineWidth = 2;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x - w * 0.3 + i * w * 0.16, y + h * (0.5 + i * 0.16));
      ctx.quadraticCurveTo(x, y + h * (0.42 + i * 0.16), x + w * 0.3, y + h * (0.5 + i * 0.16));
      ctx.stroke();
    }
  },
  thorn(x, y, w, h) {
    ctx.strokeStyle = '#6d5a3a'; ctx.lineWidth = 3;
    const arms = [[-0.4, 0.1], [-0.22, -0.6], [0.02, 0.02], [0.24, -0.5], [0.42, 0.12]];
    for (const a of arms) {
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.quadraticCurveTo(x + a[0] * w * 0.5, y + h * 0.5, x + a[0] * w * 0.9, y + a[1] * h * 0.5);
      ctx.stroke();
    }
    ctx.strokeStyle = '#8a7550'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 14; i++) {
      const t = i / 14;
      const bx = x + Math.sin(i * 2.1) * w * 0.34;
      const by = y + h - t * h * 0.9;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 6, by - 5); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,190,130,.18)';
    ctx.beginPath(); ctx.ellipse(x, y + h - 4, w * 0.42, 6, 0, 0, 7); ctx.fill();
  },
  log(x, y, w, h) {
    ctx.fillStyle = _gr(0, y, 0, y + h, [[0, '#9b7546'], [0.5, '#7a5731'], [1, '#4d341c']]);
    _rr(x - w / 2, y + 6, w, h - 6, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(50,32,14,.45)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 10 + i * w * 0.22, y + 12);
      ctx.lineTo(x - w / 2 + 4 + i * w * 0.22, y + h - 6);
      ctx.stroke();
    }
    ctx.fillStyle = '#c9a56c';
    ctx.beginPath(); ctx.ellipse(x + w / 2 - 6, y + 6 + (h - 6) / 2, 8, (h - 6) / 2, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7a5731'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x + w / 2 - 6, y + 6 + (h - 6) / 2, 4, (h - 6) / 4, 0, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(255,225,180,.2)';
    ctx.fillRect(x - w / 2 + 8, y + 9, w - 26, 3);
  },
  rock(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, y + h, x + w / 2, y, [[0, '#3a3040'], [0.6, '#2a2434'], [1, '#4a3d4e']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.42, y + h * 0.2, x - w * 0.1, y);
    ctx.quadraticCurveTo(x + w * 0.3, y - h * 0.1, x + w * 0.5, y + h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,140,.16)';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.1, y);
    ctx.quadraticCurveTo(x + w * 0.3, y - h * 0.1, x + w * 0.5, y + h);
    ctx.lineTo(x + w * 0.1, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,14,24,.5)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.12, y + h * 0.2);
    ctx.lineTo(x + w * 0.02, y + h * 0.62);
    ctx.stroke();
  },
  cactus(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, 0, x + w / 2, 0, [[0, '#1f5c3a'], [0.45, '#2f7d4c'], [1, '#17492e']]);
    _rr(x - w / 2, y + 14, w, h - 14, 14); ctx.fill();
    _rr(x - w * 0.2, y + 30, w * 0.4, 10, 5); ctx.fill();
    _rr(x - w * 0.2, y + h * 0.55, w * 0.4, 10, 5); ctx.fill();
    // arms
    _rr(x - w / 2 - 14, y + h * 0.32, 18, 12, 6); ctx.fill();
    _rr(x - w / 2 - 14, y + h * 0.16, 12, h * 0.22, 6); ctx.fill();
    _rr(x + w / 2 - 4, y + h * 0.46, 18, 12, 6); ctx.fill();
    _rr(x + w / 2 + 2, y + h * 0.24, 12, h * 0.28, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - w * 0.16, y + 22); ctx.lineTo(x - w * 0.16, y + h - 8); ctx.stroke();
    ctx.strokeStyle = '#e9f2c8'; ctx.lineWidth = 1.4;
    for (let i = 0; i < 7; i++) {
      const sx = x - w / 2 - 4 + (i % 2) * (w + 4);
      const sy = y + h * 0.24 + i * h * 0.1;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (i % 2 ? 5 : -5), sy - 4); ctx.stroke();
    }
    ctx.fillStyle = '#ff7d9a';
    ctx.beginPath(); ctx.arc(x, y + 10, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath(); ctx.arc(x, y + 10, 2.6, 0, 7); ctx.fill();
  },
  deadpalm(x, y, w, h) {
    ctx.fillStyle = _gr(x - w / 2, 0, x + w / 2, 0, [[0, '#6b4f2e'], [0.45, '#8d6b3d'], [1, '#543c22']]);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y + h);
    ctx.quadraticCurveTo(x - w * 0.28, y + h * 0.5, x - w * 0.1, y + 6);
    ctx.lineTo(x + w * 0.16, y);
    ctx.quadraticCurveTo(x + w * 0.2, y + h * 0.5, x + w / 2, y + h);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(40,26,12,.5)'; ctx.lineWidth = 2;
    for (let i = 1; i < 5; i++) {
      const yy = y + (h * i) / 5;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.4, yy);
      ctx.quadraticCurveTo(x, yy - 6, x + w * 0.4, yy + 2);
      ctx.stroke();
    }
    // dry fronds at the top
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 3;
    const fr = [[-0.9, -0.5], [-0.5, -0.9], [0.2, -1], [0.8, -0.6], [0.95, -0.1]];
    for (const f of fr) {
      ctx.beginPath();
      ctx.moveTo(x, y + 6);
      ctx.quadraticCurveTo(x + f[0] * w * 0.7, y - 18, x + f[0] * w * 1.1, y - 22 + f[1] * 14);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,225,180,.16)';
    ctx.fillRect(x - w * 0.2, y + 10, 4, h * 0.7);
  }
};

function drawObstacle(o) {
  const x = charX + (o.wx - game.dist);
  const y = GROUND - o.h;
  const fn = OBST_DRAW[o.kind] || OBST_DRAW.crate;
  if (!OBST_NOSHADOW[o.kind]) {
    ctx.fillStyle = 'rgba(0,0,0,.26)';
    ctx.beginPath();
    ctx.ellipse(x, GROUND + 2, o.w * 0.54, 7, 0, 0, 7);
    ctx.fill();
  }
  ctx.save();
  fn(x, y, o.w, o.h);
  ctx.restore();
}
// ---------------------------------------------------------------- enemies
function drawCat(x, feet, e) {
  const body = '#0b0a14';
  const wag = Math.sin(e.phase) * 10;
  ctx.fillStyle = 'rgba(0,0,0,.42)';
  ctx.beginPath(); ctx.ellipse(x, feet + 2, 40, 8, 0, 0, 7); ctx.fill();
  // tail
  ctx.strokeStyle = body; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + 26, feet - 34);
  ctx.quadraticCurveTo(x + 46, feet - 44 + wag * 0.4, x + 44, feet - 66 + wag);
  ctx.stroke();
  // legs
  ctx.lineWidth = 8;
  const l1 = Math.sin(e.phase) * 7, l2 = Math.sin(e.phase + Math.PI) * 7;
  ctx.beginPath(); ctx.moveTo(x - 14, feet - 24); ctx.lineTo(x - 14 + l1, feet - 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 12, feet - 24); ctx.lineTo(x + 12 + l2, feet - 2); ctx.stroke();
  // body
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(x, feet - 34, 32, 18, 0, 0, 7); ctx.fill();
  // head
  ctx.beginPath(); ctx.arc(x - 26, feet - 44, 16, 0, 7); ctx.fill();
  // ears
  ctx.beginPath(); ctx.moveTo(x - 34, feet - 56); ctx.lineTo(x - 30, feet - 70); ctx.lineTo(x - 22, feet - 58); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 20, feet - 58); ctx.lineTo(x - 14, feet - 70); ctx.lineTo(x - 12, feet - 55); ctx.closePath(); ctx.fill();
  // eyes
  const glow = 0.55 + 0.45 * Math.sin(e.phase * 1.6);
  ctx.fillStyle = 'rgba(255,190,90,' + glow + ')';
  ctx.beginPath(); ctx.arc(x - 32, feet - 46, 2.6, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 22, feet - 46, 2.6, 0, 7); ctx.fill();
  // rim light
  ctx.strokeStyle = 'rgba(255,180,120,.22)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x - 26, feet - 44, 16, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke();
}

function drawScorpion(x, feet, e) {
  const body = '#120c16';
  ctx.fillStyle = 'rgba(0,0,0,.42)';
  ctx.beginPath(); ctx.ellipse(x, feet + 2, 34, 7, 0, 0, 7); ctx.fill();
  ctx.fillStyle = body;
  // legs
  ctx.strokeStyle = body; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 11;
    const sw = Math.sin(e.phase + i) * 3;
    ctx.beginPath();
    ctx.moveTo(x + off, feet - 16);
    ctx.lineTo(x + off - 10, feet - 6 + sw);
    ctx.lineTo(x + off - 16, feet - 1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + off, feet - 16);
    ctx.lineTo(x + off + 10, feet - 6 - sw);
    ctx.lineTo(x + off + 16, feet - 1);
    ctx.stroke();
  }
  // body segments
  ctx.beginPath(); ctx.ellipse(x + 4, feet - 20, 20, 10, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x - 12, feet - 22, 11, 8, 0, 0, 7); ctx.fill();
  // claws
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x - 20, feet - 24); ctx.lineTo(x - 32, feet - 30); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 20, feet - 18); ctx.lineTo(x - 33, feet - 14); ctx.stroke();
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(x - 34, feet - 31, 4.6, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x - 35, feet - 13, 4.6, 0, 7); ctx.fill();
  // tail
  const wob = Math.sin(e.phase * 1.4) * 4;
  ctx.strokeStyle = body; ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x + 20, feet - 24);
  ctx.quadraticCurveTo(x + 34, feet - 34, x + 28 + wob * 0.4, feet - 48);
  ctx.quadraticCurveTo(x + 22, feet - 60, x + 14 + wob, feet - 56);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,170,90,.85)';
  ctx.beginPath(); ctx.arc(x + 13 + wob, feet - 57, 3.4, 0, 7); ctx.fill();
}

function drawBird(x, feet, e) {
  const isGull = e.kind === 'gull';
  const body = isGull ? 'rgba(228,236,248,.9)' : (e.kind === 'vulture' ? '#0c0a12' : '#1a1722');
  const cy = feet - e.h * 0.5;
  const flap = Math.sin(e.phase * 2.4);
  ctx.save();
  ctx.translate(x, cy);
  // wings
  ctx.fillStyle = body;
  const wl = e.w * 0.62, wh = e.h * 0.52;
  ctx.beginPath();
  ctx.moveTo(-4, -2);
  ctx.quadraticCurveTo(-wl * 0.5, -wh * (0.9 + flap * 0.6), -wl, -wh * (0.15 + flap * 0.5));
  ctx.quadraticCurveTo(-wl * 0.5, -wh * 0.1 + 6, -4, 6);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, -2);
  ctx.quadraticCurveTo(wl * 0.5, -wh * (0.9 - flap * 0.6), wl, -wh * (0.15 - flap * 0.5));
  ctx.quadraticCurveTo(wl * 0.5, -wh * 0.1 + 6, 4, 6);
  ctx.closePath(); ctx.fill();
  // body
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, e.w * 0.34, e.h * 0.3, 0, 0, 7); ctx.fill();
  // head + beak (facing the runner: to the left)
  ctx.beginPath(); ctx.arc(-e.w * 0.3, -e.h * 0.1, e.h * 0.2, 0, 7); ctx.fill();
  ctx.fillStyle = isGull ? '#f0a33a' : '#e8a24a';
  ctx.beginPath();
  ctx.moveTo(-e.w * 0.4, -e.h * 0.12);
  ctx.lineTo(-e.w * 0.56, -e.h * 0.06);
  ctx.lineTo(-e.w * 0.4, -e.h * 0.02);
  ctx.closePath(); ctx.fill();
  // eye
  ctx.fillStyle = isGull ? '#20304a' : 'rgba(255,190,90,.9)';
  ctx.beginPath(); ctx.arc(-e.w * 0.34, -e.h * 0.14, 2.2, 0, 7); ctx.fill();
  ctx.restore();
}

function drawEnemy(e) {
  const x = charX + (e.wx - game.dist);
  const feet = GROUND - e.y;
  if (e.kind === 'cat') drawCat(x, feet, e);
  else if (e.kind === 'scorpion') drawScorpion(x, feet, e);
  else drawBird(x, feet, e);
}

// ---------------------------------------------------------------- hero
function drawHero() {
  if (!cellsReady) return;
  const feetY = GROUND - game.y;
  const px = charX + (game.px || 0);
  const VV = veh();
  const mountedNow = VV.id !== 'foot';
  const fi = mountedNow ? 0 : (game.onGround ? (Math.floor(game.runPhase) % RUN_FRAMES) : RUN_FRAMES);
  const img = cells[Math.min(fi, cells.length - 1)];

  const sh = Math.max(0.1, 1 - game.y / 560);
  ctx.fillStyle = 'rgba(0,0,0,' + 0.5 * sh + ')';
  ctx.beginPath();
  const sw0 = VV.id === 'foot' ? 54 : VV.id === 'car' ? 104 : 78;
  ctx.ellipse(px + 2, GROUND + 3, sw0 * sh + 10, 11 * sh + 3, 0, 0, 7);
  ctx.fill();

  const w = CELL_W * RUN_SCALE, h = CELL_H * RUN_SCALE;
  const bob = game.onGround ? Math.sin(game.runPhase * 2.094) * 2.2 : 0;

  ctx.save();
  ctx.translate(px, feetY + bob);
  if (game.shield > 0) {
    const r = h * 0.62;
    const a = 0.22 + 0.12 * Math.sin(game.t * 6);
    const grd = ctx.createRadialGradient(0, -h * 0.5, r * 0.2, 0, -h * 0.5, r);
    grd.addColorStop(0, 'rgba(120,210,255,0)');
    grd.addColorStop(0.72, 'rgba(120,210,255,' + a * 0.5 + ')');
    grd.addColorStop(1, 'rgba(170,235,255,' + a + ')');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(0, -h * 0.5, r, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(190,240,255,' + (0.35 + 0.2 * Math.sin(game.t * 6)) + ')';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, -h * 0.5, r, 0, 7); ctx.stroke();
  }
  if (game.invuln > 0 && Math.floor(game.t * 22) % 2 === 0) ctx.globalAlpha = 0.42;
  const sq = game.squash;
  if (VV.id === 'foot') {
    ctx.scale(1 + sq * 0.5, 1 - sq);
    if (!game.onGround) ctx.rotate(Math.max(-0.1, Math.min(0.14, game.vy / 9500)));
    ctx.drawImage(img, -w / 2, -h, w, h);
  } else {
    drawMounted(VV, img, w, h);
  }
  ctx.restore();

  if (game.magnet > 0) {
    ctx.strokeStyle = 'rgba(255,200,120,' + (0.18 + 0.1 * Math.sin(game.t * 8)) + ')';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const r = 70 + i * 34 + Math.sin(game.t * 4 + i) * 6;
      ctx.beginPath(); ctx.arc(px, feetY - h * 0.5, r, 0.2, Math.PI - 0.2); ctx.stroke();
    }
  }
}

// ---------------------------------------------------------------- vehicle art
const RIDE = {
  bike:    { seat: 116, scale: 0.90, cut: 0.62, lean: 0.16, wheelR: 48, hipX: -10, kneeX: 30, kneeY: -74, footX: 4, footY: -50, handX: 30, handY: -148, barX: 88, barY: -124 },
  car:     { seat: 108, scale: 0.80, cut: 0.38, lean: 0.01, wheelR: 52, dx: 16 },
  bicycle: { seat: 120, scale: 0.90, cut: 0.60, lean: 0.24, wheelR: 44, hipX: -10, kneeX: 34, kneeY: -86, footX: 10, footY: -44, handX: 26, handY: -152, barX: 74, barY: -132 }
};

// short forearm from the rider's hand to the grip
function drawForearm(g, R) {
  if (!R.barX) return;
  g.lineCap = 'round';
  g.strokeStyle = 'rgba(232,224,208,.92)';
  g.lineWidth = 12;
  g.beginPath(); g.moveTo(R.handX, R.handY); g.lineTo(R.barX, R.barY); g.stroke();
  g.strokeStyle = 'rgba(120,100,80,.35)';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(R.handX + 2, R.handY + 5); g.lineTo(R.barX, R.barY + 4); g.stroke();
  g.fillStyle = 'rgba(58,44,34,.95)';
  g.beginPath(); g.arc(R.barX, R.barY, 7.5, 0, 7); g.fill();
}

// legs in denim so the rider sits on the bike instead of hovering over it
function drawLegs(g, R) {
  if (!R.footX && R.footX !== 0) return;
  const hip = [R.hipX, -R.seat + 8], knee = [R.kneeX, R.kneeY], foot = [R.footX, R.footY];
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#3d4d69';
  g.lineWidth = 22;
  g.beginPath(); g.moveTo(hip[0], hip[1]); g.lineTo(knee[0], knee[1]); g.lineTo(foot[0], foot[1]); g.stroke();
  g.strokeStyle = 'rgba(16,22,36,.45)';
  g.lineWidth = 9;
  g.beginPath(); g.moveTo(hip[0], hip[1] + 2); g.lineTo(knee[0], knee[1]); g.stroke();
  g.fillStyle = '#e9e4da';
  roundRect(g, foot[0] - 10, foot[1] - 5, 32, 15, 7); g.fill();
}

function drawWheel(g, x, y, r, spin) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#100c16';
  g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.fillStyle = '#241d2e';
  g.beginPath(); g.arc(0, 0, r * 0.72, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,206,150,.75)';
  g.lineWidth = Math.max(1.6, r * 0.09);
  g.beginPath(); g.arc(0, 0, r * 0.54, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(255,232,190,.42)';
  g.lineWidth = Math.max(1, r * 0.055);
  for (let i = 0; i < 5; i++) {
    const a = spin + i * 1.2566;
    g.beginPath(); g.moveTo(0, 0);
    g.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); g.stroke();
  }
  g.restore();
}

function lightCone(g, x, y, len, spread, a) {
  const grd = g.createLinearGradient(x, y, x + len, y + spread * 0.4);
  grd.addColorStop(0, 'rgba(255,226,160,' + a + ')');
  grd.addColorStop(1, 'rgba(255,226,160,0)');
  g.fillStyle = grd;
  g.beginPath();
  g.moveTo(x, y - 14);
  g.lineTo(x + len, y + spread);
  g.lineTo(x + len, y + spread + 46);
  g.lineTo(x, y + 20);
  g.closePath(); g.fill();
}

function drawVehArt(g, id, o) {
  o = o || {};
  const spin = o.spin || 0, bob = o.bob || 0;
  g.save();
  g.translate(0, -bob);

  if (id === 'bike') {
    lightCone(g, 78, -96, 380, -70, 0.24);
    drawWheel(g, -96, -48, 48, spin);
    drawWheel(g, 96, -48, 48, spin);
    g.strokeStyle = '#2a2333'; g.lineWidth = 13; g.lineCap = 'round';
    g.beginPath(); g.moveTo(-96, -48); g.lineTo(-26, -76); g.stroke();
    g.beginPath(); g.moveTo(96, -48); g.lineTo(74, -112); g.stroke();
    const bg = g.createLinearGradient(0, -122, 0, -62);
    bg.addColorStop(0, '#ffab54'); bg.addColorStop(0.5, '#e2551a'); bg.addColorStop(1, '#78220a');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(-78, -84);
    g.quadraticCurveTo(-50, -102, -6, -102);
    g.quadraticCurveTo(50, -102, 76, -88);
    g.quadraticCurveTo(42, -66, -14, -68);
    g.quadraticCurveTo(-56, -70, -78, -84);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,214,150,.7)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-68, -88); g.quadraticCurveTo(-38, -100, 6, -100); g.stroke();
    g.fillStyle = '#191320';
    roundRect(g, -88, -108, 64, 15, 7); g.fill();
    g.fillStyle = 'rgba(255,240,200,.35)';
    roundRect(g, -6, -116, 54, 7, 4); g.fill();
    const hl = g.createRadialGradient(84, -96, 2, 84, -96, 26);
    hl.addColorStop(0, 'rgba(255,246,210,.95)');
    hl.addColorStop(1, 'rgba(255,200,110,0)');
    g.fillStyle = hl;
    g.beginPath(); g.arc(84, -96, 26, 0, 7); g.fill();
    g.fillStyle = '#ffe9b0';
    g.beginPath(); g.arc(84, -96, 9, 0, 7); g.fill();
    g.strokeStyle = '#efe2cf'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath(); g.moveTo(74, -112); g.lineTo(88, -124); g.stroke();
    g.beginPath(); g.moveTo(88, -124); g.lineTo(66, -128); g.stroke();
    g.fillStyle = '#3a3244';
    roundRect(g, -104, -74, 34, 11, 5); g.fill();
    g.fillStyle = 'rgba(255,90,70,.85)';
    g.beginPath(); g.arc(-84, -96, 6, 0, 7); g.fill();
  } else if (id === 'car') {
    lightCone(g, 150, -74, 340, -40, 0.22);
    const bg = g.createLinearGradient(0, -190, 0, -26);
    bg.addColorStop(0, '#4a5f9e'); bg.addColorStop(0.45, '#2a3a68'); bg.addColorStop(1, '#151d38');
    g.fillStyle = bg;
    g.beginPath();
    g.moveTo(-158, -30);
    g.lineTo(-164, -84);
    g.quadraticCurveTo(-150, -100, -104, -104);
    g.lineTo(-64, -158);
    g.quadraticCurveTo(-40, -172, 30, -170);
    g.lineTo(66, -150);
    g.lineTo(96, -108);
    g.lineTo(152, -100);
    g.quadraticCurveTo(166, -92, 166, -62);
    g.lineTo(166, -30);
    g.closePath(); g.fill();
    const wg = g.createLinearGradient(0, -166, 0, -112);
    wg.addColorStop(0, 'rgba(255,214,150,.32)');
    wg.addColorStop(1, 'rgba(120,160,220,.18)');
    g.fillStyle = wg;
    g.beginPath();
    g.moveTo(-56, -150); g.lineTo(-40, -160); g.lineTo(24, -158); g.lineTo(54, -142);
    g.lineTo(50, -112); g.lineTo(-52, -114);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(220,240,255,.35)'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(255,190,120,.55)'; g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(-60, -156); g.quadraticCurveTo(-30, -172, 32, -168); g.stroke();
    drawWheel(g, -106, -42, 52, spin);
    drawWheel(g, 106, -42, 52, spin);
    const hl = g.createRadialGradient(160, -76, 2, 160, -76, 24);
    hl.addColorStop(0, 'rgba(255,250,225,.95)'); hl.addColorStop(1, 'rgba(255,210,120,0)');
    g.fillStyle = hl; g.beginPath(); g.arc(160, -76, 24, 0, 7); g.fill();
    g.fillStyle = '#fff3cf'; g.beginPath(); g.arc(160, -76, 8, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,80,64,.9)'; g.beginPath(); g.arc(-160, -80, 7, 0, 7); g.fill();
    g.strokeStyle = 'rgba(10,14,28,.5)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-8, -110); g.lineTo(-8, -34); g.stroke();
  } else if (id === 'bicycle') {
    drawWheel(g, -80, -44, 44, spin);
    drawWheel(g, 80, -44, 44, spin);
    g.strokeStyle = '#8fd6ff'; g.lineWidth = 7; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-80, -44); g.lineTo(-6, -118); g.lineTo(62, -108); g.lineTo(80, -44);
    g.stroke();
    g.beginPath(); g.moveTo(-6, -118); g.lineTo(28, -46); g.stroke();
    g.beginPath(); g.moveTo(62, -108); g.lineTo(28, -46); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-6, -118); g.lineTo(62, -108); g.stroke();
    g.fillStyle = '#1a1522';
    roundRect(g, -26, -128, 42, 13, 6); g.fill();
    g.strokeStyle = '#efe2cf'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(62, -108); g.lineTo(74, -132); g.stroke();
    g.beginPath(); g.moveTo(58, -134); g.lineTo(88, -130); g.stroke();
    g.fillStyle = 'rgba(255,230,160,.9)';
    g.beginPath(); g.arc(78, -104, 7, 0, 7); g.fill();
    lightCone(g, 78, -104, 240, -46, 0.12);
  }
  g.restore();
}

function drawMounted(VV, img, w, h) {
  const R = RIDE[VV.id] || RIDE.bike;
  const spin = (game.dist || 0) / (R.wheelR * 1.3);
  const bob = game.onGround ? Math.sin(game.t * 9 + game.dist / 240) * (VV.id === 'car' ? 2.2 : 1.5) : 0;
  const tilt = game.onGround ? 0 : Math.max(-0.10, Math.min(0.13, game.vy / 9000));
  const lean = ((game.px || 0) / 96) * 0.12;

  ctx.save();
  ctx.rotate(tilt + lean);
  drawVehArt(ctx, VV.id, { spin, bob });
  drawForearm(ctx, R);
  drawLegs(ctx, R);
  const rw = w * R.scale, rh = h * R.scale;
  const ty = -(R.seat + bob - 8) + rh * (1 - R.cut);
  ctx.save();
  ctx.translate((R.dx || 0) - 4, ty);
  ctx.rotate(R.lean + lean * 0.6);
  ctx.beginPath(); ctx.rect(-rw / 2, -rh, rw, rh * R.cut); ctx.clip();
  ctx.drawImage(img, -rw / 2, -rh, rw, rh);
  ctx.restore();
  ctx.restore();
}

function vehThumb(id, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.save();
  g.translate(size * 0.5, size * 0.84);
  const k = size / 320;
  g.scale(k, k);
  if (id === 'foot') {
    if (heroReady) {
      const t = document.createElement('canvas');
      t.width = CELL_W; t.height = CELL_H;
      const tg = t.getContext('2d');
      tg.drawImage(hero, 0, 0, CELL_W, CELL_H, 0, 0, CELL_W, CELL_H);
      recolorCanvas(tg, OUTFITS[outfitIdx], CELL_W, CELL_H);
      g.drawImage(t, -140, -400, 280, 426);
    }
  } else {
    drawVehArt(g, id, { spin: 0.4 });
  }
  g.restore();
  return c;
}

function buildVehicleThumbs() {
  const host = $('vehicles');
  if (!host) return;
  host.innerHTML = '';
  VEHICLES.forEach((v, i) => {
    const b = document.createElement('button');
    b.className = 'of' + (i === vehIdx ? ' sel' : '');
    b.type = 'button';
    b.setAttribute('aria-label', v.name);
    b.appendChild(vehThumb(v.id, 72));
    const sp = document.createElement('span');
    sp.textContent = v.name;
    b.appendChild(sp);
    b.addEventListener('click', (ev) => { ev.stopPropagation(); selectVehicle(i); });
    host.appendChild(b);
  });
}

function selectVehicle(i, quiet) {
  if (!VEHICLES[i]) return;
  vehIdx = i;
  localStorage.setItem('zizoRunVeh', VEHICLES[i].id);
  if (state === S.play) {
    if (VEHICLES[i].armor > 0 && !game.carUsed) { game.armor = VEHICLES[i].armor; game.carUsed = true; }
    else game.armor = Math.min(game.armor, VEHICLES[i].armor);
  } else {
    game.armor = VEHICLES[i].armor;
    game.carUsed = VEHICLES[i].armor > 0;
  }
  game.px = 0; game.steer = 0;
  const host = $('vehicles');
  if (host) [...host.children].forEach((el, k) => el.classList.toggle('sel', k === i));
  paintVehBtn();
  syncSteerUI();
  if (!quiet) { AudioKit.unlock(); AudioKit.coin(); }
  if (state === S.play) popText(charX + (game.px || 0), GROUND - 300, VEHICLES[i].name, '#ffd98a');
}

function cycleVehicle() { selectVehicle((vehIdx + 1) % VEHICLES.length); }

function paintVehBtn() {
  const c2 = $('vehIco');
  if (!c2) return;
  const g = c2.getContext('2d');
  g.clearRect(0, 0, c2.width, c2.height);
  g.save();
  g.translate(c2.width * 0.5, c2.height * 0.84);
  const k = c2.width / 340;
  g.scale(k, k);
  if (veh().id === 'foot') {
    g.fillStyle = '#ffd98a';
    g.font = '700 150px sans-serif';
    g.textAlign = 'center';
    g.fillText('🏃', 0, -40);
  } else {
    drawVehArt(g, veh().id, { spin: 0.5 });
  }
  g.restore();
}

function syncSteerUI() {
  const el = $('steer');
  if (el) el.classList.toggle('on', state === S.play && mounted());
}

// ---------------------------------------------------------------- finish gate
function drawGate() {
  const gx = charX + ((game.levelStart + game.goalDist) - game.dist);
  if (gx < -260 || gx > WW + 420) return;
  const pulse = 0.7 + 0.3 * Math.sin(game.t * 4);
  const topY = GROUND - 470;
  // light curtain
  const grd = ctx.createLinearGradient(gx, topY, gx, GROUND);
  grd.addColorStop(0, 'rgba(255,220,150,0)');
  grd.addColorStop(0.4, 'rgba(255,210,130,' + (0.16 * pulse) + ')');
  grd.addColorStop(1, 'rgba(255,190,110,' + (0.34 * pulse) + ')');
  ctx.fillStyle = grd;
  ctx.fillRect(gx - 118, topY, 236, GROUND - topY);
  // pillars
  for (const dx of [-118, 118]) {
    const px = gx + dx;
    const pg = ctx.createLinearGradient(px - 14, 0, px + 14, 0);
    pg.addColorStop(0, 'rgba(255,200,120,.35)');
    pg.addColorStop(0.5, 'rgba(255,240,200,.95)');
    pg.addColorStop(1, 'rgba(255,180,100,.35)');
    ctx.fillStyle = pg;
    ctx.fillRect(px - 12, topY, 24, GROUND - topY);
    const gg = ctx.createRadialGradient(px, topY, 4, px, topY, 150);
    gg.addColorStop(0, 'rgba(255,220,150,.5)');
    gg.addColorStop(1, 'rgba(255,190,110,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(px, topY, 150, 0, 7); ctx.fill();
  }
  // arch
  ctx.strokeStyle = 'rgba(255,235,190,.9)';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.moveTo(gx - 130, topY + 90);
  ctx.quadraticCurveTo(gx, topY - 90, gx + 130, topY + 90);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,190,110,.5)';
  ctx.lineWidth = 30;
  ctx.beginPath();
  ctx.moveTo(gx - 130, topY + 90);
  ctx.quadraticCurveTo(gx, topY - 90, gx + 130, topY + 90);
  ctx.stroke();
  // star on top
  ctx.save();
  ctx.translate(gx, topY - 30);
  ctx.rotate(Math.sin(game.t * 1.6) * 0.12);
  ctx.fillStyle = 'rgba(255,240,190,' + (0.85 + 0.15 * pulse) + ')';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 20 : 48;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // ground glow
  const bg = ctx.createRadialGradient(gx, GROUND, 6, gx, GROUND, 190);
  bg.addColorStop(0, 'rgba(255,215,150,' + (0.34 * pulse) + ')');
  bg.addColorStop(1, 'rgba(255,190,110,0)');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.ellipse(gx, GROUND, 190, 46, 0, 0, 7); ctx.fill();
}

// ---------------------------------------------------------------- particles
function drawParts() {
  for (const p of game.parts) {
    const a = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.col + (a * 0.75) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a * 0.7), 0, 7); ctx.fill();
  }
  for (const p of game.pops) {
    const a = Math.max(0, 1 - p.age / p.life);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.col;
    ctx.font = '700 26px Almarai, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(120,60,10,.95)'; ctx.shadowBlur = 10;
    ctx.fillText(p.txt, p.x, p.y);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- render
function render() {
  const sh = game.shake;
  const ox = sh ? (Math.random() - 0.5) * sh : 0;
  const oy = sh ? (Math.random() - 0.5) * sh : 0;
  ctx.setTransform(SCALE * DPR, 0, 0, SCALE * DPR, ox * SCALE * DPR, oy * SCALE * DPR);

  const e = env();
  const L = layersFor(game.env);
  const cool = game.env === 'corniche';
  drawSky();

  const scroll = state === S.menu ? game.menuScroll : game.dist;
  tileDraw(L.far, (scroll * 0.10) % TILE, GROUND - 18, 1);

  const k2 = 'haze2_' + game.env;
  if (!P[k2]) {
    const hz2 = ctx.createLinearGradient(0, GROUND - 320, 0, GROUND - 20);
    hz2.addColorStop(0, cool ? 'rgba(60,110,170,0)' : 'rgba(120,84,150,0)');
    hz2.addColorStop(0.55, cool ? 'rgba(60,110,170,.15)' : 'rgba(120,84,150,.15)');
    hz2.addColorStop(1, cool ? 'rgba(150,200,240,.12)' : 'rgba(255,140,90,.13)');
    P[k2] = hz2;
  }
  ctx.fillStyle = P[k2];
  ctx.fillRect(-40, GROUND - 320, WW + 80, 300);

  tileDraw(L.mid, (scroll * 0.28) % TILE, GROUND + 2, 1);

  const k3 = 'haze_' + game.env;
  if (!P[k3]) {
    const haze = ctx.createLinearGradient(0, GROUND - 170, 0, GROUND + 10);
    haze.addColorStop(0, cool ? 'rgba(120,180,240,0)' : 'rgba(255,130,70,0)');
    haze.addColorStop(1, cool ? 'rgba(140,190,240,.14)' : 'rgba(255,140,80,.16)');
    P[k3] = haze;
  }
  ctx.fillStyle = P[k3];
  ctx.fillRect(-40, GROUND - 170, WW + 80, 180);

  e.ground();
  tileDraw(L.near, (scroll * 0.66) % TILE, GROUND + 6, 1);

  if (state === S.play && game.levelDist > game.goalDist - 1400) drawGate();

  for (const p of game.pickups) drawPickup(p);
  for (const o of game.obstacles) drawObstacle(o);
  for (const en of game.enemies) drawEnemy(en);
  drawHero();
  drawParts();

  if (state === S.play && game.speed > 720) {
    const a = Math.min(0.16, (game.speed - 720) / 1800);
    ctx.strokeStyle = 'rgba(255,220,190,' + a + ')';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const y = 260 + ((i * 133 + game.t * 240) % 520);
      const len = 40 + (i % 3) * 26;
      const x = ((i * 211 + game.t * 900) % (WW + 200)) - 100;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.stroke();
    }
  }

  drawForeground();

  if (!P.vig) {
    const vg = ctx.createRadialGradient(WW / 2, VH * 0.45, VH * 0.28, WW / 2, VH * 0.5, VH * 0.86);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.5)');
    P.vig = vg;
  }
  ctx.fillStyle = P.vig;
  ctx.fillRect(-40, -40, WW + 80, VH + 80);
}
// ---------------------------------------------------------------- wallet + shop
const SHOP_KEY = 'zizoRunWallet';
const wallet = (() => {
  const def = { coins: 0, gems: 0, hearts: 0, jump: 0, boost: 0, shield: 0, magnet: 0, owned: ['base', 'black'] };
  try {
    const raw = JSON.parse(localStorage.getItem(SHOP_KEY) || '{}');
    for (const k in def) if (raw[k] !== undefined) def[k] = raw[k];
  } catch (e) {}
  if (!Array.isArray(def.owned) || !def.owned.length) def.owned = ['base', 'black'];
  const clean = {};
  for (const k in def) clean[k] = def[k];
  return clean;
})();
let walletDirty = false, walletT = 0;
function saveWallet() {
  try { localStorage.setItem(SHOP_KEY, JSON.stringify(wallet)); } catch (e) {}
  walletDirty = false;
}
function walletFlush(dt) {
  if (!walletDirty) return;
  walletT += dt;
  if (walletT > 0.7) { walletT = 0; saveWallet(); }
}
function bankRun() { saveWallet(); }
function outfitOwned(id) { return wallet.owned.indexOf(id) >= 0; }

const SHOP_ITEMS = [
  { id: 'heart', key: 'hearts', icon: '❤️', name: 'قلب زيادة', desc: 'قلب زيادة معاك على الطول', cost: { coins: 150 }, max: 2, count: () => wallet.hearts },
  { id: 'jump', icon: '⬆️', name: 'تربو أقوى', desc: 'التربو يبقى أطول وأسرع', cost: { coins: 220 }, max: 3, count: () => wallet.jump },
  { id: 'boost', icon: '🚀', name: 'تربو في الأول', desc: 'تربو في أول الجولة الجاية', cost: { coins: 110 }, max: 0, count: () => wallet.boost },
  { id: 'shield', icon: '🛡️', name: 'درع', desc: 'يصد أول خبطة في الجولة الجاية', cost: { coins: 130 }, max: 0, count: () => wallet.shield },
  { id: 'magnet', icon: '🧲', name: 'مغناطيس', desc: 'يجمع الدهب لوحده في الجولة الجاية', cost: { coins: 110 }, max: 0, count: () => wallet.magnet }
];

const OUTFIT_PRICE = { base: null, black: null, red: { gems: 4 }, green: { gems: 6 }, white: { gems: 8 } };

function canAfford(c) {
  if (!c) return true;
  return wallet.coins >= (c.coins || 0) && wallet.gems >= (c.gems || 0);
}
function priceText(c) {
  if (!c) return 'مجاناً';
  const p = [];
  if (c.coins) p.push(c.coins + ' دهب');
  if (c.gems) p.push(c.gems + ' جواهر');
  return p.join(' + ');
}
function payFor(c) {
  wallet.coins -= (c.coins || 0);
  wallet.gems -= (c.gems || 0);
  saveWallet();
}
function buyItem(id) {
  const it = SHOP_ITEMS.find((x) => x.id === id);
  if (!it) return;
  if (it.max && it.count() >= it.max) return;
  if (!canAfford(it.cost)) return;
  payFor(it.cost);
  wallet[it.key || it.id] += 1;
  saveWallet();
  AudioKit.power();
  paintShop();
}
function buyOutfit(idx) {
  const o = OUTFITS[idx];
  if (!o) return;
  if (outfitOwned(o.id)) { selectOutfit(idx); paintShop(); return; }
  const c = OUTFIT_PRICE[o.id];
  if (!canAfford(c)) return;
  payFor(c);
  wallet.owned.push(o.id);
  saveWallet();
  AudioKit.levelup();
  selectOutfit(idx);
  paintShop();
}

function applyPerks() {
  game.maxHearts = 3 + wallet.hearts;
  game.lives = game.maxHearts;
  game.boostT = 0;
  if (wallet.boost > 0) { wallet.boost -= 1; game.boostT = 20; }
  if (wallet.shield > 0) { wallet.shield -= 1; game.shield = 10; }
  if (wallet.magnet > 0) { wallet.magnet -= 1; game.magnet = 15; }
  saveWallet();
}

// ---------------------------------------------------------------- shop ui
let shopOpen = false;
let shopFrom = 'menu';

function openShop(from) {
  shopFrom = from || 'menu';
  shopOpen = true;
  paintShop();
  if (shopFrom === 'over') show(overEl, false); else show(menuEl, false);
  show(pauseEl, false); show(upEl, false);
  show($('shop'), true);
  AudioKit.unlock();
  AudioKit.coin();
}
function closeShop() {
  shopOpen = false;
  show($('shop'), false);
  if (shopFrom === 'over') { show(overEl, true); }
  else { show(menuEl, true); drawPickerThumbs(); }
}

function paintShop() {
  const cEl = $('shopCoins'), gEl = $('shopGems');
  if (cEl) cEl.textContent = String(wallet.coins);
  if (gEl) gEl.textContent = String(wallet.gems);
  const host = $('shopList');
  if (!host) return;
  host.innerHTML = '';

  const mkBtn = (label, cls, disabled, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'buy' + (cls ? ' ' + cls : '');
    b.textContent = label;
    b.disabled = !!disabled;
    if (!disabled) b.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); });
    return b;
  };
  const addRow = (icon, name, desc, right) => {
    const d = document.createElement('div');
    d.className = 'sitem';
    const ic = document.createElement('div'); ic.className = 'ico'; ic.textContent = icon;
    const tx = document.createElement('div'); tx.className = 'txt';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = name;
    const ds = document.createElement('div'); ds.className = 'ds'; ds.textContent = desc;
    tx.appendChild(nm); tx.appendChild(ds);
    d.appendChild(ic); d.appendChild(tx); d.appendChild(right);
    host.appendChild(d);
  };

  SHOP_ITEMS.forEach((it) => {
    const n = it.count();
    const maxed = it.max && n >= it.max;
    const sub = it.max ? (it.desc + ' · ' + n + '/' + it.max) : (it.desc + (n > 0 ? ' · عندك ' + n : ''));
    let btn;
    if (maxed) btn = mkBtn('خلص', 'ok', true);
    else btn = mkBtn(priceText(it.cost), '', !canAfford(it.cost), () => buyItem(it.id));
    addRow(it.icon, it.name, sub, btn);
  });

  OUTFITS.forEach((o, idx) => {
    const price = OUTFIT_PRICE[o.id];
    const owned = outfitOwned(o.id);
    let btn;
    if (owned && idx === outfitIdx) btn = mkBtn('مختار', 'ok', true);
    else if (owned) btn = mkBtn('البس', '', false, () => buyOutfit(idx));
    else btn = mkBtn(priceText(price), '', !canAfford(price), () => buyOutfit(idx));
    addRow('👕', 'طقم ' + o.name, owned ? 'معاك' : 'طقم جديد لزيزو', btn);
  });
}

function initShop() {
  const b1 = $('menuShop'), b2 = $('overShop'), b3 = $('shopClose');
  if (b1) b1.addEventListener('click', (e) => { e.stopPropagation(); openShop('menu'); });
  if (b2) b2.addEventListener('click', (e) => { e.stopPropagation(); openShop('over'); });
  if (b3) b3.addEventListener('click', (e) => { e.stopPropagation(); closeShop(); });
  window.addEventListener('pagehide', () => { if (walletDirty) saveWallet(); });
  paintShop();
}
// ---------------------------------------------------------------- screens
function show(el, on) { if (el) el.classList.toggle('on', on); }

function startRun() {
  AudioKit.unlock();
  resetRun();
  state = S.play;
  syncSteerUI();
  show(menuEl, false); show(pauseEl, false); show(overEl, false); show(upEl, false);
  hud.classList.add('on');
  AudioKit.start();
  Music.start(ENVS[game.cfg.env].music);
  elScore.textContent = '0'; elCoins.textContent = '0'; elGems.textContent = '0';
  paintPowers();
  last = performance.now();
  acc = 0;
  try { history.pushState({ zr: 'play' }, ''); } catch (e) {}
}

function pauseGame() {
  if (state !== S.play) return;
  state = S.pause;
  game.steer = 0;
  syncSteerUI();
  show(pauseEl, true);
}
function resumeGame() {
  if (state !== S.pause) return;
  state = S.play;
  syncSteerUI();
  show(pauseEl, false);
  last = performance.now();
  acc = 0;
}
function endRun() {
  state = S.over;
  syncSteerUI();
  bankRun();
  game.dead = true;
  game.newBest = game.score > game.best;
  if (game.newBest) { game.best = game.score; localStorage.setItem('zizoRunBest', String(game.best)); }
  $('finalScore').textContent = String(game.score);
  $('finalCoins').textContent = String(game.coins);
  $('finalGems').textContent = String(game.gems);
  $('finalBest').textContent = String(game.best);
  $('finalLevel').textContent = String(game.level);
  $('newBest').style.display = game.newBest ? 'block' : 'none';
  hud.classList.remove('on');
  show(overEl, true);
  Music.stop();
  AudioKit.over();
  if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
}
function goHome() {
  state = S.menu;
  syncSteerUI();
  bankRun();
  game.menuScroll = 0;
  show(pauseEl, false); show(overEl, false); show(upEl, false); show(menuEl, true);
  hud.classList.remove('on');
  Music.stop();
  $('menuBest').textContent = String(game.best);
  $('menuLevel').textContent = String(game.bestLevel);
  game.obstacles = []; game.pickups = []; game.enemies = []; game.parts = []; game.pops = [];
  game.y = 0; game.vy = 0; game.onGround = true;
  setEnvKey('street');
}

// ---------------------------------------------------------------- input
let last = performance.now();
let acc = 0;
const STEP = 1 / 60;
let frozen = false;

function isUI(t) {
  return !!(t && t.closest && t.closest('button'));
}

document.addEventListener('pointerdown', (e) => {
  if (shopOpen) return;
  if (isUI(e.target)) return;
  if (state === S.menu) { startRun(); return; }
  if (state === S.over) return;
  if (state === S.pause) return;
  if (state === S.up) return;
  jumpPress();
}, { passive: true });

document.addEventListener('pointerup', () => { jumpRelease(); }, { passive: true });
document.addEventListener('pointercancel', () => {}, { passive: true });

window.addEventListener('keydown', (e) => {
  if (shopOpen) { if (e.code === 'Escape') closeShop(); return; }
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    if (state === S.menu) startRun();
    else if (state === S.play) jumpPress();
    else if (state === S.pause) resumeGame();
  }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') { if (state === S.play) game.steer = -1; }
  if (e.code === 'ArrowRight' || e.code === 'KeyD') { if (state === S.play) game.steer = 1; }
  if (e.code === 'KeyV') { if (state === S.play || state === S.menu) cycleVehicle(); }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === S.play) pauseGame();
    else if (state === S.pause) resumeGame();
  }
});

$('vehBtn').addEventListener('click', (ev) => { ev.stopPropagation(); cycleVehicle(); });
(function wireSteer() {
  const L = $('steerL'), R2 = $('steerR');
  const set = (v) => { game.steer = v; };
  [[L, -1], [R2, 1]].forEach((pair) => {
    const btn = pair[0], dir = pair[1];
    if (!btn) return;
    btn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); set(dir); });
    btn.addEventListener('pointerup', () => set(0));
    btn.addEventListener('pointerleave', () => set(0));
    btn.addEventListener('pointercancel', () => set(0));
  });
})();

window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'ArrowRight' || e.code === 'KeyD') game.steer = 0;
});

$('playBtn').addEventListener('click', startRun);
$('againBtn').addEventListener('click', startRun);
$('resumeBtn').addEventListener('click', resumeGame);
$('restartBtn').addEventListener('click', startRun);
$('homeBtn').addEventListener('click', goHome);
$('overHomeBtn').addEventListener('click', goHome);
$('pauseBtn').addEventListener('click', pauseGame);
$('nextBtn').addEventListener('click', nextLevel);

function paintSound() {
  document.querySelectorAll('.s-on').forEach((e) => { e.style.display = AudioKit.muted ? 'none' : 'block'; });
  document.querySelectorAll('.s-off').forEach((e) => { e.style.display = AudioKit.muted ? 'block' : 'none'; });
  const m = $('menuSound');
  if (m) m.textContent = 'الصوت: ' + (AudioKit.muted ? 'مقفول' : 'مفتوح');
}
function toggleSound() {
  AudioKit.muted = !AudioKit.muted;
  paintSound();
  if (!AudioKit.muted) { AudioKit.unlock(); AudioKit.coin(); }
}
$('soundBtn2').addEventListener('click', toggleSound);
$('menuSound').addEventListener('click', toggleSound);

// back button stays inside the game
window.addEventListener('popstate', () => {
  if (state === S.play) {
    pauseGame();
    try { history.pushState({ zr: 'play' }, ''); } catch (e) {}
  } else if (state === S.pause) {
    resumeGame();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === S.play) pauseGame();
});

// ---------------------------------------------------------------- loop
function frame(now) {
  const dtReal = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!frozen) {
    acc += dtReal;
    let guard = 0;
    while (acc >= STEP && guard < 5) { update(STEP); acc -= STEP; guard++; }
    if (guard >= 5) acc = 0;
    render();
  }
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
function boot() {
  resize();
  $('menuBest').textContent = String(game.best);
  $('menuLevel').textContent = String(game.bestLevel);
  renderHearts();
  paintSound();
  paintPowers();
  initShop();
  buildVehicleThumbs();
  paintVehBtn();
  syncSteerUI();
  try { document.fonts.load('700 22px Almarai'); document.fonts.load('400 17px Almarai'); } catch (e) {}
  requestAnimationFrame((t) => { last = t; frame(t); });
  if ('serviceWorker' in navigator && /[?&]dev/.test(location.search)) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
  }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/[?&]dev/.test(location.search)) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
  hero.addEventListener('load', () => { setTimeout(drawPickerThumbs, 0); });
  if (heroReady) setTimeout(drawPickerThumbs, 0);

  // capture + debug hooks
  window.__zr = {
    game,
    startRun, pauseGame, resumeGame, goHome, nextLevel,
    state: () => state,
    freeze: (v) => { frozen = !!v; if (!v) { last = performance.now(); acc = 0; } },
    step: (dt) => { update(dt || 1 / 30); render(); },
    auto: (v) => { autoPlay = !!v; },
    setLevel: (n) => {
      game.level = Math.max(1, n | 0);
      game.cfg = levelCfg(game.level);
      game.goalDist = game.cfg.goal * METER;
      game.levelStart = game.dist;
      game.levelDist = 0;
      game.hits = 0;
      game.obstacles = []; game.pickups = []; game.enemies = [];
      game.nextSpawn = game.dist + WW + 240;
      game.speed = Math.max(SPEED0, game.cfg.speedMax * 0.6);
      setEnvKey(game.cfg.env);
      paintLevel();
      Music.setEnv(ENVS[game.cfg.env].music);
    },
    completeNow: () => { game.levelDist = game.goalDist; completeLevel(); },
    outfit: (i) => selectOutfit(i),
    vehicles: VEHICLES,
    veh: () => veh(),
    pick: (i) => selectVehicle(i, true),
    cycle: () => cycleVehicle(),
    steer: (v) => { game.steer = v; },
    setLives: (n) => { game.lives = Math.max(1, n | 0); renderHearts(); },
    spawn: (k) => addObstacle(game.dist + WW * 0.55, k),
    kinds: () => env().obst.slice(),
    wallet: () => wallet,
    shop: (f) => openShop(f || 'menu'),
    jump: () => jumpPress(),
    cfg: levelCfg
  };
}


// ===== ROAD BUILD: top_a.js =====

// ================================================================ TOP-DOWN ROAD BUILD
// The whole world section above is the side-scroller. Everything below re-implements
// the world as a vertical race track seen from above and behind: the player drives up
// the screen, the road runs to the horizon, and traffic comes down at him.
// Function declarations are reassigned, so the shop, wallet, hearts, level flow,
// audio, outfits and menu keep working untouched.

const HORIZON = 330;            // screen y of the horizon in world units
const VIEW_K = 1500;            // depth curve: s = K / (K + d)
const VIEW_D = 4600;            // furthest drawn distance
const LANES = 3;
const LANE_U = 0.66;            // lane centre in road coords (-1..1)
const ROAD_HALF = 0.44;         // half road width as a fraction of WW at the player
const PLAYER_Y = 862;           // player's y on screen
const PLAYER_U_MAX = 0.80;

let CX = 231, PLAYER_S = 1, camX = 0;
function layoutRoad() {
  CX = WW / 2;
  PLAYER_S = 1;
}
function proj(d) {
  const s = VIEW_K / (VIEW_K + Math.max(-VIEW_K * 0.78, d));
  return { s, y: HORIZON + (PLAYER_Y - HORIZON) * s, half: ROAD_HALF * WW * s };
}
function roadX(u, d) { const p = proj(d); return CX + u * p.half - camX; }

// ---- vehicle handling on a road (lateral feel replaces the old jump feel)
const ROAD_VEH = {
  foot:    { lat: 3.0, maxU: 1.55, boost: 1.0, halfU: 0.055, halfD: 90 },
  bike:    { lat: 3.4, maxU: 1.90, boost: 1.34, halfU: 0.052, halfD: 85 },
  car:     { lat: 1.7, maxU: 1.15, boost: 1.18, halfU: 0.078, halfD: 120 },
  bicycle: { lat: 2.7, maxU: 1.50, boost: 1.10, halfU: 0.048, halfD: 80 }
};
function rv() { return ROAD_VEH[veh().id] || ROAD_VEH.foot; }

// ---- traffic that comes at him
const TRAFFIC = {
  taxi:     { w: 0.20, d: 150, vz: 260, col: '#e8c04a', kind: 'taxi' },
  microbus: { w: 0.24, d: 210, vz: 150, col: '#d8dbe6', kind: 'microbus' },
  lorry:    { w: 0.28, d: 300, vz: 90, col: '#6b7ea8', kind: 'lorry' },
  tuk:      { w: 0.15, d: 110, vz: 120, col: '#3fae8a', kind: 'tuk' }
};

// ---- init that the old resetRun does not know about
function roadReset() {
  game.u = 0; game.uV = 0; game.laneT = 0;
  // the shop's "start boost" item used to last a whole jump arc; on the road it is a launch burst
  game.boostT = game.boostT > 0 ? 1.8 : 0;
  game.obstacles = []; game.pickups = []; game.enemies = [];
  game.dash = 0;
}
const _resetRun = resetRun;
resetRun = function () {
  _resetRun();
  roadReset();
};

// ---------------------------------------------------------------- spawning
function spawnRoad(kind, u, d, extra) {
  const o = Object.assign({ kind, u, d, dep: 60, taken: false, hit: false, phase: Math.random() * 6.28 }, extra || {});
  if (kind === 'coin' || kind === 'gem' || kind === 'heart' || kind === 'shield' || kind === 'magnet') {
    game.pickups.push(o);
  } else if (kind === 'traffic') {
    game.enemies.push(o);
  } else {
    game.obstacles.push(o);
  }
  return o;
}

const OBST_ROAD = {
  pothole:  { w: 0.13, d: 60 }, barrier: { w: 0.22, d: 34 }, cone: { w: 0.09, d: 34 },
  crate:   { w: 0.13, d: 60 }, bin:     { w: 0.12, d: 60 },
  sack:    { w: 0.16, d: 52 }, basket:  { w: 0.14, d: 52 }, roll: { w: 0.16, d: 60 },
  jar:     { w: 0.10, d: 44 }, stack:   { w: 0.16, d: 66 },
  netpile: { w: 0.18, d: 44 }, bench:   { w: 0.20, d: 40 }, railing: { w: 0.22, d: 34 },
  icebox:  { w: 0.14, d: 52 }, bollard: { w: 0.08, d: 30 },
  dune:    { w: 0.24, d: 60 }, thorn:   { w: 0.14, d: 40 }, log: { w: 0.20, d: 44 },
  rock:    { w: 0.17, d: 52 }, cactus:  { w: 0.10, d: 40 }, deadpalm: { w: 0.11, d: 40 }
};

spawnPattern = function () {
  const cfg = game.cfg;
  const e = env();
  const hard = Math.min(1, Math.max(0, (game.speed - SPEED0) / Math.max(1, cfg.speedMax - SPEED0)));
  const base = game.dist + VIEW_D * 0.95;
  const laneU = () => (Math.floor(Math.random() * LANES) - 1) * LANE_U;
  const r = Math.random();

  if (r < 0.30 + cfg.enemies * 0.34) {
    // oncoming traffic in a lane, sometimes a second one
    const keys = ['taxi', 'microbus', 'tuk', 'lorry'];
    const k = keys[Math.floor(Math.random() * keys.length)];
    const t = TRAFFIC[k];
    const u = laneU();
    spawnRoad('traffic', u, base, { w: t.w, dep: t.d, vz: t.vz + hard * 90, tk: k });
    if (Math.random() < 0.35 + hard * 0.2) {
      const u2 = u === 0 ? LANE_U : 0;
      spawnRoad('traffic', u2, base + 260, { w: t.w, dep: t.d, vz: t.vz + hard * 80, tk: k });
    }
    if (Math.random() < 0.4) {
      const cu = laneU();
      for (let i = 0; i < 4; i++) spawnRoad('coin', cu, base - 220 + i * 130, {});
    }
    game.nextSpawn = base + 900 + Math.random() * 500 - hard * 200;
    return;
  }
  if (r < 0.52) {
    // a road hazard in one lane
    const list = e.obst;
    const kind = list[Math.floor(Math.random() * list.length)];
    const o = OBST_ROAD[kind] || OBST_ROAD.crate;
    spawnRoad(kind, laneU(), base, { w: o.w, dep: o.d });
    if (Math.random() < 0.45) {
      const cu = laneU();
      for (let i = 0; i < 3; i++) spawnRoad('coin', cu, base - 160 + i * 140, {});
    }
    game.nextSpawn = base + 820 + Math.random() * 560;
  } else if (r < 0.70) {
    // a wall of hazards across two lanes, one gap
    const gap = Math.floor(Math.random() * LANES);
    for (let i = 0; i < LANES; i++) {
      if (i === gap) continue;
      const kind = e.obst[Math.floor(Math.random() * e.obst.length)];
      const o = OBST_ROAD[kind] || OBST_ROAD.crate;
      spawnRoad(kind, (i - 1) * LANE_U, base, { w: o.w, dep: o.d });
    }
    const cu = (gap - 1) * LANE_U;
    for (let i = 0; i < 4; i++) spawnRoad('coin', cu, base - 120 + i * 130, {});
    game.nextSpawn = base + 1000 + Math.random() * 500;
  } else if (r < 0.86) {
    // coin run down a lane, sometimes with a gem at the end
    const cu = laneU();
    const n = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) spawnRoad('coin', cu, base - 300 + i * 140, {});
    if (Math.random() < 0.4) spawnRoad('gem', cu, base - 300 + n * 140, {});
    game.nextSpawn = base + 780 + Math.random() * 420;
  } else {
    const kinds = ['gem', 'heart', 'shield', 'magnet'];
    spawnRoad(kinds[Math.floor(Math.random() * kinds.length)], laneU(), base, {});
    game.nextSpawn = base + 1100 + Math.random() * 520;
  }
};

// ---------------------------------------------------------------- input
jumpPress = function () {
  if (state === S.menu) { startRun(); return; }
  if (state !== S.play) return;
  // tap = a short burst of speed, the road version of the old jump
  if (game.boostT <= 0) {
    game.boostT = 0.95 + (wallet.jump || 0) * 0.18;
    AudioKit.jump();
    puff(roadX(game.u, 40), PLAYER_Y - 10, 7, { col: 'rgba(255,220,150,', up: 90, spread: 120, size: 0.9, grav: 40 });
  }
};
jumpRelease = function () {};
doJump = function () { jumpPress(); };

autoDrive = function () {
  if (state !== S.play) return;
  // look ahead for the nearest thing in the player's path and steer around it
  let best = null, bestD = 1e9;
  const scan = (list) => {
    for (const o of list) {
      if (o.hit || o.taken) continue;
      if (o.d < 60 || o.d > 1500) continue;
      if (Math.abs(o.u - game.u) > (o.w || 0.1) * 0.5 + 0.10) continue;
      if (o.d < bestD) { bestD = o.d; best = o; }
    }
  };
  scan(game.obstacles); scan(game.enemies);
  if (!best) {
    // nothing in the way: drift over to the nearest coin
    let coin = null, cd = 1e9;
    for (const p of game.pickups) {
      if (p.taken || p.kind !== 'coin') continue;
      if (p.d < 90 || p.d > 1100) continue;
      if (p.d < cd) { cd = p.d; coin = p; }
    }
    if (coin && Math.abs(coin.u - game.u) > 0.10) game.steer = coin.u > game.u ? 1 : -1;
    else game.steer = 0;
    return;
  }
  const dir = best.u > game.u ? -1 : 1;
  let target = game.u + dir * 0.9;
  if (target > 0.9) target = game.u - 0.9;
  if (target < -0.9) target = game.u + 0.9;
  game.steer = target > game.u ? 1 : -1;
};

// ---------------------------------------------------------------- update
update = function (dt) {
  CX = WW / 2;
  game.t += dt;
  Music.tick();

  if (state === S.menu) {
    game.menuScroll += dt * 150;
    game.runPhase += dt * 9;
    game.dist += dt * 260;          // keep the road moving behind the menu
    return;
  }
  if (state !== S.play) return;

  if (autoPlay) autoDrive();

  const cfg = game.cfg;
  const VV = veh();
  const RV = rv();
  const boost = game.boostT > 0 ? RV.boost : 1;
  game.speed = Math.min(cfg.speedMax * VV.spd * boost, game.speed + SPEED_ACC * VV.spd * dt);
  const v = game.speed;
  game.dist += v * dt;
  game.levelDist = game.dist - game.levelStart;
  game.boostT = Math.max(0, game.boostT - dt);
  game.dash = (game.dash + v * dt * 0.5) % 240;

  // lateral
  const steer = game.steer;
  game.uV += steer * RV.lat * dt * 1.9;
  if (!steer) game.uV *= Math.pow(0.0009, dt);
  game.uV = Math.max(-RV.maxU, Math.min(RV.maxU, game.uV));
  game.u += game.uV * dt;
  if (game.u > PLAYER_U_MAX) { game.u = PLAYER_U_MAX; game.uV *= -0.25; }
  if (game.u < -PLAYER_U_MAX) { game.u = -PLAYER_U_MAX; game.uV *= -0.25; }
  game.px = game.u * ROAD_HALF * WW;
  camX = game.px * 0.55;   // the chase camera follows him, so the road slides under the bike

  game.invuln = Math.max(0, game.invuln - dt);
  game.shield = Math.max(0, game.shield - dt);
  walletFlush(dt);
  game.magnet = Math.max(0, game.magnet - dt);
  game.shake *= Math.pow(0.002, dt);

  // exhaust / tyre dust behind the machine
  if (Math.random() < dt * (mounted() ? 34 : 20)) {
    puff(roadX(game.u, -20) + (Math.random() - 0.5) * 30, PLAYER_Y + 16, 1, {
      col: VV.id === 'car' ? 'rgba(190,190,205,' : 'rgba(235,205,170,',
      up: -30, spread: 50, size: 0.8, grav: -30
    });
  }

  // spawn ahead
  const nearGoal = game.levelDist > game.goalDist - 900;
  if (!nearGoal) {
    while (game.nextSpawn < game.dist + VIEW_D) spawnPattern();
  }

  const PU = rv().halfU, PD = rv().halfD;

  // obstacles
  for (let i = game.obstacles.length - 1; i >= 0; i--) {
    const o = game.obstacles[i];
    o.d -= v * dt;
    if (o.d < -240) { game.obstacles.splice(i, 1); continue; }
    if (o.hit) continue;
    if (Math.abs(o.u - game.u) > (o.w * 0.5 + PU) || Math.abs(o.d) > (o.dep * 0.5 + PD)) continue;
    o.hit = true;
    if (game.shield > 0) {
      game.shield = 0; game.shake = 10; AudioKit.power();
      puff(roadX(o.u, 0), proj(o.d).y, 14, { col: 'rgba(150,220,255,', up: 200, spread: 200, size: 1.1, grav: 300 });
      popText(roadX(o.u, 0), proj(o.d).y - 20, 'الدرع اتكسر', '#a8e4ff');
      continue;
    }
    if (game.invuln > 0) continue;
    if (game.armor > 0) {
      game.armor--; game.shake = 12; game.speed = Math.max(SPEED0, game.speed * 0.88); AudioKit.hit();
      puff(roadX(o.u, 0), proj(o.d).y, 13, { col: 'rgba(255,220,140,', up: 200, spread: 200, size: 1, grav: 300 });
      popText(roadX(o.u, 0), proj(o.d).y - 18, 'خبطة اتستحملت', '#ffd98a');
      if (navigator.vibrate) navigator.vibrate(35);
      continue;
    }
    game.lives -= VV.dmg;
    game.hits++;
    renderHearts();
    game.invuln = 1.5;
    game.shake = 16;
    game.speed = Math.max(SPEED0, game.speed * 0.7);
    AudioKit.hit();
    puff(roadX(o.u, 0), proj(o.d).y, 16, { col: 'rgba(255,150,90,', up: 240, spread: 240, size: 1.15, grav: 400 });
    if (navigator.vibrate) navigator.vibrate(60);
    if (game.lives <= 0) { endRun(); return; }
  }

  // traffic
  for (let i = game.enemies.length - 1; i >= 0; i--) {
    const e = game.enemies[i];
    e.d -= (v + (e.vz || 0)) * dt;
    e.phase += dt * 4;
    if (e.d < -260) { game.enemies.splice(i, 1); continue; }
    if (Math.abs(e.u - game.u) > (e.w * 0.5 + PU) || Math.abs(e.d) > (e.dep * 0.5 + PD)) continue;
    if (game.invuln > 0) continue;
    if (game.shield > 0) {
      game.shield = 0; AudioKit.power();
      puff(roadX(e.u, 0), proj(e.d).y, 12, { col: 'rgba(150,220,255,', up: 200, spread: 190, size: 1.1, grav: 300 });
      popText(roadX(e.u, 0), proj(e.d).y - 20, 'الدرع اتكسر', '#a8e4ff');
      game.enemies.splice(i, 1);
      continue;
    }
    if (game.armor > 0) {
      game.armor--; game.shake = 12; game.speed = Math.max(SPEED0, game.speed * 0.88); AudioKit.hit();
      puff(roadX(e.u, 0), proj(e.d).y, 13, { col: 'rgba(255,220,140,', up: 200, spread: 200, size: 1, grav: 300 });
      popText(roadX(e.u, 0), proj(e.d).y - 18, 'خبطة اتستحملت', '#ffd98a');
      game.enemies.splice(i, 1);
      if (navigator.vibrate) navigator.vibrate(35);
      continue;
    }
    game.lives -= VV.dmg;
    game.hits++;
    renderHearts();
    game.invuln = 1.5;
    game.shake = 16;
    game.speed = Math.max(SPEED0, game.speed * 0.72);
    AudioKit.hit();
    puff(roadX(e.u, 0), proj(e.d).y, 14, { col: 'rgba(255,150,90,', up: 230, spread: 220, size: 1.1, grav: 380 });
    game.enemies.splice(i, 1);
    if (navigator.vibrate) navigator.vibrate(60);
    if (game.lives <= 0) { endRun(); return; }
  }

  // pickups
  const magnetOn = game.magnet > 0;
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const p = game.pickups[i];
    p.d -= v * dt;
    if (p.d < -160) { game.pickups.splice(i, 1); continue; }
    p.phase += dt * 5;
    if (magnetOn && p.kind === 'coin' && p.d > -60 && p.d < 900) {
      p.u += (game.u - p.u) * dt * 2.4;
      p.d -= 320 * dt;
    }
    const pj = proj(p.d);
    const dx = (p.u - game.u) * pj.half;
    if (!p.taken && Math.abs(dx) < 54 && Math.abs(p.d) < 105) {
      p.taken = true;
      game.pickups.splice(i, 1);
      const px = roadX(p.u, p.d), py = pj.y;
      if (p.kind === 'coin') {
        game.coins++; wallet.coins += 1; walletDirty = true;
        AudioKit.coin();
        puff(px, py, 5, { col: 'rgba(255,215,130,', up: 120, spread: 90, size: 0.9, grav: 60 });
        popText(px + 6, py - 26, '+10');
      } else if (p.kind === 'gem') {
        game.gems++; wallet.gems += 1; walletDirty = true; game.bonus += 40;
        AudioKit.gem();
        puff(px, py, 10, { col: 'rgba(140,220,255,', up: 160, spread: 140, size: 1, grav: 100 });
        popText(px + 6, py - 26, '+50', '#a8e4ff');
      } else if (p.kind === 'heart') {
        if (game.lives < Math.max(5, game.maxHearts || 3)) game.lives++;
        renderHearts(); AudioKit.heart();
        popText(px, py - 26, 'قلب +', '#ff8fa0');
      } else if (p.kind === 'shield') {
        game.shield = 8; AudioKit.power();
        popText(px, py - 26, 'درع', '#a8e4ff');
      } else if (p.kind === 'magnet') {
        game.magnet = 8; AudioKit.power();
        popText(px, py - 26, 'مغناطيس', '#ffd98a');
      }
    }
  }

  // particles + popups
  for (let i = game.parts.length - 1; i >= 0; i--) {
    const p = game.parts[i];
    p.age += dt;
    if (p.age > p.life) { game.parts.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.grav * dt;
  }
  for (let i = game.pops.length - 1; i >= 0; i--) {
    const p = game.pops[i];
    p.age += dt; p.y -= 42 * dt;
    if (p.age > p.life) game.pops.splice(i, 1);
  }

  // hud
  game.score = Math.floor(game.dist / METER) + game.coins * 10 + game.gems * 40 + game.bonus;
  const sc = String(game.score);
  if (elScore.textContent !== sc) elScore.textContent = sc;
  const cc = String(game.coins);
  if (elCoins.textContent !== cc) elCoins.textContent = cc;
  const gc = String(game.gems);
  if (elGems.textContent !== gc) elGems.textContent = gc;
  const pct = Math.min(100, (game.levelDist / game.goalDist) * 100);
  elLvlFill.style.width = pct.toFixed(1) + '%';

  hudT += dt;
  if (hudT > 0.2) { hudT = 0; paintPowers(); }

  if (game.levelDist >= game.goalDist) completeLevel();
};

paintPowers = function () {
  if (!elPowers) return;
  const parts = [];
  if (game.armor > 0) parts.push('<span class="pill gold">بودي <b>' + game.armor + '</b></span>');
  if (game.shield > 0) parts.push('<span class="pill blue">درع <b>' + Math.ceil(game.shield) + '</b></span>');
  if (game.magnet > 0) parts.push('<span class="pill gold">مغناطيس <b>' + Math.ceil(game.magnet) + '</b></span>');
  if (game.boostT > 0) parts.push('<span class="pill gold">تيربو <b>' + Math.ceil(game.boostT) + '</b></span>');
  const html = parts.join('');
  if (elPowers.innerHTML !== html) elPowers.innerHTML = html;
};


// ===== ROAD BUILD: top_b.js =====

// ---------------------------------------------------------------- chase-camera road art
layersFor = function () { return {}; };
buildLayers = function () {};

function skyPaint() {
  const e = env();
  const g = ctx.createLinearGradient(0, 0, 0, HORIZON + 30);
  for (const [t, c] of e.sky) g.addColorStop(t, c);
  ctx.fillStyle = g;
  ctx.fillRect(-60, -40, WW + 120, HORIZON + 60);
  const n = e.stars | 0;
  for (let i = 0; i < n; i++) {
    const r1 = mulberry(i * 7 + 3), r2 = mulberry(i * 13 + 11);
    const x = r1() * WW, y = r2() * HORIZON * 0.78;
    const tw = 0.35 + 0.45 * Math.abs(Math.sin(game.t * 1.6 + i));
    ctx.fillStyle = 'rgba(255,240,220,' + (tw * 0.7).toFixed(2) + ')';
    ctx.fillRect(x, y, 1.6, 1.6);
  }
  if (e.moon) {
    const mx = e.moon.x * WW, my = e.moon.y, mr = e.moon.r;
    const gl = ctx.createRadialGradient(mx, my, mr * 0.3, mx, my, mr * 2.3);
    gl.addColorStop(0, 'rgba(255,248,225,.24)');
    gl.addColorStop(1, 'rgba(255,248,225,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(mx, my, mr * 2.3, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff6de';
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(226,214,180,.30)';
    ctx.beginPath(); ctx.arc(mx - mr * 0.25, my - mr * 0.2, mr * 0.22, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.3, my + mr * 0.25, mr * 0.16, 0, 7); ctx.fill();
  }
  if (e.sun) {
    const sx = e.sun.x * WW, sy = e.sun.y + 140, sr = e.sun.r * 0.4;
    const gs = ctx.createRadialGradient(sx, sy, 4, sx, sy, sr);
    gs.addColorStop(0, e.sun.c1); gs.addColorStop(0.45, e.sun.c2); gs.addColorStop(1, e.sun.c3);
    ctx.fillStyle = gs;
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill();
  }
}

function skyline() {
  const e = env();
  const key = e.key;
  const baseY = HORIZON + 4;
  const layers = [
    { step: 92, hmin: 10, hmax: 34, par: 0.016, col: 'rgba(18,20,44,.88)', win: 0 },
    { step: 64, hmin: 14, hmax: 54, par: 0.038, col: 'rgba(9,10,24,.97)', win: 1 }
  ];
  for (const L of layers) {
    const span = L.step * 6;
    const o = (game.dist * L.par) % span;
    const startIdx = Math.floor((game.dist * L.par) / L.step);
    for (let i = -1; i < WW / L.step + 2; i++) {
      const seed = mulberry((startIdx + i) * 37 + L.step);
      const x = i * L.step - o;
      if (key === 'desert') {
        const h = L.hmin + seed() * L.hmax;
        ctx.fillStyle = L.col;
        ctx.beginPath();
        ctx.moveTo(x - L.step, baseY);
        ctx.quadraticCurveTo(x + L.step * 0.5, baseY - h * 1.4, x + L.step * 2, baseY);
        ctx.fill();
        continue;
      }
      const h = L.hmin + seed() * L.hmax;
      const bw = L.step * (0.62 + seed() * 0.34);
      ctx.fillStyle = L.col;
      ctx.fillRect(x, baseY - h, bw, h);
      if (seed() > 0.72) ctx.fillRect(x + bw * 0.35, baseY - h - 7, bw * 0.24, 7);
      if (L.win) {
        for (let wy = baseY - h + 6; wy < baseY - 5; wy += 10) {
          for (let wx = x + 4; wx < x + bw - 4; wx += 8) {
            if (seed() > 0.58) {
              ctx.fillStyle = 'rgba(255,198,112,.32)';
              ctx.fillRect(wx, wy, 2.6, 3);
              ctx.fillStyle = L.col;
            }
          }
        }
      }
    }
  }
  const hz = ctx.createLinearGradient(0, baseY - 30, 0, baseY + 30);
  hz.addColorStop(0, 'rgba(255,176,116,0)');
  hz.addColorStop(0.5, 'rgba(255,168,108,.16)');
  hz.addColorStop(1, 'rgba(255,168,108,0)');
  ctx.fillStyle = hz;
  ctx.fillRect(-40, baseY - 30, WW + 80, 60);
}

// the road polygon, from just behind the camera to the horizon
const ROAD_D0 = -300;
function roadPts() {
  const pts = [];
  const pf = proj(VIEW_D);
  for (let t = 1; t >= 0; t -= 0.25) {
    pts.push([CX - (2 + (pf.half - 2) * (1 - t)) - camX, HORIZON + (pf.y - HORIZON) * (1 - t)]);
  }
  for (let i = 18; i >= 0; i--) {
    const d = ROAD_D0 + (VIEW_D - ROAD_D0) * (i / 18);
    const p = proj(d);
    pts.push([CX - p.half - camX, p.y]);
  }
  for (let i = 0; i <= 18; i++) {
    const d = ROAD_D0 + (VIEW_D - ROAD_D0) * (i / 18);
    const p = proj(d);
    pts.push([CX + p.half - camX, p.y]);
  }
  for (let t = 0; t <= 1; t += 0.25) {
    pts.push([CX + (2 + (pf.half - 2) * (1 - t)) - camX, HORIZON + (pf.y - HORIZON) * (1 - t)]);
  }
  return pts;
}
function roadPath() {
  const pts = roadPts();
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function roadPaint() {
  const e = env();
  const dark = { street: '#282d40', souq: '#2d2529', corniche: '#252d3f', desert: '#43362a' }[e.key] || '#282d40';
  const lit = { street: '#565e7c', souq: '#5a4a4d', corniche: '#48566e', desert: '#7b6042' }[e.key] || '#565e7c';
  // ground either side
  const gg = ctx.createLinearGradient(0, HORIZON, 0, CH);
  if (e.key === 'desert') { gg.addColorStop(0, '#4a3a28'); gg.addColorStop(1, '#241c14'); }
  else if (e.key === 'corniche') { gg.addColorStop(0, '#121a24'); gg.addColorStop(1, '#080c12'); }
  else { gg.addColorStop(0, '#111320'); gg.addColorStop(1, '#07080d'); }
  ctx.fillStyle = gg;
  ctx.fillRect(-60, HORIZON, WW + 120, CH - HORIZON + 80);

  // asphalt with depth: darker at the horizon, warmer near the camera
  const g = ctx.createLinearGradient(0, HORIZON, 0, CH + 40);
  g.addColorStop(0, dark);
  g.addColorStop(0.30, dark);
  g.addColorStop(0.72, lit);
  g.addColorStop(1, lit);
  roadPath();
  ctx.fillStyle = g;
  ctx.fill();

  ctx.save();
  roadPath();
  ctx.clip();

  // tonal patches so the surface is not a flat wedge
  for (let d = ROAD_D0; d < VIEW_D; d += 420) {
    const seed = mulberry(Math.floor((d - (game.dist % 420)) / 420) * 91 + 7);
    const a = proj(d), b2 = proj(d + 210);
    if (b2.y >= a.y) continue;
    const u0 = -1 + seed() * 0.9, u1 = u0 + 0.35 + seed() * 0.6;
    ctx.fillStyle = seed() > 0.5 ? 'rgba(255,255,255,' + (0.018 + 0.02 * a.s).toFixed(3) + ')' : 'rgba(0,0,0,' + (0.03 + 0.05 * a.s).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(CX + u0 * a.half - camX, a.y);
    ctx.lineTo(CX + u1 * a.half - camX, a.y);
    ctx.lineTo(CX + u1 * b2.half - camX, b2.y);
    ctx.lineTo(CX + u0 * b2.half - camX, b2.y);
    ctx.closePath(); ctx.fill();
  }
  // kerb blocks
  for (const u of [-1, 1]) {
    for (let d = -((game.dash || 0) % 240); d < VIEW_D; d += 240) {
      const a = proj(d), b2 = proj(d + 120);
      if (b2.y >= a.y) continue;
      ctx.fillStyle = (Math.floor((d + (game.dash || 0)) / 240) % 2)
        ? 'rgba(250,246,232,' + (0.18 + 0.5 * a.s).toFixed(2) + ')'
        : 'rgba(214,78,54,' + (0.16 + 0.42 * a.s).toFixed(2) + ')';
      ctx.beginPath();
      ctx.moveTo(CX + u * a.half - camX, a.y);
      ctx.lineTo(CX + u * (a.half - 0.06 * a.half) - camX, a.y);
      ctx.lineTo(CX + u * (b2.half - 0.06 * b2.half) - camX, b2.y);
      ctx.lineTo(CX + u * b2.half - camX, b2.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // lane dashes, narrowing with distance
  for (const u of [-LANE_U * 0.5, LANE_U * 0.5]) {
    for (let d = -(game.dash || 0); d < VIEW_D; d += 280) {
      const a = proj(d), b2 = proj(d + 140);
      if (b2.y >= a.y) continue;
      ctx.fillStyle = 'rgba(255,250,235,' + Math.min(0.94, 0.34 + 0.58 * a.s).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(CX + (u - 0.020) * a.half - camX, a.y);
      ctx.lineTo(CX + (u + 0.020) * a.half - camX, a.y);
      ctx.lineTo(CX + (u + 0.020) * b2.half - camX, b2.y);
      ctx.lineTo(CX + (u - 0.020) * b2.half - camX, b2.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // finish line
  const left = game.goalDist - game.levelDist;
  if (left > -160 && left < VIEW_D) {
    const a = proj(Math.max(0, left)), b2 = proj(Math.max(0, left) + 80);
    const hh = Math.max(5, a.y - b2.y);
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    ctx.fillRect(CX - a.half - camX, a.y - hh, a.half * 2, hh);
    ctx.fillStyle = 'rgba(18,20,28,.9)';
    for (let i = 0; i < 12; i += 2) ctx.fillRect(CX - a.half + (a.half * 2 / 12) * i - camX, a.y - hh, a.half * 2 / 12, hh);
  }
  // haze where the road meets the horizon
  const hz = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 150);
  hz.addColorStop(0, 'rgba(255,170,110,.22)');
  hz.addColorStop(1, 'rgba(255,170,110,0)');
  ctx.fillStyle = hz;
  ctx.fillRect(-40, HORIZON, WW + 80, 150);
  ctx.restore();
}

// lamp posts, railings and palms that rush past
function roadside() {
  const e = env();
  const spacing = 620;
  const off = (game.dist * 0.72) % spacing;
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 8; i >= 0; i--) {
      const d = i * spacing - off;
      if (d < -260) continue;
      const p = proj(d);
      if (p.s < 0.10) continue;
      const x = CX + side * (p.half + 26 * p.s) - camX;
      const H = 2 * p.half * 0.58;
      // ground shadow of the post
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(x, p.y, 10 * p.s, 3.5 * p.s, 0, 0, 7); ctx.fill();
      if (e.key === 'corniche' && side < 0) {
        ctx.fillStyle = 'rgba(44,92,136,' + (0.12 + 0.34 * p.s).toFixed(2) + ')';
        ctx.beginPath(); ctx.ellipse(x - 30 * p.s, p.y, 92 * p.s, 20 * p.s, 0, 0, 7); ctx.fill();
        continue;
      }
      // the post, standing up from the road edge
      const topY = p.y - H * 0.86;
      ctx.strokeStyle = 'rgba(38,42,58,.95)';
      ctx.lineWidth = Math.max(1, 3.2 * p.s);
      ctx.beginPath(); ctx.moveTo(x, p.y); ctx.lineTo(x, topY); ctx.stroke();
      // arm reaching over the road
      ctx.beginPath(); ctx.moveTo(x, topY); ctx.lineTo(x - side * 16 * p.s, topY - 2 * p.s); ctx.stroke();
      const lx = x - side * 16 * p.s, ly = topY;
      const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 34 * p.s);
      glow.addColorStop(0, 'rgba(255,214,150,' + (0.32 * p.s).toFixed(3) + ')');
      glow.addColorStop(1, 'rgba(255,214,150,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(lx, ly, 34 * p.s, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,244,206,.95)';
      ctx.beginPath(); ctx.arc(lx, ly, Math.max(1.2, 3.4 * p.s), 0, 7); ctx.fill();
      // pool of light on the shoulder
      ctx.fillStyle = 'rgba(255,206,140,' + (0.07 * p.s).toFixed(3) + ')';
      ctx.beginPath(); ctx.ellipse(lx, p.y, 26 * p.s, 7 * p.s, 0, 0, 7); ctx.fill();
      if (e.key === 'desert' || e.key === 'corniche') {
        ctx.strokeStyle = 'rgba(58,80,56,.8)';
        ctx.lineWidth = Math.max(1, 2.4 * p.s);
        for (let k = 0; k < 5; k++) {
          const a = k * 1.2566 + d * 0.001;
          ctx.beginPath();
          ctx.moveTo(x + side * 14 * p.s, p.y);
          ctx.lineTo(x + side * 14 * p.s + Math.cos(a) * 26 * p.s, p.y - H * 0.7 + Math.sin(a) * 12 * p.s);
          ctx.stroke();
        }
      }
    }
  }
}

// ---------------------------------------------------------------- objects on the road
function shadowAt(x, y, w, h, a) {
  ctx.fillStyle = 'rgba(0,0,0,' + a + ')';
  ctx.beginPath(); ctx.ellipse(x, y, w, h, 0, 0, 7); ctx.fill();
}

// an oncoming vehicle, seen from the front, growing as it comes
function drawTraffic(e) {
  const p = proj(e.d);
  const x = roadX(e.u, e.d);
  const w = Math.max(10, e.w * p.half * 1.85);
  const h = Math.max(10, (e.dep || 150) * p.half * 0.0022);
  const base = p.y;
  const col = (TRAFFIC[e.tk] || TRAFFIC.taxi).col;
  // light pool in front of it
  const beam = ctx.createRadialGradient(x, base - h * 0.1, 2, x, base + h * 0.5, w * 1.5);
  beam.addColorStop(0, 'rgba(255,236,180,.18)');
  beam.addColorStop(1, 'rgba(255,236,180,0)');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.ellipse(x, base + h * 0.3, w * 1.4, h * 0.7, 0, 0, 7); ctx.fill();
  shadowAt(x, base, w * 0.55, h * 0.10, 0.45);
  // body
  const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
  g.addColorStop(0, 'rgba(0,0,0,.55)');
  g.addColorStop(0.28, col);
  g.addColorStop(0.72, col);
  g.addColorStop(1, 'rgba(0,0,0,.6)');
  ctx.fillStyle = g;
  roundRect(ctx, x - w / 2, base - h * 0.92, w, h * 0.92, Math.max(2.5, w * 0.12)); ctx.fill();
  // roof / upper box for the tall ones
  if (e.tk === 'lorry' || e.tk === 'microbus') {
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    roundRect(ctx, x - w * 0.44, base - h * 1.25, w * 0.88, h * 0.4, Math.max(2, w * 0.08)); ctx.fill();
  }
  // windscreen
  ctx.fillStyle = 'rgba(140,180,220,.55)';
  roundRect(ctx, x - w * 0.34, base - h * 0.74, w * 0.68, h * 0.26, Math.max(2, w * 0.06)); ctx.fill();
  // grille
  ctx.fillStyle = 'rgba(20,22,30,.55)';
  roundRect(ctx, x - w * 0.24, base - h * 0.34, w * 0.48, h * 0.14, Math.max(1.5, w * 0.04)); ctx.fill();
  // headlights
  const hl = Math.max(1.8, w * 0.10);
  for (const sx of [-1, 1]) {
    const hx = x + sx * w * 0.31, hy = base - h * 0.40;
    const gl = ctx.createRadialGradient(hx, hy, 0.5, hx, hy, hl * 3.4);
    gl.addColorStop(0, 'rgba(255,250,220,.55)');
    gl.addColorStop(1, 'rgba(255,250,220,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(hx, hy, hl * 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,252,232,.98)';
    ctx.beginPath(); ctx.arc(hx, hy, hl, 0, 7); ctx.fill();
  }
}

function drawHazard(o) {
  const p = proj(o.d);
  const x = roadX(o.u, o.d);
  const w = Math.max(8, o.w * p.half * 1.8);
  const h = Math.max(7, (o.dep || 40) * p.half * 0.0035);
  const base = p.y;
  const k = o.kind;
  if (k === 'pothole' || k === 'dune') {
    ctx.fillStyle = k === 'pothole' ? 'rgba(6,6,12,.8)' : 'rgba(146,110,72,.85)';
    ctx.beginPath(); ctx.ellipse(x, base, w * 0.6, h * 0.4, 0, 0, 7); ctx.fill();
    return;
  }
  shadowAt(x, base, w * 0.5, h * 0.18, 0.4);
  if (k === 'barrier' || k === 'railing') {
    ctx.fillStyle = 'rgba(30,32,40,.9)';
    ctx.fillRect(x - w * 0.42, base - h * 0.2, w * 0.08, h * 0.2);
    ctx.fillRect(x + w * 0.34, base - h * 0.2, w * 0.08, h * 0.2);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(248,248,248,.96)' : 'rgba(232,110,40,.96)';
      ctx.fillRect(x - w / 2 + (w / 6) * i, base - h * 0.62, w / 6, h * 0.44);
    }
    return;
  }
  if (k === 'cone' || k === 'bollard' || k === 'thorn' || k === 'cactus') {
    ctx.fillStyle = k === 'cone' ? 'rgba(255,140,40,.96)' : k === 'cactus' ? 'rgba(74,124,84,.96)' : 'rgba(232,226,210,.96)';
    ctx.beginPath();
    ctx.moveTo(x, base - h);
    ctx.lineTo(x + w * 0.32, base);
    ctx.lineTo(x - w * 0.32, base);
    ctx.closePath(); ctx.fill();
    if (k === 'cone') {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.fillRect(x - w * 0.20, base - h * 0.42, w * 0.40, h * 0.12);
    }
    return;
  }
  const base2 = { crate: '#8a6238', bin: '#3c4a52', sack: '#b08a58', basket: '#a8823f', roll: '#7d6a52', jar: '#9aa8b4', stack: '#6f5a3c', netpile: '#4a6b74', bench: '#7a5a3a', icebox: '#d8dde2', log: '#6b4c30', rock: '#6a6570', deadpalm: '#5a4630' }[k] || '#8a6238';
  const bw = w * 0.9, bh = Math.max(8, h);
  // box with a lit top face
  ctx.fillStyle = base2;
  roundRect(ctx, x - bw / 2, base - bh, bw, bh, Math.max(1.5, bw * 0.10)); ctx.fill();
  ctx.fillStyle = 'rgba(255,222,176,.30)';
  roundRect(ctx, x - bw / 2, base - bh, bw, bh * 0.26, Math.max(1.5, bw * 0.10)); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  ctx.fillRect(x - bw * 0.06, base - bh, bw * 0.12, bh);
}

function drawPickupRoad(p) {
  const pj = proj(p.d);
  const x = roadX(p.u, p.d);
  const base = pj.y;
  const r = Math.max(6, 22 * pj.s);
  const bob = Math.sin(p.phase) * r * 0.18;
  const img = p.kind === 'coin' ? coinCv : p.kind === 'gem' ? gemCv : p.kind === 'heart' ? heartCv : p.kind === 'shield' ? shieldCv : magnetCv;
  const lift = r * 1.15 + bob;
  shadowAt(x, base, r * 0.5, r * 0.16, 0.30);
  const gl = ctx.createRadialGradient(x, base - lift, 1, x, base - lift, r * 1.7);
  gl.addColorStop(0, 'rgba(255,226,150,.28)');
  gl.addColorStop(1, 'rgba(255,226,150,0)');
  ctx.fillStyle = gl;
  ctx.beginPath(); ctx.arc(x, base - lift, r * 1.7, 0, 7); ctx.fill();
  if (img && img.width) ctx.drawImage(img, x - r, base - lift - r, r * 2, r * 2);
}

// ---------------------------------------------------------------- the player, seen from behind
function outfitColor(which) {
  const pal = OUTFITS[outfitIdx] || OUTFITS[0];
  const t = pal[which];
  if (!t) return which === 'hood' ? '#efe6d2' : '#3d4d69';
  const c = hsvToRgb(t[0], Math.min(1, t[1] * 1.6), Math.min(1, t[2]));
  return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')';
}

function riderBack(g, w, h, kind, skin) {
  const hood = outfitColor('hood');
  const bob = Math.sin(game.t * 9) * h * 0.006;
  // back
  g.fillStyle = hood;
  roundRect(g, -w * 0.30, -h * 0.88 + bob, w * 0.60, h * 0.40, w * 0.16); g.fill();
  // hood line
  g.fillStyle = 'rgba(0,0,0,.14)';
  roundRect(g, -w * 0.16, -h * 0.90 + bob, w * 0.32, h * 0.10, w * 0.08); g.fill();
  // arms out to the bars
  g.strokeStyle = hood;
  g.lineWidth = Math.max(4, w * 0.13);
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(-w * 0.26, -h * 0.78 + bob); g.lineTo(-w * 0.42, -h * 0.62 + bob); g.stroke();
  g.beginPath(); g.moveTo(w * 0.26, -h * 0.78 + bob); g.lineTo(w * 0.42, -h * 0.62 + bob); g.stroke();
  // hands on the grips
  g.fillStyle = '#2a2b34';
  roundRect(g, -w * 0.50, -h * 0.66 + bob, w * 0.16, h * 0.05, 2); g.fill();
  roundRect(g, w * 0.34, -h * 0.66 + bob, w * 0.16, h * 0.05, 2); g.fill();
  // head / helmet from behind
  g.fillStyle = skin || '#d8a273';
  g.beginPath(); g.arc(0, -h * 0.98 + bob, w * 0.155, 0, 7); g.fill();
  if (kind === 'bike' || kind === 'car') {
    g.fillStyle = '#20263a';
    g.beginPath(); g.arc(0, -h * 0.99 + bob, w * 0.175, 0, 7); g.fill();
    g.fillStyle = 'rgba(150,200,255,.22)';
    g.beginPath(); g.arc(0, -h * 1.01 + bob, w * 0.10, 0, 7); g.fill();
  } else if (kind === 'bicycle' || kind === 'foot') {
    g.fillStyle = '#2a2118';
    g.beginPath(); g.arc(0, -h * 1.00 + bob, w * 0.15, Math.PI, Math.PI * 2); g.fill();
  }
}

function drawMachine(g, id, w, h, skin) {
  g.save();
  const bob = Math.sin(game.t * 9) * h * 0.006;
  if (id === 'foot') {
    // legs running away from us
    const sw = Math.sin(game.t * 12) * h * 0.10;
    g.fillStyle = '#2b3550';
    roundRect(g, -w * 0.22 + sw, -h * 0.42, w * 0.18, h * 0.42, w * 0.08); g.fill();
    roundRect(g, w * 0.04 - sw, -h * 0.42, w * 0.18, h * 0.42, w * 0.08); g.fill();
    g.fillStyle = '#e9e4d6';
    roundRect(g, -w * 0.24 + sw, -h * 0.10, w * 0.22, h * 0.10, w * 0.05); g.fill();
    roundRect(g, w * 0.02 - sw, -h * 0.10, w * 0.22, h * 0.10, w * 0.05); g.fill();
    riderBack(g, w, h * 1.08, 'foot', skin);
    g.restore();
    return;
  }
  if (id === 'bike') {
    // rear tyre
    g.fillStyle = '#141218';
    roundRect(g, -w * 0.15, -h * 0.46, w * 0.30, h * 0.46, w * 0.12); g.fill();
    g.fillStyle = 'rgba(255,255,255,.06)';
    roundRect(g, -w * 0.10, -h * 0.42, w * 0.20, h * 0.10, w * 0.05); g.fill();
    // exhausts
    g.fillStyle = '#9aa0aa';
    roundRect(g, -w * 0.30, -h * 0.26, w * 0.10, h * 0.10, 3); g.fill();
    roundRect(g, w * 0.20, -h * 0.26, w * 0.10, h * 0.10, 3); g.fill();
    // body / tail
    const bg = g.createLinearGradient(-w * 0.3, 0, w * 0.3, 0);
    bg.addColorStop(0, '#a83208'); bg.addColorStop(0.35, '#ff8a30'); bg.addColorStop(0.7, '#ff9a3c'); bg.addColorStop(1, '#9c2c06');
    g.fillStyle = bg;
    roundRect(g, -w * 0.24, -h * 0.62, w * 0.48, h * 0.28, w * 0.14); g.fill();
    // tail light
    const tl = ctx.createRadialGradient(0, -h * 0.50, 1, 0, -h * 0.50, w * 0.22);
    tl.addColorStop(0, 'rgba(255,70,50,.75)');
    tl.addColorStop(1, 'rgba(255,70,50,0)');
    g.fillStyle = tl;
    g.beginPath(); g.arc(0, -h * 0.50, w * 0.22, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,86,60,.95)';
    roundRect(g, -w * 0.10, -h * 0.54, w * 0.20, h * 0.055, 2); g.fill();
    // mirrors
    g.strokeStyle = '#c9ccd4';
    g.lineWidth = Math.max(1.4, w * 0.02);
    g.beginPath(); g.moveTo(-w * 0.42, -h * 0.70); g.lineTo(-w * 0.52, -h * 0.76); g.stroke();
    g.beginPath(); g.moveTo(w * 0.42, -h * 0.70); g.lineTo(w * 0.52, -h * 0.76); g.stroke();
    riderBack(g, w, h, 'bike', skin);
  } else if (id === 'car') {
    // rear wheels
    g.fillStyle = '#101018';
    roundRect(g, -w * 0.50, -h * 0.26, w * 0.16, h * 0.26, w * 0.05); g.fill();
    roundRect(g, w * 0.34, -h * 0.26, w * 0.16, h * 0.26, w * 0.05); g.fill();
    // body
    const bg = g.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
    bg.addColorStop(0, '#16203a'); bg.addColorStop(0.30, '#43649f'); bg.addColorStop(0.62, '#3d5a9e'); bg.addColorStop(1, '#111a2c');
    g.fillStyle = bg;
    roundRect(g, -w * 0.47, -h * 0.60 + bob, w * 0.94, h * 0.54, w * 0.10); g.fill();
    // roof + rear pillars
    g.fillStyle = 'rgba(12,18,30,.92)';
    roundRect(g, -w * 0.38, -h * 0.90 + bob, w * 0.76, h * 0.34, w * 0.08); g.fill();
    // rear window with him inside
    g.fillStyle = 'rgba(58,86,120,.95)';
    roundRect(g, -w * 0.31, -h * 0.85 + bob, w * 0.62, h * 0.24, w * 0.05); g.fill();
    g.fillStyle = '#d8a273';
    g.beginPath(); g.arc(0, -h * 0.74 + bob, w * 0.085, 0, 7); g.fill();
    g.fillStyle = '#20263a';
    g.beginPath(); g.arc(0, -h * 0.755 + bob, w * 0.095, Math.PI, Math.PI * 2); g.fill();
    // tail lights
    for (const sx of [-1, 1]) {
      const tx = sx * w * 0.33, ty = -h * 0.44 + bob;
      const gl = g.createRadialGradient(tx, ty, 1, tx, ty, w * 0.20);
      gl.addColorStop(0, 'rgba(255,60,44,.65)');
      gl.addColorStop(1, 'rgba(255,60,44,0)');
      g.fillStyle = gl;
      g.beginPath(); g.arc(tx, ty, w * 0.20, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,74,52,.96)';
      roundRect(g, tx - w * 0.10, ty - h * 0.035, w * 0.20, h * 0.075, 2); g.fill();
    }
    // plate + bumper
    g.fillStyle = 'rgba(232,232,220,.9)';
    roundRect(g, -w * 0.10, -h * 0.30 + bob, w * 0.20, h * 0.07, 1.5); g.fill();
    g.fillStyle = 'rgba(10,14,22,.55)';
    roundRect(g, -w * 0.46, -h * 0.18 + bob, w * 0.92, h * 0.12, w * 0.04); g.fill();
    // mirrors
    g.fillStyle = '#2b3550';
    roundRect(g, -w * 0.56, -h * 0.62 + bob, w * 0.10, h * 0.05, 2); g.fill();
    roundRect(g, w * 0.46, -h * 0.62 + bob, w * 0.10, h * 0.05, 2); g.fill();
  } else {
    // bicycle: rear wheel, frame, saddle
    g.strokeStyle = '#20242e';
    g.lineWidth = Math.max(2.5, w * 0.07);
    g.beginPath(); g.arc(0, -h * 0.24, h * 0.24, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(200,215,230,.55)';
    g.lineWidth = 1;
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + game.dist * 0.02;
      g.beginPath();
      g.moveTo(0, -h * 0.24);
      g.lineTo(Math.cos(a) * h * 0.22, -h * 0.24 + Math.sin(a) * h * 0.22);
      g.stroke();
    }
    g.strokeStyle = '#7fd0ff';
    g.lineWidth = Math.max(3, w * 0.075);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, -h * 0.46); g.lineTo(0, -h * 0.66); g.stroke();
    g.beginPath(); g.moveTo(-w * 0.20, -h * 0.50); g.lineTo(w * 0.20, -h * 0.50); g.stroke();
    g.fillStyle = '#1a1a22';
    roundRect(g, -w * 0.10, -h * 0.72, w * 0.20, h * 0.06, 3); g.fill();
    riderBack(g, w, h, 'bicycle', skin);
  }
  g.restore();
}

drawHero = function () {
  const VV = veh();
  const dims = VV.id === 'car' ? [176, 150] : VV.id === 'foot' ? [104, 132] : VV.id === 'bicycle' ? [120, 132] : [126, 138];
  const w = dims[0], h = dims[1];
  const x = CX + game.px * 0.45;
  const baseY = PLAYER_Y;
  // the road under him
  shadowAt(x, baseY + 4, w * 0.52, h * 0.10, 0.5);
  // headlight cone up the road
  if (VV.id !== 'foot') {
    const beam = ctx.createLinearGradient(x, baseY - h, x, baseY - h * 4.2);
    beam.addColorStop(0, 'rgba(255,242,196,.15)');
    beam.addColorStop(1, 'rgba(255,242,196,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.34, baseY - h * 0.55);
    ctx.lineTo(x - w * 1.7, baseY - h * 4.2);
    ctx.lineTo(x + w * 1.7, baseY - h * 4.2);
    ctx.lineTo(x + w * 0.34, baseY - h * 0.55);
    ctx.closePath(); ctx.fill();
  }
  ctx.save();
  ctx.translate(x, baseY);
  ctx.rotate(-game.uV * 0.05);
  if (game.shield > 0) {
    const a = 0.16 + 0.09 * Math.sin(game.t * 6);
    const r = w * 0.85;
    const grd = ctx.createRadialGradient(0, -h * 0.5, r * 0.3, 0, -h * 0.5, r);
    grd.addColorStop(0, 'rgba(120,210,255,0)');
    grd.addColorStop(1, 'rgba(170,235,255,' + a + ')');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.arc(0, -h * 0.5, r, 0, 7); ctx.fill();
  }
  if (game.invuln > 0 && Math.floor(game.t * 22) % 2 === 0) ctx.globalAlpha = 0.45;
  drawMachine(ctx, VV.id, w, h, '#d8a273');
  ctx.restore();
};

drawParts = function () {
  for (const p of game.parts) {
    const k = 1 - p.age / p.life;
    ctx.fillStyle = p.col + (k * 0.8).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + k * 0.9), 0, 7); ctx.fill();
  }
  for (const p of game.pops) {
    const k = 1 - p.age / p.life;
    ctx.globalAlpha = Math.max(0, k);
    ctx.fillStyle = p.col;
    ctx.font = '700 22px Almarai, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.txt, p.x, p.y);
    ctx.globalAlpha = 1;
  }
};

render = function () {
  CX = WW / 2;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(DPR, DPR);
  ctx.setTransform(DPR * SCALE, 0, 0, DPR * SCALE, 0, 0);
  const sh = game.shake;
  if (sh > 0.4) ctx.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);

  const D = window.__rdbg || {};
  if (D.sky !== 0) skyPaint();
  if (D.skyline !== 0) skyline();
  if (D.road !== 0) roadPaint();
  if (D.side !== 0) roadside();

  const items = [];
  for (const o of game.obstacles) items.push([o.d, 'h', o]);
  for (const o of game.enemies) items.push([o.d, 't', o]);
  for (const o of game.pickups) items.push([o.d, 'p', o]);
  items.sort((a, b) => b[0] - a[0]);
  if (D.items !== 0) for (const it of items) {
    if (it[1] === 'h') drawHazard(it[2]);
    else if (it[1] === 't') drawTraffic(it[2]);
    else drawPickupRoad(it[2]);
  }

  if (D.hero !== 0) drawHero();
  if (D.parts !== 0) drawParts();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
};


// ===== ROAD BUILD: top_c.js =====

// ---------------------------------------------------------------- menu + hud art, debug hooks
drawVehArt = function (g, id) {
  g.save();
  if (id === 'foot') {
    g.translate(0, -70);
    drawMachine(g, 'foot', 96, 150, '#d8a273');
  } else {
    g.translate(0, -78);
    drawMachine(g, id, id === 'car' ? 150 : 112, id === 'car' ? 210 : 160, '#d8a273');
  }
  g.restore();
};

vehThumb = function (id, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.save();
  g.translate(size * 0.5, size * 0.52);
  const k = size / 260;
  g.scale(k, k);
  if (id === 'foot') drawMachine(g, 'foot', 96, 150, '#d8a273');
  else drawMachine(g, id, id === 'car' ? 150 : 112, id === 'car' ? 210 : 160, '#d8a273');
  g.restore();
  return c;
};

addObstacle = function (d, kind) {
  const o = OBST_ROAD[kind] || OBST_ROAD.crate;
  spawnRoad(kind, 0, Math.max(200, d - game.dist), { w: o.w, d: o.d });
};

// the game starts on the road state, not the side-scroller state
game.u = 0; game.uV = 0; game.dash = 0; game.boostT = 0;
layoutRoad();


if (document.readyState === 'complete' || document.readyState === 'interactive') boot();
else document.addEventListener('DOMContentLoaded', boot);
})();
