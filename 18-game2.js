'use strict';
function spawnPickups() {
  while (game.nextPick < game.z + VIEW_AHEAD) {
    const z = game.nextPick;
    const lane = Math.floor(Math.random() * 3);
    const x = laneX(lane);
    const r = Math.random();
    if (r < 0.55) {
      const n = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) addCoin(z + i * 2.4, x, 1.0);
    } else if (r < 0.7) {
      // coin arc over a jump
      const n = 5;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        addCoin(z + i * 2.2, x, 1.0 + Math.sin(t * Math.PI) * 1.15);
      }
    } else if (r < 0.85) {
      addPickup(z, x, 1.1, 'gem');
      for (let i = 0; i < 3; i++) addCoin(z - 5 - i * 2.2, x, 1.0);
    } else {
      const k = ['heart', 'shield', 'magnet'][Math.floor(Math.random() * 3)];
      addPickup(z, x, 1.15, k);
    }
    game.nextPick = z + rnd(22, 44);
  }
}

// ---------------------------------------------------------------- particles
function puff(x, y, z, n, opt) {
  opt = opt || {};
  for (let i = 0; i < n; i++) {
    game.parts.push({
      x: x + rnd(-0.25, 0.25), y: y + rnd(0, 0.25), z: z + rnd(-0.3, 0.3),
      vx: rnd(-1.2, 1.2) + (opt.push || 0), vy: rnd(0.4, 2.2), vz: rnd(-1.5, -0.2),
      life: rnd(0.3, 0.7), age: 0, size: rnd(0.06, 0.18) * (opt.size || 1),
      col: opt.col || '220,210,190', grav: opt.grav === undefined ? 3.2 : opt.grav
    });
  }
}

// ---------------------------------------------------------------- input state
const input = { left: false, right: false, drag: false, dragX: 0, dragStartPx: 0, tx0: 0, jumpHold: 0 };
let autoPlay = false;

function jumpPress() {
  if (state === S.menu) { startRun(); return; }
  if (state !== S.play) return;
  doJump();
}
function doJump() {
  const VV = veh();
  const pw = (1 + 0.07 * (wallet.jump || 0) + (game.boostT > 0 ? 0.2 : 0)) * VV.jump;
  if (game.onGround) {
    game.vy = JUMP_V * pw; game.onGround = false; game.jumps = 1; game.airT = 0;
    AudioKit.jump();
    puff(game.px, 0.05, game.z, 6, { col: '235,225,205' });
  } else if (game.jumps < 2 && VV.dbl) {
    game.vy = JUMP2_V * pw; game.jumps = 2;
    AudioKit.jump2();
    puff(game.px, game.y, game.z, 8, { col: '255,200,150', grav: 1.4 });
  }
}

