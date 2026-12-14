// منصة المسابقات — نقطة البدء والتوجيه بين الصفحات
import { initStore, store, MODE } from './store.js';
import { loadStatic, cfg } from './data.js';
import { $, h, esc, toast, promptBox } from './ui.js';

const routes = {
  '': () => import('./home.js').then(m => m.renderHome),
  contestant: () => import('./contestant.js').then(m => m.renderContestant),
  judge: () => import('./judge.js').then(m => m.renderJudge),
  admin: () => import('./admin.js').then(m => m.renderAdmin),
  setup: () => import('./admin.js').then(m => m.renderSetup),
};

let cleanup = [];
export function onLeave(fn) { cleanup.push(fn); }

// شريحة المستخدم في الترويسة: الاسم والصفة، وتغيير كلمة المرور، والخروج
export async function refreshUserChip() {
  const el = $('#user-chip');
  const me = await store.currentStaff().catch(() => null);
  if (!me) { el.classList.add('hide'); el.innerHTML = ''; return; }
  el.classList.remove('hide');
  const first = (me.name || '؟').trim()[0];
  el.innerHTML = `<button type="button" aria-haspopup="true"><span class="av">${esc(first)}</span><span class="nm">${esc(me.name)}<small>${esc(me.title || (me.role === 'judge' ? 'محكّم' : 'مشرف'))}</small></span></button>`;
  el.querySelector('button').onclick = e => {
    e.stopPropagation();
    if (el.querySelector('.user-menu')) { el.querySelector('.user-menu').remove(); return; }
    const m = h(`<div class="user-menu">
      ${me.role === 'admin' ? '<a href="#/admin">لوحة الإدارة</a>' : ''}<a href="#/judge">صفحة المحكّم</a>
      <button data-a="pw">تغيير كلمة المرور</button><button data-a="out">تسجيل الخروج</button></div>`);
    el.appendChild(m);
    m.onclick = async ev => {
      const a = ev.target.dataset.a; m.remove();
      if (a === 'out') { await store.signOut(); refreshUserChip(); location.hash = '#/'; }
      if (a === 'pw') {
        const d = await promptBox({ title: 'تغيير كلمة المرور', fields: [
          { name: 'old', label: 'كلمة المرور الحالية', type: 'password' },
          { name: 'n1', label: 'كلمة المرور الجديدة (ستة أحرف أو أرقام على الأقل)', type: 'password' },
          { name: 'n2', label: 'أعد كتابة كلمة المرور الجديدة', type: 'password' }] });
        if (!d) return;
        if (d.n1 !== d.n2) return toast('كلمتا المرور الجديدتان غير متطابقتين', 'err');
        if (d.n1.length < 6) return toast('كلمة المرور قصيرة؛ ستة أحرف أو أرقام على الأقل', 'err');
        try { await store.changePassword(d.old, d.n1); toast('غُيّرت كلمة المرور', 'ok'); } catch (err) { toast(err.message, 'err'); }
      }
    };
  };
}
document.addEventListener('click', () => document.querySelector('.user-menu')?.remove());

async function route() {
  cleanup.forEach(f => { try { f(); } catch { } }); cleanup = [];
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const name = routes[parts[0]] ? parts[0] : '';
  const main = $('main');
  main.innerHTML = '';
  const view = h('<div class="view"></div>');
  main.appendChild(view);
  try { (await routes[name]())(view, parts.slice(1)); }
  catch (e) { console.error(e); view.innerHTML = `<div class="card notice">تعذّر فتح الصفحة: ${esc(e.message)}</div>`; }
  refreshUserChip();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function boot() {
  await loadStatic();
  $('#mode-chip').classList.toggle('hide', MODE !== 'demo');
  $('#brand').addEventListener('click', () => { location.hash = '#/judge'; });
  $('#brand').addEventListener('keydown', e => { if (e.key === 'Enter') location.hash = '#/judge'; });
  try { await initStore(); }
  catch (e) { $('main').innerHTML = `<div class="card notice">تعذّر الاتصال بقاعدة البيانات: ${esc(e.message)}</div>`; return; }
  window.addEventListener('hashchange', route);
  route();
}
boot();
export { store, toast };

// تنبيه بالتحديث: إذا تغيّرت إعدادات المسابقة (الفروع والمسارات ونظام الدرجات) والصفحة مفتوحة من قبل،
// يظهر شريط يطلب تحديث الصفحة، حتى لا يعمل جهاز بإعدادات قديمة
(() => {
  let base = null;
  const sig = async () => {
    const [c, s] = await Promise.all(['data/config.json', 'data/scoring.json'].map(u => fetch(u + '?v=' + Date.now(), { cache: 'no-store' }).then(r => r.text())));
    return c.length + ':' + s.length + ':' + c.slice(-200) + s.slice(-200);
  };
  const check = async () => {
    try {
      const v = await sig();
      if (base === null) { base = v; return; }
      if (v !== base && !document.querySelector('.update-bar')) {
        const b = document.createElement('div'); b.className = 'update-bar';
        b.innerHTML = 'حُدّثت المنصة؛ اضغط هنا لتحديث الصفحة قبل اختبار المتسابق التالي';
        b.style.cssText = 'position:fixed;inset:auto 0 0 0;z-index:9999;background:#b3261e;color:#fff;text-align:center;padding:14px;font:700 18px/1.4 inherit;cursor:pointer';
        b.onclick = () => location.reload(); document.body.appendChild(b);
      }
    } catch { }
  };
  check(); setInterval(check, 60000);
})();
