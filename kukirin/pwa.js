/* Kukirin – install as an app (PWA): service worker, Android install prompt, iOS instructions.
   Opening the page with ?install=1 (the QR code does this) shows the install sheet right away. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const ua = navigator.userAgent;
  const isStandalone = () =>
    matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches ||
    navigator.standalone === true;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const inAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|Messenger|Line\/|TikTok|Snapchat|musical_ly/i.test(ua);
  const iosOtherBrowser = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/kukirin/sw.js', { scope: '/kukirin/' }).catch(() => { });
    });
  }

  const params = new URLSearchParams(location.search);
  const wantInstall = params.has('install');
  // drop ?install so a home-screen shortcut made from this page does not keep it
  if (wantInstall) history.replaceState(null, '', location.pathname);

  const btn = $('installBtn'), sheet = $('installSheet'), body = $('installBody');
  let deferred = null;

  function refreshButton() {
    const show = !isStandalone() && (deferred || isIOS || isAndroid);
    btn.classList.toggle('hidden', !show);
  }

  const shareIcon = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const addIcon = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const dotsIcon = '<b class="key">⋮</b>';

  function render() {
    if (isStandalone()) {
      body.innerHTML = '<h3>Gra jest już zainstalowana 🎉</h3><p>Uruchamiaj ją z ikonki na ekranie telefonu.</p>';
      return;
    }
    if (deferred) {
      body.innerHTML = `
        <h3>Zainstaluj grę 📲</h3>
        <p>Dodaj „Kukirin” na ekran telefonu – uruchamia się jak aplikacja, na pełnym ekranie i działa bez internetu.</p>
        <button class="big" id="doInstall">Zainstaluj</button>`;
      $('doInstall').addEventListener('click', async () => {
        const d = deferred; if (!d) return;
        deferred = null;
        d.prompt();
        try { await d.userChoice; } catch (e) { }
        close(); refreshButton();
      });
      return;
    }
    if (inAppBrowser) {
      body.innerHTML = `
        <h3>Otwórz w przeglądarce</h3>
        <p>Ta aplikacja otworzyła stronę w swoim okienku. Stuknij menu <b class="key">⋯</b> i wybierz
        <b>„Otwórz w ${isIOS ? 'Safari' : 'przeglądarce'}”</b>, a potem zainstaluj grę stamtąd.</p>`;
      return;
    }
    if (isIOS) {
      body.innerHTML = `
        <h3>Dodaj grę do ekranu 📲</h3>
        <ol class="steps">
          <li>Stuknij <b>Udostępnij</b> ${shareIcon}
            <small>${iosOtherBrowser ? 'przy pasku adresu' : 'na pasku Safari – w nowym iOS schowane pod <b class="key">⋯</b>'}</small></li>
          <li>Przewiń i wybierz <b>„Do ekranu początkowego”</b> ${addIcon}</li>
          <li>Stuknij <b>„Dodaj”</b> – gra pojawi się jako ikonka</li>
        </ol>`;
      return;
    }
    if (isAndroid) {
      body.innerHTML = `
        <h3>Dodaj grę do ekranu 📲</h3>
        <ol class="steps">
          <li>Otwórz menu przeglądarki ${dotsIcon}</li>
          <li>Wybierz <b>„Zainstaluj aplikację”</b> albo <b>„Dodaj do ekranu głównego”</b></li>
          <li>Potwierdź – gra pojawi się jako ikonka</li>
        </ol>`;
      return;
    }
    body.innerHTML = `
      <h3>Zagraj na telefonie 📱</h3>
      <p>Zeskanuj kod aparatem telefonu – strona od razu zaproponuje instalację.</p>
      <img class="qr" src="assets/qr-install.png" alt="Kod QR do instalacji gry">`;
  }

  function open() { render(); sheet.classList.remove('hidden'); }
  function close() { sheet.classList.add('hidden'); }

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    refreshButton();
    if (!sheet.classList.contains('hidden')) render();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null; refreshButton();
    if (!sheet.classList.contains('hidden')) render();
  });

  btn.addEventListener('click', open);
  $('installClose').addEventListener('click', close);
  sheet.addEventListener('click', e => { if (e.target === sheet) close(); });

  refreshButton();
  if (wantInstall && !isStandalone()) {
    // on Android give Chrome a moment to offer its install prompt before choosing what to show
    setTimeout(open, isAndroid && !deferred ? 1200 : 300);
  }
})();
