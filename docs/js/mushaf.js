// عارض صفحات مصحف المدينة النبوية (مجمع الملك فهد — QPC V2): كل صفحة بخطّها الخاص وأسطرها الخمسة عشر.
const pageCache = new Map();
const fontCache = new Map();
const pad = n => String(n).padStart(3, '0');
const key = (s, a) => s * 1000 + a;

async function loadPage(n) {
  if (!pageCache.has(n)) pageCache.set(n, fetch(`mushaf/pages/${pad(n)}.json`).then(r => r.json()));
  return pageCache.get(n);
}
async function loadFont(n) {
  if (!fontCache.has(n)) {
    const f = new FontFace(`qpc${n}`, `url(mushaf/fonts/p${pad(n)}.woff2)`);
    fontCache.set(n, f.load().then(ff => { document.fonts.add(ff); return true; }));
  }
  return fontCache.get(n);
}
export function prefetch(pages) { pages.forEach(p => { loadPage(p); loadFont(p); }); }

// ضبط حجم الخط حتى يملأ أطولُ سطر عرضَ الإطار تمامًا دون أن يخرج عنه
function fitPage(el) {
  const lines = [...el.querySelectorAll('.mline:not(.c)')];
  if (!lines.length) return;
  const box = lines[0].clientWidth;
  if (!box) return;
  let maxW = 0;
  for (const ln of lines) {
    let w = 0; for (const sp of ln.children) w += sp.getBoundingClientRect().width;
    if (w > maxW) maxW = w;
  }
  if (!maxW) return;
  const cur = parseFloat(getComputedStyle(lines[0].children[0] || lines[0]).fontSize);
  const next = cur * (box * 0.985) / maxW;
  el.style.setProperty('--fs', next.toFixed(2) + 'px');
}
const ro = 'ResizeObserver' in window ? new ResizeObserver(entries => entries.forEach(e => { if (!e.target._fitting) { e.target._fitting = true; requestAnimationFrame(() => { fitPage(e.target); e.target._fitting = false; }); } })) : null;

function renderPage(data, range, tag) {
  const el = document.createElement('div');
  el.className = 'mpage' + (tag ? ' tag' : '');
  if (tag) el.dataset.tag = tag;
  const n = data.p;
  el.style.setProperty('--fs', '7.15cqi');
  const centered = n <= 2;
  const lo = range ? key(range.start.surah, range.start.ayah) : -1;
  const hi = range ? key(range.end.surah, range.end.ayah) : -1;
  let lastEndWord = null;
  for (const ln of data.l) {
    const row = document.createElement('div');
    if (ln[1] === 'h') {
      row.className = 'sh';
      const s = document.createElement('span'); s.textContent = ln[3]; row.appendChild(s);
    } else if (ln[1] === 'b') {
      row.className = 'bs'; row.textContent = ln[2];
    } else {
      row.className = 'mline' + (centered ? ' c' : '');
      for (const [loc, g] of ln[2]) {
        const [s, a, w] = loc.split(':').map(Number);
        const sp = document.createElement('span');
        sp.className = 'w';
        sp.style.fontFamily = `qpc${n}`;
        sp.textContent = g;
        sp.dataset.loc = loc;
        const k = key(s, a);
        if (range && k >= lo && k <= hi) {
          sp.classList.add('r');
          if (k === lo && w === 1) sp.classList.add('s');
          if (k === hi) lastEndWord = sp;
        }
        row.appendChild(sp);
      }
    }
    el.appendChild(row);
  }
  if (lastEndWord) lastEndWord.classList.add('e');
  const pn = document.createElement('div'); pn.className = 'pno num'; pn.textContent = String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]); el.appendChild(pn);
  return el;
}

/**
 * يعرض المصحف داخل العنصر host.
 * range = { start:{surah,ayah,page}, end:{surah,ayah,page} } أو null للتصفح الحر.
 */
