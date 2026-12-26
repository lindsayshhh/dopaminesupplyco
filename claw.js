// The Dopamine Dispenser: a pixel claw machine. Grab a find, win its product card
// and a shareable prize ticket. Uses window.PRODUCTS (catalog.js) and window.SHOP_CONFIG (config.js).
// Product photos are shrunk onto a 26x26 grid at load, so new finds join the tank automatically.
(() => {
'use strict';
const $ = id => document.getElementById(id);
const canvas = $('claw-canvas');
if (!canvas || !window.PRODUCTS) return;
const ctx = canvas.getContext('2d');
const config = window.SHOP_CONFIG || {};
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pool = window.PRODUCTS.filter(p => p.active !== false && p.image && !p.etsy);
const byId = new Map(pool.map(p => [p.id, p]));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const PIXEL_FONT = '"Press Start 2P", monospace';

// ---------- Saved stats ----------
const STORE = 'dopamine-claw';
function loadStats() {
  try { const s = JSON.parse(localStorage.getItem(STORE) || '{}'); return { won: Array.isArray(s.won) ? s.won.filter(id => byId.has(id)) : [], best: Number(s.best) || 0 }; }
  catch { return { won: [], best: 0 }; }
}
const stats = loadStats();
const saveStats = () => { try { localStorage.setItem(STORE, JSON.stringify(stats)); } catch {} };

// ---------- Shop helpers (match the rest of the site) ----------
function amazonUrl(p) {
  if (!p.affiliateUrl) return p.source;
  const url = new URL(p.affiliateUrl);
  if (config.amazonTag) url.searchParams.set('tag', config.amazonTag);
  return url.href;
}
const buyLink = (p, cls) => `<a class="${cls}" href="${esc(amazonUrl(p))}" target="_blank" rel="${p.affiliateUrl ? 'sponsored ' : ''}noopener noreferrer" aria-label="View ${esc(p.name)} ${p.affiliateUrl ? 'on Amazon' : 'at ' + esc(p.brand)} (opens a new tab)">${p.affiliateUrl ? 'View on Amazon' : 'View at ' + esc(p.brand)} <span aria-hidden="true">↗</span></a>`;
function savedIds() {
  try { const v = JSON.parse(localStorage.getItem('dopamine-favorites') || '[]'); return new Set(Array.isArray(v) ? v : []); } catch { return new Set(); }
}
// app.js listens for clicks on [data-save] and keeps hearts and the Saved list in sync.
const heart = (p, cls = 'save-button') => { const on = savedIds().has(p.id); return `<button type="button" class="${cls}${on ? ' saved' : ''}" data-save="${p.id}" aria-label="${on ? 'Remove' : 'Save'} ${esc(p.name)} ${on ? 'from' : 'to'} my list" aria-pressed="${on}">${on ? '♥' : '♡'}</button>`; };

// ---------- Pixel sprites from product photos ----------
const GRID = 26, S = GRID + 2; // sprite is the 26px grid plus a 1px outline
const OUTLINE = [20, 6, 40];
const sprites = new Map(); // id -> canvas (S x S)
function makeSprite(img) {
  const big = document.createElement('canvas'); big.width = big.height = 104;
  const b = big.getContext('2d');
  const scale = Math.min(104 / img.naturalWidth, 104 / img.naturalHeight);
  const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  b.drawImage(img, (104 - w) / 2, (104 - h) / 2, w, h);
  const small = document.createElement('canvas'); small.width = small.height = GRID;
  const s = small.getContext('2d');
  s.imageSmoothingQuality = 'high';
  s.drawImage(big, 0, 0, GRID, GRID);
  const out = document.createElement('canvas'); out.width = out.height = S;
  const o = out.getContext('2d');
  let data;
  try { data = s.getImageData(0, 0, GRID, GRID); }
  catch { o.drawImage(small, 1, 1); return out; } // tainted canvas (e.g. opened from disk): skip the clean-up
  const px = data.data, N = GRID * GRID;
  const solid = new Uint8Array(N);
  for (let i = 0; i < N; i++) solid[i] = px[i * 4 + 3] > 110 ? 1 : 0;
  // Flood-fill the photo's light backdrop away from the edges.
  const isBg = i => { const r = px[i * 4], g = px[i * 4 + 1], bl = px[i * 4 + 2]; return Math.min(r, g, bl) > 212 && Math.max(r, g, bl) - Math.min(r, g, bl) < 30; };
  const stack = [];
  for (let i = 0; i < GRID; i++) stack.push(i, N - GRID + i, i * GRID, i * GRID + GRID - 1);
  const seen = new Uint8Array(N);
  let cleared = 0;
  while (stack.length) {
    const i = stack.pop();
    if (seen[i]) continue; seen[i] = 1;
    if (!solid[i] || !isBg(i)) continue;
    solid[i] = 0; cleared++;
    const x = i % GRID, y = (i / GRID) | 0;
    if (x > 0) stack.push(i - 1); if (x < GRID - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - GRID); if (y < GRID - 1) stack.push(i + GRID);
  }
  if (cleared > N * 0.9) for (let i = 0; i < N; i++) solid[i] = 1; // a white product: keep the whole square
  const res = o.createImageData(S, S), r = res.data;
  const at = (x, y) => x >= 0 && y >= 0 && x < GRID && y < GRID && solid[y * GRID + x];
  for (let y = -1; y <= GRID; y++) for (let x = -1; x <= GRID; x++) {
    const j = ((y + 1) * S + (x + 1)) * 4;
    if (at(x, y)) {
      const i = (y * GRID + x) * 4;
      // Posterize a little so it reads as pixel art, not a blurry thumbnail.
      for (let c = 0; c < 3; c++) r[j + c] = Math.min(255, Math.round(px[i + c] / 40) * 40 + 10);
      r[j + 3] = 255;
    } else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) {
      r[j] = OUTLINE[0]; r[j + 1] = OUTLINE[1]; r[j + 2] = OUTLINE[2]; r[j + 3] = 255;
    }
  }
  o.putImageData(res, 0, 0);
  return out;
}
function loadSprite(p) {
  if (sprites.has(p.id)) return;
  sprites.set(p.id, null);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => { try { sprites.set(p.id, makeSprite(img)); } catch { sprites.delete(p.id); } };
  img.src = p.image;
}

// ---------- Tank geometry (logical pixels; CSS scales the canvas up) ----------
const W = canvas.width, H = canvas.height; // 192 x 208
const FLOOR = 200, CHUTE_X = 44, CHUTE_TOP = 150, PILE_L = 47, PILE_R = W - 4;
const HOME_X = 22, CLAW_TOP = 14, MIN_X = 20, MAX_X = W - 14;
const TIP = 16; // claw head top to prong tips
const PILE_SIZE = 12, TIME = 20;

// Capsule bed on the floor (decor only).
const CAPS = ['#ff8ebd', '#ffd84d', '#4754cf', '#d8e897', '#f46b45', '#fff9ee', '#7be0d6'];
const bed = Array.from({ length: 26 }, () => ({ x: PILE_L + Math.random() * (PILE_R - PILE_L - 8), y: FLOOR - 4 + Math.random() * 7, a: CAPS[(Math.random() * CAPS.length) | 0], b: CAPS[(Math.random() * CAPS.length) | 0], v: Math.random() < 0.5 }));

let prizes = []; // {p, x, y, ty, vy, held, chute}
const queue = shuffle(pool);
let qi = 0;
const nextProduct = () => { const inTank = new Set(prizes.map(z => z.p.id)); for (let n = 0; n < queue.length; n++) { const p = queue[qi++ % queue.length]; if (!inTank.has(p.id)) return p; } return queue[qi++ % queue.length]; };
function addPrize(drop) {
  const p = nextProduct(); loadSprite(p);
  const z = { p, x: PILE_L + Math.random() * (PILE_R - PILE_L - S), y: drop ? -S - Math.random() * 30 : 0, ty: 0, vy: 0, held: false, chute: false };
  prizes.push(z);
  return z;
}
// Gravity stack: lowest prizes settle first, each one rests on the floor or the highest
// prize under it, sinking in a few pixels so the pile looks like a pile.
function settle(snap) {
  const top = new Array(W).fill(FLOOR);
  const loose = prizes.filter(z => !z.held && !z.chute).sort((a, b) => b.y - a.y);
  for (const z of loose) {
    z.x = Math.max(PILE_L, Math.min(PILE_R - S, z.x));
    let base = FLOOR;
    for (let c = Math.round(z.x) + 3; c < Math.round(z.x) + S - 3; c++) base = Math.min(base, top[c]);
    z.ty = base - S + (base < FLOOR ? 6 : 1);
    if (snap) z.y = z.ty;
    for (let c = Math.round(z.x) + 2; c < Math.round(z.x) + S - 2; c++) top[c] = Math.min(top[c], z.ty + 3);
  }
}
// Lay the starting pile out in staggered rows so it spreads across the floor.
const COLS = Math.floor((PILE_R - PILE_L) / (S - 2));
for (let i = 0; i < PILE_SIZE; i++) {
  const z = addPrize(false), row = Math.floor(i / COLS);
  z.x = PILE_L + (i % COLS) * (S - 2) + (row % 2 ? S / 2 : 0) + (Math.random() * 4 - 2);
  z.y = -row * 40;
}
settle(true);

// ---------- Game state ----------
let state = 'idle', clawX = HOME_X, clawY = CLAW_TOP, open = 0.6, timer = 0, held = null, plan = null, targetY = 0, phaseT = 0;
let tries = 0, fails = 0, msg = null, flash = 0, lastWin = null, lastTries = 0;
const keys = { left: false, right: false };
const say = text => { $('claw-status').textContent = text; };
const showMsg = (text, color, big) => { msg = { text, color, big, t: 1.8 }; };

const hud = { credit: $('hud-credit'), time: $('hud-time'), tries: $('hud-tries'), won: $('hud-won') };
let hudCache = '';
function renderHud() {
  const credit = state === 'idle' ? 0 : 1;
  const t = state === 'aim' ? Math.ceil(timer) : state === 'idle' ? TIME : 0;
  const key = `${credit}|${t}|${tries}|${stats.won.length}`;
  if (key === hudCache) return; hudCache = key;
  hud.credit.textContent = String(credit).padStart(2, '0');
  hud.time.textContent = String(t).padStart(2, '0');
  hud.time.classList.toggle('low', state === 'aim' && t <= 5);
  hud.tries.textContent = String(tries).padStart(2, '0');
  hud.won.textContent = String(stats.won.length).padStart(2, '0');
}
function syncButtons() {
  const aiming = state === 'aim';
  $('claw-coin').disabled = state !== 'idle';
  $('claw-drop').disabled = !aiming;
  $('claw-left').disabled = !aiming;
  $('claw-right').disabled = !aiming;
  $('claw-cab').classList.toggle('playing', state !== 'idle');
}

function insertCoin() {
  if (state !== 'idle') return;
  tries++; state = 'aim'; timer = TIME; open = 0.6;
  $('claw-win').hidden = true;
  showMsg('GO!', '#7be0d6', true);
  say(`Coin in. Try ${tries}. You have ${TIME} seconds. Move the claw, then drop.`);
  syncButtons();
  $('claw-right').focus({ preventScroll: true });
}

function surfaceAt(x) {
  if (x < CHUTE_X) return { y: CHUTE_TOP, z: null };
  let best = { y: FLOOR, z: null };
  for (const z of prizes) {
    if (z.held || z.chute || Math.abs(z.y - z.ty) > 1) continue;
    if (x + 7 > z.x + 2 && x - 7 < z.x + S - 2 && z.y + 3 < best.y) best = { y: z.y + 3, z };
  }
  return best;
}
function drop() {
  if (state !== 'aim') return;
  keys.left = keys.right = false;
  state = 'drop'; open = 1;
  const s = surfaceAt(clawX);
  targetY = Math.min(s.y + 4 - TIP, FLOOR - TIP);
  say('Dropping the claw…');
  syncButtons();
}
function grab() {
  state = 'grab'; phaseT = 0;
  // Only the top prize the claw landed on can be caught, and only near its middle.
  let pick = null, dx = 99;
  for (const z of prizes) {
    if (z.held || z.chute) continue;
    const d = Math.abs(z.x + S / 2 - clawX);
    const touching = clawY + TIP >= z.y && clawY + TIP <= z.y + 12;
    if (touching && d < S / 2 && (!pick || z.y < pick.y)) { pick = z; dx = d; }
  }
  if (!pick) { plan = null; return; }
  const c = 1 - dx / (S / 2);
  // A well-aimed grab holds about 2 times in 3. Each miss raises the odds, and after
  // 3 misses in a row any decent grab is guaranteed to make it to the chute.
  const pWin = fails >= 3 && c >= 0.25 ? 1 : Math.min(0.95, 0.3 + 0.55 * c + 0.12 * fails);
  const win = Math.random() < pWin;
  plan = { z: pick, win, slipAt: win ? 2 : c < 0.15 ? 0.08 : 0.35 + Math.random() * 0.6, offset: pick.x + S / 2 - clawX };
}
function slip() {
  const z = held; held = null;
  z.held = false; z.vy = -20;
  if (z.x + S / 2 < CHUTE_X) { z.chute = true; return; } // lucky: it fell into the chute anyway
  settle(false);
  fails++;
  showMsg(Math.random() < 0.5 ? 'SO CLOSE!' : 'NOOO!', '#ff8ebd', true);
  say(`So close. The ${z.p.name} slipped out of the claw.`);
}
function win(z) {
  prizes = prizes.filter(q => q !== z);
  fails = 0; lastTries = tries; lastWin = z.p;
  if (!stats.won.includes(z.p.id)) stats.won.unshift(z.p.id);
  else { stats.won = [z.p.id, ...stats.won.filter(id => id !== z.p.id)]; }
  if (!stats.best || tries < stats.best) stats.best = tries;
  saveStats();
  tries = 0;
  flash = reduced ? 0 : 1.2;
  showMsg('WINNER!', '#ffd84d', true);
  setTimeout(() => { addPrize(true); settle(false); }, 900);
  setTimeout(() => showWin(z.p, lastTries), reduced ? 100 : 900);
}

// ---------- Update ----------
function update(dt) {
  if (msg && (msg.t -= dt) <= 0) msg = null;
  if (flash > 0) flash = Math.max(0, flash - dt);
  const speed = 56;
  if (state === 'aim') {
    if (keys.left) clawX -= speed * dt;
    if (keys.right) clawX += speed * dt;
    clawX = Math.max(MIN_X, Math.min(MAX_X, clawX));
    timer -= dt;
    if (timer <= 0) { timer = 0; showMsg("TIME'S UP", '#f46b45'); drop(); }
  } else if (state === 'drop') {
    clawY += 62 * dt;
    if (clawY >= targetY) { clawY = targetY; grab(); }
  } else if (state === 'grab') {
    phaseT += dt;
    const closed = plan ? 0.32 : 0;
    open = Math.max(closed, 1 - phaseT / 0.45);
    if (phaseT >= 0.6) {
      if (plan) { held = plan.z; held.held = true; settle(false); }
      state = 'lift';
    }
  } else if (state === 'lift') {
    clawY -= 40 * dt;
    if (clawY <= CLAW_TOP) { clawY = CLAW_TOP; state = 'carry'; if (plan) plan.startX = clawX; }
  } else if (state === 'carry') {
    clawX -= speed * dt;
    if (clawX <= HOME_X) { clawX = HOME_X; state = 'release'; phaseT = 0; }
  } else if (state === 'release') {
    phaseT += dt;
    open = Math.min(1, phaseT / 0.3);
    if (held) { held.held = false; held.chute = true; held.vy = 0; held = null; }
    if (phaseT > 0.7) {
      open = 0.6; state = 'idle';
      if (plan === null) { fails++; showMsg('MISSED', '#b9b2d6'); say('The claw came up empty. Insert another coin to try again.'); }
      plan = null; syncButtons();
      if (!$('claw-win').hidden) return;
      $('claw-coin').focus({ preventScroll: true });
    }
  }
  // Held prize rides the claw; maybe slips on the way.
  if (held) {
    held.x = clawX + plan.offset - S / 2;
    held.y = clawY + 8;
    const progress = state === 'lift' ? 0.5 * (1 - (clawY - CLAW_TOP) / Math.max(1, targetY - CLAW_TOP)) : state === 'carry' ? 0.5 + 0.5 * (1 - (clawX - HOME_X) / Math.max(1, plan.startX - HOME_X)) : 0;
    if ((state === 'lift' || state === 'carry') && progress >= plan.slipAt) { slip(); }
  }
  // Gravity for loose prizes.
  for (const z of [...prizes]) {
    if (z.held) continue;
    if (z.chute) {
      z.vy += 420 * dt; z.y += z.vy * dt;
      z.x += ((CHUTE_X - S) / 2 + 1 - z.x) * Math.min(1, dt * 6);
      if (z.y > H + 4) win(z);
      continue;
    }
    if (z.y < z.ty) { z.vy += 420 * dt; z.y = Math.min(z.ty, z.y + z.vy * dt); if (z.y === z.ty) { z.vy = 0; settle(false); } }
    else { z.y = z.ty; z.vy = 0; }
  }
  if (state === 'idle' || state === 'aim') open += ((state === 'aim' ? 0.75 : 0.6) - open) * Math.min(1, dt * 6);
}

// ---------- Draw ----------
const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); };
function line(x0, y0, x1, y1, c, t = 2) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  ctx.fillStyle = c;
  for (;;) {
    ctx.fillRect(x0, y0, t, t);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function capsule(x, y, a, b, vertical) {
  if (vertical) { rect(x + 1, y, 3, 1, OUTC); rect(x, y + 1, 5, 4, a); rect(x, y + 5, 5, 4, b); rect(x + 1, y + 9, 3, 1, OUTC); rect(x + 1, y + 1, 1, 3, '#ffffff88'); }
  else { rect(x, y + 1, 1, 3, OUTC); rect(x + 1, y, 4, 5, a); rect(x + 5, y, 4, 5, b); rect(x + 9, y + 1, 1, 3, OUTC); rect(x + 2, y + 1, 2, 1, '#ffffff88'); }
}
const OUTC = '#14062b';
function drawPrize(z) {
  const sp = sprites.get(z.p.id);
  if (sp) ctx.drawImage(sp, Math.round(z.x), Math.round(z.y));
  else { // a little wrapped gift until the photo loads
    const x = Math.round(z.x) + 3, y = Math.round(z.y) + 6;
    rect(x, y, 22, 20, OUTC); rect(x + 1, y + 1, 20, 18, '#ff8ebd'); rect(x + 10, y + 1, 2, 18, '#ffd84d'); rect(x + 1, y + 8, 20, 2, '#ffd84d');
  }
}
function text(str, x, y, size, color, align = 'center') {
  ctx.font = `${size}px ${PIXEL_FONT}`; ctx.textAlign = align; ctx.textBaseline = 'top';
  ctx.fillStyle = OUTC;
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1]]) ctx.fillText(str, x + ox, y + oy);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
let clock = 0;
function draw() {
  // Back wall
  rect(0, 0, W, H, '#1b0b36');
  for (let y = 0; y < FLOOR; y += 4) rect(0, y, W, 1, '#22103f');
  for (let x = 52; x < W; x += 24) for (let y = 30; y < 140; y += 24) rect(x + ((y / 24) % 2) * 12, y, 1, 1, '#3d2470');
  // Neon heart on the back wall
  const on = Math.sin(clock * 3) > -0.7 ? '#ff4fa3' : '#5a1f47';
  const heartPx = ['01100110', '11111111', '11111111', '01111110', '00111100', '00011000'];
  heartPx.forEach((row, j) => [...row].forEach((v, i) => { if (v === '1') rect(150 + i * 3, 36 + j * 3, 3, 3, on); }));
  // Floor and capsule bed
  rect(PILE_L - 2, FLOOR, W, H - FLOOR, '#2a1452');
  for (const c of bed) capsule(c.x, c.y, c.a, c.b, c.v);
  // Prizes, bottom of the pile first
  for (const z of [...prizes].filter(z => !z.held && !z.chute).sort((a, b) => b.y - a.y)) drawPrize(z);
  for (const z of prizes) if (z.chute) drawPrize(z);
  // Chute (drawn over prizes falling in)
  rect(2, CHUTE_TOP, CHUTE_X - 4, H - CHUTE_TOP, '#0d0520');
  for (let x = 2; x < CHUTE_X - 2; x += 6) { rect(x, CHUTE_TOP - 3, 3, 3, '#ffd84d'); rect(x + 3, CHUTE_TOP - 3, 3, 3, OUTC); }
  rect(CHUTE_X - 3, CHUTE_TOP - 3, 3, H - CHUTE_TOP + 3, '#7be0d6');
  rect(1, CHUTE_TOP - 3, 2, H - CHUTE_TOP + 3, '#7be0d6');
  text('PRIZE', CHUTE_X / 2, CHUTE_TOP + 22, 6, '#ffd84d');
  if (state === 'idle' || state === 'release') { const a = Math.floor(clock * 4) % 2 ? '#ffd84d' : '#f46b45'; text('↓', CHUTE_X / 2, CHUTE_TOP + 34, 8, a); }
  // Claw
  const x = Math.round(clawX), y = Math.round(clawY);
  rect(0, 3, W, 4, '#6b5a8e'); rect(0, 3, W, 1, '#9d8fc4');
  rect(x - 8, 1, 16, 8, '#c9c2e0'); rect(x - 8, 1, 16, 1, '#ffffff'); rect(x - 8, 8, 16, 1, '#6b5a8e');
  rect(x - 1, 9, 2, y - 9, '#9d94b8');
  if (held) drawPrize(held);
  const arm = '#d6d0ea';
  for (const s of [-1, 1]) {
    const kx = x + s * (4 + 6 * open), ky = y + 11, tx = x + s * (1 + 5 * open), ty = y + TIP;
    line(x + s * 4 - (s > 0 ? 1 : 0), y + 5, kx - (s > 0 ? 1 : 0), ky, arm);
    line(kx - (s > 0 ? 1 : 0), ky, tx - (s > 0 ? 1 : 0), ty, arm);
  }
  rect(x - 6, y, 12, 6, '#e8e4f5'); rect(x - 6, y + 5, 12, 1, '#8f86a8'); rect(x - 6, y, 12, 1, '#ffffff');
  rect(x - 1, y + 2, 2, 2, state === 'aim' && Math.floor(clock * 6) % 2 ? '#ff4fa3' : '#7be0d6');
  // Aim guide while steering
  if (state === 'aim') for (let gy = y + TIP + 4; gy < FLOOR; gy += 6) rect(x, gy, 1, 2, '#ff8ebd55');
  // Glass glare
  ctx.fillStyle = '#ffffff0d'; ctx.beginPath(); ctx.moveTo(60, 0); ctx.lineTo(84, 0); ctx.lineTo(40, H); ctx.lineTo(16, H); ctx.fill();
  ctx.fillStyle = '#ffffff08'; ctx.fillRect(96, 0, 6, H);
  // Messages
  if (state === 'idle' && !msg) {
    if (Math.floor(clock * 2) % 2) text('INSERT COIN', W / 2 + 12, 70, 8, '#ffd84d');
    text('FREE PLAY', W / 2 + 12, 84, 6, '#7be0d6');
  }
  if (msg) { const s = msg.big ? 14 : 8; text(msg.text, W / 2 + 12, 64, s, msg.color); }
  if (flash > 0 && Math.floor(flash * 12) % 2) { ctx.fillStyle = '#ffd84d33'; ctx.fillRect(0, 0, W, H); }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  update(dt); draw(); renderHud();
  requestAnimationFrame(frame);
}

