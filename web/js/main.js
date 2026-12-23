/* Boot: icons, profile and catalog, skin, shell, routes, and the
 * dev-mode live reload (Python edits replay the open game, web edits
 * reload the page). */

import { api, BACKEND } from './api.js';
import { h, local } from './dom.js';
import { loadIcons } from './icons.js';
import { store } from './store.js';
import { route, startRouter } from './router.js';
import { DEFAULT_SKIN, setSkin } from './skins/registry.js';
import { initShell } from './ui/shell.js';
import { HomePage } from './ui/home.js';
import { PlaygroundPage } from './ui/playground.js';
import { SecretsPage } from './ui/secrets-page.js';
import { SolvedPage } from './ui/solved-page.js';
import { ToyPage } from './toys/page.js';
import { GamePage } from './ui/game-page.js';
import { HistoryPage } from './ui/history-page.js';
import { KieselPage } from './kiesel/page.js';
import { face } from './kiesel/art.js';
import { KritzelPage } from './kritzel/page.js';
import { BimmelPage } from './bimmel/page.js';
import { StapelPage } from './stapel/page.js';
import { openCheatsheet } from './ui/cheatsheet.js';
import { openCredits } from './ui/credits.js';
import { initCelebrate } from './ui/celebrate.js';

async function boot() {
  const root = document.getElementById('app');
  if (BACKEND === 'pyodide' && 'serviceWorker' in navigator) watchForUpdates();   // offline app
  const [, photo] = await Promise.all([loadIcons(), store.photo()]);
  if (!photo) {
    try { await store.ready(); } catch (e) { root.replaceChildren(noBackend(e)); return; }
  }
  useSkin();
  // Our tables are taller than wide: a phone on its side gets a friendly hint (css/kiesel.css, .turn-me).
  document.body.append(h('div.turn-me', { role: 'status' }, h('div.phone', { html: face('squirrel', 'glad', 66) }), h('b', 'Turn me upright!'), h('small', 'This table is taller than it is wide.')));
  const outlet = initShell(root, {
    cheatsheet: () => openCheatsheet(),
    credits: () => openCredits(),
    reset: async () => {
      await api.resetProfile();
      for (const k of Object.keys(localStorage)) if (k.startsWith('lab.')) local.remove(k);
      location.hash = '#/';
      location.reload();
    },
  });
  initCelebrate();
  route('/', HomePage);
  route('/playground', PlaygroundPage);
  route('/secrets', SecretsPage);
  route('/solved', SolvedPage);
  route('/history', HistoryPage);
  route('/kiesel', KieselPage, 'game');
  route('/kritzel', KritzelPage, 'game');
  route('/bimmel', BimmelPage, 'game');
  route('/stapel', StapelPage, 'game');
  route('/toy/:id', ToyPage, 'game');
  route('/game/:id', GamePage, 'game');
  store.on('profile', useSkin);
  await startRouter(outlet);
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'c' && !document.body.classList.contains('kiesel-on')) openCheatsheet();      // at our tables C is a letter
  });
  // Wake the backend: at once with a server, in a quiet moment on a phone.
  if (BACKEND === 'pyodide') setTimeout(() => { if (document.body.dataset.room === 'tab') store.ready().catch(() => null); }, 2500);
  else {
    await store.ready().catch(() => null);
    let version = null;
    try { version = await api.devVersion(); store.dev = Boolean(version.dev); } catch { /* not fatal */ }
    if (store.dev) { store.emit('catalog', store.catalog); devReload(version); }
  }
}

/* A skin counts once you pick one in the settings; until then the default. */
function useSkin() {
  const st = store.profile.settings;
  const id = st.skinPicked ? st.skin : DEFAULT_SKIN;
  if (document.documentElement.dataset.skin !== id) setSkin(id);
}

function noBackend(e) {
  return BACKEND === 'pyodide'
    ? h('div.page.narrow', h('h2', 'The lab could not start'),
      h('p', 'Python failed to load in this browser. Reload to try again.'), h('p.muted', e.message))
    : h('div.page.narrow', h('h2', 'The lab server is not answering'),
      h('p', 'Start it with:'), h('pre', 'uv run python -m strategy_lab serve --dev'), h('p.muted', e.message));
}

/* Poll the server; see GET /api/dev/version. */
function devReload(first) {
  let server = first.server;
  let stat = first.static;
  setInterval(async () => {
    let v;
    try { v = await api.devVersion(); } catch { return; }   // restarting: try again
    if (v.static !== stat) { location.reload(); return; }
    if (v.server !== server) {
      server = v.server;
      await store.refresh();
      store.emit('reloaded');
    }
  }, 1200);
}

boot();

/* The offline app (GitHub Pages build). A home screen app on iOS resumes
 * instead of reloading, so look for a new version on every start and every
 * return to the app. When a new service worker takes over (sw.js), reload
 * once: a running game resumes from storage. The first install takes over
 * too, but there is nothing to reload then. */
function watchForUpdates() {
  const sw = navigator.serviceWorker;
  const hadWorker = Boolean(sw.controller);
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    if (!hadWorker || reloading) return;
    reloading = true;
    location.reload();
  });
  sw.register('sw.js').then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => null);
    });
  }).catch(() => null);
}
