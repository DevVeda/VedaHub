// Shell XMB del hub: barra de categorías (carrusel), columna de elementos, panel de detalle y foco.
// Nombres: CLAUDE.md, "Glosario de UI". Referencia: design/mockup.html. Usa lib.js, icons.js y ra.js; textos en web/lang.

const P = {
  'Rosé Pine': { bg: '#191724', pn: '#26233a', ln: '#35314f', tx: '#e0def4', mu: '#908caa', ac: '#c4a7e7', a2: '#eb6f92' },
  'Catppuccin Mocha': { bg: '#1e1e2e', pn: '#313244', ln: '#45475a', tx: '#cdd6f4', mu: '#a6adc8', ac: '#cba6f7', a2: '#f5c2e7' },
  'Vino': { bg: '#1a1418', pn: '#2a1f26', ln: '#3d2d37', tx: '#ece2e8', mu: '#a8939f', ac: '#c06b8c', a2: '#c3a6d6' },
  'Ciruela': { bg: '#17131c', pn: '#251e2d', ln: '#382e44', tx: '#e8e1ef', mu: '#9d91aa', ac: '#a98bd6', a2: '#d18aa5' },
  'Nord': { bg: '#2e3440', pn: '#3b4252', ln: '#4c566a', tx: '#eceff4', mu: '#a3adbf', ac: '#88c0d0', a2: '#b48ead' },
  'Tokyo Night': { bg: '#1a1b26', pn: '#24283b', ln: '#363b54', tx: '#c0caf5', mu: '#8a91b4', ac: '#7aa2f7', a2: '#bb9af7' },
  'Everforest': { bg: '#232a2e', pn: '#2d353b', ln: '#3d484d', tx: '#d3c6aa', mu: '#9da9a0', ac: '#a7c080', a2: '#e69875' },
  'Gruvbox': { bg: '#282828', pn: '#32302f', ln: '#45403d', tx: '#ebdbb2', mu: '#a89984', ac: '#fabd2f', a2: '#fe8019' },
  'Rosé Pine Dawn': { bg: '#faf4ed', pn: '#fffaf3', ln: '#e8dfd6', tx: '#575279', mu: '#797593', ac: '#907aa9', a2: '#b4637a' },
};

const api = {
  state: () => getJSON('/api/state'),
  overview: refresh => getJSON('/api/overview' + (refresh ? '?refresh=1' : '')),
  login: form => postForm('/login', form),
  saveKey: form => postForm('/key', form),
  logout: () => postForm('/logout', {}),
  net: () => getJSON('/api/net'),
  health: () => getJSON('/health'),
};

// ---------- Preferencias por perfil PS5 ----------
// ponytail: en localStorage del navegador (por perfil); pasar al servidor si deben seguir al perfil entre dispositivos.
let st = {};
const pref = {
  get: (k, d) => { try { return localStorage.getItem(`vh.${st.ps5user}.${k}`) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(`vh.${st.ps5user}.${k}`, v); } catch {} },
};

// ---------- Contenido: categorías y elementos. render() da el HTML del detalle; bind() pone sus eventos ----------

let ov = null, raMsg = ''; // overview de RA (null = sin cargar) y último error de login/key
const soon = text => `<div class=title>${esc(t('soon'))}</div><p class=m>${esc(text)}</p>`;

const raItem = {
  i: 'trophy', n: () => 'RetroAchievements',
  render: () => !st.user ? ra.login(raMsg) : !st.key ? ra.key(raMsg) : ra.overview(st.user, ov),
  bind() {
    const login = $('login-form'), key = $('key-form');
    if (login) login.onsubmit = async e => {
      e.preventDefault();
      const r = await api.login(new FormData(login));
      raMsg = r.error ? t(r.error) : '';
      reload();
    };
    if (key) key.onsubmit = async e => {
      e.preventDefault();
      const r = await api.saveKey(new FormData(key));
      raMsg = r.error ? t(r.error) : '';
      ov = null;
      reload();
    };
    if ($('logout')) $('logout').onclick = async () => { await api.logout(); ov = null; raMsg = ''; reload(); };
    if ($('refresh')) $('refresh').onclick = () => loadOverview(true);
    if (st.user && st.key && !ov) loadOverview(false);
  },
};

