// تحميل الإعدادات الثابتة (ملفات JSON في المستودع) ودمجها بإعدادات الإدارة المحفوظة في قاعدة البيانات
import { store } from './store.js';

let CFG = null, SCORING = null;
export async function loadStatic() {
  if (!CFG) [CFG, SCORING] = await Promise.all(['data/config.json', 'data/scoring.json'].map(u => fetch(u, { cache: 'no-store' }).then(r => r.json())));
  return { CFG, SCORING };
}
export const cfg = () => CFG;

export async function getSettings() {
  const s = (await store.getDoc('settings/main').catch(() => null)) || {};
  return mergeSettings(s);
}
export function listenSettings(cb) { return store.listen('settings/main', s => cb(mergeSettings(s || {}))); }
export function mergeSettings(s) {
  const questions = {};
  CFG.branches.forEach(b => { questions[b.id] = s.questions?.[b.id] ?? b.questions; });
  return {
    questions,
    linesPerQuestion: s.linesPerQuestion ?? CFG.linesPerQuestion,
    difficultyTargets: { ...CFG.difficultyTargets, ...(s.difficultyTargets || {}) },
    // درجات المجالات لكل فرع: من الخطة، وتعدّلها الإدارة العليا من الإعدادات
    fields: Object.fromEntries(CFG.branches.map(b => [b.id, { ...b.scores, ...(s.fields?.[b.id] || {}) }])),
    scoring: {
      ...SCORING,
      noAnswerZeroesQuestion: s.scoring?.noAnswerZeroesQuestion ?? SCORING.noAnswerZeroesQuestion,
    },
  };
}
// درجات الفرع ووصف أسئلته الإضافية (الدراية أو التفسير)
export function scoringFor(settings, branchId) {
  const b = branchOf(branchId);
  return { F: settings.fields[branchId] || b.scores, X: b.extra || null };
}
// الحقول المرصودة في نتيجة محفوظة (النتائج القديمة: الحفظ والتجويد والتلاوة)
export function resultFields(r) {
  if (r && r.fields) return Object.keys(r.fields).filter(k => r.fields[k] != null);
  const b = r && branchOf(r.branch);
  if (r && r.final && r.final.parts) return Object.keys(r.final.parts);
  return b ? Object.keys(b.scores) : [];
}

export const branchOf = id => CFG.branches.find(b => b.id === id);
// معرّف المسار كما هو (لا تحويل بين المسارات)؛ وللمسار المعاد معرّف جديد ونماذجه في «forms»
export const canonPath = id => id;
export const pathOf = id => { for (const b of CFG.branches) for (const p of b.paths) if (p.id === id) return { ...p, branch: b }; for (const b of CFG.branches) for (const p of b.paths) if (p.forms === id) return { ...p, branch: b }; return null; };
export const formsIdOf = id => { const p = pathOf(id); return (p && p.forms) || id; };
export const sectionName = id => (CFG.sections.find(s => s.id === id) || {}).name || (id === 'all' ? 'البنين والبنات' : id);
export const pathFull = id => { const p = pathOf(id); if (!p) return id || '—'; return p.branch.paths.length > 1 || /الأخيرة/.test(p.name) ? `${p.branch.name} — ${p.name}` : p.branch.name; };

// نماذج المسار: من قاعدة البيانات (لا يقرؤها إلا المحكّمون والإدارة بحسب قواعد الأمان)
const formsCache = new Map();
export async function getForms(pathId) {
  pathId = formsIdOf(pathId);
  if (!formsCache.has(pathId)) {
    formsCache.set(pathId, (async () => {
      const d = await store.getDoc(`forms/${pathId}`);
      if (d && d.forms) return d;
      // الوضع التجريبي: يُقرأ الملف مباشرة
      if (store && (await import('./store.js')).MODE === 'demo') return fetch(`data/forms/${pathId}.json`).then(r => r.json());
      throw new Error('النماذج غير مرفوعة إلى قاعدة البيانات — ارفعها من لوحة الإدارة');
    })());
  }
  return formsCache.get(pathId);
}
export function clearFormsCache() { formsCache.clear(); }

// شرط العمر (خطة المسابقة): تاريخ الميلاد الهجري لا يسبق التاريخ المحدد للفرع
export const hijriCmp = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);
export function checkAge(branchId, birth) {
  const b = branchOf(branchId);
  if (!b || !b.birthNotBefore) return { ok: true };
  const ok = hijriCmp(birth, b.birthNotBefore) >= 0;
  return { ok, maxAge: b.maxAge, cutoff: b.birthNotBefore };
}
export const KS = 'king-salman';
export const isKS = id => (id || KS) === KS;

export const usageKey = (comp, assoc, section, pathId) => `${comp}_${encodeURIComponent(assoc).replace(/%/g, '')}_${section}_${pathId}`;

// المسابقات: مسابقة الملك سلمان إحداها، وتضيف الإدارة غيرها
export const DEFAULT_COMPETITION = { id: 'king-salman', name: 'مسابقة الملك سلمان لحفظ القرآن الكريم (التصفيات الأولية)', short: 'مسابقة الملك سلمان (التصفيات الأولية)', active: true, order: 1 };
export async function listCompetitions(st = store) {
  const l = await st.query('competitions', []).catch(() => []);
  if (!l.some(c => c.id === DEFAULT_COMPETITION.id)) l.push(DEFAULT_COMPETITION);
  return l.sort((a, b) => (a.order || 99) - (b.order || 99));
}
export const compName = c => (c && (c.short || c.name)) || '';
