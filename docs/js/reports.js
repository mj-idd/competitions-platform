// التقارير: طباعة/تصدير PDF بتنسيق رسمي (خط ثمانية وشعار الجمعية)، وتصدير Excel
import { cfg, pathFull, sectionName, pathOf } from './data.js';
import { esc, ar, fmt, dateAr } from './ui.js';
import { compute, scoreWords } from './scoring.js';

const head = (title, sub = '', comp = '') => `
  <div class="rh"><img src="assets/logo.png" alt="">
    <div class="t"><b>${esc(cfg().organization)}</b><span>${esc(cfg().platformName)}${comp ? ' — ' + esc(comp) : ''}</span></div>
    <div class="d">تاريخ الإصدار<br>${dateAr(Date.now())}</div></div>
  <h2>${esc(title)}</h2>${sub ? `<p style="text-align:center;margin:-6px 0 12px;color:#5b5044">${sub}</p>` : ''}`;
const foot = () => `<div class="foot">صدر من «${esc(cfg().platformName)}» — إدارة الشؤون التعليمية بجمعية رتّل لتحفيظ القرآن الكريم بنجران</div>`;

function printHTML(html, title) {
  const root = document.getElementById('print-root');
  root.innerHTML = `<div class="report">${html}</div>`;
  const old = document.title; document.title = title;
  const imgs = [...root.querySelectorAll('img')];
  Promise.all([document.fonts.ready, ...imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))]).then(() => {
    setTimeout(() => { window.print(); document.title = old; }, 150);
  });
}
export const PDF_HINT = 'تُفتح نافذة الطباعة: اختر «حفظ بتنسيق PDF» (Save as PDF) لحفظ الملف، أو اختر الطابعة للطباعة مباشرة.';

const totalOf = r => r.final?.total ?? null;
export function rankRows(rows) {
  const byPath = {};
  rows.forEach(r => (byPath[r.path + '|' + r.section] ||= []).push(r));
  Object.values(byPath).forEach(list => {
    list.filter(r => totalOf(r) != null).sort((a, b) => totalOf(b) - totalOf(a)).forEach((r, i, arr) => {
      r._rank = i > 0 && totalOf(arr[i - 1]) === totalOf(r) ? arr[i - 1]._rank : i + 1;
    });
  });
  return rows;
}

