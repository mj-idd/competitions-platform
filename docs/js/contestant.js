// شاشة المتسابق: رمز الجلسة ← البيانات ← بطاقات النماذج ← حالة الاستلام ← عرض القاعة
import { cstore as store } from './store.js';
import { cfg, pathOf, branchOf, usageKey, sectionName, pathFull, getSettings } from './data.js';
import { $, $$, h, esc, ar, toast, confirmBox, STAR, fmtClock, toggleFullscreen } from './ui.js';
import { onLeave } from './app.js';

const LS = 'cp-contestant';
const saveState = s => sessionStorage.setItem(LS, JSON.stringify(s));
const loadState = () => JSON.parse(sessionStorage.getItem(LS) || 'null');

export async function renderContestant(v) {
  await store.signInContestant();
  const st = loadState();
  if (st && st.entryId) return statusView(v, st);
  sessionView(v);
}

function sessionView(v) {
  v.innerHTML = `
    <div class="card" style="max-width:520px;margin:30px auto">
      <div class="card-h"><h2>شاشة المتسابق</h2></div>
      <p class="muted" style="margin-top:0">أدخل «رمز الجلسة» الظاهر في صفحة المحكّم.</p>
      <form id="f"><label class="f"><span>رمز الجلسة</span><input class="in code" name="code" inputmode="numeric" maxlength="6" pattern="[0-9٠-٩]{6}" required autocomplete="off" placeholder="••••••"></label>
      <div class="btn-row" style="margin-top:16px"><button class="btn primary lg" style="flex:1">متابعة</button></div></form>
    </div>`;
  $('#f', v).onsubmit = async e => {
    e.preventDefault();
    const code = e.target.code.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
    const s = await store.getDoc(`sessions/${code}`).catch(() => null);
    if (!s || s.status !== 'open') return toast('رمز الجلسة غير صحيح أو الجلسة مغلقة', 'err');
    dataView(v, { sid: code, session: s });
  };
}