async function loadOverview(refresh) {
  const d = await api.overview(refresh);
  if (d.error === 'badKey') { st.key = false; raMsg = t('badKey'); }
  else ov = d;
  if (current() === raItem) redraw();
}

// Mientras el elemento esté abierto, pide `load` cada `ms` y redibuja (sala actual, salud del hub, amigos).
function live(item, load, ms = 2000) {
  item.data = null;
  item.bind = () => { // redraw() la vuelve a llamar: `polling` evita lanzar dos bucles
    if (item.polling) return;
    item.polling = true;
    const tick = async () => {
      if (current() !== item) { item.polling = false; return; }
      item.data = await load();
      if (current() !== item) { item.polling = false; return; }
      redraw();
      setTimeout(tick, ms);
    };
    tick();
  };
  return item;
}
// Social › Amigos: los seguidos mutuos en RA y su presencia (la que GB5 manda a RA).
// ponytail: hasta 30 amigos, una consulta a RA por amigo y minuto; "en VedaHub" e invitaciones esperan al servidor.
async function loadFriends() {
  if (!st.user || !st.key) return { error: 'f_need' };
  const f = await getJSON('/api/friends');
  if (f.error) return f;
  const mutual = (f.Results || []).filter(x => x.IsFollowingMe).slice(0, 30);
  return { list: await Promise.all(mutual.map(x => getJSON('/api/friend?u=' + encodeURIComponent(x.User)))) };
}
const friendsItem = live({ i: 'user-heart', n: () => t('friends'), render: () => ra.friends(friendsItem.data) }, loadFriends, 60000);

const kv = (k, v) => `<div class=r><span class="grow m">${esc(k)}</span><span>${esc(v)}</span></div>`;

const netItem = live({ i: 'users', n: () => t('room_now'), render() {
  const d = netItem.data;
  const head = `<div class=title>${esc(t('room_now'))}</div>`;
  if (!d) return head + `<p class=m>${esc(t('loading'))}</p>`;
  if (d.error || !d.listening) return head + `<p class=error>${esc(t('n_off'))}</p>`;
  const role = { none: 'n_none', host: 'n_host', guest: 'n_guest' }[d.role] || 'n_none';
  // Juego: título e icono (badge_name de RA) los manda GB5 al hostear; si no, sólo el sistema.
  const game = d.role == 'none' ? '' : `<div class=r>${d.icon ? `<img class=img src="${MEDIA}/Images/${esc(d.icon)}.png" alt="">` : ''}` +
    `<div class=grow>${esc(d.title || d.sys.toUpperCase())}<div class=sm>${esc(d.sys.toUpperCase())}</div></div></div>`;
  return head + game + kv(t('n_state'), t(role)) +
    (d.role == 'none' ? '' : kv(d.role == 'host' ? t('n_addr') : t('n_joined'), d.addr)) +
    (d.players.length ? `<div class=h>${esc(t('n_players'))} · ${d.players.length}${d.max ? ' / ' + d.max : ''}</div>` + d.players.map(p =>
      kv(`J${p.player + 1}`, p.name + (p.player == d.you ? ` (${t('n_you')})` : ''))).join('') : '') +
    `<p class="m small">${esc(t('n_howto'))}</p>`;
} }, api.net);

const aboutItem = live({ i: 'info-circle', n: () => t('about'), render() {
  const h = aboutItem.data;
  const up = h?.uptime != null ? `${Math.floor(h.uptime / 3600)} h ${Math.floor(h.uptime / 60) % 60} min` : '…';
  return `<div class=title>Veda Hub</div>` + kv(t('version'), st.version || '?') + kv(t('uptime'), up) +
    kv(t('bus'), h ? t(h.net ? 'on' : 'off') : '…') + `<div class=r><code>/health</code><span class="grow"></span><code>/api/net</code></div>`;
} }, api.health);

