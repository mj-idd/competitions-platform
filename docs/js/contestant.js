// شاشة المتسابق: رمز الجلسة ← اختيار الاسم المسجّل ← بطاقات النماذج ← حالة الاستلام ← عرض القاعة
import { cstore as store } from './store.js';
import { cfg, usageKey, sectionName, pathFull, canonPath } from './data.js';
import { $, $$, esc, ar, toast, confirmBox, STAR, toggleFullscreen } from './ui.js';
import { onLeave } from './app.js';

const LS = 'cp-contestant';

// صوت التنبيه: يُهيَّأ عند أول لمسة في الشاشة (المتصفحات لا تسمح بالصوت قبل تفاعل المستخدم)
let AC = null;
const unlockAudio = () => { try { AC ||= new (window.AudioContext || window.webkitAudioContext)(); if (AC.state !== 'running') AC.resume(); } catch { } };
document.addEventListener('pointerdown', unlockAudio, { capture: true });
function beep(t0, f = 880, d = 0.22) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = 'square'; o.frequency.value = f; o.connect(g); g.connect(AC.destination);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.35, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  o.start(t0); o.stop(t0 + d + 0.02);
}
// ثلاث ومضات حمراء مع ثلاث نغمات
function alertFx() {
  const el = document.createElement('div'); el.className = 'alert-flash'; el.innerHTML = '<span>تنبيه</span>';
  document.body.appendChild(el); setTimeout(() => el.remove(), 1900);
  try { unlockAudio(); const t = AC.currentTime + 0.02; [0, 0.6, 1.2].forEach(s => beep(t + s)); } catch { }
}
const saveState = s => sessionStorage.setItem(LS, JSON.stringify(s));
const loadState = () => JSON.parse(sessionStorage.getItem(LS) || 'null');

export async function renderContestant(v) {
  await store.signInContestant();
  const st = loadState();
  if (st && st.entryId) return statusView(v, st);
  resumeSession(v);
}

// الجلسة الأخيرة تبقى محفوظة على الجهاز، فلا يُطلب رمزها مع كل متسابق جديد
const LSS = 'cp-contestant-session';
async function resumeSession(v) {
  const sid = sessionStorage.getItem(LSS);
  if (sid) {
    v.innerHTML = '<div class="card center muted" style="max-width:520px;margin:30px auto">جارٍ فتح الجلسة…</div>';
    const s = await store.getDoc(`sessions/${sid}`).catch(() => null);
    if (s && s.status === 'open') return dataView(v, { sid, session: s });
    sessionStorage.removeItem(LSS);
  }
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
    sessionStorage.setItem(LSS, code);
    dataView(v, { sid: code, session: s });
  };
}