// ---------------------------------------------------------------- نتيجة المتسابق: لجنة التحكيم ودرجاتهم والمتوسط، ثم استمارة كل محكّم
export function printIndividual(r, scores, S) {
  const Q = r.Q;
  const subs = scores.filter(s => s.score);
  const committee = [...new Set([...Object.values(r.judgeNames || {}), ...subs.map(s => s.judgeName)])];
  const crit = Object.fromEntries((S.tilawaCriteria || []).map(c => [c.id, c.name]));
  const stName = id => (S.questionStatus.find(s => s.id === id) || {}).name || '';
  const P = S.perQuestion;
  const comp = r.competitionName || '';
  const fin = r.final;
  const summary = `${head('نتيجة المتسابق', '', comp)}
    <div class="kv"><div><b>اسم المتسابق:</b> ${esc(r.name)}</div><div><b>الجمعية:</b> ${esc(r.association)}</div><div><b>القسم:</b> ${esc(sectionName(r.section))}</div>
      <div><b>الفرع والمسار:</b> ${esc(pathFull(r.path))}</div><div><b>النموذج:</b> ${ar(r.formNumber)}</div><div><b>عدد الأسئلة:</b> ${ar(Q)}</div></div>
    <h2 style="font-size:16px;text-align:right">لجنة التحكيم</h2>
    <table><thead><tr><th style="width:40px">م</th><th>اسم المحكّم</th>${P.map(p => `<th>${esc(p.name)} (${ar(p.max)})</th>`).join('')}<th>المجموع (${ar(S.total)})</th><th>التوقيع</th></tr></thead><tbody>
    ${committee.map((n, i) => { const s = subs.find(x => x.judgeName === n && x.submitted); const c = s?.computed;
      return `<tr><td style="text-align:center">${ar(i + 1)}</td><td>${esc(n)}</td>${P.map(p => `<td>${c ? fmt(c.parts[p.id]) : '—'}</td>`).join('')}<td><b>${c ? fmt(c.total) : 'لم يُرسل'}</b></td><td style="width:110px"></td></tr>`; }).join('')}
    ${fin ? `<tr><th colspan="2">الدرجة المتوسطة — عدد المحكّمين: ${ar(fin.judges)}</th>${P.map(p => `<th>${fmt(fin.parts[p.id])}</th>`).join('')}<th>${fmt(fin.total)}</th><th></th></tr>` : ''}</tbody></table>
    ${fin ? `<p style="font-size:15px;text-align:center;margin:6px 0 4px"><b>الدرجة النهائية: ${fmt(fin.total)} من ${ar(S.total)}</b></p><p style="text-align:center;margin:0">كتابةً: ${esc(scoreWords(fin.total))}</p>
      <p style="text-align:center;color:#8b8072;font-size:11.5px">حُسبت الدرجة المتوسطة تلقائيًّا: مجموع درجات المحكّمين ÷ عددهم (${committee.length ? subs.filter(s => s.submitted).map(s => fmt(s.computed.total)).join(' + ') + ' ÷ ' + ar(subs.filter(s => s.submitted).length) : ''}).</p>` : '<p class="center">لم تكتمل الدرجة بعد.</p>'}
    <div class="sig"><div>رئيس لجنة التحكيم</div><div>مشرف الشؤون التعليمية</div><div>الختم</div></div>${foot()}<div class="page-break"></div>`;
  const sheets = subs.map(s => {
    const c = s.computed || compute(s.score, S, Q);
    const rows = Array.from({ length: Q }, (_, i) => {
      const p = c.perQ[i] || {}; const q = s.score.q[i] || {};
      const notes = (q.tilawaNotes || []).map(id => crit[id]).filter(Boolean).join('، ');
      return `<tr><td style="text-align:center">${ar(i + 1)}</td>${P.map(pp => `<td>${fmt(p[pp.id])} <small style="color:#8b8072">من ${fmt(p[pp.id + 'Max'])}</small></td>`).join('')}<td><b>${fmt(p.total)}</b></td><td>${esc(stName(q.status))}</td><td style="font-size:11px">${esc(notes)}</td></tr>`;
    }).join('');
    return `<div class="page-break">
      <div class="rh" style="justify-content:space-between">
        <div class="t" style="text-align:right"><b style="font-size:16px">المملكة العربية السعودية</b><b style="font-size:16px">جمعية رتّل لتحفيظ القرآن الكريم بمنطقة نجران</b><span>شهادة تسجيل رقم: ٣٦٠٩</span></div>
        <img src="assets/logo.png" style="height:72px"><img src="assets/moia.jpg" style="height:72px"><img src="assets/award.jpg" style="height:76px"></div>
      <h2 style="font-size:17px">استمارة التحكيم — ${esc(comp)}</h2>
      <div class="kv"><div><b>اسم المتسابق:</b> ${esc(r.name)}</div><div><b>الجهة المرشِّحة:</b> ${esc(r.association)}</div><div><b>الفرع:</b> ${esc(pathFull(r.path))}</div></div>
      <table><thead><tr><th style="width:40px">م</th>${P.map(p => `<th>${esc(p.name)} (${ar(p.max)})</th>`).join('')}<th>درجة السؤال</th><th>حالة السؤال</th><th>ملحوظات التلاوة</th></tr></thead><tbody>${rows}
        <tr><th>المجموع</th>${P.map(p => `<th>${fmt(c.parts[p.id])}</th>`).join('')}<th>${fmt(c.total)}</th><th colspan="2"></th></tr></tbody></table>
      <table><tbody><tr><th style="width:30%">المجموع الكلي رقمًا (${ar(S.total)})</th><td><b>${fmt(c.total)}</b></td></tr><tr><th>المجموع الكلي كتابةً</th><td>${esc(scoreWords(c.total))}</td></tr>
        <tr><th>الملحوظات</th><td style="height:60px;vertical-align:top">${esc(s.score.notes || '')}</td></tr></tbody></table>
      <div class="sig"><div>اسم المحكّم: ${esc(s.judgeName)}</div><div>التوقيع</div><div>التاريخ: ${dateAr(s.submittedAt || s.updatedAt)}</div></div>
      ${foot()}</div>`;
  }).join('');
  printHTML(summary + sheets, r.name);
}

