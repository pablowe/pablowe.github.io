'use strict';
// SŁÓWKA – party word game. One screen (TV/laptop) hosts the room and owns all game state;
// players join from phones. Messages go through public MQTT-over-WebSocket brokers (two at
// once, de-duplicated by id), so devices don't need to be on the same Wi-Fi.

const $ = id => document.getElementById(id);
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const TOPIC = 'pablowe/slowka/v1/';
const AVATARS = ['🦊', '🐼', '🐸', '🐙', '🦄', '🐯', '🐵', '🐧', '🦉', '🐝', '🐢', '🦖', '👽', '🤖', '🍕', '🌵'];
const COLORS = ['#ff5d73', '#ffb627', '#3ddc97', '#4cc9f0', '#b388ff', '#ff8fab', '#f9f871', '#7bf1a8', '#ff9e64', '#64dfdf', '#c77dff', '#a0c4ff'];
const PTS = [0, 0, 0, 1, 2, 4, 6, 9, 13, 18];
const basePts = len => PTS[Math.min(len, 9)];
const CODE_CHARS = 'ABCDEFGHJKLMNPRSTUWXYZ';
const VOWELS = new Set('aąeęioóuy');
const rid = () => Math.random().toString(36).slice(2, 10);
const now = () => Date.now();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtT = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const up = s => s.toLocaleUpperCase('pl');
const adjacent = (a, b, n) => a !== b && Math.abs((a % n) - (b % n)) <= 1 && Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1;

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('hidden', s.id !== id));
}

// ───────────────────────── sound (TV) ─────────────────────────
const Snd = {
  ctx: null,
  init() { try { this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)(); this.ctx.resume(); } catch (e) {} },
  tone(f, d = 0.12, type = 'sine', vol = 0.15, delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + d + 0.05);
  },
  word(len) { const f = 440 * Math.pow(2, (len - 3) * 2 / 12); this.tone(f, .15, 'triangle', .12); this.tone(f * 1.5, .2, 'triangle', .08, .07); },
  join() { this.tone(660, .1, 'sine', .12); this.tone(990, .15, 'sine', .1, .08); },
  tick(i = 0) { this.tone(700 + i * 8, .05, 'square', .03); },
  uniq() { [880, 1110, 1320].forEach((f, i) => this.tone(f, .18, 'triangle', .08, i * .06)); },
  beep(hi) { this.tone(hi ? 880 : 520, hi ? .4 : .15, 'square', .07); },
  end() { this.tone(300, .5, 'sawtooth', .08); this.tone(200, .6, 'sawtooth', .06, .15); },
  fanfare() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .3, 'triangle', .1, i * .14)); },
};

// ───────────────────────── relay ─────────────────────────
const Relay = {
  clients: [], seen: new Set(), seenQ: [],
  start(subs, onMsg, onUp) {
    this.stop();
    if (!window.mqtt) return false;
    for (const url of BROKERS) {
      try {
        const c = mqtt.connect(url, { clean: true, connectTimeout: 8000, reconnectPeriod: 2500, keepalive: 30,
          clientId: 'slowka_' + rid() });
        c.on('connect', () => c.subscribe(subs, { qos: 0 }, () => onUp && onUp()));
        c.on('message', (t, p) => {
          let m; try { m = JSON.parse(p.toString()); } catch (e) { return; }
          if (m.id) {
            if (this.seen.has(m.id)) return;
            this.seen.add(m.id); this.seenQ.push(m.id);
            if (this.seenQ.length > 800) this.seen.delete(this.seenQ.shift());
          }
          try { onMsg(m); } catch (e) { console.error(e); }
        });
        c.on('error', () => {});
        this.clients.push(c);
      } catch (e) {}
    }
    return true;
  },
  up() { return this.clients.some(c => c.connected); },
  pub(topic, m) {
    m.id = rid();
    const s = JSON.stringify(m);
    for (const c of this.clients) if (c.connected) { try { c.publish(topic, s, { qos: 0 }); } catch (e) {} }
  },
  stop() { for (const c of this.clients) { try { c.end(true); } catch (e) {} } this.clients = []; },
};

// ───────────────────────── dictionary (host only) ─────────────────────────
const Dict = {
  words: null, common: null, weights: null, ready: false,
  async load(onProgress) {
    const [d, c] = await Promise.all([fetch('dict.txt').then(r => r.text()), fetch('common.txt').then(r => r.text())]);
    this.words = d.split(/\r?\n/);
    this.common = new Set(c.split(/\r?\n/));
    // letter weights from everyday words, slightly flattened so rare letters still show up now and then
    const cnt = {};
    for (const w of this.common) for (const ch of w) cnt[ch] = (cnt[ch] || 0) + 1;
    this.weights = Object.entries(cnt).map(([ch, n]) => [ch, Math.pow(n, 0.9)]);
    this.total = this.weights.reduce((s, x) => s + x[1], 0);
    this.ready = true;
  },
  lower(p) { // first index with words[i] >= p
    let lo = 0, hi = this.words.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.words[m] < p) lo = m + 1; else hi = m; }
    return lo;
  },
  has(w) { const i = this.lower(w); return this.words[i] === w; },
  letter() {
    let r = Math.random() * this.total;
    for (const [ch, w] of this.weights) { r -= w; if (r <= 0) return ch; }
    return 'a';
  },
  // every dictionary word that can be traced on the grid (first path found for each)
  solve(g, n) {
    const out = new Map(), used = new Array(g.length).fill(false), path = [];
    const dfs = (i, pre) => {
      const s = pre + g[i];
      const k = this.lower(s), w = this.words[k];
      if (!w || !w.startsWith(s)) return;
      used[i] = true; path.push(i);
      if (w === s && s.length >= 3 && !out.has(s)) out.set(s, path.slice());
      if (path.length < 9) for (let j = 0; j < g.length; j++) if (!used[j] && adjacent(i, j, n)) dfs(j, s);
      used[i] = false; path.pop();
    };
    for (let i = 0; i < g.length; i++) dfs(i, '');
    return out;
  },
  makeGrid(n) {
    const N = n * n, vMin = n === 5 ? 8 : 5, vMax = n === 5 ? 11 : 7;
    let best = null;
    for (let a = 0; a < 40; a++) {
      const g = [], cnt = {};
      let v = 0, dia = 0;
      while (g.length < N) {
        const ch = this.letter();
        const isV = VOWELS.has(ch), isD = 'ąćęłńóśźż'.includes(ch);
        if ((cnt[ch] || 0) >= (n === 5 ? 3 : 2)) continue;
        if (isD && dia >= (n === 5 ? 3 : 2)) continue;
        if (isV && v >= vMax) continue;
        if (!isV && N - g.length <= vMin - v) continue;
        g.push(ch); cnt[ch] = (cnt[ch] || 0) + 1; if (isV) v++; if (isD) dia++;
      }
      const sols = this.solve(g, n);
      let com = 0, long = 0;
      for (const w of sols.keys()) if (this.common.has(w)) { com++; long = Math.max(long, w.length); }
      const score = Math.min(com, n === 5 ? 90 : 40) + (long >= 6 ? 15 : 0) + (long >= 7 ? 10 : 0);
      if (!best || score > best.score) best = { g, sols, score };
      if (a >= 8 && score >= (n === 5 ? 110 : 60)) break;
    }
    return best;
  },
};

