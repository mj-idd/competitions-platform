import { cfg, listCompetitions } from './data.js';
import { MODE, DEMO_STAFF, store } from './store.js';
import { esc } from './ui.js';

const ICONS = {
  contestant: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 20c8-4 16-4 24 2 8-6 16-6 24-2v30c-8-4-16-4-24 2-8-6-16-6-24-2z"/><path d="M32 22v30"/></svg>`,
  judge: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><rect x="14" y="10" width="36" height="46" rx="4"/><path d="M24 10V6h16v4M22 26h20M22 34h20M22 42h12"/><path d="M38 44l4 4 8-9"/></svg>`,
  admin: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 54V30M24 54V18M38 54V36M52 54V10"/><path d="M6 54h52"/></svg>`,
  medal: `<svg viewBox="0 0 64 64" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="32" cy="38" r="16"/><path d="M22 8l10 16 10-16M32 30l3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6-4.5-4 6-1z"/></svg>`,
};

export async function renderHome(v) {
  const comps = (await listCompetitions(store)).filter(c => c.active !== false);
  const demo = MODE === 'demo' ? `
    <div class="card" style="margin-top:28px">
      <div class="card-h"><h2>بيانات الدخول التجريبية</h2><span class="sub">للوضع التجريبي فقط</span></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>الحساب</th><th>اسم المستخدم</th><th>كلمة المرور</th></tr></thead><tbody>
      ${DEMO_STAFF.map(s => `<tr><td>${esc(s.name)}</td><td>${esc(s.username)}</td><td>${esc(s.password)}</td></tr>`).join('')}
      </tbody></table></div></div>` : '';
  v.innerHTML = `
    <section class="hero">
      <div class="ornament"><svg width="26" height="26" viewBox="0 0 100 100" fill="currentColor"><path d="M50 6l12.7 30.6L94 50 62.7 62.7 50 94 37.3 62.7 6 50l31.3-13.4z"/></svg></div>
      <h1>${esc(cfg().platformName)}</h1>
      <p>منصة اختبارات المسابقات القرآنية في ${esc(cfg().organization)}، بقسمَي البنين والبنات: نماذج الأسئلة، والتحكيم والرصد اللحظي، ولوحة الشؤون التعليمية.</p>
    </section>
    <div class="ornament" style="margin-top:26px">المسابقات</div>
    <div class="grid g2">${comps.map(c => `
      <div class="card comp-card">${c.id === 'king-salman' ? '<img class="klogo-round" src="assets/award-round.png" alt="شعار جائزة الملك سلمان">' : `<div class="medal">${ICONS.medal}</div>`}<div><h3 style="font-size:20px;color:var(--bronze-deep)">${esc(c.name)}</h3><p class="muted" style="margin:2px 0 0;font-size:14px">${c.note ? esc(c.note) : c.id === 'king-salman' ? 'ستة فروع: القرآن كاملًا بالقراءات العشر، والقرآن كاملًا مع تفسير مفرداته، والقرآن كاملًا، وعشرون جزءًا، وعشرة أجزاء، وخمسة أجزاء' : ''}</p></div></div>`).join('')}</div>
    <div class="grid g3 roles">
      <a class="card role" href="#/contestant" style="text-decoration:none;color:inherit"><div class="ico">${ICONS.contestant}</div><h3>شاشة المتسابق</h3><p>اختيار الاسم المسجّل والنموذج</p></a>
      <a class="card role" href="#/judge" style="text-decoration:none;color:inherit"><div class="ico">${ICONS.judge}</div><h3>صفحة المحكّم</h3><p>الأسئلة والمصحف ورصد الدرجات</p></a>
      <a class="card role" href="#/admin" style="text-decoration:none;color:inherit"><div class="ico">${ICONS.admin}</div><h3>إدارة الشؤون التعليمية</h3><p>المتسابقون والنتائج والتقارير</p></a>
    </div>
    ${demo}`;
}
