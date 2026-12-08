'use strict';

'use strict';

// ---------------------------------------------------------------- constants
const VH = 1000;                 // virtual screen height
const HY_BASE = 0.395;           // horizon as a fraction of VH
const F0 = 760;                  // focal length (virtual units)
const CAM_H = 2.35;              // camera height, metres
const CAM_BACK = 3.95;           // camera distance behind the player, metres
const ROAD_HALF = 5.7;           // road half width, metres
const LANE = 3.55;               // lane spacing
const LANES = [-LANE, 0, LANE];
const PLAYER_H = 1.78;           // standing height, metres
const GRAV = 27.0;
const JUMP_V = 7.6;
const JUMP2_V = 6.3;
const SPEED0 = 11.5;             // m/s
const SPEED_MAX = 21.5;
const SPEED_ACC = 0.26;          // m/s per second
const VIEW_AHEAD = 165;          // metres of world kept alive ahead

// ---------------------------------------------------------------- dom
const cv = document.getElementById('game');
const ctx = cv.getContext('2d', { alpha: false });
const $ = (id) => document.getElementById(id);
const hud = $('hud'), elScore = $('score'), elCoins = $('coinCount'), elHearts = $('hearts');
const menuEl = $('menu'), pauseEl = $('pause'), overEl = $('over'), upEl = $('levelup');
const elLvlLabel = $('lvlLabel'), elLvlFill = $('lvlFill'), elLvlGoal = $('lvlGoal');
const elPowers = $('powers'), elGems = $('gemCount');

// ---------------------------------------------------------------- sizing
let CW = 0, CH = 0, DPR = 1, SCALE = 1, WW = 0, HY = 0;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  CW = w; CH = h;
  cv.width = Math.round(w * DPR);
  cv.height = Math.round(h * DPR);
  cv.style.width = w + 'px';
  cv.style.height = h + 'px';
  SCALE = h / VH;
  WW = w / SCALE;
  HY = VH * (WW > VH * 0.75 ? 0.44 : HY_BASE);
  skyCache = null;
}
window.addEventListener('resize', resize, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(resize, 120), { passive: true });

// ---------------------------------------------------------------- utils
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
function hash(n) {
  n = (n << 13) ^ n;
  return ((n * (n * n * 15731 + 789221) + 1376312589) & 0x7fffffff) / 0x7fffffff;
}
function mix(c1, c2, t) {
  const p = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const a = p(c1), b = p(c2);
  return 'rgb(' + Math.round(lerp(a[0], b[0], t)) + ',' + Math.round(lerp(a[1], b[1], t)) + ',' + Math.round(lerp(a[2], b[2], t)) + ')';
}

// ---------------------------------------------------------------- audio
const AudioKit = (() => {
  let ac = null, master = null;
  let muted = localStorage.getItem('zizoRunMuted') === '1';
  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try { ac = new AC(); master = ac.createGain(); master.gain.value = 0.85; master.connect(ac.destination); }
        catch (e) { ac = null; master = null; }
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
    start() { tone(520, 0.1, 'triangle', 0.09, 660); tone(780, 0.14, 'triangle', 0.08, 990, 0.09); },
    scrape() { noise(0.12, 0.10, 2400); }
  };
})();

// ---------------------------------------------------------------- music
const MUSIC = {
  street: { bpm: 104, root: 146.83, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, null, 4, null, 3, null, 2, 1, 0, null, 4, 5, 4, null, 2, null],
    bass: [-8, null, null, null, -8, null, null, null, -5, null, null, null, -7, null, null, null], hat: 2, kick: [0, 8] },
  souq: { bpm: 116, root: 155.56, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, 2, 3, 4, 3, 2, 0, null, 4, 5, 6, 5, 4, 2, 1, null],
    bass: [-12, null, null, null, -7, null, null, null, -12, null, null, null, -5, null, null, null], hat: 1, kick: [0, 6, 10] },
  corniche: { bpm: 92, root: 130.81, scale: [0, 2, 3, 5, 7, 8, 10],
    mel: [4, null, 3, null, 2, null, 0, null, 4, null, 6, null, 5, 3, 2, null],
    bass: [-8, null, null, null, null, null, null, null, -5, null, null, null, -3, null, null, null], hat: 4, kick: [0] },
  desert: { bpm: 84, root: 138.59, scale: [0, 1, 4, 5, 7, 8, 11],
    mel: [0, null, 1, null, 4, null, 3, null, 2, null, 1, null, 0, null, null, null],
    bass: [-12, null, null, null, null, null, null, null, -9, null, null, null, null, null, null, null], hat: 4, kick: [0, 10] }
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
    start(key) { envKey = key || 'street'; on = true; step = 0; nextT = 0; AudioKit.unlock(); },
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
      while (nextT < a.currentTime + 0.25 && guard < 32) { schedule(step, nextT); step++; nextT += sd; guard++; }
    }
  };
})();

// ---------------------------------------------------------------- assets
const hero = new Image();
let heroReady = false;
let HERO_CELLS = 7, HERO_CW = 0, HERO_CH = 0;
hero.onload = () => {
  heroReady = true;
  HERO_CW = hero.width / HERO_CELLS;
  HERO_CH = hero.height;
};
(() => {
  try {
    const bin = atob(window.HERO_P1 + window.HERO_P2);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    hero.src = URL.createObjectURL(new Blob([buf], { type: 'image/webp' }));
  } catch (e) {}
})();

const IMG = {};
function loadAsset(key, src) { const im = new Image(); im.onload = () => { IMG[key] = im; }; im.src = src; }
(() => {
  const A = window.__ASSET_URI || {};
  ['car', 'moto', 'bicycle', 'asphalt', 'skyline'].forEach((k) => { if (A[k]) loadAsset(k, A[k]); });
})();

