// لوحة إدارة الشؤون التعليمية: النتائج، التقارير، المحكّمون، الإعدادات، النماذج، التحقق — والتهيئة الأولى
import { store, MODE } from './store.js';
import { cfg, getSettings, mergeSettings, pathOf, pathFull, canonPath, sectionName, branchOf, getForms, clearFormsCache, listCompetitions, DEFAULT_COMPETITION, compName, checkAge, isKS, KS } from './data.js';
import { $, $$, h, esc, ar, fmt, toast, confirmBox, promptBox, levelPill, randomCode, timeAr, dateAr } from './ui.js';
import { loginView } from './judge.js';
import { printIndividual, printBranch, printAssociation, printGeneral, printNominees, exportExcel, rankRows, PDF_HINT, partsText, loadXLSX, qualifies, printParticipants } from './reports.js';
import { mountMushaf } from './mushaf.js';
import { onLeave, refreshUserChip } from './app.js';

export async function renderAdmin(v, args) {
  const me = await store.currentStaff();
  if (!me || me.role !== 'admin') return loginView(v, { title: 'دخول إدارة الشؤون التعليمية', roles: ['admin'], onOk: () => renderAdmin(v, args) });
  const tab = args[0] || 'results';
  const TABS = [['contestants', 'المتسابقون'], ['results', 'النتائج'], ['reports', 'التقارير'], ['competitions', 'المسابقات'], ['judges', 'المحكّمون والمشرفون'], ['settings', 'الإعدادات'], ['forms', 'النماذج'], ['verify', 'تقرير التحقق']];
  if (me.section === 'all') await ensureDefaultCompetition();
  v.innerHTML = `
    <div class="card-h"><div><h2>${esc(me.name)}</h2><div class="muted">${esc(me.title || 'إدارة الشؤون التعليمية')} — ${esc(sectionName(me.section))}</div></div><span class="sp"></span>
      <button class="btn primary" data-all-pdf>تصدير جميع المشاركين PDF</button></div>
    <div class="tabs">${TABS.map(([k, t]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div data-body></div>`;
  $('[data-all-pdf]', v).onclick = async () => {
    const all = (await store.query('contestants', secWhere(me))).filter(r => (r.competitionId || KS) === KS);
    const comps = await listCompetitions(store);
    printParticipants(all, { competition: compName(comps.find(c => c.id === KS)), competitionId: KS, section: me.section === 'all' ? '' : me.section });
  };
  $('.tabs', v).onclick = e => { const b = e.target.closest('[data-t]'); if (b) location.hash = `#/admin/${b.dataset.t}`; };
  const body = $('[data-body]', v);
  ({ contestants: contestantsTab, results: resultsTab, reports: reportsTab, competitions: competitionsTab, judges: judgesTab, settings: settingsTab, forms: formsTab, verify: verifyTab }[tab] || resultsTab)(body, me);
}

async function ensureDefaultCompetition() {
  const d = await store.getDoc(`competitions/${DEFAULT_COMPETITION.id}`).catch(() => null);
  if (!d) { const { id, ...rest } = DEFAULT_COMPETITION; await store.setDoc(`competitions/${id}`, { ...rest, createdAt: Date.now() }).catch(() => { }); }
}

const secWhere = me => (me.section === 'all' ? [] : [['section', '==', me.section]]);
function listenResults(me, cb) { const u = store.listenQuery('results', secWhere(me), cb); onLeave(u); return u; }

// ---------------------------------------------------------------- المتسابقون: تسجيلهم والتحقق من شروط المشاركة (خطة المسابقة)
const HM = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
const hijriText = b => b ? `${ar(b[2])} ${HM[b[1] - 1]} ${ar(b[0])}هـ` : '—';
const cutoffText = b => `${ar(b[2])}/${ar(b[1])}/${ar(b[0])}هـ`;

// يعيد قائمة أسباب عدم الاستيفاء (فارغة إن استوفى المتسابق الشروط)
export function eligibilityProblems(d) {
  if (!isKS(d.competitionId)) return [];
  const C = cfg(); const out = [];
  if (d.nationality !== 'saudi') out.push('شرط الجنسية: أن يكون المتسابق سعوديَّ الجنسية.');
  const b = branchOf(d.branch);
  if (!d.birth || d.birth.some(x => !x) || d.birth[1] > 12 || d.birth[2] > 30) out.push('تاريخ الميلاد الهجري غير مكتمل أو غير صحيح.');
  else {
    const a = checkAge(d.branch, d.birth);
    if (!a.ok) out.push(`تجاوز العمر المسموح في ${b.short}: ألّا يزيد على ${ar(a.maxAge)} سنة، أي أن يكون من مواليد ${cutoffText(a.cutoff)} فما بعد.`);
  }
  const need = C.eligibility.filter(e => !e.branches || e.branches.includes(d.branch)).map(e => e.id);
  if (need.some(id => !(d.declarations || []).includes(id))) out.push('لم يُقرَّ باستيفاء بقية شروط المشاركة.');
  return out;
}

