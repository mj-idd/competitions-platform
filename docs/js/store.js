// طبقة البيانات الموحّدة: Firebase (Firestore + Authentication) أو الوضع التجريبي المحلي.
// store  : لحسابات الإدارة والمحكّمين (يبقى الدخول محفوظًا على الجهاز)
// cstore : لشاشة المتسابق (دخول مستقل لكل تبويب، فلا يتداخل مع دخول المحكّم على الجهاز نفسه)
import { firebaseConfig } from './firebase-config.js';

export const MODE = firebaseConfig ? 'firebase' : 'demo';
const EMAIL_DOMAIN = 'staff.competitions-platform.app';
export const normUser = u => String(u || '').trim().replace(/\s+/g, '').toLowerCase();
// اسم المستخدم (عربي أو لاتيني) يُحوَّل إلى بريد داخلي لا يراه أحد
export function userToEmail(u) {
  const bytes = new TextEncoder().encode(normUser(u));
  return 'u' + [...bytes].map(b => b.toString(16).padStart(2, '0')).join('') + '@' + EMAIL_DOMAIN;
}

export const DEMO_STAFF = [
  { username: 'محكم1', password: '123456', name: 'المحكّم الأول (تجريبي)', title: 'محكّم', role: 'judge', section: 'boys', competitions: ['king-salman'] },
  { username: 'محكم2', password: '123456', name: 'المحكّم الثاني (تجريبي)', title: 'محكّم', role: 'judge', section: 'boys', competitions: ['king-salman'] },
  { username: 'بنين', password: '123456', name: 'مشرف البنين (تجريبي)', title: 'مشرف الشؤون التعليمية — بنين', role: 'admin', section: 'boys' },
  { username: 'بنات', password: '123456', name: 'مشرفة البنات (تجريبي)', title: 'مشرفة الشؤون التعليمية — بنات', role: 'admin', section: 'girls' },
  { username: 'مدير', password: '123456', name: 'الإدارة العليا (تجريبي)', title: 'الإدارة العليا', role: 'admin', section: 'all' },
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
const demoShared = (() => {
  let inst = null;
  return () => {
    if (inst) return inst;
    const P = 'cp-demo2:';
    const bc = 'BroadcastChannel' in window ? new BroadcastChannel('cp-demo2') : null;
    const docL = new Map(), qL = new Set();
    const read = p => { try { const s = localStorage.getItem(P + p); return s ? JSON.parse(s) : null; } catch { return null; } };
    const list = col => {
      const out = []; const depth = col.split('/').length + 1;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k.startsWith(P + col + '/')) continue;
        const p = k.slice(P.length);
        if (p.split('/').length !== depth) continue;
        out.push({ id: p.split('/').pop(), ...read(p) });
      }
      return out;
    };
    const notify = path => {
      (docL.get(path) || []).forEach(cb => cb(clone(read(path))));
      const col = path.split('/').slice(0, -1).join('/');
      qL.forEach(q => { if (q.col === col) q.cb(list(col).filter(d => matchWheres(d, q.wheres))); });
    };
    const write = (p, d) => { if (d == null) localStorage.removeItem(P + p); else localStorage.setItem(P + p, JSON.stringify(d)); notify(p); bc && bc.postMessage(p); };
    bc && (bc.onmessage = e => notify(e.data));
    window.addEventListener('storage', e => { if (e.key && e.key.startsWith(P)) notify(e.key.slice(P.length)); });
    if (!read('meta/setup')) {
      DEMO_STAFF.forEach(s => write(`staff/demo-${normUser(s.username)}`, { ...s, username: normUser(s.username) }));
      write('competitions/king-salman', { name: 'مسابقة الملك سلمان لحفظ القرآن الكريم (التصفيات الأولية)', short: 'مسابقة الملك سلمان (التصفيات الأولية)', active: true, order: 1, createdAt: Date.now() });
      write('meta/setup', { at: Date.now() });
    }
    inst = { read, list, write, docL, qL };
    return inst;
  };
})();

