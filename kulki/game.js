'use strict';
(() => {
// ───────────────────────── constants ─────────────────────────
const RING = 200, CORE = 46, BR = 14;
const ADJ2 = (BR * 2 * 1.12) ** 2;
const OUT_LIMIT = 10, OUT_GRACE = 2.0;
const SPAWN_Y = -RING - 46;
const G = 2600, VMAX = 1300, ROT = 3.0;
const K_N = 0, K_STONE = 1, K_BUB = 2, K_NUM = 3;
const PAL = [
  ['#ff4d6d', '#9e1035'], ['#3db8ff', '#0b5d9c'], ['#ffd23f', '#a87400'],
  ['#43d17a', '#137a3d'], ['#b26bff', '#5b24a8'], ['#ff8f3a', '#a84a00'],
];
const PEER_PREFIX = 'pablowe-kulki-v1-';
const BOX_TOP = 278, BOX_BOT = 236, BOX_W = 2 * RING + 24; // logical board box around center

// ───────────────────────── helpers ─────────────────────────
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const $ = id => document.getElementById(id);
let uid = 0;

// ───────────────────────── sprites ─────────────────────────
const SPR = 72;
function makeSprite(kind, ci) {
  const c = document.createElement('canvas'); c.width = c.height = SPR;
  const x = c.getContext('2d'); const r = SPR / 2 - 2;
  x.translate(SPR / 2, SPR / 2);
  if (kind === K_BUB) {
    const g = x.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(.65, 'rgba(160,215,255,.12)'); g.addColorStop(1, 'rgba(200,240,255,.55)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 2.5; x.stroke();
    x.fillStyle = 'rgba(255,255,255,.8)'; x.beginPath(); x.ellipse(-r * .38, -r * .42, r * .22, r * .12, -.7, 0, 7); x.fill();
    return c;
  }
  const [f, d] = kind === K_STONE ? ['#a3a9b6', '#454a55'] : PAL[ci];
  const g = x.createRadialGradient(-r * .35, -r * .4, r * .05, 0, 0, r * 1.05);
  g.addColorStop(0, '#ffffff'); g.addColorStop(.2, f); g.addColorStop(1, d);
  x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
  x.lineWidth = 2; x.strokeStyle = 'rgba(0,0,0,.35)'; x.stroke();
  if (kind === K_STONE) {
    x.strokeStyle = 'rgba(30,32,40,.7)'; x.lineWidth = 2.5; x.lineCap = 'round';
    x.beginPath(); x.moveTo(-r * .5, -r * .2); x.lineTo(-r * .1, r * .05); x.lineTo(-r * .2, r * .5);
    x.moveTo(-r * .1, r * .05); x.lineTo(r * .45, -r * .1); x.lineTo(r * .55, r * .3); x.stroke();
  } else {
    // pattern glyph (helps colour-blind players)
    x.fillStyle = 'rgba(255,255,255,.42)'; x.strokeStyle = 'rgba(255,255,255,.5)'; x.lineWidth = 4;
    const s = r * .36;
    x.beginPath();
    switch (ci) {
      case 0: x.arc(0, 0, s * .75, 0, 7); x.fill(); break;
      case 1: x.arc(0, 0, s * .8, 0, 7); x.stroke(); break;
      case 2: x.moveTo(0, -s); x.lineTo(s * .95, s * .7); x.lineTo(-s * .95, s * .7); x.closePath(); x.fill(); break;
      case 3: x.rect(-s * .7, -s * .7, s * 1.4, s * 1.4); x.fill(); break;
      case 4: x.moveTo(0, -s); x.lineTo(s, 0); x.lineTo(0, s); x.lineTo(-s, 0); x.closePath(); x.fill(); break;
      case 5: x.moveTo(-s, 0); x.lineTo(s, 0); x.moveTo(0, -s); x.lineTo(0, s); x.stroke(); break;
    }
  }
  x.fillStyle = 'rgba(255,255,255,.55)';
  x.beginPath(); x.ellipse(-r * .38, -r * .45, r * .25, r * .14, -.7, 0, 7); x.fill();
  return c;
}
const SPRITES = PAL.map((_, i) => makeSprite(K_N, i));
const STONE_SPR = makeSprite(K_STONE, 0), BUB_SPR = makeSprite(K_BUB, 0);
const sprOf = b => b.k === K_STONE ? STONE_SPR : b.k === K_BUB ? BUB_SPR : SPRITES[b.c];

// ───────────────────────── sound ─────────────────────────
const Sound = {
  ctx: null, muted: localStorage.getItem('kulki-muted') === '1',
  init() { if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); },
  tone(freq, dur = .1, type = 'sine', vol = .15, slide = 0, delay = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + dur + .02);
  },
  stick() { this.tone(180, .08, 'triangle', .18, .6); },
  pop(i) { this.tone(500 + i * 70, .09, 'sine', .12, 1.6, i * .035); },
  bubble() { this.tone(900, .07, 'sine', .12, 2); },
  drop() { this.tone(300, .25, 'triangle', .12, .4); },
  level() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, .16, 'square', .06, 1, i * .09)); },
  warn() { this.tone(220, .12, 'square', .05); },
  over() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, .25, 'sawtooth', .07, 1, i * .16)); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, .2, 'square', .06, 1, i * .1)); },
  garbage() { this.tone(140, .2, 'sawtooth', .08, .7); },
};

