// لوحة إدارة الشؤون التعليمية: النتائج، التقارير، المحكّمون، الإعدادات، النماذج، التحقق — والتهيئة الأولى
import { store, MODE } from './store.js';
import { cfg, getSettings, mergeSettings, pathOf, pathFull, sectionName, branchOf, getForms, clearFormsCache, listCompetitions, DEFAULT_COMPETITION, compName } from './data.js';
import { $, $$, h, esc, ar, fmt, toast, confirmBox, promptBox, levelPill, randomCode, timeAr, dateAr } from './ui.js';
import { loginView } from './judge.js';
import { printIndividual, printBranch, printAssociation, printGeneral, exportExcel, rankRows, PDF_HINT } from './reports.js';
import { mountMushaf } from './mushaf.js';
import { onLeave, refreshUserChip } from './app.js';

export async function renderAdmin(v, args) {
  const me = await store.currentStaff();
  if (!me || me.role !== 'admin') return loginView(v, { title: 'دخول إدارة الشؤون التعليمية', roles: ['admin'], onOk: () => renderAdmin(v, args) });
  const tab = args[0] || 'results';
  const TABS = [['results', 'النتائج'], ['reports', 'التقارير'], ['competitions', 'المسابقات'], ['judges', 'المحكّمون والمشرفون'], ['settings', 'الإعدادات'], ['forms', 'النماذج'], ['verify', 'تقرير التحقق']];
  if (me.section === 'all') await ensureDefaultCompetition();
  v.innerHTML = `
    <div class="card-h"><div><h2>${esc(me.name)}</h2><div class="muted">${esc(me.title || 'إدارة الشؤون التعليمية')} — ${esc(sectionName(me.section))}</div></div></div>
    <div class="tabs">${TABS.map(([k, t]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div data-body></div>`;
  $('.tabs', v).onclick = e => { const b = e.target.closest('[data-t]'); if (b) location.hash = `#/admin/${b.dataset.t}`; };
  const body = $('[data-body]', v);
  ({ results: resultsTab, reports: reportsTab, competitions: competitionsTab, judges: judgesTab, settings: settingsTab, forms: formsTab, verify: verifyTab }[tab] || resultsTab)(body, me);
}

async function ensureDefaultCompetition() {
  const d = await store.getDoc(`competitions/${DEFAULT_COMPETITION.id}`).catch(() => null);
  if (!d) { const { id, ...rest } = DEFAULT_COMPETITION; await store.setDoc(`competitions/${id}`, { ...rest, createdAt: Date.now() }).catch(() => { }); }
}