// ---------- Prize reveal + ticket ----------
const winBox = $('claw-win');
let ticketBlob = null, ticketUrl = '';
function showWin(p, n) {
  $('win-photo').src = p.image; $('win-photo').alt = `${p.name} by ${p.brand}`;
  $('win-name').textContent = p.name;
  $('win-caption').textContent = p.caption;
  $('win-tries').textContent = n === 1 ? 'First try. Unreal.' : `Won in ${n} tries.`;
  $('win-actions').innerHTML = buyLink(p, 'se-buy') + heart(p, 'se-heart');
  $('win-share-label').textContent = 'Share my ticket';
  $('win-copy').hidden = true;
  winBox.hidden = false;
  say(`Winner! The ${p.name} dropped down the chute. ${n === 1 ? 'First try.' : `It took ${n} tries.`}`);
  renderShelf();
  makeTicket(p, n).then(blob => {
    ticketBlob = blob;
    if (ticketUrl) URL.revokeObjectURL(ticketUrl);
    ticketUrl = blob ? URL.createObjectURL(blob) : '';
    $('win-ticket').src = ticketUrl; $('win-ticket').hidden = !blob;
    $('win-download').hidden = !blob;
  });
  winBox.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  $('win-title').focus({ preventScroll: true });
}

function wrapWords(str, max) {
  const lines = []; let cur = '';
  for (const w of str.split(/\s+/)) {
    if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; }
    else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}
