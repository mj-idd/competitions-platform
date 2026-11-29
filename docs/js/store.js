// طبقة البيانات الموحّدة: Firebase (Firestore + Authentication) أو الوضع التجريبي المحلي.
// الواجهة واحدة في الحالين، فلا يتغير شيء في بقية الكود.
import { firebaseConfig } from './firebase-config.js';

export const MODE = firebaseConfig ? 'firebase' : 'demo';
const EMAIL_DOMAIN = 'staff.competitions-platform.app';
export const codeToEmail = code => `${String(code).trim()}@${EMAIL_DOMAIN}`;
export const codeToPassword = code => `cp-${String(code).trim()}-ratl`;

export const DEMO_STAFF = [
  { code: '482915', name: 'المحكّم الأول (تجريبي)', role: 'judge', section: 'boys' },
  { code: '739264', name: 'المحكّم الثاني (تجريبي)', role: 'judge', section: 'boys' },
  { code: '158370', name: 'المحكّمة الأولى (تجريبي)', role: 'judge', section: 'girls' },
  { code: '615038', name: 'إدارة الشؤون التعليمية — بنين (تجريبي)', role: 'admin', section: 'boys' },
  { code: '927451', name: 'إدارة الشؤون التعليمية — بنات (تجريبي)', role: 'admin', section: 'girls' },
  { code: '304786', name: 'الإدارة العليا (تجريبي)', role: 'admin', section: 'all' },
];

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
function deepMerge(a, b) {
  const out = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = deepMerge(out[k], v);
    else out[k] = v;
  }
  return out;
}
const matchWheres = (d, wheres = []) => wheres.every(([f, op, v]) => {
  const x = f.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d);
  if (op === '==') return x === v;
  if (op === 'in') return v.includes(x);
  if (op === '!=') return x !== v;
  if (op === 'array-contains') return Array.isArray(x) && x.includes(v);
  return true;
});

// --------------------------------------------------------------------------- الوضع التجريبي
function demoBackend() {
  const P = 'cp-demo:';
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('cp-demo') : null;
  const docL = new Map(); // path -> Set(cb)
  const qL = new Set();   // {col, wheres, cb}
  const read = p => { try { const s = localStorage.getItem(P + p); return s ? JSON.parse(s) : null; } catch { return null; } };
  const list = col => {
    const out = [];
    const depth = col.split('/').length + 1;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith(P + col + '/')) continue;
      const p = k.slice(P.length);
      if (p.split('/').length !== depth) continue;
      out.push({ id: p.split('/').pop(), ...read(p) });
    }
    return out;
  };
  const notify = (path) => {
    (docL.get(path) || []).forEach(cb => cb(clone(read(path))));
    const col = path.split('/').slice(0, -1).join('/');
    qL.forEach(q => { if (q.col === col) q.cb(list(col).filter(d => matchWheres(d, q.wheres))); });
  };
  const write = (p, d) => { if (d == null) localStorage.removeItem(P + p); else localStorage.setItem(P + p, JSON.stringify(d)); notify(p); bc && bc.postMessage(p); };
  bc && (bc.onmessage = e => notify(e.data));
  window.addEventListener('storage', e => { if (e.key && e.key.startsWith(P)) notify(e.key.slice(P.length)); });

  // تهيئة حسابات التجربة
  if (!read('meta/setup')) {
    DEMO_STAFF.forEach(s => write(`staff/demo-${s.code}`, { name: s.name, role: s.role, section: s.section, code: s.code }));
    write('meta/setup', { at: Date.now() });
  }
  let me = JSON.parse(sessionStorage.getItem('cp-demo-me') || 'null');

  const api = {
    async getDoc(p) { return clone(read(p)); },
    async setDoc(p, d, opt = {}) { write(p, opt.merge ? deepMerge(read(p), d) : d); },
    async updateDoc(p, d) { const cur = read(p); if (!cur) throw new Error('غير موجود'); write(p, deepMerge(cur, d)); },
    async deleteDoc(p) { write(p, null); },
    async addDoc(col, d) { const id = uid(); write(`${col}/${id}`, d); return id; },
    async query(col, wheres) { return list(col).filter(d => matchWheres(d, wheres)); },
    listen(p, cb) { if (!docL.has(p)) docL.set(p, new Set()); docL.get(p).add(cb); cb(clone(read(p))); return () => docL.get(p).delete(cb); },
    listenQuery(col, wheres, cb) { const q = { col, wheres, cb }; qL.add(q); cb(list(col).filter(d => matchWheres(d, wheres))); return () => qL.delete(q); },
    async transaction(fn) {
      const pending = [];
      const tx = { get: async p => clone(read(p)), set: (p, d, o = {}) => pending.push(() => write(p, o.merge ? deepMerge(read(p), d) : d)), update: (p, d) => pending.push(() => write(p, deepMerge(read(p), d))) };
      const r = await fn(tx); pending.forEach(f => f()); return r;
    },
    async signInStaff(code) {
      const s = list('staff').find(x => x.code === String(code).trim());
      if (!s) throw new Error('الرمز غير صحيح');
      me = { uid: s.id, name: s.name, role: s.role, section: s.section };
      sessionStorage.setItem('cp-demo-me', JSON.stringify(me));
      return me;
    },
    async signInContestant() { if (!me) { me = { uid: 'c-' + uid(), role: 'contestant' }; sessionStorage.setItem('cp-demo-me', JSON.stringify(me)); } return me; },
    async signOut() { me = null; sessionStorage.removeItem('cp-demo-me'); },
    async currentStaff() { return me && me.role !== 'contestant' ? me : null; },
    currentUid() { return me && me.uid; },
    async createStaff({ code, name, role, section }) {
      if (list('staff').some(x => x.code === code)) throw new Error('الرمز مستخدم');
      await api.setDoc(`staff/demo-${code}`, { code, name, role, section });
    },
    async removeStaff(id) { write(`staff/${id}`, null); },
    async resetDemo() { Object.keys(localStorage).filter(k => k.startsWith(P)).forEach(k => localStorage.removeItem(k)); sessionStorage.clear(); },
  };
  return api;
}