// hood = [hue deg, saturation, brightness]; null keeps the original art
const OUTFITS = [
  { id: 'base', name: 'الأساسي', filter: null, tag: '' },
  { id: 'black', name: 'ليلي', filter: 'brightness(.72) contrast(1.08)', tag: 'أسود' },
  { id: 'red', name: 'أحمر', filter: 'hue-rotate(-25deg) saturate(2.1) brightness(.95)', tag: 'أحمر' },
  { id: 'green', name: 'أخضر', filter: 'hue-rotate(95deg) saturate(1.5)', tag: 'أخضر' },
  { id: 'white', name: 'أبيض', filter: 'saturate(.35) brightness(1.18)', tag: 'أبيض' }
];
let outfitIdx = Math.max(0, Math.min(OUTFITS.length - 1, +(localStorage.getItem('zizoRunOutfit') || 0)));
function selectOutfit(i) {
  if (i < 0 || i >= OUTFITS.length) return;
  outfitIdx = i;
  try { localStorage.setItem('zizoRunOutfit', String(i)); } catch (e) {}
}

// every ride is a modifier on the same runner
const VEHICLES = [
  { id: 'foot', name: 'على رجليا', tag: 'زي الأول', spd: 1.00, jump: 1.00, dbl: true, armor: 0, dmg: 1, art: 'hero', w: 0.62, h: PLAYER_H },
  { id: 'bike', name: 'الموتوسيكل', tag: 'سريع', spd: 1.16, jump: 1.06, dbl: true, armor: 0, dmg: 1, art: 'moto', w: 0.74, h: 1.80 },
  { id: 'car', name: 'العربية', tag: 'تستحمل', spd: 1.10, jump: 0.86, dbl: false, armor: 2, dmg: 1, art: 'car', w: 1.92, h: 1.42 },
  { id: 'bicycle', name: 'العجلة', tag: 'خفيفة', spd: 1.04, jump: 1.02, dbl: true, armor: 0, dmg: 2, art: 'bicycle', w: 0.61, h: 1.78 }
];
const VEH_IDS = VEHICLES.map((v) => v.id);
let vehIdx = VEH_IDS.indexOf(localStorage.getItem('zizoRunVeh') || 'bike');
if (vehIdx < 0) vehIdx = 1;
function veh() { return VEHICLES[vehIdx] || VEHICLES[0]; }
function selectVehicle(i) {
  vehIdx = (i + VEHICLES.length) % VEHICLES.length;
  try { localStorage.setItem('zizoRunVeh', VEH_IDS[vehIdx]); } catch (e) {}
  paintVehBtn();
}
function cycleVehicle() { selectVehicle(vehIdx + 1); }

// ---------------------------------------------------------------- places
const ENVS = {
  street: {
    key: 'street', name: 'الشارع', where: 'شارع بالليل', music: 'street',
    sky: [[0, '#050a1e'], [0.45, '#0c1436'], [0.72, '#2b2350'], [0.9, '#6d3540'], [1, '#c26a36']],
    fog: '#2a2350', ground: '#141a2c', road: '#232838', road2: '#1e2331',
    rumble: ['#e8e2d6', '#b03a2e'], line: '#e9e4d2',
    side: ['#1b2135', '#121728'], walk: '#1a2032', wallLit: '#2a3350',
    stars: 80, moon: { x: 0.7, y: 0.4, r: 22 },
    obst: ['crate', 'barrier', 'cone', 'bin', 'crate'], groundEnemy: 'cat', airEnemy: 'pigeon',
    props: ['bldg', 'bldg', 'bldg', 'lamp', 'palm', 'sign']
  },
  souq: {
    key: 'souq', name: 'السوق', where: 'سوق شعبي', music: 'souq',
    sky: [[0, '#0a0716'], [0.42, '#1c1030'], [0.7, '#40203a'], [0.9, '#8a4326'], [1, '#c4642e']],
    fog: '#40203a', ground: '#2a1c22', road: '#2b2632', road2: '#262130',
    rumble: ['#e0c9a0', '#8a3f22'], line: '#f0d9ae',
    side: ['#241829', '#171020'], walk: '#241a24', wallLit: '#3b2740',
    stars: 30, moon: { x: 0.28, y: 0.38, r: 18 },
    obst: ['sack', 'basket', 'jar', 'stack', 'roll'], groundEnemy: 'cat', airEnemy: 'pigeon',
    props: ['stall', 'stall', 'bldg', 'lamp', 'cratepile', 'sign']
  },
  corniche: {
    key: 'corniche', name: 'الكورنيش', where: 'كورنيش النيل', music: 'corniche',
    sky: [[0, '#020616'], [0.45, '#061027'], [0.72, '#0e2a4e'], [0.9, '#1e4a72'], [1, '#3d7396']],
    fog: '#123a5e', ground: '#101d2a', road: '#1c2431', road2: '#181f2b',
    rumble: ['#dfe8ef', '#2f6f8f'], line: '#e8f2f8',
    side: ['#12202f', '#0b141f'], walk: '#152234', wallLit: '#1d3a52',
    stars: 100, moon: { x: 0.5, y: 0.42, r: 30 }, water: '#0d2b45',
    obst: ['netpile', 'bench', 'bollard', 'icebox', 'railing'], groundEnemy: 'cat', airEnemy: 'gull',
    props: ['palm', 'palm', 'lamp', 'bench', 'railing', 'bldg']
  },
  desert: {
    key: 'desert', name: 'الصحرا', where: 'صحرا بالليل', music: 'desert',
    sky: [[0, '#04040e'], [0.4, '#0c1030'], [0.68, '#2a1e42'], [0.88, '#5e3040'], [1, '#8c4a34']],
    fog: '#3a2440', ground: '#3a2a24', road: '#2c2420', road2: '#282019',
    rumble: ['#d9b98a', '#7a4a2a'], line: '#e8cfa6',
    side: ['#33241d', '#231913'], walk: '#3a2a20', wallLit: '#4a352a',
    stars: 140, moon: { x: 0.62, y: 0.46, r: 34 },
    obst: ['dune', 'rock', 'cactus', 'deadpalm', 'thorn'], groundEnemy: 'scorpion', airEnemy: 'vulture',
    props: ['dune', 'dune', 'rock', 'cactus', 'deadpalm', 'tent']
  }
};
const ENV_ORDER = ['street', 'souq', 'corniche', 'desert'];
function env() { return ENVS[game.env] || ENVS.street; }

