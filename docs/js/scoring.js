// حساب الدرجات بحسب نظام لجنة التحكيم في خطة المسابقة (الدورة 28 لعام 1448هـ):
//  درجات المجالات لكل فرع (config.json ← branches[].scores):
//    الفرع الأول: الحفظ 50، حسن الأداء 10، التجويد 20، الدراية 20.
//    الفرع الثاني: الحفظ 50، حسن الأداء 10، التجويد 20، التفسير 20.
//    الفروع من الثالث إلى السادس: الحفظ 70، حسن الأداء 10، التجويد 20.
//  الحفظ وحسن الأداء والتجويد تُقسم على أسئلة التلاوة بالتساوي، ويُحسم من نصيب كل سؤال:
//    الحفظ: تنبيه (1)، وفتح بعد التنبيه (1)، وفتح دون تنبيه (2).
//    التجويد: نصف درجة لكل خطأ.  حسن الأداء: علامة نصف الدرجة وعلامة الدرجة، ونصف درجة لكل معيار تلاوة يُضغط عليه.
//  الدراية أو التفسير: عشرة أسئلة، لكل سؤال درجتان، يقدّرها المحكّم بأنصاف الدرجات.
//  الدرجة النهائية: المتوسط الحسابي لدرجات أعضاء لجنة التحكيم.
const r2 = x => Math.round(x * 100) / 100;

// F: درجات المجالات {hifz, adaa, tajweed, dirayah?|tafsir?}، X: وصف الأسئلة الإضافية {type, count, perQ, name}
export function fieldList(S, F, X) {
  const l = S.perQuestionFields.filter(k => F[k] != null).map(k => ({ id: k, name: S.fieldNames[k], max: F[k] }));
  if (X && F[X.type] != null) l.push({ id: X.type, name: S.fieldNames[X.type], max: F[X.type], extra: true });
  return l;
}

export function emptyScore(Q, S, F, X) {
  const zero = k => Object.fromEntries(S.marks[k].map(m => [m.id, 0]));
  return {
    v: 2,
    q: Array.from({ length: Q }, () => ({
      status: 'complete', done: false, notes: '', adaaNotes: [],
      ...Object.fromEntries(S.perQuestionFields.filter(k => F[k] != null).map(k => [k, zero(k)])),
    })),
    x: X ? Array.from({ length: X.count }, () => null) : [],
    xDone: !X,
    notes: '',
  };
}

export function dedOf(S, k, m, qs) {
  let d = (S.marks[k] || []).reduce((s, mk) => s + (m?.[mk.id] || 0) * mk.v, 0);
  // حسن الأداء: نصف درجة لكل معيار من معايير التلاوة يُضغط عليه
  if (k === 'adaa' && qs) d += (qs.adaaNotes || []).length * (S.adaaCriterionValue ?? 0.5);
  return r2(d);
}

export function compute(score, S, Q, F, X) {
  const fields = fieldList(S, F, X);
  const qf = fields.filter(f => !f.extra);
  const parts = Object.fromEntries(fields.map(f => [f.id, 0]));
  const perQ = [];
  for (let i = 0; i < Q; i++) {
    const qs = score.q[i] || {};
    const row = { status: qs.status || 'complete', done: !!qs.done, total: 0, max: 0 };
    for (const f of qf) {
      const share = f.max / Q;
      const d = dedOf(S, f.id, qs[f.id], qs);
      let v = share - d;
      if (qs.status === 'noAnswer' && S.noAnswerZeroesQuestion) v = 0;
      v = Math.max(0, v);
      row[f.id] = r2(v); row[f.id + 'Max'] = r2(share); row[f.id + 'Ded'] = d;
      row.total += v; row.max += share; parts[f.id] += v;
    }
    row.total = r2(row.total); row.max = r2(row.max);
    perQ.push(row);
  }
  let extra = null;
  const xf = fields.find(f => f.extra);
  if (xf) {
    const per = xf.max / X.count;
    const items = (score.x || []).map(v => (v == null ? null : Math.min(per, Math.max(0, +v))));
    parts[xf.id] = items.reduce((s, v) => s + (v || 0), 0);
    extra = { id: xf.id, name: xf.name, items, per, max: xf.max };
  }
  for (const k in parts) parts[k] = r2(parts[k]);
  const total = r2(Object.values(parts).reduce((a, b) => a + b, 0));
  return { parts, perQ, extra, total, max: r2(fields.reduce((s, f) => s + f.max, 0)) };
}

export function average(computedList) {
  if (!computedList.length) return null;
  const n = computedList.length;
  const keys = Object.keys(computedList[0].parts);
  const parts = Object.fromEntries(keys.map(k => [k, r2(computedList.reduce((s, c) => s + (c.parts[k] || 0), 0) / n)]));
  return { parts, total: r2(computedList.reduce((s, c) => s + c.total, 0) / n), judges: n };
}

// كتابة الدرجة بالحروف (المجموع الكلي كتابةً كما في ملف الرصد)
const ONES = ['', 'واحد', 'اثنان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمان', 'تسع', 'عشر', 'إحدى عشرة', 'اثنتا عشرة', 'ثلاث عشرة', 'أربع عشرة', 'خمس عشرة', 'ست عشرة', 'سبع عشرة', 'ثماني عشرة', 'تسع عشرة'];
const UNITS = ['', 'إحدى', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثمانٍ', 'تسع'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
function intWords(n) {
  if (n === 0) return 'صفر';
  if (n === 100) return 'مائة';
  if (n === 1) return 'درجة واحدة';
  if (n === 2) return 'درجتان';
  if (n < 11) return ONES[n] + ' درجات';
  if (n < 20) return ONES[n] + ' درجة';
  const t = Math.floor(n / 10), o = n % 10;
  return (o ? `${UNITS[o]} و${TENS[t]}` : TENS[t]) + ' درجة';
}
export function scoreWords(x) {
  const i = Math.floor(x + 1e-9); const frac = r2(x - i);
  let s = i === 100 ? 'مائة درجة' : intWords(i);
  const f = { 0.25: 'ربع', 0.5: 'نصف', 0.75: 'ثلاثة أرباع' }[frac];
  if (f) s += ` و${f}`;
  else if (frac) s += ` و${Math.round(frac * 100)} من المائة`;
  return s;
}