async function saveContestant(d, me) {
  const id = d.id || ('k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
  const base = { name: d.name, association: d.association, section: d.section, competitionId: d.competitionId, branch: d.branch, path: d.path };
  await store.setDoc(`contestants/${id}`, { ...base, competitionName: d.competitionName || '', birth: d.birth, nationality: d.nationality, declarations: d.declarations || [], createdAt: Date.now(), createdBy: me.name });
  await store.setDoc(`roster/${id}`, { ...base, createdAt: Date.now() });
  return id;
}

function contestantForm(me, comps, preset = {}) {
  const C = cfg();
  return new Promise(res => {
    const secs = me.section === 'all' ? C.sections : C.sections.filter(s => s.id === me.section);
    const m = h(`<div class="modal-bg"><form class="modal wide"><h3>تسجيل متسابق</h3>
      <div class="grid g2" style="gap:12px">
        <label class="f" style="grid-column:1/-1"><span>اسم المتسابق الرباعي</span><input class="in" name="name" required minlength="5" value="${esc(preset.name || '')}"></label>
        <label class="f"><span>المسابقة</span><select class="in" name="competitionId">${comps.map(c => `<option value="${esc(c.id)}" ${c.id === (preset.competitionId || KS) ? 'selected' : ''}>${esc(compName(c))}</option>`).join('')}</select></label>
        <label class="f"><span>الجمعية</span><select class="in" name="association">${C.associations.map(a => `<option ${a === preset.association ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
        <label class="f"><span>القسم</span><select class="in" name="section">${secs.map(s => `<option value="${s.id}" ${s.id === preset.section ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
        <label class="f"><span>الجنسية</span><select class="in" name="nationality"><option value="saudi">سعودي</option><option value="other">غير سعودي</option></select></label>
        <label class="f"><span>الفرع</span><select class="in" name="branch">${C.branches.map(b => `<option value="${b.id}" ${b.id === preset.branch ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
        <label class="f"><span>المسار</span><select class="in" name="path"></select></label>
        <div class="f" style="grid-column:1/-1"><span>تاريخ الميلاد (هجري)</span>
          <div class="btn-row" style="flex-wrap:nowrap"><input class="in" name="bd" type="number" min="1" max="30" placeholder="اليوم" required>
          <select class="in" name="bm">${HM.map((x, i) => `<option value="${i + 1}">${x}</option>`).join('')}</select>
          <input class="in" name="by" type="number" min="1380" max="1450" placeholder="السنة" required></div><div class="hint" data-cut></div></div>
        <div class="f" style="grid-column:1/-1"><span>شروط المشاركة (يُقرّ بها المشرف بعد التحقق)</span><div data-decl class="grid" style="gap:6px"></div></div>
      </div>
      <div data-prob style="margin-top:12px"></div>
      <div class="btn-row" style="margin-top:18px;justify-content:flex-end"><button type="button" class="btn" data-c>تراجع</button><button class="btn primary" data-ok>تسجيل</button></div></form></div>`);
    const f = m.querySelector('form');
    const fillPaths = () => { const b = branchOf(f.branch.value); f.path.innerHTML = b.paths.map(p => `<option value="${p.id}" ${p.id === canonPath(preset.path) ? 'selected' : ''}>${esc(b.paths.length > 1 ? p.name + ': ' + p.label : p.label)}</option>`).join(''); };
    const fillDecl = () => {
      const keep = new Set([...f.querySelectorAll('[data-decl] input:checked')].map(i => i.value));
      f.querySelector('[data-decl]').innerHTML = C.eligibility.filter(e => !e.branches || e.branches.includes(f.branch.value))
        .map(e => `<label class="chk"><input type="checkbox" value="${e.id}" ${keep.has(e.id) ? 'checked' : ''}> <span>${esc(e.text)}</span></label>`).join('');
    };
    const read = () => ({
      name: f.name.value.trim().replace(/\s+/g, ' '), competitionId: f.competitionId.value, competitionName: compName(comps.find(c => c.id === f.competitionId.value)),
      association: f.association.value, section: f.section.value, nationality: f.nationality.value, branch: f.branch.value, path: f.path.value,
      birth: [+f.by.value, +f.bm.value, +f.bd.value], declarations: [...f.querySelectorAll('[data-decl] input:checked')].map(i => i.value),
    });
    const check = () => {
      const d = read(); const b = branchOf(d.branch);
      f.querySelector('[data-cut]').textContent = isKS(d.competitionId) && b.birthNotBefore ? `شرط العمر في ${b.short}: ألّا يزيد على ${ar(b.maxAge)} سنة (من مواليد ${cutoffText(b.birthNotBefore)} فما بعد).` : '';
      const p = eligibilityProblems(d);
      const partial = !f.by.value || !f.bd.value;
      f.querySelector('[data-prob]').innerHTML = p.length && !partial ? `<div class="notice err"><b>المتسابق غير مستوفٍ شروط المشاركة، ولا تُكمل بياناته:</b><ul style="margin:6px 0 0">${p.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
      f.querySelector('[data-ok]').disabled = p.length > 0;
      return p;
    };
    f.branch.onchange = () => { fillPaths(); fillDecl(); check(); };
    f.oninput = f.onchange = check;
    f.branch.onchange = () => { fillPaths(); fillDecl(); check(); };
    fillPaths(); fillDecl();
    if (preset.birth) { f.by.value = preset.birth[0]; f.bm.value = preset.birth[1]; f.bd.value = preset.birth[2]; }
    check();
    m.querySelector('[data-c]').onclick = () => { m.remove(); res(null); };
    f.onsubmit = e => { e.preventDefault(); if (check().length) return; const d = read(); m.remove(); res(d); };
    document.body.appendChild(m); f.name.focus();
  });
}

async function contestantsTab(body, me) {
  const C = cfg();
  const comps = await listCompetitions(store);
  const st = { competitionId: KS, association: '', branch: '', section: '', q: '' };
  let rows = [];
  body.innerHTML = `
    <div class="card">
      <div class="card-h"><h2>المتسابقون</h2><span class="sub">تُسجَّل بياناتهم هنا، فيختار كل متسابق اسمه في شاشته</span><span class="sp"></span>
        <button class="btn primary" data-add>تسجيل متسابق</button><button class="btn" data-imp>استيراد من Excel</button><button class="btn ghost" data-tpl>قالب الاستيراد</button><button class="btn" data-pdf>تصدير المعروض PDF</button></div>
      <div class="notice info" style="margin-bottom:14px">في «مسابقة الملك سلمان» تُطبَّق شروط المشاركة في خطة المسابقة: الجنسية السعودية، والعمر بحسب الفرع (الأول: ٢٩ سنة فأقل؛ ومن الثاني إلى الخامس: ٢٤ سنة فأقل؛ والسادس: ١٨ سنة فأقل)، وإقرار المشرف ببقية الشروط. ومن لم يستوفِها لا تُكمل بياناته.</div>
      <div class="filters">
        <input class="in" data-f="q" placeholder="بحث بالاسم…">
        <select class="in" data-f="competitionId">${comps.map(c => `<option value="${esc(c.id)}" ${c.id === KS ? 'selected' : ''}>${esc(compName(c))}</option>`).join('')}</select>
        <select class="in" data-f="association"><option value="">كل الجمعيات</option>${C.associations.map(a => `<option>${esc(a)}</option>`).join('')}</select>
        <select class="in" data-f="branch"><option value="">كل الفروع</option>${C.branches.map(b => `<option value="${b.id}">${esc(b.short)}</option>`).join('')}</select>
        ${me.section === 'all' ? `<div class="seg" data-secf><button type="button" class="on" data-v="">الكل</button>${C.sections.map(s => `<button type="button" data-v="${s.id}">${esc(s.name)}</button>`).join('')}</div>` : ''}
      </div>
      <div class="muted" data-count style="margin:-4px 0 10px;font-size:13.5px"></div>
      <div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>الاسم</th><th>الجمعية</th>${me.section === 'all' ? '<th>القسم</th>' : ''}<th>الفرع والمسار</th><th>تاريخ الميلاد</th><th>الحالة</th><th></th></tr></thead><tbody data-rows></tbody></table></div>
    </div>`;
  $$('[data-f]', body).forEach(el => el[el.tagName === 'INPUT' ? 'oninput' : 'onchange'] = () => { st[el.dataset.f] = el.value; draw(); });
  let roster = {};
  const shown = () => rows.filter(r => (r.competitionId || KS) === st.competitionId && (!st.section || r.section === st.section) && (!st.association || r.association === st.association) && (!st.branch || r.branch === st.branch) && (!st.q || r.name.includes(st.q.trim())));
  $('[data-pdf]', body).onclick = () => printParticipants(shown(), { competition: compName(comps.find(c => c.id === st.competitionId)), competitionId: st.competitionId, association: st.association, section: st.section || (me.section !== 'all' ? me.section : ''), branch: st.branch });
  function draw() {
    const l = rows.filter(r => (r.competitionId || KS) === st.competitionId && (!st.section || r.section === st.section) && (!st.association || r.association === st.association) && (!st.branch || r.branch === st.branch) && (!st.q || r.name.includes(st.q.trim())))
      .sort((a, b) => (a.association + a.name).localeCompare(b.association + b.name, 'ar'));
    const cnt = sec => l.filter(r => r.section === sec).length;
    $('[data-count]', body).textContent = `العدد: ${ar(l.length)}` + (st.section ? '' : ` — ${C.sections.map(x => `${x.name} ${ar(cnt(x.id))}`).join('، ')}`);
    $('[data-rows]', body).innerHTML = l.map((r, i) => { const used = roster[r.id]?.entryId; return `<tr><td class="num">${ar(i + 1)}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.association)}</td>${me.section === 'all' ? `<td>${esc(sectionName(r.section))}</td>` : ''}
      <td>${esc(pathFull(r.path))}</td><td>${hijriText(r.birth)}</td><td>${used ? '<span class="pill ok">اختار نموذجه</span>' : '<span class="pill">لم يُختبر</span>'}</td>
      <td><div class="btn-row" style="flex-wrap:nowrap">${used ? `<button class="btn sm ghost" data-free="${r.id}">إتاحة من جديد</button>` : `<button class="btn sm" data-edit="${r.id}">تعديل</button>`}<button class="btn sm danger" data-del="${r.id}">حذف</button></div></td></tr>`; }).join('')
      || `<tr><td colspan="8" class="muted center" style="padding:26px">لا يوجد متسابقون مسجّلون بهذه التصفية.</td></tr>`;
  }
  const sf = $('[data-secf]', body);
  if (sf) sf.onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; st.section = b.dataset.v; $$('button', sf).forEach(x => x.classList.toggle('on', x === b)); draw(); };
  let migrating = false;
  const u1 = store.listenQuery('contestants', secWhere(me), l => {
    rows = l.map(r => ({ ...r, path: canonPath(r.path) })); draw();
    // ترحيل تلقائي: من سُجّل بمسار ملغى يُنقل إلى المسار المعتمد (الأجزاء الأخيرة) في السجل والقائمة
    const old = l.filter(r => r.path && canonPath(r.path) !== r.path);
    if (old.length && !migrating) { migrating = true; (async () => { let n = 0; for (const r of old) { const path = canonPath(r.path); try { await store.updateDoc(`contestants/${r.id}`, { path }); await store.updateDoc(`roster/${r.id}`, { path }).catch(() => { }); n++; } catch { } } migrating = false; if (n) toast(`نُقل ${ar(n)} متسابقًا إلى مسار الأجزاء الأخيرة`, 'ok'); })(); }
  });
  const u2 = store.listenQuery('roster', secWhere(me), l => { roster = Object.fromEntries(l.map(r => [r.id, r])); draw(); });
  onLeave(() => { u1(); u2(); });
  $('[data-add]', body).onclick = async () => {
    const d = await contestantForm(me, comps, { competitionId: st.competitionId, association: st.association || undefined, branch: st.branch || undefined, section: me.section === 'all' ? undefined : me.section });
    if (!d) return;
    if (rows.some(r => r.name === d.name && r.competitionId === d.competitionId && r.association === d.association)) return toast('هذا الاسم مسجّل من قبل في الجمعية نفسها', 'err');
    try { await saveContestant(d, me); toast(`سُجّل ${d.name}`, 'ok'); } catch (e) { toast(e.message, 'err'); }
  };
  $('[data-rows]', body).onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    const r = rows.find(x => x.id === (t.dataset.del || t.dataset.edit || t.dataset.free));
    if (t.dataset.del) {
      const used = roster[r.id]?.entryId;
      if (!(await confirmBox({ title: 'حذف المتسابق', body: used ? `اختُبر «${esc(r.name)}»؛ ستُحذف بياناته ونتيجته ودرجات المحكّمين نهائيًّا. لا يمكن التراجع عن ذلك.` : `سيُحذف «${esc(r.name)}» من قائمة المسجّلين.`, ok: 'حذف', danger: true }))) return;
      try {
        const res = used ? await store.getDoc(`results/${used}`).catch(() => null) : null;
        if (res) await deleteTested({ ...res, id: used, contestantId: r.id });
        else { await store.deleteDoc(`roster/${r.id}`); await store.deleteDoc(`contestants/${r.id}`); }
        toast('حُذف', 'ok');
      } catch (err) { toast('تعذّر الحذف: ' + err.message, 'err'); }
    }
    if (t.dataset.edit) {
      const d = await contestantForm(me, comps, r); if (!d) return;
      await saveContestant({ ...d, id: r.id }, me); toast('حُفظ', 'ok');
    }
    if (t.dataset.free && await confirmBox({ title: 'إتاحة الاسم من جديد', body: `يستطيع «${esc(r.name)}» اختيار نموذج جديد. استعمل هذا عند إعادة الاختبار بقرار اللجنة فقط.`, ok: 'إتاحة' })) {
      const { entryId, usedAt, id, ...rest } = roster[r.id]; await store.setDoc(`roster/${r.id}`, rest); toast('أُتيح الاسم', 'ok');
    }
  };
  const COLS = ['الاسم الرباعي', 'يوم الميلاد', 'شهر الميلاد (رقم)', 'سنة الميلاد (هجري)', 'الجنسية (سعودي/غير سعودي)', 'الجمعية', 'القسم (بنين/بنات)', 'الفرع (من ١ إلى ٦)', 'المسار (رقم، عند تعدد المسارات)'];
  $('[data-tpl]', body).onclick = async () => {
    const X = await loadXLSX().catch(e => toast(e.message, 'err')); if (!X) return;
    const ws = X.utils.aoa_to_sheet([COLS, ['', 1, 9, 1430, 'سعودي', C.associations[0], 'بنين', 3, 1]]);
    ws['!cols'] = COLS.map(c => ({ wch: c.length + 4 }));
    const wb = X.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] }; X.utils.book_append_sheet(wb, ws, 'المتسابقون'); X.writeFile(wb, 'قالب-تسجيل-المتسابقين.xlsx');
  };
  $('[data-imp]', body).onclick = () => {
    const inp = h('<input type="file" accept=".xlsx,.xls,.csv" hidden>'); document.body.appendChild(inp);
    inp.onchange = async () => {
      const file = inp.files[0]; inp.remove(); if (!file) return;
      const X = await loadXLSX().catch(e => toast(e.message, 'err')); if (!X) return;
      const wb = X.read(await file.arrayBuffer()); const aoa = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }).slice(1).filter(r => String(r[0]).trim());
      const latin = x => +String(x).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
      let agreed = false; const onChg = ev => { if (ev.target.matches?.('[data-agree]')) agreed = ev.target.checked; };
      document.addEventListener('change', onChg);
      const ok = await confirmBox({ title: `استيراد ${ar(aoa.length)} متسابقًا`, body: `<label class="chk"><input type="checkbox" data-agree> <span>أُقرّ بأن المتسابقين في الملف مستوفون بقية شروط المشاركة في الخطة (غير الجنسية والعمر).</span></label><p class="muted">يُرفض كل صف لا يستوفي الجنسية أو العمر، ويظهر سبب رفضه.</p>`, ok: 'استيراد' });
      document.removeEventListener('change', onChg);
      if (!ok) return;
      const good = [], bad = [];
      for (const [i, r] of aoa.entries()) {
        const b = C.branches[latin(r[7]) - 1]; const sec = String(r[6]).includes('بنات') ? 'girls' : 'boys';
        const d = { name: String(r[0]).trim().replace(/\s+/g, ' '), birth: [latin(r[3]), latin(r[2]), latin(r[1])], nationality: String(r[4]).includes('غير') ? 'other' : 'saudi',
          association: String(r[5]).trim(), section: sec, competitionId: st.competitionId, competitionName: compName(comps.find(c => c.id === st.competitionId)),
          branch: b?.id, path: b ? (b.paths[(latin(r[8]) || 1) - 1] || b.paths[0]).id : '', declarations: agreed ? C.eligibility.map(e => e.id) : [] };
        const p = !b ? ['رقم الفرع غير صحيح.'] : !C.associations.includes(d.association) ? ['اسم الجمعية غير مطابق لقائمة الجمعيات.'] : (me.section !== 'all' && sec !== me.section) ? ['القسم ليس من صلاحيتك.'] : eligibilityProblems(d);
        if (rows.some(x => x.name === d.name && x.competitionId === d.competitionId && x.association === d.association)) p.push('مسجّل من قبل.');
        (p.length ? bad : good).push({ row: i + 2, d, p });
      }
      for (const g of good) await saveContestant(g.d, me);
      await confirmBox({ title: 'نتيجة الاستيراد', body: `سُجّل ${ar(good.length)} متسابقًا.${bad.length ? `<p><b>لم يُسجَّل ${ar(bad.length)}:</b></p><ul>${bad.map(x => `<li>الصف ${ar(x.row)} — ${esc(x.d.name)}: ${esc(x.p.join(' '))}</li>`).join('')}</ul>` : ''}`, ok: 'حسنًا', cancel: 'إغلاق' });
    };
    inp.click();
  };
}

