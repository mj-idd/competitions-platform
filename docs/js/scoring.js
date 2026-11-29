// حساب الدرجات وفق ملف الرصد:
//  الحفظ 50 + تطبيق أحكام التجويد 30 (يوزّعان على أسئلة النموذج بالتساوي) + التلاوة والترتيل 20 = 100
//  يرصد المحكّم الأخطاء بعلامتين موحّدتين: علامة لربع الدرجة، وعلامة للدرجة.
//  المتوسط بين المحكّمين: المتوسط الحسابي.
const r2 = x => Math.round(x * 100) / 100;

export function emptyScore(Q, scoring) {
  return {
    q: Array.from({ length: Q }, () => ({ status: 'complete', hifz: { q: 0, f: 0 }, tajweed: { q: 0, f: 0 } })),
    tilawa: Object.fromEntries(scoring.tilawa.criteria.map(c => [c.id, { q: 0, f: 0 }])),
    notes: '',
  };
}

export function compute(score, scoring, Q) {
  const mv = scoring.markValues;
  const ded = m => (m?.q || 0) * mv.quarter + (m?.f || 0) * mv.full;
  const parts = {};
  const perQ = [];
  for (const p of scoring.perQuestion) parts[p.id] = 0;
  for (let i = 0; i < Q; i++) {
    const qs = score.q[i] || {};
    const row = {};
    for (const p of scoring.perQuestion) {
      const share = p.max / Q;
      let v = share - ded(qs[p.id]);
      if (qs.status === 'noAnswer' && scoring.noAnswerZeroesQuestion) v = 0;
      v = Math.max(0, v);
      row[p.id] = r2(v); row[p.id + 'Max'] = r2(share); row[p.id + 'Ded'] = ded(qs[p.id]);
      parts[p.id] += v;
    }
    row.status = qs.status || 'complete';
    perQ.push(row);
  }
  const tDed = Object.values(score.tilawa || {}).reduce((s, m) => s + ded(m), 0);
  parts.tilawa = Math.max(0, scoring.tilawa.max - tDed);
  const tilawaCrit = Object.fromEntries(Object.entries(score.tilawa || {}).map(([k, m]) => [k, ded(m)]));
  for (const k in parts) parts[k] = r2(parts[k]);
  const total = r2(Object.values(parts).reduce((a, b) => a + b, 0));
  return { parts, perQ, total, tilawaDed: r2(tDed), tilawaCrit };
}

export function average(computedList) {
  if (!computedList.length) return null;
  const n = computedList.length;
  const keys = Object.keys(computedList[0].parts);
  const parts = Object.fromEntries(keys.map(k => [k, r2(computedList.reduce((s, c) => s + c.parts[k], 0) / n)]));
  return { parts, total: r2(computedList.reduce((s, c) => s + c.total, 0) / n), judges: n };
}

// كتابة الرقم بالحروف (للمجموع الكلي كتابةً كما في ملف الرصد)
const ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
function intWords(n) {
  if (n === 0) return 'صفر';
  if (n === 100) return 'مائة';
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10), o = n % 10;
  return o ? `${ONES[o]} و${TENS[t]}` : TENS[t];
}
export function scoreWords(x) {
  const i = Math.floor(x + 1e-9); const frac = r2(x - i);
  const f = { 0.25: 'ربع', 0.5: 'نصف', 0.75: 'ثلاثة أرباع' }[frac];
  let s = intWords(i) + (i >= 3 && i <= 10 ? ' درجات' : ' درجة');
  if (f) s += ` و${f}`;
  else if (frac) s += ` و${Math.round(frac * 100)} من المائة`;
  return s;
}