// ───────────────────────── grid rendering ─────────────────────────
function renderGrid(el, g, n) {
  el.style.setProperty('--n', n);
  el.style.gridTemplateColumns = `repeat(${n}, 1fr)`;
  el.innerHTML = g.map((ch, i) => `<div class="tile" data-i="${i}">${esc(up(ch))}</div>`).join('');
}

function chip(p, isVip) {
  return `<div class="pchip${p.on ? '' : ' off'}" style="--c:${p.col}">${isVip ? '<span class="crown">👑</span>' : ''}<span class="av">${p.av}</span><span>${esc(p.name)}</span></div>`;
}

// ═════════════════════════ SHARED SHOWS (summary + podium) ═════════════════════════
// Used by the TV and, in "no TV" mode, by every phone. Input is plain data from the host:
// sum = { rd, rds, last, g, n, total, words:[[w, base, uniq, [pids]]], best, missed:[w], prev:{pid}, rp:{pid} }
// pl  = [{ i, n, a, c, s, o }] (state broadcast player list)
const Show = {
  timers: [], tok: 0, done: false,
  clear() { this.timers.forEach(clearTimeout); this.timers = []; this.tok++; $('spot').classList.add('hidden'); },
  later(fn, ms) { const tk = this.tok; this.timers.push(setTimeout(() => { if (tk === this.tok) fn(); }, ms)); },

  summary(sum, pl, o) {
    this.clear(); this.done = false;
    const P = new Map(pl.map(p => [p.i, p]));
    show('hSum');
    $('sumTitle').textContent = o.me ? `Runda ${sum.rd} z ${sum.rds}` : `Runda ${sum.rd} z ${sum.rds} – podsumowanie`;
    $('sumStats').textContent = `Znalezione słowa: ${sum.words.length} z ${sum.total} możliwych`;
    $('nextBtn').classList.add('hidden'); $('nextHint').classList.add('hidden');
    $('nextBtn').onclick = o.onNext;
    $('nextBtn').textContent = sum.last ? 'Wyniki końcowe 🏆' : 'Następna runda ▶';
    $('missed').classList.add('hidden');
    $('board').innerHTML = ''; $('board').style.height = '';
    const wall = $('wall'); wall.innerHTML = '';
    const words = sum.words.map(([w, base, uniq, pids]) => ({ w, base, uniq, pids, val: uniq ? base * 2 : base }));
    const order = words.sort((a, b) => a.val - b.val || a.w.length - b.w.length || (a.uniq - b.uniq));
    const step = Math.max(70, Math.min(350, 9000 / Math.max(1, order.length)));
    let i = 0;
    const addTile = () => {
      if (i >= order.length) return this.later(() => this.spotlight(sum, P, o), 600);
      const x = order[i++];
      const el = document.createElement('div');
      el.className = `wtile l${[...x.w].length}${x.uniq ? ' uniq' : ''}${o.me && x.pids.includes(o.me) ? ' mine' : ''}`;
      el.innerHTML = `<span class="w">${esc(up(x.w))}</span><span class="meta"><span class="avs">${x.pids.map(pid => { const p = P.get(pid); return p ? `<span style="--c:${p.c}">${p.a}</span>` : ''; }).join('')}</span><span class="p">+${x.val}</span></span>${x.uniq ? '<span class="u">UNIKAT ×2</span>' : ''}`;
      wall.appendChild(el);
      if (x.uniq) Snd.uniq(); else Snd.tick(i);
      // keep the newest tiles visible if the wall overflows
      while (wall.scrollHeight > wall.clientHeight + 4 && wall.children.length > 1) wall.firstChild.remove();
      this.later(addTile, step);
    };
    if (!order.length) { wall.innerHTML = '<div class="hint">Nikt nic nie znalazł… 🙈</div>'; this.later(() => this.board(sum, pl, o), 1200); }
    else this.later(addTile, 600);
  },

  spotlight(sum, P, o) {
    const best = sum.best;
    if (!best) return this.board(sum, [...P.values()], o);
    renderGrid($('spotGrid'), [...sum.g], sum.n);
    $('spotWord').innerHTML = ''; $('spotWho').innerHTML = '';
    $('spot').classList.remove('hidden');
    const tiles = $('spotGrid').children, chars = [...best.w];
    best.path.forEach((ix, k) => this.later(() => {
      tiles[ix].classList.add('lit');
      const s = document.createElement('span'); s.textContent = up(chars[k]); $('spotWord').appendChild(s);
      Snd.tone(500 + k * 60, .12, 'triangle', .1);
    }, 500 + k * 280));
    this.later(() => {
      const names = best.pids.map(pid => { const p = P.get(pid); return p ? `${p.a} <b>${esc(p.n)}</b>` : ''; }).join(', ');
      $('spotWho').innerHTML = `${names} · +${best.val} pkt${best.uniq ? ' · UNIKAT!' : ''}`;
      Snd.fanfare();
    }, 600 + chars.length * 280);
    this.later(() => { $('spot').classList.add('hidden'); this.board(sum, [...P.values()], o); }, 3200 + chars.length * 280);
  },

  board(sum, pl, o) {
    if (sum.missed.length) {
      $('missed').innerHTML = 'Nikt nie znalazł: ' + sum.missed.map(w => `<b>${esc(up(w))}</b>`).join(' ');
      $('missed').classList.remove('hidden');
    }
    const board = $('board');
    const rowH = 3.5; // em
    const ps = pl.map((p, k) => ({ p, k, prev: sum.prev[p.i] || 0, rp: sum.rp[p.i] || 0 })).filter(x => x.p.i in sum.prev);
    ps.forEach(x => { x.score = x.prev + x.rp; });
    const byPrev = ps.slice().sort((a, b) => b.prev - a.prev || a.k - b.k);
    const byNow = ps.slice().sort((a, b) => b.score - a.score || a.k - b.k);
    board.innerHTML = ''; board.style.height = (ps.length * rowH) + 'em';
    const rows = new Map();
    byPrev.forEach((x, k) => {
      const el = document.createElement('div');
      el.className = 'brow' + (x.p.i === o.me ? ' me' : ''); el.style.setProperty('--c', x.p.c); el.style.top = (k * rowH) + 'em';
      el.innerHTML = `<span class="rk">${k + 1}.</span><span class="av">${x.p.a}</span><span class="nm">${esc(x.p.n)}</span><span class="rp">+${x.rp}</span><span class="tot">${x.prev}</span>`;
      board.appendChild(el); rows.set(x.p.i, el);
      this.later(() => el.classList.add('in'), 80 * k);
    });
    this.later(() => {
      rows.forEach(el => el.querySelector('.rp').classList.add('in'));
      const t0 = performance.now(), tk = this.tok;
      const anim = () => {
        if (tk !== this.tok) return;
        const k = Math.min(1, (performance.now() - t0) / 1200);
        for (const x of ps) rows.get(x.p.i).querySelector('.tot').textContent = Math.round(x.prev + x.rp * k);
        if (k < 1) requestAnimationFrame(anim);
      };
      anim(); Snd.uniq();
    }, 800);
    this.later(() => {
      byNow.forEach((x, k) => { const el = rows.get(x.p.i); el.style.top = (k * rowH) + 'em'; el.querySelector('.rk').textContent = (k + 1) + '.'; el.classList.toggle('lead', k === 0); });
      this.done = true;
      if (o.tv) { $('nextBtn').classList.remove('hidden'); $('nextHint').classList.remove('hidden'); }
      if (o.onDone) o.onDone();
    }, 2300);
  },

  podium(pl, o) {
    this.clear();
    show('hFinal'); Snd.fanfare();
    const ps = pl.slice().sort((a, b) => b.s - a.s);
    const top = ps.slice(0, 3), place = [1, 0, 2], hs = [30, 21, 14]; // vh, by place
    $('podium').innerHTML = place.filter(k => top[k]).map(k => {
      const p = top[k];
      return `<div class="pod${p.i === o.me ? ' me' : ''}" style="--c:${p.c};animation-delay:${(2 - k) * .5}s"><span class="av">${p.a}</span><span class="nm">${esc(p.n)}</span><span class="pts">${p.s} pkt</span><div class="bar" style="height:${hs[k]}vh">${k + 1}</div></div>`;
    }).join('');
    $('finalRest').innerHTML = ps.slice(3).map((p, k) => `<span>${k + 4}. ${p.a} ${esc(p.n)} – ${p.s}</span>`).join('');
    $('againBtn').onclick = o.onAgain;
    $('againBtn').classList.toggle('hidden', !o.tv);
    $('againHint').classList.toggle('hidden', !o.tv);
  },
};

