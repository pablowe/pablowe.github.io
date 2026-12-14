// Shared leaderboard on Supabase.
// Table kukirin_scores(name, score, updated_at) is public-read; writes only go through
// the submit_score() function, which keeps each player's best score.
(() => {
  const SUPABASE_URL = 'https://doiqixlhawcuikpxuxfw.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_SbhPYRIbeaj-XxEjEQ5XUA_OT5dyxmv'; // public key, safe in the browser
  const NAME_KEY = 'kukirin_name';
  const SENT_KEY = 'kukirin_sent_best';

  const $ = id => document.getElementById(id);
  const enabled = !!(SUPABASE_URL && SUPABASE_KEY);
  const headers = { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY, 'Content-Type': 'application/json' };
  let lastScore = 0;
  let cache = null;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cleanName = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  const myName = () => cleanName(localStorage.getItem(NAME_KEY));

  async function load() {
    const r = await fetch(SUPABASE_URL + '/rest/v1/kukirin_scores?select=name,score&order=score.desc,updated_at.asc&limit=100',
      { headers, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    cache = (await r.json()).map(e => ({ n: e.name, s: e.score }));
    return cache;
  }

  async function submit(name, score) {
    const r = await fetch(SUPABASE_URL + '/rest/v1/rpc/submit_score', {
      method: 'POST', headers, body: JSON.stringify({ p_name: name, p_score: score })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return load();
  }

  function rows(list, limit, highlight) {
    if (!list.length) return '<li class="lb-empty">Jeszcze nikt nie grał. Bądź pierwszy!</li>';
    const hk = (highlight || '').toLowerCase();
    const row = (e, i) => `<li class="${e.n.toLowerCase() === hk ? 'me' : ''}"><span class="lb-pos">${i + 1}.</span><span class="lb-name">${esc(e.n)}</span><b>${e.s}</b></li>`;
    let html = list.slice(0, limit).map(row).join('');
    const myPos = list.findIndex(e => e.n.toLowerCase() === hk);
    if (hk && myPos >= limit) html += '<li class="lb-gap">…</li>' + row(list[myPos], myPos);
    return html;
  }

  // ---------- game-over panel ----------
  function setStatus(t) { $('lbStatus').textContent = t; }

  async function showOverBoard() {
    const ol = $('lbOverList');
    try { ol.innerHTML = rows(await load(), 5, myName()); }
    catch { ol.innerHTML = '<li class="lb-empty">Brak połączenia z rankingiem</li>'; }
  }

  async function saveScore() {
    const name = cleanName($('lbName').value);
    if (!name) { $('lbName').focus(); return setStatus('Wpisz imię'); }
    localStorage.setItem(NAME_KEY, name);
    const sent = +(localStorage.getItem(SENT_KEY) || 0);
    $('lbSave').disabled = true; setStatus('Zapisuję…');
    try {
      const list = await submit(name, lastScore);
      if (lastScore > sent) localStorage.setItem(SENT_KEY, lastScore);
      const pos = list.findIndex(e => e.n.toLowerCase() === name.toLowerCase()) + 1;
      const me = list[pos - 1];
      setStatus(!pos ? 'Zapisane!' : me.s > lastScore ? `Twój rekord w rankingu to ${me.s} (miejsce ${pos}).` : `Zapisane! Miejsce ${pos} 🎉`);
      $('lbOverList').innerHTML = rows(list, 5, name);
      $('lbForm').classList.add('done');
    } catch {
      setStatus('Nie udało się zapisać. Spróbuj jeszcze raz.');
    }
    $('lbSave').disabled = false;
  }

  window.addEventListener('kukirin:over', e => {
    if (!enabled) return;
    lastScore = Math.floor(e.detail.score) || 0;
    $('lbName').value = myName();
    $('lbForm').classList.remove('done');
    setStatus('');
    $('lbOver').classList.remove('hidden');
    showOverBoard();
    // returning player who beat their saved score: save automatically
    const sent = +(localStorage.getItem(SENT_KEY) || 0);
    if (myName() && lastScore > sent && lastScore > 0) saveScore();
  });

  // ---------- full ranking screen ----------
  async function openRanking() {
    const ol = $('lbFullList');
    $('ranking').classList.remove('hidden');
    ol.innerHTML = cache ? rows(cache, 100, myName()) : '<li class="lb-empty">Ładowanie…</li>';
    try { ol.innerHTML = rows(await load(), 100, myName()); }
    catch { if (!cache) ol.innerHTML = '<li class="lb-empty">Brak połączenia z rankingiem</li>'; }
  }

  if (!enabled) return;
  $('lbMenuBtn').classList.remove('hidden');
  $('lbMenuBtn').addEventListener('click', openRanking);
  $('lbOverBtn').addEventListener('click', openRanking);
  $('lbClose').addEventListener('click', () => $('ranking').classList.add('hidden'));
  $('lbSave').addEventListener('click', saveScore);
  $('lbName').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') saveScore(); });
  ['pointerdown', 'touchstart'].forEach(ev => $('lbName').addEventListener(ev, e => e.stopPropagation()));
})();