// --------------------------------------------------------------------------- Firebase
async function firebaseBackend() {
  const V = '10.12.2';
  const [{ initializeApp, deleteApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  // جلسة الدخول خاصة بكل تبويب: يمكن فتح المحكّم والمتسابق على الجهاز نفسه دون تداخل
  const auth = A.initializeAuth(app, { persistence: [A.browserSessionPersistence, A.inMemoryPersistence] });
  const db = F.getFirestore(app);
  await new Promise(r => { const u = A.onAuthStateChanged(auth, () => { u(); r(); }); });
  const ref = p => F.doc(db, p);
  const qref = (col, wheres = []) => F.query(F.collection(db, col), ...wheres.map(([f, op, v]) => F.where(f, op, v)));
  let profile = null;
  async function loadProfile() {
    const u = auth.currentUser;
    if (!u) return (profile = null);
    if (u.isAnonymous) return (profile = { uid: u.uid, role: 'contestant' });
    const s = await F.getDoc(ref(`staff/${u.uid}`));
    return (profile = s.exists() ? { uid: u.uid, ...s.data() } : null);
  }
  await loadProfile();

  const api = {
    async getDoc(p) { const s = await F.getDoc(ref(p)); return s.exists() ? s.data() : null; },
    async setDoc(p, d, opt = {}) { await F.setDoc(ref(p), d, opt.merge ? { merge: true } : {}); },
    async updateDoc(p, d) { await F.setDoc(ref(p), d, { merge: true }); },
    async deleteDoc(p) { await F.deleteDoc(ref(p)); },
    async addDoc(col, d) { const r = await F.addDoc(F.collection(db, col), d); return r.id; },
    async query(col, wheres) { const s = await F.getDocs(qref(col, wheres)); return s.docs.map(x => ({ id: x.id, ...x.data() })); },
    listen(p, cb) { return F.onSnapshot(ref(p), s => cb(s.exists() ? s.data() : null), e => console.error(p, e)); },
    listenQuery(col, wheres, cb) { return F.onSnapshot(qref(col, wheres), s => cb(s.docs.map(x => ({ id: x.id, ...x.data() }))), e => console.error(col, e)); },
    async transaction(fn) {
      return F.runTransaction(db, async t => fn({
        get: async p => { const s = await t.get(ref(p)); return s.exists() ? s.data() : null; },
        set: (p, d, o = {}) => t.set(ref(p), d, o.merge ? { merge: true } : {}),
        update: (p, d) => t.set(ref(p), d, { merge: true }),
      }));
    },
    async signInStaff(code) {
      try { await A.signInWithEmailAndPassword(auth, codeToEmail(code), codeToPassword(code)); }
      catch { throw new Error('الرمز غير صحيح'); }
      const p = await loadProfile();
      if (!p) { await A.signOut(auth); throw new Error('هذا الحساب غير مسجّل في المنصة'); }
      return p;
    },
    async signInContestant() {
      if (!auth.currentUser || !auth.currentUser.isAnonymous) { if (auth.currentUser) await A.signOut(auth); await A.signInAnonymously(auth); }
      return loadProfile();
    },
    async signOut() { await A.signOut(auth); profile = null; },
    async currentStaff() { return profile && profile.role !== 'contestant' ? profile : null; },
    currentUid() { return auth.currentUser && auth.currentUser.uid; },
    // إنشاء حساب محكّم/مشرف دون إخراج المشرف الحالي: تطبيق ثانوي مؤقت
    async createStaff({ code, name, role, section }) {
      const sec = initializeApp(firebaseConfig, 'secondary-' + Date.now());
      try {
        const sa = A.initializeAuth(sec, { persistence: A.inMemoryPersistence });
        const cred = await A.createUserWithEmailAndPassword(sa, codeToEmail(code), codeToPassword(code));
        await F.setDoc(ref(`staff/${cred.user.uid}`), { code, name, role, section });
        await A.signOut(sa);
      } catch (e) {
        if (String(e.code).includes('email-already-in-use')) throw new Error('الرمز مستخدم من قبل');
        throw e;
      } finally { await deleteApp(sec); }
    },
    async removeStaff(id) { await F.deleteDoc(ref(`staff/${id}`)); },
    // التهيئة الأولى: إنشاء حساب الإدارة العليا
    async bootstrap({ code, name }) {
      let cred;
      try { cred = await A.createUserWithEmailAndPassword(auth, codeToEmail(code), codeToPassword(code)); }
      catch (e) { if (String(e.code).includes('email-already-in-use')) cred = await A.signInWithEmailAndPassword(auth, codeToEmail(code), codeToPassword(code)); else throw e; }
      const b = F.writeBatch(db);
      b.set(ref(`staff/${cred.user.uid}`), { code, name, role: 'admin', section: 'all' });
      b.set(ref('meta/setup'), { at: Date.now(), by: cred.user.uid });
      await b.commit();
      return loadProfile();
    },
    async resetDemo() {},
  };
  return api;
}

export let store = null;
export async function initStore() { store = MODE === 'firebase' ? await firebaseBackend() : demoBackend(); return store; }