// ---------------------------------------------------------------- كشف نتائج فرع/مسار
export function printBranch(rows, { path, section, association, competition = '' }) {
  const list = rankRows(rows.filter(r => r.path === path && (!section || r.section === section) && (!association || r.association === association)))
    .sort((a, b) => (a._rank || 999) - (b._rank || 999));
  const body = `${head(`كشف نتائج ${pathFull(path)}`, `${esc(pathOf(path).label)} — ${section ? 'قسم ' + esc(sectionName(section)) : 'القسمان'}${association ? ' — ' + esc(association) : ''}`, competition)}
    <table><thead><tr><th>الترتيب</th><th>اسم المتسابق</th><th>الجمعية</th><th>النموذج</th><th>الحفظ</th><th>التجويد</th><th>التلاوة</th><th>المجموع</th><th>الحالة</th></tr></thead><tbody>
    ${list.map(r => `<tr><td style="text-align:center"><b>${r._rank ? ar(r._rank) : '—'}</b></td><td>${esc(r.name)}</td><td>${esc(r.association)}</td><td>${ar(r.formNumber)}</td>
      <td>${fmt(r.final?.parts.hifz)}</td><td>${fmt(r.final?.parts.tajweed)}</td><td>${fmt(r.final?.parts.tilawa)}</td><td><b>${fmt(r.final?.total)}</b></td><td>${r.locked ? 'نهائية' : 'غير مكتملة'}</td></tr>`).join('') || '<tr><td colspan="9">لا نتائج</td></tr>'}
    </tbody></table><div class="sig"><div>رئيس لجنة التحكيم</div><div>مشرف الشؤون التعليمية</div><div>مدير الجمعية</div></div>${foot()}`;
  printHTML(body, `كشف ${pathFull(path)}`);
}

function stats(list) {
  const t = list.map(totalOf).filter(x => x != null);
  return { n: list.length, done: t.length, avg: t.length ? t.reduce((a, b) => a + b, 0) / t.length : null, max: t.length ? Math.max(...t) : null, min: t.length ? Math.min(...t) : null };
}
const statRow = (label, s) => `<tr><td>${label}</td><td>${ar(s.n)}</td><td>${ar(s.done)}</td><td>${fmt(s.avg)}</td><td>${fmt(s.max)}</td><td>${fmt(s.min)}</td></tr>`;
const statHead = first => `<thead><tr><th>${first}</th><th>المتسابقون</th><th>نتائج نهائية</th><th>المتوسط</th><th>الأعلى</th><th>الأدنى</th></tr></thead>`;
const allPaths = () => cfg().branches.flatMap(b => b.paths.map(p => p.id));

// ---------------------------------------------------------------- تقرير إحصائي لجمعية
export function printAssociation(rows, association, section, competition = '') {
  const list = rankRows(rows.filter(r => r.association === association && (!section || r.section === section)));
  const byPath = allPaths().map(p => [p, list.filter(r => r.path === p)]).filter(([, l]) => l.length);
  const top = [...list].filter(r => totalOf(r) != null).sort((a, b) => totalOf(b) - totalOf(a)).slice(0, 10);
  const body = `${head(`التقرير الإحصائي — ${association}`, section ? 'قسم ' + esc(sectionName(section)) : 'القسمان', competition)}
    <table>${statHead('البيان')}<tbody>${statRow('الإجمالي', stats(list))}
      ${cfg().sections.map(s => statRow('قسم ' + s.name, stats(list.filter(r => r.section === s.id)))).join('')}</tbody></table>
    <table>${statHead('الفرع والمسار')}<tbody>${byPath.map(([p, l]) => statRow(esc(pathFull(p)), stats(l))).join('') || '<tr><td colspan="6">لا بيانات</td></tr>'}</tbody></table>
    <h2 style="font-size:16px">أعلى الدرجات</h2>
    <table><thead><tr><th>م</th><th>الاسم</th><th>القسم</th><th>الفرع والمسار</th><th>الترتيب في مساره</th><th>المجموع</th></tr></thead><tbody>
    ${top.map((r, i) => `<tr><td>${ar(i + 1)}</td><td>${esc(r.name)}</td><td>${esc(sectionName(r.section))}</td><td>${esc(pathFull(r.path))}</td><td>${r._rank ? ar(r._rank) : '—'}</td><td><b>${fmt(totalOf(r))}</b></td></tr>`).join('') || '<tr><td colspan="6">لا نتائج</td></tr>'}</tbody></table>${foot()}`;
  printHTML(body, `تقرير ${association}`);
}