async function makeTicket(p, n) {
  try { await Promise.race([document.fonts.load(`32px ${PIXEL_FONT}`), new Promise(r => setTimeout(r, 1500))]); } catch {}
  const LW = 270, LH = 338, K = 4;
  const L = document.createElement('canvas'); L.width = LW; L.height = LH;
  const l = L.getContext('2d');
  const r = (x, y, w, h, c) => { l.fillStyle = c; l.fillRect(x, y, w, h); };
  r(0, 0, LW, LH, '#14062b');
  for (let y = 0; y < LH; y += 3) r(0, y, LW, 1, '#1b0b36');
  // Neon frame with ticket notches
  r(8, 8, LW - 16, 3, '#ff4fa3'); r(8, LH - 11, LW - 16, 3, '#ff4fa3'); r(8, 8, 3, LH - 16, '#ff4fa3'); r(LW - 11, 8, 3, LH - 16, '#ff4fa3');
  r(14, 14, LW - 28, 1, '#7be0d6'); r(14, LH - 15, LW - 28, 1, '#7be0d6'); r(14, 14, 1, LH - 28, '#7be0d6'); r(LW - 15, 14, 1, LH - 28, '#7be0d6');
  // Capsule confetti
  for (let i = 0; i < 18; i++) {
    // Keep confetti in the side margins, clear of the sprite and the text.
    const cx = i % 2 ? 22 + Math.random() * 22 : LW - 54 + Math.random() * 22, cy = 22 + Math.random() * (LH - 50);
    const a = CAPS[i % CAPS.length], b = CAPS[(i + 3) % CAPS.length];
    r(cx, cy + 1, 1, 3, OUTC); r(cx + 1, cy, 4, 5, a); r(cx + 5, cy, 4, 5, b); r(cx + 9, cy + 1, 1, 3, OUTC);
  }
  // Prize sprite in a pixel frame
  const sp = sprites.get(p.id), SZ = 5, box = S * SZ, bx = (LW - box) / 2, by = 66;
  r(bx - 6, by - 6, box + 12, box + 12, '#7be0d6'); r(bx - 4, by - 4, box + 8, box + 8, '#2a1452');
  for (let y = by - 4; y < by + box + 4; y += 2) r(bx - 4, y, box + 8, 1, '#311a5e');
  l.imageSmoothingEnabled = false;
  if (sp) l.drawImage(sp, bx, by, box, box);
  const F = document.createElement('canvas'); F.width = LW * K; F.height = LH * K;
  const f = F.getContext('2d');
  f.imageSmoothingEnabled = false;
  f.drawImage(L, 0, 0, F.width, F.height);
  const t = (str, y, size, color) => {
    f.font = `${size}px ${PIXEL_FONT}`; f.textAlign = 'center'; f.textBaseline = 'top';
    f.fillStyle = OUTC; f.fillText(str, F.width / 2 + size / 8, y + size / 8);
    f.fillStyle = color; f.fillText(str, F.width / 2, y);
  };
  t('★ PRIZE TICKET ★', 30 * K, 32, '#ffd84d');
  t('THE DOPAMINE DISPENSER', 44 * K, 24, '#ff8ebd');
  let y = (by + box + 18) * K;
  t('I WON A', y, 32, '#fff9ee'); y += 52;
  let size = 40, lines = wrapWords(p.name.toUpperCase(), 22);
  if (lines.length > 2) { size = 32; lines = wrapWords(p.name.toUpperCase(), 28); }
  for (const ln of lines.slice(0, 3)) { t(ln, y, size, '#ffd84d'); y += size + 14; }
  y += 10;
  t(n === 1 ? 'ON THE FIRST TRY!' : `IN ${n} TRIES`, y, 32, '#7be0d6');
  t('JUST FOR FUN. NO ACTUAL PRIZE.', (LH - 48) * K, 24, '#b9b2d6');
  t('DOPAMINESUPPLYCO.COM/CLAW', (LH - 34) * K, 24, '#fff9ee');
  return new Promise(res => { try { F.toBlob(b => res(b), 'image/png'); } catch { res(null); } });
}

