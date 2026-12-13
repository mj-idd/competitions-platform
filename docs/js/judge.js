// صفحة المحكّم: الدخول باسم المستخدم ← اختيار المسابقة والجلسة ← استلام اختيار المتسابق لحظيًّا ← الأسئلة سؤالًا سؤالًا ← الإرسال النهائي
import { store, MODE } from './store.js';
import { cfg, getSettings, getForms, pathOf, pathFull, canonPath, sectionName, usageKey, listCompetitions, compName, scoringFor, branchOf, isKS } from './data.js';
import { $, $$, esc, ar, fmt, toast, confirmBox, levelPill, toggleFullscreen, randomCode, shuffle, timeAr } from './ui.js';
import { mountMushaf, renderOpening, prefetch } from './mushaf.js';
import { emptyScore, compute, average, fieldList, dedOf } from './scoring.js';
import { onLeave, refreshUserChip } from './app.js';

const toLatinDigits = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

export function loginView(v, { title, roles, onOk }) {
  v.innerHTML = `
    <div class="card" style="max-width:460px;margin:30px auto">
      <div class="card-h"><h2>${esc(title)}</h2></div>
      <form id="f" class="grid" style="gap:12px">
        <label class="f"><span>اسم المستخدم</span><input class="in" name="u" required autocomplete="username" dir="auto"></label>
        <label class="f"><span>كلمة المرور</span><input class="in" name="p" type="password" required autocomplete="current-password"></label>
        <button class="btn primary lg">دخول</button></form>
      ${MODE === 'demo' ? '<p class="hint">الوضع التجريبي: بيانات الدخول في الصفحة الرئيسة.</p>' : ''}
    </div>`;
  $('#f', v).onsubmit = async e => {
    e.preventDefault();
    try {
      const me = await store.signInStaff(e.target.u.value, toLatinDigits(e.target.p.value));
      if (!roles.includes(me.role)) { await store.signOut(); throw new Error('هذا الحساب لا يملك صلاحية هذه الصفحة'); }
      refreshUserChip();
      onOk(me);
    } catch (err) { toast(err.message, 'err'); }
  };
}

export async function renderJudge(v, args) {
  const me = await store.currentStaff();
  if (!me || !['judge', 'admin'].includes(me.role)) return loginView(v, { title: 'دخول المحكّم', roles: ['judge', 'admin'], onOk: () => renderJudge(v, args) });
  if (args[0] === 's' && args[1]) return sessionView(v, me, args[1]);
  homeView(v, me);
}

