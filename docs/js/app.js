// منصة المسابقات — نقطة البدء والتوجيه بين الصفحات
import { initStore, store, MODE } from './store.js';
import { loadStatic, cfg } from './data.js';
import { $, h, esc, toast } from './ui.js';

const routes = {
  '': () => import('./home.js').then(m => m.renderHome),
  contestant: () => import('./contestant.js').then(m => m.renderContestant),
  judge: () => import('./judge.js').then(m => m.renderJudge),
  admin: () => import('./admin.js').then(m => m.renderAdmin),
  setup: () => import('./admin.js').then(m => m.renderSetup),
};

let cleanup = [];
export function onLeave(fn) { cleanup.push(fn); }

async function route() {
  cleanup.forEach(f => { try { f(); } catch { } }); cleanup = [];
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  const name = routes[parts[0]] ? parts[0] : '';
  const main = $('main');
  main.innerHTML = '';
  const view = h('<div class="view"></div>');
  main.appendChild(view);
  try { (await routes[name]())(view, parts.slice(1)); }
  catch (e) { console.error(e); view.innerHTML = `<div class="card notice">تعذّر فتح الصفحة: ${esc(e.message)}</div>`; }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function boot() {
  await loadStatic();
  document.title = `${cfg().platformName} — ${cfg().competitionTitle}`;
  $('#mode-chip').classList.toggle('hide', MODE !== 'demo');
  $('#brand').addEventListener('click', () => { location.hash = '#/judge'; });
  $('#brand').addEventListener('keydown', e => { if (e.key === 'Enter') location.hash = '#/judge'; });
  try { await initStore(); }
  catch (e) { $('main').innerHTML = `<div class="card notice">تعذّر الاتصال بقاعدة البيانات: ${esc(e.message)}</div>`; return; }
  window.addEventListener('hashchange', route);
  route();
}
boot();
export { store, toast };