async function shareTicket() {
  if (!lastWin) return;
  const url = location.origin + location.pathname;
  const text = `I won a ${lastWin.name} from the Dopamine Dispenser 🕹️${lastTries === 1 ? ' First try!' : ` (${lastTries} tries)`}`;
  if (navigator.share) {
    try {
      const file = ticketBlob && new File([ticketBlob], 'dopamine-dispenser-prize.png', { type: 'image/png' });
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'The Dopamine Dispenser', text: `${text}\n${url}` });
      else await navigator.share({ title: 'The Dopamine Dispenser', text, url });
      return;
    } catch (err) { if (err.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); $('win-share-label').textContent = 'Copied!'; }
  catch { $('win-copy-text').value = `${text}\n${url}`; $('win-copy').hidden = false; $('win-copy-text').select(); }
}

// ---------- Prize shelf ----------
function renderShelf() {
  const won = stats.won.map(id => byId.get(id)).filter(Boolean);
  $('claw-shelf-wrap').hidden = !won.length;
  $('claw-shelf-note').textContent = `${won.length} ${won.length === 1 ? 'prize' : 'prizes'} won${stats.best ? ` · Best: ${stats.best === 1 ? 'first try' : `${stats.best} tries`}` : ''}. Saved on this device.`;
  $('claw-shelf').innerHTML = won.map(p => `<article class="se-mini"><div class="se-mini-img"><button type="button" data-detail="${p.id}" aria-label="View ${esc(p.name)}"><img src="${esc(p.image)}" alt="${esc(p.name)} by ${esc(p.brand)}" loading="lazy" width="400" height="400"></button>${heart(p)}</div><h3><button type="button" class="title-button" data-detail="${p.id}">${esc(p.name)}</button></h3>${buyLink(p, 'amazon-link')}</article>`).join('');
}