// ---------------------------------------------------------------- camera + projection
const cam = { x: 0, y: CAM_H, z: 0, F: F0, bank: 0, roll: 0 };
function roadCenter(z) { return 22 * Math.sin(z * 0.0072) + 7 * Math.sin(z * 0.018 + 2.1); }
function roadSlope(z) { return 22 * 0.0072 * Math.cos(z * 0.0072) + 7 * 0.018 * Math.cos(z * 0.018 + 2.1); }

// absolute world point -> screen
function sxy(xw, yw, z) {
  const d = z - cam.z;
  if (d < 0.75) return null;
  const s = cam.F / d;
  return { x: WW / 2 + (xw - cam.x) * s, y: HY + (cam.y - yw) * s, s: s, d: d };
}
// lane-relative point (dx from the road centre line) -> screen
function sxL(dx, z) { const d = z - cam.z; return d < 0.75 ? null : WW / 2 + (roadCenter(z) + dx - cam.x) * cam.F / d; }
function syL(yw, z) { const d = z - cam.z; return d < 0.75 ? null : HY + (cam.y - yw) * cam.F / d; }

function quad(a, b, c, d) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
}
function quadL(x0, x1, y0, y1, z0, z1) {
  const a = { x: sxL(x0, z0), y: syL(y0, z0) }, b = { x: sxL(x1, z0), y: syL(y0, z0) };
  const c = { x: sxL(x1, z1), y: syL(y0, z1) }, d = { x: sxL(x0, z1), y: syL(y0, z1) };
  const e = { x: sxL(x1, z1), y: syL(y1, z1) }, f = { x: sxL(x0, z1), y: syL(y1, z1) };
  const g = { x: sxL(x1, z0), y: syL(y1, z0) }, h = { x: sxL(x0, z0), y: syL(y1, z0) };
  if (a.x === null || c.x === null) return;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(e.x, e.y); ctx.lineTo(f.x, f.y);
  ctx.lineTo(d.x, d.y); ctx.lineTo(c.x, c.y); ctx.lineTo(g.x, g.y); ctx.lineTo(h.x, h.y);
  ctx.closePath(); ctx.fill();
}