// ───────────────────────── board (one player's game) ─────────────────────────
class Board {
  constructor(seed, mode) {
    this.rng = mulberry32(seed); this.grng = mulberry32(seed ^ 0x5bd1e995);
    this.mode = mode;
    this.balls = []; this.angle = 0; this.av = 0; this.input = 0;
    this.level = 1; this.cleared = 0; this.score = 0; this.time = 0;
    this.queue = []; this.holding = null; this.falling = null;
    this.dropTimer = 0; this.dropMax = 1; this.holdDelay = 0;
    this.parts = []; this.fallers = []; this.texts = [];
    this.outCount = 0; this.overT = 0; this.dead = false;
    this.pendingGarbage = 0; this.onAttack = null; this.flash = 0;
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2 + .3;
      this.balls.push({ x: Math.cos(a) * (CORE + BR), y: Math.sin(a) * (CORE + BR), c: Math.floor(this.rng() * this.params().colors), k: K_N, n: 0, id: ++uid, born: 1 });
    }
    this.refill(); this.nextHold();
  }
  params() {
    if (this.mode === 'vs') {
      const t = this.time;
      return { colors: t < 75 ? 4 : 5, interval: Math.max(.9, 3.0 - t / 45), pBub: .05, pStone: t > 40 ? .04 : 0, pNum: 0 };
    }
    const L = this.level;
    return {
      colors: L < 2 ? 3 : L < 4 ? 4 : L < 7 ? 5 : 6,
      target: Math.min(60, 10 + L * 4),
      interval: Math.max(1.1, 3.6 - L * .22),
      pBub: L >= 3 ? .06 : 0, pStone: L >= 4 ? .05 : 0, pNum: L >= 5 ? .05 : 0,
    };
  }
  makeBall() {
    const p = this.params(), r = this.rng();
    const b = { x: 0, y: 0, c: Math.floor(this.rng() * p.colors), k: K_N, n: 0, id: ++uid, born: 0 };
    if (r < p.pBub) { b.k = K_BUB; b.c = -1; }
    else if (r < p.pBub + p.pStone) { b.k = K_STONE; b.c = -1; }
    else if (r < p.pBub + p.pStone + p.pNum) { b.k = K_NUM; b.n = 2; }
    return b;
  }
  refill() { while (this.queue.length < 3) this.queue.push(this.makeBall()); }
  nextHold() {
    if (this.pendingGarbage > 0) {
      const n = Math.min(3, this.pendingGarbage); this.pendingGarbage -= n;
      const cols = this.params().colors;
      for (let i = 0; i < n; i++) this.queue.unshift({ x: 0, y: 0, c: Math.floor(this.grng() * cols), k: K_NUM, n: 2, id: ++uid, born: 0, g: true });
      Sound.garbage();
    }
    this.holding = this.queue.shift(); this.refill();
    this.dropMax = this.dropTimer = this.params().interval;
  }
  get dropFrac() { return this.holding ? Math.max(0, this.dropTimer / this.dropMax) : 0; }
  drop() {
    if (!this.holding || this.falling || this.dead) return;
    this.falling = { b: this.holding, y: SPAWN_Y, vy: 200 };
    this.holding = null; this.holdDelay = 0;
    Sound.drop();
  }
  world(b) { const ca = Math.cos(this.angle), sa = Math.sin(this.angle); return [b.x * ca - b.y * sa, b.x * sa + b.y * ca]; }

  update(dt) {
    this.updateFx(dt);
    if (this.dead) return;
    this.time += dt;
    this.flash = Math.max(0, this.flash - dt);
    const target = this.input * ROT;
    this.av += (target - this.av) * Math.min(1, dt * 14);
    this.angle += this.av * dt;

    if (this.holding) {
      if (!this.falling) { this.dropTimer -= dt; if (this.dropTimer <= 0) this.drop(); }
    } else if (!this.falling) {
      this.holdDelay -= dt; if (this.holdDelay <= 0) this.nextHold();
    }
    if (this.falling) this.stepFalling(dt);

    for (const b of this.balls) if (b.born < 1) b.born = Math.min(1, b.born + dt * 8);
    // overflow check
    let out = 0; const lim = (RING - BR * .3) ** 2;
    for (const b of this.balls) { b.out = b.x * b.x + b.y * b.y > lim; if (b.out) out++; }
    this.outCount = out;
    if (out >= OUT_LIMIT) {
      const before = this.overT; this.overT += dt;
      if (Math.floor(before * 4) !== Math.floor(this.overT * 4)) Sound.warn();
      if (this.overT >= OUT_GRACE) { this.dead = true; this.onDead && this.onDead(); }
    } else this.overT = 0;
  }
  stepFalling(dt) {
    const f = this.falling;
    f.vy = Math.min(VMAX, f.vy + G * dt);
    const dist = f.vy * dt, steps = Math.max(1, Math.ceil(dist / (BR * .5)));
    const ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    for (let s = 0; s < steps; s++) {
      f.y += dist / steps;
      const y = f.y;
      // core
      if (Math.abs(y) < CORE + BR) { this.stickAt(0, y < 0 ? -(CORE + BR) : CORE + BR); return; }
      let hit = null, hd = 1e9;
      for (let i = 0; i < this.balls.length; i++) {
        const b = this.balls[i];
        const wx = b.x * ca - b.y * sa, wy = b.x * sa + b.y * ca;
        const dx = -wx, dy = y - wy, d2 = dx * dx + dy * dy;
        if (d2 < 4 * BR * BR) {
          if (b.k === K_BUB) { // pop bubble, keep falling
            this.balls.splice(i, 1); i--;
            this.burst(wx, wy, 'rgba(200,240,255,.9)', 8); Sound.bubble();
            this.score += 5; this.addText(wx, wy, '+5');
            this.needDetach = true;
            continue;
          }
          if (d2 < hd) { hd = d2; hit = [wx, wy]; }
        }
      }
      if (hit) {
        const dx = -hit[0], dy = y - hit[1], d = Math.sqrt(dx * dx + dy * dy) || 1;
        this.stickAt(hit[0] + dx / d * BR * 2, hit[1] + dy / d * BR * 2);
        return;
      }
      if (y > RING + 80) { this.falling = null; this.holdDelay = .1; return; }
    }
  }
  stickAt(px, py) {
    const ca = Math.cos(this.angle), sa = Math.sin(this.angle);
    const b = this.falling.b; this.falling = null;
    b.x = px * ca + py * sa; b.y = -px * sa + py * ca; b.born = .3;
    // relax overlaps a little
    for (let it = 0; it < 4; it++) {
      for (const o of this.balls) {
        const dx = b.x - o.x, dy = b.y - o.y, d2 = dx * dx + dy * dy, m = BR * 2 * .96;
        if (d2 < m * m && d2 > .01) { const d = Math.sqrt(d2), p = (m - d); b.x += dx / d * p; b.y += dy / d * p; }
      }
      const dc = Math.hypot(b.x, b.y), mc = CORE + BR;
      if (dc < mc) { b.x *= mc / dc; b.y *= mc / dc; }
    }
    this.balls.push(b);
    Sound.stick();
    this.resolve(b);
    this.holdDelay = .15;
  }
  adj(a, b) { const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy < ADJ2; }
  resolve(nb) {
    let removedCount = 0, groupLen = 0;
    if (nb.c >= 0) {
      const group = [nb], seen = new Set([nb]);
      for (let i = 0; i < group.length; i++) {
        for (const o of this.balls) {
          if (!seen.has(o) && o.c === nb.c && (o.k === K_N || o.k === K_NUM) && this.adj(group[i], o)) { seen.add(o); group.push(o); }
        }
      }
      if (group.length >= 5) {
        groupLen = group.length;
        const rem = new Set();
        for (const g of group) { if (g.k === K_NUM && g.n > 1) { g.n--; g.born = .5; } else rem.add(g); }
        for (const o of this.balls) if (o.k === K_STONE && group.some(g => this.adj(g, o))) rem.add(o);
        let i = 0;
        for (const r of rem) {
          const [wx, wy] = this.world(r);
          this.burst(wx, wy, r.c >= 0 ? PAL[r.c][0] : '#aab', 10);
          Sound.pop(Math.min(i++, 10));
        }
        this.balls = this.balls.filter(b => !rem.has(b));
        removedCount = rem.size;
        const mult = 1 + (group.length - 5) * .5;
        const pts = Math.round(removedCount * 10 * mult);
        this.score += pts;
        const [cx, cy] = this.world(nb);
        this.addText(cx, cy, '+' + pts + (group.length >= 7 ? '  WOW!' : ''));
        this.cleared += removedCount;
        if (navigator.vibrate) navigator.vibrate(25);
      }
    }
    let dropped = 0;
    if (removedCount || this.needDetach) dropped = this.detach();
    this.needDetach = false;
    if (dropped) { this.score += dropped * 20; this.cleared += dropped; this.addText(0, -RING * .55, `+${dropped * 20} spadło ${dropped}!`); }

    if (this.mode === 'vs' && removedCount) {
      let atk = (groupLen >= 6 ? groupLen - 5 : 0) + Math.floor(dropped / 2);
      const cancel = Math.min(atk, this.pendingGarbage); this.pendingGarbage -= cancel; atk -= cancel;
      if (atk > 0 && this.onAttack) { this.onAttack(atk); this.addText(0, -RING * .35, `⚔ atak ×${atk}`); }
    }
    if (this.mode === 'solo') {
      const p = this.params();
      if (this.cleared >= p.target) {
        this.level++; this.cleared = 0; this.score += 100 * this.level;
        this.onLevel && this.onLevel(this.level); Sound.level(); this.flash = .8;
      }
    }
  }
  detach() {
    const anchored = new Set(), list = [];
    const lim = (CORE + BR + 3) ** 2;
    for (const b of this.balls) if (b.x * b.x + b.y * b.y < lim) { anchored.add(b); list.push(b); }
    for (let i = 0; i < list.length; i++) for (const o of this.balls) if (!anchored.has(o) && this.adj(list[i], o)) { anchored.add(o); list.push(o); }
    const loose = this.balls.filter(b => !anchored.has(b));
    if (!loose.length) return 0;
    for (const b of loose) {
      const [wx, wy] = this.world(b);
      this.fallers.push({ x: wx, y: wy, vx: -wy * this.av * .5 + (Math.random() - .5) * 80, vy: wx * this.av * .5 - 60 - Math.random() * 80, b, rot: 0, vr: (Math.random() - .5) * 8 });
    }
    this.balls = this.balls.filter(b => anchored.has(b));
    return loose.filter(b => b.k !== K_BUB).length;
  }
  burst(x, y, col, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7, sp = 80 + Math.random() * 220;
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: .5 + Math.random() * .3, col, r: 2 + Math.random() * 4 });
    }
    this.parts.push({ x, y, ring: true, life: .35, col, r: BR });
  }
  addText(x, y, t) { this.texts.push({ x, y, t, life: 1.1 }); }
  updateFx(dt) {
    for (const p of this.parts) { p.life -= dt; if (!p.ring) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.vx *= .98; } else p.r += 120 * dt; }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const f of this.fallers) { f.vy += 1500 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt; }
    this.fallers = this.fallers.filter(f => f.y < RING + 400);
    for (const t of this.texts) { t.life -= dt; t.y -= 40 * dt; }
    this.texts = this.texts.filter(t => t.life > 0);
  }
  snapshot() {
    const a = [];
    for (const b of this.balls) a.push(Math.round(b.x), Math.round(b.y), b.c, b.k, b.n);
    const enc = b => b ? [b.c, b.k, b.n, b.g ? 1 : 0] : null;
    return {
      t: 's', a, an: +this.angle.toFixed(3), h: enc(this.holding), q: this.queue.slice(0, 2).map(enc),
      f: this.falling ? [Math.round(this.falling.y), ...enc(this.falling.b)] : null,
      o: this.outCount, sc: this.score, pg: this.pendingGarbage, df: +this.dropFrac.toFixed(2), ot: +this.overT.toFixed(2),
    };
  }
}