// ---------------------------------------------------------------- التقرير العام للتصفيات
export function printGeneral(rows, section, competition = '') {
  const list = rankRows(rows.filter(r => !section || r.section === section));
  const C = cfg();
  const tops = allPaths().map(p => {
    const l = list.filter(r => r.path === p && totalOf(r) != null).sort((a, b) => totalOf(b) - totalOf(a)).slice(0, 3);
    return l.length ? `<tr><td>${esc(pathFull(p))}</td>${[0, 1, 2].map(i => `<td>${l[i] ? `${esc(l[i].name)}<br><small>${esc(l[i].association)} — ${fmt(totalOf(l[i]))}</small>` : '—'}</td>`).join('')}</tr>` : '';
  }).join('');
  const body = `${head('التقرير العام', section ? 'قسم ' + esc(sectionName(section)) : 'قسما البنين والبنات', competition)}
    <table>${statHead('البيان')}<tbody>${statRow('الإجمالي', stats(list))}${C.sections.map(s => statRow('قسم ' + s.name, stats(list.filter(r => r.section === s.id)))).join('')}</tbody></table>
    <table>${statHead('الفرع')}<tbody>${C.branches.map(b => statRow(esc(b.name), stats(list.filter(r => r.branch === b.id)))).join('')}</tbody></table>
    <table>${statHead('الجمعية')}<tbody>${C.associations.map(a => [a, list.filter(r => r.association === a)]).filter(([, l]) => l.length).map(([a, l]) => statRow(esc(a), stats(l))).join('') || '<tr><td colspan="6">لا بيانات</td></tr>'}</tbody></table>
    <h2 style="font-size:16px">المراكز الأولى في كل مسار</h2>
    <table><thead><tr><th>الفرع والمسار</th><th>الأول</th><th>الثاني</th><th>الثالث</th></tr></thead><tbody>${tops || '<tr><td colspan="4">لا نتائج</td></tr>'}</tbody></table>
    <div class="sig"><div>رئيس لجنة التحكيم</div><div>مشرف الشؤون التعليمية</div><div>مدير الجمعية</div></div>${foot()}`;
  printHTML(body, `التقرير العام — ${competition}`);
}

// ---------------------------------------------------------------- Excel
async function loadXLSX() {
  if (window.XLSX) return window.XLSX;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('تعذّر تحميل مكتبة Excel')); document.head.appendChild(s); });
  return window.XLSX;
}
export async function exportExcel(rows, name = 'نتائج-التصفيات') {
  const X = await loadXLSX();
  const data = rankRows(rows).map(r => ({
    'الترتيب في المسار': r._rank || '', 'اسم المتسابق': r.name, 'القسم': sectionName(r.section), 'الجمعية': r.association,
    'المسابقة': r.competitionName || '', 'الفرع والمسار': pathFull(r.path), 'رقم البطاقة': r.card, 'النموذج': r.formNumber,
    'الحفظ': r.final?.parts.hifz ?? '', 'التجويد': r.final?.parts.tajweed ?? '', 'التلاوة والترتيل': r.final?.parts.tilawa ?? '',
    'المجموع': r.final?.total ?? '', 'عدد المحكّمين': r.submittedCount || 0, 'لجنة التحكيم': Object.values(r.judgeNames || {}).join('، '), 'الحالة': r.locked ? 'نهائية' : 'غير مكتملة',
    'التاريخ': new Date(r.createdAt).toLocaleString('ar-SA'),
  }));
  const ws = X.utils.json_to_sheet(data);
  ws['!cols'] = Object.keys(data[0] || { a: 1 }).map(k => ({ wch: Math.max(12, k.length + 4) }));
  const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  X.utils.book_append_sheet(wb, ws, 'النتائج');
  X.writeFile(wb, `${name}.xlsx`);
}