const C = [
  { n: 'c_social', i: 'users', it: [raItem, friendsItem] },
  { n: 'c_play', i: 'device-gamepad-2', it: [netItem, ...[['list', 'rooms'], ['plus', 'host'], ['key', 'code'], ['home-signal', 'lan']]
    .map(([i, n]) => ({ i, n: () => t(n), render: () => soon(t('soon_play')) }))] },
  { n: 'c_servers', i: 'server', it: [['shield-check', 'relay'], ['plus', 'add']]
    .map(([i, n]) => ({ i, n: () => t(n), render: () => soon(t('soon_servers')) })) },
  { n: 'c_settings', i: 'settings', it: [
    { i: 'palette', n: () => t('theme'),
      render: () => `<div class=title>${esc(t('theme'))}</div><div class=pg>` + Object.entries(P).map(([n, v]) =>
        `<button class="pc f${n == pal ? ' on' : ''}" data-p="${esc(n)}" style="background:${v.bg};color:${v.tx}">${esc(n)}` +
        `<span>${[v.pn, v.ac, v.a2, v.mu].map(x => `<i style="background:${x}"></i>`).join('')}</span></button>`).join('') + '</div>' },
    { i: 'layout-navbar', n: () => t('start_tab'),
      render: () => `<div class=title>${esc(t('start_tab'))}</div>` + [...C.map((x, j) => [String(j), t(x.n)]), ['last', t('last')]]
        .map(([v, label]) => `<div class="r f radio${pref.get('start', '0') == v ? ' on' : ''}" data-v="${v}"><i class=dot></i><span class=grow>${esc(label)}</span></div>`).join('') },
    { i: 'code', n: () => t('apps'),
      render: () => `<div class=title>${esc(t('apps'))}</div><p class=m>${esc(t('apps_help'))}</p>` +
        ['/session?u=<id>', 'POST /dorequest', '/badge?u=<badge>', '/cheats?s=gba|gb|gbc&f=<file>.cht', '/health', '/api/net'].map(x => `<div class=r><code>${esc(x)}</code></div>`).join('') },
    aboutItem,
  ] },
];

// ---------- Shell ----------

const tv = $('tv'), strip = $('strip'), list = $('items'), det = $('det'), hint = $('hint');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches, N = C.length;
const em = () => parseFloat(getComputedStyle(tv).fontSize);
let c = 0, k = 0, pal = 'Rosé Pine', zone = 'list', fi = 0;
const current = () => C[c].it[k];

const anim = (el, kf, ms) => { if (!RM && el.animate) el.animate(kf, { duration: ms, easing: 'cubic-bezier(.22,.9,.24,1)' }); };
const bounce = (el, x, y) => anim(el, [{ transform: 'none' }, { transform: `translate(${x}px,${y}px)` }, { transform: 'none' }], 200);
let tt;
function toast(text) { $('toast').textContent = text; $('toast').classList.add('show'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('show'), 1400); }

function setPal(n) { if (!P[n]) n = 'Rosé Pine'; pal = n; for (const [a, v] of Object.entries(P[n])) tv.style.setProperty('--' + a, v); }

// Carrusel: cada categoría se coloca por su distancia circular a la activa (-1 = la anterior, a la izquierda).
// La que salta de un extremo al otro se recoloca sin transición y entra con un fundido.
const slot = j => { const d = (j - c + N) % N; return d == N - 1 ? -1 : d; };
function focusCat(dir) {
  const cw = 7 * .9 * em(), x0 = 6.5 * em() - cw / 2; // centrada sobre la columna de elementos (13em)
  [...strip.children].forEach((el, j) => {
    const d = slot(j), first = el._d == null, jump = !first && Math.abs(d - el._d) > 1;
    el._d = d;
    if (first || jump) el.style.transition = 'none'; // primera vez o salto de extremo a extremo: sin deslizar
    el.style.transform = `translateX(${x0 + d * cw}px) scale(${d == 0 ? 1.12 : .88})`; // directo: WebKit viejo no anima var() en transform
    if (first || jump) { el.offsetWidth; el.style.transition = ''; }
    if (jump) anim(el, [{ opacity: 0 }, { opacity: d < 0 ? .2 : .5 }], 300);
    el.classList.toggle('on', d == 0);
    el.style.opacity = d < 0 ? .2 : '';
  });
  pref.set('last', c);
  k = 0;
  list.innerHTML = C[c].it.map((x, j) => `<div class=it data-j=${j}>${ico(x.i)}${esc(x.n())}</div>`).join('');
  focusItem();
  // La entrada lateral conserva el translateY de la fila ancla (si no, la lista salta arriba y vuelve a bajar).
  const y = list.style.transform;
  if (dir) anim(list, [{ opacity: 0, transform: `translateX(${dir * 24}px) ${y}` }, { opacity: 1, transform: y }], 380);
}

