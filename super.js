// Super Rugby Pacific predictor: one top-bar tab, the same season as the Super
// Rugby Universe.
//
// Twelve clubs, 14 rounds (everyone once, then three Derby Rounds), real bonus
// points, then the top six, in one of two formats: 1v6, 2v5, 3v4 with the three
// winners and the best-placed loser into the semis, or the top two straight to
// the semis with 3v6 and 4v5 first. The fixture and the finals rules come from
// universe.js (UNIVERSE_CONFIG.super) and the games from sim.js, so a sim here
// plays exactly like a Universe game.
//
// Only points are typed. The half-time score and the tries behind a score come
// from the play-by-play sim.js builds for it (the match centre shows the same
// one), so they always fit the points, vary from game to game, and stay put
// once they're set. The half-time score decides the bonus point: one for the
// side in front at the break, as in the Universe. Seasons archived before
// 2026-12-18 keep the old bonus points (three more tries, or losing by 7 or
// less): S.bonusRule 'tries'.
//
// The page itself is league-tab.js, which the NBA uses too. index.html gives it
// a panel (#super-content) and calls window.SuperRugby.render() when the tab
// opens. Everything is saved under lp_super.
(function () {
'use strict';

const LS = () => window.LadderSim;
const LU = () => window.LadderUniverse;
const LT = window.LeagueTab;
const scfg = () => LU().UNIVERSE_CONFIG.super;

// The two finals formats (S.finalsFormat; none stored is 'lucky').
const FORMATS = {
  lucky: {
    name: 'Lucky loser', blurb: 'Three winners and the best-placed loser make the semis.', first: ['QF1', 'QF2', 'QF3'],
    games: { QF1: '1 v 6', QF2: '2 v 5', QF3: '3 v 4', SF1: 'Best v lucky loser', SF2: 'Other winners' },
  },
  top2: {
    name: '2027 format', blurb: 'The top two go straight to the semis; 3v6 and 4v5 are knockouts.', first: ['QF1', 'QF2'],
    games: { QF1: '3 v 6', QF2: '4 v 5', SF1: '1 v lowest winner', SF2: '2 v best winner' },
  },
};
const formatId = S => (FORMATS[S.finalsFormat] ? S.finalsFormat : 'lucky');
const stages = S => [
  { name: 'Qualifying Finals', games: FORMATS[formatId(S)].first },
  { name: 'Semi-finals', games: ['SF1', 'SF2'] },
  { name: 'Grand Final', games: ['GF'] },
];
// Short enough for the ladder and the scorecards.
const nick = t => (t === 'Melbourne Rebels' ? 'Rebels' : t);

const has = v => v != null && v !== '';
// Both sides' tries, or null until they're there (and possible for the points).
function tries(s) {
  return has(s.ht) && has(s.at) && s.ht * 5 <= +s.home && s.at * 5 <= +s.away ? { home: +s.ht, away: +s.at } : null;
}
// The half-time score, or null until it's there.
function half(s) {
  return has(s.h1) && has(s.a1) ? { home: +s.h1, away: +s.a1 } : null;
}
const oldRule = S => S.bonusRule === 'tries';
const rule = S => (oldRule(S) ? LU().SUPER_TRIES_LADDER : scfg().ladder);
function bonus(S, s) {
  if (oldRule(S)) return LU().bonusPoints(LU().SUPER_TRIES_LADDER, { home: +s.home, away: +s.away }, tries(s));
  const h = half(s), n = rule(S).bonus.halfTimeLead;
  return { home: h && h.home > h.away ? n : 0, away: h && h.away > h.home ? n : 0 };
}

function rows(S, results) {
  const pts = rule(S), by = {};
  S.teams.forEach(t => { by[t] = { team: t, name: nick(t), p: 0, w: 0, l: 0, d: 0, f: 0, a: 0, diff: 0, bp: 0, pts: 0, form: [] }; });
  results.forEach(({ g, s, h, a }) => {
    const H = by[g.home], A = by[g.away];
    H.p++; A.p++; H.f += h; H.a += a; A.f += a; A.a += h;
    if (h === a) { [H, A].forEach(x => { x.d++; x.pts += pts.draw; x.form.push('D'); }); }
    else {
      const [W, L] = h > a ? [H, A] : [A, H];
      W.w++; L.l++; W.pts += pts.win; W.form.push('W'); L.form.push('L');
    }
    const b = bonus(S, s);
    H.bp += b.home; H.pts += b.home; A.bp += b.away; A.pts += b.away;
  });
  const list = Object.values(by);
  list.forEach(r => { r.diff = r.f - r.a; });
  return list.sort((x, y) => y.pts - x.pts || y.w - x.w || y.diff - x.diff || x.team.localeCompare(y.team));
}

function ladderHTML(list, S, ui) {
  const top2 = formatId(S) === 'top2';
  const c = k => r => LT.cell(r[k]);
  return LT.ladderTable(ui, 'Super Rugby Pacific Ladder', [
    ['P', 32, c('p')], ['W', 32, c('w')], ['L', 32, c('l')], ['D', 32, c('d')], ['BP', 34, c('bp')], ['F', 44, c('f')], ['A', 44, c('a')],
    ['PD', 50, r => LT.signed(r.diff)], ['STREAK', 60, r => LT.streakCell(r.form)], ['PTS', 42, r => `<div class="ladder-pts">${r.pts}</div>`],
  ], list, p => (top2 && p <= 2 ? 'top4' : p <= 6 ? 'top8' : ''), [6]) +
    `<div class="lt-key">Top 6 make the finals${top2 ? ', and the top 2 go straight to the semis' : ''}. Win 4, draw 2. ${oldRule(S) ? 'Bonus points (BP): 1 for scoring three or more tries than the other side, 1 for losing by 7 or less.' : 'Bonus point (BP): 1 for leading at half time.'}</div>`;
}

window.SuperRugby = LT.create({
  key: 'lp_super', sport: 'super', rootId: 'super-inner', seasonKey: 'superManual',
  title: 'Super Rugby Pacific', short: 'Super Rugby', finalsName: 'Finals', champName: 'Champions', finalName: 'Grand Final', topNote: 'Finished top of the ladder',
  league: scfg,
  clubs: () => window.superClubs(),
  nick,
  // The Universe's own fixture, Derby Rounds and all, without its calendar.
  fixture: (teams, seed) => LU().planSeason({ sport: 'super', teams, n: 1, day0: 0, seed }).rounds.map(r => r.map(g => ({ home: g.home, away: g.away }))),
  // The first season starts from the real 2026 one (the Rebels from 2024, their last).
  seeds: teams => LU().realWorldTalent('super', teams),
  // SIM_CONFIG with the Universe's Super Rugby tweaks on top.
  simCfg() {
    const base = LS().SIM_CONFIG;
    return Object.assign({}, base, { super: Object.assign({}, base.super, scfg().sim) });
  },
  draws: true, cut: 6, ladderNews: true,
  points: rule,
  races: S => scfg().finalsFormats[formatId(S)] && scfg().finalsFormats[formatId(S)].races || LU().RACES.super,
  rows, ladderHTML, stages,
  matchup: (S, id, order, results) => LU().finalMatchupFor(Object.assign({}, scfg(), scfg().finalsFormats[formatId(S)]), id, order, results),
  gameName: (S, id) => (id === 'GF' ? 'Grand Final' : FORMATS[formatId(S)].games[id]),
  gameMeta: (S, id) => stages(S).find(s => s.games.includes(id)).name.replace(/s$/, ''),
  bracket: S => [{ title: '', cols: stages(S) }],
  roundName: (S, r) => (r >= 11 ? 'Derby Round' : ''),
  periodName: p => ({ '1H': '1st half', '2H': '2nd half', GP: 'Golden point' })[p.label] || p.label,
  incomplete: s => !tries(s) || !half(s),
  complete(s, tl) {
    const ft = tl.periods[tl.periods.length - 1].score, h1 = tl.periods[0].score;
    if (!tries(s)) { s.ht = ft.home.tries; s.at = ft.away.tries; }
    if (!half(s)) { s.h1 = h1.home.points; s.a1 = h1.away.points; }
  },
  note(S, g, s, ui) {
    const t = tries(s), h = half(s), b = bonus(S, s), out = [];
    if (s.gp) out.push('Golden point');
    if (h && !oldRule(S)) out.push(`HT ${h.home}–${h.away}`);
    if (t) out.push(`Tries ${t.home}–${t.away}`);
    if (!g.id) {   // a season game: finals carry no points
      if (b.home) out.push(`${ui.club(g.home).abbr} +${b.home} BP`);
      if (b.away) out.push(`${ui.club(g.away).abbr} +${b.away} BP`);
    }
    return out.join(' · ');
  },
  finalsTools: S => `<div class="lt-tools">${Object.keys(FORMATS).map(k =>
    `<button type="button" class="design-toggle-btn${formatId(S) === k ? ' active' : ''}" data-lt="tool" data-v="${k}" aria-pressed="${formatId(S) === k}">${FORMATS[k].name}</button>`).join('')}<span>${FORMATS[formatId(S)].blurb}</span></div>`,
  onTool(S, v) {
    if (v === formatId(S)) return false;
    // Scores stay with the two sides that played, so a final both formats share
    // keeps its score.
    if (Object.keys(S.finals).length && !confirm('Change the finals format? Finals scores that no longer fit drop out.')) return false;
    if (v === 'lucky') delete S.finalsFormat; else S.finalsFormat = v;
    return true;
  },
});
})();