// ---------------------------------------------------------------- sky
let skyCache = null, skyKey = '';
function buildSky() {
  const e = env();
  const key = e.key + '|' + Math.round(WW) + '|' + Math.round(HY);
  if (skyCache && skyKey === key) return skyCache;
  const w = Math.ceil(WW + 900), h = Math.ceil(HY + 260);
  const c = document.createElement('canvas');
  c.width = Math.max(64, Math.round(w * 0.5)); c.height = Math.max(64, Math.round(h * 0.5));
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  e.sky.forEach((s) => grad.addColorStop(s[0], s[1]));
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  // stars
  if (e.stars) {
    for (let i = 0; i < e.stars; i++) {
      const sx = hash(i * 31 + 7) * c.width;
      const sy = hash(i * 71 + 13) * c.height * 0.72;
      const r = 0.35 + hash(i * 17 + 3) * 0.9;
      g.globalAlpha = 0.25 + hash(i * 13) * 0.7;
      g.fillStyle = '#eaf2ff';
      g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
  }
  // moon
  if (e.moon) {
    const mx = e.moon.x * c.width, my = e.moon.y * c.height, mr = e.moon.r * 0.5;
    const halo = g.createRadialGradient(mx, my, mr * 0.4, mx, my, mr * 4.5);
    halo.addColorStop(0, 'rgba(226,236,255,.55)');
    halo.addColorStop(0.4, 'rgba(190,210,255,.16)');
    halo.addColorStop(1, 'rgba(190,210,255,0)');
    g.fillStyle = halo;
    g.beginPath(); g.arc(mx, my, mr * 4.5, 0, 7); g.fill();
    g.fillStyle = '#eef4ff';
    g.beginPath(); g.arc(mx, my, mr, 0, 7); g.fill();
    g.fillStyle = 'rgba(200,212,235,.5)';
    g.beginPath(); g.arc(mx - mr * 0.28, my - mr * 0.2, mr * 0.22, 0, 7); g.fill();
    g.beginPath(); g.arc(mx + mr * 0.3, my + mr * 0.26, mr * 0.16, 0, 7); g.fill();
  }
  skyCache = c; skyKey = key;
  return c;
}

function drawSky() {
  const e = env();
  const c = buildSky();
  const w = c.width * 2, h = c.height * 2;
  const par = clamp(-cam.x * 6, -180, 180) + clamp(-roadSlope(cam.z) * 120, -120, 120);
  ctx.drawImage(c, -450 + par, -HY * 0.28, w, h);
  // horizon glow
  const gl = ctx.createLinearGradient(0, HY - 150, 0, HY + 40);
  gl.addColorStop(0, 'rgba(0,0,0,0)');
  gl.addColorStop(1, e.fog);
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = gl;
  ctx.fillRect(-500, HY - 150, WW + 1000, 190);
  ctx.globalAlpha = 1;
}

function drawSkyline() {
  const im = IMG.skyline;
  if (!im || game.env === 'desert') return;
  const bandH = 118;
  const scale = bandH / im.height;
  const w = im.width * scale * 1.5;
  const par = clamp(-cam.x * 10, -240, 240) + clamp(-roadSlope(cam.z) * 260, -260, 260);
  const y = HY - bandH + 6;
  ctx.globalAlpha = game.env === 'corniche' ? 0.55 : 0.7;
  for (let x = -w * 2 + (par % w); x < WW + w; x += w) ctx.drawImage(im, x, y, w, bandH);
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- road
function drawRoad() {
  const e = env();
  ctx.fillStyle = e.ground;
  ctx.fillRect(-900, HY - 2, WW + 1800, VH - HY + 900);

  if (e.water) {
    const zN = cam.z + 1.2, zF = cam.z + 170;
    const a = sxy(roadCenter(zN) + ROAD_HALF, 0, zN);
    const b = sxy(roadCenter(zF) + ROAD_HALF, 0, zF);
    if (a && b) {
      ctx.fillStyle = e.water;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(WW + 1200, a.y); ctx.lineTo(WW + 1200, b.y); ctx.lineTo(b.x, b.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(150,200,235,.10)';
      for (let i = 0; i < 26; i++) {
        const z = cam.z + 6 + i * 6.2;
        const sx0 = sxL(ROAD_HALF + 1 + (i % 4), z), sy0 = syL(0, z);
        const sx1 = sxL(ROAD_HALF + 6 + (i % 5) * 2, z);
        if (sx0 === null) continue;
        ctx.fillRect(sx0, sy0 - 1.2, Math.max(2, sx1 - sx0), Math.max(1, 2.2 * cam.F / (z - cam.z) * 0.02));
      }
    }
  }

  const segs = [];
  let z = cam.z + 0.9;
  while (z < cam.z + 155) { const nz = z + 0.5 + (z - cam.z) * 0.062; segs.push([z, nz]); z = nz; }

  const RH = ROAD_HALF, RUM = 0.62;
  {
    let zz = cam.z + 0.9;
    while (zz < cam.z + 95) {
      const z2 = zz + 0.9 + (zz - cam.z) * 0.09;
      const band2 = Math.floor(zz / 7) % 2;
      ctx.fillStyle = band2 ? e.walk : e.ground;
      const a1 = { x: sxL(-RH, zz), y: syL(0, zz) }, b1 = { x: sxL(-RH - 10, zz), y: syL(0, zz) };
      const c1 = { x: sxL(-RH - 10, z2), y: syL(0, z2) }, d1 = { x: sxL(-RH, z2), y: syL(0, z2) };
      if (a1.x !== null && d1.x !== null) quad(a1, b1, c1, d1);
      const a2 = { x: sxL(RH, zz), y: syL(0, zz) }, b2 = { x: sxL(RH + 10, zz), y: syL(0, zz) };
      const c2 = { x: sxL(RH + 10, z2), y: syL(0, z2) }, d2 = { x: sxL(RH, z2), y: syL(0, z2) };
      if (a2.x !== null && d2.x !== null) quad(a2, b2, c2, d2);
      zz = z2;
    }
  }
  for (let i = segs.length - 1; i >= 0; i--) {
    const z0 = segs[i][0], z1 = segs[i][1];
    const band = Math.floor(z0 / 6) % 2;
    // asphalt
    const a = { x: sxL(-RH, z0), y: syL(0, z0) }, b = { x: sxL(RH, z0), y: syL(0, z0) };
    const c = { x: sxL(RH, z1), y: syL(0, z1) }, d = { x: sxL(-RH, z1), y: syL(0, z1) };
    if (a.x === null || d.x === null) continue;
    ctx.fillStyle = band ? e.road : e.road2;
    quad(a, b, c, d);
    const hv = hash(Math.floor(z0 * 3.7));
    if (hv > 0.5) {
      const u0 = (hv - 0.5) * 2.2 - 1, u1 = u0 + 0.44;
      ctx.fillStyle = 'rgba(0,0,0,.09)';
      quad({ x: sxL(u0 * RH, z0), y: syL(0, z0) }, { x: sxL(u1 * RH, z0), y: syL(0, z0) },
           { x: sxL(u1 * RH, z1), y: syL(0, z1) }, { x: sxL(u0 * RH, z1), y: syL(0, z1) });
    }
    if (z0 - cam.z < 30) {
      ctx.fillStyle = 'rgba(0,0,0,.06)';
      quad({ x: sxL(-2.0, z0), y: syL(0, z0) }, { x: sxL(-1.2, z0), y: syL(0, z0) },
           { x: sxL(-1.2, z1), y: syL(0, z1) }, { x: sxL(-2.0, z1), y: syL(0, z1) });
      quad({ x: sxL(1.2, z0), y: syL(0, z0) }, { x: sxL(2.0, z0), y: syL(0, z0) },
           { x: sxL(2.0, z1), y: syL(0, z1) }, { x: sxL(1.2, z1), y: syL(0, z1) });
    }
    // rumble strips
    const rc = band ? e.rumble[0] : e.rumble[1];
    ctx.fillStyle = rc;
    quad({ x: sxL(-RH, z0), y: syL(0, z0) }, { x: sxL(-RH + RUM, z0), y: syL(0, z0) },
         { x: sxL(-RH + RUM, z1), y: syL(0, z1) }, { x: sxL(-RH, z1), y: syL(0, z1) });
    quad({ x: sxL(RH - RUM, z0), y: syL(0, z0) }, { x: sxL(RH, z0), y: syL(0, z0) },
         { x: sxL(RH, z1), y: syL(0, z1) }, { x: sxL(RH - RUM, z1), y: syL(0, z1) });
    // lane dashes
    if (Math.floor(z0 / 5) % 2 === 0) {
      ctx.fillStyle = e.line;
      for (let l = 0; l < 2; l++) {
        const lx = -LANE / 2 + l * LANE;
        quad({ x: sxL(lx - 0.09, z0), y: syL(0, z0) }, { x: sxL(lx + 0.09, z0), y: syL(0, z0) },
             { x: sxL(lx + 0.09, z1), y: syL(0, z1) }, { x: sxL(lx - 0.09, z1), y: syL(0, z1) });
      }
    }
  }
}

// ---------------------------------------------------------------- props (scenery)
const PROP_KINDS = {
  bldg: { minW: 6, maxW: 12, minH: 9, maxH: 26, minD: 6, maxD: 12, off: [1.2, 4.5] },
  stall: { minW: 2.6, maxW: 3.6, minH: 2.2, maxH: 2.8, minD: 2, maxD: 3, off: [1.0, 2.2] },
  lamp: { minW: 0.22, maxW: 0.3, minH: 6.5, maxH: 7.5, minD: 0.22, maxD: 0.3, off: [0.8, 1.4] },
  palm: { minW: 0.3, maxW: 0.4, minH: 5.5, maxH: 9, minD: 0.3, maxD: 0.4, off: [1.4, 3.2] },
  sign: { minW: 2.2, maxW: 3.4, minH: 3.4, maxH: 4.6, minD: 0.3, maxD: 0.4, off: [1.0, 1.8] },
  cratepile: { minW: 1.8, maxW: 2.6, minH: 1.6, maxH: 2.6, minD: 1.4, maxD: 2, off: [1.0, 1.8] },
  bench: { minW: 1.8, maxW: 2.2, minH: 0.9, maxH: 1.0, minD: 0.6, maxD: 0.7, off: [1.0, 1.6] },
  railing: { minW: 2.4, maxW: 3.2, minH: 1.0, maxH: 1.1, minD: 0.2, maxD: 0.2, off: [0.7, 0.9] },
  dune: { minW: 8, maxW: 16, minH: 2.5, maxH: 6, minD: 6, maxD: 12, off: [1.5, 6] },
  rock: { minW: 2, maxW: 5, minH: 1.2, maxH: 3, minD: 2, maxD: 4, off: [1.2, 5] },
  cactus: { minW: 0.5, maxW: 0.8, minH: 2.4, maxH: 4.2, minD: 0.5, maxD: 0.8, off: [1.2, 4] },
  deadpalm: { minW: 0.4, maxW: 0.6, minH: 3, maxH: 5, minD: 0.4, maxD: 0.6, off: [1.2, 4] },
  tent: { minW: 3, maxW: 4.5, minH: 1.8, maxH: 2.6, minD: 3, maxD: 4, off: [2, 5] }
};

let propsNextZ = 0;
function addProp(z, side, kind, seed) {
  const k = PROP_KINDS[kind] || PROP_KINDS.bldg;
  const w = rnd(k.minW, k.maxW), h = rnd(k.minH, k.maxH), d = rnd(k.minD, k.maxD);
  const off = rnd(k.off[0], k.off[1]);
  game.props.push({ isProp: true, z: z, side: side, kind: kind, w: w, h: h, d: d, x: side * (ROAD_HALF + off + w / 2), seed: seed });
}
function ensureProps() {
  const e = env();
  const need = game.z + VIEW_AHEAD + 20;
  while (propsNextZ < need) {
    const gap = game.env === 'desert' ? rnd(9, 22) : rnd(7, 15);
    const kind = e.props[Math.floor(Math.random() * e.props.length)];
    addProp(propsNextZ, -1, kind, Math.floor(propsNextZ * 13));
    if (Math.random() < 0.85) {
      const k2 = e.props[Math.floor(Math.random() * e.props.length)];
      addProp(propsNextZ + rnd(-2.5, 2.5), 1, k2, Math.floor(propsNextZ * 29) + 5);
    }
    propsNextZ += gap;
  }
  if (game.props.length > 90) game.props = game.props.filter((p) => p.z > cam.z - 25);
}

function drawBuilding(p) {
  const x0 = roadCenter(p.z) + p.x - p.w / 2, x1 = roadCenter(p.z) + p.x + p.w / 2;
  const z0 = p.z - p.d / 2, z1 = p.z + p.d / 2;
  if (z1 < cam.z + 1) return;
  const A = sxy(x0, p.h, z0), B = sxy(x1, p.h, z0), C = sxy(x1, 0, z0), D = sxy(x0, 0, z0);
  if (!A || !B) return;
  const e = env();
  const inner = p.side < 0 ? 1 : 0; // face looking at the road
  const ix = p.side < 0 ? x1 : x0;
  const I = sxy(ix, p.h, z0), J = sxy(ix, 0, z0), K = sxy(ix, p.h, z1), L = sxy(ix, 0, z1);
  if (K && L) {
    ctx.fillStyle = e.side[1];
    quad(I, K, L, J);
  }
  const shade = clamp(1 - (p.z - cam.z) / 220, 0.35, 1);
  ctx.fillStyle = mix(e.side[1], e.side[0], shade);
  quad(A, B, C, D);
  // window grid
  if (p.d < 70 && p.h > 3) {
    const rows = Math.min(7, Math.max(2, Math.round(p.h / 3.4)));
    const cols = Math.min(4, Math.max(2, Math.round(p.w / 3.2)));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const u0 = (c + 0.22) / cols, u1 = (c + 0.78) / cols;
        const v0 = (r + 0.3) / rows, v1 = (r + 0.72) / rows;
        const yb = p.h * (1 - v0), yt = p.h * (1 - v1);
        const xa = x0 + (x1 - x0) * u0, xb = x0 + (x1 - x0) * u1;
        const lit = hash(p.seed + r * 17 + c * 5) > 0.62;
        const P1 = sxy(xa, yt, z0), P2 = sxy(xb, yt, z0), P3 = sxy(xb, yb, z0), P4 = sxy(xa, yb, z0);
        if (!P1 || !P2) continue;
        ctx.fillStyle = lit ? 'rgba(255,206,126,.85)' : 'rgba(90,120,170,.22)';
        quad(P1, P2, P3, P4);
      }
    }
  }
  // roof edge highlight
  ctx.strokeStyle = 'rgba(255,255,255,.06)';
  ctx.lineWidth = Math.max(0.5, cam.F / (p.z - cam.z) * 0.05);
  ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
}

function drawPalm(p) {
  const bx = roadCenter(p.z) + p.x;
  const base = sxy(bx, 0, p.z), top = sxy(bx, p.h, p.z);
  if (!base || !top) return;
  const s = cam.F / (p.z - cam.z);
  ctx.strokeStyle = '#3a2a1c';
  ctx.lineWidth = Math.max(1, 0.26 * s);
  ctx.beginPath(); ctx.moveTo(base.x, base.y);
  ctx.quadraticCurveTo((base.x + top.x) / 2 + p.side * 0.4 * s, (base.y + top.y) / 2, top.x, top.y);
  ctx.stroke();
  const fr = 1.9 * s;
  ctx.strokeStyle = game.env === 'desert' ? '#4a3a22' : '#2f5a34';
  ctx.lineWidth = Math.max(1, 0.13 * s);
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI + (i / 6) * Math.PI;
    ctx.beginPath(); ctx.moveTo(top.x, top.y);
    ctx.quadraticCurveTo(top.x + Math.cos(a) * fr * 0.7, top.y + Math.sin(a) * fr * 0.35 - fr * 0.25,
                         top.x + Math.cos(a) * fr, top.y + Math.sin(a) * fr * 0.5 + fr * 0.12);
    ctx.stroke();
  }
}

