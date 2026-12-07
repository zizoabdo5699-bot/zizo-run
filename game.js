/* زيزو — اقفز واجمع | endless runner, phone-first */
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
const SPEED_MAX = 1000;
const SPEED_ACC = 15;         // units/s per second
const COIN_R = 21;

const CELL_W = 392, CELL_H = 597, CELLS = 7;
const RUN_FRAMES = 6;
const SPRITE = [];
for (let i = 0; i < CELLS; i++) SPRITE.push([i * CELL_W, 0, CELL_W, CELL_H]);
const RUN_SCALE = CHAR_H / 589;

// ---------------------------------------------------------------- dom
const cv = document.getElementById('game');
const ctx = cv.getContext('2d', { alpha: false });
const $ = (id) => document.getElementById(id);
const hud = $('hud'), elScore = $('score'), elCoins = $('coinCount'), elHearts = $('hearts');
const menuEl = $('menu'), pauseEl = $('pause'), overEl = $('over');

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
  if (typeof clearPaints === 'function') clearPaints();
  buildLayers();
}
window.addEventListener('resize', () => { resize(); }, { passive: true });
window.addEventListener('orientationchange', () => setTimeout(resize, 120), { passive: true });

// ---------------------------------------------------------------- cached paints
const P = {};
function clearPaints() { for (const k in P) delete P[k]; }
function skyGrad() {
  if (!P.sky) {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND + 40);
    g.addColorStop(0, '#04081c');
    g.addColorStop(0.35, '#0b1338');
    g.addColorStop(0.62, '#2a2350');
    g.addColorStop(0.82, '#7c3a3f');
    g.addColorStop(1, '#d4703a');
    P.sky = g;
  }
  return P.sky;
}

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

// ---------------------------------------------------------------- audio
const AudioKit = (() => {
  let ac = null, muted = localStorage.getItem('zizoRunMuted') === '1';
  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ac = new AC();
    }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (muted) return;
    const a = ensure(); if (!a) return;
    const t0 = a.currentTime + (delay || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.14, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(dur, vol) {
    if (muted) return;
    const a = ensure(); if (!a) return;
    const n = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
    const s = a.createBufferSource(), g = a.createGain();
    s.buffer = buf; g.gain.value = vol || 0.2;
    const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    s.connect(f).connect(g).connect(a.destination); s.start();
  }
  return {
    get muted() { return muted; },
    set muted(v) { muted = v; localStorage.setItem('zizoRunMuted', v ? '1' : '0'); },
    unlock() { ensure(); },
    jump() { tone(420, 0.16, 'triangle', 0.12, 760); },
    jump2() { tone(620, 0.15, 'triangle', 0.11, 980); },
    coin() { tone(1180, 0.07, 'triangle', 0.10, 1560); tone(1560, 0.09, 'triangle', 0.07, 1760, 0.06); },
    hit() { tone(190, 0.22, 'sawtooth', 0.16, 70); noise(0.18, 0.18); },
    over() { tone(520, 0.16, 'triangle', 0.12, 400); tone(390, 0.18, 'triangle', 0.12, 300, 0.15); tone(280, 0.34, 'triangle', 0.12, 160, 0.31); },
    start() { tone(520, 0.1, 'triangle', 0.09, 660); tone(780, 0.14, 'triangle', 0.08, 990, 0.09); }
  };
})();

// ---------------------------------------------------------------- assets
const hero = new Image();
let heroReady = false;
hero.onload = () => { heroReady = true; };
(() => {
  const bin = atob(window.HERO_P1 + window.HERO_P2);
  const buf = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  hero.src = URL.createObjectURL(new Blob([buf], { type: 'image/webp' }));
})();

// ---------------------------------------------------------------- parallax layers
let farCv, midCv, nearCv, TILE = 2200;
function makeTile(w, h, drawFn) {
  const c = document.createElement('canvas');
  const s = 2;
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d');
  g.scale(s, s);
  drawFn(g, w, h);
  return c;
}

// ---------------------------------------------------------------- city layers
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

