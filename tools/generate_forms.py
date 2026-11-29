#!/usr/bin/env python3
"""
مولّد نماذج الاختبار لمنصة المسابقات.

يقرأ: docs/data/config.json و docs/data/quran/verses.json
يكتب: docs/data/forms/<رمز المسار>.json  (ثلاثون نموذجًا لكل مسار)

القواعد المطبّقة:
  1) كل سؤال يبدأ ببداية آية داخل حدود المسار.
  2) مقدار القراءة: يُعدّ (linesPerQuestion) سطرًا من أسطر النص في مصحف المدينة ابتداءً من سطر آية السؤال
     (أسطر أسماء السور والبسملة لا تُعدّ)، ثم تمتدّ القراءة إلى تمام الآية التي ينتهي بها السطر الأخير.
     ولا يُقبل سؤال تتجاوز نهايته حدود المسار.
  3) لا تتكرر آية افتتاحية في أكثر من نموذج داخل المسار، ولا تتداخل مواضع أسئلة النموذج الواحد.
  4) يُقسَم المسار إلى مقاطع متتالية بعدد أسئلة النموذج، ويُؤخذ من كل مقطع سؤال واحد لكل نموذج،
     فتتوزع الأسئلة على المسار كله، ويُقسَم كل مقطع إلى ثلاثين خانة متتالية فلا تتقارب مواضع النماذج.
  5) درجة الصعوبة تُحسب بالمعايير المكتوبة في الدالة difficulty() أدناه.
  6) تُوزَّع الأسئلة على النماذج بخوارزمية موازنة تجعل مجموع الصعوبة متقاربًا بين النماذج، مع تنويع السور.

التشغيل:  python3 tools/generate_forms.py
"""
import json, os, re, random, statistics, sys
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'docs', 'data')

DIAC = re.compile('[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]')
DIGITS = re.compile('[٠-٩۰-۹]+')
PAUSE = re.compile('[ۖ-ۜ۞۩]')

def plain_words(t):
    t = DIGITS.sub('', t).replace('۞', '')
    t = PAUSE.sub('', t)
    t = DIAC.sub('', t)
    for a, b in (('ٱ', 'ا'), ('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه'), ('ؤ', 'و'), ('ئ', 'ي')):
        t = t.replace(a, b)
    return t.split()

def opening(text, n=7):
    """أول كلمات الآية كما هي في المصدر (بالرسم العثماني) لعرضها للمحكّم، دون رقم الآية."""
    w = [x for x in text.split() if not DIGITS.fullmatch(x)]
    s = ' '.join(w[:n])
    return s + (' …' if len(w) > n else '')

# مواضع مشهورة كثيرة التداول (تُخفض صعوبتها) — مراجع فقط، دون نصوص
FAMOUS = {(2, 255), (2, 256), (2, 285), (2, 286), (3, 190), (3, 26), (18, 1), (18, 109), (36, 1),
          (59, 21), (59, 22), (67, 1), (55, 1), (56, 1), (25, 63), (31, 12), (24, 35), (17, 23), (2, 183), (33, 56)}

# ---------------------------------------------------------------- معايير الصعوبة
def build_similarity(verses):
    """عدد الآيات الأخرى في القرآن كله التي تشترك مع الآية في أول كلمتين/ثلاث كلمات (المتشابهات اللفظية)."""
    c2, c3 = defaultdict(int), defaultdict(int)
    keys = []
    for v in verses:
        w = plain_words(v['text'])
        k2, k3 = ' '.join(w[:2]), ' '.join(w[:3])
        keys.append((k2, k3, len(w)))
        c2[k2] += 1
        c3[k3] += 1
    return [(c2[k2] - 1, c3[k3] - 1 if n >= 3 else 0) for (k2, k3, n) in keys]

def difficulty(v, sim, surah_pages, ayat):
    """
    تُحسب درجة من 0 إلى 100، ثم تُصنَّف: سهل < 35 ≤ متوسط < 60 ≤ صعب.
    المعايير:
      (أ) موقع الآية من السورة: البداية أسهل، والخواتيم متوسطة، والأواسط أصعب (وأصعبها ما قرب من المنتصف).
      (ب) المتشابهات اللفظية: كلما كثرت الآيات التي تبدأ بالكلمات نفسها زادت الصعوبة.
      (ج) طول السورة: الموضع في أواسط السور الطوال أصعب استحضارًا.
      (د) ندرة التداول: يُخفَّض للمواضع المشهورة، وبدايات الصفحات، وبدايات الأرباع؛
          ويُرفع للآيات التي تبدأ في أثناء السطر.
    """
    a, n = v['a'], ayat
    rel = (a - 1) / max(1, n - 1)
    if a <= max(2, round(n * 0.08)):
        pos, ps = 'بداية السورة', 8 + 20 * rel
    elif a > n - max(2, round(n * 0.08)):
        pos, ps = 'خاتمة السورة', 30
    else:
        pos, ps = 'وسط السورة', 40 + 18 * (1 - abs(rel - 0.5) * 2)
    if a == 1:
        ps = 2
    s2, s3 = sim
    ms = min(25, s3 * 7 + s2 * 1.5)
    sp = surah_pages
    ls = 0 if pos == 'بداية السورة' else (14 if sp >= 20 else 9 if sp >= 8 else 4 if sp >= 3 else 0)
    rr = 0
    notes = []
    if (v['s'], a) in FAMOUS:
        rr -= 22; notes.append('موضع مشهور')
    if v['sl'] <= 2 and v['si'] == first_text_line_of_page[v['sp']]:
        rr -= 9; notes.append('أول الصفحة')
    if v['rub']:
        rr -= 7; notes.append('بداية ربع')
    if not v['starts_line']:
        rr += 8; notes.append('تبدأ في أثناء السطر')
    if s3 >= 1:
        notes.append(f'متشابه لفظي ({s3 + 1} مواضع)')
    score = max(0, min(100, round(ps + ms + ls + rr)))
    level = 'easy' if score < 35 else ('medium' if score < 60 else 'hard')
    return dict(score=score, level=level, position=pos,
                factors=dict(position=round(ps), similarity=round(ms), surahLength=ls, rarity=rr),
                notes=notes)