function focusItem() {
  const ih = list.firstChild.offsetHeight;
  [...list.children].forEach((el, j) => { el.classList.toggle('on', j == k); el.style.opacity = j == k ? 1 : Math.max(.25, 1 - Math.abs(j - k) * .18); });
  const anchor = Math.min(2, Math.floor(list.parentNode.clientHeight / ih / 3)); // fila ancla: 2, o menos si cabe poco
  list.style.transform = `translateY(${(anchor - k) * ih}px)`;
  redraw();
  det.scrollTop = 0;
  anim(det, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 300);
}

// Vuelve a pintar el detalle del elemento actual (p. ej. al llegar datos) sin perder el foco si se puede.
function redraw() {
  const it = current();
  det.innerHTML = it.render();
  it.bind?.();
  if (zone == 'det') { if (fs().length) { fi = Math.min(fi, fs().length - 1); mark(); } else updHint(); }
}

// Otra vez /api/state (tras login/logout/key) y redibujo.
async function reload() {
  st = await api.state();
  showTop();
  redraw();
  if (zone == 'det' && fs().length) { fi = 0; mark(); }
}

function showTop() {
  const addr = $('addr');
  addr.hidden = !st.ip;
  addr.textContent = `http://${st.ip}:${st.port}`;
  addr.title = t('addr');
  $('who').textContent = st.ps5user ? t('ps5user', st.ps5user) : '';
}

// ---------- Foco: 'list' (columna) o 'det' (panel). En 'det' se navega entre los .f por posición en pantalla ----------

const fs = () => [...det.querySelectorAll('.f')], cur = () => fs()[fi];

function setZone(z) {
  zone = z;
  tv.classList.toggle('indet', z == 'det');
  fs().forEach(x => x.classList.remove('foc'));
  if (document.activeElement?.tagName == 'INPUT') document.activeElement.blur();
  if (z == 'det' && fs().length) { fi = Math.max(0, fs().findIndex(x => x.matches('.on'))); mark(); }
  if (z == 'list') tv.focus();
  updHint();
}

function updHint() {
  const e = zone == 'det' && cur();
  hint.textContent = t(zone == 'list' ? 'h_list' : !e ? 'h_scroll' : e.matches('.opt') ? 'h_opt' : 'h_det');
}

function mark() {
  fs().forEach((x, j) => x.classList.toggle('foc', j == fi));
  const e = cur();
  if (fi == 0) det.scrollTop = 0;
  const r = e.getBoundingClientRect(), d = det.getBoundingClientRect();
  if (r.top < d.top + 8) det.scrollTop -= d.top + 8 - r.top;
  else if (r.bottom > d.bottom - 8) det.scrollTop += r.bottom - d.bottom + 8;
  updHint();
}

// Navegación espacial: el .f más cercano en la dirección pedida (la desviación lateral pesa x3). -1 si no hay.
function near(dx, dy) {
  const a = cur().getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = -1, bs = Infinity;
  fs().forEach((e, j) => {
    if (j == fi) return;
    const b = e.getBoundingClientRect(), ex = b.left + b.width / 2 - ax, ey = b.top + b.height / 2 - ay, main = dx ? ex * dx : ey * dy;
    if (main <= 1) return;
    const s = main + 3 * (dx ? Math.abs(ey) : Math.abs(ex));
    if (s < bs) { bs = s; best = j; }
  });
  return best;
}