// يختار المتسابق اسمه من قائمة المسجّلين مسبقًا، مع اختيار الجمعية والقسم (بنين/بنات)
function dataView(v, { sid, session }) {
  const C = cfg();
  const comp = session.competitionId || 'king-salman';
  const f = { association: session.association || '', section: session.section || 'boys', q: '' };
  v.innerHTML = `
    <div class="card" style="max-width:900px;margin:10px auto">
      <div class="card-h"><h2>اختر اسمك</h2><span class="sp"></span><span class="pill">${esc(session.competitionName || '')}</span></div>
      <div class="filters" style="margin-bottom:12px">
        <select class="in" data-a><option value="">كل الجمعيات</option>${C.associations.map(a => `<option ${a === f.association ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
        <div class="seg" data-s>${C.sections.map(x => `<button type="button" data-v="${x.id}" class="${x.id === f.section ? 'on' : ''}">${esc(x.name)}</button>`).join('')}</div>
        <input class="in" data-q placeholder="ابحث باسمك…">
      </div>
      <div class="muted" data-n style="font-size:13.5px;margin-bottom:10px"></div>
      <div class="roster" data-list><div class="muted">جارٍ التحميل…</div></div>
      <div class="btn-row" style="margin-top:14px"><button type="button" class="btn ghost" data-back>تغيير الجلسة</button></div>
    </div>`;
  $('[data-back]', v).onclick = () => { sessionStorage.removeItem(LSS); un(); sessionView(v); };
  let list = [];
  const draw = () => {
    const q = f.q.trim();
    const l = list.filter(c => c.section === f.section && (!f.association || c.association === f.association) && (!q || c.name.includes(q)));
    const left = l.filter(c => !c.entryId).length;
    $('[data-n]', v).textContent = l.length ? `${ar(l.length)} ${l.length > 2 && l.length < 11 ? 'متسابقين' : 'متسابقًا'}، لم يُختبر منهم ${ar(left)}` : '';
    $('[data-list]', v).innerHTML = l.map(c => `<button type="button" class="rcard" data-id="${esc(c.id)}" ${c.entryId ? 'disabled' : ''}>
        <b>${esc(c.name)}</b><small>${f.association ? '' : esc(c.association) + ' · '}${esc(pathFull(c.path))}</small>${c.entryId ? '<span class="pill ok">اختار نموذجه</span>' : ''}</button>`).join('')
      || '<div class="notice">لا توجد أسماء مسجّلة بهذا الاختيار. إن لم تجد اسمك فراجع المشرف.</div>';
  };
  $('[data-a]', v).onchange = e => { f.association = e.target.value; draw(); };
  $('[data-q]', v).oninput = e => { f.q = e.target.value; draw(); };
  $('[data-s]', v).onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; f.section = b.dataset.v; $$('[data-s] button', v).forEach(x => x.classList.toggle('on', x === b)); draw(); };
  const un = store.listenQuery('roster', [['competitionId', '==', comp]], l => {
    list = l.sort((a, b) => (a.entryId ? 1 : 0) - (b.entryId ? 1 : 0) || a.name.localeCompare(b.name, 'ar')); draw();
  });
  onLeave(un);
  $('[data-list]', v).onclick = async e => {
    const b = e.target.closest('[data-id]'); if (!b || b.disabled) return;
    const c = list.find(x => x.id === b.dataset.id);
    const ok = await confirmBox({ title: c.name, body: `${esc(c.association)} — ${esc(sectionName(c.section))}<br>${esc(pathFull(c.path))}<br>هل هذا اسمك؟`, ok: 'نعم، متابعة' });
    if (!ok) return;
    un();
    cardsView(v, { sid, session, d: { name: c.name, section: c.section, association: c.association, branch: c.branch, path: canonPath(c.path), contestantId: c.id } });
  };
}

function cardsView(v, { sid, session, d }) {
  const C = cfg();
  const key = usageKey(session.competitionId || 'king-salman', d.association, d.section, d.path);
  v.innerHTML = `
    <div class="card">
      <div class="card-h"><h2>اختر نموذجك</h2><span class="sub">${esc(d.name)} — ${esc(pathFull(d.path))}</span><span class="sp"></span><button class="btn sm ghost" data-back>تغيير الاسم</button></div>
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
        const ro = await tx.get(`roster/${d.contestantId}`);
        if (!ro) throw new Error('الاسم غير مسجّل؛ راجع المشرف');
        if (ro.entryId) throw new Error('سبق أن اختير نموذج لهذا الاسم');
        tx.update(`roster/${d.contestantId}`, { entryId, usedAt: Date.now() });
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
    if (!(await confirmBox({ title: 'متسابق جديد', body: 'سيُغلق عرض هذا المتسابق على هذا الجهاز، ويبقى محفوظًا عند المحكّم، وتظهر قائمة المتسابقين مباشرة.', ok: 'متابعة' }))) return;
    sessionStorage.removeItem(LS); sessionStorage.setItem(LSS, st.sid); toggleFullscreen(false); renderContestant(v);
  };
  const hall = $('[data-hall]', v);
  let entry = null;
  const draw = () => {
    if (!entry) return;
    const i = stepIndex(entry.status);
    $$('.step', v).forEach((el, j) => { el.classList.toggle('done', j < i || entry.status === 'done'); el.classList.toggle('now', j === i && entry.status !== 'done'); });
    if (entry.status === 'chosen') {
      hall.innerHTML = `<div class="muted">النموذج المختار</div><div class="big">${ar(st.card)}</div><p class="live" style="color:var(--warn)">بانتظار استلام المحكّم…</p>`;
    } else if (entry.status === 'received') {
      hall.innerHTML = `<div class="muted">النموذج المختار</div><div class="big">${ar(st.card)}</div><p class="live">استلم المحكّم اختيارك — استعدّ، بارك الله فيك</p>`;
    } else if (entry.status === 'testing') {
      const Q = entry.Q || 0; const n = entry.currentQ || 1;
      hall.innerHTML = Q && n > Q && entry.extraName
        ? `<div class="muted">الاختبار جارٍ</div><div class="big" style="font-size:clamp(40px,7vw,88px)">${esc(entry.extraName)}</div>`
        : `<div class="muted">الاختبار جارٍ</div><div class="big">السؤال ${ar(n)}</div>${Q ? `<p class="name" style="font-weight:500">من ${ar(Q)} ${Q > 2 && Q < 11 ? 'أسئلة' : 'سؤالًا'}${entry.extraName ? ' ثم ' + esc(entry.extraName) : ''}</p>` : ''}`;
    } else if (entry.status === 'done') {
      hall.innerHTML = `<div class="big" style="font-size:clamp(36px,6vw,72px)">انتهى الاختبار</div><p class="name" style="font-weight:500">جزاك الله خيرًا، وبارك في حفظك</p>`;
    }
  };
  let lastAlert = null;
  const un = store.listen(`sessions/${st.sid}/entries/${st.entryId}`, e => {
    const at = e?.alert?.at || 0;
    if (lastAlert !== null && at > lastAlert && Date.now() - at < 15000) alertFx();
    lastAlert = at; entry = e; draw();
  });
  if (!AC || AC.state !== 'running') {
    const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = 'تفعيل صوت التنبيه';
    b.onclick = () => { unlockAudio(); b.remove(); }; $('.card-h', v).appendChild(b);
  }
  onLeave(() => un());
}