async function homeView(v, me) {
  const C = cfg();
  const defSec = me.section === 'all' ? 'boys' : me.section;
  const comps = (await listCompetitions(store)).filter(c => c.active !== false && (me.role === 'admin' || (me.competitions || []).includes(c.id)));
  v.innerHTML = `
    <div class="card-h"><h2>حيّاك الله، ${esc(me.name)}</h2><span class="sub">${esc(me.title || '')}</span></div>
    ${comps.length ? '' : '<div class="notice" style="margin-bottom:16px">لم تُسنَد إليك مسابقة بعد؛ تُسندها إدارة الشؤون التعليمية من تبويب «المحكّمون».</div>'}
    <div class="grid g2">
      <div class="card">
        <div class="card-h"><h2>جلسة جديدة</h2><span class="sub">جلسة لكل جمعية في قاعة الاختبار</span></div>
        <form id="nf" class="grid" style="gap:12px">
          <label class="f"><span>المسابقة</span><select class="in" name="comp">${comps.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
          <label class="f"><span>الجمعية</span><select class="in" name="association">${C.associations.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>
          <label class="f"><span>القسم</span><select class="in" name="section" ${me.section !== 'all' ? 'disabled' : ''}>${C.sections.map(s => `<option value="${s.id}" ${s.id === defSec ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
          <button class="btn primary" ${comps.length ? '' : 'disabled'}>فتح الجلسة</button>
        </form>
      </div>
      <div class="card">
        <div class="card-h"><h2>الانضمام إلى جلسة</h2><span class="sub">لبقية أعضاء لجنة التحكيم</span></div>
        <form id="jf"><label class="f"><span>رمز الجلسة</span><input class="in code" name="code" inputmode="numeric" maxlength="6" required placeholder="••••••"></label>
        <button class="btn" style="margin-top:12px;width:100%">انضمام</button></form>
      </div>
    </div>
    <div class="card"><div class="card-h"><h2>جلساتي المفتوحة</h2></div><div data-list class="grid" style="gap:10px"><div class="muted">لا توجد جلسات.</div></div></div>`;
  $('#nf', v).onsubmit = async e => {
    e.preventDefault();
    const f = e.target; const comp = comps.find(c => c.id === f.comp.value);
    let code; do { code = randomCode(6); } while (await store.getDoc(`sessions/${code}`).catch(() => null));
    await store.setDoc(`sessions/${code}`, {
      code, competitionId: comp.id, competitionName: compName(comp), association: f.association.value, section: me.section === 'all' ? f.section.value : me.section,
      status: 'open', judges: [me.uid], judgeNames: { [me.uid]: me.name }, createdBy: me.uid, createdAt: Date.now(),
    });
    location.hash = `#/judge/s/${code}`;
  };
  $('#jf', v).onsubmit = async e => {
    e.preventDefault();
    const code = toLatinDigits(e.target.code.value).trim();
    const s = await store.getDoc(`sessions/${code}`).catch(() => null);
    if (!s || s.status !== 'open') return toast('الجلسة غير موجودة أو مغلقة', 'err');
    if (me.section !== 'all' && s.section !== me.section) return toast('هذه الجلسة لقسم آخر', 'err');
    if (me.role === 'judge' && !(me.competitions || []).includes(s.competitionId)) return toast('لم تُسنَد إليك هذه المسابقة', 'err');
    if (!s.judges.includes(me.uid)) await store.updateDoc(`sessions/${code}`, { judges: [...s.judges, me.uid], judgeNames: { [me.uid]: me.name } });
    location.hash = `#/judge/s/${code}`;
  };
  const un = store.listenQuery('sessions', [['judges', 'array-contains', me.uid]], all => {
    const list = all.filter(s => s.status === 'open');
    const el = $('[data-list]', v);
    if (!list.length) { el.innerHTML = '<div class="muted">لا توجد جلسات.</div>'; return; }
    el.innerHTML = list.sort((a, b) => b.createdAt - a.createdAt).map(s => `
      <a class="drow" href="#/judge/s/${s.id}" style="text-decoration:none;color:inherit">
        <div class="t"><b>${esc(s.competitionName || '')} — ${esc(s.association)} — ${esc(sectionName(s.section))}</b><small>رمز الجلسة ${ar(s.id)} · ${timeAr(s.createdAt)} · لجنة التحكيم: ${esc(Object.values(s.judgeNames || {}).join('، '))}</small></div>
        <span class="btn sm">فتح</span></a>`).join('');
  });
  onLeave(un);
}