// Opponent view built from network snapshots
function remoteFromSnap(m, prev) {
  const dec = e => e ? { c: e[0], k: e[1], n: e[2], g: !!e[3] } : null;
  const balls = [];
  for (let i = 0; i < m.a.length; i += 5) {
    const b = { x: m.a[i], y: m.a[i + 1], c: m.a[i + 2], k: m.a[i + 3], n: m.a[i + 4], born: 1 };
    b.out = b.x * b.x + b.y * b.y > (RING - BR * .3) ** 2; balls.push(b);
  }
  return {
    balls, angle: prev ? prev.angle : m.an, targetAngle: m.an,
    holding: dec(m.h), queue: (m.q || []).map(dec),
    falling: m.f ? { y: m.f[0], b: dec(m.f.slice(1)) } : null,
    outCount: m.o, score: m.sc, pendingGarbage: m.pg, dropFrac: m.df, overT: m.ot,
    parts: [], fallers: [], texts: [], mode: 'vs', flash: 0,
  };
}

// ───────────────────────── rendering ─────────────────────────
const canvas = $('game'), ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
window.addEventListener('resize', resize); resize();

function drawSprite(spr, x, y, r) { ctx.drawImage(spr, x - r, y - r, r * 2, r * 2); }

function drawBoard(b, cx, cy, s, opts = {}) {
  const now = performance.now() / 1000;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  const danger = Math.min(1, b.outCount / OUT_LIMIT);
  // field
  const bg = ctx.createRadialGradient(0, 0, CORE, 0, 0, RING);
  bg.addColorStop(0, '#222a5c'); bg.addColorStop(1, '#141a3d');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(0, 0, RING, 0, 7); ctx.fill();
  // rotating decoration
  ctx.save(); ctx.rotate(b.angle);
  ctx.strokeStyle = 'rgba(255,255,255,.06)'; ctx.lineWidth = 2;
  for (let r = CORE + 40; r < RING; r += 40) { ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 3;
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * (RING - 12), Math.sin(a) * (RING - 12)); ctx.lineTo(Math.cos(a) * (RING - 4), Math.sin(a) * (RING - 4)); ctx.stroke(); }
  ctx.restore();
  // ring
  const pulse = b.overT > 0 ? (Math.sin(now * 18) * .5 + .5) : 0;
  ctx.lineWidth = 7;
  ctx.strokeStyle = b.overT > 0 ? `rgb(255,${60 + 80 * (1 - pulse)},${80 * (1 - pulse)})` : danger > .6 ? '#ff9b3d' : '#3db8ff';
  if (b.flash > 0) ctx.strokeStyle = '#ffd23f';
  ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.arc(0, 0, RING, 0, 7); ctx.stroke(); ctx.shadowBlur = 0;
  // drop guide
  if (!opts.mini && b.holding && !b.falling) {
    const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
    let hy = -(CORE + BR);
    for (const o of b.balls) {
      if (o.k === K_BUB) continue;
      const wx = o.x * ca - o.y * sa, wy = o.x * sa + o.y * ca;
      if (Math.abs(wx) < BR * 2) { const y = wy - Math.sqrt(4 * BR * BR - wx * wx); if (y < hy) hy = y; }
    }
    ctx.setLineDash([6, 8]); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, SPAWN_Y + BR + 4); ctx.lineTo(0, hy); ctx.stroke(); ctx.setLineDash([]);
    ctx.globalAlpha = .3; drawSprite(sprOf(b.holding), 0, hy, BR); ctx.globalAlpha = 1;
  }
  // balls
  const ca = Math.cos(b.angle), sa = Math.sin(b.angle);
  for (const o of b.balls) {
    const wx = o.x * ca - o.y * sa, wy = o.x * sa + o.y * ca;
    const sc = o.born < 1 ? 1 + Math.sin(o.born * Math.PI) * .25 : 1;
    drawBall(o, wx, wy, BR * sc);
    if (o.out) {
      ctx.setLineDash([4, 4]); ctx.lineWidth = 2.5; ctx.strokeStyle = b.overT > 0 ? '#ff4040' : 'rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.arc(wx, wy, BR + 3, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // core
  ctx.save(); ctx.rotate(b.angle);
  const cg = ctx.createRadialGradient(-12, -14, 4, 0, 0, CORE);
  cg.addColorStop(0, '#fff6c8'); cg.addColorStop(.25, '#ffd23f'); cg.addColorStop(1, '#c27a00');
  ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, CORE, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(120,70,0,.5)'; ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * CORE * .72, Math.sin(a) * CORE * .72); ctx.lineTo(Math.cos(a) * CORE * .95, Math.sin(a) * CORE * .95); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = '#4a2c00'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (b.mode === 'solo') {
    const left = Math.max(0, b.params().target - b.cleared);
    ctx.font = '900 34px system-ui, sans-serif'; ctx.fillText(left, 0, -3);
    ctx.font = '700 10px system-ui, sans-serif'; ctx.fillText('DO CELU', 0, 20);
  } else {
    ctx.font = '900 22px system-ui, sans-serif'; ctx.fillText(b.score, 0, -2);
    ctx.font = '700 10px system-ui, sans-serif'; ctx.fillText('PKT', 0, 18);
  }
  // chute + holding ball
  ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = 2;
  roundRect(-24, SPAWN_Y - 24, 140, 48, 16); ctx.fill(); ctx.stroke();
  if (b.holding) {
    const fr = b.dropFrac;
    if (b.holding.g) { ctx.fillStyle = 'rgba(255,60,60,.35)'; ctx.beginPath(); ctx.arc(0, SPAWN_Y, BR + 8, 0, 7); ctx.fill(); }
    drawBall(b.holding, 0, SPAWN_Y, BR);
    ctx.strokeStyle = fr < .3 ? '#ff5a5a' : '#ffd23f'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, SPAWN_Y, BR + 5, -Math.PI / 2, -Math.PI / 2 + fr * Math.PI * 2); ctx.stroke(); ctx.lineCap = 'butt';
  }
  (b.queue || []).slice(0, 2).forEach((q, i) => { if (!q) return; ctx.globalAlpha = i ? .5 : .8; drawBall(q, 46 + i * 34, SPAWN_Y, BR * .8); ctx.globalAlpha = 1; });
  if (b.pendingGarbage > 0) {
    ctx.fillStyle = '#ff5a5a'; ctx.font = '900 18px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('⚠ ' + b.pendingGarbage, -34, SPAWN_Y + 1); ctx.textAlign = 'center';
  }
  // falling ball
  if (b.falling && b.falling.b) drawBall(b.falling.b, 0, b.falling.y, BR);
  // fallers
  for (const f of b.fallers) drawBall(f.b, f.x, f.y, BR);
  // particles
  for (const p of b.parts) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 2.5));
    if (p.ring) { ctx.strokeStyle = p.col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.stroke(); }
    else { ctx.fillStyle = p.col; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  for (const t of b.texts) {
    ctx.globalAlpha = Math.min(1, t.life * 2);
    ctx.font = '900 20px system-ui, sans-serif'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.fillStyle = '#fff';
    ctx.strokeText(t.t, t.x, t.y); ctx.fillText(t.t, t.x, t.y);
  }
  ctx.globalAlpha = 1;
  // out pips
  const py = RING + 22;
  for (let i = 0; i < OUT_LIMIT; i++) {
    const x = (i - (OUT_LIMIT - 1) / 2) * 20;
    ctx.fillStyle = i < b.outCount ? (b.overT > 0 ? '#ff4040' : '#ff9b3d') : 'rgba(255,255,255,.15)';
    ctx.beginPath(); ctx.arc(x, py, 6, 0, 7); ctx.fill();
  }
  if (b.overT > 0) {
    ctx.fillStyle = '#ff4040'; ctx.font = '900 16px system-ui, sans-serif';
    ctx.fillText('UWAGA! ' + Math.max(0, OUT_GRACE - b.overT).toFixed(1) + 's', 0, py + 22);
  }
  if (opts.label) {
    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(opts.label, -RING + 30, SPAWN_Y);
  }
  ctx.restore();
}
function drawBall(o, x, y, r) {
  drawSprite(sprOf(o), x, y, r);
  if (o.k === K_NUM && o.n > 1) {
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,.7)'; ctx.lineWidth = 3;
    ctx.font = `900 ${Math.round(r * 1.3)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeText(o.n, x, y + 1); ctx.fillText(o.n, x, y + 1);
  }
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// fit a board box into rect; returns [cx, cy, s]
function fit(x, y, w, h) {
  const s = Math.min(w / BOX_W, h / (BOX_TOP + BOX_BOT));
  return [x + w / 2, y + (h - (BOX_TOP + BOX_BOT) * s) / 2 + BOX_TOP * s, s];
}

// ───────────────────────── game state / UI ─────────────────────────
let state = 'menu'; // menu | countdown | play | paused | over
let mode = 'solo';
let me = null, opp = null, countdown = 0, vsResult = null;
let myView = [0, 0, 1];
const best = () => +(localStorage.getItem('kulki-best') || 0);
$('bestTxt').textContent = best();
const isTouch = matchMedia('(pointer: coarse)').matches;

const screens = ['menu', 'vsMenu', 'hostWait', 'joinWait', 'pause', 'over'];
function show(id) { for (const s of screens) $(s).classList.toggle('hidden', s !== id); }
function hud(on) {
  $('hud').classList.toggle('hidden', !on);
  $('controls').classList.toggle('hidden', !on || !isTouch);
  $('levelPill').classList.toggle('hidden', mode !== 'solo');
  $('bestPill').classList.toggle('hidden', mode !== 'solo');
  $('pauseBtn').classList.toggle('hidden', mode !== 'solo');
}
let toastT = 0;
function toast(t, col = '#ffd23f', ms = 1300) {
  const el = $('toast'); el.textContent = t; el.style.color = col; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms);
}

function startSolo() {
  mode = 'solo'; vsResult = null; opp = null;
  me = new Board((Math.random() * 2 ** 31) | 0, 'solo');
  me.onLevel = L => toast('POZIOM ' + L + '!');
  me.onDead = () => gameOver();
  show(null); hud(true); state = 'countdown'; countdown = 2.4;
}
function startVs(seed) {
  mode = 'vs'; vsResult = null; rematch = { me: false, them: false };
  me = new Board(seed, 'vs');
  opp = remoteFromSnap(me.snapshot(), null);
  me.onAttack = n => Net.send({ t: 'g', n });
  me.onDead = () => { Net.send({ t: 'over' }); endVs(false); };
  show(null); hud(true); state = 'countdown'; countdown = 3.4;
}
function gameOver() {
  state = 'over'; Sound.over();
  const sc = me.score, b = best();
  if (sc > b) localStorage.setItem('kulki-best', sc);
  $('bestTxt').textContent = Math.max(sc, b);
  setTimeout(() => {
    if (state !== 'over' || mode !== 'solo') return;
    $('overTitle').textContent = 'Koniec gry';
    $('overScore').textContent = sc;
    $('overInfo').textContent = (sc > b ? '🏆 Nowy rekord! · ' : '') + 'poziom ' + me.level;
    $('againBtn').textContent = '↻ Jeszcze raz';
    show('over'); hud(false);
  }, 1100);
}
function endVs(won) {
  if (state === 'over') return;
  state = 'over'; vsResult = won; me.dead = true;
  won ? Sound.win() : Sound.over();
  setTimeout(() => {
    if (state !== 'over' || mode !== 'vs') return;
    $('overTitle').textContent = won ? '🏆 WYGRANA!' : 'Przegrana…';
    $('overScore').textContent = me.score;
    $('overInfo').textContent = 'przeciwnik: ' + (opp ? opp.score : 0) + ' pkt';
    $('againBtn').textContent = '↻ Rewanż';
    show('over'); hud(false);
  }, 1200);
}
function toMenu() {
  state = 'menu'; me = null; opp = null; Net.close(); show('menu'); hud(false);
}

// ───────────────────────── networking ─────────────────────────
// Two transports, tried together:
//  • 'rtc'   – direct WebRTC data channel (PeerJS). Fast, but often blocked between two PCs
//              (mDNS host candidates, routers without NAT hairpinning, no working TURN).
//  • 'relay' – JSON messages through public MQTT-over-WebSocket brokers (outbound HTTPS only,
//              works on almost any network). Published to two brokers at once, de-duplicated.
// The host picks whichever comes up first (prefers rtc for a few seconds) and tells the guest
// via the 'start' message; after that only that transport is used.
let rematch = { me: false, them: false };
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const TOPIC = 'pablowe/kulki/v2/';
const Relay = {
  clients: [],
  start(sub, onMsg, onUp) {
    this.stop();
    if (!window.mqtt) return;
    for (const url of BROKERS) {
      try {
        const c = mqtt.connect(url, { clean: true, connectTimeout: 8000, reconnectPeriod: 2500, keepalive: 30,
          clientId: 'kulki_' + Math.random().toString(36).slice(2, 12) });
        c.on('connect', () => c.subscribe(sub, { qos: 0 }, () => onUp && onUp()));
        c.on('message', (t, p) => { let m; try { m = JSON.parse(p.toString()); } catch (e) { return; } try { onMsg(m); } catch (e) { console.error(e); } });
        c.on('error', () => {});
        this.clients.push(c);
      } catch (e) {}
    }
  },
  up() { return this.clients.some(c => c.connected); },
  pub(topic, m) { const s = JSON.stringify(m); for (const c of this.clients) if (c.connected) { try { c.publish(topic, s, { qos: 0 }); } catch (e) {} } },
  stop(graceful) { for (const c of this.clients) { try { c.end(!graceful); } catch (e) {} } this.clients = []; },
};

const Net = {
  peer: null, conn: null, isHost: false, sendT: 0, hbT: 0,
  link: null, code: '', gid: '', peerTopic: '', outQ: 0, lastSnapQ: 0, seen: new Set(),
  lastRecv: 0, waitT: 0, joinT: 0, rtcErr: '', startMsg: null,
  newCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; },
  available() { return typeof window.Peer === 'function' || !!window.mqtt; },
  reset() { this.link = null; this.outQ = 0; this.lastSnapQ = 0; this.seen = new Set(); this.startMsg = null; this.rtcErr = ''; },

  host() {
    this.close(); this.reset(); this.isHost = true;
    const code = this.code = this.newCode();
    $('roomCode').textContent = code; $('qr').innerHTML = ''; $('hostStatus').textContent = 'Łączenie z serwerem…';
    const url = location.origin + location.pathname + '?join=' + code;
    if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').innerHTML = q.createImgTag(6, 0); }
    show('hostWait');
    const ready = () => { if (!this.link) $('hostStatus').textContent = 'Czekam na drugiego gracza…'; };
    Relay.start(TOPIC + code + '/h', m => this.recv(m, 'relay'), ready);
    if (window.Peer) {
      const peer = this.peer = new Peer(PEER_PREFIX + code, { debug: 0 });
      peer.on('open', ready);
      peer.on('connection', c => {
        if (this.link) return;
        this.conn = c;
        c.on('open', () => { if (!this.link) this.begin('rtc'); });
        c.on('data', m => { try { this.recv(m, 'rtc'); } catch (e) { console.error(e); } });
        c.on('close', () => { if (this.link === 'rtc') this.lost(); });
        c.on('error', () => { if (this.link === 'rtc') this.lost(); });
      });
      peer.on('error', e => { if (e.type === 'unavailable-id') this.host(); });
    }
  },
  join(code) {
    code = (code || '').toUpperCase().trim();
    if (code.length !== 4) { toast('Wpisz 4-znakowy kod', '#ff8080'); return; }
    this.close(); this.reset(); this.isHost = false;
    this.code = code; this.gid = Math.random().toString(36).slice(2, 10);
    this.peerTopic = TOPIC + code + '/h';
    show('joinWait'); $('joinStatus').textContent = 'Łączenie z pokojem ' + code + '…';
    this.joinT = 15; this.waitT = 0;
    Relay.start(TOPIC + code + '/g/' + this.gid, m => this.recv(m, 'relay'), () => this.hello());
    if (window.Peer) {
      const peer = this.peer = new Peer({ debug: 0 });
      peer.on('open', () => {
        const c = this.conn = peer.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
        c.on('data', m => { try { this.recv(m, 'rtc'); } catch (e) { console.error(e); } });
        c.on('close', () => { if (this.link === 'rtc') this.lost(); });
        c.on('error', () => { if (this.link === 'rtc') this.lost(); });
      });
      peer.on('error', e => { this.rtcErr = e.type; });
    }
  },
  hello() { if (!this.isHost && !this.link) Relay.pub(this.peerTopic, { t: 'hello', gid: this.gid }); },

  // host: start the match on the chosen transport
  begin(via) {
    this.link = via; this.lastRecv = performance.now();
    if (via === 'rtc') Relay.stop();
    this.startMatch();
  },
  startMatch() {
    const seed = (Math.random() * 2 ** 31) | 0;
    this.startMsg = { t: 'start', seed };
    this.send(this.startMsg);
    startVs(seed);
    toast(this.link === 'rtc' ? 'Połączono bezpośrednio' : 'Połączono przez serwer', '#7dffb0', 1500);
  },
  startRematch() { this.startMatch(); },

  send(m) {
    if (!this.link) return;
    m._n = ++this.outQ;
    if (this.link === 'rtc') { if (this.conn && this.conn.open) { try { this.conn.send(m); } catch (e) {} } }
    else Relay.pub(this.peerTopic, m);
  },
  recv(m, via) {
    if (!m || typeof m !== 'object') return;
    if (this.link && via !== this.link) return;
    // host: guest announced itself through the relay
    if (m.t === 'hello') {
      if (!this.isHost) return;
      if (!this.link && !this.gid) {
        this.gid = String(m.gid).slice(0, 16); this.peerTopic = TOPIC + this.code + '/g/' + this.gid;
        $('hostStatus').textContent = 'Gracz dołącza…';
        this.waitT = 3.5; // give the direct connection a moment, then fall back to relay
      } else if (this.link === 'relay' && m.gid === this.gid && this.startMsg && state === 'countdown') {
        Relay.pub(this.peerTopic, this.startMsg); // guest missed the start message
      }
      return;
    }
    if (m._n) {
      if (m.t === 's') { if (m._n <= this.lastSnapQ) return; this.lastSnapQ = m._n; }
      else { if (this.seen.has(m._n)) return; this.seen.add(m._n); if (this.seen.size > 400) this.seen = new Set([...this.seen].slice(-200)); }
    }
    this.lastRecv = performance.now();
    switch (m.t) {
      case 'start':
        if (this.isHost) return;
        if (!this.link) {
          this.link = via;
          if (via === 'rtc') Relay.stop(); else { try { this.peer && this.peer.destroy(); } catch (e) {} this.peer = null; this.conn = null; }
          toast(via === 'rtc' ? 'Połączono bezpośrednio' : 'Połączono przez serwer', '#7dffb0', 1500);
        }
        startVs(m.seed); break;
      case 's': if (mode === 'vs' && me) opp = remoteFromSnap(m, opp); break;
      case 'g': if (me && state !== 'over') { me.pendingGarbage += Math.min(10, m.n | 0); toast('⚠ +' + m.n + ' od rywala', '#ff6b6b', 900); } break;
      case 'over': if (state === 'play' || state === 'countdown') endVs(true); break;
      case 'rematch':
        rematch.them = true;
        if (this.isHost && rematch.me) this.startRematch();
        break;
      case 'bye': this.lost(); break;
    }
  },
  lost() {
    if (!this.link) return;
    this.close();
    if (mode === 'vs' && state !== 'menu') { toast('Rozłączono z przeciwnikiem', '#ff8080', 2500); toMenu(); }
  },
  tick(dt) {
    // host waiting for direct connection before falling back to relay
    if (this.isHost && !this.link && this.waitT > 0) {
      this.waitT -= dt;
      if (this.waitT <= 0) this.begin('relay');
    }
    // guest: keep announcing, give up after a while
    if (!this.isHost && !this.link && this.joinT > 0) {
      this.joinT -= dt; this.waitT -= dt;
      if (this.waitT <= 0) { this.waitT = 1.5; this.hello(); }
      if (this.joinT <= 0) {
        $('joinStatus').textContent = (this.rtcErr === 'peer-unavailable' && !Relay.up())
          ? 'Nie ma pokoju ' + this.code + ' – sprawdź kod.'
          : !Relay.up() && !this.peer ? 'Brak połączenia z serwerem gry.' : 'Nie udało się połączyć z pokojem ' + this.code + '. Sprawdź kod i czy drugie urządzenie czeka w pokoju.';
      }
    }
    if (!this.link) return;
    const now = performance.now();
    if (now - this.lastRecv > 10000) { this.lost(); return; }
    this.hbT -= dt;
    if (this.hbT <= 0) { this.hbT = 1; this.send({ t: 'hb' }); }
    if (mode !== 'vs' || !me) return;
    this.sendT -= dt;
    if (this.sendT <= 0 && state === 'play') { this.sendT = this.link === 'rtc' ? .08 : .12; this.send(me.snapshot()); }
  },
  close() {
    if (this.link) this.send({ t: 'bye' });
    this.link = null; this.waitT = 0; this.joinT = 0; this.gid = '';
    const c = this.conn; this.conn = null;
    try { c && c.close(); } catch (e) {}
    try { this.peer && this.peer.destroy(); } catch (e) {}
    this.peer = null;
    Relay.stop(true);
  },
};

// ───────────────────────── input ─────────────────────────
const keys = new Set();
function updateInput() {
  if (!me) return;
  let d = 0;
  if (keys.has('ArrowLeft') || keys.has('KeyA') || btnHeld.L) d -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD') || btnHeld.R) d += 1;
  me.input = d;
}
window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') $('joinBtn').click(); return; }
  Sound.init();
  if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'Space', 'ArrowUp'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code); updateInput();
  if (state === 'play' && (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS')) me.drop();
  if (e.code === 'KeyP' || e.code === 'Escape') { if (state === 'play' && mode === 'solo') pause(); else if (state === 'paused') resume(); }
});
window.addEventListener('keyup', e => { keys.delete(e.code); updateInput(); });
window.addEventListener('blur', () => { keys.clear(); btnHeld.L = btnHeld.R = false; updateInput(); });

const btnHeld = { L: false, R: false };
function holdBtn(id, k) {
  const el = $(id);
  const on = e => { e.preventDefault(); Sound.init(); btnHeld[k] = true; el.classList.add('on'); updateInput(); };
  const off = e => { btnHeld[k] = false; el.classList.remove('on'); updateInput(); };
  el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
}
holdBtn('btnL', 'L'); holdBtn('btnR', 'R');
$('btnD').addEventListener('pointerdown', e => { e.preventDefault(); Sound.init(); if (state === 'play') me.drop(); });

// drag on canvas = rotate, tap = drop
let drag = null;
canvas.addEventListener('pointerdown', e => {
  Sound.init();
  if (state !== 'play' && state !== 'countdown') return;
  drag = { id: e.pointerId, x0: e.clientX, x: e.clientX, t: performance.now(), moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id || !me || state !== 'play') return;
  const dx = e.clientX - drag.x;
  drag.x = e.clientX;
  if (Math.abs(e.clientX - drag.x0) > 8) drag.moved = true;
  const k = 1 / (myView[2] * RING) * 1.1; // ~1 board radius of drag ≈ 1.1 rad
  me.angle += dx * k;
});
const endDrag = e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.moved && performance.now() - drag.t < 350 && state === 'play') me.drop();
  drag = null;
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', () => { drag = null; });

function pause() { if (state !== 'play') return; state = 'paused'; show('pause'); }
function resume() { if (state !== 'paused') return; state = 'play'; show(null); }
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'solo') pause(); });

// buttons
$('soloBtn').onclick = () => { Sound.init(); startSolo(); };
$('vsBtn').onclick = () => { Sound.init(); if (!Net.available()) { toast('Brak połączenia z internetem', '#ff8080'); return; } show('vsMenu'); };
$('vsBack').onclick = () => show('menu');
$('hostBtn').onclick = () => Net.host();
$('joinBtn').onclick = () => { Sound.init(); if (!Net.available()) { toast('Brak połączenia z internetem', '#ff8080'); return; } Net.join($('codeIn').value); };
$('hostCancel').onclick = $('joinCancel').onclick = () => { Net.close(); show('vsMenu'); };
$('pauseBtn').onclick = pause;
$('resumeBtn').onclick = resume;
$('quitBtn').onclick = toMenu;
$('menuBtn').onclick = toMenu;
$('againBtn').onclick = () => {
  if (mode === 'solo') { startSolo(); return; }
  if (!Net.link) { toast('Przeciwnik się rozłączył', '#ff8080'); toMenu(); return; }
  rematch.me = true; $('againBtn').textContent = 'Czekam na rywala…';
  Net.send({ t: 'rematch' });
  if (Net.isHost && rematch.them) Net.startRematch();
};
$('muteBtn').textContent = Sound.muted ? '🔇' : '🔊';
$('muteBtn').onclick = () => { Sound.muted = !Sound.muted; localStorage.setItem('kulki-muted', Sound.muted ? '1' : '0'); $('muteBtn').textContent = Sound.muted ? '🔇' : '🔊'; };
$('codeIn').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

// ?join=CODE from QR
const joinCode = new URLSearchParams(location.search).get('join');
if (joinCode) {
  history.replaceState(null, '', location.pathname);
  $('codeIn').value = joinCode.toUpperCase();
  const tryJoin = () => Net.available() ? Net.join(joinCode) : show('vsMenu');
  if (document.readyState === 'complete') tryJoin(); else window.addEventListener('load', tryJoin);
}

// ───────────────────────── main loop ─────────────────────────
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  step(dt, now);
  requestAnimationFrame(frame);
}
function step(dt, now) {
  if (state === 'countdown') {
    const before = Math.ceil(countdown); countdown -= dt;
    if (Math.ceil(countdown) !== before && countdown > 0) Sound.tone(440, .1, 'square', .06);
    if (countdown <= 0) { state = 'play'; Sound.tone(880, .2, 'square', .07); }
  }
  if (me && (state === 'play' || state === 'over')) me.update(dt);
  if (opp && opp.targetAngle !== undefined) {
    let d = opp.targetAngle - opp.angle; opp.angle += d * Math.min(1, dt * 15);
  }
  Net.tick(dt);
  if (me) { $('scoreTxt').textContent = me.score; $('levelTxt').textContent = me.level; }
  render(now / 1000);
}

function render(t) {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#121633'); bg.addColorStop(1, '#0a0c1e');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  if (!me) { drawAttract(t); return; }
  const top = 64, bottom = isTouch ? 92 : 16;
  const availH = H - top - bottom;
  if (mode === 'vs' && opp) {
    if (W > H * 1.15) { // landscape: side by side
      myView = fit(8, top, W * .6 - 12, availH);
      drawBoard(me, ...myView);
      const ov = fit(W * .6, top, W * .4 - 8, availH);
      drawBoard(opp, ...ov, { mini: true, label: 'RYWAL' });
    } else {
      const oh = availH * .3;
      const ov = fit(8, top, W - 16, oh);
      drawBoard(opp, ...ov, { mini: true, label: 'RYWAL' });
      myView = fit(8, top + oh + 4, W - 16, availH - oh - 4);
      drawBoard(me, ...myView);
    }
  } else {
    myView = fit(8, top, W - 16, availH);
    drawBoard(me, ...myView);
  }
  if (state === 'countdown') {
    const n = Math.ceil(countdown);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffd23f'; ctx.font = `900 ${Math.min(W, H) * .25}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(n > 0 ? n : 'START', W / 2, H / 2);
  }
  if (state === 'over' && mode === 'vs' && vsResult !== null) {
    ctx.fillStyle = vsResult ? '#ffd23f' : '#ff5a5a'; ctx.font = `900 ${Math.min(W, H) * .12}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(vsResult ? 'WYGRANA!' : 'PRZEGRANA', W / 2, H / 2);
  }
}

// menu background: slowly spinning decorative balls
const attract = Array.from({ length: 36 }, (_, i) => ({ a: Math.random() * 7, r: 60 + Math.random() * 120, c: i % 5, s: (Math.random() - .5) * .6 }));
function drawAttract(t) {
  const s = Math.min(W, H) / 480;
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.globalAlpha = .25;
  for (const o of attract) drawSprite(SPRITES[o.c], Math.cos(o.a + t * o.s) * o.r * 1.8, Math.sin(o.a + t * o.s) * o.r * 1.8, BR * 1.4);
  ctx.restore(); ctx.globalAlpha = 1;
}

requestAnimationFrame(frame);

// debug hook for automated testing
window.__kulki = { get me() { return me; }, get opp() { return opp; }, get state() { return state; }, Board, step: (dt, n = 1) => { for (let i = 0; i < n; i++) step(dt, performance.now()); }, Net };
})();