// ---------------------------------------------------------------- النتائج
async function resultsTab(body, me) {
  const C = cfg();
  const comps = await listCompetitions(store);
  const st = { q: '', competitionId: '', section: me.section === 'all' ? '' : me.section, branch: '', path: '', association: '', sort: 'rank', dir: 1 };
  let rows = [];
  body.innerHTML = `
    <div class="grid g4" data-stats></div>
    <div class="card" style="margin-top:18px">
      <div class="filters">
        <input class="in" data-f="q" placeholder="بحث بالاسم…">
        <select class="in" data-f="competitionId"><option value="">كل المسابقات</option>${comps.map(c => `<option value="${esc(c.id)}">${esc(compName(c))}</option>`).join('')}</select>
        ${me.section === 'all' ? `<select class="in" data-f="section"><option value="">القسمان</option>${C.sections.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select>` : ''}
        <select class="in" data-f="branch"><option value="">كل الفروع</option>${C.branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select>
        <select class="in" data-f="path"><option value="">كل المسارات</option></select>
        <select class="in" data-f="association"><option value="">كل الجمعيات</option>${C.associations.map(a => `<option>${esc(a)}</option>`).join('')}</select>
      </div>
      <div class="btn-row" style="margin-bottom:12px"><span class="live">تصل النتائج لحظيًّا</span><span class="sp"></span><button class="btn sm" data-xl>تصدير Excel</button></div>
      <div class="table-wrap"><table class="t"><thead><tr>
        <th data-s="rank">الترتيب</th><th data-s="name">المتسابق</th><th data-s="association">الجمعية</th>${me.section === 'all' ? '<th data-s="section">القسم</th>' : ''}<th data-s="path">الفرع والمسار</th><th data-s="formNumber">النموذج</th>
        <th>درجات المجالات</th><th data-s="total">المجموع</th><th>الحالة</th><th></th></tr></thead><tbody data-rows></tbody></table></div>
    </div>`;
  const fillPaths = () => {
    const sel = $('[data-f="path"]', body);
    const ps = C.branches.filter(b => !st.branch || b.id === st.branch).flatMap(b => b.paths);
    sel.innerHTML = `<option value="">كل المسارات</option>` + ps.map(p => `<option value="${p.id}">${esc(pathFull(p.id))}</option>`).join('');
    st.path = '';
  };
  fillPaths();
  $$('[data-f]', body).forEach(el => el[el.tagName === 'INPUT' ? 'oninput' : 'onchange'] = () => { st[el.dataset.f] = el.value; if (el.dataset.f === 'branch') fillPaths(); draw(); });
  $$('th[data-s]', body).forEach(th => th.onclick = () => { const k = th.dataset.s; st.dir = st.sort === k ? -st.dir : (k === 'total' ? -1 : 1); st.sort = k; draw(); });
  const filtered = () => rows.filter(r => (!st.q || r.name.includes(st.q.trim())) && (!st.competitionId || (r.competitionId || 'king-salman') === st.competitionId) && (!st.section || r.section === st.section) && (!st.branch || r.branch === st.branch) && (!st.path || canonPath(r.path) === st.path) && (!st.association || r.association === st.association));
  $('[data-xl]', body).onclick = () => exportExcel(filtered()).catch(e => toast(e.message, 'err'));
  const val = (r, k) => ({ rank: r._rank ?? 9999, total: r.final?.total ?? -1, path: pathFull(r.path) }[k] ?? r[k]);
  function draw() {
    const list = filtered().sort((a, b) => { const x = val(a, st.sort), y = val(b, st.sort); return (x > y ? 1 : x < y ? -1 : 0) * st.dir; });
    const fin = rows.filter(r => r.locked);
    const avg = fin.length ? fin.reduce((s, r) => s + r.final.total, 0) / fin.length : null;
    $('[data-stats]', body).innerHTML = [
      [ar(rows.length), 'المتسابقون'], [ar(fin.length), 'نتائج نهائية'], [ar(rows.length - fin.length), 'قيد التحكيم'], [fmt(avg), 'متوسط الدرجات'],
    ].map(([n, l]) => `<div class="card stat"><div class="num">${n}</div><div class="l">${l}</div></div>`).join('');
    $('[data-rows]', body).innerHTML = list.map(r => `<tr>
      <td class="rank">${r._rank ? ar(r._rank) : '—'}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.association)}</td>${me.section === 'all' ? `<td>${esc(sectionName(r.section))}</td>` : ''}
      <td>${esc(pathFull(r.path))}<br><small class="muted">${esc(r.competitionName || '')}</small></td><td class="num">${ar(r.formNumber)}</td>
      <td style="white-space:normal;min-width:150px"><small>${esc(partsText(r))}</small></td><td><b class="num" style="font-size:17px">${fmt(r.final?.total)}</b></td>
      <td>${r.locked ? (qualifies(r) ? '<span class="pill ok">مؤهّل</span>' : '<span class="pill err">غير مؤهّل</span>') : `<span class="pill warn">${ar(r.submittedCount || 0)} من ${ar(r.expectedJudges || r.Q && Object.keys(r.judgeNames || {}).length || 1)}</span>`}</td>
      <td><div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm" data-p="${r.id}" title="${PDF_HINT}">نتيجة المتسابق</button><button class="btn sm ghost" data-u="${r.id}">فتح القفل</button><button class="btn sm danger" data-d="${r.id}">حذف</button></div></td></tr>`).join('')
      || `<tr><td colspan="12" class="muted center" style="padding:30px">لا نتائج بعد.</td></tr>`;
  }
  $('[data-rows]', body).onclick = async e => {
    const p = e.target.closest('[data-p]')?.dataset.p, u = e.target.closest('[data-u]')?.dataset.u;
    if (p) {
      const r = rows.find(x => x.id === p); const scores = await store.query(`results/${p}/scores`, []); const s = await getSettings();
      printIndividual(r, scores, s);
    }
    if (u) unlock(rows.find(x => x.id === u));
    const d = e.target.closest('[data-d]')?.dataset.d;
    if (d) {
      const r = rows.find(x => x.id === d);
      if (!(await confirmBox({ title: 'حذف المتسابق ونتيجته', body: `سيُحذف «${esc(r.name)}» نهائيًّا: درجات المحكّمين ونتيجته وسجلّه في الجلسة${r.contestantId ? '، واسمه من قائمة المسجّلين' : ''}. لا يمكن التراجع عن ذلك.`, ok: 'حذف نهائي', danger: true }))) return;
      try { await deleteTested(r); toast('حُذف المتسابق ونتيجته', 'ok'); } catch (err) { toast('تعذّر الحذف: ' + err.message, 'err'); }
    }
  };
  listenResults(me, list => { rows = rankRows(list); draw(); });
}

// حذف متسابق اختُبر: رصد المحكّمين ونتيجته وسجلّه في الجلسة، ثم اسمه من قائمة المسجّلين
export async function deleteTested(r, { keepRegistration = false } = {}) {
  if (r) {
    for (const sc of await store.query(`results/${r.id}/scores`, [])) await store.deleteDoc(`results/${r.id}/scores/${sc.id}`);
    await store.deleteDoc(`results/${r.id}`);
    if (r.sessionId && r.entryId) await store.deleteDoc(`sessions/${r.sessionId}/entries/${r.entryId}`).catch(() => { });
  }
  const cid = r?.contestantId;
  if (cid && !keepRegistration) { await store.deleteDoc(`roster/${cid}`).catch(() => { }); await store.deleteDoc(`contestants/${cid}`).catch(() => { }); }
}

async function unlock(r) {
  const scores = await store.query(`results/${r.id}/scores`, []);
  const subs = scores.filter(s => s.submitted);
  if (!subs.length) return toast('لا يوجد رصد مُرسل لهذا المتسابق');
  const d = await promptBox({ title: `فتح القفل — ${r.name}`, fields: [{ name: 'judge', label: 'رصد المحكّم المراد إتاحة تعديله', options: subs.map(s => [s.judgeUid, `${s.judgeName} — ${fmt(s.computed.total)}`]) }], ok: 'فتح القفل' });
  if (!d) return;
  await store.updateDoc(`results/${r.id}/scores/${d.judge}`, { submitted: false, unlockedAt: Date.now() });
  const rest = subs.filter(s => s.judgeUid !== d.judge);
  const { average } = await import('./scoring.js');
  await store.updateDoc(`results/${r.id}`, { locked: false, status: 'partial', submittedCount: rest.length, final: rest.length ? average(rest.map(s => s.computed)) : null, updatedAt: Date.now() });
  await store.updateDoc(`sessions/${r.sessionId}/entries/${r.entryId}`, { status: 'testing' }).catch(() => { });
  toast('فُتح القفل؛ يظهر المتسابق للمحكّم في جلسته ليعدّل ثم يرسل من جديد', 'ok');
}

// ---------------------------------------------------------------- التقارير
async function reportsTab(body, me) {
  const C = cfg(); let rows = [];
  const comps = await listCompetitions(store);
  const compSel = `<label class="f"><span>المسابقة</span><select class="in" name="comp">${comps.map(c => `<option value="${esc(c.id)}">${esc(compName(c))}</option>`).join('')}</select></label>`;
  const secSel = me.section === 'all' ? `<label class="f"><span>القسم</span><select class="in" name="section"><option value="">القسمان</option>${C.sections.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select></label>` : '';
  const paths = C.branches.flatMap(b => b.paths.map(p => `<option value="${p.id}">${esc(pathFull(p.id))}</option>`)).join('');
  body.innerHTML = `
    <div class="notice info" style="margin-bottom:18px">${PDF_HINT}</div>
    <div class="grid g2">
      <form class="card" data-r="branch"><div class="card-h"><h2>كشف نتائج فرع</h2><span class="sub">مرتّب بحسب الدرجات</span></div>
        <div class="grid" style="gap:10px">${compSel}<label class="f"><span>الفرع والمسار</span><select class="in" name="path">${paths}</select></label>${secSel}
        <label class="f"><span>الجمعية (اختياري)</span><select class="in" name="association"><option value="">كل الجمعيات</option>${C.associations.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>
        <button class="btn primary">معاينة وتنزيل PDF</button></div></form>
      <form class="card" data-r="assoc"><div class="card-h"><h2>تقرير إحصائي لجمعية</h2></div>
        <div class="grid" style="gap:10px">${compSel}<label class="f"><span>الجمعية</span><select class="in" name="association">${C.associations.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>${secSel}
        <button class="btn primary">معاينة وتنزيل PDF</button></div></form>
      <form class="card" data-r="nominees"><div class="card-h"><h2>المرشحون للتصفيات النهائية</h2><span class="sub">أعلى درجة في كل فرع</span></div>
        <p class="muted" style="margin-top:-6px">يظهر من نال أعلى درجة في كل فرع واسمه وجهته، بشرط ألّا تقل درجته عن ${ar(C.qualifyPercent ?? 90)}٪. تقرير مستقل، ويُلحق أيضًا بآخر التقرير العام.</p>
        <div class="grid" style="gap:10px">${compSel}${secSel}<button class="btn primary">معاينة وتنزيل PDF</button></div></form>
      <form class="card" data-r="general"><div class="card-h"><h2>التقرير العام</h2></div>
        <div class="grid" style="gap:10px">${compSel}${secSel}<button class="btn primary">معاينة وتنزيل PDF</button></div></form>
      <div class="card"><div class="card-h"><h2>نتيجة كل متسابق</h2></div>
        <p class="muted">من تبويب «النتائج» زر «نتيجة المتسابق PDF»: أسماء لجنة التحكيم، ودرجات كل محكّم، والمتوسط محسوبًا تلقائيًّا، واستمارة كل محكّم؛ ويُحفظ الملف باسم المتسابق.</p>
        <button class="btn" data-xl>تصدير جميع النتائج Excel</button></div>
    </div>`;
  const sec = f => me.section === 'all' ? (f.section?.value || '') : me.section;
  const byComp = f => rows.filter(r => (r.competitionId || 'king-salman') === f.comp.value);
  const cname = f => compName(comps.find(c => c.id === f.comp.value));
  $$('form[data-r]', body).forEach(f => f.onsubmit = e => {
    e.preventDefault();
    if (f.dataset.r === 'branch') printBranch(byComp(f), { path: f.path.value, section: sec(f), association: f.association.value, competition: cname(f), competitionId: f.comp.value });
    if (f.dataset.r === 'assoc') printAssociation(byComp(f), f.association.value, sec(f), cname(f), f.comp.value);
    if (f.dataset.r === 'general') printGeneral(byComp(f), sec(f), cname(f), f.comp.value);
    if (f.dataset.r === 'nominees') printNominees(byComp(f), sec(f), cname(f), f.comp.value);
  });
  $('[data-xl]', body).onclick = () => exportExcel(rows).catch(e => toast(e.message, 'err'));
  listenResults(me, l => { rows = l; });
}

// ---------------------------------------------------------------- المسابقات
async function competitionsTab(body, me) {
  body.innerHTML = `<div class="card"><div class="card-h"><h2>المسابقات</h2><span class="sp"></span><button class="btn primary" data-add>إضافة مسابقة</button></div>
    <p class="muted" style="margin-top:-6px">«مسابقة الملك سلمان» إحدى المسابقات. وكل مسابقة تُضاف تُستعمل فيها فروع النماذج ومساراتها نفسها، ويُسنَد إليها محكّموها من تبويب «المحكّمون والمشرفون».</p>
    <div class="grid" style="gap:10px" data-list></div></div>`;
  const draw = async () => {
    const comps = await listCompetitions(store);
    $('[data-list]', body).innerHTML = comps.map(c => `<div class="drow"><div class="t"><b>${esc(c.name)}</b><small>${esc(c.short || '')}${c.active === false ? ' — موقوفة' : ''}</small></div>
      <div class="btn-row"><button class="btn sm" data-edit="${esc(c.id)}">تعديل</button><button class="btn sm ghost" data-tog="${esc(c.id)}">${c.active === false ? 'تفعيل' : 'إيقاف'}</button></div></div>`).join('');
    $$('[data-edit]', body).forEach(b => b.onclick = async () => {
      const c = comps.find(x => x.id === b.dataset.edit);
      const d = await promptBox({ title: 'تعديل المسابقة', fields: [{ name: 'name', label: 'اسم المسابقة كاملًا', value: c.name }, { name: 'short', label: 'الاسم المختصر (يظهر في الصفحات)', value: c.short || c.name }] });
      if (d) { await store.setDoc(`competitions/${c.id}`, { name: d.name, short: d.short }, { merge: true }); toast('حُفظ', 'ok'); draw(); }
    });
    $$('[data-tog]', body).forEach(b => b.onclick = async () => {
      const c = comps.find(x => x.id === b.dataset.tog);
      await store.setDoc(`competitions/${c.id}`, { active: c.active === false }, { merge: true }); draw();
    });
  };
  $('[data-add]', body).onclick = async () => {
    const d = await promptBox({ title: 'إضافة مسابقة', fields: [{ name: 'name', label: 'اسم المسابقة كاملًا' }, { name: 'short', label: 'الاسم المختصر (يظهر في الصفحات)', required: false }] });
    if (!d) return;
    const id = 'c' + Date.now().toString(36);
    await store.setDoc(`competitions/${id}`, { name: d.name, short: d.short || d.name, active: true, order: Date.now(), createdAt: Date.now(), createdBy: me.name });
    toast('أُضيفت المسابقة', 'ok'); draw();
  };
  draw();
}

// ---------------------------------------------------------------- المحكّمون والمشرفون
async function judgesTab(body, me) {
  const C = cfg();
  const comps = await listCompetitions(store);
  const isSuper = me.section === 'all';
  body.innerHTML = `<div class="card"><div class="card-h"><h2>المحكّمون والمشرفون</h2><span class="sp"></span><button class="btn primary" data-add>إضافة محكّم</button>${isSuper ? '<button class="btn" data-adda>إضافة مشرف</button>' : ''}</div>
    <p class="muted" style="margin-top:-6px">يظهر كل محكّم ومشرف باسمه، ويدخل باسم مستخدم وكلمة مرور. تُسلَّم كلمة المرور لصاحبها عند الإضافة، ويستطيع تغييرها من قائمة اسمه أعلى الصفحة.</p>
    <div class="table-wrap"><table class="t"><thead><tr><th>الاسم</th><th>الصفة</th><th>القسم</th><th>اسم المستخدم</th><th>المسابقات</th><th></th></tr></thead><tbody data-rows></tbody></table></div></div>`;
  const secOpts = role => isSuper ? [...C.sections.map(s => [s.id, s.name]), ...(role === 'admin' ? [['all', 'القسمان (صلاحية عليا)']] : [])] : [[me.section, sectionName(me.section)]];
  const add = async role => {
    const fields = [
      { name: 'name', label: 'الاسم' },
      ...(role === 'admin' ? [{ name: 'title', label: 'الصفة', value: 'مشرف الشؤون التعليمية' }] : []),
      { name: 'section', label: 'القسم', options: secOpts(role), value: secOpts(role)[0][0] },
      { name: 'username', label: 'اسم المستخدم (بالعربية أو بالإنجليزية، دون مسافات)' },
      { name: 'password', label: 'كلمة المرور (ستة أحرف أو أرقام على الأقل)', minlength: 6 },
      ...(role === 'judge' ? [{ name: 'competitions', label: 'المسابقات التي يحكّم فيها', checks: comps.map(c => [c.id, compName(c)]), value: comps.length === 1 ? [comps[0].id] : [] }] : []),
    ];
    const d = await promptBox({ title: role === 'judge' ? 'إضافة محكّم' : 'إضافة مشرف', fields });
    if (!d) return;
    if ((d.password || '').length < 6) return toast('كلمة المرور قصيرة؛ ستة أحرف أو أرقام على الأقل', 'err');
    try {
      await store.createStaff({ username: d.username, password: d.password, name: d.name.trim(), title: role === 'judge' ? 'محكّم' : d.title, role, section: d.section, competitions: d.competitions || [] });
      toast(`أُضيف ${d.name} — اسم المستخدم: ${d.username}`, 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  $('[data-add]', body).onclick = () => add('judge');
  const aa = $('[data-adda]', body); if (aa) aa.onclick = () => add('admin');
  let list = [];
  const un = store.listenQuery('staff', [], l => {
    list = l.filter(s => isSuper || (s.section === me.section && s.role === 'judge'));
    $('[data-rows]', body).innerHTML = list.sort((a, b) => (a.role + a.name).localeCompare(b.role + b.name, 'ar')).map(s => `<tr>
      <td><b>${esc(s.name)}</b></td><td>${esc(s.title || (s.role === 'judge' ? 'محكّم' : 'مشرف'))}</td><td>${esc(sectionName(s.section))}</td>
      <td>${esc(s.username || '—')}</td>
      <td style="white-space:normal;min-width:160px">${s.role === 'judge' ? esc((s.competitions || []).map(id => compName(comps.find(c => c.id === id)) || id).join('، ') || '—') : 'الكل'}</td>
      <td><div class="btn-row" style="flex-wrap:nowrap">${s.role === 'judge' ? `<button class="btn sm" data-comp="${s.id}">المسابقات</button>` : ''}${s.id !== me.uid ? `<button class="btn sm danger" data-del="${s.id}">حذف</button>` : '<span class="muted">أنت</span>'}</div></td></tr>`).join('') || '<tr><td colspan="6" class="muted">لا يوجد.</td></tr>';
  });
  onLeave(un);
  $('[data-rows]', body).onclick = async e => {
    const del = e.target.dataset.del, cid = e.target.dataset.comp;
    if (del && await confirmBox({ title: 'حذف الحساب', body: 'لن يستطيع صاحب هذا الحساب الدخول بعد الحذف. الرصد السابق يبقى محفوظًا.', ok: 'حذف', danger: true })) { await store.removeStaff(del); toast('حُذف', 'ok'); }
    if (cid) {
      const s = list.find(x => x.id === cid);
      const d = await promptBox({ title: `مسابقات ${s.name}`, fields: [{ name: 'competitions', label: 'المسابقات التي يحكّم فيها', checks: comps.map(c => [c.id, compName(c)]), value: s.competitions || [] }] });
      if (d) { await store.setDoc(`staff/${cid}`, { competitions: d.competitions }, { merge: true }); toast('حُفظ', 'ok'); }
    }
  };
}

// ---------------------------------------------------------------- الإعدادات
async function settingsTab(body, me) {
  const C = cfg();
  const raw = (await store.getDoc('settings/main').catch(() => null)) || {};
  const s = mergeSettings(raw);
  const S = s.scoring;
  const can = me.section === 'all';
  const KEYS = ['hifz', 'adaa', 'tajweed', 'dirayah', 'tafsir'];
  body.innerHTML = `<form class="card" data-f>
    <div class="card-h"><h2>الإعدادات العامة</h2>${can ? '' : '<span class="pill warn">التعديل للإدارة العليا</span>'}</div>
    <div class="notice info" style="margin-bottom:16px">الدرجات ونظام الحسم مأخوذة من «نظام لجنة التحكيم» في خطة المسابقة: في الحفظ يُحسم بالتنبيه درجة، وبالفتح بعده درجة أخرى، وبالفتح دون تنبيه درجتان؛ وفي التجويد نصف درجة لكل خطأ؛ وفي حسن الأداء علامة لنصف الدرجة وعلامة للدرجة؛ ولكل سؤال من أسئلة الدراية أو التفسير درجتان.</div>
    <h3 style="font-size:18px;margin:6px 0 10px;color:var(--bronze-deep)">عدد أسئلة التلاوة في كل نموذج</h3>
    <div class="grid g3">${C.branches.map(b => `<label class="f"><span>${esc(b.name)}</span><input class="in" type="number" min="1" max="${b.questions}" name="q_${b.id}" value="${s.questions[b.id]}"><div class="hint">بحسب الخطة: ${ar(b.questions)}${b.extra ? ` ومعها ${ar(b.extra.count)} أسئلة في ${esc(S.fieldNames[b.extra.type])}` : ''}</div></label>`).join('')}</div>
    <h3 style="font-size:18px;margin:18px 0 10px;color:var(--bronze-deep)">درجات المجالات في كل فرع</h3>
    <div class="table-wrap"><table class="t"><thead><tr><th>الفرع</th>${KEYS.map(k => `<th>${esc(S.fieldNames[k])}</th>`).join('')}<th>المجموع</th></tr></thead><tbody>
      ${C.branches.map(b => `<tr><td>${esc(b.short)}</td>${KEYS.map(k => `<td>${b.scores[k] != null ? `<input class="in sm" style="width:70px" type="number" step="0.5" min="0" name="f_${b.id}_${k}" value="${s.fields[b.id][k]}">` : '—'}</td>`).join('')}<td class="num" data-sum="${b.id}"></td></tr>`).join('')}</tbody></table></div>
    <div class="grid g2" style="margin-top:14px">
      <label class="f"><span>السؤال الذي «لم يُجب» فيه المتسابق</span><select class="in" name="noans"><option value="1" ${S.noAnswerZeroesQuestion ? 'selected' : ''}>تُصفَّر درجاته في ذلك السؤال</option><option value="0" ${!S.noAnswerZeroesQuestion ? 'selected' : ''}>تُحسب بالعلامات المرصودة فقط</option></select></label>
    </div>
    <h3 style="font-size:18px;margin:18px 0 10px;color:var(--bronze-deep)">توليد النماذج</h3>
    <div class="grid g4">
      <label class="f"><span>الحد الأعلى لمقدار القراءة (أسطر)</span><input class="in" type="number" name="lines" value="${s.linesPerQuestion}"></label>
      <label class="f"><span>نسبة السهل</span><input class="in" type="number" step="0.05" name="d_easy" value="${s.difficultyTargets.easy}"></label>
      <label class="f"><span>نسبة المتوسط</span><input class="in" type="number" step="0.05" name="d_medium" value="${s.difficultyTargets.medium}"></label>
      <label class="f"><span>نسبة الصعب</span><input class="in" type="number" step="0.05" name="d_hard" value="${s.difficultyTargets.hard}"></label>
    </div>
    <div class="hint">النماذج الحالية: لا يتجاوز السؤال ${ar(C.linesPerQuestion)} سطرًا في جميع الفروع. تغيير حقول التوليد يُطبَّق عند إعادة توليد النماذج (انظر README).</div>
    <div class="btn-row" style="margin-top:18px"><button class="btn primary" ${can ? '' : 'disabled'}>حفظ الإعدادات</button></div></form>
    ${can ? `<div class="card danger-zone" style="margin-top:18px"><div class="card-h"><h2>حذف بيانات الاختبارات</h2></div>
      <p class="muted" style="margin-top:-6px">يحذف الجلسات والنتائج ودرجات المحكّمين وسجلّ النماذج المختارة، فتعود النماذج كلها متاحة. لا تُحذف النماذج ولا الإعدادات ولا حسابات المحكّمين والمشرفين.</p>
      <label class="chk"><input type="checkbox" data-purge-c> <span>واحذف معها المتسابقين المسجّلين</span></label>
      <div class="btn-row" style="margin-top:12px"><button type="button" class="btn danger" data-purge>حذف جميع بيانات الاختبارات</button></div></div>` : ''}`;
  const pb = $('[data-purge]', body); if (pb) pb.onclick = () => purgeAll(body, me);
  const f = $('[data-f]', body);
  const sums = () => C.branches.forEach(b => { $(`[data-sum="${b.id}"]`, body).textContent = fmt(KEYS.reduce((t, k) => t + (b.scores[k] != null ? +f[`f_${b.id}_${k}`].value : 0), 0)); });
  f.oninput = sums; sums();
  f.onsubmit = async e => {
    e.preventDefault();
    const fields = Object.fromEntries(C.branches.map(b => [b.id, Object.fromEntries(KEYS.filter(k => b.scores[k] != null).map(k => [k, +f[`f_${b.id}_${k}`].value]))]));
    const bad = C.branches.filter(b => Math.abs(Object.values(fields[b.id]).reduce((x, y) => x + y, 0) - 100) > 1e-6);
    if (bad.length && !(await confirmBox({ title: 'تنبيه', body: `مجموع الدرجات لا يساوي ١٠٠ في: ${bad.map(b => esc(b.short)).join('، ')}. هل تريد الحفظ؟`, ok: 'حفظ' }))) return;
    await store.setDoc('settings/main', {
      questions: Object.fromEntries(C.branches.map(b => [b.id, Math.min(b.questions, Math.max(1, +f['q_' + b.id].value))])),
      fields,
      linesPerQuestion: +f.lines.value,
      difficultyTargets: { easy: +f.d_easy.value, medium: +f.d_medium.value, hard: +f.d_hard.value },
      scoring: { noAnswerZeroesQuestion: f.noans.value === '1' },
      updatedAt: Date.now(), updatedBy: me.name,
    });
    toast('حُفظت الإعدادات', 'ok');
  };
}

// حذف جميع بيانات الاختبارات (للإدارة العليا)
async function purgeAll(body, me) {
  const withC = $('[data-purge-c]', body).checked;
  const [sessions, results, usage, usageP, roster, contestants] = await Promise.all(['sessions', 'results', 'usage', 'usagePrivate', 'roster', 'contestants'].map(c => store.query(c, []).catch(() => [])));
  const ok = await confirmBox({ title: 'حذف جميع بيانات الاختبارات', body: `سيُحذف نهائيًّا: ${ar(sessions.length)} جلسة، و${ar(results.length)} نتيجة بدرجات محكّميها، وسجلّ ${ar(usage.length)} من مجموعات النماذج المختارة${withC ? `، و${ar(contestants.length)} متسابقًا مسجّلًا` : ''}.<p><b>لا يمكن التراجع عن ذلك.</b></p>`, ok: 'حذف نهائي', danger: true });
  if (!ok) return;
  const btn = $('[data-purge]', body); btn.disabled = true;
  let n = 0; const step = () => { btn.textContent = `جارٍ الحذف… ${ar(++n)}`; };
  try {
    for (const r of results) { for (const sc of await store.query(`results/${r.id}/scores`, [])) { await store.deleteDoc(`results/${r.id}/scores/${sc.id}`); step(); } await store.deleteDoc(`results/${r.id}`); step(); }
    for (const s of sessions) { for (const e of await store.query(`sessions/${s.id}/entries`, [])) { await store.deleteDoc(`sessions/${s.id}/entries/${e.id}`); step(); } await store.deleteDoc(`sessions/${s.id}`); step(); }
    for (const u of usage) { await store.deleteDoc(`usage/${u.id}`); step(); }
    for (const u of usageP) { await store.deleteDoc(`usagePrivate/${u.id}`); step(); }
    if (withC) { for (const r of roster) { await store.deleteDoc(`roster/${r.id}`); step(); } for (const c of contestants) { await store.deleteDoc(`contestants/${c.id}`); step(); } }
    else for (const r of roster.filter(r => r.entryId)) { const { entryId, usedAt, id, ...rest } = r; await store.setDoc(`roster/${r.id}`, rest); step(); }
    toast('حُذفت بيانات الاختبارات كلها', 'ok');
  } catch (e) { toast('توقف الحذف: ' + e.message, 'err'); }
  btn.disabled = false; btn.textContent = 'حذف جميع بيانات الاختبارات';
}

// ---------------------------------------------------------------- النماذج
async function formsTab(body, me) {
  const C = cfg();
  const paths = C.branches.flatMap(b => b.paths);
  body.innerHTML = `
    <div class="card"><div class="card-h"><h2>النماذج في قاعدة البيانات</h2><span class="sp"></span>${MODE === 'firebase' && me.section === 'all' ? '<button class="btn primary" data-up>رفع جميع النماذج إلى قاعدة البيانات</button>' : ''}</div>
      <p class="muted" style="margin-top:-6px">مصدر النماذج ملفات JSON في المستودع (المجلد docs/data/forms). تُرفع إلى قاعدة البيانات لتحميها قواعد الأمان، فلا يقرؤها إلا المحكّمون والإدارة.</p>
      <div class="table-wrap"><table class="t"><thead><tr><th>المسار</th><th>الحدود</th><th>الحالة</th></tr></thead><tbody data-st></tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>النماذج المستخدمة في الجمعيات</h2><span class="sp"></span><button class="btn danger sm" data-resetall>إعادة تهيئة الكل</button></div>
      <p class="muted" style="margin-top:-6px">النموذج الذي يختاره متسابق يُعلَّم لجمعيته وقسمه ومساره فلا يتكرر لغيره. إعادة التهيئة تُتيح البطاقات من جديد وتعيد خلط ترتيب النماذج خلفها.</p>
      <div class="table-wrap"><table class="t"><thead><tr><th>المسابقة</th><th>الجمعية</th><th>القسم</th><th>المسار</th><th>البطاقات المستخدمة</th><th></th></tr></thead><tbody data-us></tbody></table></div></div>
    <div class="card"><div class="card-h"><h2>استعراض النماذج</h2><span class="sub">للمراجعة والتدقيق</span></div>
      <div class="filters"><select class="in" data-vp>${paths.map(p => `<option value="${p.id}">${esc(pathFull(p.id))}</option>`).join('')}</select><select class="in" data-vf>${Array.from({ length: C.formsPerPath }, (_, i) => `<option value="${i + 1}">النموذج ${ar(i + 1)}</option>`).join('')}</select></div>
      <div data-view></div><div data-m style="margin-top:14px"></div></div>`;
  const stEl = $('[data-st]', body);
  const drawStatus = async () => {
    const rows = await Promise.all(paths.map(async p => [p, MODE === 'demo' ? 'demo' : await store.getDoc(`forms/${p.id}`).then(d => d ? (d.uploadedAt || 1) : null).catch(() => null)]));
    stEl.innerHTML = rows.map(([p, s]) => `<tr><td>${esc(pathFull(p.id))}</td><td>${esc(p.label)}</td><td>${s === 'demo' ? '<span class="pill">تُقرأ من الملفات (وضع تجريبي)</span>' : s ? `<span class="pill ok">مرفوعة${s > 1 ? ' — ' + dateAr(s) : ''}</span>` : '<span class="pill err">غير مرفوعة</span>'}</td></tr>`).join('');
  };
  drawStatus();
  const up = $('[data-up]', body);
  if (up) up.onclick = async () => {
    up.disabled = true; up.textContent = 'جارٍ الرفع…';
    try {
      for (const p of paths) { const d = await fetch(`data/forms/${p.id}.json`).then(r => r.json()); await store.setDoc(`forms/${p.id}`, { ...d, uploadedAt: Date.now() }); }
      clearFormsCache(); toast('رُفعت النماذج', 'ok');
    } catch (e) { toast(e.message, 'err'); }
    up.disabled = false; up.textContent = 'رفع جميع النماذج إلى قاعدة البيانات'; drawStatus();
  };
  const un = store.listenQuery('usage', secWhere(me), list => {
    $('[data-us]', body).innerHTML = list.map(u => `<tr><td>${esc(u.competitionId || 'king-salman')}</td><td>${esc(u.association)}</td><td>${esc(sectionName(u.section))}</td><td>${esc(pathFull(u.path))}</td><td>${(u.cards || []).sort((a, b) => a - b).map(ar).join('، ')}</td><td><button class="btn sm danger" data-reset="${u.id}">إعادة تهيئة</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted">لم يُستخدم أي نموذج بعد.</td></tr>';
  });
  onLeave(un);
  const reset = async ids => { for (const id of ids) { await store.deleteDoc(`usage/${id}`); await store.deleteDoc(`usagePrivate/${id}`).catch(() => { }); } toast('أُعيدت التهيئة', 'ok'); };
  $('[data-us]', body).onclick = async e => { const id = e.target.dataset.reset; if (id && await confirmBox({ title: 'إعادة التهيئة', body: 'ستُتاح بطاقات هذا المسار لهذه الجمعية من جديد.', ok: 'إعادة التهيئة', danger: true })) reset([id]); };
  $('[data-resetall]', body).onclick = async () => {
    if (!(await confirmBox({ title: 'إعادة تهيئة الكل', body: 'ستُتاح جميع البطاقات في جميع الجمعيات' + (me.section === 'all' ? '' : ' لقسمك') + '.', ok: 'إعادة تهيئة الكل', danger: true }))) return;
    reset((await store.query('usage', secWhere(me))).map(u => u.id));
  };
  const view = async () => {
    const pid = $('[data-vp]', body).value, fn = +$('[data-vf]', body).value;
    try {
      const d = await getForms(pid); const f = d.forms[fn - 1];
      $('[data-view]', body).innerHTML = `<p class="muted">متوسط صعوبة النموذج: <b>${fmt(f.difficultyAvg, 1)}</b> من ١٠٠</p><div class="table-wrap"><table class="t"><thead><tr><th>السؤال</th><th>البداية</th><th>النهاية</th><th>الأسطر</th><th>الموقع</th><th>الصعوبة</th><th>المعايير</th><th></th></tr></thead><tbody>
      ${f.questions.map((q, i) => `<tr><td class="num">${ar(q.n)}</td><td>${esc(q.start.surahName)} ${ar(q.start.ayah)}<br><small class="muted">ص ${ar(q.start.page)} س ${ar(q.start.line)}</small></td><td>${esc(q.end.surahName)} ${ar(q.end.ayah)}<br><small class="muted">ص ${ar(q.end.page)} س ${ar(q.end.line)}</small></td><td>${ar(q.textLines)}</td><td>${esc(q.position)}</td><td>${levelPill(q.difficulty)} <small class="num">${ar(q.difficultyScore)}</small></td><td style="white-space:normal;min-width:180px"><small>${esc(ar(q.notes.join('، ') || '—'))}</small></td><td><button class="btn sm" data-show="${i}">المصحف</button></td></tr>`).join('')}</tbody></table></div>`;
      $$('[data-show]', body).forEach(b => b.onclick = () => mountMushaf($('[data-m]', body), f.questions[+b.dataset.show]));
    } catch (e) { $('[data-view]', body).innerHTML = `<div class="notice">${esc(e.message)}</div>`; }
  };
  $('[data-vp]', body).onchange = view; $('[data-vf]', body).onchange = view; view();
}

// ---------------------------------------------------------------- تقرير التحقق
async function verifyTab(body) {
  const d = await fetch('data/verification.json').then(r => r.json());
  const live = new Set(cfg().branches.flatMap(b => b.paths.map(p => p.id))); d.paths = d.paths.filter(p => live.has(p.path)).map(p => ({ ...p, name: pathFull(p.path) }));
  body.innerHTML = `<div class="card"><div class="card-h"><h2>تقرير التحقق الآلي</h2><span class="sp"></span>${d.ok ? '<span class="pill ok">ناجح — لا أخطاء</span>' : '<span class="pill err">يوجد أخطاء</span>'}</div>
    <div class="table-wrap"><table class="t"><thead><tr><th>الفحص</th><th>النتيجة</th><th></th></tr></thead><tbody>${d.checks.map(c => `<tr><td>${esc(c.name)}</td><td style="white-space:normal">${esc(c.result)}</td><td>${c.ok ? '✔' : '✘'}</td></tr>`).join('')}</tbody></table></div>
    <div class="table-wrap" style="margin-top:16px"><table class="t"><thead><tr><th>المسار</th><th>النماذج</th><th>الأسئلة</th><th>افتتاحيات فريدة</th><th>الأسطر</th><th>سهل/متوسط/صعب</th><th>متوسط صعوبة النماذج</th><th></th></tr></thead><tbody>
    ${d.paths.map(p => `<tr><td>${esc(p.name)}</td><td>${ar(p.forms)}</td><td>${ar(p.questions)}</td><td>${ar(p.unique)}</td><td>${ar(p.lines)}</td><td>${ar(p.levels.easy || 0)} / ${ar(p.levels.medium || 0)} / ${ar(p.levels.hard || 0)}</td><td>${ar(p.avg)}</td><td>${p.ok ? '✔' : '✘'}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted">مجموع الأسئلة المفحوصة: ${ar(d.totalQuestions)}. التقرير الكامل في ملف VERIFICATION_REPORT.md في المستودع.</p></div>`;
}

// ---------------------------------------------------------------- التهيئة الأولى (Firebase)
export async function renderSetup(v) {
  if (MODE !== 'firebase') { v.innerHTML = '<div class="card notice">التهيئة الأولى تكون بعد الربط بـ Firebase. أنت الآن في الوضع التجريبي.</div>'; return; }
  const done = await store.getDoc('meta/setup').catch(() => null);
  if (done) { v.innerHTML = '<div class="card notice info">تمت تهيئة المنصة من قبل. ادخل من <a href="#/admin">لوحة الإدارة</a>.</div>'; return; }
  v.innerHTML = `<form class="card grid" style="max-width:520px;margin:20px auto;gap:12px"><div class="card-h"><h2>التهيئة الأولى</h2></div>
    <p class="muted" style="margin:0">أنشئ حساب «الإدارة العليا». لا تظهر هذه الصفحة إلا مرة واحدة.</p>
    <label class="f"><span>الاسم</span><input class="in" name="name" required></label>
    <label class="f"><span>الصفة</span><input class="in" name="title" required value="الإدارة العليا"></label>
    <label class="f"><span>اسم المستخدم</span><input class="in" name="username" required dir="auto"></label>
    <label class="f"><span>كلمة المرور (ستة أحرف أو أرقام على الأقل)</span><input class="in" name="password" type="password" minlength="6" required></label>
    <button class="btn primary lg">إنشاء الحساب</button></form>`;
  $('form', v).onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    try { await store.bootstrap({ username: f.username.value, password: f.password.value, name: f.name.value, title: f.title.value }); refreshUserChip(); toast('تمت التهيئة', 'ok'); location.hash = '#/admin/forms'; }
    catch (err) { toast(err.message, 'err'); }
  };
}

