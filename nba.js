// NBA predictor: one top-bar tab, the same season as the NBA Universe.
//
// A 41-game season (every side plays once a round), East and West standings,
// then single-game playoffs: a play-in for 7th to 10th in each conference,
// 1v8 / 2v7 / 3v6 / 4v5, the conference semis and finals, the NBA Finals.
// The fixture comes from universe.js (UNIVERSE_CONFIG.nba) and the games from
// sim.js, so a sim here plays exactly like a Universe game.
//
// The page itself is league-tab.js, which Super Rugby uses too. index.html
// gives it a panel (#nba-content) and calls window.NBA.render() when the tab
// opens. Everything is saved under lp_nba.
(function () {
'use strict';

const LS = () => window.LadderSim;
const LU = () => window.LadderUniverse;
const LT = window.LeagueTab;
const scfg = () => LU().UNIVERSE_CONFIG.nba;

const STAGES = [
  { name: 'Play-in', games: ['EPI1', 'EPI2', 'WPI1', 'WPI2'] },
  { name: 'Play-in: last spot', games: ['EPI3', 'WPI3'] },
  { name: 'First Round', games: ['ER1', 'ER4', 'ER3', 'ER2', 'WR1', 'WR4', 'WR3', 'WR2'] },
  { name: 'Conference Semi-finals', games: ['ESF1', 'ESF2', 'WSF1', 'WSF2'] },
  { name: 'Conference Finals', games: ['ECF', 'WCF'] },
  { name: 'NBA Finals', games: ['GF'] },
];
const GAME_NAMES = {
  PI1: '7 v 8', PI2: '9 v 10', PI3: 'For 8th', R1: '1 v 8', R2: '2 v 7', R3: '3 v 6', R4: '4 v 5',
  SF1: 'Semi-final', SF2: 'Semi-final', CF: 'Final', GF: 'NBA Finals',
};
const nick = t => t.split(' ').slice(t === 'Portland Trail Blazers' ? 1 : -1).join(' ');

function rows(S, results) {
  const by = {};
  S.teams.forEach(t => { by[t] = { team: t, name: nick(t), p: 0, w: 0, l: 0, f: 0, a: 0, diff: 0, form: [] }; });
  results.forEach(({ g, h, a }) => {
    const H = by[g.home], A = by[g.away];
    H.p++; A.p++; H.f += h; H.a += a; A.f += a; A.a += h;
    const [W, L] = h > a ? [H, A] : [A, H];
    W.w++; L.l++; W.form.push('W'); L.form.push('L');
  });
  const pct = r => (r.p ? r.w / r.p : 0);
  const list = Object.values(by);
  list.forEach(r => { r.diff = r.f - r.a; });
  list.sort((x, y) => pct(y) - pct(x) || y.w - x.w || y.diff - x.diff || y.f - x.f || x.team.localeCompare(y.team));
  // Places are within a conference.
  Object.entries(scfg().conferences).forEach(([conf, teams]) =>
    list.filter(r => teams.includes(r.team)).forEach((r, i) => { r.conf = conf; r.place = i + 1; }));
  return list;
}

function ladderHTML(list, S, ui) {
  return ['East', 'West'].map(conf => {
    const rs = list.filter(r => r.conf === conf), top = rs[0];
    const gb = r => { const v = ((top.w - r.w) + (r.l - top.l)) / 2; return v === 0 ? '—' : v.toFixed(1).replace(/\.0$/, ''); };
    return LT.ladderTable(ui, conf + 'ern Conference', [
      ['P', 34, r => LT.cell(r.p)], ['W', 34, r => LT.cell(r.w)], ['L', 34, r => LT.cell(r.l)],
      ['PCT', 48, r => LT.cell(r.p ? (r.w / r.p).toFixed(3).replace(/^0/, '') : '.000')],
      ['GB', 40, r => LT.cell(gb(r))], ['F', 50, r => LT.cell(r.f)], ['A', 50, r => LT.cell(r.a)],
      ['PD', 52, r => LT.signed(r.diff)], ['STREAK', 62, r => LT.streakCell(r.form)],
    ], rs, p => (p <= 6 ? 'top8' : p <= 10 ? 'wildcard' : ''), [6, 10]);
  }).join('') + '<div class="lt-key">Top 6 go straight into the playoffs. 7th to 10th play in for the last two spots.</div>';
}

window.NBA = LT.create({
  key: 'lp_nba', sport: 'nba', rootId: 'nba-inner', seasonKey: 'nbaManual',
  title: 'NBA', finalsName: 'Playoffs', champName: 'Champions', finalName: 'NBA Finals', topNote: 'Best record in the league',
  league: scfg,
  clubs: () => window.nbaClubs(),
  nick,
  fixture(teams, seed) {
    const c = scfg(), rng = LS().makeRng(LS().hashKey(seed + '|fixture'));
    const pairings = LU().generatePairings(teams, c.rounds, rng, c, [], []);
    return LU().assignHomeAway(pairings, teams, rng).map(r => r.map(g => ({ home: g.home, away: g.away })));
  },
  // Everyone starts even.
  seeds: teams => LU().startingTalent(teams, 'level', '', LU().UNIVERSE_CONFIG),
  simCfg: () => LS().SIM_CONFIG,
  draws: false, cut: 10,
  groups: () => Object.entries(scfg().conferences).map(([c, teams]) => ({ name: c, teams })),
  rows, ladderHTML,
  stages: () => STAGES,
  matchup: (S, id, order, results) => LU().nbaMatchup(id, order, results, scfg()),
  gameName: (S, id) => GAME_NAMES[id === 'GF' ? id : id.slice(1)],
  gameMeta: (S, id) => (id === 'GF' ? 'NBA Finals' : (id[0] === 'E' ? 'East' : 'West') + ' · ' + STAGES.find(s => s.games.includes(id)).name),
  finished: r => ['', '1st', '2nd', '3rd'][r.place] ? `${['', '1st', '2nd', '3rd'][r.place]} ${r.conf}` : `${r.place}th ${r.conf}`,
  bracket: () => [['E', 'Eastern Conference'], ['W', 'Western Conference']].map(([c, title]) => ({
    title, cols: [
      { name: 'Play-in', games: [c + 'PI1', c + 'PI2'] }, { name: 'Last spot', games: [c + 'PI3'] },
      { name: 'First Round', games: [c + 'R1', c + 'R4', c + 'R3', c + 'R2'] },
      { name: 'Conf. Semi-finals', games: [c + 'SF1', c + 'SF2'] }, { name: 'Conf. Final', games: [c + 'CF'] },
    ],
  })).concat([{ title: '', cols: [{ name: 'NBA Finals', games: ['GF'] }] }]),
  note: (S, g, s) => (s.ot ? `Final · ${s.ot > 1 ? s.ot + 'OT' : 'OT'}` : ''),
});
})();