// ---------------------------------------------------------------- update
function updateParts(dt) {
  for (let i = game.parts.length - 1; i >= 0; i--) {
    const p = game.parts[i];
    p.age += dt;
    if (p.age > p.life) { game.parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= p.grav * dt;
    if (p.y < 0) { p.y = 0; p.vy = 0; p.vx *= 0.9; }
  }
}

function hitObstacle(o) {
  o.hit = true;
  if (game.invuln > 0) return;
  if (game.shield > 0) {
    game.shield = 0;
    game.invuln = 0.8;
    AudioKit.power();
    puff(o.x, o.h * 0.6, o.z, 12, { col: '150,220,255' });
    return;
  }
  if (game.armor > 0) {
    game.armor -= 1; game.invuln = 0.9;
    AudioKit.stomp();
    game.shake = 10;
    puff(o.x, o.h * 0.5, o.z, 14, { col: '255,210,150' });
    return;
  }
  game.lives -= veh().dmg;
  game.invuln = 1.1;
  game.shake = 18;
  game.hits += 1;
  AudioKit.hit();
  puff(o.x, o.h * 0.5, o.z, 16, { col: '255,190,140' });
  renderHearts();
  if (game.lives <= 0) endRun();
}

function update(dt) {
  game.t += dt;
  Music.tick();
  if (state === S.menu) { game.menuScroll += dt * 14; return; }
  if (state !== S.play) { updateParts(dt); if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 60); return; }

  const cfg = game.cfg;
  const VV = veh();
  if (autoPlay) autoDrive();

  // ---- speed
  const boost = game.boostT > 0 ? 4.2 : 0;
  const target = Math.min(SPEED_MAX + 4.2, cfg.speedMax * VV.spd + boost);
  if (game.speed < target) game.speed = Math.min(target, game.speed + SPEED_ACC * dt * 3.2);
  else game.speed = Math.max(target, game.speed - 6 * dt);
  game.speedT = clamp((game.speed - SPEED0) / (SPEED_MAX - SPEED0), 0, 1);
  if (game.boostT > 0) game.boostT = Math.max(0, game.boostT - dt);
  if (game.magnet > 0) game.magnet = Math.max(0, game.magnet - dt);
  if (game.shield > 0) game.shield = Math.max(0, game.shield - dt);
  if (game.invuln > 0) game.invuln = Math.max(0, game.invuln - dt);
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 70);

  // ---- lateral (light spring)
  if (input.left) game.tx -= 11 * dt;
  if (input.right) game.tx += 11 * dt;
  const lim = ROAD_HALF - 0.95;
  game.tx = clamp(game.tx, -lim, lim);
  const k = 175, c = 2 * Math.sqrt(k) * 0.94;
  game.vx += (-(game.px - game.tx) * k - game.vx * c) * dt;
  game.px += game.vx * dt;
  if (game.px > lim) { game.px = lim; game.vx *= -0.2; }
  if (game.px < -lim) { game.px = -lim; game.vx *= -0.2; }

  // ---- jump
  if (!game.onGround) {
    game.airT += dt;
    game.vy -= GRAV * dt;
    game.y += game.vy * dt;
    if (game.y <= 0) {
      game.y = 0; game.vy = 0; game.onGround = true; game.jumps = 0;
      puff(game.px, 0.04, game.z, 5, { col: '230,220,200' });
    }
  }
  // ---- forward
  game.z += game.speed * dt;
  game.score += game.speed * dt * 1.6;
  game.runPhase += dt * (2.2 + game.speed * 0.42);

  // ---- spawn + cull
  ensureProps();
  spawnObstacles();
  spawnPickups();
  if (game.obstacles.length > 40) game.obstacles = game.obstacles.filter((o) => o.z > cam.z - 6);
  if (game.pickups.length > 70) game.pickups = game.pickups.filter((p) => p.z > cam.z - 6 && !p.taken);
  if (game.enemies.length > 30) game.enemies = game.enemies.filter((e) => e.z > cam.z - 6);

  // ---- collisions
  const halfW = veh().w * 0.5;
  for (const o of game.obstacles) {
    if (o.hit) continue;
    if (Math.abs(o.z - game.z) > 0.85 + o.d * 0.5) continue;
    if (Math.abs(o.x - game.px) > o.w * 0.5 + halfW * 0.9) continue;
    if (game.y > o.h - 0.1) continue;
    hitObstacle(o);
  }
  for (const e of game.enemies) {
    if (e.dead) continue;
    e.x += e.vx * dt;
    if (Math.abs(e.x) > ROAD_HALF - 0.6) e.vx *= -1;
    if (Math.abs(e.z - game.z) > 0.9) continue;
    if (Math.abs(e.x - game.px) > e.w * 0.5 + halfW * 0.9) continue;
    if (game.y > e.y + e.h) continue;
    if (!e.air && game.vy < -1 && game.y > e.h * 0.4) {
      e.dead = true; AudioKit.stomp(); game.score += 120;
      puff(e.x, e.y + 0.3, e.z, 10, { col: '255,220,180' });
      continue;
    }
    e.dead = true;
    game.lives -= 1; game.invuln = 1.1; game.shake = 16;
    AudioKit.hit(); renderHearts();
    if (game.lives <= 0) endRun();
  }
  const mag = game.magnet > 0 ? 4.2 : 0;
  for (const p of game.pickups) {
    if (p.taken) continue;
    const dz = p.z - game.z;
    if (mag && dz > -1 && dz < mag) {
      p.x = lerp(p.x, game.px, Math.min(1, dt * 6));
      p.y = lerp(p.y, game.y + 0.9, Math.min(1, dt * 5));
    }
    if (Math.abs(dz) > 1.15) continue;
    if (Math.abs(p.x - game.px) > 1.05 + (mag ? 1.4 : 0)) continue;
    if (Math.abs(p.y - (game.y + 0.9)) > 1.35) continue;
    p.taken = true;
    if (p.kind === 'coin') { game.coins += 1; game.score += 25; AudioKit.coin(); puff(p.x, p.y, p.z, 4, { col: '255,215,120', grav: 1 }); }
    else if (p.kind === 'gem') { game.gems += 1; game.score += 150; AudioKit.gem(); puff(p.x, p.y, p.z, 9, { col: '150,220,255', grav: 1 }); }
    else if (p.kind === 'heart') { game.lives = Math.min(game.maxHearts, game.lives + 1); renderHearts(); AudioKit.heart(); }
    else if (p.kind === 'shield') { game.shield = 14; AudioKit.power(); }
    else if (p.kind === 'magnet') { game.magnet = 16; AudioKit.power(); }
  }
  updateParts(dt);

  // ---- camera
  const camBack = CAM_BACK + 0.85 * game.speedT;
  cam.z = game.z - camBack;
  const camTx = roadCenter(cam.z) + game.px * 0.9;
  cam.x = lerp(cam.x, camTx, Math.min(1, dt * 12));
  cam.y = CAM_H + game.y * 0.2;
  cam.F = F0 * (1 - 0.055 * game.speedT);
  const rollT = clamp(-game.vx * 0.010 - roadSlope(cam.z) * 0.16, -0.05, 0.05);
  cam.roll = lerp(cam.roll, rollT, Math.min(1, dt * 6));

  // ---- hud
  elScore.textContent = String(Math.floor(game.score));
  elCoins.textContent = String(game.coins);
  elGems.textContent = String(game.gems);
  const prog = clamp((game.z - game.levelStart) / game.goalDist, 0, 1);
  elLvlFill.style.width = (prog * 100).toFixed(1) + '%';
  paintPowers();
  if (prog >= 1) completeLevel();
}

