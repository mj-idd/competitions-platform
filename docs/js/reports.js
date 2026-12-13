// التقارير: معاينة ثم حفظ PDF بتنسيق رسمي (خط ثمانية، وشعار الجمعية، وشعار المسابقة، وختم الجمعية واسم مديرها)، وتصدير Excel
import { cfg, pathFull, canonPath, sectionName, pathOf, branchOf, getForms, isKS } from './data.js';
import { esc, ar, fmt, dateAr, h } from './ui.js';
import { fieldList, scoreWords } from './scoring.js';

const compLogo = id => isKS(id) ? '<img class="clogo" src="assets/award-round.png" alt="شعار جائزة الملك سلمان">' : '';
// التأهل: من نال 90٪ فأكثر من الدرجة الكلية
const QP = () => (cfg().qualifyPercent ?? 90) / 100;
export const qualifies = r => r.final?.total != null && r.locked && r.final.total >= QP() * 100 - 1e-9;
const qualText = r => r.final?.total == null || !r.locked ? '—' : qualifies(r) ? 'مؤهّل' : 'غير مؤهّل';
const committeeLine = names => names.length ? `<p class="committee-line"><b>أعضاء لجنة التحكيم:</b> ${names.map(esc).join('، ')}</p>` : '';
const head = (title, sub = '', comp = '', compId = '') => `
  <div class="rh"><img src="assets/logo.png" alt=""><img class="moia" src="assets/moia.jpg" alt="شعار وزارة الشؤون الإسلامية">
    <div class="t"><b>${esc(cfg().organization)}</b><span>${esc(cfg().platformName)}${comp && !isKS(compId) ? ' — ' + esc(comp) : ''}</span></div>
    ${compLogo(compId)}
    <div class="d">تاريخ الإصدار<br>${dateAr(Date.now())}</div></div>
  <h2>${esc(title)}</h2>${sub ? `<p style="text-align:center;margin:-6px 0 12px;color:#5b5044">${sub}</p>` : ''}`;
const foot = () => `<div class="foot">صدر من «${esc(cfg().platformName)}» — إدارة الشؤون التعليمية بجمعية رتّل لتحفيظ القرآن الكريم بنجران</div>`;
// الاعتماد: اسم مدير الجمعية وختمها (دون توقيعات)
const seal = () => `<div class="seal"><div class="mgr"><span class="nw">مدير جمعية رتّل</span><b class="nw">${esc(cfg().managerName)}</b></div><img src="assets/ratl-stamp.png" alt="ختم الجمعية"></div>`;

// معاينة التقرير قبل التنزيل، ثم الحفظ PDF (بخط ثمانية) باسم الملف
function printHTML(html, title) {
  const doc = `<div class="report">${html}</div>`;
  const m = h(`<div class="rprev"><div class="rprev-bar"><b>معاينة: ${esc(title)}</b><span class="sp"></span>
      <button class="btn primary" data-pdf>تنزيل PDF</button><button class="btn" data-x>إغلاق</button></div>
      <div class="rprev-body"><div class="paper">${doc}</div></div>
      <div class="rprev-hint">${esc(PDF_HINT)}</div></div>`);
  document.body.appendChild(m); document.body.classList.add('noscroll');
  const close = () => { m.remove(); document.body.classList.remove('noscroll'); };
  m.querySelector('[data-x]').onclick = close;
  m.querySelector('[data-pdf]').onclick = () => {
    const root = document.getElementById('print-root');
    root.innerHTML = doc;
    const old = document.title; document.title = title;
    const imgs = [...root.querySelectorAll('img')];
    Promise.all([document.fonts.ready, ...imgs.map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; }))]).then(() => {
      setTimeout(() => { window.print(); document.title = old; }, 150);
    });
  };
}
export const PDF_HINT = 'عند الضغط على «تنزيل PDF» تُفتح نافذة الطباعة: اختر «حفظ بتنسيق PDF» (Save as PDF) فيُحفظ الملف بالاسم الظاهر، أو اختر الطابعة للطباعة مباشرة.';

const totalOf = r => r.final?.total ?? null;
export function rankRows(rows) {
  const byPath = {};
  rows.forEach(r => (byPath[canonPath(r.path) + '|' + r.section] ||= []).push(r));
  Object.values(byPath).forEach(list => {
    list.filter(r => totalOf(r) != null).sort((a, b) => totalOf(b) - totalOf(a)).forEach((r, i, arr) => {
      r._rank = i > 0 && totalOf(arr[i - 1]) === totalOf(r) ? arr[i - 1]._rank : i + 1;
    });
  });
  return rows;
}

