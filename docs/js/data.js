// تحميل الإعدادات الثابتة (ملفات JSON في المستودع) ودمجها بإعدادات الإدارة المحفوظة في قاعدة البيانات
import { store } from './store.js';

let CFG = null, SCORING = null;
export async function loadStatic() {
  if (!CFG) [CFG, SCORING] = await Promise.all(['data/config.json', 'data/scoring.json'].map(u => fetch(u).then(r => r.json())));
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
    timerSeconds: s.timerSeconds ?? SCORING.timerSeconds,
    scoring: {
      ...SCORING,
      markValues: { ...SCORING.markValues, ...(s.scoring?.markValues || {}) },
      perQuestion: SCORING.perQuestion.map(p => ({ ...p, max: s.scoring?.max?.[p.id] ?? p.max })),
      noAnswerZeroesQuestion: s.scoring?.noAnswerZeroesQuestion ?? SCORING.noAnswerZeroesQuestion,
    },
  };
}

export const branchOf = id => CFG.branches.find(b => b.id === id);
export const pathOf = id => { for (const b of CFG.branches) for (const p of b.paths) if (p.id === id) return { ...p, branch: b }; return null; };
export const sectionName = id => (CFG.sections.find(s => s.id === id) || {}).name || (id === 'all' ? 'البنين والبنات' : id);
export const pathFull = id => { const p = pathOf(id); if (!p) return id; return p.branch.paths.length > 1 ? `${p.branch.name} — ${p.name}` : p.branch.name; };

// نماذج المسار: من قاعدة البيانات (لا يقرؤها إلا المحكّمون والإدارة بحسب قواعد الأمان)
const formsCache = new Map();
export async function getForms(pathId) {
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

export const usageKey = (comp, assoc, section, pathId) => `${comp}_${encodeURIComponent(assoc).replace(/%/g, '')}_${section}_${pathId}`;

// المسابقات: مسابقة الملك سلمان إحداها، وتضيف الإدارة غيرها
export const DEFAULT_COMPETITION = { id: 'king-salman', name: 'مسابقة الملك سلمان لحفظ القرآن الكريم (التصفيات الأولية)', short: 'مسابقة الملك سلمان (التصفيات الأولية)', active: true, order: 1 };
export async function listCompetitions(st = store) {
  const l = await st.query('competitions', []).catch(() => []);
  if (!l.some(c => c.id === DEFAULT_COMPETITION.id)) l.push(DEFAULT_COMPETITION);
  return l.sort((a, b) => (a.order || 99) - (b.order || 99));
}
export const compName = c => (c && (c.short || c.name)) || '';