// ---------------------------------------------------------------- far skyline
function buildFar() {
  farCv = makeTile(TILE, 430, (g, w, h) => {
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
    // depth haze sitting on the far skyline
    const hz = g.createLinearGradient(0, h - 230, 0, h);
    hz.addColorStop(0, 'rgba(70,66,140,0)');
    hz.addColorStop(0.6, 'rgba(86,76,150,.14)');
    hz.addColorStop(1, 'rgba(255,150,90,.22)');
    g.fillStyle = hz;
    g.fillRect(0, h - 230, w, 230);
  });
}

// ---------------------------------------------------------------- mid skyline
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
  // faint floor lines so the facade reads as storeys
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

function buildMid() {
  midCv = makeTile(TILE, 380, (g, w, h) => {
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

// ---------------------------------------------------------------- near street
function buildNear() {
  nearCv = makeTile(TILE, 320, (g, w, h) => {
    const r = mulberry(41);
    // palm trees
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
    // street lamps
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
    // kerb highlight
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.fillRect(0, h - 6, w, 6);
  });
}

function buildLayers() { buildFar(); buildMid(); buildNear(); }

// ---------------------------------------------------------------- state
const S = { menu: 'menu', play: 'play', pause: 'pause', over: 'over' };
let state = S.menu;

const game = {
  t: 0, dist: 0, speed: SPEED0, score: 0, coins: 0, lives: 3,
  y: 0, vy: 0, onGround: true, jumps: 0, coyote: 0, buffer: 0,
  runPhase: 0, squash: 0, invuln: 0, shake: 0, combo: 0,
  obstacles: [], pickups: [], parts: [], pops: [],
  nextSpawn: 900, best: +(localStorage.getItem('zizoRunBest') || 0), newBest: false,
  menuScroll: 0, dead: false
};

function resetRun() {
  game.t = 0; game.dist = 0; game.speed = SPEED0; game.score = 0; game.coins = 0; game.lives = 3;
  game.y = 0; game.vy = 0; game.onGround = true; game.jumps = 0; game.coyote = 0; game.buffer = 0;
  game.runPhase = 0; game.squash = 0; game.invuln = 0; game.shake = 0; game.combo = 0;
  game.obstacles = []; game.pickups = []; game.parts = []; game.pops = [];
  game.nextSpawn = 820; game.newBest = false; game.dead = false;
  renderHearts();
}

// ---------------------------------------------------------------- hearts
const HEART = '<svg viewBox="0 0 24 24"><path fill="#ff5d6c" d="M12 21s-7.5-4.6-9.3-9A5.6 5.6 0 0 1 12 5.6 5.6 5.6 0 0 1 21.3 12C19.5 16.4 12 21 12 21z"/><path fill="rgba(255,255,255,.35)" d="M8.4 8.1a2.6 2.6 0 0 1 2.3-1.2 2.6 2.6 0 0 0-2.6 2.4z"/></svg>';
function renderHearts() {
  elHearts.innerHTML = HEART.repeat(3);
  [...elHearts.children].forEach((el, i) => { if (i >= game.lives) el.classList.add('gone'); });
}

// ---------------------------------------------------------------- spawning
function rnd(a, b) { return a + Math.random() * (b - a); }

function addObstacle(wx, kind) {
  const dims = kind === 'crate' ? [76, 84] : kind === 'barrier' ? [124, 58] : [52, 66];
  game.obstacles.push({ wx, w: dims[0], h: dims[1], kind, hit: false });
}
function addCoin(wx, y) { game.pickups.push({ wx, y, taken: false, phase: Math.random() * 6.28 }); }
function addCoinArc(wx, count, baseY, span) {
  for (let i = 0; i < count; i++) {
    const p = count === 1 ? 0.5 : i / (count - 1);
    addCoin(wx + i * span, baseY - Math.sin(p * Math.PI) * 105);
  }
}

function spawnPattern() {
  const d = Math.min(1, (game.speed - SPEED0) / (SPEED_MAX - SPEED0));
  const r = Math.random();
  const base = game.dist + WW + 140;

  if (r < 0.30) {
    addObstacle(base, 'crate');
    if (Math.random() < 0.55) addCoinArc(base - 30, 4, 132, 42);
    game.nextSpawn = base + game.speed * rnd(0.95, 1.5);
  } else if (r < 0.55) {
    addObstacle(base, 'barrier');
    if (Math.random() < 0.6) addCoinArc(base - 40, 5, 122, 40);
    game.nextSpawn = base + game.speed * rnd(1.0, 1.55);
  } else if (r < 0.72) {
    addObstacle(base, 'cone');
    addObstacle(base + 92, 'cone');
    game.nextSpawn = base + 92 + game.speed * rnd(1.05, 1.6);
  } else if (r < 0.86 && d > 0.15) {
    addObstacle(base, 'crate');
    addObstacle(base + 118, 'crate');
    if (Math.random() < 0.6) addCoinArc(base + 40, 5, 175, 44);
    game.nextSpawn = base + 118 + game.speed * rnd(1.15, 1.7);
  } else {
    // coin run, no obstacle
    const n = 4 + Math.floor(Math.random() * 4);
    const high = Math.random() < 0.5;
    if (high) addCoinArc(base, n, 210, 56);
    else for (let i = 0; i < n; i++) addCoin(base + i * 56, 62);
    game.nextSpawn = base + n * 56 + game.speed * rnd(0.7, 1.15);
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
  game.pops.push({ x, y, txt, age: 0, life: 0.6, col: col || '#ffd98a' });
}

// ---------------------------------------------------------------- input
function jumpPress() {
  if (state === S.menu) { startRun(); return; }
  if (state !== S.play) return;
  game.buffer = 0.14;
}
function jumpRelease() {}

function doJump() {
  const canGround = game.onGround || game.coyote > 0;
  if (canGround) {
    game.vy = -JUMP_V; game.onGround = false; game.coyote = 0; game.jumps = 1;
    game.squash = -0.12; AudioKit.jump();
    puff(charX - 14, GROUND - 4, 5, { col: 'rgba(255,200,150,', up: 90, spread: 70 });
  } else if (game.jumps < 2) {
    game.vy = -JUMP2_V; game.jumps = 2; AudioKit.jump2();
    game.squash = -0.14;
    puff(charX, GROUND - game.y - 40, 7, { col: 'rgba(255,180,120,', up: 130, spread: 120, grav: 120 });
  }
}

// ---------------------------------------------------------------- update
function update(dt) {
  game.t += dt;

  if (state === S.menu) {
    game.menuScroll += dt * 150;
    game.runPhase += dt * 9;
    return;
  }
  if (state !== S.play) return;

  // speed ramp
  game.speed = Math.min(SPEED_MAX, game.speed + SPEED_ACC * dt);
  const v = game.speed;
  game.dist += v * dt;

  // vertical physics
  if (!game.onGround) {
    game.vy += GRAV * dt;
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

  game.squash *= Math.pow(0.0015, dt);
  game.invuln = Math.max(0, game.invuln - dt);
  game.shake *= Math.pow(0.002, dt);

  // dust while running
  if (game.onGround && Math.random() < dt * 26) {
    puff(charX - 18, GROUND - 3, 1, { col: 'rgba(220,200,180,', up: 45, spread: 45, size: 0.75, grav: 60 });
  }

  // spawn
  while (game.nextSpawn < game.dist + WW + 220) spawnPattern();

  // obstacles
  const cTop = GROUND - game.y - CHAR_H * 0.93;
  const cBot = GROUND - game.y - 6;
  const cL = charX - 40, cR = charX + 40;
  for (let i = game.obstacles.length - 1; i >= 0; i--) {
    const o = game.obstacles[i];
    const sx = charX + (o.wx - game.dist);
    if (sx < -260) { game.obstacles.splice(i, 1); continue; }
    if (o.hit) continue;
    const oL = sx - o.w / 2 + 7, oR = sx + o.w / 2 - 7;
    const oT = GROUND - o.h, oB = GROUND;
    if (cR > oL && cL < oR && cBot > oT && cTop < oB && game.invuln <= 0) {
      o.hit = true;
      game.lives--;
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

  // pickups
  for (let i = game.pickups.length - 1; i >= 0; i--) {
    const p = game.pickups[i];
    const sx = charX + (p.wx - game.dist);
    if (sx < -120) { game.pickups.splice(i, 1); continue; }
    p.phase += dt * 5;
    const py = GROUND - p.y;
    const px = sx, pyy = py;
    const dx = px - charX, dy = pyy - (GROUND - game.y - CHAR_H * 0.52);
    if (!p.taken && dx * dx + dy * dy < (COIN_R + 46) * (COIN_R + 46)) {
      p.taken = true;
      game.coins++;
      game.score = Math.floor(game.dist / 10) + game.coins * 10;
      AudioKit.coin();
      puff(px, pyy, 5, { col: 'rgba(255,215,130,', up: 140, spread: 110, size: 0.9, grav: 80 });
      popText(px + 6, pyy - 34, '+10');
      game.pickups.splice(i, 1);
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

  game.score = Math.floor(game.dist / 10) + game.coins * 10;
  const sc = String(game.score);
  if (elScore.textContent !== sc) elScore.textContent = sc;
  const cc = String(game.coins);
  if (elCoins.textContent !== cc) elCoins.textContent = cc;
}

// ---------------------------------------------------------------- render
const moonCv = (() => {
  const c = document.createElement('canvas');
  c.width = 200; c.height = 200;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(240,246,255,.97)';
  g.beginPath(); g.arc(100, 100, 84, 0, 7); g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.arc(136, 76, 76, 0, 7); g.fill();
  return c;
})();

const stars = (() => {
  const r = mulberry(99), a = [];
  for (let i = 0; i < 70; i++) a.push({ x: r(), y: r() * 0.55, s: 0.6 + r() * 1.6, p: r() * 6.28 });
  return a;
})();

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawSky() {
  ctx.fillStyle = skyGrad();
  ctx.fillRect(-40, -40, WW + 80, GROUND + 60);

  // sun glow at the horizon
  const sx = WW * 0.68, sy = GROUND - 26;
  if (!P.sun) {
    const rg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 300);
    rg.addColorStop(0, 'rgba(255,196,120,.95)');
    rg.addColorStop(0.16, 'rgba(255,150,70,.55)');
    rg.addColorStop(0.55, 'rgba(255,110,60,.16)');
    rg.addColorStop(1, 'rgba(255,110,60,0)');
    const core = ctx.createRadialGradient(sx, sy, 2, sx, sy, 96);
    core.addColorStop(0, 'rgba(255,240,205,.98)');
    core.addColorStop(0.45, 'rgba(255,210,150,.55)');
    core.addColorStop(1, 'rgba(255,190,130,0)');
    P.sun = [rg, core];
  }
  ctx.fillStyle = P.sun[0];
  ctx.beginPath(); ctx.arc(sx, sy, 300, 0, 7); ctx.fill();
  ctx.fillStyle = P.sun[1];
  ctx.beginPath(); ctx.arc(sx, sy, 96, 0, 7); ctx.fill();

  // moon
  const mx = WW * 0.52, my = 118;
  ctx.save();
  ctx.shadowColor = 'rgba(190,210,255,.45)'; ctx.shadowBlur = 26;
  ctx.drawImage(moonCv, mx - 46, my - 46, 92, 92);
  ctx.restore();

  // stars
  for (const s of stars) {
    const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(game.t * 1.7 + s.p));
    ctx.fillStyle = 'rgba(255,255,255,' + a * 0.8 + ')';
    ctx.fillRect(s.x * WW, s.y * GROUND, s.s, s.s);
  }

  // embers
  for (let i = 0; i < 26; i++) {
    const sp = 0.25 + (i % 7) * 0.06;
    const x = ((i * 137.7 + game.t * 22 * sp + game.dist * 0.06) % (WW + 80)) - 40;
    const y = GROUND - ((game.t * 26 * sp + i * 61) % (GROUND * 0.92));
    const a = 0.25 + 0.4 * (0.5 + 0.5 * Math.sin(game.t * 2 + i));
    ctx.fillStyle = 'rgba(255,178,96,' + a + ')';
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

function drawGround() {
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

  // warm horizon reflection on the tarmac
  ctx.fillStyle = P.ground[1];
  ctx.fillRect(-40, GROUND, WW + 80, 110);

  // sidewalk band + kerb line
  ctx.fillStyle = P.ground[2];
  ctx.fillRect(-40, GROUND, WW + 80, 44);
  ctx.fillStyle = 'rgba(255,215,170,.55)';
  ctx.fillRect(-40, GROUND - 3, WW + 80, 3);

  // lane dashes
  const seg = 96, gap = 78, total = seg + gap;
  const off = game.dist % total;
  ctx.fillStyle = 'rgba(255,235,205,.16)';
  for (let x = -off - total; x < WW + total; x += total) {
    roundRect(ctx, x, GROUND + 88, seg, 9, 4.5);
    ctx.fill();
  }
  // paving joints on the sidewalk
  ctx.fillStyle = 'rgba(255,235,205,.05)';
  const pw = 64, poff = (game.dist * 0.66) % pw;
  for (let x = -poff - pw; x < WW + pw; x += pw) ctx.fillRect(x, GROUND + 2, 1.5, 40);
  ctx.fillRect(-40, GROUND + 42, WW + 80, 1.5);

  // faint reflections of the lamps
  ctx.fillStyle = 'rgba(255,170,90,.05)';
  for (let x = -((game.dist * 0.62) % 430) + 70; x < WW + 200; x += 430) {
    ctx.beginPath(); ctx.ellipse(x, GROUND + 60, 46, 16, 0, 0, 7); ctx.fill();
  }

  // puddles catching the horizon glow
  for (let i = 0; i < 3; i++) {
    const px = ((i * 331 + 150 - game.dist * 0.45) % (WW + 420) + (WW + 420)) % (WW + 420) - 210;
    ctx.fillStyle = 'rgba(255,168,108,' + (0.05 + i * 0.012) + ')';
    ctx.beginPath(); ctx.ellipse(px, GROUND + 64 + i * 16, 56 - i * 9, 11 - i * 2, 0, 0, 7); ctx.fill();
  }
}

const coinCv = (() => {
  const S = 160, c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2, cy = S / 2, R = S * 0.24;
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

function drawCoin(c) {
  const x = charX + (c.wx - game.dist);
  const y = GROUND - c.y + Math.sin(game.t * 3 + c.phase) * 5;
  const k = 0.3 + 0.7 * Math.abs(Math.cos(c.phase));
  const d = COIN_R * 4.6;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(Math.max(0.46, k), 1);
  ctx.drawImage(coinCv, -d / 2, -d / 2, d, d);
  ctx.restore();
}

function drawObstacle(o) {
  const x = charX + (o.wx - game.dist);
  const y = GROUND - o.h;
  if (o.kind === 'crate') {
    const g = ctx.createLinearGradient(x - o.w / 2, y, x + o.w / 2, y + o.h);
    g.addColorStop(0, '#a86c33'); g.addColorStop(0.5, '#7d4a20'); g.addColorStop(1, '#5a3315');
    ctx.fillStyle = g;
    roundRect(ctx, x - o.w / 2, y, o.w, o.h, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(40,20,6,.6)'; ctx.lineWidth = 3;
    roundRect(ctx, x - o.w / 2, y, o.w, o.h, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,200,140,.28)'; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x - o.w / 2 + 6, y + o.h * 0.34); ctx.lineTo(x + o.w / 2 - 6, y + o.h * 0.34);
    ctx.moveTo(x - o.w / 2 + 6, y + o.h * 0.68); ctx.lineTo(x + o.w / 2 - 6, y + o.h * 0.68);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,120,.22)';
    ctx.fillRect(x - o.w / 2 + 3, y + 3, 5, o.h - 6);
  } else if (o.kind === 'barrier') {
    const legW = 9;
    ctx.fillStyle = '#2a3350';
    ctx.fillRect(x - o.w / 2 + 10, y + 14, legW, o.h - 14);
    ctx.fillRect(x + o.w / 2 - 19, y + 14, legW, o.h - 14);
    const barY = y + 6, barH = 26;
    ctx.save();
    roundRect(ctx, x - o.w / 2, barY, o.w, barH, 5); ctx.clip();
    ctx.fillStyle = '#f4f6fb'; ctx.fillRect(x - o.w / 2, barY, o.w, barH);
    ctx.fillStyle = '#f2641d';
    for (let i = -2; i < 8; i++) {
      ctx.save();
      ctx.translate(x - o.w / 2 + i * 30, barY);
      ctx.rotate(-0.5);
      ctx.fillRect(0, -10, 16, 60);
      ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2.5;
    roundRect(ctx, x - o.w / 2, barY, o.w, barH, 5); ctx.stroke();
  } else {
    // cone
    const w = o.w, h = o.h;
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
    roundRect(ctx, x - w * 0.62, y + h - 10, w * 1.24, 10, 3); ctx.fill();
  }
}

function drawHero() {
  if (!heroReady) return;
  const feetY = GROUND - game.y;
  const fi = game.onGround ? (Math.floor(game.runPhase) % RUN_FRAMES) : RUN_FRAMES;
  const rect = SPRITE[fi];

  // shadow
  const sh = Math.max(0.1, 1 - game.y / 560);
  ctx.fillStyle = 'rgba(0,0,0,' + 0.5 * sh + ')';
  ctx.beginPath();
  ctx.ellipse(charX + 2, GROUND + 3, 54 * sh + 10, 11 * sh + 3, 0, 0, 7);
  ctx.fill();

  const sx = rect[0], sy = rect[1], sw = rect[2], sh2 = rect[3];
  const w = sw * RUN_SCALE, h = sh2 * RUN_SCALE;
  const bob = game.onGround ? Math.sin(game.runPhase * 2.094) * 2.2 : 0;

  ctx.save();
  if (game.invuln > 0 && Math.floor(game.t * 22) % 2 === 0) ctx.globalAlpha = 0.42;
  ctx.translate(charX, feetY + bob);
  const sq = game.squash;
  ctx.scale(1 + sq * 0.5, 1 - sq);
  if (!game.onGround) ctx.rotate(Math.max(-0.1, Math.min(0.14, game.vy / 9500)));
  ctx.drawImage(hero, sx, sy, sw, sh2, -w / 2, -h, w, h);
  ctx.restore();
}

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
    ctx.fillStyle = '#fff6d8';
    ctx.font = '700 24px Almarai, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(180,90,10,.95)'; ctx.shadowBlur = 10;
    ctx.fillText(p.txt, p.x, p.y);
    ctx.restore();
  }
}

function render() {
  const sh = game.shake;
  const ox = sh ? (Math.random() - 0.5) * sh : 0;
  const oy = sh ? (Math.random() - 0.5) * sh : 0;
  ctx.setTransform(SCALE * DPR, 0, 0, SCALE * DPR, ox * SCALE * DPR, oy * SCALE * DPR);

  drawSky();

  const scroll = state === S.menu ? game.menuScroll : game.dist;
  tileDraw(farCv, (scroll * 0.10) % TILE, GROUND - 18, 1);

  // atmospheric band between the distant skyline and the near blocks
  if (!P.haze2) {
    const hz2 = ctx.createLinearGradient(0, GROUND - 320, 0, GROUND - 20);
    hz2.addColorStop(0, 'rgba(96,84,158,0)');
    hz2.addColorStop(0.55, 'rgba(96,84,158,.15)');
    hz2.addColorStop(1, 'rgba(255,140,90,.13)');
    P.haze2 = hz2;
  }
  ctx.fillStyle = P.haze2;
  ctx.fillRect(-40, GROUND - 320, WW + 80, 300);

  tileDraw(midCv, (scroll * 0.28) % TILE, GROUND + 2, 1);

  if (!P.haze) {
    const haze = ctx.createLinearGradient(0, GROUND - 170, 0, GROUND + 10);
    haze.addColorStop(0, 'rgba(255,130,70,0)');
    haze.addColorStop(1, 'rgba(255,140,80,.16)');
    P.haze = haze;
  }
  ctx.fillStyle = P.haze;
  ctx.fillRect(-40, GROUND - 170, WW + 80, 180);

  drawGround();
  tileDraw(nearCv, (scroll * 0.66) % TILE, GROUND + 6, 1);

  // coins behind the hero, obstacles in front of the background
  for (const c of game.pickups) drawCoin(c);
  for (const o of game.obstacles) drawObstacle(o);
  drawHero();
  drawParts();

  // speed streaks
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

  // vignette
  if (!P.vig) {
    const vg = ctx.createRadialGradient(WW / 2, VH * 0.45, VH * 0.28, WW / 2, VH * 0.5, VH * 0.86);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.5)');
    P.vig = vg;
  }
  ctx.fillStyle = P.vig;
  ctx.fillRect(-40, -40, WW + 80, VH + 80);
}

// ---------------------------------------------------------------- screens
function show(el, on) { el.classList.toggle('on', on); }

function startRun() {
  AudioKit.unlock();
  resetRun();
  state = S.play;
  show(menuEl, false); show(pauseEl, false); show(overEl, false);
  hud.classList.add('on');
  AudioKit.start();
  elScore.textContent = '0'; elCoins.textContent = '0';
  try { history.pushState({ zr: 'play' }, ''); } catch (e) {}
}

function pauseGame() {
  if (state !== S.play) return;
  state = S.pause;
  show(pauseEl, true);
}
function resumeGame() {
  if (state !== S.pause) return;
  state = S.play;
  show(pauseEl, false);
  last = performance.now();
}
function endRun() {
  state = S.over;
  game.dead = true;
  game.newBest = game.score > game.best;
  if (game.newBest) { game.best = game.score; localStorage.setItem('zizoRunBest', String(game.best)); }
  $('finalScore').textContent = String(game.score);
  $('finalCoins').textContent = String(game.coins);
  $('finalBest').textContent = String(game.best);
  $('newBest').style.display = game.newBest ? 'block' : 'none';
  hud.classList.remove('on');
  show(overEl, true);
  AudioKit.over();
  if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
}
function goHome() {
  state = S.menu;
  game.menuScroll = 0;
  show(pauseEl, false); show(overEl, false); show(menuEl, true);
  hud.classList.remove('on');
  $('menuBest').textContent = String(game.best);
  game.obstacles = []; game.pickups = []; game.parts = []; game.pops = [];
  game.y = 0; game.vy = 0; game.onGround = true;
}

// ---------------------------------------------------------------- input
let last = performance.now();
let pointerHeld = false;

function isUI(t) {
  return !!(t && t.closest && t.closest('button'));
}

document.addEventListener('pointerdown', (e) => {
  if (isUI(e.target)) return;
  if (state === S.menu) { startRun(); return; }
  if (state === S.over) return;
  if (state === S.pause) return;
  pointerHeld = true;
  jumpPress();
}, { passive: true });

document.addEventListener('pointerup', () => { pointerHeld = false; jumpRelease(); }, { passive: true });
document.addEventListener('pointercancel', () => { pointerHeld = false; }, { passive: true });

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    if (state === S.menu) startRun();
    else if (state === S.play) jumpPress();
    else if (state === S.pause) resumeGame();
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === S.play) pauseGame();
    else if (state === S.pause) resumeGame();
  }
});

$('playBtn').addEventListener('click', startRun);
$('againBtn').addEventListener('click', startRun);
$('resumeBtn').addEventListener('click', resumeGame);
$('restartBtn').addEventListener('click', startRun);
$('homeBtn').addEventListener('click', goHome);
$('overHomeBtn').addEventListener('click', goHome);
$('pauseBtn').addEventListener('click', pauseGame);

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
paintSound();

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
let acc = 0;
const STEP = 1 / 60;

function frame(now) {
  const dtReal = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dtReal;
  let guard = 0;
  while (acc >= STEP && guard < 5) { update(STEP); acc -= STEP; guard++; }
  if (guard >= 5) acc = 0;
  render();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
function boot() {
  resize();
  $('menuBest').textContent = String(game.best);
  renderHearts();
  try { document.fonts.load('700 22px Almarai'); document.fonts.load('400 17px Almarai'); } catch (e) {}
  requestAnimationFrame((t) => { last = t; frame(t); });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
  // expose for debugging / capture
  window.__zr = { game, startRun, state: () => state, pauseGame, resumeGame };
}

if (document.readyState === 'complete' || document.readyState === 'interactive') boot();
else document.addEventListener('DOMContentLoaded', boot);
})();