function drawLamp(p) {
  const bx = roadCenter(p.z) + p.x;
  const base = sxy(bx, 0, p.z), top = sxy(bx, p.h, p.z);
  if (!base || !top) return;
  const s = cam.F / (p.z - cam.z);
  ctx.strokeStyle = '#3a4152';
  ctx.lineWidth = Math.max(1, 0.16 * s);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const armX = top.x - p.side * 1.1 * s;
  ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(armX, top.y + 0.1 * s); ctx.stroke();
  const g = ctx.createRadialGradient(armX, top.y + 0.2 * s, 0, armX, top.y + 0.2 * s, Math.max(6, 2.6 * s));
  g.addColorStop(0, 'rgba(255,226,160,.9)');
  g.addColorStop(0.35, 'rgba(255,190,110,.35)');
  g.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(armX, top.y + 0.2 * s, Math.max(6, 2.6 * s), 0, 7); ctx.fill();
  // light pool on the ground
  const pool = sxy(bx - p.side * 1.1, 0, p.z);
  if (pool) {
    const r = 2.4 * s;
    const pg = ctx.createRadialGradient(pool.x, pool.y, 0, pool.x, pool.y, r);
    pg.addColorStop(0, 'rgba(255,205,140,.22)');
    pg.addColorStop(1, 'rgba(255,205,140,0)');
    ctx.fillStyle = pg;
    ctx.save(); ctx.translate(pool.x, pool.y); ctx.scale(1, 0.42);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.restore();
  }
}