export function mountMushaf(host, range, opts = {}) {
  let first = range ? range.start.page : (opts.page || 1);
  let last = range ? range.end.page : first;
  let zoom = Number(localStorage.getItem('cp-zoom') || 1);
  host.innerHTML = `
    <div class="mushaf-wrap">
      <div class="mushaf-tools">
        <button class="btn sm" data-a="next" title="الصفحة التالية">الصفحة التالية ‹</button>
        <button class="btn sm" data-a="prev" title="الصفحة السابقة">› الصفحة السابقة</button>
        ${range ? '<button class="btn sm ghost" data-a="reset">موضع السؤال</button>' : ''}
        <span class="sp"></span>
        <button class="btn sm" data-a="zout" title="تصغير">−</button>
        <span class="num" data-z style="min-width:46px;text-align:center"></span>
        <button class="btn sm" data-a="zin" title="تكبير">+</button>
      </div>
      ${range ? `<div class="legend" style="margin-bottom:10px"><span><i style="background:rgba(79,122,82,.35)"></i>بداية القراءة</span><span><i style="background:rgba(201,169,110,.4)"></i>مقدار القراءة</span><span><i style="background:rgba(155,61,46,.3)"></i>نهاية القراءة</span></div>` : ''}
      <div class="mushaf-pages"></div>
    </div>`;
  const pagesEl = host.querySelector('.mushaf-pages');
  const zEl = host.querySelector('[data-z]');
  let token = 0;
  async function draw() {
    const my = ++token;
    zEl.textContent = Math.round(zoom * 100) + '٪';
    host.style.setProperty('--pw', `${Math.round(520 * zoom)}px`);
    pagesEl.innerHTML = '<div class="muted center" style="padding:40px">جارٍ تحميل صفحات المصحف…</div>';
    const nums = []; for (let p = first; p <= last; p++) nums.push(p);
    const datas = await Promise.all(nums.map(p => Promise.all([loadPage(p), loadFont(p)]).then(([d]) => d)));
    if (my !== token) return;
    pagesEl.innerHTML = '';
    datas.forEach((d, i) => {
      const tag = range && nums.length > 1 ? (i === 0 ? 'بداية السؤال' : 'تتمة القراءة') : '';
      const pg = renderPage(d, range, tag);
      pg.style.setProperty('--pw', `${Math.round(520 * zoom)}px`);
      pagesEl.appendChild(pg);
      fitPage(pg); ro && ro.observe(pg);
    });
    const s = pagesEl.querySelector('.w.s');
    if (s && opts.scroll !== false) s.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  host.querySelector('.mushaf-tools').addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    const span = last - first;
    if (a === 'next' && last < 604) { first += 1; last += 1; }
    if (a === 'prev' && first > 1) { first -= 1; last -= 1; }
    if (a === 'reset' && range) { first = range.start.page; last = range.end.page; }
    if (a === 'zin') zoom = Math.min(2.2, +(zoom + 0.15).toFixed(2));
    if (a === 'zout') zoom = Math.max(0.55, +(zoom - 0.15).toFixed(2));
    if (span < 0) last = first;
    localStorage.setItem('cp-zoom', zoom);
    draw();
  });
  draw();
  if (range && range.end.page < 604) prefetch([range.end.page + 1]);
}

// بداية آية السؤال برسم المصحف نفسه (خط الصفحة) — للعرض على المحكّم
export async function renderOpening(el, start, n = 8) {
  const pages = [start.page, start.page + 1].filter(p => p <= 604);
  const out = [];
  for (const p of pages) {
    const [d] = await Promise.all([loadPage(p), loadFont(p)]);
    for (const ln of d.l) {
      if (ln[1] !== 't') continue;
      for (const [loc, g] of ln[2]) {
        const [s, a, w] = loc.split(':').map(Number);
        if (s === start.surah && a === start.ayah && out.length < n) out.push([p, g]);
      }
    }
    if (out.length >= n) break;
  }
  el.innerHTML = out.map(([p, g]) => `<span style="font-family:qpc${p}">${g}</span>`).join(' ');
}
