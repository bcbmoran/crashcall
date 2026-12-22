/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* "Use CrashCall as an app": shows the steps for this device first, and a one-tap Install button where the browser offers one. */
(function () {
  const box = document.getElementById('installApp'); if (!box) return;
  const ua = navigator.userAgent || '';
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const mac = !ios && /Macintosh/.test(ua);
  const safari = /Safari/.test(ua) && !/Chrome|CriOS|Edg|FxiOS|Firefox/.test(ua);
  const mine = ios ? 'ios' : android ? 'android' : mac && safari ? 'mac' : 'desktop';
  if (standalone) { box.classList.add('installed'); const s = box.querySelector('.inst-status'); if (s) s.textContent = 'You are using CrashCall as an app.'; }
  const card = box.querySelector(`[data-dev="${mine}"]`);
  if (card) { card.classList.add('this-device'); card.parentNode.prepend(card); const t = card.querySelector('.inst-this'); if (t) t.hidden = false; }
  const oth = document.getElementById('instOther'); if (oth) oth.onclick = () => { const o = box.classList.toggle('all'); oth.setAttribute('aria-expanded', o); oth.textContent = o ? 'Show this device only' : 'Show steps for other devices'; };
  // Chrome, Edge and Android offer a direct install prompt
  let deferred = null; const btn = document.getElementById('installBtn');
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; if (btn) btn.hidden = false; });
  if (btn) btn.onclick = async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (err) { /* ignore */ } deferred = null; btn.hidden = true; };
  window.addEventListener('appinstalled', () => { if (btn) btn.hidden = true; const s = box.querySelector('.inst-status'); if (s) s.textContent = 'Installed. CrashCall is now on your home screen or in your apps.'; });
})();

/* Offline support: register the service worker, offer a refresh when a new version arrives, and say when we're offline. */
(function () {
  const bar = (id, html, kind) => {
    let el = document.getElementById(id);
    if (!el) { el = document.createElement('div'); el.id = id; el.className = 'net-bar ' + (kind || ''); el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = html; el.hidden = false; return el;
  };
  const offline = () => { const el = bar('offlineBar', '<span>You’re offline. Cases still work; sign-in, saving progress and the leaderboard need the internet.</span><button type="button" class="net-x" aria-label="Dismiss">✕</button>', 'off'); clearTimeout(offline.t); offline.t = setTimeout(() => { el.hidden = true; }, 8000); };
  const online = () => { const el = document.getElementById('offlineBar'); if (el) el.hidden = true; };
  window.addEventListener('offline', offline); window.addEventListener('online', online);
  if (!navigator.onLine) offline();
  document.addEventListener('click', (e) => { if (e.target.closest('.net-x')) e.target.closest('.net-bar').hidden = true; });

  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      const offer = (w) => {
        const el = bar('updateBar', '<span>A new version of CrashCall is ready.</span><button type="button" class="net-btn">Refresh</button>', 'upd');
        el.querySelector('.net-btn').onclick = () => w.postMessage('skipWaiting');
      };
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing; if (!w) return;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
      setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded) return; reloaded = true; location.reload(); });
  });
})();
