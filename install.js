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
  // Chrome, Edge and Android offer a direct install prompt
  let deferred = null; const btn = document.getElementById('installBtn');
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; if (btn) btn.hidden = false; });
  if (btn) btn.onclick = async () => { if (!deferred) return; deferred.prompt(); try { await deferred.userChoice; } catch (err) { /* ignore */ } deferred = null; btn.hidden = true; };
  window.addEventListener('appinstalled', () => { if (btn) btn.hidden = true; const s = box.querySelector('.inst-status'); if (s) s.textContent = 'Installed. CrashCall is now on your home screen or in your apps.'; });
})();