// ---------------------------------------------------------------- autopilot (demo + capture)
function autoDrive() {
  const look = game.speed * 1.25 + 8;
  let bestLane = 0, bestScore = -1e9;
  for (let i = 0; i < 3; i++) {
    const lx = laneX(i);
    let sc = 0;
    for (const o of game.obstacles) {
      const dz = o.z - game.z;
      if (dz < -1 || dz > look) continue;
      if (Math.abs(o.x - lx) < o.w * 0.5 + 1.0) sc -= (look - dz) * 1.6;
    }
    for (const e of game.enemies) {
      const dz = e.z - game.z;
      if (dz < -1 || dz > look) continue;
      if (Math.abs(e.x - lx) < e.w * 0.5 + 1.0) sc -= (look - dz) * 1.4;
    }
    for (const p of game.pickups) {
      const dz = p.z - game.z;
      if (dz < 0 || dz > look) continue;
      if (Math.abs(p.x - lx) < 1.3) sc += p.kind === 'coin' ? 1.2 : 6;
    }
    sc -= Math.abs(lx - game.px) * 0.5;
    if (sc > bestScore) { bestScore = sc; bestLane = i; }
  }
  game.tx = laneX(bestLane);
  if (!game.onGround) return;
  const react = game.speed * 0.42 + 1.2;
  for (const o of game.obstacles) {
    const dz = o.z - game.z;
    if (dz > 0 && dz < react && Math.abs(o.x - game.px) < o.w * 0.5 + 0.8) { doJump(); return; }
  }
  for (const e of game.enemies) {
    const dz = e.z - game.z;
    if (!e.air && dz > 0 && dz < react && Math.abs(e.x - game.px) < e.w * 0.5 + 0.8) { doJump(); return; }
  }
}

// ---------------------------------------------------------------- draw: track objects
function box3(cx, y0, y1, z, w, d, cFront, cTop, cSide, sideSign) {
  const x0 = cx - w / 2, x1 = cx + w / 2, zn = z - d / 2, zf = z + d / 2;
  const F1 = sxy(x0, y1, zn), F2 = sxy(x1, y1, zn), F3 = sxy(x1, y0, zn), F4 = sxy(x0, y0, zn);
  if (!F1 || !F2) return;
  const T1 = sxy(x0, y1, zf), T2 = sxy(x1, y1, zf);
  if (cTop && T1 && T2 && cam.y > y1) { ctx.fillStyle = cTop; quad(F1, F2, T2, T1); }
  if (cSide) {
    const S1 = sxy(sideSign > 0 ? x0 : x1, y1, zf), S2 = sxy(sideSign > 0 ? x0 : x1, y0, zf);
    const base = sideSign > 0 ? F4 : F3, top = sideSign > 0 ? F1 : F2;
    if (S1 && S2) { ctx.fillStyle = cSide; quad(top, S1, S2, base); }
  }
  ctx.fillStyle = cFront;
  quad(F1, F2, F3, F4);
  return { F1: F1, F2: F2, F3: F3, F4: F4 };
}

