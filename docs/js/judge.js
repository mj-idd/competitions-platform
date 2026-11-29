// صفحة المحكّم: الدخول بالرمز ← الجلسات ← استلام اختيار المتسابق لحظيًّا ← الأسئلة والمصحف والرصد ← الإرسال النهائي
import { store, MODE } from './store.js';
import { cfg, getSettings, getForms, pathOf, pathFull, sectionName, usageKey } from './data.js';
import { $, $$, h, esc, ar, fmt, toast, confirmBox, levelPill, fmtClock, toggleFullscreen, randomCode, shuffle, timeAr } from './ui.js';
import { mountMushaf, renderOpening, prefetch } from './mushaf.js';
import { emptyScore, compute, average } from './scoring.js';
import { onLeave } from './app.js';

export function loginView(v, { title, roles, onOk }) {
  v.innerHTML = `
    <div class="card" style="max-width:460px;margin:30px auto">
      <div class="card-h"><h2>${esc(title)}</h2></div>
      <form id="f"><label class="f"><span>رمز الدخول</span><input class="in code" name="code" inputmode="numeric" maxlength="12" required autocomplete="one-time-code" placeholder="••••••"></label>
      <div class="btn-row" style="margin-top:16px"><button class="btn primary lg" style="flex:1">دخول</button></div></form>
      ${MODE === 'demo' ? '<p class="hint">الوضع التجريبي: رموز الدخول في الصفحة الرئيسة.</p>' : ''}
    </div>`;
  $('#f', v).onsubmit = async e => {
    e.preventDefault();
    const code = e.target.code.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
    try {
      const me = await store.signInStaff(code);
      if (!roles.includes(me.role)) { await store.signOut(); throw new Error('هذا الرمز لا يملك صلاحية هذه الصفحة'); }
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

function homeView(v, me) {
  const C = cfg();
  const defSec = me.section === 'all' ? 'boys' : me.section;
  v.innerHTML = `
    <div class="card-h"><h2>مرحبًا، ${esc(me.name)}</h2><span class="sp"></span><button class="btn sm ghost" data-out>تسجيل الخروج</button></div>
    <div class="grid g2">
      <div class="card">
        <div class="card-h"><h2>جلسة جديدة</h2><span class="sub">جلسة لكل جمعية في قاعة الاختبار</span></div>
        <form id="nf" class="grid" style="gap:12px">
          <label class="f"><span>الجمعية</span><select class="in" name="association">${C.associations.map(a => `<option>${esc(a)}</option>`).join('')}</select></label>
          <label class="f"><span>القسم</span><select class="in" name="section" ${me.section !== 'all' ? 'disabled' : ''}>${C.sections.map(s => `<option value="${s.id}" ${s.id === defSec ? 'selected' : ''}>${s.name}</option>`).join('')}</select></label>
          <button class="btn primary">فتح الجلسة</button>
        </form>
      </div>
      <div class="card">
        <div class="card-h"><h2>الانضمام إلى جلسة</h2><span class="sub">للمحكّم الثاني والثالث</span></div>
        <form id="jf"><label class="f"><span>رمز الجلسة</span><input class="in code" name="code" inputmode="numeric" maxlength="6" required placeholder="••••••"></label>
        <button class="btn" style="margin-top:12px;width:100%">انضمام</button></form>
      </div>
    </div>
    <div class="card"><div class="card-h"><h2>جلساتي المفتوحة</h2></div><div data-list class="grid" style="gap:10px"><div class="muted">لا توجد جلسات.</div></div></div>`;
  $('[data-out]', v).onclick = async () => { await store.signOut(); renderJudge(v, []); };
  $('#nf', v).onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    let code; do { code = randomCode(6); } while (await store.getDoc(`sessions/${code}`).catch(() => null));
    await store.setDoc(`sessions/${code}`, {
      code, association: f.association.value, section: me.section === 'all' ? f.section.value : me.section,
      status: 'open', judges: [me.uid], judgeNames: { [me.uid]: me.name }, createdBy: me.uid, createdAt: Date.now(),
    });
    location.hash = `#/judge/s/${code}`;
  };
  $('#jf', v).onsubmit = async e => {
    e.preventDefault();
    const code = e.target.code.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
    const s = await store.getDoc(`sessions/${code}`).catch(() => null);
    if (!s || s.status !== 'open') return toast('الجلسة غير موجودة أو مغلقة', 'err');
    if (me.section !== 'all' && s.section !== me.section) return toast('هذه الجلسة لقسم آخر', 'err');
    if (!s.judges.includes(me.uid)) await store.updateDoc(`sessions/${code}`, { judges: [...s.judges, me.uid], judgeNames: { [me.uid]: me.name } });
    location.hash = `#/judge/s/${code}`;
  };
  const un = store.listenQuery('sessions', [['judges', 'array-contains', me.uid]], all => {
    const list = all.filter(s => s.status === 'open');
    const el = $('[data-list]', v);
    if (!list.length) { el.innerHTML = '<div class="muted">لا توجد جلسات.</div>'; return; }
    el.innerHTML = list.sort((a, b) => b.createdAt - a.createdAt).map(s => `
      <a class="drow" href="#/judge/s/${s.id}" style="text-decoration:none;color:inherit">
        <div class="t"><b>${esc(s.association)} — ${esc(sectionName(s.section))}</b><small>رمز الجلسة ${ar(s.id)} · ${timeAr(s.createdAt)} · ${ar(s.judges.length)} محكّم</small></div>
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
        <div><div class="muted" style="font-size:13px">رمز الجلسة — يُدخَل في شاشة المتسابق</div><div class="num" style="font-size:34px;letter-spacing:.12em;color:var(--bronze-deep)" data-code>${ar(sid)}</div></div>
        <div style="border-inline-start:1px solid var(--line);padding-inline-start:14px"><b data-assoc></b><div class="muted" data-judges style="font-size:13px"></div></div>
        <span class="sp"></span><span class="live">متصل لحظيًّا</span>
        <button class="btn sm" data-fs>عرض كامل للشاشة</button>
        <a class="btn sm ghost" href="#/judge">جلساتي</a>
        <button class="btn sm danger" data-close>إغلاق الجلسة</button>
      </div>
    </div>
    <div data-body style="margin-top:18px"></div>
    <div class="card" data-hist-card><div class="card-h"><h2>متسابقو الجلسة</h2></div><div data-hist class="muted">لا أحد بعد.</div></div>`;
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
    if (!s.judges.includes(me.uid)) { store.updateDoc(`sessions/${sid}`, { judges: [...s.judges, me.uid], judgeNames: { [me.uid]: me.name } }); }
    $('[data-assoc]', v).textContent = `${s.association} — ${sectionName(s.section)}`;
    $('[data-judges]', v).textContent = 'المحكّمون: ' + Object.values(s.judgeNames || {}).join('، ');
  });
  const un2 = store.listenQuery(`sessions/${sid}/entries`, [], list => {
    entries = list.sort((a, b) => a.createdAt - b.createdAt);
    $('[data-hist]', v).innerHTML = entries.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>المتسابق</th><th>المسار</th><th>النموذج</th><th>الحالة</th></tr></thead><tbody>${entries.map((e, i) => `<tr><td>${ar(i + 1)}</td><td>${esc(e.name)}</td><td>${esc(pathFull(e.path))}</td><td class="num">${ar(e.card)}</td><td>${statusPill(e.status)}</td></tr>`).join('')}</tbody></table></div>` : 'لا أحد بعد.';
    const active = [...entries].reverse().find(e => e.status !== 'done') || null;
    // استلام أي اختيار جديد فورًا
    entries.filter(e => e.status === 'chosen').forEach(e => receive(e));
    if (!active) { if (activeId !== null || !body.innerHTML) { activeId = null; ctx = null; waiting(); } return; }
    if (active.id !== activeId) { activeId = active.id; openEntry(active); }
    else if (ctx) ctx.update(active);
  });
  onLeave(() => { un1(); un2(); ctx && ctx.destroy(); });

  function waiting() {
    body.innerHTML = `<div class="card center" style="padding:50px 20px">
      <div class="ornament" style="max-width:320px;margin:0 auto 10px"><svg width="34" height="34" viewBox="0 0 100 100" fill="currentColor"><path d="M50 6l12.7 30.6L94 50 62.7 62.7 50 94 37.3 62.7 6 50l31.3-13.4z"/></svg></div>
      <h2 style="color:var(--bronze-deep)">بانتظار اختيار المتسابق</h2>
      <p class="muted">يظهر هنا المتسابق ونموذجه وأسئلته فور اختياره من شاشته.</p><span class="live">الربط اللحظي يعمل</span></div>`;
  }

  async function receive(e) {
    try {
      await store.transaction(async tx => {
        const cur = await tx.get(`sessions/${sid}/entries/${e.id}`);
        if (!cur || cur.status !== 'chosen') return;
        const key = usageKey(cur.association, cur.section, cur.path);
        let priv = await tx.get(`usagePrivate/${key}`);
        if (!priv || !priv.map) { priv = { map: shuffle(Array.from({ length: cfg().formsPerPath }, (_, i) => i + 1)) }; tx.set(`usagePrivate/${key}`, priv); }
        const formNumber = priv.map[cur.card - 1];
        const Q = settings.questions[pathOf(cur.path).branch.id];
        tx.set(`results/${e.id}`, {
          entryId: e.id, sessionId: sid, name: cur.name, section: cur.section, association: cur.association,
          branch: pathOf(cur.path).branch.id, path: cur.path, card: cur.card, formNumber, Q,
          createdAt: Date.now(), locked: false, status: 'testing', judgeNames: session?.judgeNames || {},
        });
        tx.update(`sessions/${sid}/entries/${e.id}`, { status: 'received', receivedAt: Date.now(), Q, receivedBy: me.name });
      });
    } catch (err) { console.warn(err); }
  }

  async function openEntry(entry) {
    ctx && ctx.destroy();
    body.innerHTML = '<div class="card center muted" style="padding:40px">جارٍ تحميل النموذج…</div>';
    let res = await store.getDoc(`results/${entry.id}`);
    for (let i = 0; !res && i < 20; i++) { await new Promise(r => setTimeout(r, 300)); res = await store.getDoc(`results/${entry.id}`); }
    if (!res) { body.innerHTML = '<div class="card notice">تعذّر استلام النموذج.</div>'; return; }
    let formsDoc;
    try { formsDoc = await getForms(entry.path); } catch (err) { body.innerHTML = `<div class="card notice">${esc(err.message)}</div>`; return; }
    const form = formsDoc.forms[res.formNumber - 1];
    const Q = Math.min(res.Q || form.questions.length, form.questions.length);
    const questions = form.questions.slice(0, Q);
    prefetch(questions.flatMap(q => [q.start.page, q.end.page]));
    ctx = entryView(body, { me, sid, entry, res, form, questions, Q, settings, getSession: () => session });
  }
}

function statusPill(s) {
  return { chosen: '<span class="pill warn">اختار نموذجه</span>', received: '<span class="pill">استُلم</span>', testing: '<span class="pill">يُختبر</span>', done: '<span class="pill ok">انتهى</span>' }[s] || s;
}

// ---------------------------------------------------------------------------- واجهة الاختبار والرصد
function entryView(host, { me, sid, entry, res, form, questions, Q, settings, getSession }) {
  const S = settings.scoring;
  const scorePath = `results/${entry.id}/scores/${me.uid}`;
  let score = emptyScore(Q, S), submitted = false, cur = 0, timerTick = null, saveT = null;
  let live = entry;
  host.innerHTML = `
    <div class="card" style="padding:18px 20px">
      <div class="qhead">
        <div><div class="muted" style="font-size:13px">المتسابق</div><h2 style="font-size:28px;color:var(--bronze-deep)">${esc(entry.name)}</h2>
          <div class="muted">${esc(entry.association)} · ${esc(sectionName(entry.section))} · ${esc(pathFull(entry.path))}</div></div>
        <span class="sp"></span>
        <div class="center"><div class="muted" style="font-size:13px">النموذج</div><div class="num" style="font-size:40px;color:var(--gold);line-height:1">${ar(res.formNumber)}</div><div class="muted" style="font-size:12px">البطاقة ${ar(entry.card)}</div></div>
      </div>
      <div class="btn-row" style="margin-top:14px" data-startrow></div>
    </div>
    <div class="judge-layout" style="margin-top:18px">
      <div>
        <div class="card" style="padding:16px 18px">
          <div class="qtabs" data-tabs></div>
          <div data-q style="margin-top:14px"></div>
        </div>
        <div data-mushaf style="margin-top:18px"></div>
      </div>
      <div style="position:sticky;top:96px">
        <div class="card" style="padding:16px 18px" data-side></div>
      </div>
    </div>`;
  const tabs = $('[data-tabs]', host), qEl = $('[data-q]', host), side = $('[data-side]', host), startRow = $('[data-startrow]', host);

  const drawTabs = () => {
    tabs.innerHTML = questions.map((q, i) => `<button class="qtab ${i === cur ? 'on' : ''} ${score.q[i] && (score.q[i].hifz.q + score.q[i].hifz.f + score.q[i].tajweed.q + score.q[i].tajweed.f > 0 || score.q[i].touched) ? 'scored' : ''}" data-i="${i}">السؤال <span class="num">${ar(i + 1)}</span></button>`).join('')
      + `<button class="qtab ${cur === Q ? 'on' : ''}" data-i="${Q}">التلاوة والترتيل</button>`;
  };
  tabs.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; cur = +b.dataset.i; drawAll(); };

  function drawQuestion() {
    if (cur === Q) {
      qEl.innerHTML = `<h3 style="font-size:20px;color:var(--bronze-deep)">${esc(S.tilawa.name)} (${ar(S.tilawa.max)})</h3><p class="muted">تُقدَّر على مجموع تلاوة المتسابق في الأسئلة كلها. يرصد المحكّم علامة ربع الدرجة أو علامة الدرجة في كل معيار.</p>`;
      $('[data-mushaf]', host).innerHTML = '';
      return;
    }
    const q = questions[cur];
    qEl.innerHTML = `
      <div class="qhead"><h3 style="font-size:22px;color:var(--bronze-deep)">السؤال ${ar(cur + 1)}</h3>${levelPill(q.difficulty)}<span class="pill">${esc(q.position)}</span><span class="sp"></span></div>
      <div class="opening" data-open style="font-size:34px;line-height:1.9;text-align:center"></div>
      <div class="qref">
        <div><span class="muted">البداية</span><b>${esc(q.start.surahName)} : ${ar(q.start.ayah)}</b>الصفحة ${ar(q.start.page)} — السطر ${ar(q.start.line)}</div>
        <div><span class="muted">النهاية</span><b>${esc(q.end.surahName)} : ${ar(q.end.ayah)}</b>الصفحة ${ar(q.end.page)} — السطر ${ar(q.end.line)}</div>
        <div><span class="muted">مقدار القراءة</span><b>${ar(q.textLines)} سطرًا</b>إلى تمام الآية</div>
      </div>`;
    renderOpening($('[data-open]', qEl), q.start, 9);
    mountMushaf($('[data-mushaf]', host), q);
  }

  const stepper = (k, label, sub) => `<div class="drow"><div class="t"><b>${label}</b><small>${sub}</small></div>
    <div class="stepper" data-k="${k}"><button type="button" data-d="1" aria-label="زيادة">+</button><output>٠</output><button type="button" data-d="-1" aria-label="إنقاص">−</button></div></div>`;

  function drawSide() {
    const c = compute(score, S, Q);
    const lockedMsg = submitted ? '<div class="notice info" style="margin-bottom:12px">تم الإرسال النهائي، والدرجة مقفلة. لا تُعدَّل إلا بصلاحية الإدارة.</div>' : '';
    let inner = '';
    if (cur < Q) {
      const qs = score.q[cur];
      inner = `
        <div class="card-h" style="margin-bottom:10px"><h2 style="font-size:19px">رصد السؤال ${ar(cur + 1)}</h2><span class="sp"></span>${timerHtml()}</div>
        <div class="seg" data-status style="margin-bottom:12px;width:100%">${S.questionStatus.map(s => `<button type="button" data-v="${s.id}" class="${qs.status === s.id ? 'on' : ''}" style="flex:1">${s.name}</button>`).join('')}</div>
        <div class="deduct">
          <div class="muted" style="font-size:13px;font-weight:700">الحفظ — من ${fmt(c.perQ[cur].hifzMax)}</div>
          ${stepper('hifz.q', 'علامة ربع الدرجة', 'خصم ' + fmt(S.markValues.quarter) + ' لكل علامة')}
          ${stepper('hifz.f', 'علامة الدرجة', 'خصم ' + fmt(S.markValues.full) + ' لكل علامة')}
          <div class="muted" style="font-size:13px;font-weight:700;margin-top:6px">تطبيق أحكام التجويد — من ${fmt(c.perQ[cur].tajweedMax)}</div>
          ${stepper('tajweed.q', 'علامة ربع الدرجة', 'خصم ' + fmt(S.markValues.quarter) + ' لكل علامة')}
          ${stepper('tajweed.f', 'علامة الدرجة', 'خصم ' + fmt(S.markValues.full) + ' لكل علامة')}
        </div>
        <div class="btn-row" style="margin-top:10px;justify-content:space-between"><span class="muted">درجة السؤال: الحفظ <b class="num">${fmt(c.perQ[cur].hifz)}</b> · التجويد <b class="num">${fmt(c.perQ[cur].tajweed)}</b></span></div>`;
    } else {
      inner = `<div class="card-h" style="margin-bottom:10px"><h2 style="font-size:19px">${esc(S.tilawa.name)}</h2><span class="sp"></span><span class="pill">${fmt(c.parts.tilawa)} من ${ar(S.tilawa.max)}</span></div>
        <div class="deduct">${S.tilawa.criteria.map(cr => `<div class="drow" style="grid-template-columns:1fr auto auto"><div class="t"><b>${cr.name}</b><small>خصم ${fmt(c.tilawaCrit[cr.id] || 0)}</small></div>
          <div class="stepper" data-k="t.${cr.id}.q" title="ربع درجة"><button type="button" data-d="1">+</button><output>٠</output><button type="button" data-d="-1">−</button></div>
          <div class="stepper" data-k="t.${cr.id}.f" title="درجة"><button type="button" data-d="1">+</button><output>٠</output><button type="button" data-d="-1">−</button></div></div>`).join('')}
          <div class="hint">العمود الأول: علامة ربع الدرجة — العمود الثاني: علامة الدرجة.</div></div>
        <label class="f" style="margin-top:12px"><span>الملحوظات</span><textarea class="in" rows="3" data-notes placeholder="${esc(S.notesLabel)}">${esc(score.notes || '')}</textarea></label>`;
    }
    side.innerHTML = `${lockedMsg}${inner}
      <div class="ornament" style="margin:16px 0 10px">المجموع</div>
      <div class="grid g3" style="gap:8px;text-align:center;font-size:13px">
        <div><div class="muted">الحفظ</div><b class="num" style="font-size:20px">${fmt(c.parts.hifz)}</b><div class="muted">من ${ar(S.perQuestion[0].max)}</div></div>
        <div><div class="muted">التجويد</div><b class="num" style="font-size:20px">${fmt(c.parts.tajweed)}</b><div class="muted">من ${ar(S.perQuestion[1].max)}</div></div>
        <div><div class="muted">التلاوة</div><b class="num" style="font-size:20px">${fmt(c.parts.tilawa)}</b><div class="muted">من ${ar(S.tilawa.max)}</div></div>
      </div>
      <div class="score-box" style="margin-top:10px"><span class="num">${fmt(c.total)}</span><small>من ${ar(S.total)}</small></div>
      <button class="btn primary lg" style="width:100%;margin-top:14px" data-submit ${submitted ? 'disabled' : ''}>${submitted ? 'أُرسل الرصد' : 'إرسال نهائي'}</button>
      <div class="muted center" style="font-size:12px;margin-top:6px" data-saved></div>`;
    // قيم العدّادات
    $$('.stepper', side).forEach(st => {
      const k = st.dataset.k.split('.');
      let val = k[0] === 't' ? score.tilawa[k[1]][k[2]] : score.q[cur][k[0]][k[1]];
      st.querySelector('output').textContent = ar(val || 0);
      st.style.opacity = submitted ? .5 : 1;
    });
    if (submitted) $$('button, textarea', side).forEach(b => { if (!b.closest('[data-timer]')) b.disabled = true; });
    bindSide();
  }

  function bindSide() {
    $$('.stepper', side).forEach(st => st.onclick = e => {
      const d = +e.target.dataset.d; if (!d || submitted) return;
      const k = st.dataset.k.split('.');
      const obj = k[0] === 't' ? score.tilawa[k[1]] : score.q[cur][k[0]];
      const f = k[0] === 't' ? k[2] : k[1];
      obj[f] = Math.max(0, (obj[f] || 0) + d);
      if (k[0] !== 't') score.q[cur].touched = true;
      changed();
    });
    $$('[data-status] button', side).forEach(b => b.onclick = () => { if (submitted) return; score.q[cur].status = b.dataset.v; score.q[cur].touched = true; changed(); });
    const n = $('[data-notes]', side); if (n) n.oninput = () => { score.notes = n.value; save(); };
    $('[data-submit]', side).onclick = submit;
    bindTimer();
  }

  function changed() { drawSide(); drawTabs(); save(); }
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(async () => {
      try {
        await store.setDoc(scorePath, { judgeUid: me.uid, judgeName: me.name, score, computed: compute(score, S, Q), submitted: false, updatedAt: Date.now() });
        const el = $('[data-saved]', side); if (el) el.textContent = 'حُفظ تلقائيًّا ' + timeAr(Date.now());
      } catch (e) { toast('تعذّر الحفظ: ' + e.message, 'err'); }
    }, 500);
  }

  async function submit() {
    const c = compute(score, S, Q);
    const untouched = questions.filter((_, i) => !score.q[i].touched).length;
    const ok = await confirmBox({
      title: 'الإرسال النهائي',
      body: `الدرجة النهائية: <b class="num" style="font-size:22px">${fmt(c.total)}</b> من ${ar(S.total)}<br>الحفظ ${fmt(c.parts.hifz)} · التجويد ${fmt(c.parts.tajweed)} · التلاوة ${fmt(c.parts.tilawa)}
        ${untouched ? `<div class="notice" style="margin-top:10px">لم تُرصد أي علامة في ${ar(untouched)} من الأسئلة؛ ستُحسب كاملة الدرجة.</div>` : ''}
        <p>بعد الإرسال تُقفل الدرجة ولا تُعدَّل إلا بصلاحية الإدارة.</p>`,
      ok: 'إرسال نهائي',
    });
    if (!ok) return;
    clearTimeout(saveT);
    await store.setDoc(scorePath, { judgeUid: me.uid, judgeName: me.name, score, computed: c, submitted: true, submittedAt: Date.now(), updatedAt: Date.now() });
    submitted = true;
    await aggregate();
    toast('أُرسل الرصد إلى إدارة الشؤون التعليمية', 'ok');
    drawSide();
  }

  async function aggregate() {
    const all = await store.query(`results/${entry.id}/scores`, []);
    const subs = all.filter(s => s.submitted);
    const avg = average(subs.map(s => s.computed));
    const session = getSession();
    const expected = (session?.judges || [me.uid]);
    const done = expected.every(u => subs.some(s => s.judgeUid === u));
    await store.updateDoc(`results/${entry.id}`, {
      final: avg, submittedCount: subs.length, expectedJudges: expected.length, judgeNames: session?.judgeNames || {},
      locked: done, status: done ? 'final' : 'partial', updatedAt: Date.now(),
    });
    if (done) await store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { status: 'done', doneAt: Date.now() });
  }

  // ----- المؤقّت (يُعرض لحظيًّا على شاشة المتسابق)
  const T = () => live.timer || { duration: settings.timerSeconds, remaining: settings.timerSeconds, running: false };
  const remaining = () => { const t = T(); return t.running ? t.remaining - (Date.now() - t.startedAt) / 1000 : t.remaining; };
  function timerHtml() {
    const r = remaining(); const t = T();
    const mine = (live.currentQ || 1) === cur + 1;
    return `<div data-timer class="btn-row" style="gap:6px">
      <span class="timer num ${r < 30 && mine ? 'low' : ''}" style="font-size:24px">${mine ? fmtClock(r) : fmtClock(settings.timerSeconds)}</span>
      <button class="btn sm" data-t="${mine && t.running ? 'pause' : 'start'}">${mine && t.running ? 'إيقاف' : 'تشغيل'}</button>
      <button class="btn sm ghost" data-t="reset" title="إعادة المؤقّت">↺</button></div>`;
  }
  function bindTimer() {
    $$('[data-t]', side).forEach(b => b.onclick = async () => {
      const a = b.dataset.t; const t = T(); const mine = (live.currentQ || 1) === cur + 1;
      let nt;
      if (a === 'start') nt = { duration: settings.timerSeconds, remaining: mine ? remaining() : settings.timerSeconds, running: true, startedAt: Date.now() };
      if (a === 'pause') nt = { ...t, remaining: remaining(), running: false };
      if (a === 'reset') nt = { duration: settings.timerSeconds, remaining: settings.timerSeconds, running: false };
      await store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { status: 'testing', currentQ: cur + 1, timer: nt });
    });
  }
  timerTick = setInterval(() => { const el = $('[data-timer] .timer', side); if (el && T().running && (live.currentQ || 1) === cur + 1) { const r = remaining(); el.textContent = fmtClock(r); el.classList.toggle('low', r < 30); } }, 500);

  function drawStart() {
    startRow.innerHTML = (live.status === 'received' || live.status === 'chosen')
      ? `<button class="btn primary" data-go>بدء الاختبار</button><span class="muted">تظهر لدى المتسابق حالة «استلم المحكّم اختيارك».</span>`
      : `<span class="pill ok">الاختبار جارٍ</span><span class="muted">السؤال المعروض على شاشة المتسابق: ${ar(live.currentQ || 1)}</span>`;
    const g = $('[data-go]', startRow);
    if (g) g.onclick = () => store.updateDoc(`sessions/${sid}/entries/${entry.id}`, { status: 'testing', currentQ: 1, timer: { duration: settings.timerSeconds, remaining: settings.timerSeconds, running: false } });
  }
  function drawAll() { drawTabs(); drawQuestion(); drawSide(); }

  (async () => {
    const prev = await store.getDoc(scorePath);
    if (prev && prev.score) { score = prev.score; submitted = !!prev.submitted; }
    drawStart(); drawAll();
  })();

  return {
    update(e) { const qChanged = e.currentQ !== live.currentQ; live = e; drawStart(); if (cur < Q) { const tEl = $('[data-timer]', side); if (tEl) { tEl.outerHTML = timerHtml(); bindTimer(); } } },
    destroy() { clearInterval(timerTick); clearTimeout(saveT); },
  };
}