// ═════════════════════════ HOST ═════════════════════════
const Host = {
  code: '', phase: 'lobby', round: 0, rounds: 3, time: 90, size: 5,
  grid: [], sols: new Map(), endAt: 0, cdEnd: 0, players: new Map(), order: 0, vip: null,
  found: new Map(), sum: null, lastB: 0, dirty: true, timeUpShown: false, tv: true, local: false,

  // tv = true: this screen is the shared display. tv = false: headless host inside a player's phone
  start(tv) {
    this.tv = tv; this.local = !tv;
    Snd.init(); keepAwake();
    this.code = sessionStorage.getItem('slowka-host');
    if (!this.code) { this.code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(''); sessionStorage.setItem('slowka-host', this.code); }
    const saved = JSON.parse(localStorage.getItem('slowka-settings') || '{}');
    Object.assign(this, { rounds: saved.rounds || 3, time: saved.time || 90, size: saved.size || 5 });
    const base = location.origin + location.pathname.replace(/index\.html$/, '');
    const url = base + '?r=' + this.code;
    this.url = url;
    $('roomCode').textContent = $('pHostCode').textContent = this.code;
    $('joinUrl').textContent = base.replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (window.qrcode) { const q = qrcode(0, 'M'); q.addData(url); q.make(); $('qr').innerHTML = $('pQr').innerHTML = q.createImgTag(6, 0); }
    this.initSettings();
    if (tv) { show('hLobby'); this.renderLobby(); }
    Dict.load().then(() => {
      $('dictStatus').textContent = `Słownik gotowy ✓ (${Dict.words.length.toLocaleString('pl')} słów)`;
      $('dictStatus').className = 'status ok';
      this.dirty = true; this.renderLobby();
    }).catch(e => { $('dictStatus').textContent = 'Nie udało się wczytać słownika 😞 Odśwież stronę.'; $('dictStatus').className = 'status err'; });
    if (!Relay.start([TOPIC + this.code + '/h'], m => this.recv(m), () => { $('conn').classList.add('hidden'); this.dirty = true; })) {
      $('dictStatus').textContent = 'Brak biblioteki sieciowej – sprawdź internet.';
    }
    $('startBtn').onclick = () => this.advance();
    $('fsBtn').onclick = () => { const d = document.documentElement; (document.fullscreenElement ? document.exitFullscreen() : d.requestFullscreen && d.requestFullscreen()).catch?.(() => {}); };
    setInterval(() => this.tick(), 200);
  },

  initSettings() {
    document.querySelectorAll('.seg').forEach(seg => {
      const k = seg.dataset.k;
      const btns = [...seg.querySelectorAll('button')];
      const sync = () => btns.forEach(b => b.classList.toggle('on', +(b.dataset.v || b.textContent) === this[k]));
      btns.forEach(b => b.onclick = () => {
        this[k] = +(b.dataset.v || b.textContent); sync();
        localStorage.setItem('slowka-settings', JSON.stringify({ rounds: this.rounds, time: this.time, size: this.size }));
        this.dirty = true;
      });
      sync();
    });
  },

  active() { return [...this.players.values()].filter(p => p.on); },

  recv(m) {
    const pid = typeof m.pid === 'string' ? m.pid.slice(0, 16) : null;
    if (!pid) return;
    if (m.t === 'join') {
      let p = this.players.get(pid);
      const name = String(m.name || 'Gracz').slice(0, 12).trim() || 'Gracz';
      const av = AVATARS.includes(m.av) ? m.av : AVATARS[0];
      if (!p) {
        p = { pid, name, av, col: COLORS[this.order++ % COLORS.length], score: 0, prev: 0, words: new Map(), on: true, last: now(), seq: this.order };
        this.players.set(pid, p);
        if (this.tv) Snd.join();
        if (this.phase === 'play') this.feed(p, 'dołącza do gry!');
      }
      const changed = p.name !== name || p.av !== av || !p.on;
      p.name = name; p.av = av; p.on = true; p.last = now();
      if (changed) this.dirty = true;
      if (!m.hb) { this.dirty = true; if (this.phase === 'play') this.send({ t: 'sync', to: pid, r: this.round, w: [...p.words.entries()].map(([w, x]) => [w, x.pts]) }); }
      this.pickVip();
      if (this.phase === 'lobby') this.renderLobby();
      else if (this.phase === 'play') this.renderLive();
    } else if (m.t === 'w') this.word(pid, m);
    else if (m.t === 'go') { if (pid === this.vip) this.advance(); }
    else if (m.t === 'bye') { const p = this.players.get(pid); if (p) { p.on = false; this.dirty = true; this.pickVip(); if (this.phase === 'lobby') { this.players.delete(pid); this.pickVip(); this.renderLobby(); } } }
  },

  pickVip() {
    const v = this.players.get(this.vip);
    if (v && v.on) return;
    const a = this.active().sort((x, y) => x.seq - y.seq)[0];
    const nv = a ? a.pid : null;
    if (nv !== this.vip) { this.vip = nv; this.dirty = true; }
  },

  send(m) {
    Relay.pub(TOPIC + this.code + '/a', m);
    if (this.local) { const c = JSON.parse(JSON.stringify(m)); setTimeout(() => Player.recv(c)); } // loopback to this phone's player
  },
  plList() { return [...this.players.values()].map(p => ({ i: p.pid, n: p.name, a: p.av, c: p.col, s: p.score, o: p.on ? 1 : 0 })); },

  advance() {
    Snd.init();
    if (this.phase === 'lobby') {
      if (!Dict.ready || this.active().length === 0) return;
      this.round = 0;
      for (const p of this.players.values()) { p.score = 0; p.prev = 0; }
      this.startRound();
    } else if (this.phase === 'summary') {
      if (!this.revealDone) return;
      if (this.round >= this.rounds) this.final(); else this.startRound();
    } else if (this.phase === 'final') {
      this.phase = 'lobby';
      for (const [pid, p] of this.players) if (!p.on) this.players.delete(pid);
      if (this.tv) { show('hLobby'); this.renderLobby(); }
      this.dirty = true;
    }
  },

  startRound() {
    this.round++;
    const b = Dict.makeGrid(this.size);
    this.grid = b.g; this.sols = b.sols; this.n = this.size;
    this.found = new Map();
    for (const p of this.players.values()) p.words = new Map();
    this.phase = 'countdown'; this.cdEnd = now() + 3600; this.timeUpShown = false;
    this.dirty = true; this.lastCd = -1;
    if (!this.tv) return;
    Show.clear();
    $('cdRound').textContent = `Runda ${this.round} z ${this.rounds}`;
    $('cd').classList.remove('hidden');
    renderGrid($('hGrid'), this.grid, this.n);
    $('hRound').textContent = `Runda ${this.round}/${this.rounds}`;
    $('hTimeUp').classList.add('hidden');
    $('feed').innerHTML = '';
    show('hGame'); this.renderLive();
  },

  tick() {
    const t = now();
    if (this.phase === 'countdown') {
      const s = Math.ceil((this.cdEnd - t) / 1000);
      if (s !== this.lastCd && this.tv) {
        this.lastCd = s;
        const el = $('cdNum'); el.textContent = s > 0 ? s : 'START!'; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
        Snd.beep(s <= 0);
      }
      if (t >= this.cdEnd) {
        this.phase = 'play'; this.endAt = t + this.time * 1000; this.dirty = true;
        if (this.tv) setTimeout(() => $('cd').classList.add('hidden'), 500);
      }
    }
    if (this.phase === 'play') {
      const left = this.endAt - t;
      if (this.tv) {
      $('hTime').textContent = fmtT(left);
      $('hTimerBar').style.width = Math.max(0, left / (this.time * 1000) * 100) + '%';
      const low = left < 10000;
      $('hTime').classList.toggle('low', low); $('hTimerBar').classList.toggle('low', low);
      }
      if (left <= 0 && !this.timeUpShown) { this.timeUpShown = true; this.dirty = true; if (this.tv) { $('hTimeUp').classList.remove('hidden'); Snd.end(); } }
      if (left <= -1500) this.endRound(); // grace period for words still in flight
    }
    // presence
    let ch = false;
    for (const [pid, p] of this.players) {
      if (p.on && t - p.last > 9000) { p.on = false; ch = true; }
      if (!p.on && this.phase === 'lobby' && t - p.last > 30000) { this.players.delete(pid); ch = true; }
    }
    if (ch) { this.pickVip(); this.dirty = true; if (this.phase === 'lobby') this.renderLobby(); if (this.phase === 'play') this.renderLive(); }
    if (this.dirty || t - this.lastB > 2000) this.bcast();
  },

  bcast() {
    this.dirty = false; this.lastB = now();
    const m = {
      t: 'st', ph: this.phase, rd: this.round, rds: this.rounds, n: this.n || this.size, vip: this.vip, rdy: Dict.ready, tv: this.tv ? 1 : 0,
      pl: this.plList(),
    };
    if (this.phase === 'countdown') m.left = this.cdEnd - now();
    if (this.phase === 'play') { m.g = this.grid.join(''); m.left = this.endAt - now(); }
    if ((this.phase === 'summary' || this.phase === 'final') && this.sum) m.sum = this.sum;
    this.send(m);
  },

  word(pid, m) {
    const p = this.players.get(pid);
    const w = String(m.w || '').toLowerCase().slice(0, 12);
    const reply = o => this.send(Object.assign({ t: 'v', to: pid, w, r: m.r }, o));
    if (!p || this.phase !== 'play' || m.r !== this.round) return reply({ ok: 0, why: 'late' });
    p.last = now(); p.on = true;
    if (p.words.has(w)) return reply({ ok: 1, pts: p.words.get(w).pts, dup: 1 });
    const chars = [...w], path = m.p;
    if (chars.length < 3) return reply({ ok: 0, why: 'short' });
    const n = this.n, valid = Array.isArray(path) && path.length === chars.length && path.every((x, k) =>
      Number.isInteger(x) && x >= 0 && x < this.grid.length && this.grid[x] === chars[k] && path.indexOf(x) === k && (k === 0 || adjacent(path[k - 1], x, n)));
    if (!valid) return reply({ ok: 0, why: 'path' });
    if (!Dict.has(w)) return reply({ ok: 0, why: 'dict' });
    const pts = basePts(chars.length);
    p.words.set(w, { pts, t: now() });
    let f = this.found.get(w);
    if (!f) this.found.set(w, f = { pids: [], path: path.slice() });
    if (!f.pids.includes(pid)) f.pids.push(pid);
    reply({ ok: 1, pts });
    if (this.tv) Snd.word(chars.length);
    if (chars.length >= 5) this.feed(p, `znajduje słowo <b style="--c:#fff">${chars.length}-literowe</b>! (+${pts})`);
    this.renderLive(pid);
  },

  feed(p, html) {
    if (!this.tv) return;
    const el = document.createElement('div');
    el.className = 'feedItem'; el.style.setProperty('--c', p.col);
    el.innerHTML = `${p.av} <b>${esc(p.name)}</b> ${html}`;
    const f = $('feed'); f.prepend(el);
    while (f.children.length > 12) f.lastChild.remove();
  },

  renderLobby() {
    if (!this.tv) return;
    const ps = [...this.players.values()].sort((a, b) => a.seq - b.seq);
    $('plCount').textContent = ps.length ? `(${ps.length})` : '';
    $('lobbyPlayers').innerHTML = ps.length ? ps.map(p => chip(p, p.pid === this.vip)).join('') : '<div class="empty">Czekamy na graczy…</div>';
    $('startBtn').disabled = !Dict.ready || this.active().length === 0;
  },

  renderLive(bump) {
    if (!this.tv) return;
    const ps = [...this.players.values()].map(p => {
      let s = 0; for (const x of p.words.values()) s += x.pts;
      return { p, s, c: p.words.size };
    }).sort((a, b) => b.s - a.s || a.p.seq - b.p.seq);
    $('hLive').innerHTML = ps.map(({ p, s, c }) =>
      `<div class="liveRow${p.pid === bump ? ' bump' : ''}${p.on ? '' : ' off'}" style="--c:${p.col}"><span class="av">${p.av}</span><span class="nm">${esc(p.name)}</span><span class="cnt">${c} sł.</span><span class="sc">${s}</span></div>`).join('');
  },

  endRound() {
    const multi = this.players.size > 1;
    const words = [...this.found.entries()].map(([w, f]) => {
      const base = basePts([...w].length), uniq = multi && f.pids.length === 1;
      return { w, base, uniq, pids: f.pids, path: f.path, val: uniq ? base * 2 : base };
    });
    const rp = {}, prev = {};
    for (const p of this.players.values()) { prev[p.pid] = p.score; rp[p.pid] = 0; }
    for (const x of words) for (const pid of x.pids) rp[pid] += x.val;
    for (const p of this.players.values()) p.score += rp[p.pid];
    const missed = [...this.sols.keys()].filter(w => !this.found.has(w) && Dict.common.has(w))
      .sort((a, b) => b.length - a.length || Math.random() - .5).slice(0, 8);
    const best = words.slice().sort((a, b) => b.val - a.val || b.w.length - a.w.length)[0];
    this.sum = {
      rd: this.round, rds: this.rounds, last: this.round >= this.rounds, g: this.grid.join(''), n: this.n, total: this.sols.size,
      words: words.map(x => [x.w, x.base, x.uniq ? 1 : 0, x.pids]),
      best: best ? { w: best.w, path: best.path, pids: best.pids, val: best.val, uniq: best.uniq } : null,
      missed, prev, rp,
    };
    this.phase = 'summary'; this.revealDone = !this.tv; this.dirty = true;
    if (this.tv) Show.summary(this.sum, this.plList(), { tv: true, onNext: () => this.advance(), onDone: () => { this.revealDone = true; this.dirty = true; } });
  },

  final() {
    this.phase = 'final'; this.dirty = true;
    if (this.tv) Show.podium(this.plList(), { tv: true, onAgain: () => this.advance() });
  },
};

