/* Kukirin – endless scooter runner (2D sprites in a pseudo-3D park) */
(() => {
  'use strict';

  // ---------- assets ----------
  const NAMES = ['boost', 'girl_back', 'girl_front', 'girl_side', 'girl_push', 'clinic', 'boy_front', 'boy_hit', 'boy_run',
    'duck1', 'duck1_r', 'duck_fly', 'duck_fly_r', 'duck_flap1', 'duck_flap1_r',
    'coin1', 'coin2', 'coin3', 'shield', 'shield_glow', 'spit', 'splat',
    'cone', 'barrier', 'barrier_small', 'crate', 'barrel', 'trash', 'block', 'bench',
    'planter', 'sign', 'lamp', 'tree'];
  const IMG = {};

  function loadAll() {
    return Promise.all(NAMES.map(n => new Promise(res => {
      const im = new Image();
      im.onload = () => { IMG[n] = im; res(); };
      im.onerror = () => { console.warn('missing', n); res(); };
      im.src = 'assets/' + n + '.png';
    })));
  }

  // obstacle catalogue: h = height in world units, w = max width, jump = can be jumped over
  const OBST = {
    cone:          { h: 0.62, jump: true },
    barrier_small: { h: 0.70, jump: true, w: 1.0 },
    crate:         { h: 0.68, jump: true },
    block:         { h: 0.60, jump: true, w: 1.05 },
    barrier:       { h: 1.05, jump: false, w: 1.15 },
    bench:         { h: 0.85, jump: false, w: 1.25 },
    trash:         { h: 0.95, jump: false },
    barrel:        { h: 0.92, jump: false },
  };
  const LOW = ['cone', 'barrier_small', 'crate', 'block'];
  const TALL = ['barrier', 'bench', 'trash', 'barrel'];

  // ---------- canvas / projection ----------
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, DPR = 1, HOR = 0, K0 = 0, F = 0, CAMH = 0;
  const CAMB = 9, FAR = 62;
  let camX = 0;

  function resize() {
    const r = cv.getBoundingClientRect();
    W = r.width; H = r.height;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    HOR = H * 0.34;
    K0 = Math.min(W * 0.28, H * 0.14);
    F = K0 * CAMB;
    CAMH = (H * 0.80 - HOR) / K0;
  }
  window.addEventListener('resize', resize);

  // the road keeps climbing ahead of the player: a slope that gets a bit steeper further away
  const SLOPE = 0.06, CURVE = 0.0017;
  function hill(z) { return z > 0 ? z * (SLOPE + CURVE * z) : z * SLOPE; }
  function P(x, y, z) {
    const s = F / (z + CAMB);
    return { x: W / 2 + (x - camX) * s, y: HOR + (CAMH - y - hill(z)) * s, s };
  }

  // ---------- audio ----------
  let AC = null, master = null, muted = false;
  function initAudio() {
    if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(AC.destination);
      decodeHatfu();
    } catch (e) { AC = null; }
  }
  // recorded spit sample; silence before/after is trimmed after decoding
  let hatfuRaw = null, hatfuBuf = null, hatfuSrc = null;
  fetch('assets/spit.mp3').then(r => r.arrayBuffer()).then(b => { hatfuRaw = b; decodeHatfu(); }).catch(() => { });
  function decodeHatfu() {
    if (!AC || !hatfuRaw || hatfuBuf) return;
    const raw = hatfuRaw; hatfuRaw = null;
    AC.decodeAudioData(raw, buf => { hatfuBuf = trimSilence(buf); }, () => { });
  }
  function trimSilence(buf) {
    const sr = buf.sampleRate, n = buf.length, chs = [];
    for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
    let peak = 0;
    for (const d of chs) for (let i = 0; i < n; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; }
    const thr = peak * 0.015, loud = i => chs.some(d => Math.abs(d[i]) > thr);
    let a = 0, b = n - 1;
    while (a < n && !loud(a)) a++;
    while (b > a && !loud(b)) b--;
    a = Math.max(0, a - Math.round(sr * 0.008));
    b = Math.min(n - 1, b + Math.round(sr * 0.04));
    const len = b - a + 1, fade = Math.min(len, Math.round(sr * 0.03));
    const out = AC.createBuffer(chs.length, len, sr);
    chs.forEach((d, c) => {
      const o = out.getChannelData(c);
      for (let i = 0; i < len; i++) o[i] = d[a + i];
      for (let i = 0; i < fade; i++) o[len - 1 - i] *= i / fade;
    });
    window.__spitTrim = { from: +(a / sr).toFixed(3), to: +(b / sr).toFixed(3), orig: +(n / sr).toFixed(3) };
    return out;
  }
  function playHatfu() {
    if (!AC || muted || !hatfuBuf) return false;
    try { if (hatfuSrc) hatfuSrc.stop(); } catch (e) { }
    const s = AC.createBufferSource(), g = AC.createGain();
    s.buffer = hatfuBuf; g.gain.value = 1.4;
    s.connect(g); g.connect(master); s.start();
    hatfuSrc = s;
    return true;
  }
  function tone(f0, f1, dur, type = 'sine', vol = 0.3, delay = 0) {
    if (!AC || muted) return;
    const t = AC.currentTime + delay;
    const o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  let noiseBuf = null;
  function noise(dur, freq, q = 1, vol = 0.4, type = 'bandpass', delay = 0) {
    if (!AC || muted) return;
    if (!noiseBuf) {
      noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = AC.currentTime + delay;
    const s = AC.createBufferSource(); s.buffer = noiseBuf;
    const f = AC.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = AC.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
  }
  const SFX = {
    spit() { if (playHatfu()) return; noise(0.16, 2400, 1.5, 0.5); noise(0.08, 900, 2, 0.3, 'bandpass', 0.02); tone(500, 180, 0.12, 'triangle', 0.15); },
    coin() { tone(988, 988, 0.07, 'square', 0.08); tone(1319, 1319, 0.16, 'square', 0.08, 0.06); },
    jump() { tone(300, 700, 0.18, 'sine', 0.2); },
    land() { noise(0.06, 400, 1, 0.15, 'lowpass'); },
    hit() { tone(180, 50, 0.4, 'square', 0.25); noise(0.3, 600, 0.7, 0.5, 'lowpass'); },
    splat() { noise(0.22, 700, 0.8, 0.6, 'lowpass'); tone(420, 120, 0.3, 'sawtooth', 0.12, 0.05); },
    shield() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.12, 'triangle', 0.15, i * 0.06)); },
    block() { tone(900, 300, 0.25, 'triangle', 0.2); noise(0.15, 3000, 1, 0.2); },
    quack() { tone(620, 380, 0.09, 'sawtooth', 0.12); tone(600, 360, 0.11, 'sawtooth', 0.12, 0.12); },
    whoosh() { noise(0.2, 1200, 0.6, 0.18); },
    boost() { tone(180, 900, 0.45, 'sawtooth', 0.12); tone(240, 1200, 0.5, 'square', 0.06, 0.05); noise(0.5, 1800, 0.5, 0.25); },
    boostEnd() { tone(700, 200, 0.3, 'triangle', 0.15); },
    crash() { noise(0.25, 500, 0.8, 0.5, 'lowpass'); tone(260, 90, 0.2, 'square', 0.12); },
  };
  function buzz(ms) { if (navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { } }

  // ---------- game state ----------
  const $ = id => document.getElementById(id);
  const ui = {
    hud: $('hud'), score: $('scoreBox'), dist: $('distBox'), coin: $('coinTxt'), boys: $('boyTxt'),
    boost: $('boostBar'), boostFill: $('boostFill'), shield: $('shieldIco'), pluj: $('plujBtn'), cd: $('plujCd'), toast: $('toast'),
    menu: $('menu'), pause: $('pause'), over: $('over'), loading: $('loading'),
  };
  let best = +(localStorage.getItem('kukirin_best') || 0);

  let state = 'loading';
  let G; // run data
  const SPIT_CD = 0.38;

  function newRun() {
    G = {
      t: 0, dist: 0, speed: 12, coins: 0, boys: 0, scoreBonus: 0,
      player: { lane: 0, x: 0, y: 0, vy: 0, tilt: 0, spitT: 0, shield: false, inv: 0, crashT: 0, rot: 0 },
      ents: [], deco: [], spits: [], parts: [], texts: [],
      nextRow: 30, nextDeco: 0, nextTree: 0, nextLamp: 0, boyTimer: 9, spitCd: 0,
      lastMilestone: 0, sinceShield: 0, sinceBoost: 0, boostMul: 1, camT: 0, introT: 0,
    };
    // pre-populate scenery so the park is not empty at start
    for (let z = -2; z < FAR; z += 1) {
      spawnScenery(z);
    }
    // the rehab clinic the girl leaves at the start, on the right side of the road
    G.deco = G.deco.filter(d => !(d.x > 0 && d.z < CLINIC.z + 2.5));
    G.clinic = { kind: 'clinic', x: CLINIC.x, z: CLINIC.z, h: CLINIC.h };
    G.deco.push(G.clinic);
  }
  // clinic: 800x660 sprite, front at z, left edge just behind the sidewalk
  const CLINIC = { z: 13, h: 4.6 };
  CLINIC.w = CLINIC.h * 800 / 660;
  CLINIC.x = 2.6 + CLINIC.w / 2;
  const DOOR_X = 2.6 + CLINIC.w * 0.31;
  const MENU_CAM = 4.05;
  function menuPose() {
    const p = G.player;
    p.img = 'girl_front'; p.flip = false; p.x = DOOR_X - 0.45; p.z = CLINIC.z - 0.8; p.y = 0;
    G.camT = MENU_CAM;
  }
  const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const lerp = (a, b, k) => a + (b - a) * k;
  // cutscene: walk out of the clinic, hop on the scooter, ride onto the road
  const IA = 1.3, IB = 2.2, IC = 3.3;
  function updateIntro(dt) {
    const g = G, p = g.player;
    g.introT += dt; g.t += dt;
    const t = g.introT, x0 = DOOR_X - 0.45, z0 = CLINIC.z - 0.8;
    if (t < IA) {
      const k = ease(t / IA);
      p.img = 'girl_front'; p.flip = false;
      p.x = lerp(x0, 2.2, k); p.z = lerp(z0, 7.2, k);
      p.y = Math.abs(Math.sin(t * 8)) * 0.07;
    } else if (t < IB) {
      const k = (t - IA) / (IB - IA);
      p.img = k < 0.45 ? 'girl_push' : 'girl_side'; p.flip = true;
      p.x = lerp(2.2, 0.35, ease(k)); p.z = lerp(7.2, 2.4, k);
      p.y = k < 0.4 ? Math.sin(k / 0.4 * Math.PI) * 0.4 : 0;
      if (!g.hopped && k > 0.05) { g.hopped = true; SFX.jump(); }
    } else {
      const k = ease(Math.min(1, (t - IB) / (IC - IB)));
      p.img = 'girl_back'; p.flip = false;
      p.x = lerp(0.35, 0, k); p.z = lerp(2.4, 0, k); p.y = 0;
      g.speed = 12 * k;
    }
    g.camT = MENU_CAM * (1 - ease(clamp((t - IA * 0.6) / (IC - IA * 0.6), 0, 1)));
    camX += (g.camT - camX) * Math.min(1, dt * 8);
    const mv = t < IB ? 0 : g.speed * dt;
    g.dist += mv;
    g.nextDeco -= mv; while (g.nextDeco <= 0) { spawnScenery(FAR + g.nextDeco); g.nextDeco += 1; }
    for (const d of g.deco) d.z -= mv;
    g.deco = g.deco.filter(d => d.z > -3);
    if (t >= IC) {
      p.img = null; p.x = 0; p.z = 0; p.lane = 0;
      state = 'play';
      show(ui.hud, true); show(ui.pluj, true);
      lastHud = '';
      toast('Jedziemy! 🛴', 900);
    }
  }

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[(Math.random() * a.length) | 0];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---------- spawning ----------
  let sceneryAcc = 0;
  function spawnScenery(z) {
    // trees beyond the fence (both sides), lamps & props on the sidewalks
    const g = G;
    if (Math.random() < 0.55) g.deco.push({ kind: 'tree', x: -rnd(3.4, 5.2), z: z + rnd(0, 1), h: rnd(4, 5.4), flip: Math.random() < .5 });
    if (Math.random() < 0.55) g.deco.push({ kind: 'tree', x: rnd(3.4, 5.2), z: z + rnd(0, 1), h: rnd(4, 5.4), flip: Math.random() < .5 });
    sceneryAcc++;
    if (sceneryAcc % 12 === 0) {
      g.deco.push({ kind: 'lamp', x: -2.35, z, h: 2.9 });
      g.deco.push({ kind: 'lamp', x: 2.35, z: z + 6, h: 2.9 });
    }
    if (Math.random() < 0.09) {
      const side = Math.random() < .5 ? -1 : 1;
      const k = pick(['bench', 'planter', 'trash', 'sign', 'bench']);
      const h = { bench: 0.85, planter: 0.75, trash: 0.95, sign: 2.0 }[k];
      g.deco.push({ kind: k, x: side * (k === 'sign' ? 1.85 : 2.05), z: z + 0.5, h });
    }
  }

  function addObstacle(type, lane, z) {
    const o = OBST[type];
    G.ents.push({ t: 'obs', img: type, x: lane, z, pz: z, h: o.h, w: o.w || 9, jump: o.jump, done: false });
  }

  function spawnRow() {
    const g = G, z = FAR - 2;
    const lanes = [-1, 0, 1];
    const hard = clamp(g.dist / 2500, 0, 1);
    const nBlock = Math.random() < 0.35 + hard * 0.35 ? 2 : 1;
    // shuffle
    for (let i = 2; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0;[lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
    const blocked = lanes.slice(0, nBlock), free = lanes.slice(nBlock);

    for (const L of blocked) {
      const r = Math.random();
      if (r < 0.18) {
        // a duck waddling across
        const dir = Math.random() < .5 ? -1 : 1;
        g.ents.push({ t: 'duck', x: L, z, pz: z, h: 0.5, vx: dir * rnd(0.5, 0.9), fly: false, vy: 0, y: 0, jump: true, done: false, ph: Math.random() * 6 });
      } else if (r < 0.62) addObstacle(pick(LOW), L, z);
      else addObstacle(pick(TALL), L, z);
    }
    // sometimes stack a second obstacle behind for variety
    if (Math.random() < 0.2 + hard * 0.2) addObstacle(pick(LOW), pick(blocked), z + 3);

    // coins
    const cl = pick(free);
    if (Math.random() < 0.6) {
      for (let i = 0; i < 6; i++) g.ents.push({ t: 'coin', x: cl, z: z - 6 + i * 1.5, pz: 0, y: 0.55, h: 0.45 });
    } else if (Math.random() < 0.5) {
      // coin arc above a low obstacle
      const low = g.ents.find(e => e.t === 'obs' && e.jump && e.z === z);
      if (low) for (let i = 0; i < 5; i++) {
        const k = (i - 2) / 2;
        g.ents.push({ t: 'coin', x: low.x, z: z + k * 2.2, pz: 0, y: 0.55 + (1 - k * k) * 0.9, h: 0.45 });
      }
    }
    // shield
    g.sinceShield++;
    if (!g.player.shield && g.sinceShield > 14 && Math.random() < 0.25) {
      g.sinceShield = 0;
      g.ents.push({ t: 'shield', x: pick(free), z: z + 1.5, pz: 0, y: 0.6, h: 0.65 });
    }
    // rare wheelie booster
    g.sinceBoost++;
    if (!(g.player.boost > 0) && g.sinceBoost > 30 && Math.random() < 0.15) {
      g.sinceBoost = 0;
      g.ents.push({ t: 'boost', x: pick(free), z: z + 3, pz: 0, y: 0.65, h: 0.8 });
    }
  }

  const BOOST_TIME = 5;
  function startBoost() {
    const p = G.player;
    p.boost = BOOST_TIME;
    SFX.boost(); buzz(50);
    toast('WHEELIE! 🔥', 1200);
  }
  // knock things out of the way while boosting
  function smash(e) {
    const g = G, p = g.player;
    const side = e.x >= p.x ? 1 : -1;
    if (e.t === 'boy') {
      e.st = 'hit'; e.vy = 5; e.slide = 9;
      g.boys++; g.scoreBonus += 100;
      SFX.splat(); floatText(e.x, 2.4, e.z, '+100', '#b8ff8a');
    } else if (e.t === 'duck') {
      e.fly = true; e.vy = 5; e.vx = side * 2; SFX.quack();
    } else {
      e.fly = true; e.y = 0; e.vy = rnd(5, 7); e.vx = side * rnd(2.5, 4.5); e.spin = side * rnd(5, 9); e.rot = 0;
      SFX.crash(); g.scoreBonus += 20; floatText(e.x, 1.2, e.z, '+20', '#ffd84a');
    }
    burst(e.x, 0.6, e.z, '#ffb347', 12, 5);
    buzz(25);
  }

  function spawnBoy() {
    const g = G;
    const lane = Math.random() < 0.6 ? g.player.lane : pick([-1, 0, 1]);
    g.ents.push({ t: 'boy', st: 'run', x: lane, tx: lane, z: FAR - 4, pz: FAR - 4, h: 2.15, run: rnd(3, 5), ph: 0, think: 1, y: 0, vy: 0, rot: 0, done: false });
    SFX.whoosh();
    toast('Uwaga! Brokuł! 🥦', 1100);
  }

  // ---------- actions ----------
  function move(d) {
    if (state !== 'play') return;
    const p = G.player, n = clamp(p.lane + d, -1, 1);
    if (n !== p.lane) { p.lane = n; p.tilt = d; SFX.whoosh(); }
  }
  function jump() {
    if (state !== 'play') return;
    const p = G.player;
    if (p.y <= 0.001) { p.vy = 6.4; SFX.jump(); }
  }
  function dive() {
    if (state !== 'play') return;
    const p = G.player;
    if (p.y > 0.05) p.vy = Math.min(p.vy, -9);
  }
  function spit() {
    if (state !== 'play') return;
    if (G.spitCd > 0) return;
    const p = G.player;
    G.spitCd = SPIT_CD;
    p.spitT = 0.25;
    G.spits.push({ x: p.x, y: p.y + 1.75, z: 0.4, vz: 24, vy: 1.6, life: 1.6 });
    SFX.spit();
    ui.pluj.classList.add('down'); setTimeout(() => ui.pluj.classList.remove('down'), 90);
  }

  // ---------- update ----------
  function hurt(cause) {
    const p = G.player;
    if (p.inv > 0 || p.boost > 0) return;
    if (p.shield) {
      p.shield = false; p.inv = 1.3;
      SFX.block(); buzz(60);
      toast('Tarcza uratowała!', 900);
      burst(p.x, 1, 0.5, '#7fd3ff', 18);
      return;
    }
    SFX.hit(); buzz([80, 40, 120]);
    state = 'crash';
    p.crashT = 0; p.vy = 5;
    G.crashCause = cause;
  }

  function burst(x, y, z, color, n, spd = 4) {
    for (let i = 0; i < n; i++) {
      G.parts.push({ x, y, z, vx: rnd(-1, 1) * spd * 0.4, vy: rnd(0.5, 1.5) * spd * 0.6, vz: rnd(-1, 1) * spd * 0.4, life: rnd(0.4, 0.8), c: color, r: rnd(0.04, 0.09) });
    }
  }
  function floatText(x, y, z, text, color) {
    const q = P(x, y, z);
    G.texts.push({ x: q.x, y: q.y, text, color, life: 1 });
  }

  function update(dt) {
    const g = G, p = g.player;
    const playing = state === 'play';

    if (playing) {
      g.t += dt;
      g.boostMul += ((p.boost > 0 ? 1.9 : 1) - g.boostMul) * Math.min(1, dt * 5);
      g.speed = (12 + Math.min(20, g.t * 0.22)) * g.boostMul;
      if (p.boost > 0) {
        p.boost -= dt;
        if (Math.random() < 0.7) g.parts.push({ x: p.x + rnd(-0.15, 0.15), y: 0.05, z: -0.2, vx: rnd(-1, 1), vy: rnd(1, 2.5), vz: rnd(-2, 0), life: rnd(0.2, 0.4), c: pick(['#ffd84a', '#ff9a1f', '#fff3b0']), r: rnd(0.03, 0.06) });
        if (p.boost <= 0) { p.boost = 0; p.inv = Math.max(p.inv, 0.9); SFX.boostEnd(); }
      }
    } else if (state === 'crash') {
      g.speed = Math.max(0, g.speed - dt * 30);
    }
    const mv = g.speed * dt;
    g.dist += mv;

    // player
    p.x += (p.lane - p.x) * Math.min(1, dt * 13);
    p.tilt += (0 - p.tilt) * Math.min(1, dt * 6);
    if (state === 'crash') {
      p.crashT += dt; p.rot += dt * 9;
      p.vy -= 16 * dt; p.y = Math.max(0, p.y + p.vy * dt);
      if (p.crashT > 1.1) gameOver();
    } else {
      const wasAir = p.y > 0;
      p.vy -= 18 * dt; p.y += p.vy * dt;
      if (p.y <= 0) { p.y = 0; p.vy = 0; if (wasAir) SFX.land(); }
    }
    p.spitT = Math.max(0, p.spitT - dt);
    p.inv = Math.max(0, p.inv - dt);
    g.spitCd = Math.max(0, g.spitCd - dt);
    camX += (p.x * 0.45 - camX) * Math.min(1, dt * 6);

    // spawning
    if (playing) {
      g.nextRow -= mv;
      if (g.nextRow <= 0) {
        spawnRow();
        const minGap = Math.max(8, g.speed * 0.55);
        g.nextRow = rnd(minGap, minGap + 7 - clamp(g.dist / 800, 0, 4));
      }
      g.boyTimer -= dt;
      if (g.boyTimer <= 0) {
        spawnBoy();
        g.boyTimer = rnd(4.5, 9) * (1 - clamp(g.t / 400, 0, 0.45));
      }
      const m = Math.floor(g.dist / 500) * 500;
      if (m > g.lastMilestone) { g.lastMilestone = m; toast(m + ' m! 🛴', 1000); }
    }
    g.nextDeco -= mv;
    while (g.nextDeco <= 0) { spawnScenery(FAR + g.nextDeco); g.nextDeco += 1; }

    // scenery
    for (const d of g.deco) d.z -= mv;
    g.deco = g.deco.filter(d => d.z > -3);

    // entities
    for (const e of g.ents) {
      e.pz = e.z;
      e.z -= mv;
      if (e.t === 'coin' || e.t === 'shield' || e.t === 'boost') {
        if (!e.got && Math.abs(e.z) < 0.6 && Math.abs(e.x - p.x) < 0.5 && Math.abs((e.y) - (p.y + 0.6)) < 1.0 && state === 'play') {
          e.got = true;
          if (e.t === 'coin') { g.coins++; SFX.coin(); burst(e.x, e.y, e.z, '#ffd84a', 6, 3); }
          else if (e.t === 'shield') { p.shield = true; SFX.shield(); toast('Tarcza!', 800); burst(e.x, e.y, e.z, '#7fd3ff', 14, 3); }
          else { startBoost(); burst(e.x, e.y, e.z, '#ffb347', 20, 4); }
        }
      } else if (e.t === 'obs' && e.fly) {
        e.vy -= 14 * dt; e.y += e.vy * dt; e.x += e.vx * dt; e.rot += e.spin * dt; e.z += 5 * dt;
      } else if (e.t === 'duck') {
        e.ph += dt * 10;
        if (!e.fly) {
          e.x += e.vx * dt;
          if (e.x > 1.2) { e.x = 1.2; e.vx = -Math.abs(e.vx); }
          if (e.x < -1.2) { e.x = -1.2; e.vx = Math.abs(e.vx); }
          if (e.z < 9 && e.z > 3 && !e.decided) { e.decided = true; if (Math.random() < 0.25) { e.fly = true; e.vy = 2.5; SFX.quack(); } }
        } else {
          e.y += e.vy * dt; e.vy += 2 * dt; e.x += e.vx * 1.5 * dt;
        }
      } else if (e.t === 'boy') {
        if (e.st === 'run') {
          e.z -= e.run * dt;
          e.ph += dt * (8 + g.speed * 0.2);
          e.think -= dt;
          if (e.think <= 0 && e.z > 10) { e.think = rnd(0.8, 1.6); e.tx = p.lane; }
          e.x += (e.tx - e.x) * Math.min(1, dt * 3);
        } else {
          e.vy -= 14 * dt; e.y = Math.max(0, e.y + e.vy * dt);
          e.rot = Math.min(1, e.rot + dt * 4);
          e.z += e.slide * dt; e.slide *= 0.94;
        }
      }
      // collisions with the player (crossing the player's plane this frame)
      if (state === 'play' && !e.done && ((e.t === 'obs' && !e.fly) || e.t === 'duck' || (e.t === 'boy' && e.st === 'run')) && e.z <= 0.35 && e.pz >= -0.35) {
        const dx = Math.abs(e.x - p.x);
        if (dx < 0.55) {
          let hit = true;
          if (e.jump && p.y > (e.y || 0) + e.h * 0.8) hit = false;
          if (e.t === 'duck' && e.fly && e.y > 0.6) hit = false;
          if (hit) { e.done = true; if (p.boost > 0) smash(e); else hurt(e.t); }
        }
      }
      if (e.z < -0.35) e.done = true;
    }
    g.ents = g.ents.filter(e => e.z > -3 && !e.got && !(e.t === 'duck' && e.y > 6) && !(e.t === 'obs' && e.fly && e.y < -0.3));

    // spit projectiles
    for (const s of g.spits) {
      const pz = s.z;
      s.z += s.vz * dt; s.vy -= 3.2 * dt; s.y += s.vy * dt; s.life -= dt;
      for (const e of g.ents) {
        if (s.dead) break;
        if (e.t === 'boy' && e.st === 'run' && Math.abs(e.x - s.x) < 0.6 && e.z > pz - 1.2 && e.z < s.z + 1.2) {
          e.st = 'hit'; e.vy = 3.5; e.slide = 6; s.dead = true;
          g.boys++; g.scoreBonus += 100;
          SFX.splat(); buzz(30);
          burst(e.x, 1.6, e.z, '#9fe07a', 16, 5);
          floatText(e.x, 2.4, e.z, '+100', '#b8ff8a');
          g.ents.push({ t: 'decal', x: e.x, z: e.z, pz: 0, h: 0.1 });
        } else if (e.t === 'duck' && !e.fly && Math.abs(e.x - s.x) < 0.5 && e.z > pz - 1 && e.z < s.z + 1 && s.y < 1) {
          e.fly = true; e.vy = 3; e.vx *= 1.5; s.dead = true; SFX.quack(); g.scoreBonus += 10;
          floatText(e.x, 1, e.z, 'kwa!', '#fff');
        }
      }
      if (!s.dead && (s.y < 0 || s.life <= 0)) {
        s.dead = true;
        if (s.y < 0) g.ents.push({ t: 'decal', x: s.x, z: s.z, pz: 0, h: 0.1, small: true });
      }
    }
    g.spits = g.spits.filter(s => !s.dead);

    // particles
    for (const q of g.parts) {
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt - mv; q.vy -= 9 * dt; q.life -= dt;
    }
    g.parts = g.parts.filter(q => q.life > 0 && q.y > -0.2);
    for (const t of g.texts) { t.y -= 40 * dt; t.life -= dt; }
    g.texts = g.texts.filter(t => t.life > 0);
  }

  // ---------- render ----------
  // ground strip between x0..x1 from za to zb, subdivided so it follows the hill curve
  function zSteps(za, zb) {
    const n = Math.max(1, Math.ceil((zb - za) / 2.5)), out = [];
    for (let i = 0; i <= n; i++) out.push(za + (zb - za) * i / n);
    return out;
  }
  function quad(x0, x1, za, zb, y = 0) {
    const zs = zSteps(za, zb);
    ctx.beginPath();
    zs.forEach((z, i) => { const p = P(x0, y, z); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
    for (let i = zs.length - 1; i >= 0; i--) { const p = P(x1, y, zs[i]); ctx.lineTo(p.x, p.y); }
    ctx.closePath();
  }
  function line3(x, y, za, zb) {
    zSteps(za, zb).forEach((z, i) => { const p = P(x, y, z); i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); });
  }

  let skyGrad = null, skyFor = 0;
  function drawBackground() {
    // the visible horizon is the top of the hill the road climbs to
    const TOP = P(0, 0, FAR).y;
    if (!skyGrad || skyFor !== TOP) {
      skyGrad = ctx.createLinearGradient(0, 0, 0, TOP + 20);
      skyGrad.addColorStop(0, '#8fc8ee'); skyGrad.addColorStop(1, '#eef7f1');
      skyFor = TOP;
    }
    ctx.fillStyle = skyGrad; ctx.fillRect(0, 0, W, TOP + 2);
    // grass
    const gg = ctx.createLinearGradient(0, TOP, 0, H);
    gg.addColorStop(0, '#9dbb86'); gg.addColorStop(0.25, '#5f8f45'); gg.addColorStop(1, '#3f6e2e');
    ctx.fillStyle = gg; ctx.fillRect(0, TOP, W, H - TOP);
  }

  // static tree line on the hilltop, drawn over the far end of the road to hide where it stops
  function drawTreeWall(TOP) {
    const t = IMG.tree;
    if (!t) return;
    const th = H * 0.095, tw = th * t.width / t.height;
    const off = (-camX * 6) % tw;
    const base = TOP + th * 0.32;
    // keep a gap where the road crests the hill so no trunks sit on the road
    const c = P(0, 0, FAR), gap = Math.max(tw * 0.9, 3.4 * c.s);
    const clear = x => x + tw * 0.82 < c.x - gap / 2 || x + tw * 0.18 > c.x + gap / 2;
    ctx.globalAlpha = 0.6;
    for (let x = -tw + off + tw * 0.27; x < W + tw; x += tw * 0.5) if (clear(x)) ctx.drawImage(t, x, base - th * 1.12, tw, th);
    ctx.globalAlpha = 0.92;
    for (let x = -tw + off; x < W + tw; x += tw * 0.5) if (clear(x)) ctx.drawImage(t, x, base - th, tw, th);
    ctx.globalAlpha = 1;
  }

  function drawGround() {
    const g = G, Z0 = -2.5, Z1 = FAR;
    // sidewalks
    ctx.fillStyle = '#b8b2a7'; quad(-2.75, -1.62, Z0, Z1); ctx.fill(); quad(1.62, 2.75, Z0, Z1); ctx.fill();
    // brick edge under fence
    ctx.fillStyle = '#a2523b'; quad(-2.95, -2.75, Z0, Z1); ctx.fill(); quad(2.75, 2.95, Z0, Z1); ctx.fill();
    // curbs
    ctx.fillStyle = '#8f8a82'; quad(-1.62, -1.5, Z0, Z1); ctx.fill(); quad(1.5, 1.62, Z0, Z1); ctx.fill();
    // road
    ctx.fillStyle = '#585b62'; quad(-1.5, 1.5, Z0, Z1); ctx.fill();

    // alternating cells -> sense of speed
    const off = g.dist % 2;
    ctx.fillStyle = 'rgba(0,0,0,0.045)';
    for (let z = -off - 2; z < Z1; z += 2) { quad(-1.5, 1.5, Math.max(Z0, z), z + 1); ctx.fill(); }
    // sidewalk tile joints
    ctx.strokeStyle = 'rgba(90,85,78,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath();
    const toff = g.dist % 1.1;
    for (let z = -toff; z < 40; z += 1.1) {
      if (z < Z0) continue;
      let a = P(-2.75, 0, z), b = P(-1.62, 0, z); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      a = P(1.62, 0, z); b = P(2.75, 0, z); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    }
    line3(-2.18, 0, Z0, Z1); line3(2.18, 0, Z0, Z1);
    ctx.stroke();

    // paved forecourt in front of the clinic
    const gap = fenceGap(1);
    if (gap && gap[1] > Z0) {
      ctx.fillStyle = '#c9c2b6'; quad(2.75, CLINIC.x + CLINIC.w / 2, Math.max(Z0, gap[0]), gap[1]); ctx.fill();
      ctx.strokeStyle = 'rgba(90,85,78,0.35)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let z = gap[0] + 0.9; z < gap[1]; z += 0.9) if (z > Z0) { const a = P(2.75, 0, z), b = P(CLINIC.x + CLINIC.w / 2, 0, z); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
      ctx.stroke();
    }
    // road edge lines
    ctx.fillStyle = '#eceae4';
    quad(-1.47, -1.39, Z0, Z1); ctx.fill(); quad(1.39, 1.47, Z0, Z1); ctx.fill();
    // lane dashes
    ctx.fillStyle = 'rgba(240,240,235,0.85)';
    const doff = g.dist % 3.2;
    for (let z = -doff - 3.2; z < Z1; z += 3.2) {
      const za = Math.max(Z0, z), zb = z + 1.5;
      if (zb < Z0) continue;
      quad(-0.53, -0.47, za, zb); ctx.fill(); quad(0.47, 0.53, za, zb); ctx.fill();
    }
    // chevrons in the middle lane
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    const coff = g.dist % 2.4;
    for (let z = 3 - coff; z < 30; z += 2.4) {
      const p1 = P(-0.22, 0, z), p2 = P(0, 0, z + 0.45), p3 = P(0.22, 0, z);
      ctx.lineWidth = Math.max(1, p2.s * 0.07);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.stroke();
    }
    // horizon haze
    const TOP = P(0, 0, FAR).y;
    drawTreeWall(TOP);
    const hz = ctx.createLinearGradient(0, TOP - 4, 0, TOP + H * 0.06);
    hz.addColorStop(0, 'rgba(225,238,232,0.55)'); hz.addColorStop(1, 'rgba(225,238,232,0)');
    ctx.fillStyle = hz; ctx.fillRect(0, TOP - 4, W, H * 0.06 + 4);
  }

  function fenceGap(side) {
    const c = G.clinic;
    return side > 0 && c && c.z > -3 ? [c.z - 6.5, c.z + 0.3] : null;
  }
  function drawFence(side) {
    const x = side * 2.85, off = G.dist % 0.55, gap = fenceGap(side);
    const inGap = z => gap && z > gap[0] && z < gap[1];
    ctx.strokeStyle = '#2c3348';
    ctx.beginPath();
    for (let z = -off - 2; z < FAR - 4; z += 0.55) {
      if (z < -2.4 || inGap(z)) continue;
      const b = P(x, 0.05, z), t = P(x, 1.05, z);
      ctx.moveTo(b.x, b.y); ctx.lineTo(t.x, t.y);
    }
    ctx.lineWidth = 1.6; ctx.stroke();
    // rails
    ctx.lineWidth = 2.5;
    for (const y of [0.95, 0.25]) {
      ctx.beginPath();
      if (!gap) line3(x, y, -2.4, FAR - 4);
      else {
        if (gap[0] > -2.4) line3(x, y, -2.4, gap[0]);
        line3(x, y, Math.max(-2.4, gap[1]), FAR - 4);
      }
      ctx.stroke();
    }
    // posts
    ctx.fillStyle = '#232a3c';
    const poff = G.dist % 4.4;
    const posts = [];
    for (let z = -poff - 2; z < FAR - 6; z += 4.4) if (z >= -2.4 && !inGap(z)) posts.push(z);
    if (gap) posts.push(gap[0], gap[1]);
    for (const z of posts) {
      if (z < -2.4) continue;
      const b = P(x, 0, z), t = P(x, 1.2, z);
      const w = Math.max(2, b.s * 0.09);
      ctx.fillRect(b.x - w / 2, t.y, w, b.y - t.y);
      ctx.beginPath(); ctx.arc(b.x, t.y, w * 0.75, 0, 7); ctx.fill();
    }
  }

  function fogA(z) { return clamp((FAR - 2 - z) / 14, 0, 1); }

  function sprite(img, x, y, z, h, opt = {}) {
    if (!img) return;
    const q = P(x, y, z);
    const ph = h * q.s, pw = ph * img.width / img.height;
    if (ph < 0.8) return;
    ctx.save();
    ctx.globalAlpha = (opt.alpha ?? 1) * fogA(z);
    ctx.translate(q.x, q.y);
    if (opt.rot) ctx.rotate(opt.rot);
    const sx = (opt.flip ? -1 : 1) * (opt.sx || 1), sy = opt.sy || 1;
    ctx.scale(sx, sy);
    ctx.drawImage(img, -pw / 2, -ph, pw, ph);
    ctx.restore();
  }
  function shadow(x, z, r, a = 0.28) {
    const q = P(x, 0, z);
    ctx.globalAlpha = a * fogA(z);
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(q.x, q.y, r * q.s, r * q.s * 0.28, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawDeco(d) {
    const img = IMG[d.kind];
    if (d.kind === 'tree') shadow(d.x, d.z, 1.1, 0.2);
    sprite(img, d.x, 0, d.z, d.h, { flip: d.flip });
  }

  function drawEnt(e) {
    const g = G;
    switch (e.t) {
      case 'decal': {
        const img = IMG.splat; if (!img) return;
        const q = P(e.x, 0, e.z), sz = (e.small ? 0.35 : 0.9) * q.s;
        ctx.globalAlpha = 0.8 * fogA(e.z);
        ctx.drawImage(img, q.x - sz / 2, q.y - sz * 0.15, sz, sz * 0.3);
        ctx.globalAlpha = 1;
        break;
      }
      case 'obs':
        if (!e.fly) shadow(e.x, e.z, 0.45);
        sprite(IMG[e.img], e.x, e.y || 0, e.z, e.h, { rot: e.rot || 0 });
        break;
      case 'boost': {
        const q = P(e.x, e.y + 0.2, e.z), r = q.s * (0.75 + Math.sin(g.t * 8) * 0.08);
        ctx.globalAlpha = 0.35 * fogA(e.z);
        const gl = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
        gl.addColorStop(0, 'rgba(255,220,90,1)'); gl.addColorStop(1, 'rgba(255,140,30,0)');
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
        shadow(e.x, e.z, 0.22, 0.2);
        sprite(IMG.boost, e.x, e.y - 0.2 + Math.sin(g.t * 5) * 0.1, e.z, e.h, { rot: Math.sin(g.t * 3) * 0.15 });
        break;
      }
      case 'coin': {
        const fr = ['coin1', 'coin2', 'coin3', 'coin2'][Math.floor(g.t * 10 + e.z) & 3];
        shadow(e.x, e.z, 0.15, 0.18);
        sprite(IMG[fr], e.x, e.y - 0.2, e.z, e.h, { flip: Math.floor(g.t * 10 + e.z) % 4 === 3 });
        break;
      }
      case 'shield':
        shadow(e.x, e.z, 0.2, 0.18);
        sprite(IMG.shield_glow, e.x, e.y - 0.2 + Math.sin(g.t * 4) * 0.08, e.z, e.h);
        break;
      case 'duck': {
        const right = e.vx > 0;
        let img;
        if (e.fly) img = IMG[(Math.floor(e.ph) % 2 ? 'duck_fly' : 'duck_flap1') + (right ? '_r' : '')];
        else img = IMG[right ? 'duck1_r' : 'duck1'];
        // sprites face left by default; mirrored versions face right
        if (!e.fly || e.y < 2) shadow(e.x, e.z, 0.22, 0.25 * (1 - e.y / 3));
        sprite(img, e.x, e.y, e.z, e.fly ? 0.6 : e.h, { rot: e.fly ? 0 : Math.sin(e.ph) * 0.12 });
        break;
      }
      case 'boy': {
        shadow(e.x, e.z, 0.4);
        if (e.st === 'run') {
          const step = Math.sin(e.ph);
          sprite(IMG.boy_front, e.x, Math.abs(step) * 0.08, e.z, e.h, { flip: step > 0, rot: step * 0.05 });
          if (e.z > 6) {
            const q = P(e.x, e.h + 0.45, e.z), r = Math.max(5, q.s * 0.2);
            ctx.globalAlpha = fogA(e.z);
            ctx.fillStyle = '#e8322c'; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.fill();
            ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, r * 0.18); ctx.stroke();
            ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(r * 1.5)}px sans-serif`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', q.x, q.y + r * 0.08);
            ctx.globalAlpha = 1;
          }
        } else {
          const img = IMG.boy_hit;
          sprite(img, e.x, e.y, e.z, 1.25, {});
        }
        break;
      }
    }
  }

  function drawPlayer() {
    const p = G.player, img = IMG[p.img || 'girl_back'], pz = p.z || 0;
    if (!img) return;
    shadow(p.x, pz, 0.42 * (1 - Math.min(0.5, p.y / 3)), 0.35);
    if (p.inv > 0 && Math.floor(p.inv * 12) % 2 === 0) return;
    const sq = p.spitT > 0 ? 1 - Math.sin(p.spitT / 0.25 * Math.PI) * 0.06 : 1;
    const bob = state === 'play' && p.y === 0 ? Math.sin(G.t * 14) * 0.015 : state === 'menu' ? Math.sin(G.t * 2.2) * 0.02 : 0;
    const rot = state === 'crash' ? p.rot : (state === 'menu' || state === 'intro') ? 0 : (p.x - p.lane) * -0.22 + p.tilt * 0.02;
    if (p.boost > 0 && state !== 'crash') drawWheelie(p, img);
    else sprite(img, p.x, p.y + bob, pz, 2.0, { rot, sy: sq, sx: 2 - sq, flip: p.flip });
    if (p.shield) {
      const q = P(p.x, p.y + 1.0, 0);
      ctx.save();
      ctx.globalAlpha = 0.28 + Math.sin(G.t * 6) * 0.08;
      const gr = ctx.createRadialGradient(q.x, q.y, q.s * 0.3, q.x, q.y, q.s * 1.15);
      gr.addColorStop(0, 'rgba(120,210,255,0)'); gr.addColorStop(0.8, 'rgba(120,210,255,0.6)'); gr.addColorStop(1, 'rgba(200,240,255,0.9)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(q.x, q.y, q.s * 0.62, q.s * 1.12, 0, 0, 7); ctx.fill();
      ctx.restore();
    }
  }

  // one-wheel ride seen from behind: she leans back (top of the sprite comes toward the camera)
  // and sways left/right balancing on the rear wheel
  function drawWheelie(p, img) {
    const q = P(p.x, p.y, 0);
    const ph = 2.0 * q.s, pw = ph * img.width / img.height;
    const tIn = Math.min(1, (BOOST_TIME - p.boost) / 0.3), tOut = Math.min(1, p.boost / 0.35);
    const k = Math.min(tIn, tOut);
    const lean = 0.2 * k;                       // how far the top widens (leaning back)
    const stretch = 1 + 0.07 * k;               // taller as she leans back toward the camera
    const sway = (Math.sin(G.t * 5.5) * 0.07 + Math.sin(G.t * 13) * 0.02) * k;
    ctx.save();
    ctx.globalAlpha = 0.45;
    const gy = q.y - ph * 0.45;
    const gl = ctx.createRadialGradient(q.x, gy, ph * 0.1, q.x, gy, ph * 0.75);
    gl.addColorStop(0, 'rgba(255,200,80,0.9)'); gl.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(q.x, gy, ph * 0.75, 0, 7); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.translate(q.x, q.y);
    ctx.rotate(sway);
    // draw in horizontal strips, wider toward the top
    const N = 28, ih = img.height, dh = ph * stretch;
    for (let i = 0; i < N; i++) {
      const sy0 = ih * i / N, sh = ih / N + 1;
      const f = 1 - i / N;                       // 1 at the top, 0 at the wheel
      const w = pw * (1 + lean * f);
      const y = -dh + dh * i / N;
      ctx.drawImage(img, 0, sy0, img.width, sh, -w / 2, y, w, dh / N + 1);
    }
    ctx.restore();
  }

  function drawSpits() {
    const img = IMG.spit;
    for (const s of G.spits) {
      shadow(s.x, s.z, 0.08, 0.2);
      const q = P(s.x, s.y, s.z), r = Math.max(3, q.s * 0.28);
      if (img) ctx.drawImage(img, q.x - r / 2, q.y - r / 2, r, r);
    }
  }

  function drawParts() {
    for (const q of G.parts) {
      const p = P(q.x, q.y, q.z);
      if (q.z < -3) continue;
      ctx.globalAlpha = clamp(q.life * 2, 0, 1);
      ctx.fillStyle = q.c;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.5, q.r * p.s), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const t of G.texts) {
      ctx.globalAlpha = clamp(t.life * 2, 0, 1);
      ctx.font = '900 26px "Trebuchet MS", sans-serif';
      ctx.lineWidth = 4; ctx.strokeStyle = '#0008'; ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color; ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    if (!G) return;
    drawGround();

    const g = G;
    // trees behind the fence first
    const far = g.deco.filter(d => d.kind === 'tree').sort((a, b) => b.z - a.z);
    for (const d of far) drawDeco(d);
    drawFence(-1); drawFence(1);

    // everything on the ground layer, back to front
    const list = [];
    for (const d of g.deco) if (d.kind !== 'tree') list.push({ z: d.z, f: () => drawDeco(d) });
    for (const e of g.ents) list.push({ z: e.t === 'decal' ? e.z + 100 : e.z, f: () => drawEnt(e) });
    list.push({ z: G.player.z || 0, f: drawPlayer });
    list.sort((a, b) => b.z - a.z);
    // decals drawn first (they lie on the road)
    for (const it of list) if (it.z >= 100) it.f();
    for (const it of list) if (it.z < 100) it.f();
    drawSpits();
    drawParts();

    // speed lines while boosting
    if (g.player.boost > 0) {
      const c = P(0, 0, FAR), a = Math.min(1, g.player.boost / 0.4);
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + ((g.t * 7 + i * 13.7) % 1) * 0.3;
        const r0 = H * (0.25 + ((g.t * 3 + i * 0.37) % 1) * 0.35), r1 = r0 + H * 0.12;
        ctx.moveTo(c.x + Math.cos(ang) * r0, c.y + Math.sin(ang) * r0);
        ctx.lineTo(c.x + Math.cos(ang) * r1, c.y + Math.sin(ang) * r1);
      }
      ctx.stroke();
    }
    // speed vignette
    if (state === 'play' && g.speed > 20) {
      ctx.globalAlpha = clamp((g.speed - 20) / 40, 0, 0.25);
      const vg = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.3, W / 2, H * 0.55, H * 0.75);
      vg.addColorStop(0, 'rgba(255,255,255,0)'); vg.addColorStop(1, 'rgba(255,255,255,1)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }

  // ---------- HUD ----------
  let lastHud = '';
  function score() { return Math.floor(G.dist) + G.coins * 10 + G.scoreBonus; }
  function hud() {
    const s = score(), d = Math.floor(G.dist);
    const key = s + '|' + d + '|' + G.coins + '|' + G.boys + '|' + G.player.shield;
    if (key !== lastHud) {
      lastHud = key;
      ui.score.textContent = s;
      ui.dist.textContent = d + ' m';
      ui.coin.textContent = G.coins;
      ui.boys.textContent = G.boys;
      ui.shield.classList.toggle('hidden', !G.player.shield);
    }
    ui.cd.style.height = (G.spitCd / SPIT_CD * 100).toFixed(0) + '%';
    const b = G.player.boost > 0;
    ui.boost.classList.toggle('hidden', !b);
    if (b) ui.boostFill.style.width = (G.player.boost / BOOST_TIME * 100).toFixed(1) + '%';
  }
  let toastTimer = 0;
  function toast(msg, ms) {
    ui.toast.textContent = msg; ui.toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => ui.toast.classList.remove('show'), ms);
  }

  // ---------- flow ----------
  function show(el, on) { el.classList.toggle('hidden', !on); }
  function start() {
    initAudio();
    newRun(); camX = 0;
    state = 'play';
    show(ui.menu, false); show(ui.over, false); show(ui.pause, false);
    show(ui.hud, true); show(ui.pluj, true);
    lastHud = '';
    toast('Jedziemy! 🛴', 900);
  }
  function pause() {
    if (state !== 'play') return;
    state = 'pause'; show(ui.pause, true);
  }
  function resume() {
    if (state !== 'pause') return;
    state = 'play'; show(ui.pause, false); last = performance.now();
  }
  function startIntro() {
    if (state !== 'menu') return;
    initAudio();
    state = 'intro'; G.introT = 0; G.hopped = false;
    show(ui.menu, false);
  }
  function toMenu() {
    state = 'menu';
    newRun(); menuPose(); camX = G.camT;
    show(ui.pause, false); show(ui.over, false); show(ui.hud, false); show(ui.pluj, false); show(ui.menu, true);
    $('bestMenu').textContent = best;
  }
  function gameOver() {
    state = 'over';
    const s = score();
    const rec = s > best;
    if (rec) { best = s; localStorage.setItem('kukirin_best', best); }
    $('overTitle').textContent = rec ? 'Nowy rekord!' : (G.crashCause === 'boy' ? 'Brokuł cię dopadł!' : 'Auć!');
    $('oScore').textContent = s;
    $('oDist').textContent = Math.floor(G.dist) + ' m';
    $('oCoins').textContent = G.coins;
    $('oBoys').textContent = G.boys;
    $('oBest').textContent = 'Rekord: ' + best;
    show(ui.pluj, false); show(ui.over, true);
  }

  $('startBtn').addEventListener('click', startIntro);
  $('againBtn').addEventListener('click', start);
  $('menuBtn').addEventListener('click', toMenu);
  $('quitBtn').addEventListener('click', toMenu);
  $('resumeBtn').addEventListener('click', resume);
  $('pauseBtn').addEventListener('pointerdown', e => { e.stopPropagation(); pause(); });
  ui.pluj.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); initAudio(); spit(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); music.pause(); } else playMusic();
  });

  // ---------- background music ----------
  const music = $('music');
  const muteBtn = $('muteBtn');
  music.volume = 0.6;
  muted = localStorage.getItem('kukirin_muted') === '1';
  function syncMute() {
    music.muted = muted;
    muteBtn.textContent = muted ? '🔇' : '🔊';
    if (master) master.gain.value = muted ? 0 : 0.5;
  }
  function playMusic() {
    if (document.hidden) return Promise.resolve();
    return music.play().catch(() => { });
  }
  // browsers block sound until the first interaction: try now, retry on any touch/key
  const unlock = () => {
    playMusic().then(() => {
      if (!music.paused) ['pointerdown', 'touchend', 'keydown', 'click'].forEach(ev => window.removeEventListener(ev, unlock, true));
    });
  };
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach(ev => window.addEventListener(ev, unlock, true));
  muteBtn.addEventListener('pointerdown', e => {
    e.stopPropagation(); e.preventDefault();
    muted = !muted; localStorage.setItem('kukirin_muted', muted ? '1' : '0');
    syncMute(); playMusic();
  });
  syncMute();
  playMusic();

  // touch / mouse gestures on the canvas
  let tp = null;
  cv.addEventListener('pointerdown', e => {
    e.preventDefault();
    initAudio();
    tp = { x: e.clientX, y: e.clientY, t: performance.now(), used: false, id: e.pointerId };
  });
  cv.addEventListener('pointermove', e => {
    if (!tp || tp.used || e.pointerId !== tp.id) return;
    const dx = e.clientX - tp.x, dy = e.clientY - tp.y;
    const th = Math.max(24, W * 0.06);
    if (Math.abs(dx) > th || Math.abs(dy) > th) {
      tp.used = true;
      if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1);
      else if (dy < 0) jump(); else dive();
    }
  });
  const endTouch = e => {
    if (!tp || e.pointerId !== tp.id) return;
    if (!tp.used && performance.now() - tp.t < 350) spit();
    tp = null;
  };
  cv.addEventListener('pointerup', endTouch);
  cv.addEventListener('pointercancel', () => { tp = null; });
  document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());

  window.addEventListener('keydown', e => {
    const k = e.key;
    if (state === 'menu' && (k === 'Enter' || k === ' ')) { startIntro(); return; }
    if (state === 'over' && k === 'Enter') { start(); return; }
    if (k === 'p' || k === 'Escape') { state === 'pause' ? resume() : pause(); return; }
    if (k === 'ArrowLeft' || k === 'a') move(-1);
    else if (k === 'ArrowRight' || k === 'd') move(1);
    else if (k === 'ArrowUp' || k === 'w') jump();
    else if (k === 'ArrowDown' || k === 's') dive();
    else if (k === ' ' || k === 'x' || k === 'Enter') { initAudio(); spit(); }
    else return;
    e.preventDefault();
  });

  // ---------- loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (G && (state === 'play' || state === 'crash')) { update(dt); hud(); }
    else if (G && state === 'intro') updateIntro(dt);
    else if (G && state === 'menu') { G.t += dt; camX += (G.camT - camX) * Math.min(1, dt * 4); }
    render();
    requestAnimationFrame(frame);
  }

  resize();
  loadAll().then(() => {
    show(ui.loading, false);
    toMenu();
    requestAnimationFrame(frame);
  });

  // debug hook for automated testing
  window.__kukirin = { get state() { return state; }, get G() { return G; }, start, startIntro, spit, move, jump };
})();