function demoBackend(meKey) {
  const { read, list, write, docL, qL } = demoShared();
  const storage = meKey === 'staff' ? localStorage : sessionStorage;
  const K = 'cp-demo-me-' + meKey;
  let me = JSON.parse(storage.getItem(K) || 'null');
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
    async signInStaff(username, password) {
      const s = list('staff').find(x => x.username === normUser(username));
      if (!s || s.password !== password) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
      me = { uid: s.id, ...s }; delete me.password;
      storage.setItem(K, JSON.stringify(me));
      return me;
    },
    async signInContestant() { if (!me) { me = { uid: 'c-' + uid(), role: 'contestant' }; storage.setItem(K, JSON.stringify(me)); } return me; },
    async signOut() { me = null; storage.removeItem(K); },
    async currentStaff() { if (me && me.role !== 'contestant') { const s = read(`staff/${me.uid}`); if (!s) return null; me = { uid: me.uid, ...s }; delete me.password; return me; } return null; },
    currentUid() { return me && me.uid; },
    async createStaff(d) {
      const u = normUser(d.username);
      if (list('staff').some(x => x.username === u)) throw new Error('اسم المستخدم مستخدم من قبل');
      const { password, ...rest } = d;
      write(`staff/demo-${u}`, { ...rest, username: u, password });
    },
    async changePassword(oldP, newP) { const s = read(`staff/${me.uid}`); if (s.password !== oldP) throw new Error('كلمة المرور الحالية غير صحيحة'); write(`staff/${me.uid}`, { ...s, password: newP }); },
    async removeStaff(id) { write(`staff/${id}`, null); },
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
  function makeApi(app, auth) {
    const db = F.getFirestore(app);
    const ref = p => F.doc(db, p);
    const qref = (col, wheres = []) => F.query(F.collection(db, col), ...wheres.map(([f, op, v]) => F.where(f, op, v)));
    let profile = null;
    async function loadProfile() {
      const u = auth.currentUser;
      if (!u) return (profile = null);
      if (u.isAnonymous) return (profile = { uid: u.uid, role: 'contestant' });
      const s = await F.getDoc(ref(`staff/${u.uid}`)).catch(() => null);
      return (profile = s && s.exists() ? { uid: u.uid, ...s.data() } : null);
    }
    const ready = new Promise(r => { const un = A.onAuthStateChanged(auth, async () => { un(); await loadProfile(); r(); }); });
    const api = {
      ready,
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
      async signInStaff(username, password) {
        try { await A.signInWithEmailAndPassword(auth, userToEmail(username), password); }
        catch { throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة'); }
        const p = await loadProfile();
        if (!p) { await A.signOut(auth); throw new Error('هذا الحساب غير مسجّل في المنصة'); }
        return p;
      },
      async signInContestant() {
        if (!auth.currentUser || !auth.currentUser.isAnonymous) { if (auth.currentUser) await A.signOut(auth); await A.signInAnonymously(auth); }
        return loadProfile();
      },
      async signOut() { await A.signOut(auth); profile = null; },
      async currentStaff() { await ready; if (auth.currentUser && !auth.currentUser.isAnonymous) await loadProfile(); return profile && profile.role !== 'contestant' ? profile : null; },
      currentUid() { return auth.currentUser && auth.currentUser.uid; },
      async createStaff({ username, password, ...rest }) {
        const sec = initializeApp(firebaseConfig, 'secondary-' + Date.now());
        try {
          const sa = A.initializeAuth(sec, { persistence: A.inMemoryPersistence });
          const cred = await A.createUserWithEmailAndPassword(sa, userToEmail(username), password);
          await F.setDoc(ref(`staff/${cred.user.uid}`), { ...rest, username: normUser(username), createdAt: Date.now() });
          await A.signOut(sa);
        } catch (e) {
          if (String(e.code).includes('email-already-in-use')) throw new Error('اسم المستخدم مستخدم من قبل');
          if (String(e.code).includes('weak-password')) throw new Error('كلمة المرور قصيرة؛ ستة أحرف أو أرقام على الأقل');
          throw e;
        } finally { await deleteApp(sec); }
      },
      async changePassword(oldP, newP) {
        const u = auth.currentUser;
        try { await A.reauthenticateWithCredential(u, A.EmailAuthProvider.credential(u.email, oldP)); }
        catch { throw new Error('كلمة المرور الحالية غير صحيحة'); }
        try { await A.updatePassword(u, newP); }
        catch (e) { if (String(e.code).includes('weak-password')) throw new Error('كلمة المرور قصيرة؛ ستة أحرف أو أرقام على الأقل'); throw e; }
      },
      async removeStaff(id) { await F.deleteDoc(ref(`staff/${id}`)); },
      async bootstrap({ username, password, ...rest }) {
        let cred;
        try { cred = await A.createUserWithEmailAndPassword(auth, userToEmail(username), password); }
        catch (e) { if (String(e.code).includes('email-already-in-use')) cred = await A.signInWithEmailAndPassword(auth, userToEmail(username), password); else throw e; }
        const b = F.writeBatch(db);
        b.set(ref(`staff/${cred.user.uid}`), { ...rest, username: normUser(username), role: 'admin', section: 'all' });
        b.set(ref('meta/setup'), { at: Date.now(), by: cred.user.uid });
        await b.commit();
        return loadProfile();
      },
    };
    return api;
  }
  const mainApp = initializeApp(firebaseConfig);
  const staff = makeApi(mainApp, A.getAuth(mainApp)); // الدخول محفوظ على الجهاز
  const cApp = initializeApp(firebaseConfig, 'contestant');
  const contestant = makeApi(cApp, A.initializeAuth(cApp, { persistence: [A.browserSessionPersistence, A.inMemoryPersistence] }));
  await Promise.all([staff.ready, contestant.ready]);
  return { staff, contestant };
}

export let store = null;
export let cstore = null;
export async function initStore() {
  if (MODE === 'firebase') { const b = await firebaseBackend(); store = b.staff; cstore = b.contestant; }
  else { store = demoBackend('staff'); cstore = demoBackend('contestant'); }
  return store;
}
