// حساب الدرجات:
//  الحفظ 50 + تطبيق أحكام التجويد 30 + التلاوة والترتيل 20 = 100، وتُقسم الثلاثة على أسئلة النموذج بالتساوي.
//  يرصد المحكّم في كل سؤال: علامة نصف الدرجة، وعلامة الدرجة، لكل بند من البنود الثلاثة.
//  الدرجة النهائية: المتوسط الحسابي لدرجات أعضاء لجنة التحكيم.
const r2 = x => Math.round(x * 100) / 100;

export function emptyScore(Q, scoring) {
  return {
    q: Array.from({ length: Q }, () => ({
      status: 'complete', done: false, tilawaNotes: [],
      ...Object.fromEntries(scoring.perQuestion.map(p => [p.id, { s: 0, f: 0 }])),
    })),
    notes: '',
  };
}

export function compute(score, scoring, Q) {
  const mv = scoring.markValues;
  const ded = m => (m?.s || 0) * mv.small + (m?.f || 0) * mv.full;
  const parts = Object.fromEntries(scoring.perQuestion.map(p => [p.id, 0]));
  const perQ = [];
  for (let i = 0; i < Q; i++) {
    const qs = score.q[i] || {};
    const row = { status: qs.status || 'complete', done: !!qs.done, total: 0, max: 0 };
    for (const p of scoring.perQuestion) {
      const share = p.max / Q;
      let v = share - ded(qs[p.id]);
      if (qs.status === 'noAnswer' && scoring.noAnswerZeroesQuestion) v = 0;
      v = Math.max(0, v);
      row[p.id] = r2(v); row[p.id + 'Max'] = r2(share); row[p.id + 'Ded'] = ded(qs[p.id]);
      row.total += v; row.max += share;
      parts[p.id] += v;
    }
    row.total = r2(row.total); row.max = r2(row.max);
    perQ.push(row);
  }
  for (const k in parts) parts[k] = r2(parts[k]);
  const total = r2(Object.values(parts).reduce((a, b) => a + b, 0));
  return { parts, perQ, total };
}

export function average(computedList) {
  if (!computedList.length) return null;
  const n = computedList.length;
  const keys = Object.keys(computedList[0].parts);
  const parts = Object.fromEntries(keys.map(k => [k, r2(computedList.reduce((s, c) => s + c.parts[k], 0) / n)]));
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