function dataView(v, { sid, session }) {
  const C = cfg();
  v.innerHTML = `
    <div class="card" style="max-width:760px;margin:10px auto">
      <div class="card-h"><h2>بيانات المتسابق</h2><span class="sp"></span><span class="pill">${esc(session.competitionName || '')}</span><span class="pill">${esc(session.association)} — ${esc(sectionName(session.section))}</span></div>
      <form id="f" class="grid g2">
        <label class="f" style="grid-column:1/-1"><span>اسم المتسابق</span><input class="in" name="name" required minlength="5" placeholder="الاسم الرباعي"></label>
        <label class="f"><span>القسم</span><div class="seg" data-seg="section">${C.sections.map(s => `<button type="button" data-v="${s.id}" class="${s.id === session.section ? 'on' : ''}">${s.name}</button>`).join('')}</div></label>
        <label class="f"><span>الجمعية</span><select class="in" name="association">${C.associations.map(a => `<option ${a === session.association ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
        <label class="f"><span>الفرع</span><select class="in" name="branch">${C.branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select></label>
        <label class="f"><span>المسار داخل الفرع</span><select class="in" name="path"></select><div class="hint" data-label></div></label>
        <div class="btn-row" style="grid-column:1/-1;margin-top:6px"><button class="btn primary lg" style="flex:1">عرض النماذج</button><button type="button" class="btn lg" data-back>رجوع</button></div>
      </form>
    </div>`;
  const f = $('#f', v);
  let section = session.section;
  $$('[data-seg="section"] button', v).forEach(b => b.onclick = () => { section = b.dataset.v; $$('[data-seg="section"] button', v).forEach(x => x.classList.toggle('on', x === b)); });
  const fillPaths = () => {
    const b = branchOf(f.branch.value);
    f.path.innerHTML = b.paths.map(p => `<option value="${p.id}">${esc(b.paths.length > 1 ? p.name + ': ' + p.label : p.label)}</option>`).join('');
    f.path.parentElement.style.display = '';
    $('[data-label]', v).textContent = b.paths.length > 1 ? '' : 'لهذا الفرع مسار واحد.';
  };
  f.branch.onchange = fillPaths; fillPaths();
  $('[data-back]', v).onclick = () => sessionView(v);
  f.onsubmit = e => {
    e.preventDefault();
    const d = { name: f.name.value.trim().replace(/\s+/g, ' '), section, association: f.association.value, branch: f.branch.value, path: f.path.value };
    cardsView(v, { sid, session, d });
  };
}

function cardsView(v, { sid, session, d }) {
  const C = cfg();
  const key = usageKey(session.competitionId || 'king-salman', d.association, d.section, d.path);
  v.innerHTML = `
    <div class="card">
      <div class="card-h"><h2>اختر نموذجك</h2><span class="sub">${esc(d.name)} — ${esc(pathFull(d.path))}</span><span class="sp"></span><button class="btn sm ghost" data-back>تعديل البيانات</button></div>
      <p class="muted" style="margin-top:-6px">ثلاثون نموذجًا مرقّمًا، لا يُكشف محتواها. اضغط بطاقة واحدة لاختيارها.</p>
      <div class="forms-grid">${Array.from({ length: C.formsPerPath }, (_, i) => `
        <button class="fcard" data-n="${i + 1}" style="animation-delay:${i * 22}ms" aria-label="النموذج ${ar(i + 1)}">
          <div class="face">${STAR}<div class="n">${ar(i + 1)}</div><div class="l">النموذج</div></div>
          <div class="face back">${STAR}<div class="n">${ar(i + 1)}</div><div class="l">تم الاختيار</div></div>
        </button>`).join('')}</div>
    </div>`;
  $('[data-back]', v).onclick = () => dataView(v, { sid, session });
  let used = [];
  const un = store.listen(`usage/${key}`, u => {
    used = (u && u.cards) || [];
    $$('.fcard', v).forEach(b => { b.disabled = used.includes(+b.dataset.n); });
  });
  onLeave(un);
  $('.forms-grid', v).onclick = async e => {
    const b = e.target.closest('.fcard'); if (!b || b.disabled) return;
    const n = +b.dataset.n;
    const ok = await confirmBox({ title: `النموذج رقم ${ar(n)}`, body: 'هل تريد اعتماد هذا النموذج؟ لا يمكن تغييره بعد الاعتماد.', ok: 'اعتماد النموذج' });
    if (!ok) return;
    const entryId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    try {
      await store.transaction(async tx => {
        const u = await tx.get(`usage/${key}`);
        const cards = (u && u.cards) || [];
        if (cards.includes(n)) throw new Error('هذا النموذج اختاره متسابق آخر، اختر غيره');
        tx.set(`usage/${key}`, { cards: [...cards, n], competitionId: session.competitionId || 'king-salman', association: d.association, section: d.section, path: d.path, updatedAt: Date.now() });
        tx.set(`sessions/${sid}/entries/${entryId}`, { ...d, competitionId: session.competitionId || 'king-salman', competitionName: session.competitionName || '', card: n, uid: store.currentUid(), status: 'chosen', createdAt: Date.now(), sessionId: sid });
      });
    } catch (err) { return toast(err.message, 'err'); }
    un();
    b.classList.add('flip');
    const st = { sid, entryId, ...d, card: n, competitionName: session.competitionName || '' };
    saveState(st);
    setTimeout(() => statusView(v, st), 900);
  };
}

const STEPS = [['chosen', 'اختيار النموذج'], ['received', 'استلام المحكّم'], ['testing', 'الاختبار'], ['done', 'انتهى']];
const stepIndex = s => ({ chosen: 0, received: 1, testing: 2, done: 3 }[s] ?? 0);

async function statusView(v, st) {
  const settings = await getSettings().catch(() => null);
  v.innerHTML = `
    <div class="card" id="stcard" style="max-width:860px;margin:0 auto">
      <div class="card-h"><h2>${esc(st.name)}</h2><span class="sub">${esc(st.competitionName || '')} · ${esc(st.association)} — ${esc(pathFull(st.path))}</span><span class="sp"></span>
        <button class="btn sm" data-fs>عرض كامل للشاشة</button></div>
      <div class="status-steps">${STEPS.map(([k, t], i) => `<div class="step" data-k="${k}"><div class="dot">${ar(i + 1)}</div>${t}</div>`).join('')}</div>
      <div class="hall" data-hall></div>
      <div class="btn-row" style="justify-content:center"><button class="btn sm ghost" data-new>متسابق جديد</button></div>
    </div>`;
  $('[data-fs]', v).onclick = () => toggleFullscreen();
  $('[data-new]', v).onclick = async () => {
    if (!(await confirmBox({ title: 'متسابق جديد', body: 'سيُغلق عرض هذا المتسابق على هذا الجهاز، ويبقى محفوظًا عند المحكّم.', ok: 'متابعة' }))) return;
    sessionStorage.removeItem(LS); toggleFullscreen(false); renderContestant(v);
  };
  const hall = $('[data-hall]', v);
  let tick = null, entry = null;
  const draw = () => {
    if (!entry) return;
    const i = stepIndex(entry.status);
    $$('.step', v).forEach((el, j) => { el.classList.toggle('done', j < i || entry.status === 'done'); el.classList.toggle('now', j === i && entry.status !== 'done'); });
    if (entry.status === 'chosen') {
      hall.innerHTML = `<div class="muted">النموذج المختار</div><div class="big">${ar(st.card)}</div><p class="live" style="color:var(--warn)">بانتظار استلام المحكّم…</p>`;
    } else if (entry.status === 'received') {
      hall.innerHTML = `<div class="muted">النموذج المختار</div><div class="big">${ar(st.card)}</div><p class="live">استلم المحكّم اختيارك — استعدّ، بارك الله فيك</p>`;
    } else if (entry.status === 'testing') {
      const t = entry.timer || {};
      const Q = entry.Q || '';
      const dur = t.duration || settings?.timerSeconds || 300;
      const rem = t.running ? (t.remaining ?? dur) - (Date.now() - t.startedAt) / 1000 : (t.remaining ?? dur);
      const frac = Math.max(0, Math.min(1, rem / dur));
      const C = 2 * Math.PI * 46;
      hall.innerHTML = `<div class="name">السؤال ${ar(entry.currentQ || 1)} ${Q ? 'من ' + ar(Q) : ''}</div>
        <div class="ring"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="46"/><circle class="fg" cx="50" cy="50" r="46" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}" style="${rem < 30 ? 'stroke:var(--err)' : ''}"/></svg>
        <div class="inner"><span class="timer ${rem < 30 ? 'low' : ''}" style="font-size:clamp(44px,9vw,92px)">${fmtClock(rem)}</span></div></div>
        <p class="muted">${t.running ? 'الوقت يجري' : 'متوقف'}</p>`;
    } else if (entry.status === 'done') {
      hall.innerHTML = `<div class="big" style="font-size:clamp(36px,6vw,72px)">انتهى الاختبار</div><p class="name" style="font-weight:500">جزاك الله خيرًا، وبارك في حفظك</p>`;
    }
  };
  const un = store.listen(`sessions/${st.sid}/entries/${st.entryId}`, e => { entry = e; draw(); });
  tick = setInterval(() => entry && entry.status === 'testing' && entry.timer?.running && draw(), 500);
  onLeave(() => { un(); clearInterval(tick); });
}