// ---------------------------------------------------------------------------- الجلسة
async function sessionView(v, me, sid) {
  const settings = await getSettings();
  let session = null, entries = [], activeId = null, ctx = null;
  v.innerHTML = `
    <div class="card" style="padding:16px 20px">
      <div class="judge-strip">
        <div><div class="muted" style="font-size:13px">رمز الجلسة — يُدخَل في شاشة المتسابق</div><div class="num" style="font-size:34px;letter-spacing:.12em;color:var(--bronze-deep)">${ar(sid)}</div></div>
        <div style="border-inline-start:1px solid var(--line);padding-inline-start:14px"><b data-comp></b><div data-assoc></div><div class="muted" data-judges style="font-size:13px"></div></div>
        <span class="sp"></span><span class="live">متصل لحظيًّا</span>
        <button class="btn sm" data-fs>عرض كامل للشاشة</button>
        <a class="btn sm ghost" href="#/judge">جلساتي</a>
        <button class="btn sm danger" data-close>إغلاق الجلسة</button>
      </div>
    </div>
    <div data-body style="margin-top:18px"></div>
    <div class="card"><div class="card-h"><h2>متسابقو الجلسة</h2></div><div data-hist class="muted">لا أحد بعد.</div></div>`;
  $('[data-fs]', v).onclick = () => toggleFullscreen();
  $('[data-close]', v).onclick = async () => {
    if (!(await confirmBox({ title: 'إغلاق الجلسة', body: 'لن يستطيع متسابقون جدد الدخول إليها. النتائج المرصودة تبقى محفوظة.', ok: 'إغلاق', danger: true }))) return;
    await store.updateDoc(`sessions/${sid}`, { status: 'closed', closedAt: Date.now() });
    location.hash = '#/judge';
  };
  const body = $('[data-body]', v);
  const un1 = store.listen(`sessions/${sid}`, s => {
    if (!s) { body.innerHTML = '<div class="card notice">الجلسة غير موجودة.</div>'; return; }
    session = s;
    if (!s.judges.includes(me.uid)) store.updateDoc(`sessions/${sid}`, { judges: [...s.judges, me.uid], judgeNames: { [me.uid]: me.name } });
    $('[data-comp]', v).textContent = s.competitionName || '';
    $('[data-assoc]', v).textContent = `${s.association} — ${sectionName(s.section)}`;
    $('[data-judges]', v).textContent = 'لجنة التحكيم: ' + Object.values(s.judgeNames || {}).join('، ');
  });
  const un2 = store.listenQuery(`sessions/${sid}/entries`, [], list => {
    entries = list.sort((a, b) => a.createdAt - b.createdAt);
    $('[data-hist]', v).innerHTML = entries.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>المتسابق</th><th>المسار</th><th>البطاقة</th><th>الحالة</th></tr></thead><tbody>${entries.map((e, i) => `<tr><td>${ar(i + 1)}</td><td>${esc(e.name)}</td><td>${esc(pathFull(e.path))}</td><td class="num">${ar(e.card)}</td><td>${statusPill(e.status)}</td></tr>`).join('')}</tbody></table></div>` : 'لا أحد بعد.';
    const active = [...entries].reverse().find(e => e.status !== 'done') || null;
    entries.filter(e => e.status === 'chosen').forEach(e => receive(e));
    if (!active) { if (activeId !== null || !body.innerHTML) { activeId = null; ctx && ctx.destroy(); ctx = null; waiting(); } return; }
    if (active.id !== activeId) { activeId = active.id; openEntry(active); }
    else if (ctx) ctx.update(active);
  });
  onLeave(() => { un1(); un2(); ctx && ctx.destroy(); });

  function waiting() {
    body.innerHTML = `<div class="card center" style="padding:50px 20px">
      <div class="ornament" style="max-width:320px;margin:0 auto 10px"><svg width="34" height="34" viewBox="0 0 100 100" fill="currentColor"><path d="M50 6l12.7 30.6L94 50 62.7 62.7 50 94 37.3 62.7 6 50l31.3-13.4z"/></svg></div>
      <h2 style="color:var(--bronze-deep)">بانتظار اختيار المتسابق</h2>
      <p class="muted">يظهر هنا المتسابق ونموذجه فور اختياره من شاشته.</p><span class="live">الربط اللحظي يعمل</span></div>`;
  }

  async function receive(e) {
    try {
      await store.transaction(async tx => {
        const cur = await tx.get(`sessions/${sid}/entries/${e.id}`);
        if (!cur || cur.status !== 'chosen') return;
        const comp = cur.competitionId || session?.competitionId || 'king-salman';
        const key = usageKey(comp, cur.association, cur.section, canonPath(cur.path));
        let priv = await tx.get(`usagePrivate/${key}`);
        if (!priv || !priv.map) { priv = { map: shuffle(Array.from({ length: cfg().formsPerPath }, (_, i) => i + 1)), section: cur.section }; tx.set(`usagePrivate/${key}`, priv); }
        const formNumber = priv.map[cur.card - 1];
        const bid = pathOf(cur.path).branch.id;
        const Q = settings.questions[bid];
        const { F, X } = scoringFor(settings, bid);
        tx.set(`results/${e.id}`, {
          fields: F, extra: X, contestantId: cur.contestantId || null,
          entryId: e.id, sessionId: sid, competitionId: comp, competitionName: cur.competitionName || session?.competitionName || '',
          name: cur.name, section: cur.section, association: cur.association,
          branch: pathOf(cur.path).branch.id, path: canonPath(cur.path), card: cur.card, formNumber, Q,
          createdAt: Date.now(), locked: false, status: 'testing', judgeNames: session?.judgeNames || {},
        });
        tx.update(`sessions/${sid}/entries/${e.id}`, { status: 'received', receivedAt: Date.now(), Q, extraName: X ? X.name : '', receivedBy: me.name });
      });
    } catch (err) { console.warn(err); }
  }

  async function openEntry(entry) {
    ctx && ctx.destroy();
    body.innerHTML = '<div class="card center muted" style="padding:40px">جارٍ تحميل النموذج…</div>';
    let res = null;
    for (let i = 0; !res && i < 25; i++) { res = await store.getDoc(`results/${entry.id}`).catch(() => null); if (!res) await new Promise(r => setTimeout(r, 300)); }
    if (!res) { body.innerHTML = '<div class="card notice">تعذّر استلام النموذج.</div>'; return; }
    let formsDoc;
    try { formsDoc = await getForms(entry.path); } catch (err) { body.innerHTML = `<div class="card notice">${esc(err.message)}</div>`; return; }
    const form = formsDoc.forms[res.formNumber - 1];
    const Q = Math.min(res.Q || form.questions.length, form.questions.length);
    const questions = form.questions.slice(0, Q);
    prefetch(questions.flatMap(q => [q.start.page, q.end.page]));
    const sf = scoringFor(settings, res.branch);
    const F = res.fields || sf.F, X = res.extra === undefined ? sf.X : res.extra;
    const extra = X ? form.extra : null;
    if (X && !extra) { body.innerHTML = '<div class="card notice">نماذج هذا الفرع في قاعدة البيانات قديمة بلا أسئلة الدراية أو التفسير؛ تُرفع النماذج من جديد من لوحة الإدارة.</div>'; return; }
    ctx = entryView(body, { me, sid, entry, res, questions, Q, F, X, extra, settings, getSession: () => session });
  }
}

function statusPill(s) {
  return { chosen: '<span class="pill warn">اختار نموذجه</span>', received: '<span class="pill">استُلم</span>', testing: '<span class="pill">يُختبر</span>', done: '<span class="pill ok">انتهى</span>' }[s] || s;
}

// ---------------------------------------------------------------------------- الاختبار والرصد: سؤالًا سؤالًا
function entryView(host, { me, sid, entry, res, questions, Q, F, X, extra, settings, getSession }) {
  const S = settings.scoring;
  const FL = fieldList(S, F, X);
  const QF = FL.filter(f => !f.extra);
  const scorePath = `results/${entry.id}/scores/${me.uid}`;
  const E = X ? Q : -1;              // تبويب أسئلة الدراية أو التفسير
  const FIN = Q + (X ? 1 : 0);       // تبويب المراجعة والإرسال
  let score = emptyScore(Q, S, F, X), submitted = false, cur = 0, saveT = null;
  let live = entry;
  const isB1 = res.branch === 'b1';
  const started = () => ['testing', 'done'].includes(live.status);
  const firstOpen = () => { const i = score.q.findIndex(q => !q.done); if (i >= 0) return i; if (X && !score.xDone) return E; return FIN; };
  const allDone = () => score.q.every(q => q.done) && (!X || score.xDone);
  const C = () => compute(score, S, Q, F, X);
  const compLogo = isKS(res.competitionId) ? '<img src="assets/award-round.png" alt="شعار جائزة الملك سلمان" class="comp-logo">' : '';

  host.innerHTML = `
    <div class="card" style="padding:18px 20px">
      <div class="qhead">
        <div><div class="muted" style="font-size:13px">المتسابق</div><h2 style="font-size:28px;color:var(--bronze-deep)">${esc(entry.name)}</h2>
          <div class="muted">${esc(entry.association)} · ${esc(sectionName(entry.section))} · ${esc(pathFull(entry.path))}</div></div>
        <span class="sp"></span>${compLogo}
        <div class="center"><div class="muted" style="font-size:13px">النموذج</div><div class="num" style="font-size:40px;color:var(--gold);line-height:1">${ar(res.formNumber)}</div><div class="muted" style="font-size:12px">البطاقة ${ar(entry.card)}</div></div>
      </div>
    </div>
    <div data-main style="margin-top:18px"></div>`;
  const main = $('[data-main]', host);

  function drawStartGate() {
    main.innerHTML = `<div class="card center" style="padding:46px 20px">
      <h2 style="color:var(--bronze-deep);font-size:26px">النموذج ${ar(res.formNumber)}: ${ar(Q)} ${Q > 2 && Q < 11 ? 'أسئلة' : 'سؤالًا'} في التلاوة${X ? ` وعشرة أسئلة في ${esc(S.fieldNames[X.type])}` : ''}</h2>
      <p class="muted">تظهر لدى المتسابق حالة «استلم المحكّم اختيارك». اضغط «بدء الاختبار» ليظهر لك السؤال الأول.</p>
      <button class="btn primary lg" data-go>بدء الاختبار</button></div>`;
    $('[data-go]', main).onclick = async () => {
      await store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { status: 'testing', currentQ: 1 });
    };
  }

  function layout() {
    main.innerHTML = `
      <div class="judge-layout">
        <div>
          <div class="card" style="padding:16px 18px"><div class="qtabs" data-tabs></div><div data-q style="margin-top:14px"></div></div>
          <div data-mushaf style="margin-top:18px"></div>
        </div>
        <div class="side-sticky"><div class="card" style="padding:16px 18px" data-side></div></div>
      </div>`;
    $('[data-tabs]', main).onclick = e => {
      const b = e.target.closest('[data-i]'); if (!b || b.disabled) return;
      cur = +b.dataset.i; redraw();
    };
  }
  const redraw = () => { drawTabs(); drawQuestion(); drawSide(); };

  function drawTabs() {
    const open = firstOpen();
    $('[data-tabs]', main).innerHTML = questions.map((q, i) => `<button class="qtab ${i === cur ? 'on' : ''} ${score.q[i].done ? 'done' : ''}" data-i="${i}" ${i > open ? 'disabled title="يُفتح بعد اعتماد السؤال السابق"' : ''}>السؤال <span class="num">${ar(i + 1)}</span></button>`).join('')
      + (X ? `<button class="qtab ${cur === E ? 'on' : ''} ${score.xDone ? 'done' : ''}" data-i="${E}" ${E > open ? 'disabled title="يُفتح بعد اعتماد أسئلة التلاوة"' : ''}>${esc(S.fieldNames[X.type])}</button>` : '')
      + (allDone() ? `<button class="qtab ${cur === FIN ? 'on' : ''}" data-i="${FIN}">الإرسال النهائي</button>` : '');
  }

  function drawQuestion() {
    const qEl = $('[data-q]', main);
    if (cur === FIN) {
      qEl.innerHTML = `<h3 style="font-size:20px;color:var(--bronze-deep)">مراجعة الرصد قبل الإرسال</h3><p class="muted">اعتُمدت الأسئلة كلها. راجع المجموع، واكتب الملحوظات العامة إن وُجدت، ثم أرسل.</p>`;
      $('[data-mushaf]', main).innerHTML = '';
      return;
    }
    if (cur === E) { drawExtra(qEl); $('[data-mushaf]', main).innerHTML = ''; return; }
    const q = questions[cur];
    qEl.innerHTML = `
      <div class="qhead"><h3 style="font-size:22px;color:var(--bronze-deep)">السؤال ${ar(cur + 1)} من ${ar(Q)}</h3>${levelPill(q.difficulty)}<span class="pill">${esc(q.position)}</span>${q.riwaya ? `<span class="pill riwaya">${esc(q.riwaya.label)}</span>` : ''}</div>
      ${q.riwaya ? `<div class="notice info" style="margin-top:10px">يقرأ المتسابق هذا السؤال <b>ب${esc(q.riwaya.label)}</b> من طريق الشاطبية والدرة. المصحف المعروض برواية حفص عن عاصم لتحديد الموضع؛ والخطأ في الرواية يُعدّ خطأً في الحفظ.</div>` : ''}
      <div class="opening" data-open style="font-size:34px;line-height:1.9;text-align:center"></div>
      <div class="qref">
        <div><span class="muted">البداية</span><b>${esc(q.start.surahName)} : ${ar(q.start.ayah)}</b>الصفحة ${ar(q.start.page)} — السطر ${ar(q.start.line)}</div>
        <div><span class="muted">النهاية</span><b>${esc(q.end.surahName)} : ${ar(q.end.ayah)}</b>الصفحة ${ar(q.end.page)} — السطر ${ar(q.end.line)}</div>
        <div><span class="muted">مقدار القراءة</span><b>${ar(q.textLines)} سطرًا</b>لا يتجاوز ${ar(cfg().linesPerQuestion)} سطرًا</div>
      </div>`;
    renderOpening($('[data-open]', qEl), q.start, 9);
    mountMushaf($('[data-mushaf]', main), q);
  }

  function drawExtra(qEl) {
    const steps = S.extraSteps;
    const per = F[X.type] / X.count;
    qEl.innerHTML = `
      <div class="qhead"><h3 style="font-size:22px;color:var(--bronze-deep)">${esc(extra.name)}</h3><span class="pill">${ar(X.count)} أسئلة · لكل سؤال ${fmt(per)} درجة</span></div>
      <p class="muted" style="margin:6px 0 12px">${esc(extra.instruction)}</p>
      <div class="xlist">${extra.items.map((it, i) => `
        <div class="xitem ${score.x[i] != null ? 'set' : ''}">
          <div class="xn num">${ar(i + 1)}</div>
          <div class="xb">
            ${X.type === 'dirayah'
              ? `<div class="xsrc">${esc(it.ref)}</div><div class="bayt">${esc(it.prompt)} <span class="muted">…</span></div>
                 <details><summary>تمام البيت</summary><div class="bayt">${esc(it.answer)}</div></details>`
              : `<div class="xsrc">${esc(it.surahName)} · الآية ${ar(it.ayah)} · الصفحة ${ar(it.page)}</div><div class="xq">${esc(it.prompt)}</div>
                 <div class="ayah">${esc(it.ayahText)}</div>
                 <details><summary>معنى مساعد للمحكّم</summary><div>${esc(it.helper)}</div><div class="hint">${esc(it.helperSource)}. والمعتمد في الحكم: ${esc(it.ref)}.</div></details>`}
          </div>
          <div class="seg xgrade" data-x="${i}">${steps.map(v => `<button type="button" data-v="${v}" class="${score.x[i] === v ? 'on' : ''}">${fmt(v)}</button>`).join('')}</div>
        </div>`).join('')}</div>`;
    $$('.xgrade', qEl).forEach(g => g.onclick = e => {
      const b = e.target.closest('[data-v]'); if (!b || submitted) return;
      score.x[+g.dataset.x] = +b.dataset.v; score.xDone = false;
      $$('button', g).forEach(x => x.classList.toggle('on', x === b)); g.closest('.xitem').classList.add('set');
      drawSide(); drawTabs(); save();
    });
    if (submitted) $$('.xgrade button', qEl).forEach(b => b.disabled = true);
  }

  const stepper = (k, m) => `<div class="drow"><div class="t"><b>${esc(m.name)}</b><small>${esc(m.hint || '')}</small></div>
    <div class="stepper" data-k="${k}.${m.id}"><button type="button" data-d="1" aria-label="زيادة">+</button><output>٠</output><button type="button" data-d="-1" aria-label="إنقاص">−</button></div></div>`;
  const rulesBox = () => `<details class="rules"><summary>نظام لجنة التحكيم في خطة المسابقة</summary><ul>${S.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul></details>`;

  function drawSide() {
    const side = $('[data-side]', main);
    const c = C();
    const lockedMsg = submitted ? '<div class="notice info" style="margin-bottom:12px">أُرسل الرصد نهائيًّا وقُفلت الدرجة؛ لا تُعدَّل إلا بصلاحية الإدارة.</div>' : '';
    let inner = '';
    if (cur < Q) {
      const qs = score.q[cur]; const pq = c.perQ[cur];
      const next = cur === Q - 1 ? (X ? S.fieldNames[X.type] : 'المراجعة') : `السؤال ${ar(cur + 2)}`;
      inner = `
        <div class="card-h" style="margin-bottom:10px"><h2 style="font-size:19px">رصد السؤال ${ar(cur + 1)}</h2></div>
        <div class="seg" data-status style="margin-bottom:12px;width:100%">${S.questionStatus.map(s => `<button type="button" data-v="${s.id}" class="${qs.status === s.id ? 'on' : ''}" style="flex:1">${s.name}</button>`).join('')}</div>
        <div class="deduct">
          ${QF.map(f => `
            <div class="sec-h">${esc(f.name)}<span>${fmt(pq[f.id])} <small class="muted" style="font-family:var(--sans);font-size:12px">من ${fmt(pq[f.id + 'Max'])}</small></span></div>
            ${f.id === 'hifz' && !submitted ? `<button type="button" class="btn alert-btn" data-alert>تنبيه <small>(يُحسم ${fmt(S.marks.hifz[0].v)} ويُنبَّه المتسابق في شاشته)</small></button>` : ''}
            ${S.marks[f.id].map(m => stepper(f.id, m)).join('')}
            ${f.id === 'adaa' ? `<div class="chips" data-crit>${S.adaaCriteria.map(cr => `<button type="button" class="chip ${(qs.adaaNotes || []).includes(cr.id) ? 'on' : ''}" data-c="${cr.id}">${esc(cr.name)}</button>`).join('')}</div><div class="hint" style="margin-top:2px">اضغط على المعيار الذي وقع فيه الخلل: يُحسم نصف درجة لكل معيار، ويُوثَّق في التقرير.</div>` : ''}`).join('')}
        </div>
        <label class="f" style="margin-top:12px"><span>${esc(S.questionNotesLabel)}</span><textarea class="in" rows="2" data-qnotes placeholder="مثال: نُبِّه في الآية كذا…">${esc(qs.notes || '')}</textarea></label>
        <div class="score-box" style="margin-top:12px;padding:10px"><span class="num" style="font-size:32px">${fmt(pq.total)}</span><small>درجة السؤال من ${fmt(pq.max)}</small></div>
        ${submitted ? '' : `<button class="btn ${qs.done ? '' : 'primary'} lg" style="width:100%;margin-top:12px" data-approve>${qs.done ? `معتمد ✓ — إلى ${esc(next)}` : `اعتماد السؤال والانتقال إلى ${esc(next)}`}</button>`}
        ${rulesBox()}`;
    } else if (cur === E) {
      const n = score.x.filter(v => v != null).length;
      inner = `<div class="card-h" style="margin-bottom:10px"><h2 style="font-size:19px">رصد ${esc(S.fieldNames[X.type])}</h2></div>
        <p class="muted" style="margin-top:0">قدّر درجة كل سؤال بأنصاف الدرجات (من صفر إلى ${fmt(F[X.type] / X.count)}).</p>
        <div class="score-box" style="padding:10px"><span class="num" style="font-size:32px">${fmt(c.parts[X.type])}</span><small>من ${fmt(F[X.type])} · رُصد ${ar(n)} من ${ar(X.count)}</small></div>
        ${submitted ? '' : `<button class="btn ${score.xDone ? '' : 'primary'} lg" style="width:100%;margin-top:12px" data-xapprove ${n < X.count ? 'disabled' : ''}>${score.xDone ? 'معتمد ✓ — إلى المراجعة' : (n < X.count ? `بقي ${ar(X.count - n)} بلا رصد` : `اعتماد ${esc(S.fieldNames[X.type])}`)}</button>`}`;
    } else {
      inner = `<div class="card-h" style="margin-bottom:10px"><h2 style="font-size:19px">المجموع والإرسال</h2></div>
        <div class="table-wrap"><table class="t"><thead><tr><th>السؤال</th>${QF.map(f => `<th>${esc(f.name)}</th>`).join('')}<th>المجموع</th></tr></thead><tbody>
        ${c.perQ.map((r, i) => `<tr><td class="num">${ar(i + 1)}</td>${QF.map(f => `<td>${fmt(r[f.id])}</td>`).join('')}<td><b>${fmt(r.total)}</b></td></tr>`).join('')}
        ${c.extra ? `<tr><td colspan="${QF.length + 1}">${esc(c.extra.name)}</td><td><b>${fmt(c.parts[c.extra.id])}</b></td></tr>` : ''}</tbody></table></div>
        <label class="f" style="margin-top:12px"><span>الملحوظات العامة</span><textarea class="in" rows="3" data-notes placeholder="${esc(S.notesLabel)}">${esc(score.notes || '')}</textarea></label>`;
    }
    side.innerHTML = `${lockedMsg}${inner}
      <div class="ornament" style="margin:16px 0 10px">المجموع الكلي</div>
      <div class="grid g${Math.min(FL.length, 4)}" style="gap:8px;text-align:center;font-size:13px">${FL.map(f => `<div><div class="muted">${esc(f.name)}</div><b class="num" style="font-size:20px">${fmt(c.parts[f.id])}</b><div class="muted">من ${ar(f.max)}</div></div>`).join('')}</div>
      <div class="score-box" style="margin-top:10px"><span class="num">${fmt(c.total)}</span><small>من ${ar(c.max)}</small></div>
      ${cur === FIN && !submitted ? '<button class="btn primary lg" style="width:100%;margin-top:14px" data-submit>إرسال نهائي</button>' : ''}
      ${!allDone() && !submitted ? `<div class="lock-note">الإرسال النهائي بعد اعتماد الأسئلة كلها (${ar(score.q.filter(q => q.done).length + (X && score.xDone ? 1 : 0))} من ${ar(Q + (X ? 1 : 0))})</div>` : ''}
      <div class="muted center" style="font-size:12px;margin-top:6px" data-saved></div>`;
    $$('.stepper', side).forEach(st => {
      const [k, f] = st.dataset.k.split('.');
      st.querySelector('output').textContent = ar(score.q[cur]?.[k]?.[f] || 0);
      if (submitted) st.style.opacity = .5;
    });
    if (submitted) $$('button, textarea', side).forEach(b => { if (!b.closest('details')) b.disabled = true; });
    bindSide(side);
  }

  function bindSide(side) {
    $$('.stepper', side).forEach(st => st.onclick = e => {
      const d = +e.target.dataset.d; if (!d || submitted) return;
      const [k, f] = st.dataset.k.split('.');
      score.q[cur][k][f] = Math.max(0, (score.q[cur][k][f] || 0) + d);
      changed();
    });
    $$('[data-status] button', side).forEach(b => b.onclick = () => { if (submitted) return; score.q[cur].status = b.dataset.v; changed(); });
    $$('[data-crit] .chip', side).forEach(b => b.onclick = () => {
      if (submitted) return;
      const l = new Set(score.q[cur].adaaNotes || []); l.has(b.dataset.c) ? l.delete(b.dataset.c) : l.add(b.dataset.c);
      score.q[cur].adaaNotes = [...l]; changed();
    });
    const qn = $('[data-qnotes]', side); if (qn) qn.oninput = () => { score.q[cur].notes = qn.value; save(); };
    const n = $('[data-notes]', side); if (n) n.oninput = () => { score.notes = n.value; save(); };
    const al = $('[data-alert]', side); if (al) al.onclick = async () => {
      if (submitted) return;
      score.q[cur].hifz.tanbih = (score.q[cur].hifz.tanbih || 0) + 1; changed();
      al.classList.add('pulse'); setTimeout(() => al.classList.remove('pulse'), 600);
      await store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { alert: { at: Date.now(), by: me.name, q: cur + 1 } }).catch(() => { });
    };
    const ap = $('[data-approve]', side); if (ap) ap.onclick = approve;
    const xa = $('[data-xapprove]', side); if (xa) xa.onclick = approveExtra;
    const sb = $('[data-submit]', side); if (sb) sb.onclick = submit;
  }

  const partsLine = c => QF.map(f => `${esc(f.name)} ${fmt(c[f.id])}`).join(' · ');
  async function approve() {
    const q = score.q[cur];
    if (!q.done) {
      const c = C().perQ[cur];
      const st = S.questionStatus.find(s => s.id === q.status)?.name;
      const ok = await confirmBox({ title: `اعتماد السؤال ${ar(cur + 1)}`, body: `الحالة: <b>${esc(st)}</b><br>درجة السؤال: <b class="num" style="font-size:20px">${fmt(c.total)}</b> من ${fmt(c.max)}<br><span class="muted">(${partsLine(c)})</span>${q.notes ? `<br>الملحوظة: ${esc(q.notes)}` : ''}`, ok: 'اعتماد' });
      if (!ok) return;
      q.done = true; save(true);
    }
    cur = cur + 1;
    if (cur < Q) await store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { currentQ: cur + 1 }).catch(() => { });
    else if (cur === E) await store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { currentQ: Q + 1 }).catch(() => { });
    redraw();
    window.scrollTo({ top: main.offsetTop - 90, behavior: 'smooth' });
  }
  async function approveExtra() {
    if (!score.xDone) {
      const c = C();
      const ok = await confirmBox({ title: `اعتماد ${S.fieldNames[X.type]}`, body: `الدرجة: <b class="num" style="font-size:20px">${fmt(c.parts[X.type])}</b> من ${fmt(F[X.type])}`, ok: 'اعتماد' });
      if (!ok) return;
      score.xDone = true; save(true);
    }
    cur = FIN; redraw();
  }

  function changed() { drawSide(); drawTabs(); save(); }
  function save(now) {
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      try {
        await store.setDoc(scorePath, { judgeUid: me.uid, judgeName: me.name, score, computed: C(), submitted: false, updatedAt: Date.now() });
        const el = $('[data-saved]', main); if (el) el.textContent = 'حُفظ تلقائيًّا ' + timeAr(Date.now());
      } catch (e) { toast('تعذّر الحفظ: ' + e.message, 'err'); }
    }, now ? 0 : 500);
  }

  async function submit() {
    const c = C();
    const ok = await confirmBox({
      title: 'الإرسال النهائي',
      body: `الدرجة النهائية: <b class="num" style="font-size:22px">${fmt(c.total)}</b> من ${ar(c.max)}<br>${FL.map(f => `${esc(f.name)} ${fmt(c.parts[f.id])}`).join(' · ')}<p>بعد الإرسال تُقفل الدرجة ولا تُعدَّل إلا بصلاحية الإدارة.</p>`,
      ok: 'إرسال نهائي',
    });
    if (!ok) return;
    clearTimeout(saveT);
    await store.setDoc(scorePath, { judgeUid: me.uid, judgeName: me.name, score, computed: c, submitted: true, submittedAt: Date.now(), updatedAt: Date.now() });
    submitted = true;
    await aggregate();
    toast('أُرسل الرصد إلى إدارة الشؤون التعليمية', 'ok');
    redraw();
  }

  async function aggregate() {
    const all = await store.query(`results/${entry.id}/scores`, []);
    const subs = all.filter(s => s.submitted);
    const avg = average(subs.map(s => s.computed));
    const session = getSession();
    const expected = session?.judges || [me.uid];
    const done = expected.every(u => subs.some(s => s.judgeUid === u));
    await store.updateDoc(`results/${entry.id}`, {
      final: avg, submittedCount: subs.length, expectedJudges: expected.length, judgeNames: session?.judgeNames || {},
      locked: done, status: done ? 'final' : 'partial', updatedAt: Date.now(),
    });
    if (done) await store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { status: 'done', doneAt: Date.now() });
  }

  let laidOut = false;
  function render() {
    if (!started()) { laidOut = false; drawStartGate(); return; }
    if (!laidOut) { laidOut = true; layout(); cur = Math.min(firstOpen(), FIN); if (cur === FIN && !allDone()) cur = 0; redraw(); }
  }

  (async () => {
    const prev = await store.getDoc(scorePath).catch(() => null);
    if (prev && prev.score && prev.score.v === 2) { score = prev.score; submitted = !!prev.submitted; }
    render();
  })();

  return {
    update(e) { live = e; if (!laidOut) render(); },
    destroy() { clearTimeout(saveT); },
  };
}
