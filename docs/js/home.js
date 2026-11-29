import { cfg } from './data.js';
import { MODE, DEMO_STAFF } from './store.js';
import { ar, esc } from './ui.js';

const ICONS = {
  contestant: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 20c8-4 16-4 24 2 8-6 16-6 24-2v30c-8-4-16-4-24 2-8-6-16-6-24-2z"/><path d="M32 22v30"/></svg>`,
  judge: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><rect x="14" y="10" width="36" height="46" rx="4"/><path d="M24 10V6h16v4M22 26h20M22 34h20M22 42h12"/><path d="M38 44l4 4 8-9"/></svg>`,
  admin: `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 54V30M24 54V18M38 54V36M52 54V10"/><path d="M6 54h52"/></svg>`,
};

export function renderHome(v) {
  const C = cfg();
  const demo = MODE === 'demo' ? `
    <div class="card" style="margin-top:28px">
      <div class="card-h"><h2>بيانات الدخول التجريبية</h2><span class="sub">تعمل في الوضع التجريبي قبل الربط بقاعدة البيانات</span></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>الدور</th><th>القسم</th><th>رمز الدخول</th></tr></thead><tbody>
      ${DEMO_STAFF.map(s => `<tr><td>${esc(s.name)}</td><td>${{ boys: 'بنين', girls: 'بنات', all: 'الكل' }[s.section]}</td><td class="num" style="letter-spacing:.15em">${ar(s.code)}</td></tr>`).join('')}
      <tr><td>المتسابق</td><td>—</td><td>لا يحتاج رمزًا؛ يدخل «رمز الجلسة» الذي يظهر عند المحكّم</td></tr>
      </tbody></table></div>
      <p class="hint">للتجربة: افتح «صفحة المحكّم» في تبويب، و«شاشة المتسابق» في تبويب آخر من المتصفح نفسه، فترى الربط اللحظي بينهما.</p>
    </div>` : '';
  v.innerHTML = `
    <section class="hero">
      <div class="ornament"><svg width="26" height="26" viewBox="0 0 100 100" fill="currentColor"><path d="M50 6l12.7 30.6L94 50 62.7 62.7 50 94 37.3 62.7 6 50l31.3-13.4z"/></svg></div>
      <h1>${esc(C.platformName)}</h1>
      <p>نماذج اختبارات ${esc(C.competitionTitle)} — بقسمَي البنين والبنات، مع الرصد والتحكيم اللحظي ولوحة الشؤون التعليمية.</p>
    </section>
    <div class="grid g3 roles">
      <a class="card role" href="#/contestant" style="text-decoration:none;color:inherit"><div class="ico">${ICONS.contestant}</div><h3>شاشة المتسابق</h3><p>إدخال البيانات واختيار النموذج</p></a>
      <a class="card role" href="#/judge" style="text-decoration:none;color:inherit"><div class="ico">${ICONS.judge}</div><h3>صفحة المحكّم</h3><p>الأسئلة والمصحف ورصد الدرجات</p></a>
      <a class="card role" href="#/admin" style="text-decoration:none;color:inherit"><div class="ico">${ICONS.admin}</div><h3>إدارة الشؤون التعليمية</h3><p>النتائج والتقارير والإعدادات</p></a>
    </div>
    ${demo}`;
}