// ═════════════════════════ PLAYER ═════════════════════════
const Player = {
  code: '', pid: '', name: '', av: '', st: null, joined: false, lastSt: 0,
  grid: [], n: 5, round: 0, words: new Map(), pending: new Map(), sel: [], endAt: 0, phase: '',

  initForm(code, create) {
    show('join');
    this.create = !!create;
    $('codeLbl').classList.toggle('hidden', this.create);
    $('joinGo').textContent = this.create ? 'Utwórz pokój ▶' : 'Dołącz ▶';
    $('joinStatus').textContent = '';
    const saved = JSON.parse(localStorage.getItem('slowka-me') || '{}');
    this.av = saved.av || AVATARS[Math.floor(Math.random() * AVATARS.length)];
    $('nameIn').value = saved.name || '';
    $('codeIn').value = code || '';
    $('avPick').innerHTML = AVATARS.map(a => `<button class="${a === this.av ? 'on' : ''}">${a}</button>`).join('');
    $('avPick').querySelectorAll('button').forEach(b => b.onclick = () => {
      this.av = b.textContent; $('avPick').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    });
    (code || create ? $('nameIn') : $('codeIn')).focus();
    $('codeIn').oninput = () => { $('codeIn').value = $('codeIn').value.toUpperCase().replace(/[^A-Z]/g, ''); };
    const go = () => this.join();
    $('joinGo').onclick = go;
    $('nameIn').onkeydown = e => { if (e.key === 'Enter') go(); };
  },

  join() {
    const name = $('nameIn').value.trim();
    const st = $('joinStatus');
    if (this.create) {
      if (!name) { st.textContent = 'Podaj imię.'; st.className = 'status err'; $('nameIn').focus(); return; }
      Host.start(false);
      $('codeIn').value = Host.code;
    }
    const code = $('codeIn').value.trim().toUpperCase();
    if (code.length !== 4) { st.textContent = 'Wpisz 4-literowy kod z ekranu.'; st.className = 'status err'; return; }
    if (!name) { st.textContent = 'Podaj imię.'; st.className = 'status err'; $('nameIn').focus(); return; }
    localStorage.setItem('slowka-me', JSON.stringify({ name, av: this.av }));
    this.code = code; this.name = name;
    this.pid = sessionStorage.getItem('slowka-pid-' + code) || rid();
    sessionStorage.setItem('slowka-pid-' + code, this.pid);
    history.replaceState(null, '', (Host.local ? '?h=' : '?r=') + code);
    st.textContent = 'Łączenie z pokojem ' + code + '…'; st.className = 'status';
    $('joinGo').disabled = true;
    Snd.init(); keepAwake();
    if (Host.local) this.hello(false);
    else Relay.start([TOPIC + code + '/a'], m => this.recv(m), () => this.hello(false));
    clearInterval(this.hbI); clearInterval(this.tI);
    this.hbI = setInterval(() => this.hello(true), 3000);
    this.tI = setInterval(() => this.tick(), 200);
    clearTimeout(this.failT);
    this.failT = setTimeout(() => {
      if (this.joined) return;
      st.textContent = Relay.up() ? `Nie znaleziono pokoju ${code}. Sprawdź kod na ekranie.` : 'Brak połączenia z serwerem gry. Sprawdź internet.';
      st.className = 'status err'; $('joinGo').disabled = false;
    }, 9000);
    addEventListener('pagehide', () => this.pub({ t: 'bye' }));
    this.bindGrid();
    $('pStart').onclick = $('pNext').onclick = $('pAgain').onclick = () => this.pub({ t: 'go' });
    $('pShare').onclick = () => {
      if (navigator.share) navigator.share({ title: 'SŁÓWKA', text: 'Dołącz do gry w Słówka! Kod: ' + code, url: Host.url }).catch(() => {});
      else navigator.clipboard && navigator.clipboard.writeText(Host.url).then(() => { $('pShare').textContent = 'Skopiowano ✓'; });
    };
  },

  pub(m) {
    m.pid = this.pid;
    if (Host.local) { const c = JSON.parse(JSON.stringify(m)); setTimeout(() => Host.recv(c)); }
    else Relay.pub(TOPIC + this.code + '/h', m);
  },
  hello(hb) { this.pub({ t: 'join', name: this.name, av: this.av, hb: hb && this.joined ? 1 : 0 }); },

  recv(m) {
    if (m.t === 'st') return this.onState(m);
    if (m.to !== this.pid) return;
    if (m.t === 'v') this.verdict(m);
    else if (m.t === 'sync' && m.r === this.round) {
      for (const [w, pts] of m.w) this.words.set(w, pts);
      this.renderFound();
    }
  },

  onState(m) {
    const me = m.pl.find(p => p.i === this.pid);
    this.lastSt = now();
    if (!me) { if (this.joined) this.hello(false); return; }
    if (!this.joined) { this.joined = true; clearTimeout(this.failT); }
    this.st = m; this.me = me;
    const vip = m.vip === this.pid;
    document.body.classList.toggle('mob', !m.tv);
    if (m.ph === 'lobby') {
      this.phase = 'lobby'; this.shown = ''; $('cd').classList.add('hidden'); Show.clear();
      show('pWait');
      $('pHost').classList.toggle('hidden', !Host.local);
      $('pPlayers').innerHTML = m.tv ? '' : m.pl.map(p => chip({ on: p.o, col: p.c, av: p.a, name: p.n }, p.i === m.vip)).join('');
      $('pMe').innerHTML = `<span class="av" style="--c:${me.c}">${me.a}</span>${esc(me.n)}`;
      $('pCode').textContent = this.code;
      $('pWaitMsg').innerHTML = vip ? 'Jesteś kapitanem 👑<br>Wystartuj, gdy wszyscy dołączą.' : 'Jesteś w grze! 🎉<br>Czekamy na start…';
      $('pStart').classList.toggle('hidden', !vip);
      $('pStart').disabled = !m.rdy;
      $('pStart').textContent = m.rdy ? `👑 Start gry (graczy: ${m.pl.filter(p => p.o).length}) ▶` : (Host.local ? 'Wczytuję słownik…' : 'Ekran wczytuje słownik…');
    } else if (m.ph === 'countdown') {
      if (this.round !== m.rd) this.newRound(m);
      this.phase = 'countdown';
      $('cdRound').textContent = `Runda ${m.rd} z ${m.rds}`;
      $('cdNum').textContent = Math.max(1, Math.ceil(m.left / 1000));
      $('cd').classList.remove('hidden');
      show('pGame'); $('pGrid').style.visibility = 'hidden';
    } else if (m.ph === 'play') {
      if (this.round !== m.rd || this.phase !== 'play' || this.grid.join('') !== m.g) {
        if (this.round !== m.rd) this.newRound(m);
        this.grid = [...m.g]; this.n = m.n;
        renderGrid($('pGrid'), this.grid, this.n);
        $('pGrid').style.visibility = '';
        this.phase = 'play'; $('cd').classList.add('hidden'); show('pGame');
        this.renderFound();
      }
      const end = now() + m.left;
      if (Math.abs(end - this.endAt) > 600) this.endAt = end;
    } else if (m.ph === 'summary' || m.ph === 'final') {
      $('cd').classList.add('hidden'); this.phase = m.ph;
      if (!m.sum) return;
      if (m.tv) return this.showSum(m, vip);
      // no TV: every phone plays the full summary show
      const go = () => this.pub({ t: 'go' });
      if (m.ph === 'summary') {
        if (this.shown !== 's' + m.rd) { this.shown = 's' + m.rd; Show.summary(m.sum, m.pl, { me: this.pid, onNext: go, onDone: () => this.syncNext() }); }
        else this.syncNext();
      } else {
        if (this.shown !== 'f' + m.rd) { this.shown = 'f' + m.rd; Show.podium(m.pl, { me: this.pid, onAgain: go }); }
        $('againBtn').classList.toggle('hidden', !vip);
      }
    }
  },

  syncNext() {
    if (Show.done && this.phase === 'summary') $('nextBtn').classList.toggle('hidden', !(this.st && this.st.vip === this.pid));
  },

  newRound(m) {
    this.round = m.rd; this.overShown = false; this.mark = null; this.words = new Map(); this.pending.clear(); this.sel = []; this.endAt = 0;
    $('pWord').textContent = ' '; $('pWord').className = 'pWord';
    this.renderFound(); this.drawPath();
  },

  tick() {
    const conn = this.joined && now() - this.lastSt > 6500;
    $('conn').classList.toggle('hidden', !conn);
    if (this.phase === 'countdown' && this.st) {
      const left = this.st.left - (now() - this.lastSt);
      $('cdNum').textContent = left > 300 ? Math.ceil(left / 1000) : 'START!';
    }
    if (this.phase === 'play') {
      const left = this.endAt - now();
      $('pTime').textContent = fmtT(left);
      $('pTime').classList.toggle('low', left < 10000);
      if (left <= 0 && !this.overShown) { this.overShown = true; this.sel = []; this.drawPath(); this.flash('KONIEC CZASU!', 'wait'); }
      // re-send words that got no verdict
      for (const [w, x] of this.pending) {
        if (now() - x.t > 1800) {
          if (x.tries >= 4) { this.pending.delete(w); continue; }
          x.tries++; x.t = now(); this.pub({ t: 'w', w, p: x.path, r: this.round });
        }
      }
    }
  },

  // ── input ──
  bindGrid() {
    const el = $('pGrid');
    let drag = false;
    const cellAt = e => {
      const r = el.getBoundingClientRect(), n = this.n, cw = r.width / n;
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const c = Math.floor(x / cw), rw = Math.floor(y / cw);
      if (c < 0 || rw < 0 || c >= n || rw >= n) return -1;
      const dx = x - (c + .5) * cw, dy = y - (rw + .5) * cw;
      return Math.hypot(dx, dy) < cw * 0.46 ? rw * n + c : -1; // inner circle, so diagonals are easy
    };
    const add = i => {
      if (i < 0) return;
      const s = this.sel, last = s[s.length - 1];
      if (i === last) return;
      if (s.length >= 2 && s[s.length - 2] === i) { s.pop(); this.drawPath(); return; }
      if (s.includes(i)) return;
      if (s.length && !adjacent(last, i, this.n)) return;
      s.push(i); this.drawPath();
      if (navigator.vibrate) navigator.vibrate(8);
    };
    el.addEventListener('pointerdown', e => {
      if (this.phase !== 'play' || this.endAt - now() <= 0) return;
      e.preventDefault(); drag = true; this.sel = []; try { el.setPointerCapture(e.pointerId); } catch (x) {}
      add(cellAt(e));
    });
    el.addEventListener('pointermove', e => { if (drag) { e.preventDefault(); add(cellAt(e)); } });
    const end = () => { if (!drag) return; drag = false; this.submit(); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', e => e.preventDefault());
  },

  drawPath() {
    const tiles = $('pGrid').children;
    for (let i = 0; i < tiles.length; i++) {
      const on = this.sel.includes(i), mk = !this.sel.length && this.mark && this.mark.path.includes(i);
      tiles[i].className = 'tile' + (on ? ' sel' : mk ? ' ' + this.mark.cls : '');
    }
    const n = this.n, pts = this.sel.map(i => `${((i % n) + .5) * 100 / n},${(Math.floor(i / n) + .5) * 100 / n}`).join(' ');
    $('pPath').setAttribute('viewBox', '0 0 100 100');
    $('pPath').innerHTML = this.sel.length > 1 ? `<polyline points="${pts}"/>` : '';
    if (this.sel.length) { $('pWord').textContent = up(this.sel.map(i => this.grid[i]).join('')); $('pWord').className = 'pWord'; }
  },

  // briefly colour the tiles of the word that was just sent (unless a new swipe starts)
  markPath(path, cls) {
    this.mark = { path, cls }; this.drawPath();
    clearTimeout(this.clrT); this.clrT = setTimeout(() => { this.mark = null; this.drawPath(); }, 500);
  },

  flash(text, cls) {
    const w = $('pWord'); w.innerHTML = text; w.className = 'pWord'; void w.offsetWidth; w.className = 'pWord ' + cls;
  },

  submit() {
    const path = this.sel.slice();
    const w = path.map(i => this.grid[i]).join('');
    this.sel = [];
    if (path.length === 0) return;
    if (path.length < 3) { this.drawPath(); this.flash(up(w) + ' <small>za krótkie</small>', 'bad'); return; }
    if (this.words.has(w)) { this.flash(up(w) + ' <small>już masz</small>', 'dup'); this.markPath(path, 'dup'); return; }
    if (this.endAt - now() <= 0) { this.drawPath(); return; }
    this.pending.set(w, { path, t: now(), tries: 0 });
    this.pub({ t: 'w', w, p: path, r: this.round });
    this.flash(up(w) + ' <small>…</small>', 'wait');
    this.markPath(path, 'ok');
  },

  verdict(m) {
    if (m.r !== this.round) return;
    const was = this.pending.has(m.w);
    this.pending.delete(m.w);
    if (m.ok) {
      const isNew = !this.words.has(m.w);
      this.words.set(m.w, m.pts);
      if (isNew) { this.flash(`${up(m.w)} <small>+${m.pts}</small>`, 'ok'); if (navigator.vibrate) navigator.vibrate(30); }
      this.renderFound();
    } else if (was) {
      const why = { dict: 'nie ma w słowniku', short: 'za krótkie', late: 'po czasie', path: 'błąd' }[m.why] || 'nie';
      this.flash(`${up(m.w)} <small>${why}</small>`, 'bad');
      if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
    }
  },

  renderFound() {
    let s = 0; for (const p of this.words.values()) s += p;
    $('pPts').textContent = s; $('pCount').textContent = this.words.size;
    $('pFound').innerHTML = [...this.words.entries()].reverse().map(([w, p]) => `<span class="fw">${esc(up(w))}<i>+${p}</i></span>`).join('');
  },

  showSum(m, vip) {
    const s = m.sum, mine = s.words.filter(x => x[3].includes(this.pid)).sort((a, b) => (b[1] * (1 + b[2])) - (a[1] * (1 + a[2])));
    const rank = m.pl.slice().sort((a, b) => b.s - a.s).findIndex(p => p.i === this.pid) + 1, tot = this.me.s;
    if (m.ph === 'final') {
      show('pFinal');
      $('pFinalRank').innerHTML = (['🏆', '🥈', '🥉'][rank - 1] || '🎉') + '<br>' + rank + '. miejsce';
      $('pFinalPts').innerHTML = `Razem: <b>${tot}</b> pkt`;
      $('pAgain').classList.toggle('hidden', !vip);
      return;
    }
    show('pSum');
    $('pSumTitle').textContent = `Runda ${s.rd} – Twoje słowa`;
    $('pSumPts').innerHTML = `+${s.rp[this.pid] || 0} pkt · razem <b>${tot}</b> · ${rank}. miejsce`;
    $('pSumList').innerHTML = mine.length ? mine.map(([w, b, u]) => `<div class="prow${u ? ' uniq' : ''}"><span>${esc(up(w))}</span><span>${u ? '★ unikat +' + b * 2 : '+' + b}</span></div>`).join('') : '<div class="hint">Brak słów w tej rundzie.</div>';
    $('pNext').textContent = s.last ? '👑 Wyniki końcowe 🏆' : '👑 Następna runda ▶';
    $('pNext').classList.toggle('hidden', !vip);
  },
};

// keep the screen on while playing (the host phone must stay awake for the game to run)
let wakeLock = null;
function keepAwake() {
  if (!navigator.wakeLock || wakeLock) return;
  navigator.wakeLock.request('screen').then(l => { wakeLock = l; l.addEventListener('release', () => { wakeLock = null; }); }).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (Host.code || Player.code)) keepAwake(); });

// ───────────────────────── boot ─────────────────────────
(function boot() {
  const q = new URLSearchParams(location.search);
  const r = q.get('r'), h = q.get('h');
  const tvT = $('tvToggle');
  tvT.checked = localStorage.getItem('slowka-tv') === '1';
  const sync = () => {
    localStorage.setItem('slowka-tv', tvT.checked ? '1' : '0');
    $('hostBtn').innerHTML = tvT.checked ? '📺 Utwórz pokój<small>ten ekran będzie wspólnym ekranem gry</small>' : '📱 Utwórz pokój<small>grasz na tym telefonie i prowadzisz pokój</small>';
  };
  tvT.onchange = sync; sync();
  $('hostBtn').onclick = () => tvT.checked ? Host.start(true) : Player.initForm('', true);
  $('joinBtn').onclick = () => Player.initForm('');
  $('joinBack').onclick = () => { history.replaceState(null, '', location.pathname); show('home'); };
  if (r) Player.initForm(r.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4));
  else if (h && sessionStorage.getItem('slowka-host') === h) { Player.initForm('', true); if ($('nameIn').value) Player.join(); }
  else if (q.has('host')) Host.start(true);
})();
