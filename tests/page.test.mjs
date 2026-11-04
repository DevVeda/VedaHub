// Prueba las páginas sin navegador (DOM y servidor falsos), en inglés o en español.
//   node tests/page.test.mjs en|es   (o make test)
import fs from 'fs';

const lang = process.argv[2];
const now = new Date().toISOString().slice(0, 19).replace('T', ' ');

// Los archivos de idioma de verdad, como los sirve el ELF.
const LANGS = Object.fromEntries(fs.readdirSync('web/lang').map(f => [`/lang/${f}`, JSON.parse(fs.readFileSync(`web/lang/${f}`, 'utf8'))]));

// Carga lib.js + la página con un DOM mínimo (getElementById) y fetch contestando `responses`.
async function load(page, responses) {
  responses = { ...LANGS, ...responses };
  const els = {};
  const node = () => ({ innerHTML: '', textContent: '', className: '', appendChild: c => c });
  globalThis.document = { getElementById: id => els[id] ??= node(), documentElement: {}, createElement: node };
  globalThis.fetch = async url => ({ json: async () => structuredClone(responses[url.split('?')[0]] ?? { error: 'no existe' }) }); // como el 404 del servidor
  const code = ['web/lib.js', page].map(f => fs.readFileSync(f, 'utf8')).join('\n');
  (0, eval)(code.replace(/\nconst /g, '\nvar ')); // global como en el navegador; const → var para recargar
  await new Promise(r => setTimeout(r, 20));
  return els;
}

function expect(ok, what) {
  if (!ok) throw new Error(`${lang}: ${what}`);
}

// ---------- Hub ----------
// ra.js (overview de RA en el panel de detalle): sólo HTML, sin DOM. El shell XMB (hub.js) se prueba en el navegador.
await load('web/ra.js', {});
await useLang(lang);
const d = {
  error: '',
  summary: {
    Motto: 'hi <b>', MemberSince: '2013-05-01 00:00:00', TotalPoints: 12480, TotalSoftcorePoints: 777, TotalTruePoints: 31902, Rank: 4616, TotalRanked: 45654,
    RichPresenceMsg: 'Green Hill <x>', RichPresenceMsgDate: now,
    RecentlyPlayed: [{ GameID: 1, Title: 'Sonic', ConsoleName: 'Genesis', ImageIcon: '/Images/1.png', AchievementsTotal: 25 }],
    Awarded: { 1: { NumAchieved: 18, NumAchievedHardcore: 18, NumPossibleAchievements: 25 } },
    RecentAchievements: { 1: {
      9: { Title: 'Ring', GameTitle: 'Sonic', BadgeName: '108302', Points: 10, DateAwarded: '2020-01-01 00:00:00' },
      8: { Title: 'Newer', GameTitle: 'Sonic', BadgeName: '1', Points: 5, DateAwarded: now } } },
  },
  awards: { MasteryAwardsCount: 3, BeatenHardcoreAwardsCount: 2, BeatenSoftcoreAwardsCount: 1, CompletionAwardsCount: 4 },
  aotw: { Achievement: { Title: 'AOTW', BadgeName: '5', Points: 25 }, Game: { Title: 'Mario' }, Console: { Title: 'NES' }, Unlocks: [{ User: 'Scott' }] },
  wtp: { Results: [{ Title: 'Zelda', ConsoleName: 'NES', ImageIcon: '/Images/2.png', AchievementsPublished: 40, PointsTotal: 400 }] },
};
const html = ra.overview('Scott', d);
const must = lang === 'es'
  ? ['Jugando ahora', 'Últimos logros', 'Desbloqueado ✓', 'Dominados', 'Quiero jugar', '18 / 25 logros', 'Miembro desde 2013', 'id=logout', 'Puntos SC', '777']
  : ['Playing now', 'Latest achievements', 'Unlocked ✓', 'Mastered', 'Want to play', '18 / 25 achievements', 'Member since 2013', 'id=logout', 'Softcore pts', '777'];
for (const m of must) expect(html.includes(m), `falta "${m}"`);
expect(!html.includes('<x>') && !html.includes('hi <b>') && html.includes('hi &#60;b&#62;'), 'texto de RA sin escapar');
expect(html.indexOf('Newer') < html.indexOf('Ring'), 'logros fuera de orden');
expect(ra.login('').includes('login-form') && ra.key('').includes('key-form'), 'faltan los formularios');
expect(ra.overview('Scott', null).includes(t('loading')), 'falta "cargando"');
// Amigos: con presencia reciente van a "Jugando ahora"; el resto a "Desconectados", el más reciente primero.
const fh = ra.friends({ list: [
  { User: 'Old', RichPresenceMsg: 'x', RichPresenceMsgDate: '2020-01-01 00:00:00' },
  { User: 'Ana', RichPresenceMsg: 'Route <1>', RichPresenceMsgDate: now, LastGame: { Title: 'Emerald' } },
  { User: 'Kai', RichPresenceMsg: 'y', RichPresenceMsgDate: '2024-01-01 00:00:00' },
  { error: 'no existe' } ] });
expect(fh.indexOf('Ana') < fh.indexOf(t('f_off')) && fh.indexOf(t('f_off')) < fh.indexOf('Kai') && fh.indexOf('Kai') < fh.indexOf('Old'), 'amigos fuera de su grupo');
expect(fh.includes('Emerald · Route &#60;1&#62;') && !fh.includes('Route <1>'), 'presencia del amigo');
expect(ra.friends({ error: 'f_need' }).includes(t('f_need')), 'amigos sin key');

// ---------- App de prueba ----------
const on = await load('web/test.js', { '/api/state': { lang, user: 'Scott' } });
expect(on.status.textContent === (lang === 'es' ? 'Loggeado: ' : 'Logged in: '), 'test: con sesión');
const off = await load('web/test.js', { '/api/state': { lang, user: '' } });
expect(off.status.textContent === (lang === 'es' ? 'No loggeado' : 'Not logged in'), 'test: sin sesión');

// ---------- Idioma sin archivo: inglés ----------
const fr = await load('web/test.js', { '/api/state': { lang: 'fr', user: '' } });
expect(fr.status.textContent === 'Not logged in', 'idioma sin archivo no cae a inglés');

console.log(lang, 'ok');
