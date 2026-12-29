/* CrashCall — © 2026 Ben Moran. All rights reserved. No copying, modification or redistribution without written permission. */
/* Which guideline each scenario tests. The full list lives in scn.debrief.refs; the main one is the first entry
   unless MAIN names others here (each string is the start of a reference in that scenario's list). */
(function () {
  const S = (window.Sim = window.Sim || {});
  const MAIN = {
    'icu-vent-tension': ['BTS Pleural'],
    'em-toxic-shock': ['NICE NG253'],
    'em-crohns-sepsis': ['Society for Endocrinology', 'NICE NG253'],
    'em-dissection': ['ESC 2024'],
    'em-htn-emergency': ['ESC/ESH 2023'],
    'em-major-burns': ['British Burn Association'],
    'em-facial-trauma': ['Difficult Airway Society 2025', 'NICE NG39'],
    'em-open-ptx': ['NICE NG39', 'American College of Surgeons'],
    'em-trauma-pregnancy': ['Faculty of Pre-Hospital Care', 'NICE NG39'],
    'em-blunt-aortic': ['ESC 2014'],
    'em-cord-injury': ['NICE NG41'],
    'an-ga-tiva': ['Association of Anaesthetists & SIVA', 'Royal College of Anaesthetists'],
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const li = (a) => `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  S.Guidelines = {
    MAIN,
    of(scn) {
      const refs = (scn.debrief && scn.debrief.refs) || [];
      const main = MAIN[scn.id] ? MAIN[scn.id].map((k) => refs.find((r) => r.startsWith(k))).filter(Boolean) : refs.slice(0, 1);
      return { main, other: refs.filter((r) => !main.includes(r)) };
    },
    // Before the case: closed until the learner opens it, because the name can give the diagnosis away.
    briefHTML(scn) {
      const g = this.of(scn); if (!g.main.length) return '';
      return `<details><summary>Show the guideline this case tests</summary><div class="bg-body"><b>Main guideline${g.main.length > 1 ? 's' : ''}</b>${li(g.main)}${g.other.length ? `<b>Also used in this case</b>${li(g.other)}` : ''}</div></details><p class="muted small">Optional. It may give away the diagnosis.</p>`;
    },
    debriefHTML(scn) {
      const g = this.of(scn); if (!g.main.length) return '';
      return `<h3>Guideline${g.main.length > 1 ? 's' : ''} tested</h3>${li(g.main)}${g.other.length ? `<h3>Other guidelines &amp; further reading</h3>${li(g.other)}` : ''}`;
    },
  };
})();
