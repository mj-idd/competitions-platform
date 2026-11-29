// أدوات الواجهة المشتركة
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AR = '٠١٢٣٤٥٦٧٨٩';
export const ar = n => String(n).replace(/\d/g, d => AR[d]);
export const fmt = (n, d = 2) => (n == null || isNaN(n) ? '—' : ar(Number(n.toFixed(d)).toString()).replace('.', '٫'));
export const dateAr = t => new Date(t).toLocaleDateString('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'long', year: 'numeric' });
export const timeAr = t => new Date(t).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });

export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

export function toast(msg, kind = '') {
  let box = $('.toasts'); if (!box) { box = h('<div class="toasts"></div>'); document.body.appendChild(box); }
  const t = h(`<div class="toast ${kind}">${esc(msg)}</div>`); box.appendChild(t);
  setTimeout(() => { t.style.transition = 'opacity .4s'; t.style.opacity = 0; setTimeout(() => t.remove(), 400); }, 3200);
}

export function confirmBox({ title, body, ok = 'تأكيد', cancel = 'تراجع', danger = false }) {
  return new Promise(res => {
    const m = h(`<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><div style="color:var(--ink-2)">${body}</div>
      <div class="btn-row" style="margin-top:22px;justify-content:flex-end">
        <button class="btn" data-r="0">${esc(cancel)}</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-r="1">${esc(ok)}</button></div></div></div>`);
    m.addEventListener('click', e => { const r = e.target.dataset.r; if (r != null || e.target === m) { m.remove(); res(r === '1'); } });
    document.body.appendChild(m); m.querySelector('[data-r="1"]').focus();
  });
}

export function promptBox({ title, fields, ok = 'حفظ', note = '' }) {
  return new Promise(res => {
    const fieldHtml = f => {
      if (f.checks) return `<div class="chips" data-checks="${f.name}">${f.checks.map(o => `<button type="button" class="chip ${(f.value || []).includes(o[0]) ? 'on' : ''}" data-v="${esc(o[0])}">${esc(o[1])}</button>`).join('')}</div>`;
      if (f.options) return `<select class="in" name="${f.name}">${f.options.map(o => `<option value="${esc(o[0])}" ${o[0] === f.value ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
      return `<input class="in" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value || '')}" ${f.pattern ? `pattern="${f.pattern}"` : ''} ${f.required === false ? '' : 'required'} ${f.minlength ? `minlength="${f.minlength}"` : ''} inputmode="${f.numeric ? 'numeric' : 'text'}" autocomplete="off" dir="auto">`;
    };
    const m = h(`<div class="modal-bg"><form class="modal"><h3>${esc(title)}</h3>${note ? `<p class="muted" style="margin-top:0">${note}</p>` : ''}
      <div class="grid" style="gap:12px">${fields.map(f => `<label class="f"><span>${esc(f.label)}</span>${fieldHtml(f)}${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}</label>`).join('')}</div>
      <div class="btn-row" style="margin-top:22px;justify-content:flex-end"><button type="button" class="btn" data-c>تراجع</button><button class="btn primary">${esc(ok)}</button></div></form></div>`);
    m.querySelectorAll('[data-checks] .chip').forEach(c => c.onclick = () => c.classList.toggle('on'));
    m.querySelector('[data-c]').onclick = () => { m.remove(); res(null); };
    m.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(e.target));
      m.querySelectorAll('[data-checks]').forEach(g => { d[g.dataset.checks] = [...g.querySelectorAll('.chip.on')].map(c => c.dataset.v); });
      m.remove(); res(d);
    };
    document.body.appendChild(m); m.querySelector('input,select')?.focus();
  });
}

export const STAR = `<svg class="star" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1.1">
  <path d="M50 6l12.7 30.6L94 50 62.7 62.7 50 94 37.3 62.7 6 50l31.3-13.4z" stroke-opacity=".55"/>
  <path d="M50 18l22.6 9.4L82 50l-9.4 22.6L50 82l-22.6-9.4L18 50l9.4-22.6z" stroke-opacity=".35"/>
  <circle cx="50" cy="50" r="22" stroke-opacity=".25"/></svg>`;

export function levelPill(l) { return `<span class="pill lvl-${l}">${{ easy: 'سهل', medium: 'متوسط', hard: 'صعب' }[l] || l}</span>`; }

export function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec)); const m = Math.floor(s / 60);
  return ar(`${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`);
}

export async function toggleFullscreen(on) {
  const want = on ?? !document.fullscreenElement;
  try { if (want) await document.documentElement.requestFullscreen(); else if (document.fullscreenElement) await document.exitFullscreen(); } catch { }
  document.body.classList.toggle('fs', want);
}
document.addEventListener('fullscreenchange', () => document.body.classList.toggle('fs', !!document.fullscreenElement));

export function randomCode(n = 6) { let s = ''; const a = crypto.getRandomValues(new Uint32Array(n)); for (const x of a) s += x % 10; return s[0] === '0' ? '1' + s.slice(1) : s; }
export function shuffle(arr) { const a = arr.slice(); const r = crypto.getRandomValues(new Uint32Array(a.length)); for (let i = a.length - 1; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