const secWhere = me => (me.section === 'all' ? [] : [['section', '==', me.section]]);
function listenResults(me, cb) { const u = store.listenQuery('results', secWhere(me), cb); onLeave(u); return u; }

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
        <th data-s="hifz">الحفظ</th><th data-s="tajweed">التجويد</th><th data-s="tilawa">التلاوة</th><th data-s="total">المجموع</th><th>الحالة</th><th></th></tr></thead><tbody data-rows></tbody></table></div>
    </div>`;
  const fillPaths = () => {
    const sel = $('[data-f="path"]', body);
    const ps = C.branches.filter(b => !st.branch || b.id === st.branch).flatMap(b => b.paths);
    sel.innerHTML = `<option value="">كل المسارات</option>` + ps.map(p => `<option value="${p.id}">${esc(pathFull(p.id))}</option>`).join('');
    st.path = '';
  };
  fillPaths();
  $$('[data-f]', body).forEach(el => el[el.tagName === 'INPUT' ? 'oninput' : 'onchange'] = () => { st[el.dataset.f] = el.value; if (el.dataset.f === 'branch') fillPaths(); draw(); });
  $$('th[data-s]', body).forEach(th => th.onclick = () => { const k = th.dataset.s; st.dir = st.sort === k ? -st.dir : (['total', 'hifz', 'tajweed', 'tilawa'].includes(k) ? -1 : 1); st.sort = k; draw(); });
  const filtered = () => rows.filter(r => (!st.q || r.name.includes(st.q.trim())) && (!st.competitionId || (r.competitionId || 'king-salman') === st.competitionId) && (!st.section || r.section === st.section) && (!st.branch || r.branch === st.branch) && (!st.path || r.path === st.path) && (!st.association || r.association === st.association));
  $('[data-xl]', body).onclick = () => exportExcel(filtered()).catch(e => toast(e.message, 'err'));
  const val = (r, k) => ({ rank: r._rank ?? 9999, total: r.final?.total ?? -1, hifz: r.final?.parts.hifz ?? -1, tajweed: r.final?.parts.tajweed ?? -1, tilawa: r.final?.parts.tilawa ?? -1, path: pathFull(r.path) }[k] ?? r[k]);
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
      <td>${fmt(r.final?.parts.hifz)}</td><td>${fmt(r.final?.parts.tajweed)}</td><td>${fmt(r.final?.parts.tilawa)}</td><td><b class="num" style="font-size:17px">${fmt(r.final?.total)}</b></td>
      <td>${r.locked ? '<span class="pill ok">نهائية</span>' : `<span class="pill warn">${ar(r.submittedCount || 0)} من ${ar(r.expectedJudges || r.Q && Object.keys(r.judgeNames || {}).length || 1)}</span>`}</td>
      <td><div class="btn-row" style="flex-wrap:nowrap"><button class="btn sm" data-p="${r.id}" title="${PDF_HINT}">نتيجة المتسابق PDF</button><button class="btn sm ghost" data-u="${r.id}">فتح القفل</button></div></td></tr>`).join('')
      || `<tr><td colspan="12" class="muted center" style="padding:30px">لا نتائج بعد.</td></tr>`;
  }
  $('[data-rows]', body).onclick = async e => {
    const p = e.target.closest('[data-p]')?.dataset.p, u = e.target.closest('[data-u]')?.dataset.u;
    if (p) {
      const r = rows.find(x => x.id === p); const scores = await store.query(`results/${p}/scores`, []); const s = await getSettings();
      printIndividual(r, scores, s.scoring);
    }
    if (u) unlock(rows.find(x => x.id === u));
  };
  listenResults(me, list => { rows = rankRows(list); draw(); });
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
        <button class="btn primary">تصدير PDF</button></div></form>
      <form class="card" data-r="assoc"><div class="card-h"><h2>تقرير إحصائي لجمعية</h2></div>
        <div class="grid" style="gap:10px">${compSel}<label class="f"><span>الجمعية</span><select class="in" name="association">${C.associations.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>${secSel}
        <button class="btn primary">تصدير PDF</button></div></form>
      <form class="card" data-r="general"><div class="card-h"><h2>التقرير العام</h2></div>
        <div class="grid" style="gap:10px">${compSel}${secSel}<button class="btn primary">تصدير PDF</button></div></form>
      <div class="card"><div class="card-h"><h2>نتيجة كل متسابق</h2></div>
        <p class="muted">من تبويب «النتائج» زر «نتيجة المتسابق PDF»: أسماء لجنة التحكيم، ودرجات كل محكّم، والمتوسط محسوبًا تلقائيًّا، واستمارة كل محكّم؛ ويُحفظ الملف باسم المتسابق.</p>
        <button class="btn" data-xl>تصدير جميع النتائج Excel</button></div>
    </div>`;
  const sec = f => me.section === 'all' ? (f.section?.value || '') : me.section;
  const byComp = f => rows.filter(r => (r.competitionId || 'king-salman') === f.comp.value);
  const cname = f => compName(comps.find(c => c.id === f.comp.value));
  $$('form[data-r]', body).forEach(f => f.onsubmit = e => {
    e.preventDefault();
    if (f.dataset.r === 'branch') printBranch(byComp(f), { path: f.path.value, section: sec(f), association: f.association.value, competition: cname(f) });
    if (f.dataset.r === 'assoc') printAssociation(byComp(f), f.association.value, sec(f), cname(f));
    if (f.dataset.r === 'general') printGeneral(byComp(f), sec(f), cname(f));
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
  const mx = id => S.perQuestion.find(p => p.id === id).max;
  body.innerHTML = `<form class="card" data-f>
    <div class="card-h"><h2>الإعدادات العامة</h2>${can ? '' : '<span class="pill warn">التعديل للإدارة العليا</span>'}</div>
    <div class="notice info" style="margin-bottom:16px">في كل سؤال ثلاثة بنود: الحفظ، وتطبيق أحكام التجويد، والتلاوة والترتيل؛ تُقسم درجة كل بند على أسئلة النموذج، ويرصد المحكّم علامة لنصف الدرجة وعلامة للدرجة.</div>
    <h3 style="font-size:18px;margin:6px 0 10px;color:var(--bronze-deep)">عدد الأسئلة في كل نموذج</h3>
    <div class="grid g4">${C.branches.map(b => `<label class="f"><span>${esc(b.name)}</span><input class="in" type="number" min="1" max="${b.questions}" name="q_${b.id}" value="${s.questions[b.id]}"><div class="hint">الحد الأعلى ${ar(b.questions)} (عدد أسئلة النماذج المولّدة)</div></label>`).join('')}</div>
    <h3 style="font-size:18px;margin:18px 0 10px;color:var(--bronze-deep)">الدرجات</h3>
    <div class="grid g4">
      <label class="f"><span>الحفظ</span><input class="in" type="number" step="0.5" name="m_hifz" value="${mx('hifz')}"></label>
      <label class="f"><span>تطبيق أحكام التجويد</span><input class="in" type="number" step="0.5" name="m_tajweed" value="${mx('tajweed')}"></label>
      <label class="f"><span>التلاوة والترتيل</span><input class="in" type="number" step="0.5" name="m_tilawa" value="${mx('tilawa')}"></label>
      <label class="f"><span>مدة المؤقّت لكل سؤال (بالدقائق)</span><input class="in" type="number" step="0.5" min="0.5" name="timer" value="${s.timerSeconds / 60}"></label>
      <label class="f"><span>قيمة العلامة الصغرى</span><input class="in" type="number" step="0.25" name="mv_s" value="${S.markValues.small}"><div class="hint">الآن: نصف درجة</div></label>
      <label class="f"><span>قيمة علامة الدرجة</span><input class="in" type="number" step="0.25" name="mv_f" value="${S.markValues.full}"></label>
      <label class="f" style="grid-column:span 2"><span>السؤال الذي «لم يُجب» فيه المتسابق</span><select class="in" name="noans"><option value="1" ${S.noAnswerZeroesQuestion ? 'selected' : ''}>تُصفَّر درجاته الثلاث في ذلك السؤال</option><option value="0" ${!S.noAnswerZeroesQuestion ? 'selected' : ''}>تُحسب بالعلامات المرصودة فقط</option></select></label>
    </div>
    <h3 style="font-size:18px;margin:18px 0 10px;color:var(--bronze-deep)">توليد النماذج</h3>
    <div class="grid g4">
      <label class="f"><span>مقدار القراءة (أسطر)</span><input class="in" type="number" name="lines" value="${s.linesPerQuestion}"></label>
      <label class="f"><span>نسبة السهل</span><input class="in" type="number" step="0.05" name="d_easy" value="${s.difficultyTargets.easy}"></label>
      <label class="f"><span>نسبة المتوسط</span><input class="in" type="number" step="0.05" name="d_medium" value="${s.difficultyTargets.medium}"></label>
      <label class="f"><span>نسبة الصعب</span><input class="in" type="number" step="0.05" name="d_hard" value="${s.difficultyTargets.hard}"></label>
    </div>
    <div class="hint">النماذج الحالية مولّدة بـ${ar(C.linesPerQuestion)} سطرًا. تغيير هذه الحقول الثلاثة الأخيرة يُطبَّق عند إعادة توليد النماذج (انظر README).</div>
    <div class="btn-row" style="margin-top:18px"><button class="btn primary" ${can ? '' : 'disabled'}>حفظ الإعدادات</button></div></form>`;
  $('[data-f]', body).onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const tot = +f.m_hifz.value + +f.m_tajweed.value + +f.m_tilawa.value;
    if (Math.abs(tot - 100) > 1e-6 && !(await confirmBox({ title: 'تنبيه', body: `مجموع الدرجات ${fmt(tot)} لا يساوي ١٠٠. هل تريد الحفظ؟`, ok: 'حفظ' }))) return;
    await store.setDoc('settings/main', {
      questions: Object.fromEntries(C.branches.map(b => [b.id, Math.min(b.questions, Math.max(1, +f['q_' + b.id].value))])),
      timerSeconds: Math.round(+f.timer.value * 60),
      linesPerQuestion: +f.lines.value,
      difficultyTargets: { easy: +f.d_easy.value, medium: +f.d_medium.value, hard: +f.d_hard.value },
      scoring: { max: { hifz: +f.m_hifz.value, tajweed: +f.m_tajweed.value, tilawa: +f.m_tilawa.value }, markValues: { small: +f.mv_s.value, full: +f.mv_f.value }, noAnswerZeroesQuestion: f.noans.value === '1' },
      updatedAt: Date.now(), updatedBy: me.name,
    });
    toast('حُفظت الإعدادات', 'ok');
  };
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