// أسماء المجالات ودرجاتها العليا في نتيجة
const NAMES = { hifz: 'الحفظ', adaa: 'حسن الأداء', tajweed: 'التجويد', dirayah: 'الدراية', tafsir: 'التفسير', tilawa: 'التلاوة والترتيل' };
const ORDER = ['hifz', 'adaa', 'tajweed', 'tilawa', 'dirayah', 'tafsir'];
const fieldsOfResult = r => {
  const F = r.fields || (r.final ? Object.fromEntries(Object.keys(r.final.parts).map(k => [k, null])) : branchOf(r.branch)?.scores || {});
  return ORDER.filter(k => k in F).map(k => ({ id: k, name: NAMES[k], max: F[k] }));
};
export const partsText = r => r.final ? fieldsOfResult(r).map(f => `${f.name} ${fmt(r.final.parts[f.id])}`).join(' · ') : '—';

// ---------------------------------------------------------------- نتيجة المتسابق: لجنة التحكيم ودرجاتهم والمتوسط، ثم استمارة كل محكّم
export async function printIndividual(r, scores, settings) {
  const S = settings.scoring;
  const Q = r.Q;
  const FL = r.fields ? fieldList(S, r.fields, r.extra) : fieldsOfResult(r);
  const QF = FL.filter(f => !f.extra);
  const total = FL.reduce((t, f) => t + (f.max || 0), 0) || 100;
  let formExtra = null;
  try { const fd = await getForms(r.path); formExtra = fd.forms[r.formNumber - 1]?.extra || null; } catch { }
  const subs = scores.filter(s => s.score);
  const committee = [...new Set([...Object.values(r.judgeNames || {}), ...subs.map(s => s.judgeName)])];
  const crit = Object.fromEntries((S.adaaCriteria || []).map(c => [c.id, c.name]));
  const stName = id => (S.questionStatus.find(s => s.id === id) || {}).name || '';
  const comp = r.competitionName || '';
  const fin = r.final;
  const done = subs.filter(s => s.submitted);
  const summary = `${head('نتيجة المتسابق', '', comp, r.competitionId)}
    <div class="kv"><div class="full"><b>اسم المتسابق:</b> ${esc(r.name)}</div><div><b>الجمعية:</b> ${esc(r.association)}</div><div><b>القسم:</b> ${esc(sectionName(r.section))}</div>
      <div><b>الفرع والمسار:</b> ${esc(pathFull(r.path))}</div><div><b>النموذج:</b> ${ar(r.formNumber)}</div><div><b>أسئلة التلاوة:</b> ${ar(Q)}${r.extra ? ` · ${esc(NAMES[r.extra.type])}: ${ar(r.extra.count)}` : ''}</div></div>
    <h2 style="font-size:16px;text-align:right">لجنة التحكيم</h2>
    <table><thead><tr><th style="width:40px">م</th><th>اسم المحكّم</th>${FL.map(f => `<th>${esc(f.name)}${f.max ? ` (${ar(f.max)})` : ''}</th>`).join('')}<th>المجموع (${ar(total)})</th></tr></thead><tbody>
    ${committee.map((n, i) => { const s = done.find(x => x.judgeName === n); const c = s?.computed;
      return `<tr><td style="text-align:center">${ar(i + 1)}</td><td>${esc(n)}</td>${FL.map(f => `<td>${c ? fmt(c.parts[f.id]) : '—'}</td>`).join('')}<td><b>${c ? fmt(c.total) : 'لم يُرسل'}</b></td></tr>`; }).join('')}
    ${fin ? `<tr><th colspan="2">الدرجة المتوسطة — عدد المحكّمين: ${ar(fin.judges)}</th>${FL.map(f => `<th>${fmt(fin.parts[f.id])}</th>`).join('')}<th>${fmt(fin.total)}</th></tr>` : ''}</tbody></table>
    ${committeeLine(committee)}
    ${fin ? `<p style="font-size:15px;text-align:center;margin:6px 0 4px"><b>الدرجة النهائية: ${fmt(fin.total)} من ${ar(total)}</b>${r.locked ? ` — <b style="color:${qualifies(r) ? '#2f6b3a' : '#8a2b1d'}">${qualText(r)} للتصفيات النهائية</b>` : ''}</p><p style="text-align:center;margin:0">كتابةً: ${esc(scoreWords(fin.total))}</p>
      <p style="text-align:center;color:#8b8072;font-size:11.5px">حُسبت الدرجة المتوسطة تلقائيًّا: مجموع درجات المحكّمين ÷ عددهم (${done.map(s => fmt(s.computed.total)).join(' + ')} ÷ ${ar(done.length)}).</p>` : '<p class="center">لم تكتمل الدرجة بعد.</p>'}
    ${seal()}${foot()}<div class="page-break"></div>`;
  const markText = q => QF.map(f => { const t = (S.marks[f.id] || []).filter(m => q[f.id]?.[m.id]).map(m => `${m.name} ${ar(q[f.id][m.id])}`); return t.length ? `${f.name}: ${t.join('، ')}` : ''; }).filter(Boolean).join(' — ');
  const sheets = subs.map(s => {
    const c = s.computed;
    const rows = Array.from({ length: Q }, (_, i) => {
      const p = c.perQ[i] || {}; const q = s.score.q[i] || {};
      const notes = [markText(q), (q.adaaNotes || q.tilawaNotes || []).map(id => crit[id]).filter(Boolean).join('، '), q.notes].filter(Boolean).map(esc).join('<br>');
      return `<tr><td style="text-align:center">${ar(i + 1)}</td>${QF.map(f => `<td>${fmt(p[f.id])} <small style="color:#8b8072">من ${fmt(p[f.id + 'Max'])}</small></td>`).join('')}<td><b>${fmt(p.total)}</b></td><td>${esc(stName(q.status))}</td><td style="font-size:10.5px">${notes}</td></tr>`;
    }).join('');
    const xt = c.extra ? `<table><thead><tr><th style="width:40px">م</th><th>${esc(c.extra.name)}</th><th style="width:90px">الدرجة (من ${fmt(c.extra.per)})</th></tr></thead><tbody>
      ${c.extra.items.map((v, i) => { const it = formExtra?.items?.[i]; return `<tr><td style="text-align:center">${ar(i + 1)}</td><td>${it ? (it.bayt ? `${esc(it.ref)}: ${esc(it.prompt)} …` : `«${esc(it.word)}» — ${esc(it.surahName)}: ${ar(it.ayah)}`) : ''}</td><td>${fmt(v)}</td></tr>`; }).join('')}
      <tr><th colspan="2">المجموع</th><th>${fmt(c.parts[c.extra.id])} من ${fmt(c.extra.max)}</th></tr></tbody></table>` : '';
    return `<div class="page-break">
      <div class="rh" style="justify-content:space-between">
        <div class="t" style="text-align:right"><b style="font-size:16px">المملكة العربية السعودية</b><b style="font-size:16px">جمعية رتّل لتحفيظ القرآن الكريم بمنطقة نجران</b><span>شهادة تسجيل رقم: ٣٦٠٩</span></div>
        <img src="assets/logo.png" style="height:72px"><img src="assets/moia.jpg" style="height:72px">${isKS(r.competitionId) ? '<img src="assets/award-round.png" style="height:80px">' : ''}</div>
      <h2 style="font-size:17px">استمارة التحكيم${comp ? ' — ' + esc(comp) : ''}</h2>
      <div class="kv"><div class="full"><b>اسم المتسابق:</b> ${esc(r.name)}</div><div><b>الجهة المرشِّحة:</b> ${esc(r.association)}</div><div><b>الفرع:</b> ${esc(pathFull(r.path))}</div><div><b>اسم المحكّم:</b> ${esc(s.judgeName)}</div><div><b>التاريخ:</b> ${dateAr(s.submittedAt || s.updatedAt)}</div></div>
      <table><thead><tr><th style="width:40px">م</th>${QF.map(f => `<th>${esc(f.name)}${f.max ? ` (${fmt(f.max)})` : ''}</th>`).join('')}<th>درجة السؤال</th><th>حالة السؤال</th><th>الحسم والملحوظات</th></tr></thead><tbody>${rows}
        <tr><th>المجموع</th>${QF.map(f => `<th>${fmt(c.parts[f.id])}</th>`).join('')}<th>${fmt(QF.reduce((t, f) => t + c.parts[f.id], 0))}</th><th colspan="2"></th></tr></tbody></table>
      ${xt}
      <table><tbody><tr><th style="width:30%">المجموع الكلي رقمًا (${ar(total)})</th><td><b>${fmt(c.total)}</b></td></tr><tr><th>المجموع الكلي كتابةً</th><td>${esc(scoreWords(c.total))}</td></tr>
        <tr><th>الملحوظات العامة</th><td style="height:46px;vertical-align:top">${esc(s.score.notes || '')}</td></tr></tbody></table>
      ${seal()}${foot()}</div>`;
  }).join('');
  printHTML(summary + sheets, r.name);
}