function drawStall(p) {
  const x0 = roadCenter(p.z) + p.x - p.w / 2, x1 = roadCenter(p.z) + p.x + p.w / 2;
  const A = sxy(x0, p.h * 0.62, p.z), B = sxy(x1, p.h * 0.62, p.z);
  const C = sxy(x1, 0, p.z), D = sxy(x0, 0, p.z);
  if (!A || !B) return;
  ctx.fillStyle = '#2a1a18';
  quad(A, B, C, D);
  // canopy
  const T1 = sxy(x0, p.h, p.z), T2 = sxy(x1, p.h, p.z);
  const T3 = sxy(x1 + 0.4, p.h * 0.92, p.z - 0.8), T4 = sxy(x0 - 0.4, p.h * 0.92, p.z - 0.8);
  if (T1 && T3) {
    ctx.fillStyle = (p.seed % 2) ? '#c0392b' : '#d68910';
    quad(T1, T2, T3, T4);
  }
  // hanging bulbs
  const s = cam.F / (p.z - cam.z);
  for (let i = 0; i < 4; i++) {
    const bx = x0 + (x1 - x0) * (0.15 + i * 0.24);
    const b = sxy(bx, p.h * 0.8, p.z);
    if (!b) continue;
    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, Math.max(4, 0.5 * s));
    g.addColorStop(0, 'rgba(255,235,170,.95)');
    g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(b.x, b.y, Math.max(4, 0.5 * s), 0, 7); ctx.fill();
  }
}

function drawSign(p) {
  const x0 = roadCenter(p.z) + p.x - p.w / 2, x1 = roadCenter(p.z) + p.x + p.w / 2;
  const A = sxy(x0, p.h, p.z), B = sxy(x1, p.h, p.z), C = sxy(x1, p.h * 0.45, p.z), D = sxy(x0, p.h * 0.45, p.z);
  if (!A || !B) return;
  const s = cam.F / (p.z - cam.z);
  const pole = sxy(roadCenter(p.z) + p.x, 0, p.z);
  ctx.fillStyle = '#3b4150';
  if (pole) {
    const pw = Math.max(2, 0.22 * s);
    ctx.fillRect(pole.x - pw / 2, pole.y - p.h * 0.5 * s, pw, p.h * 0.5 * s);
    ctx.fillStyle = '#20242e';
    ctx.fillRect(pole.x - p.w * 0.34 * s, pole.y - 0.06 * s, p.w * 0.68 * s, Math.max(1.5, 0.1 * s));
  }
  ctx.fillStyle = (p.seed % 3 === 0) ? '#ff9a3c' : (p.seed % 3 === 1 ? '#4ec3ff' : '#ff5d6c');
  ctx.fillStyle = '#1b1f28';
  const pad = 0.14 * s;
  ctx.fillRect(A.x - pad, A.y - pad, (B.x - A.x) + pad * 2, (D.y - A.y) + pad * 2);
  ctx.globalAlpha = 0.95;
  quad(A, B, C, D);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < 3; i++) {
    const y = p.h * (0.82 - i * 0.11);
    const a = sxy(x0 + p.w * 0.12, y, p.z), b = sxy(x1 - p.w * (0.25 + i * 0.12), y, p.z);
    if (a && b) ctx.fillRect(a.x, a.y, Math.max(2, b.x - a.x), Math.max(1, 0.06 * s));
  }
}

function drawDune(p) {
  const bx = roadCenter(p.z) + p.x;
  const base = sxy(bx, 0, p.z), top = sxy(bx, p.h, p.z);
  if (!base || !top) return;
  const s = cam.F / (p.z - cam.z);
  ctx.fillStyle = mix('#6b4f34', env().fog, clamp((p.z - cam.z) / 200, 0, 0.6));
  ctx.beginPath();
  ctx.moveTo(base.x - p.w * s * 0.5, base.y);
  ctx.quadraticCurveTo(base.x - p.w * s * 0.1, top.y, base.x + p.w * s * 0.15, top.y + 0.1 * s);
  ctx.quadraticCurveTo(base.x + p.w * s * 0.4, base.y - 0.1 * s, base.x + p.w * s * 0.5, base.y);
  ctx.closePath(); ctx.fill();
}