function drawObstacle(o) {
  if (o.z < cam.z + 0.9) return;
  const def = OBST[o.kind] || OBST.crate;
  const cx = roadCenter(o.z) + o.x;
  const s = cam.F / (o.z - cam.z);
  const fog = clamp((o.z - cam.z - 80) / 110, 0, 0.9);
  ctx.globalAlpha = 1 - fog * 0.8;
  if (def.kind === 'box') {
    const side = o.x > 0 ? -1 : 1;
    const f = box3(cx, 0, o.h, o.z, o.w, o.d, def.col, def.top, def.col2, side);
    if (f && o.kind === 'crate') {
      ctx.strokeStyle = 'rgba(70,44,18,.75)';
      ctx.lineWidth = Math.max(1, 0.05 * s);
      ctx.beginPath();
      ctx.moveTo(f.F1.x, f.F1.y); ctx.lineTo(f.F3.x, f.F3.y);
      ctx.moveTo(f.F2.x, f.F2.y); ctx.lineTo(f.F4.x, f.F4.y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,235,200,.28)';
      ctx.beginPath();
      ctx.moveTo(f.F1.x, f.F1.y); ctx.lineTo(f.F2.x, f.F2.y);
      ctx.stroke();
    }
    if (f && o.kind === 'barrier') {
      ctx.fillStyle = 'rgba(200,60,40,.9)';
      for (let i = 0; i < 3; i++) {
        const u0 = 0.1 + i * 0.3, u1 = u0 + 0.15;
        const a = sxy(cx - o.w / 2 + o.w * u0, o.h * 0.9, o.z - o.d / 2);
        const b = sxy(cx - o.w / 2 + o.w * u1, o.h * 0.9, o.z - o.d / 2);
        const c = sxy(cx - o.w / 2 + o.w * u1, o.h * 0.25, o.z - o.d / 2);
        const d2 = sxy(cx - o.w / 2 + o.w * u0, o.h * 0.25, o.z - o.d / 2);
        if (a && b && c && d2) quad(a, b, c, d2);
      }
    }
  } else if (def.kind === 'cone') {
    const base = sxy(cx, 0, o.z), top = sxy(cx, o.h, o.z);
    if (base && top) {
      const hw = o.w * 0.5 * s;
      ctx.fillStyle = def.col;
      ctx.beginPath();
      ctx.moveTo(base.x - hw, base.y); ctx.lineTo(top.x, top.y); ctx.lineTo(base.x + hw, base.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = def.col2;
      ctx.beginPath();
      ctx.moveTo(lerp(base.x - hw, top.x, 0.55), lerp(base.y, top.y, 0.55));
      ctx.lineTo(lerp(base.x + hw, top.x, 0.55), lerp(base.y, top.y, 0.55));
      ctx.lineTo(lerp(base.x + hw, top.x, 0.38), lerp(base.y, top.y, 0.38));
      ctx.lineTo(lerp(base.x - hw, top.x, 0.38), lerp(base.y, top.y, 0.38));
      ctx.closePath(); ctx.fill();
    }
  } else {
    // blob shapes (sacks, jars, rocks, dunes...)
    const base = sxy(cx, 0, o.z);
    if (base) {
      const w = o.w * s, h = o.h * s;
      ctx.fillStyle = def.col;
      ctx.beginPath();
      ctx.ellipse(base.x, base.y - h * 0.5, w * 0.5, h * 0.55, 0, 0, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.10)';
      ctx.beginPath();
      ctx.ellipse(base.x - w * 0.12, base.y - h * 0.62, w * 0.24, h * 0.28, 0, 0, 7);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawPickup(p) {
  if (p.z < cam.z + 0.9 || p.taken) return;
  const cx = roadCenter(p.z) + p.x;
  const c = sxy(cx, p.y, p.z);
  if (!c) return;
  const s = cam.F / (p.z - cam.z);
  const fog = clamp((p.z - cam.z - 80) / 110, 0, 0.9);
  ctx.globalAlpha = 1 - fog * 0.8;
  if (p.kind === 'coin') {
    const spin = Math.cos(game.t * 6 + p.phase);
    const r = 0.34 * s;
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r * 2.2);
    g.addColorStop(0, 'rgba(255,220,130,.55)');
    g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 2.2, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd15c';
    ctx.beginPath(); ctx.ellipse(c.x, c.y, Math.max(1.2, r * Math.abs(spin)), r, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,210,.85)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y, Math.max(0.6, r * Math.abs(spin) * 0.45), r * 0.55, 0, 0, 7); ctx.fill();
  } else if (p.kind === 'gem') {
    const r = 0.4 * s;
    ctx.fillStyle = '#63c8ff';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - r); ctx.lineTo(c.x + r * 0.8, c.y); ctx.lineTo(c.x, c.y + r); ctx.lineTo(c.x - r * 0.8, c.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y - r); ctx.lineTo(c.x + r * 0.3, c.y - r * 0.1); ctx.lineTo(c.x, c.y + r * 0.2);
    ctx.closePath(); ctx.fill();
  } else {
    const r = 0.42 * s;
    const col = p.kind === 'heart' ? '#ff5d6c' : p.kind === 'shield' ? '#7ad0ff' : '#ffb35c';
    const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r * 2.4);
    g.addColorStop(0, 'rgba(255,255,255,.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(c.x, c.y, r * 2.4, 0, 7); ctx.fill();
    ctx.fillStyle = col;
    if (p.kind === 'heart') {
      ctx.beginPath();
      ctx.arc(c.x - r * 0.35, c.y - r * 0.2, r * 0.42, 0, 7);
      ctx.arc(c.x + r * 0.35, c.y - r * 0.2, r * 0.42, 0, 7);
      ctx.moveTo(c.x - r * 0.72, c.y);
      ctx.lineTo(c.x, c.y + r * 0.75);
      ctx.lineTo(c.x + r * 0.72, c.y);
      ctx.closePath(); ctx.fill();
    } else if (p.kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - r); ctx.lineTo(c.x + r * 0.75, c.y - r * 0.55);
      ctx.lineTo(c.x + r * 0.6, c.y + r * 0.4); ctx.lineTo(c.x, c.y + r);
      ctx.lineTo(c.x - r * 0.6, c.y + r * 0.4); ctx.lineTo(c.x - r * 0.75, c.y - r * 0.55);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.lineWidth = Math.max(2, r * 0.34);
      ctx.strokeStyle = col;
      ctx.beginPath(); ctx.arc(c.x, c.y + r * 0.15, r * 0.62, Math.PI * 0.15, Math.PI * 0.85, true); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x - r * 0.62, c.y + r * 0.35); ctx.lineTo(c.x - r * 0.62, c.y + r * 0.72); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(c.x + r * 0.62, c.y + r * 0.35); ctx.lineTo(c.x + r * 0.62, c.y + r * 0.72); ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawEnemy(e) {
  if (e.dead || e.z < cam.z + 0.9) return;
  const cx = roadCenter(e.z) + e.x;
  const base = sxy(cx, e.y, e.z);
  if (!base) return;
  const s = cam.F / (e.z - cam.z);
  const def = ENEMY[e.kind] || ENEMY.cat;
  const w = e.w * s, h = e.h * s;
  const fog = clamp((e.z - cam.z - 80) / 110, 0, 0.9);
  ctx.globalAlpha = 1 - fog * 0.8;
  ctx.fillStyle = def.col;
  if (e.air) {
    const flap = Math.sin(game.t * 12 + e.phase) * 0.5;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, w * 0.3, h * 0.5, 0, 0, 7);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x - w * (0.7 + flap * 0.2), base.y - h * 0.5);
    ctx.lineTo(base.x - w * 0.1, base.y + h * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(base.x, base.y);
    ctx.lineTo(base.x + w * (0.7 - flap * 0.2), base.y - h * 0.5);
    ctx.lineTo(base.x + w * 0.1, base.y + h * 0.2);
    ctx.closePath(); ctx.fill();
  } else {
    const bob = Math.sin(game.t * 8 + e.phase) * 0.06 * s;
    ctx.beginPath(); ctx.ellipse(base.x, base.y - h * 0.55 + bob, w * 0.5, h * 0.5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(base.x + (e.vx > 0 ? w * 0.42 : -w * 0.42), base.y - h * 0.85 + bob, h * 0.34, 0, 7); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(base.x + (e.vx > 0 ? w * 0.5 : -w * 0.5), base.y - h * 0.9 + bob, Math.max(0.6, h * 0.07), 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- draw: the player
function drawPlayer() {
  const VV = veh();
  const p = sxy(roadCenter(game.z) + game.px, game.y, game.z);
  if (!p) return;
  const s = p.s;
  const lean = clamp(game.vx * 0.014, -0.14, 0.14);
  const bob = game.onGround ? Math.sin(game.runPhase * 6.283) * 0.018 * s : 0;

  // shadow on the road
  const sh = sxy(roadCenter(game.z) + game.px, 0, game.z);
  if (sh) {
    const k = clamp(1 - game.y * 0.32, 0.35, 1);
    ctx.globalAlpha = 0.3 * k;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(sh.x, sh.y, VV.w * 0.52 * s * k, VV.w * 0.17 * s * k, 0, 0, 7);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.rotate(lean);

  if (VV.art === 'hero') {
    if (heroReady) {
      let f = Math.floor(game.runPhase * 3) % 6;
      if (!game.onGround) f = 6;
      const dh = VV.h * s;
      const dw = dh * (HERO_CW / HERO_CH);
      const filt = OUTFITS[outfitIdx] && OUTFITS[outfitIdx].filter;
      if (filt) ctx.filter = filt;
      if (game.invuln > 0 && Math.floor(game.t * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      ctx.drawImage(hero, f * HERO_CW, 0, HERO_CW, HERO_CH, -dw / 2, -dh, dw, dh);
      ctx.filter = 'none';
      ctx.globalAlpha = 1;
    }
  } else {
    const im = IMG[VV.art];
    const dw = VV.w * s;
    if (im) {
      const dh = dw * (im.height / im.width);
      if (game.invuln > 0 && Math.floor(game.t * 14) % 2 === 0) ctx.globalAlpha = 0.45;
      ctx.drawImage(im, -dw / 2, -dh, dw, dh);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = '#2a6ad0';
      ctx.fillRect(-dw / 2, -VV.h * s, dw, VV.h * s);
    }
  }
  ctx.restore();

  // boost flames
  if (game.boostT > 0) {
    for (let i = 0; i < 3; i++) {
      const a = 0.5 - i * 0.13;
      ctx.globalAlpha = a;
      ctx.fillStyle = i % 2 ? '#ffd76a' : '#ff7a2a';
      const r = (0.12 + i * 0.06) * s;
      ctx.beginPath();
      ctx.ellipse(p.x + rnd(-0.1, 0.1) * s, p.y - r * 0.4, r * 0.7, r * 1.5, 0, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawParts() {
  for (const p of game.parts) {
    const c = sxy(roadCenter(p.z) + p.x, p.y, p.z);
    if (!c) continue;
    const a = 1 - p.age / p.life;
    ctx.fillStyle = 'rgba(' + p.col + ',' + (a * 0.7).toFixed(2) + ')';
    const r = p.size * c.s;
    ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(0.7, r), 0, 7); ctx.fill();
  }
}

// ---------------------------------------------------------------- render
function render() {
  ctx.setTransform(SCALE * DPR, 0, 0, SCALE * DPR, 0, 0);
  const sh = game.shake;
  const ox = sh ? (Math.random() - 0.5) * sh : 0;
  const oy = sh ? (Math.random() - 0.5) * sh : 0;

  ctx.fillStyle = '#050a18';
  ctx.fillRect(0, 0, WW, VH);

  ctx.save();
  ctx.translate(WW / 2 + ox, VH * 0.62 + oy);
  ctx.rotate(cam.roll);
  ctx.translate(-WW / 2, -VH * 0.62);

  drawSky();
  drawSkyline();
  drawRoad();

  // everything in the world, far to near
  const list = [];
  for (const p of game.props) if (p.z > cam.z + 1.2) list.push(p);
  for (const o of game.obstacles) if (!o.hit && o.z > cam.z + 0.9) list.push(o);
  for (const p of game.pickups) if (!p.taken && p.z > cam.z + 0.9) list.push(p);
  for (const e of game.enemies) if (!e.dead && e.z > cam.z + 0.9) list.push(e);
  list.sort((a, b) => b.z - a.z);

  let drewPlayer = false;
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!drewPlayer && it.z <= game.z) { drawPlayer(); drewPlayer = true; }
    if (it.isProp) drawProp(it);
    else if (it.kind && OBST[it.kind]) drawObstacle(it);
    else if (it.kind === 'coin' || it.kind === 'gem' || it.kind === 'heart' || it.kind === 'shield' || it.kind === 'magnet') drawPickup(it);
    else drawEnemy(it);
  }
  if (!drewPlayer) drawPlayer();
  drawParts();

  ctx.restore();

  // ---- speed + air effects
  if (game.speedT > 0.05 && state === S.play) {
    const a = game.speedT * 0.5;
    ctx.strokeStyle = 'rgba(255,240,225,' + (a * 0.5).toFixed(2) + ')';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const t = (game.t * (1.4 + game.speedT) + i * 0.37) % 1;
      const side = i % 2 ? 1 : -1;
      const x = WW / 2 + side * (WW * 0.22 + t * WW * 0.35);
      const y = HY + 60 + t * t * (VH - HY);
      const len = 20 + t * 90 * (0.4 + game.speedT);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + side * len * 0.35, y + len);
      ctx.stroke();
    }
  }
  if (game.boostT > 0) {
    ctx.fillStyle = 'rgba(255,150,60,.06)';
    ctx.fillRect(0, 0, WW, VH);
  }

  // ---- vignette
  if (!P.vig || P.vigW !== WW) {
    const vg = ctx.createRadialGradient(WW / 2, VH * 0.5, VH * 0.42, WW / 2, VH * 0.5, VH * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,.42)');
    P.vig = vg; P.vigW = WW;
  }
  ctx.fillStyle = P.vig;
  ctx.fillRect(0, 0, WW, VH);
}
const P = {};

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
function saveWallet() { try { localStorage.setItem(SHOP_KEY, JSON.stringify(wallet)); } catch (e) {} walletDirty = false; }
function walletFlush(dt) { if (!walletDirty) return; walletT += dt; if (walletT > 0.7) { walletT = 0; saveWallet(); } }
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

function canAfford(c) { if (!c) return true; return wallet.coins >= (c.coins || 0) && wallet.gems >= (c.gems || 0); }
function priceText(c) {
  if (!c) return 'مجاناً';
  const p = [];
  if (c.coins) p.push(c.coins + ' دهب');
  if (c.gems) p.push(c.gems + ' جواهر');
  return p.join(' + ');
}
function payFor(c) { wallet.coins -= (c.coins || 0); wallet.gems -= (c.gems || 0); saveWallet(); }
function buyItem(id) {
  const it = SHOP_ITEMS.find((x) => x.id === id);
  if (!it) return;
  if (it.max && it.count() >= it.max) return;
  if (!canAfford(it.cost)) return;
  payFor(it.cost);
  wallet[it.key || it.id] += 1;
  saveWallet(); AudioKit.power(); paintShop();
}
function buyOutfit(idx) {
  const o = OUTFITS[idx];
  if (!o) return;
  if (outfitOwned(o.id)) { selectOutfit(idx); paintShop(); return; }
  const c = OUTFIT_PRICE[o.id];
  if (!canAfford(c)) return;
  payFor(c); wallet.owned.push(o.id); saveWallet();
  AudioKit.levelup(); selectOutfit(idx); paintShop();
}
function applyPerks() {
  game.boostT = 0;
  if (wallet.boost > 0) { wallet.boost -= 1; game.boostT = 20; }
  if (wallet.shield > 0) { wallet.shield -= 1; game.shield = 10; }
  if (wallet.magnet > 0) { wallet.magnet -= 1; game.magnet = 15; }
  saveWallet();
}

// ---------------------------------------------------------------- shop ui
let shopOpen = false, shopFrom = 'menu';
function openShop(from) {
  shopFrom = from || 'menu';
  shopOpen = true;
  paintShop();
  if (shopFrom === 'over') show(overEl, false); else show(menuEl, false);
  show(pauseEl, false); show(upEl, false);
  show($('shop'), true);
  AudioKit.unlock(); AudioKit.coin();
}
function closeShop() {
  shopOpen = false;
  show($('shop'), false);
  if (shopFrom === 'over') show(overEl, true);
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
  Music.start(env().music);
  bankRun();
}
function pauseGame() {
  if (state !== S.play) return;
  state = S.pause;
  show(pauseEl, true);
  Music.stop();
  hud.classList.remove('on');
}
function resumeGame() {
  if (state !== S.pause) return;
  state = S.play;
  show(pauseEl, false);
  hud.classList.add('on');
  Music.start(env().music);
}
function endRun() {
  if (state === S.over) return;
  state = S.over;
  game.dead = true;
  Music.stop();
  AudioKit.over();
  wallet.coins += game.coins;
  wallet.gems += game.gems;
  saveWallet();
  if (game.score > game.best) { game.best = Math.floor(game.score); game.newBest = true; try { localStorage.setItem('zizoRunBest', String(game.best)); } catch (e) {} }
  if (game.level > game.bestLevel) { game.bestLevel = game.level; try { localStorage.setItem('zizoRunLevel', String(game.bestLevel)); } catch (e) {} }
  const n = $('newBest'); if (n) n.style.display = game.newBest ? 'block' : 'none';
  const fs = $('finalScore'); if (fs) fs.textContent = String(Math.floor(game.score));
  const fc = $('finalCoins'); if (fc) fc.textContent = String(game.coins);
  const fb = $('finalBest'); if (fb) fb.textContent = String(game.best);
  const fg = $('finalGems'); if (fg) fg.textContent = String(game.gems);
  const fl = $('finalLevel'); if (fl) fl.textContent = String(game.level);
  hud.classList.remove('on');
  show(overEl, true);
  refreshMenuStats();
}
function goHome() {
  state = S.menu;
  Music.stop();
  show(overEl, false); show(pauseEl, false); show(upEl, false);
  show(menuEl, true);
  hud.classList.remove('on');
  resetRun();
  refreshMenuStats();
  drawPickerThumbs();
}
function completeLevel() {
  if (state !== S.play) return;
  state = S.up;
  Music.stop();
  AudioKit.win();
  game.stars = game.hits === 0 ? 3 : (game.hits <= 2 ? 2 : 1);
  game.score += 400 + game.stars * 200;
  wallet.coins += 5;
  saveWallet();
  const lv = $('lvNum'); if (lv) lv.textContent = String(game.level);
  const pl = $('lvPlace'); if (pl) pl.textContent = env().where;
  const st = $('lvStars'); if (st) st.textContent = '★'.repeat(game.stars) + '☆'.repeat(3 - game.stars);
  const c = $('lvCoins'); if (c) c.textContent = String(game.coins);
  const s = $('lvScore'); if (s) s.textContent = String(Math.floor(game.score));
  const r = $('lvReward'); if (r) r.textContent = game.stars === 3 ? 'مستوى كامل من غير خبطة' : 'كسبت 5 دهب';
  const nx = $('lvNext');
  const nxEnv = ENVS[levelCfg(game.level + 1).env];
  if (nx) nx.textContent = 'المستوى الجاي: ' + nxEnv.name;
  hud.classList.remove('on');
  show(upEl, true);
}
function nextLevel() {
  game.level += 1;
  game.cfg = levelCfg(game.level);
  game.levelStart = game.z;
  game.goalDist = game.cfg.goal;
  game.hits = 0;
  game.speed = Math.max(SPEED0, game.speed * 0.92);
  const prevEnv = game.env;
  setEnvKey(game.cfg.env);
  if (game.env !== prevEnv) {
    game.props = game.props.filter((p) => p.z < game.z + 10);
    propsNextZ = game.z + 10;
    game.obstacles = game.obstacles.filter((o) => o.z < game.z + 12);
    game.pickups = game.pickups.filter((p) => p.z < game.z + 12);
    game.enemies = game.enemies.filter((e) => e.z < game.z + 12);
    game.nextObst = game.z + 30;
    game.nextPick = game.z + 20;
  }
  paintLevel();
  renderHearts();
  show(upEl, false);
  hud.classList.add('on');
  state = S.play;
  Music.start(env().music);
}

function paintPowers() {
  const bits = [];
  if (game.shield > 0) bits.push('<span class="pill blue">🛡️ <b>' + Math.ceil(game.shield) + '</b></span>');
  if (game.magnet > 0) bits.push('<span class="pill gold">🧲 <b>' + Math.ceil(game.magnet) + '</b></span>');
  if (game.boostT > 0) bits.push('<span class="pill gold">🚀 <b>' + Math.ceil(game.boostT) + '</b></span>');
  const html = bits.join('');
  if (elPowers && elPowers.dataset.h !== html) { elPowers.innerHTML = html; elPowers.dataset.h = html; }
}

function refreshMenuStats() {
  const b = $('menuBest'); if (b) b.textContent = String(game.best || 0);
  const l = $('menuLevel'); if (l) l.textContent = String(game.bestLevel || 1);
}

// ---------------------------------------------------------------- outfit + ride pickers
function thumbFor(outfit, size) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  g.save();
  g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, 7); g.clip();
  g.fillStyle = '#141a2e'; g.fillRect(0, 0, size, size);
  if (heroReady) {
    const dh = size * 1.28, dw = dh * (HERO_CW / HERO_CH);
    if (outfit && outfit.filter) g.filter = outfit.filter;
    g.drawImage(hero, 0, 0, HERO_CW, HERO_CH, size / 2 - dw / 2, size - dh + size * 0.22, dw, dh);
    g.filter = 'none';
  }
  g.restore();
  return c;
}
function drawPickerThumbs() {
  const host = $('outfits');
  if (!host) return;
  host.innerHTML = '';
  OUTFITS.forEach((o, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'of' + (i === outfitIdx ? ' sel' : '') + (outfitOwned(o.id) ? '' : ' lock');
    b.appendChild(thumbFor(o, 92));
    const sp = document.createElement('span'); sp.textContent = o.name;
    b.appendChild(sp);
    b.addEventListener('click', (ev) => { ev.stopPropagation(); if (!outfitOwned(o.id)) { openShop('menu'); return; } selectOutfit(i); drawPickerThumbs(); });
    host.appendChild(b);
  });
  const vh = $('vehicles');
  if (!vh) return;
  vh.innerHTML = '';
  VEHICLES.forEach((v, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'of' + (i === vehIdx ? ' sel' : '');
    const c = document.createElement('canvas');
    c.width = 92; c.height = 92;
    const g = c.getContext('2d');
    g.fillStyle = '#141a2e';
    g.beginPath(); g.arc(46, 46, 46, 0, 7); g.fill();
    const im = v.art === 'hero' ? null : IMG[v.art];
    if (v.art === 'hero' && heroReady) {
      const dh = 92 * 1.3, dw = dh * (HERO_CW / HERO_CH);
      g.drawImage(hero, 0, 0, HERO_CW, HERO_CH, 46 - dw / 2, 92 - dh + 16, dw, dh);
    } else if (im) {
      const dw = 62, dh = dw * (im.height / im.width);
      g.drawImage(im, 46 - dw / 2, 46 - dh / 2 + 4, dw, dh);
    }
    b.appendChild(c);
    const sp = document.createElement('span'); sp.textContent = v.name;
    b.appendChild(sp);
    b.addEventListener('click', (ev) => { ev.stopPropagation(); selectVehicle(i); drawPickerThumbs(); });
    vh.appendChild(b);
  });
}
function paintVehBtn() {
  const c = $('vehIco');
  if (!c) return;
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  const v = veh();
  if (v.art === 'hero' && heroReady) {
    const dh = c.height, dw = dh * (HERO_CW / HERO_CH);
    g.drawImage(hero, 0, 0, HERO_CW, HERO_CH, c.width / 2 - dw / 2, 0, dw, dh);
  } else if (IMG[v.art]) {
    const im = IMG[v.art];
    const dw = c.width * 0.9, dh = dw * (im.height / im.width);
    g.drawImage(im, c.width / 2 - dw / 2, c.height / 2 - dh / 2, dw, dh);
  }
}
function syncSteerUI() { /* drag steering, no on-screen arrows needed */ }

// ---------------------------------------------------------------- sound ui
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

// ---------------------------------------------------------------- input
let dragId = null, dragX0 = 0, dragTx0 = 0, dragMoved = 0, dragT0 = 0;
function isUI(t) { return !!(t && t.closest && (t.closest('button') || t.closest('.overlay'))); }

document.addEventListener('pointerdown', (e) => {
  if (shopOpen || isUI(e.target)) return;
  if (state === S.menu) { startRun(); return; }
  if (state !== S.play) return;
  dragId = e.pointerId; dragX0 = e.clientX; dragTx0 = game.tx; dragMoved = 0; dragT0 = performance.now();
  input.drag = true;
}, { passive: true });

document.addEventListener('pointermove', (e) => {
  if (!input.drag || e.pointerId !== dragId) return;
  const dx = e.clientX - dragX0;
  dragMoved = Math.max(dragMoved, Math.abs(dx));
  const lim = ROAD_HALF - 0.95;
  game.tx = clamp(dragTx0 + (dx / Math.max(200, CW)) * 2 * lim, -lim, lim);
}, { passive: true });

function endDrag(e) {
  if (!input.drag) return;
  input.drag = false; dragId = null;
  if (state === S.play && dragMoved < 14 && performance.now() - dragT0 < 320) doJump();
}
document.addEventListener('pointerup', endDrag, { passive: true });
document.addEventListener('pointercancel', endDrag, { passive: true });

window.addEventListener('keydown', (e) => {
  if (shopOpen) { if (e.code === 'Escape') closeShop(); return; }
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
    e.preventDefault();
    if (state === S.menu) startRun();
    else if (state === S.play) doJump();
    else if (state === S.pause) resumeGame();
  }
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
  if (e.code === 'KeyV') { if (state === S.play || state === S.menu) cycleVehicle(); }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (state === S.play) pauseGame(); else if (state === S.pause) resumeGame(); }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
});

// on-screen jump pad (phone)
(function buildJumpPad() {
  const b = document.createElement('div');
  b.id = 'jumpPad';
  b.style.cssText = 'position:fixed;right:18px;bottom:calc(env(safe-area-inset-bottom,0px) + 26px);width:86px;height:86px;border-radius:50%;' +
    'background:rgba(255,255,255,.13);border:1px solid rgba(255,255,255,.34);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);' +
    'display:none;align-items:center;justify-content:center;z-index:4;touch-action:none;transition:transform .08s,background .12s;';
  b.innerHTML = '<svg viewBox="0 0 24 24" style="width:38px;height:38px;fill:#fff"><path d="M12 4l7 8h-4.5v8h-5v-8H5z"/></svg>';
  document.body.appendChild(b);
  const on = (e) => {
    e.preventDefault(); e.stopPropagation();
    b.style.transform = 'scale(.92)'; b.style.background = 'rgba(255,255,255,.3)';
    if (state === S.menu) startRun(); else if (state === S.play) doJump();
  };
  const off = () => { b.style.transform = 'scale(1)'; b.style.background = 'rgba(255,255,255,.13)'; };
  b.addEventListener('pointerdown', on);
  b.addEventListener('pointerup', off);
  b.addEventListener('pointercancel', off);
  const sync = () => { b.style.display = ('ontouchstart' in window) ? 'flex' : 'none'; };
  sync();
})();

$('vehBtn').addEventListener('click', (ev) => { ev.stopPropagation(); cycleVehicle(); });
$('playBtn').addEventListener('click', startRun);
$('againBtn').addEventListener('click', startRun);
$('resumeBtn').addEventListener('click', resumeGame);
$('restartBtn').addEventListener('click', startRun);
$('homeBtn').addEventListener('click', goHome);
$('overHomeBtn').addEventListener('click', goHome);
$('pauseBtn').addEventListener('click', pauseGame);
$('nextBtn').addEventListener('click', nextLevel);
$('soundBtn2').addEventListener('click', toggleSound);
$('menuSound').addEventListener('click', toggleSound);

// ---------------------------------------------------------------- boot
let acc = 0, lastT = 0;
const STEP = 1 / 60;
const CAP = /(\?|&)cap=1/.test(location.search);

function frame(now) {
  if (!lastT) lastT = now;
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (dt > 0.25) dt = 0.25;
  acc += dt;
  let guard = 0;
  while (acc >= STEP && guard < 4) { update(STEP); acc -= STEP; guard++; }
  render();
  walletFlush(dt);
  requestAnimationFrame(frame);
}

function boot() {
  resize();
  game.env = 'street';
  resetRun();
  refreshMenuStats();
  paintSound();
  paintVehBtn();
  const init = () => { drawPickerThumbs(); paintVehBtn(); };
  if (heroReady) init(); else setTimeout(init, 400);
  setInterval(() => { if (state === S.menu) paintVehBtn(); }, 1200);
  initShop();
  if (!CAP) requestAnimationFrame(frame);
  else {
    const m = /frames=(\d+)/.exec(location.search);
    const n = m ? +m[1] : 1;
    const auto = /(\?|&)auto=1/.test(location.search);
    const lvl = /level=(\d+)/.exec(location.search);
    const art = veh().art;
    let waited = 0;
    const go = () => {
      if (!(heroReady && (art === 'hero' || IMG[art])) && waited < 120) { waited++; requestAnimationFrame(go); return; }
      const vq = /veh=(\w+)/.exec(location.search);
      if (vq) { const vi = VEH_IDS.indexOf(vq[1]); if (vi >= 0) selectVehicle(vi); }
      startRun();
      if (lvl) { game.level = +lvl[1] - 1; nextLevel(); }
      if (auto) autoPlay = true;
      for (let i = 0; i < n; i++) update(STEP);
      render();
      window.__zrReady = true;
    };
    go();
  }
}

// hooks for the capture harness
window.__zr = {
  game: game, S: S, cam: cam,
  get state() { return state; },
  start: startRun,
  auto: (v) => { autoPlay = !!v; },
  step: (dt) => { update(dt || STEP); render(); },
  render: render,
  jump: doJump,
  setLane: (i) => { game.tx = laneX(i); },
  forceLevel: (n) => { game.level = n; game.cfg = levelCfg(n); setEnvKey(game.cfg.env); }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