# ---------------------------------------------------------------- القراءة
def reading_end(i, verses, line_verse_last, lines_n, path_end_i):
    """يعيد فهرس آية النهاية أو None إن تجاوزت حدود المسار."""
    v = verses[i]
    last_line = v['si'] + lines_n - 1
    if last_line >= len(line_verse_last):
        return None
    j = line_verse_last[last_line]          # الآية التي تحتوي آخر كلمة في السطر الأخير
    if j > path_end_i:
        return None
    return j

first_text_line_of_page = {}

# آيات اختلف فيها مصدرا التخطيط في موضع انكسار سطر داخلها (انظر VERIFICATION_REPORT.md)؛
# تُستبعد بداية للسؤال ونهاية له احتياطًا حتى لا يقع أي التباس في الصفحة والسطر.
LAYOUT_DISPUTED = {(13, 37), (29, 33), (36, 52)}

def main():
    cfg = json.load(open(os.path.join(DATA, 'config.json'), encoding='utf-8'))
    verses = json.load(open(os.path.join(DATA, 'quran', 'verses.json'), encoding='utf-8'))
    surahs = {s['n']: s for s in json.load(open(os.path.join(DATA, 'quran', 'surahs.json'), encoding='utf-8'))}
    lines = json.load(open(os.path.join(DATA, 'quran', 'lines.json'), encoding='utf-8'))
    N_LINES = cfg['linesPerQuestion']
    FORMS = cfg['formsPerPath']
    idx = {(v['s'], v['a']): i for i, v in enumerate(verses)}

    for li, (p, l) in enumerate(lines):
        first_text_line_of_page.setdefault(p, li)
    # آخر آية تنتهي/تقع في كل سطر
    line_verse_last = [None] * len(lines)
    line_first_verse = [None] * len(lines)
    for i, v in enumerate(verses):
        for li in range(v['si'], v['ei'] + 1):
            line_verse_last[li] = i
            if line_first_verse[li] is None:
                line_first_verse[li] = i
    for i, v in enumerate(verses):
        v['starts_line'] = (i == 0 or verses[i - 1]['ei'] < v['si'])

    spages = defaultdict(set)
    for v in verses:
        for p in range(v['sp'], v['ep'] + 1):
            spages[v['s']].add(p)
    sim = build_similarity(verses)

    os.makedirs(os.path.join(DATA, 'forms'), exist_ok=True)
    summary = {}
    for br in cfg['branches']:
        Q = br['questions']
        for path in br['paths']:
            rnd = random.Random('ratl-' + path['id'])
            a_i, b_i = idx[tuple(path['from'])], idx[tuple(path['to'])]
            # المرشحون
            cands = []
            for i in range(a_i, b_i + 1):
                j = reading_end(i, verses, line_verse_last, N_LINES, b_i)
                if j is None:
                    continue
                v, e = verses[i], verses[j]
                if (v['s'], v['a']) in LAYOUT_DISPUTED or (e['s'], e['a']) in LAYOUT_DISPUTED:
                    continue
                d = difficulty(v, sim[i], len(spages[v['s']]), surahs[v['s']]['ayat'])
                # تفضيل ألا تعبر القراءة إلى سورة أخرى إن أمكن
                crosses = e['s'] != v['s']
                cands.append(dict(i=i, j=j, si=v['si'], ei=e['ei'], d=d, crosses=crosses))
            if len(cands) < FORMS * Q:
                sys.exit(f'مرشحون غير كافين في {path["id"]}')
            # تقسيم المسار إلى Q مقاطع بحسب الأسطر، وكل مقطع إلى FORMS خانة
            L0, L1 = verses[a_i]['si'], verses[b_i]['ei']
            last_start = max(c['si'] for c in cands)
            span = last_start - L0 + 1
            tgt = cfg['difficultyTargets']
            picked = []  # [segment][bin] -> cand
            used_lines = set()
            for k in range(Q):
                seg0 = L0 + span * k / Q
                seg1 = L0 + span * (k + 1) / Q
                levels = (['easy'] * round(FORMS * tgt['easy']) + ['hard'] * round(FORMS * tgt['hard']))
                levels += ['medium'] * (FORMS - len(levels))
                rnd.shuffle(levels)
                row = []
                prev_end = -1
                for b in range(FORMS):
                    b0 = seg0 + (seg1 - seg0) * b / FORMS
                    b1 = seg0 + (seg1 - seg0) * (b + 1) / FORMS
                    pool = [c for c in cands if b0 <= c['si'] < b1 and c['si'] > prev_end - 0]
                    if not pool:
                        pool = [c for c in cands if b0 - 8 <= c['si'] < b1 + 8 and c['i'] not in {x['i'] for x in row}]
                    want = levels[b]
                    centre = {'easy': 22, 'medium': 48, 'hard': 72}[want]
                    def cost(c):
                        x = abs(c['d']['score'] - centre)
                        if c['d']['level'] != want: x += 25
                        if c['crosses']: x += 18
                        x += rnd.random() * 4
                        return x
                    best = min(pool, key=cost)
                    row.append(best)
                    prev_end = best['si']
                picked.append(row)
            # توزيع الخانات على النماذج: موازنة مجموع الصعوبة وتنويع السور ومنع التداخل
            forms = [[None] * Q for _ in range(FORMS)]
            totals = [0] * FORMS
            for k in range(Q):
                order = sorted(range(FORMS), key=lambda b: -picked[k][b]['d']['score'])
                free = list(range(FORMS))
                for b in order:
                    f = min(free, key=lambda f: totals[f] + rnd.random() * 0.01)
                    forms[f][k] = picked[k][b]
                    totals[f] += picked[k][b]['d']['score']
                    free.remove(f)

            def penalty(fm):
                p = 0
                ss = [c['i'] for c in fm]
                surs = [verses[c['i']]['s'] for c in fm]
                p += (len(surs) - len(set(surs))) * 40
                seq = sorted(fm, key=lambda c: c['si'])
                for x, y in zip(seq, seq[1:]):
                    if y['si'] <= x['ei']:
                        p += 10000
                return p

            def objective():
                tot = [sum(c['d']['score'] for c in fm) for fm in forms]
                return statistics.pvariance(tot) + sum(penalty(fm) for fm in forms)

            best = objective()
            for it in range(20000):
                k = rnd.randrange(Q)
                f1, f2 = rnd.randrange(FORMS), rnd.randrange(FORMS)
                if f1 == f2:
                    continue
                forms[f1][k], forms[f2][k] = forms[f2][k], forms[f1][k]
                o = objective()
                if o <= best:
                    best = o
                else:
                    forms[f1][k], forms[f2][k] = forms[f2][k], forms[f1][k]

            out_forms = []
            for fi, fm in enumerate(forms):
                qs = []
                for qi, c in enumerate(fm):
                    v, e = verses[c['i']], verses[c['j']]
                    qs.append({
                        'n': qi + 1,
                        'start': {'surah': v['s'], 'ayah': v['a'], 'surahName': surahs[v['s']]['name'], 'page': v['sp'], 'line': v['sl']},
                        'end': {'surah': e['s'], 'ayah': e['a'], 'surahName': surahs[e['s']]['name'], 'page': e['ep'], 'line': e['el']},
                        'textLines': e['ei'] - v['si'] + 1,
                        'opening': opening(v['text']),
                        'difficulty': c['d']['level'],
                        'difficultyScore': c['d']['score'],
                        'position': c['d']['position'],
                        'factors': c['d']['factors'],
                        'notes': c['d']['notes'],
                    })
                sc = [q['difficultyScore'] for q in qs]
                out_forms.append({'form': fi + 1, 'difficultyTotal': sum(sc), 'difficultyAvg': round(sum(sc) / len(sc), 1), 'questions': qs})
            doc = {
                'path': path['id'], 'pathName': path['name'], 'pathLabel': path['label'],
                'branch': br['id'], 'branchName': br['name'],
                'bounds': {'from': path['from'], 'to': path['to']},
                'questionsPerForm': Q, 'linesPerQuestion': N_LINES,
                'source': 'مصحف المدينة النبوية — مجمع الملك فهد لطباعة المصحف الشريف (QPC V2)',
                'forms': out_forms,
            }
            with open(os.path.join(DATA, 'forms', f"{path['id']}.json"), 'w', encoding='utf-8') as f:
                json.dump(doc, f, ensure_ascii=False, indent=1)
            avgs = [f['difficultyAvg'] for f in out_forms]
            lv = defaultdict(int)
            for f in out_forms:
                for q in f['questions']:
                    lv[q['difficulty']] += 1
            summary[path['id']] = dict(min=min(avgs), max=max(avgs), levels=dict(lv), objective=round(best, 1))
            print(path['id'], summary[path['id']])

if __name__ == '__main__':
    main()