function drawRock(p) {
  const bx = roadCenter(p.z) + p.x;
  const base = sxy(bx, 0, p.z);
  if (!base) return;
  const s = cam.F / (p.z - cam.z);
  ctx.fillStyle = '#4b3d33';
  ctx.beginPath();
  ctx.moveTo(base.x - p.w * s * 0.5, base.y);
  ctx.lineTo(base.x - p.w * s * 0.32, base.y - p.h * s * 0.85);
  ctx.lineTo(base.x + p.w * s * 0.05, base.y - p.h * s);
  ctx.lineTo(base.x + p.w * s * 0.42, base.y - p.h * s * 0.55);
  ctx.lineTo(base.x + p.w * s * 0.5, base.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.07)';
  ctx.beginPath();
  ctx.moveTo(base.x - p.w * s * 0.32, base.y - p.h * s * 0.85);
  ctx.lineTo(base.x + p.w * s * 0.05, base.y - p.h * s);
  ctx.lineTo(base.x + p.w * s * 0.05, base.y - p.h * s * 0.4);
  ctx.closePath(); ctx.fill();
}

function drawCactus(p) {
  const bx = roadCenter(p.z) + p.x;
  const base = sxy(bx, 0, p.z);
  if (!base) return;
  const s = cam.F / (p.z - cam.z);
  ctx.strokeStyle = '#37582f';
  ctx.lineWidth = Math.max(2, 0.34 * s);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - p.h * s); ctx.stroke();
  ctx.lineWidth = Math.max(1.5, 0.2 * s);
  ctx.beginPath();
  ctx.moveTo(base.x, base.y - p.h * s * 0.55);
  ctx.lineTo(base.x - 0.45 * s, base.y - p.h * s * 0.62);
  ctx.lineTo(base.x - 0.45 * s, base.y - p.h * s * 0.85);
  ctx.moveTo(base.x, base.y - p.h * s * 0.68);
  ctx.lineTo(base.x + 0.4 * s, base.y - p.h * s * 0.75);
  ctx.lineTo(base.x + 0.4 * s, base.y - p.h * s * 0.92);
  ctx.stroke();
}