// ---------- Controls ----------
$('claw-coin').addEventListener('click', insertCoin);
$('claw-drop').addEventListener('click', drop);
for (const [id, dir] of [['claw-left', 'left'], ['claw-right', 'right']]) {
  const b = $(id);
  const down = e => { e.preventDefault(); if (state === 'aim') { keys[dir] = true; b.classList.add('held'); } };
  const up = () => { keys[dir] = false; b.classList.remove('held'); };
  b.addEventListener('pointerdown', down);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) b.addEventListener(ev, up);
  b.addEventListener('contextmenu', e => e.preventDefault());
  // Keyboard users on the button itself: Enter nudges the claw.
  b.addEventListener('keydown', e => { if (e.key === 'Enter' && state === 'aim') { e.preventDefault(); clawX = Math.max(MIN_X, Math.min(MAX_X, clawX + (dir === 'left' ? -6 : 6))); } });
}
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (e.target.closest && e.target.closest('input, textarea, a, .se-heart, .save-button, [data-detail]')) return;
  const k = e.key;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { if (state === 'aim') { keys.left = true; e.preventDefault(); } }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { if (state === 'aim') { keys.right = true; e.preventDefault(); } }
  else if (k === ' ' || k === 'ArrowDown' || k === 's' || k === 'S') {
    if (e.target.closest && e.target.closest('button') && !e.target.closest('.cab-panel')) return;
    if (state === 'aim') { e.preventDefault(); drop(); }
  } else if (k === 'Enter' && state === 'idle' && (!e.target.closest || !e.target.closest('button'))) { e.preventDefault(); insertCoin(); }
});
document.addEventListener('keyup', e => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) keys.left = false;
  if (['ArrowRight', 'd', 'D'].includes(e.key)) keys.right = false;
});
$('win-again').addEventListener('click', () => { winBox.hidden = true; $('claw-cab').scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' }); insertCoin(); });
$('win-share').addEventListener('click', shareTicket);
$('win-download').addEventListener('click', () => {
  if (!ticketUrl) return;
  const a = document.createElement('a'); a.href = ticketUrl; a.download = 'dopamine-dispenser-prize.png';
  document.body.appendChild(a); a.click(); a.remove();
});

renderShelf();
syncButtons();
$('claw-cab').classList.add('ready');
requestAnimationFrame(t => { last = t; frame(t); });
})();