function activate(e) {
  if (e.matches('.pc')) { setPal(e.dataset.p); pref.set('theme', pal); fs().forEach(x => x.classList.toggle('on', x === e)); }
  else if (e.matches('.radio')) { pref.set('start', e.dataset.v); fs().forEach(x => x.classList.toggle('on', x === e)); }
  else if (e.tagName == 'INPUT') e.focus(); // en la PS5 abre el teclado
  else e.click();
}

strip.onclick = e => {
  const b = e.target.closest('.cat');
  if (!b || +b.dataset.j == c) return;
  const d = slot(+b.dataset.j) < 0 ? -1 : 1;
  c = +b.dataset.j; setZone('list'); focusCat(d);
};
list.onclick = e => { const b = e.target.closest('.it'); if (b) { k = +b.dataset.j; setZone('list'); focusItem(); } };
det.onclick = e => {
  const b = e.target.closest('.f');
  if (!b) return;
  if (zone != 'det') setZone('det');
  fi = fs().indexOf(b); mark();
  if (b.matches('.pc,.radio')) activate(b);
};

// Una tecla: ← → ↑ ↓ (flechas o cruceta), Enter = ✕, Escape/Retroceso = ○.
function press(key) {
  if (key == 'back') { if (zone == 'det') setZone('list'); return; }
  if (key == 'ok') { if (zone == 'list') setZone('det'); else if (cur()) activate(cur()); return; }
  const [dx, dy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[key];
  if (zone == 'det') {
    if (!cur()) { if (dy) det.scrollBy({ top: dy * 80, behavior: RM ? 'auto' : 'smooth' }); else if (dx < 0) setZone('list'); return; }
    const n = near(dx, dy);
    if (n < 0) return dx < 0 ? setZone('list') : bounce(cur(), dx * 4, dy * 4);
    if (document.activeElement?.tagName == 'INPUT') document.activeElement.blur();
    fi = n; mark(); return;
  }
  if (dx) { c = (c + dx + N) % N; focusCat(dx); return; }
  const n = k + dy;
  if (n < 0 || n >= C[c].it.length) return bounce(list, 0, -dy * 6);
  k = n; focusItem();
}

const KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', Escape: 'back', Backspace: 'back' };
let padAt = 0; // si la cruceta llega por Gamepad API y también como tecla, cuenta una vez
document.addEventListener('keydown', e => {
  const key = KEYS[e.key];
  if (!key || Date.now() - padAt < 80) return;
  if (e.target.tagName == 'INPUT') {
    // Escribiendo: ← → Enter y Retroceso son del campo (Enter manda el formulario).
    if (!['up', 'down'].includes(key) && e.key != 'Escape') return;
    e.target.blur();
  }
  if (e.target.tagName == 'A' && key == 'ok') return; // el enlace se abre solo
  e.preventDefault();
  press(key);
});

// Mando por Gamepad API (si el navegador lo da): cruceta 12-15, ✕ = 0, ○ = 1.
const PAD = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'ok', 1: 'back' };
let padPrev = {};
function pollPad() {
  const g = navigator.getGamepads?.()[0];
  if (g) for (const b in PAD) {
    const down = g.buttons[b]?.pressed;
    if (down && !padPrev[b]) { padAt = Date.now(); press(PAD[b]); }
    padPrev[b] = down;
  }
  requestAnimationFrame(pollPad);
}

async function start() {
  st = await api.state();
  await useLang(st.lang);
  if (st.error) toast(t('network'));
  setPal(pref.get('theme', 'Rosé Pine'));
  const s = pref.get('start', '0');
  c = s == 'last' ? +pref.get('last', 0) % N : +s % N || 0;
  strip.innerHTML = C.map((x, j) => `<button class=cat data-j=${j}>${ico(x.i)}${esc(t(x.n))}</button>`).join('');
  showTop();
  focusCat(0);
  setZone('list');
  if (navigator.getGamepads) pollPad();
}

start();