function drawProp(p) {
  if (p.z < cam.z + 1.2) return;
  const fog = clamp((p.z - cam.z - 70) / 120, 0, 0.92);
  ctx.globalAlpha = 1 - fog * 0.85;
  switch (p.kind) {
    case 'bldg': drawBuilding(p); break;
    case 'palm': drawPalm(p); break;
    case 'lamp': drawLamp(p); break;
    case 'stall': drawStall(p); break;
    case 'sign': drawSign(p); break;
    case 'dune': drawDune(p); break;
    case 'rock': drawRock(p); break;
    case 'cactus': case 'deadpalm': drawCactus(p); break;
    case 'tent': drawDune(p); break;
    case 'bench': case 'railing': case 'cratepile': drawBuilding(p); break;
    default: drawBuilding(p);
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- state
const S = { menu: 'menu', play: 'play', pause: 'pause', over: 'over', up: 'levelup' };
let state = S.menu;

const LEVELS = [
  { env: 'street', goal: 380, speedMax: 15.5, enemies: 0.14 },
  { env: 'souq', goal: 480, speedMax: 17.0, enemies: 0.22 },
  { env: 'corniche', goal: 560, speedMax: 18.5, enemies: 0.3 },
  { env: 'desert', goal: 640, speedMax: 20.0, enemies: 0.36 }
];
function levelCfg(n) {
  const base = LEVELS[(n - 1) % LEVELS.length];
  const cyc = Math.floor((n - 1) / LEVELS.length);
  return { env: base.env, goal: base.goal + cyc * 90, speedMax: Math.min(SPEED_MAX, base.speedMax + cyc * 1.1), enemies: Math.min(0.62, base.enemies + cyc * 0.05) };
}

const game = {
  t: 0, z: 0, speed: SPEED0, px: 0, tx: 0, vx: 0, y: 0, vy: 0, onGround: true, jumps: 0,
  coins: 0, gems: 0, score: 0, lives: 3, maxHearts: 3, level: 1, cfg: levelCfg(1),
  levelStart: 0, goalDist: 380, hits: 0, stars: 0,
  obstacles: [], pickups: [], enemies: [], props: [], parts: [], pops: [],
  nextObst: 60, nextPick: 40, runPhase: 0, invuln: 0, shake: 0, shield: 0, magnet: 0, boostT: 0,
  env: 'street', best: +(localStorage.getItem('zizoRunBest') || 0),
  bestLevel: +(localStorage.getItem('zizoRunLevel') || 1), newBest: false, dead: false,
  armor: 0, menuScroll: 0, speedT: 0, airT: 0, landT: 0
};

function setEnvKey(k) {
  if (!ENVS[k]) k = 'street';
  if (game.env === k) return;
  game.env = k;
  skyCache = null;
  Music.setEnv(ENVS[k].music);
}

function resetRun() {
  game.t = 0; game.z = 0; game.speed = SPEED0; game.speedT = 0;
  game.px = 0; game.tx = 0; game.vx = 0; game.y = 0; game.vy = 0; game.onGround = true; game.jumps = 0;
  game.coins = 0; game.gems = 0; game.score = 0; game.lives = 3; game.hits = 0; game.stars = 0;
  game.obstacles = []; game.pickups = []; game.enemies = []; game.props = []; game.parts = []; game.pops = [];
  game.nextObst = 55; game.nextPick = 30; game.runPhase = 0; game.invuln = 0; game.shake = 0;
  game.shield = 0; game.magnet = 0; game.boostT = 0; game.newBest = false; game.dead = false;
  game.level = 1; game.cfg = levelCfg(1); game.goalDist = game.cfg.goal; game.levelStart = 0;
  game.maxHearts = 3 + (wallet.hearts || 0); game.lives = game.maxHearts;
  game.armor = veh().armor;
  applyPerks();
  setEnvKey(game.cfg.env);
  propsNextZ = game.z;
  cam.z = game.z - CAM_BACK; cam.x = 0; cam.y = CAM_H; cam.F = F0; cam.roll = 0;
  ensureProps();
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

// ---------------------------------------------------------------- track things
const OBST = {
  crate: { w: 1.0, h: 1.0, d: 1.0, kind: 'box', col: '#b07a3a', col2: '#7d5222', top: '#c9924a' },
  barrier: { w: 1.9, h: 0.85, d: 0.4, kind: 'box', col: '#e3ddd0', col2: '#a8432f', top: '#f0ece2' },
  cone: { w: 0.55, h: 0.75, d: 0.55, kind: 'cone', col: '#e8622a', col2: '#f5f0e6' },
  bin: { w: 0.72, h: 1.05, d: 0.72, kind: 'box', col: '#3d4a52', col2: '#26303a', top: '#4a5a64' },
  sack: { w: 1.05, h: 0.75, d: 0.85, kind: 'blob', col: '#a98b5e' },
  basket: { w: 0.95, h: 0.8, d: 0.9, kind: 'blob', col: '#c79a58' },
  jar: { w: 0.62, h: 1.0, d: 0.62, kind: 'blob', col: '#b5703c' },
  stack: { w: 1.05, h: 1.25, d: 1.0, kind: 'box', col: '#9a6b3a', col2: '#6f4a22', top: '#ab7c46' },
  roll: { w: 1.0, h: 0.9, d: 0.9, kind: 'blob', col: '#8d6a44' },
  netpile: { w: 1.25, h: 0.6, d: 0.9, kind: 'blob', col: '#3f6b5a' },
  bench: { w: 1.7, h: 0.9, d: 0.6, kind: 'box', col: '#6b4a30', col2: '#4a3220', top: '#7d5838' },
  bollard: { w: 0.38, h: 1.0, d: 0.38, kind: 'box', col: '#2f3a44', col2: '#1c242a', top: '#3c4854' },
  icebox: { w: 0.95, h: 0.9, d: 0.7, kind: 'box', col: '#d8dde2', col2: '#9aa4ac', top: '#e6eaee' },
  railing: { w: 1.8, h: 0.95, d: 0.22, kind: 'box', col: '#8f9aa4', col2: '#5f6a74', top: '#a2adb6' },
  dune: { w: 2.2, h: 0.55, d: 1.6, kind: 'blob', col: '#8a6a44' },
  rock: { w: 1.15, h: 0.85, d: 1.0, kind: 'blob', col: '#5c4a3c' },
  cactus: { w: 0.62, h: 1.5, d: 0.62, kind: 'blob', col: '#3f6b3a' },
  deadpalm: { w: 0.5, h: 1.6, d: 0.5, kind: 'blob', col: '#5a4632' },
  thorn: { w: 0.95, h: 0.62, d: 0.8, kind: 'blob', col: '#6b5a3a' }
};

const ENEMY = {
  cat: { w: 0.8, h: 0.55, spd: 3.4, air: false, col: '#c98a3c' },
  scorpion: { w: 0.7, h: 0.42, spd: 2.6, air: false, col: '#7a5a2a' },
  pigeon: { w: 0.55, h: 0.4, spd: 1.4, air: true, col: '#9aa4b2' },
  gull: { w: 0.75, h: 0.45, spd: 2.0, air: true, col: '#e2e8ee' },
  vulture: { w: 0.9, h: 0.5, spd: 2.4, air: true, col: '#4a3a30' }
};

function laneX(i) { return LANES[i]; }

function addObstacle(z, lane, kind) {
  const d = OBST[kind] || OBST.crate;
  game.obstacles.push({ z: z, x: laneX(lane), lane: lane, kind: kind, w: d.w, h: d.h, d: d.d, hit: false, phase: Math.random() * 6.28 });
}
function addCoin(z, x, y) { game.pickups.push({ z: z, x: x, y: y === undefined ? 1.0 : y, kind: 'coin', taken: false, phase: Math.random() * 6.28 }); }
function addPickup(z, x, y, kind) { game.pickups.push({ z: z, x: x, y: y, kind: kind, taken: false, phase: Math.random() * 6.28 }); }
function addEnemy(z, kind) {
  const d = ENEMY[kind] || ENEMY.cat;
  const lane = Math.floor(Math.random() * 3) - 1;
  game.enemies.push({ z: z, x: laneX(lane + 1), kind: kind, w: d.w, h: d.h, y: d.air ? 1.5 + Math.random() * 0.9 : 0, vx: (Math.random() < 0.5 ? -1 : 1) * d.spd, dead: false, phase: Math.random() * 6.28, air: d.air });
}

function spawnObstacles() {
  const cfg = game.cfg;
  while (game.nextObst < game.z + VIEW_AHEAD) {
    const z = game.nextObst;
    const list = env().obst;
    const pick = () => list[Math.floor(Math.random() * list.length)];
    const r = Math.random();
    if (r < cfg.enemies) {
      addEnemy(z, Math.random() < 0.6 ? env().groundEnemy : env().airEnemy);
    } else if (r < 0.46) {
      addObstacle(z, Math.floor(Math.random() * 3), pick());
    } else if (r < 0.62) {
      const a = Math.floor(Math.random() * 3);
      addObstacle(z, a, pick());
      addObstacle(z + 0.9, a, pick());
    } else if (r < 0.78) {
      const a = Math.floor(Math.random() * 3);
      let b = (a + 1 + Math.floor(Math.random() * 2)) % 3;
      addObstacle(z, a, pick());
      addObstacle(z + 0.5, b, pick());
    } else if (r < 0.88) {
      for (let i = 0; i < 3; i++) if (i !== 1) addObstacle(z, i, pick());
    } else {
      const a = Math.floor(Math.random() * 3);
      addObstacle(z, a, pick());
      addObstacle(z + 14, (a + 2) % 3, pick());
    }
    game.nextObst = z + Math.max(13, game.speed * rnd(0.85, 1.5));
  }
}