// ---------------------------------------------------------------- كشف نتائج فرع/مسار
export function printBranch(rows, { path, section, association, competition = '', competitionId = '' }) {
  const list = rankRows(rows.filter(r => canonPath(r.path) === path && (!section || r.section === section) && (!association || r.association === association)))
    .sort((a, b) => (a._rank || 999) - (b._rank || 999));
  const b = pathOf(path).branch;
  const FL = ORDER.filter(k => b.scores[k] != null).map(k => ({ id: k, name: NAMES[k], max: b.scores[k] }));
  const body = `${head(`كشف نتائج ${pathFull(path)}`, `${esc(pathOf(path).label)} — ${section ? 'قسم ' + esc(sectionName(section)) : 'القسمان'}${association ? ' — ' + esc(association) : ''}`, competition, competitionId)}
    <table><thead><tr><th>الترتيب</th><th>اسم المتسابق</th><th>الجمعية</th><th>النموذج</th>${FL.map(f => `<th>${f.name} (${ar(f.max)})</th>`).join('')}<th>المجموع</th><th>التأهل</th></tr></thead><tbody>
    ${list.map(r => `<tr><td style="text-align:center"><b>${r._rank ? ar(r._rank) : '—'}</b></td><td class="nw">${esc(r.name)}</td><td>${esc(r.association)}</td><td>${ar(r.formNumber)}</td>
      ${FL.map(f => `<td>${fmt(r.final?.parts[f.id])}</td>`).join('')}<td><b>${fmt(r.final?.total)}</b></td><td>${r.locked ? qualText(r) : 'غير مكتملة'}</td></tr>`).join('') || `<tr><td colspan="${FL.length + 6}">لا نتائج</td></tr>`}
    </tbody></table>${committeeLine([...new Set(list.flatMap(r => Object.values(r.judgeNames || {})))])}
    <p style="font-size:11.5px;color:#8b8072">المؤهَّل للتصفيات النهائية من نال ${ar(cfg().qualifyPercent ?? 90)}٪ فأكثر.</p>${seal()}${foot()}`;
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
export function printAssociation(rows, association, section, competition = '', competitionId = '') {
  const list = rankRows(rows.filter(r => r.association === association && (!section || r.section === section)));
  const byPath = allPaths().map(p => [p, list.filter(r => canonPath(r.path) === p)]).filter(([, l]) => l.length);
  const top = [...list].filter(r => totalOf(r) != null).sort((a, b) => totalOf(b) - totalOf(a)).slice(0, 10);
  const body = `${head(`التقرير الإحصائي — ${association}`, section ? 'قسم ' + esc(sectionName(section)) : 'القسمان', competition, competitionId)}
    <table>${statHead('البيان')}<tbody>${statRow('الإجمالي', stats(list))}
      ${cfg().sections.map(s => statRow('قسم ' + s.name, stats(list.filter(r => r.section === s.id)))).join('')}</tbody></table>
    <table>${statHead('الفرع والمسار')}<tbody>${byPath.map(([p, l]) => statRow(esc(pathFull(p)), stats(l))).join('') || '<tr><td colspan="6">لا بيانات</td></tr>'}</tbody></table>
    <h2 style="font-size:16px">أعلى الدرجات</h2>
    <table><thead><tr><th>م</th><th>الاسم</th><th>القسم</th><th>الفرع والمسار</th><th>الترتيب في مساره</th><th>المجموع</th></tr></thead><tbody>
    ${top.map((r, i) => `<tr><td>${ar(i + 1)}</td><td>${esc(r.name)}</td><td>${esc(sectionName(r.section))}</td><td>${esc(pathFull(r.path))}</td><td>${r._rank ? ar(r._rank) : '—'}</td><td><b>${fmt(totalOf(r))}</b></td></tr>`).join('') || '<tr><td colspan="6">لا نتائج</td></tr>'}</tbody></table>${seal()}${foot()}`;
  printHTML(body, `تقرير ${association}`);
}

// ---------------------------------------------------------------- التقرير العام للتصفيات
export function printGeneral(rows, section, competition = '', competitionId = '') {
  const list = rankRows(rows.filter(r => !section || r.section === section));
  const C = cfg();
  const tops = allPaths().map(p => {
    const l = list.filter(r => canonPath(r.path) === p && totalOf(r) != null).sort((a, b) => totalOf(b) - totalOf(a)).slice(0, 3);
    return l.length ? `<tr><td>${esc(pathFull(p))}</td>${[0, 1, 2].map(i => `<td>${l[i] ? `${esc(l[i].name)}<br><small>${esc(l[i].association)} — ${fmt(totalOf(l[i]))}</small>` : '—'}</td>`).join('')}</tr>` : '';
  }).join('');
  const body = `${head('التقرير العام', section ? 'قسم ' + esc(sectionName(section)) : 'قسما البنين والبنات', competition, competitionId)}
    <table>${statHead('البيان')}<tbody>${statRow('الإجمالي', stats(list))}${C.sections.map(s => statRow('قسم ' + s.name, stats(list.filter(r => r.section === s.id)))).join('')}</tbody></table>
    <table>${statHead('الفرع')}<tbody>${C.branches.map(b => statRow(esc(b.name), stats(list.filter(r => r.branch === b.id)))).join('')}</tbody></table>
    <table>${statHead('الجمعية')}<tbody>${C.associations.map(a => [a, list.filter(r => r.association === a)]).filter(([, l]) => l.length).map(([a, l]) => statRow(esc(a), stats(l))).join('') || '<tr><td colspan="6">لا بيانات</td></tr>'}</tbody></table>
    <h2 style="font-size:16px">المراكز الأولى في كل مسار</h2>
    <table><thead><tr><th>الفرع والمسار</th><th>الأول</th><th>الثاني</th><th>الثالث</th></tr></thead><tbody>${tops || '<tr><td colspan="4">لا نتائج</td></tr>'}</tbody></table>
    ${seal()}${foot()}<div class="page-break"></div>${nomineesBody(list, section, competition, competitionId)}`;
  printHTML(body, `التقرير العام — ${competition}`);
}

// ---------------------------------------------------------------- المرشحون للتصفيات النهائية: أعلى درجة في كل فرع (لمن نال 90٪ فأكثر)
function nomineesBody(rows, section, competition, competitionId) {
  const C = cfg();
  const secs = section ? C.sections.filter(s => s.id === section) : C.sections;
  const blocks = secs.map(s => {
    const trs = C.branches.map(b => {
      const l = rows.filter(r => r.section === s.id && r.branch === b.id && qualifies(r));
      if (!l.length) return `<tr><td class="nw">${esc(b.name)}</td><td colspan="3" style="color:#8b8072">لا يوجد مؤهَّل</td></tr>`;
      const top = Math.max(...l.map(totalOf));
      return l.filter(r => totalOf(r) === top).map(r => `<tr><td class="nw">${esc(b.name)}</td><td class="nw"><b>${esc(r.name)}</b></td><td class="nw">${esc(r.association)}</td><td><b>${fmt(top)}</b></td></tr>`).join('');
    }).join('');
    return `<h2 style="font-size:16px;text-align:right">قسم ${esc(s.name)}</h2>
      <table><thead><tr><th>الفرع</th><th>اسم المرشح</th><th>الجهة المرشِّحة</th><th>الدرجة</th></tr></thead><tbody>${trs}</tbody></table>`;
  }).join('');
  return `${head('المرشحون للتصفيات النهائية', `أعلى درجة في كل فرع، ممن نال ${ar(C.qualifyPercent ?? 90)}٪ فأكثر`, competition, competitionId)}${blocks}
    <p style="font-size:11.5px;color:#8b8072">لا يؤهَّل من نال أقل من ${ar(C.qualifyPercent ?? 90)}٪ من الدرجة الكلية، ولو كان الأعلى في فرعه. وعند التساوي في أعلى درجة يُذكر المتساوون جميعًا.</p>${seal()}${foot()}`;
}
export function printNominees(rows, section, competition = '', competitionId = '') {
  printHTML(nomineesBody(rows.filter(r => !section || r.section === section), section, competition, competitionId), `المرشحون للتصفيات النهائية — ${competition}`);
}

// ---------------------------------------------------------------- Excel
export async function loadXLSX() {
  if (window.XLSX) return window.XLSX;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'; s.onload = res; s.onerror = () => rej(new Error('تعذّر تحميل مكتبة Excel')); document.head.appendChild(s); });
  return window.XLSX;
}
export async function exportExcel(rows, name = 'نتائج-التصفيات') {
  const X = await loadXLSX();
  const data = rankRows(rows).map(r => ({
    'الترتيب في المسار': r._rank || '', 'اسم المتسابق': r.name, 'القسم': sectionName(r.section), 'الجمعية': r.association,
    'المسابقة': r.competitionName || '', 'الفرع والمسار': pathFull(r.path), 'رقم البطاقة': r.card, 'النموذج': r.formNumber,
    ...Object.fromEntries(['hifz', 'adaa', 'tajweed', 'dirayah', 'tafsir'].map(k => [NAMES[k], r.final?.parts[k] ?? ''])),
    'المجموع': r.final?.total ?? '', 'التأهل': qualText(r), 'عدد المحكّمين': r.submittedCount || 0, 'لجنة التحكيم': Object.values(r.judgeNames || {}).join('، '), 'الحالة': r.locked ? 'نهائية' : 'غير مكتملة',
    'التاريخ': new Date(r.createdAt).toLocaleString('ar-SA'),
  }));
  const ws = X.utils.json_to_sheet(data);
  ws['!cols'] = Object.keys(data[0] || { a: 1 }).map(k => ({ wch: Math.max(12, k.length + 4) }));
  const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
  X.utils.book_append_sheet(wb, ws, 'النتائج');
  X.writeFile(wb, `${name}.xlsx`);
}

// ---------------------------------------------------------------- كشف أسماء المشاركين (بشعار رتّل والمسابقة والشؤون الإسلامية)
const HMN = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
export function printParticipants(rows, { competition = '', competitionId = '', association = '', section = '', branch = '' } = {}) {
  const C = cfg();
  const secs = section ? C.sections.filter(s => s.id === section) : C.sections;
  const order = r => C.branches.findIndex(b => b.id === r.branch);
  const sub = [association, section ? 'قسم ' + sectionName(section) : '', branch ? branchOf(branch)?.short : ''].filter(Boolean).map(esc).join(' — ');
  const blocks = secs.map(s => {
    const l = rows.filter(r => r.section === s.id).sort((a, b) => order(a) - order(b) || a.association.localeCompare(b.association, 'ar') || a.name.localeCompare(b.name, 'ar'));
    if (!l.length) return '';
    return `<h2 style="font-size:16px;text-align:right;margin-top:14px">قسم ${esc(s.name)} <small style="font-weight:500;color:#8b8072">(${ar(l.length)})</small></h2>
      <table><thead><tr><th style="width:34px">م</th><th>اسم المشارك</th>${association ? '' : '<th>الجمعية</th>'}<th>الفرع والمسار</th><th>تاريخ الميلاد</th></tr></thead><tbody>
      ${l.map((r, i) => `<tr><td style="text-align:center">${ar(i + 1)}</td><td class="nw"><b>${esc(r.name)}</b></td>${association ? '' : `<td class="nw">${esc(r.association)}</td>`}<td>${esc(pathFull(r.path))}</td><td class="nw">${r.birth ? `${ar(r.birth[2])} ${HMN[r.birth[1] - 1]} ${ar(r.birth[0])}هـ` : '—'}</td></tr>`).join('')}
      </tbody></table>`;
  }).join('') || '<p class="center">لا يوجد مشاركون بهذا الاختيار.</p>';
  const body = `${head('كشف أسماء المشاركين', `${competition ? esc(competition) + '<br>' : ''}${sub ? sub + ' — ' : ''}العدد: ${ar(rows.length)}`, competition, competitionId)}${blocks}${seal()}${foot()}`;
  printHTML(body, `كشف أسماء المشاركين${association ? ' — ' + association : ''}`);
}
