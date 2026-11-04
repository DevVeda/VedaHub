// RetroAchievements en el panel de detalle (Social › RetroAchievements): login, Web API Key y overview.
// Sólo devuelve HTML (lo prueba tests/page.test.mjs); los eventos los pone hub.js. Usa lib.js.
// Todo dato de RA pasa por esc(). Los enfocables llevan .f (ver CLAUDE.md, "Enfocables del panel de detalle").

const MEDIA = 'https://media.retroachievements.org';
const SETTINGS = 'https://retroachievements.org/settings';

const ra = {
  error: msg => msg ? `<p class=error>${esc(msg)}</p>` : '',
  tile: (value, label) => `<div><b>${esc(value)}</b><span class=sm>${esc(label)}</span></div>`,
  tiles: (...tiles) => `<div class=tiles>${tiles.join('')}</div>`,
  h: title => `<div class=h>${esc(title)}</div>`,
  list: (title, rows) => ra.h(title) + (rows.length ? rows.join('') : `<div class="r m">${esc(t('empty'))}</div>`),
  // Fila enfocable (sólo para recorrer el overview con el mando). opts: { right, progress (0..1), gold }
  row: (img, title, detail, opts = {}) =>
    `<div class="r f"><img class=img src="${MEDIA}${esc(img)}" alt="" loading=lazy><div class=grow>` +
    `<span${opts.gold ? ' class=gold' : ''}>${esc(title)}</span><div class=sm>${esc(detail)}</div>` +
    (opts.progress != null ? `<div class=pb><i style="width:${Math.round(opts.progress * 100)}%"></i></div>` : '') +
    `</div>${opts.right ? `<span class=sm>${esc(opts.right)}</span>` : ''}</div>`,

  login: msg => `<div class=title>RetroAchievements</div>${ra.error(msg)}<form id=login-form class=form>
    <input class=f name=u placeholder="${esc(t('user'))}" autocomplete=username required>
    <input class=f name=p type=password placeholder="${esc(t('pass'))}" autocomplete=current-password required>
    <button class="bt f">${esc(t('login'))}</button></form>`,

  key: msg => `<div class=title>RetroAchievements</div>${ra.error(msg)}
    <p class=m>${esc(t('keyHelp'))} <a class=f href="${SETTINGS}" target=_blank rel=noopener>retroachievements.org/settings</a></p>
    <form id=key-form class=form><input class=f name=k placeholder="${esc(t('keyPh'))}" autocomplete=off required>
    <button class="bt f">${esc(t('save'))}</button></form>${ra.buttons(false)}`,

  buttons: hasKey => `<div class=btns>${hasKey ? `<button class="bt f" id=refresh>${esc(t('refresh'))}</button>` : ''}` +
    `<button class="bt f" id=logout>${esc(t('logout'))}</button></div>`,

  // d = respuesta de /api/overview (null mientras carga).
  overview(me, d) {
    const s = d?.summary;
    const hero = `<div class=hero><img class=av src="${MEDIA}/UserPic/${esc(me)}.png" alt=""><div>` +
      (s?.MemberSince ? `<div class=sm>${esc(t('since', String(s.MemberSince).slice(0, 4)))}</div>` : '') +
      `<div class=username>${esc(me)}</div>${s?.Motto ? `<div class="m motto">“${esc(s.Motto)}”</div>` : ''}</div></div>`;
    if (!d) return hero + `<p class=m>${esc(t('loading'))}</p>`;
    return hero + ra.error(d.error && t(d.error)) + [
      s && ra.stats(s), s && ra.nowPlaying(s), d.awards && ra.awards(d.awards), s && ra.recentGames(s),
      s && ra.latestAchievements(s), d.aotw?.Achievement && ra.achievementOfTheWeek(me, d.aotw),
      d.wtp?.Results && ra.wantToPlay(d.wtp.Results),
    ].filter(Boolean).join('') + ra.buttons(true);
  },

  stats(s) {
    const rankLabel = s.Rank && s.TotalRanked ? t('top', Math.max(1, Math.ceil(s.Rank / s.TotalRanked * 100))) : t('rank');
    // RetroPoints (TotalTruePoints) sólo cuentan logros hardcore: quien juega en softcore los ve en TotalSoftcorePoints.
    return ra.tiles(ra.tile(num(s.TotalPoints), t('hc')), ra.tile(num(s.TotalSoftcorePoints), t('sc')), ra.tile(num(s.TotalTruePoints), t('rp')),
      ra.tile(s.Rank ? '#' + num(s.Rank) : '—', rankLabel));
  },

  // Presencia sólo si RA la actualizó hace poco: si no, es de una partida vieja.
  fresh: s => !!s.RichPresenceMsg && Date.now() - utc(s.RichPresenceMsgDate) < 15 * 60000,
  nowPlaying(s) {
    return ra.fresh(s) ? `<div class=np><div class=sm>${esc(t('now'))}</div>${esc(s.RichPresenceMsg)}</div>` : '';
  },

  // Social › Amigos. d = null (cargando), { error } o { list: resúmenes de RA de los amigos }.
  friends(d) {
    const head = `<div class=title>${esc(t('friends'))}</div>`;
    if (!d) return head + `<p class=m>${esc(t('loading'))}</p>`;
    if (d.error) return head + ra.error(t(d.error));
    const when = s => utc(s.RichPresenceMsgDate) || 0;
    const list = d.list.filter(s => s.User).sort((a, b) => when(b) - when(a));
    const row = s => ra.row(s.UserPic || `/UserPic/${s.User}.png`, s.User,
      [s.LastGame?.Title, ra.fresh(s) && s.RichPresenceMsg].filter(Boolean).join(' · '), { right: ra.fresh(s) ? '' : ago(s.RichPresenceMsgDate) });
    return head + ra.list(t('f_on'), list.filter(ra.fresh).map(row)) + ra.list(t('f_off'), list.filter(s => !ra.fresh(s)).map(row)) +
      `<p class="m small">${esc(t('f_help'))} <a class=f href="https://retroachievements.org" target=_blank rel=noopener>retroachievements.org</a></p>`;
  },

  awards(a) {
    const beaten = (a.BeatenHardcoreAwardsCount || 0) + (a.BeatenSoftcoreAwardsCount || 0);
    return ra.h(t('awards')) + ra.tiles(ra.tile(num(a.MasteryAwardsCount), t('mastered')),
      ra.tile(num(beaten), t('beaten')), ra.tile(num(a.CompletionAwardsCount), t('completed')));
  },

  recentGames(s) {
    return ra.list(t('recent'), (s.RecentlyPlayed || []).map(g => {
      const a = s.Awarded?.[g.GameID] || {};
      const got = Math.max(a.NumAchieved || 0, a.NumAchievedHardcore || 0);
      const total = a.NumPossibleAchievements || g.AchievementsTotal || 0;
      return ra.row(g.ImageIcon, g.Title, `${g.ConsoleName} · ${t('ach', got, total)}`, { progress: total ? got / total : 0 });
    }));
  },

  // RecentAchievements viene agrupado { juego: { logro: … } }: se aplana y se ordena por fecha.
  latestAchievements(s) {
    const list = Object.values(s.RecentAchievements || {}).flatMap(Object.values)
      .sort((a, b) => String(b.DateAwarded).localeCompare(String(a.DateAwarded))).slice(0, 7);
    return ra.list(t('latest'), list.map(a =>
      ra.row(`/Badge/${a.BadgeName}.png`, a.Title, `${a.GameTitle} · ${ago(a.DateAwarded)}`, { right: `${a.Points} ${t('pts')}`, gold: true })));
  },

  achievementOfTheWeek(me, w) {
    const a = w.Achievement, mine = (w.Unlocks || []).some(u => u.User === me);
    const detail = mine ? t('got') : `${w.Game?.Title} · ${w.Console?.Title}`;
    return ra.h(t('aotw')) + ra.row(`/Badge/${a.BadgeName}.png`, a.Title, detail, { right: `${a.Points} ${t('pts')}`, gold: true }) +
      (a.Description ? `<div class="m small">${esc(a.Description)}</div>` : '');
  },

  wantToPlay(list) {
    return ra.list(t('wtp'), list.map(g =>
      ra.row(g.ImageIcon, g.Title, `${g.ConsoleName} · ${t('achN', g.AchievementsPublished)}`, { right: `${g.PointsTotal} ${t('pts')}` })));
  },
};
