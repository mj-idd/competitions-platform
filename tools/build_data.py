#!/usr/bin/env python3
"""
بناء بيانات المصحف للمنصة من المصدر الموثوق.

المصدر الأساسي: tools/src/qpc2-pages  (صفحات مصحف المدينة، طبعة مجمع الملك فهد — الإصدار الثاني QPC V2،
                 604 صفحات × 15 سطرًا، مع رسم الكلمات ومواضعها؛ مأخوذة من بيانات Quran.com المبنية على بيانات المجمع)
المصدر المرجعي للمطابقة: tools/src/qul-pages (بيانات المكتبة القرآنية الشاملة QUL المبنية على قاعدة بيانات المجمع)

المخرجات:
  docs/data/quran/verses.json   فهرس الآيات: لكل آية صفحتها وسطرها في البداية والنهاية
  docs/data/quran/lines.json    فهرس أسطر النص (دون أسطر أسماء السور والبسملة)
  docs/data/quran/surahs.json   أسماء السور وعدد آياتها
  docs/mushaf/pages/NNN.json    صفحات المصحف بصيغة مضغوطة للعرض
لا يُكتب أي نص من الذاكرة؛ كل نص منقول كما هو من ملفات المصدر.
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools', 'src', 'qpc2-pages')
OUT = os.path.join(ROOT, 'docs')

DIAC = re.compile('[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿـ]')
DIGITS = re.compile('[٠-٩۰-۹]+')

def plain(t):
    t = DIGITS.sub('', t).replace('۞', '').replace('۩', '')
    t = DIAC.sub('', t)
    t = t.replace('ٱ', 'ا').replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه')
    return ' '.join(t.split())

def main():
    pages = []
    for p in range(1, 605):
        with open(os.path.join(SRC, f'page-{p:03d}.json'), encoding='utf-8') as f:
            pages.append(json.load(f))

    surah_names = {}
    text_lines = []          # [page, line]
    verses = {}              # key "s:a" -> dict
    order = []
    compact_pages = []
    for pg in pages:
        p = pg['page']
        cl = []
        cur_surah_for_header = None
        for ln in pg['lines']:
            t = ln['type']
            if t == 'surah-header':
                s = int(ln['surah'])
                surah_names[s] = ln['text']
                cl.append([ln['line'], 'h', s, ln['text']])
            elif t == 'basmala':
                cl.append([ln['line'], 'b', ln.get('qpcV2', '')])
            else:
                idx = len(text_lines)
                text_lines.append([p, ln['line']])
                words = []
                for w in ln['words']:
                    s, a, wi = map(int, w['location'].split(':'))
                    key = f'{s}:{a}'
                    if key not in verses:
                        verses[key] = dict(s=s, a=a, sp=p, sl=ln['line'], si=idx, words=[], rub=False)
                        order.append(key)
                    v = verses[key]
                    v.update(ep=p, el=ln['line'], ei=idx)
                    v['words'].append(w['word'])
                    if '۞' in w['word']:
                        v['rub'] = True
                    words.append([w['location'], w['qpcV2']])
                cl.append([ln['line'], 't', words])
        compact_pages.append({'p': p, 'l': cl})

    # فحوص أساسية
    assert len(order) == 6236, len(order)
    for p in compact_pages:
        assert len(p['l']) == 15 or p['p'] in (1, 2), (p['p'], len(p['l']))

    os.makedirs(os.path.join(OUT, 'mushaf', 'pages'), exist_ok=True)
    for cp in compact_pages:
        with open(os.path.join(OUT, 'mushaf', 'pages', f"{cp['p']:03d}.json"), 'w', encoding='utf-8') as f:
            json.dump(cp, f, ensure_ascii=False, separators=(',', ':'))

    surah_count = {}
    for k in order:
        v = verses[k]; surah_count[v['s']] = max(surah_count.get(v['s'], 0), v['a'])
    surahs = [{'n': s, 'name': surah_names[s], 'ayat': surah_count[s]} for s in range(1, 115)]

    vlist = []
    for k in order:
        v = verses[k]
        text = ' '.join(v['words'])
        vlist.append({
            's': v['s'], 'a': v['a'],
            'sp': v['sp'], 'sl': v['sl'], 'ep': v['ep'], 'el': v['el'],
            'si': v['si'], 'ei': v['ei'],
            'rub': v['rub'],
            'text': text,
        })
    d = os.path.join(OUT, 'data', 'quran')
    os.makedirs(d, exist_ok=True)
    json.dump(vlist, open(os.path.join(d, 'verses.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    json.dump(text_lines, open(os.path.join(d, 'lines.json'), 'w', encoding='utf-8'), separators=(',', ':'))
    json.dump(surahs, open(os.path.join(d, 'surahs.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('verses', len(vlist), 'text lines', len(text_lines), 'pages', len(compact_pages))

if __name__ == '__main__':
    main()
