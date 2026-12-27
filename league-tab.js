// The predictor tab the NBA and Super Rugby share, set out like the NRL and AFL
// ones: games on the left (Season, Finals, Premiers), the ladder and the Season
// Preview on the right.
//
// nba.js and super.js each describe their league (clubs, fixture, ladder,
// finals) and call LeagueTab.create(). The panels, buttons, round nav, ladder,
// bracket and preview use index.html's own classes, so a change to those styles
// changes all four tabs. What's only here is the scorecard, drawn from each
// club's colours, and the bits of layout the shared classes don't cover.
//
// How good the teams are lives in the Season Preview, as it does for the NRL
// and AFL: attack, defence and consistency per team. Without a typed rating a
// team starts on S.seeds, which a new season carries over from the last one,
// pulled back toward the average by the engine's own rule.
(function () {
'use strict';

const LS = () => window.LadderSim;
const LU = () => window.LadderUniverse;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const has = v => v != null && v !== '';
const ordinal = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const DESIGNS = { classic: 'Classic', modern: 'Modern', stacked: 'Stacked' };
const PHASES = { rebuild: 'Rebuild', dropping: 'Dropping', stable: 'Stable', contender: 'Contender', dynasty: 'Dynasty' };
const CONSISTENCY = { volatile: 'Volatile', streaky: 'Streaky', balanced: 'Balanced', steady: 'Steady', ruthless: 'Ruthless' };

// ---------- colours ----------
const rgbOf = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const css = rgb => `rgb(${rgb.map(v => Math.round(v)).join(',')})`;
// A club's colour as a gradient white type can be read on: pale colours are
// taken down, black is lifted so the card still has an edge.
function shades(hex) {
  const c = rgbOf(hex || '#22223a');
  const lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  const k = Math.min(1, 0.5 / (lum || 1));
  const main = lum < 0.06 ? c.map(v => v + 42) : c.map(v => v * k);
  return { dark: css(main.map(v => v * 0.5)), main: css(main) };
}

// ------------------------------------------------------------
// def:
//   key, sport, rootId, seasonKey      storage key, sim.js sport, element, timeline seed
//   short                              optional: a shorter title, for Records
//   title, finalsName, champName       'NBA', 'Playoffs', 'Champions'
//   finalName                          what the last game is called on the champions screen
//   league()                           its UNIVERSE_CONFIG entry
//   clubs()                            { team: [abbr, ground, [colours]] }
//   nick(team)                         the name on a Classic card
//   fixture(teams, seed), seeds(teams) a new season's rounds and starting ratings
//   simCfg()
//   draws                              can a season game be drawn
//   rows(S, results)                   the ladder, best first; results: [{ g, s, h, a }]
//   ladderHTML(rows, S, ui)
//   stages(S)                          [{ name, games }], in playing order
//   matchup(S, id, order, results)     -> { home, away } | null
//   gameName(S, id), gameMeta(S, id)   the bracket card's label, the match centre's
//   bracket(S)                         [{ title, cols: [{ name, games }] }]
//   complete(score, tl)                optional: fill in what isn't typed
//   note(S, g, s, ui)                  optional: the line under a scorecard
//   roundName(S, r)                    optional: a name for the round
//   races(S)                           optional: the ladder spots worth racing for, if not the league's usual
//   cut, groups(S)                     places that make the finals (or cut(S)); optional: conferences, or null
//   finalsTools(S), onTool(S, act, v)  optional: buttons above the bracket (ladderTools: above the ladder instead)
// ------------------------------------------------------------
function create(def) {
  let S = null;
  const V = { view: 'season', round: null, manual: false, animating: false, preview: false };
  let runSeed = Date.now() % 100000;
  const skey = (r, i) => LS().scoreKey(r, i);

  // ---------- data ----------
  const store = () => window.lpCloudStorage || null;
  function load() {
    S = null;
    try { const raw = store() && store().getItem(def.key); if (raw) S = JSON.parse(raw); } catch (e) { console.warn(def.title + ' load failed', e); }
    if (!S || !S.rounds) { S = newSeason(); save(); }
    // Typed scores from before this tab worked out the rest for itself.
    if (def.complete) {
      let n = 0;
      S.rounds.forEach((round, r) => round.forEach((g, i) => { n += complete(S.scores[skey(r, i)], g, r, i); }));
      allFinals().forEach(({ id, r, i }) => { const f = S.finals[id]; if (f) n += completeFinal(f, r, i); });
      if (n) save();
    }
  }
  function save() { try { if (store()) store().setItem(def.key, JSON.stringify(S)); } catch (e) { console.warn(def.title + ' save failed', e); } }

  function newSeason(seeds) {
    const seed = String(Math.floor(Math.random() * 1e9));
    const teams = def.league().teams.slice();
    return { v: 2, seed, seeds: seeds || def.seeds(teams), teams, rounds: def.fixture(teams, seed), scores: {}, finals: {} };
  }
  // The season after this one: a new fixture, and every team starting from where
  // its form left it.
  function nextSeason() {
    const old = S, played = results().length;
    if (played) window.MoreRecords.keep(PAST, pack());
    let seeds = old.seeds;
    if (played) {
      const end = ratingsNow(old.rounds.length);
      seeds = {};
      old.teams.forEach(t => { seeds[t] = LS().regressToMean(end[t], LS().SIM_CONFIG.common); });
    }
    const last = played ? Object.fromEntries(ladder().map((r, i) => [r.team, r.place || i + 1])) : old.last;
    S = newSeason(seeds);
    if (last) S.last = last;
    if (!played && old.inputs) S.inputs = old.inputs;
    ['design', 'finalsFormat'].forEach(k => { if (old[k]) S[k] = old[k]; });
  }

  // ---------- records (records-more.js draws them) ----------
  const PAST = def.key + '_past';
  // A finished season in as little room as it'll go: teams by number, and only
  // what the ladder, the bracket and the play-by-play need.
  const EXTRA = ['ht', 'at', 'h1', 'a1', 'ot', 'gp'];
  function pack() {
    const ix = t => S.teams.indexOf(t);
    const trim = s => { const x = {}; EXTRA.forEach(k => { if (has(s[k])) x[k] = s[k]; }); return Object.keys(x).length ? x : 0; };
    const out = { seed: S.seed, teams: S.teams, finals: {} };
    if (S.finalsFormat) out.finalsFormat = S.finalsFormat;
    // Which bonus points it was played under (super.js): seasons archived
    // without one are from before the half-time bonus point.
    if (def.sport === 'super') out.bonusRule = S.bonusRule || 'ht';
    out.rounds = S.rounds.map((round, r) => round.map((g, i) => {
      const s = seasonResult(r, i) && S.scores[skey(r, i)], x = s && trim(s);
      return s ? [ix(g.home), ix(g.away), +s.home, +s.away].concat(x ? [x] : []) : [ix(g.home), ix(g.away)];
    }));
    Object.entries(S.finals).forEach(([id, f]) => { if (has(f.h) && has(f.a)) { out.finals[id] = Object.assign({}, f); delete out.finals[id].sim; } });
    return out;
  }
  function unpack(p) {
    const scores = {};
    const rounds = p.rounds.map((round, r) => round.map((g, i) => {
      if (g.length > 2) scores[skey(r, i)] = Object.assign({ home: g[2], away: g[3] }, g[4] || {});
      return { home: p.teams[g[0]], away: p.teams[g[1]] };
    }));
    return { seed: p.seed, teams: p.teams, rounds, scores, finals: p.finals || {}, finalsFormat: p.finalsFormat,
      bonusRule: def.sport === 'super' ? p.bonusRule || 'tries' : undefined };
  }
  // Everything below works on S, so a past season borrows it for a moment.
  function using(s, fn) { const was = S; S = s; try { return fn(); } finally { S = was; } }
  function recordSeason(s) {
    return using(s, () => {
      const po = finals(), games = [];
      const entry = (g, x, more) => Object.assign({ home: g.home, away: g.away, hv: +x.home, av: +x.away, hs: String(x.home), as: String(x.away),
        win: +x.home > +x.away ? 'home' : +x.home < +x.away ? 'away' : 'draw', m: String(Math.abs(x.home - x.away)), ot: x.ot ? (x.ot > 1 ? x.ot + 'OT' : 'OT') : x.gp ? 'GP' : '' }, more);
      S.rounds.forEach((round, r) => round.forEach((g, i) => { if (seasonResult(r, i)) games.push(entry(g, S.scores[skey(r, i)], { r, i })); }));
      const fin = allFinals().map(f => po.games[f.id]).filter(g => g.score)
        .map(g => entry(g, g.score, { label: def.gameMeta(S, g.id) + (g.id === 'GF' ? '' : ' · ' + def.gameName(S, g.id)), fr: g.r, i: g.i }));
      return {
        rounds: S.rounds.length, teams: S.teams, games, finals: fin, champs: po.champion ? [po.champion] : [], runner: po.champion ? po.results.GF.loser : null,
        order: upTo => using(s, () => ladder(upTo).map(r => r.team)),
        ladder: () => { styles(); return using(s, () => `<div class="lt lt-${def.sport}"><div class="rx-lt">${def.ladderHTML(ladder(), S, ui)}</div></div>`); },
        timeline: g => using(s, () => timeline(g, g.fr != null ? g.fr : g.r, g.i, { home: g.hv, away: g.av })),
      };
    });
  }
  function records() {
    if (!S && store() && store().getItem(def.key)) load();
    const now = S && results().length ? recordSeason(S) : null;
    return {
      title: def.short || def.title, tab: def.short || def.title, cut: typeof def.cut === 'function' ? def.cut(S || {}) : def.cut, pastKey: PAST, finalName: def.finalName, draws: def.draws,
      groups: def.groups ? def.groups(S || {}) : null,
      team: t => { const c = club(t); return { name: t, abbr: c.abbr, img: n => `<img src="${c.logo}" alt="" style="width:${n}px;height:${n}px;object-fit:contain">`, colour: c.colour }; },
      now, wrap: p => recordSeason(unpack(p)),
    };
  }

  // ---------- clubs ----------
  function club(t) {
    const c = def.clubs()[t];
    return { abbr: c ? c[0] : 'TBD', colour: c ? c[2][0] : null, logo: t ? encodeURI(`logos/${t} Logo.png`) : '' };
  }

  // ---------- results ----------
  // A score counts once both sides have one.
  function result(s, draws) {
    if (!s || !has(s.home) || !has(s.away)) return null;
    const h = +s.home, a = +s.away;
    return h >= 0 && a >= 0 && (draws || h !== a) ? { h, a } : null;
  }
  const seasonResult = (r, i) => result(S.scores[skey(r, i)], def.draws);
  // Every season game with a result, up to and including round `upTo`.
  function results(upTo) {
    const out = [];
    S.rounds.forEach((round, r) => {
      if (upTo != null && r > upTo) return;
      round.forEach((g, i) => { const res = seasonResult(r, i); if (res) out.push({ g, s: S.scores[skey(r, i)], h: res.h, a: res.a }); });
    });
    return out;
  }
  const ladder = upTo => def.rows(S, results(upTo));
  const seasonDone = () => S.rounds.every((round, r) => round.every((g, i) => seasonResult(r, i)));

  // Finals are stored as { home, away, h, a, ...extras }: the two sides by name,
  // so a changed ladder drops the score, and the score in h and a.
  const finalScore = f => (f ? Object.assign({}, f, { home: f.h, away: f.a }) : null);
  // Every final with the round and game index its play-by-play is seeded on.
  const allFinals = () => def.stages(S).flatMap((st, si) => st.games.map((id, i) => ({ id, r: 900 + si, i })));
  function finals(rows) {
    const order = (rows || ladder()).map(r => r.team);
    const res = {}, games = {};
    allFinals().forEach(({ id, r, i }) => {
      const m = def.matchup(S, id, order, res);
      const f = S.finals[id];
      const g = games[id] = { id, r, i, home: m && m.home, away: m && m.away, typed: null, score: null };
      if (!m || !f || f.home !== m.home || f.away !== m.away) return;
      g.typed = finalScore(f);
      const x = result(g.typed);
      if (!x) return;
      g.score = g.typed;
      res[id] = x.h > x.a ? { winner: m.home, loser: m.away } : { winner: m.away, loser: m.home };
    });
    return { games, results: res, champion: res.GF && res.GF.winner };
  }

  // ---------- sims ----------
  // The play-by-play behind a score. The same score in the same game always
  // gives the same one.
  function timeline(game, r, i, score) {
    return LS().buildMatchTimeline({ sport: def.sport, seasonKey: def.seasonKey + S.seed, roundIdx: r, gameIdx: i, game, score });
  }
  const shownTimeline = (r, i) => timeline(S.rounds[r][i], r, i, S.scores[skey(r, i)]);
  // Fill in whatever the league works out from a score. Returns 1 if it did.
  function complete(s, game, r, i) {
    if (!def.complete || !result(s, true) || !def.incomplete(s)) return 0;
    def.complete(s, timeline(game, r, i, s));
    return 1;
  }
  function completeFinal(f, r, i) {
    const s = finalScore(f);
    if (!complete(s, f, r, i)) return 0;
    Object.assign(f, s, { home: f.home, away: f.away });
    return 1;
  }
  const inputOf = t => (S.inputs && S.inputs[t]) || {};
  const clampRating = v => Math.max(LS().SIM_CONFIG.common.RATING_FLOOR, Math.min(LS().SIM_CONFIG.common.RATING_CEIL, v));
  // The ratings teams start the season on: what's typed in the Season Preview,
  // or where S.seeds has them.
  function seedsNow() {
    const out = {};
    S.teams.forEach(t => {
      const b = S.seeds[t] || { att: 50, def: 50 }, inp = inputOf(t);
      out[t] = { att: has(inp.att) ? clampRating(+inp.att) : b.att, def: has(inp.def) ? clampRating(+inp.def) : b.def };
    });
    return out;
  }
  function volatility() {
    const c = LS().SIM_CONFIG.common;
    return Object.fromEntries(S.teams.map(t => [t, c.consistency[inputOf(t).consistency] || c.consistency[c.DEFAULT_CONSISTENCY]]));
  }
  // Only whole scores teach the ratings anything.
  function wholeScores() {
    const out = {};
    S.rounds.forEach((round, r) => round.forEach((g, i) => { if (seasonResult(r, i)) out[skey(r, i)] = S.scores[skey(r, i)]; }));
    return out;
  }
  function ratingsNow(upToRound) {
    return LS().computeRatings({ teams: S.teams, rounds: S.rounds, scores: wholeScores(), seeds: seedsNow(), config: def.simCfg(), sport: def.sport, upToRound }).current;
  }
  function simOne(game, ratings, rng, r, i, decider) {
    let res;
    do {
      res = LS().simulateGame({ home: game.home, away: game.away, ratings, volatility: volatility(), config: def.simCfg(), sport: def.sport, rng });
    } while (decider && res.home === res.away);
    const out = { home: res.home, away: res.away, sim: true };
    if (res.ot) out.ot = res.ot;
    if (res.goldenPoint) out.gp = true;
    complete(out, game, r, i);
    return out;
  }
  // This round's empty games (reroll: the simmed ones too; typed scores stay).
  function simRound(r, reroll) {
    const rng = LS().makeRng(runSeed++), ratings = ratingsNow(r), out = {};
    S.rounds[r].forEach((g, i) => {
      const cur = S.scores[skey(r, i)];
      if (seasonResult(r, i) && !(reroll && cur.sim)) return;
      out[skey(r, i)] = simOne(g, ratings, rng, r, i);
    });
    return out;
  }
  function simStage(si, reroll) {
    const rng = LS().makeRng(runSeed++), ratings = ratingsNow(S.rounds.length);
    const games = finals().games;
    def.stages(S)[si].games.forEach(id => {
      const g = games[id];
      if (!g.home || !g.away || (g.score && !(reroll && g.score.sim))) return;
      const s = simOne(g, ratings, rng, g.r, g.i, true);
      S.finals[id] = Object.assign({}, s, { home: g.home, away: g.away, h: s.home, a: s.away });
    });
  }

  // ---------- render ----------
  const root = () => document.getElementById(def.rootId);
  const design = () => (DESIGNS[S.design] ? S.design : 'classic');
  const ui = { esc, club, result, has };

  function render() {
    const el = root();
    if (!el || !LS() || !LU()) return;
    styles();
    if (!V.animating) load();
    bind(el);
    if (V.round == null || !V.manual) {
      const r = S.rounds.findIndex((round, ri) => round.some((g, i) => !seasonResult(ri, i)));
      V.round = r < 0 ? S.rounds.length - 1 : r;
    }
    const rows = ladder(), po = finals(rows);
    if (V.view === 'champ' && !po.champion) V.view = 'finals';
    const off = V.animating ? ' disabled' : '';
    const tab = (v, name) => `<button type="button" class="panel-toggle-btn${V.view === v ? ' active' : ''}" data-lt="view" data-v="${v}"${v === 'champ' && !po.champion ? ' hidden' : ''}>${name}</button>`;
    el.innerHTML = `<div class="content lt lt-${def.sport}">
      <div class="panel">
        <div class="panel-header">
          <div class="panel-header-top">
            <div class="panel-title">${def.title}</div>
            <div class="panel-header-controls">${tab('season', 'Season')}${tab('finals', def.finalsName)}${tab('champ', def.champName)}</div>
          </div>
          <div class="panel-header-reset">
            <button type="button" class="sim-btn" data-lt="automate"${off}>Automate</button>
            <button type="button" class="sim-btn" data-lt="quick"${off}>Quick Sim</button>
            <button type="button" class="sim-btn" data-lt="reroll"${off}>Re-roll</button>
            <button type="button" class="sim-btn" data-lt="rest"${off}>Sim Rest</button>
            <button type="button" class="reset-btn" data-lt="reset"${off}>Reset</button>
            <button type="button" class="reset-btn" data-lt="new"${off}>New season</button>
          </div>
          ${V.view === 'season' ? `<div class="round-nav">${navHTML()}</div>` : ''}
        </div>
        ${V.view === 'champ' ? '' : `<div class="design-toggle">${Object.keys(DESIGNS).filter(k => V.view === 'season' || k !== 'stacked').map(k =>
          `<button type="button" class="design-toggle-btn${design() === k || (V.view === 'finals' && k === 'classic' && design() === 'stacked') ? ' active' : ''}" data-lt="design" data-v="${k}">${DESIGNS[k]}</button>`).join('')}</div>`}
        <div class="lt-main">${mainHTML(rows, po)}</div>
      </div>
      <div class="panel">
        ${def.ladderTools ? `<div class="lt-ltools">${def.finalsTools(S, ui)}</div>` : ''}
        <div class="ladder">${def.ladderHTML(rows, S, ui)}</div>
        ${previewHTML()}
      </div>
    </div>`;
  }
  function mainHTML(rows, po) {
    return V.view === 'season' ? seasonHTML(rows) : V.view === 'finals' ? finalsHTML(po) : champHTML(rows, po);
  }

  function navHTML() {
    // Two rows of up to 21, as the NRL's are of up to 18.
    const per = S.rounds.length > 36 ? 21 : 18, out = [];
    for (let k = 0; k < S.rounds.length; k += per) {
      out.push('<div class="round-nav-row">' + S.rounds.slice(k, k + per).map((round, j) =>
        `<button type="button" class="round-btn${k + j === V.round ? ' active' : ''}" data-lt="round" data-v="${k + j}">R${k + j + 1}</button>`).join('') + '</div>');
    }
    return out.join('');
  }

  const scoreBox = (cls, v, side, who, can) =>
    `<input class="lt-in ${cls}" inputmode="numeric" maxlength="3" placeholder="–" value="${has(v) ? v : ''}" data-side="${side}" aria-label="${esc((who || 'TBD') + ' score')}"${can ? '' : ' disabled'}>`;

  function seasonHTML(rows) {
    const r = V.round;
    const pos = {};
    if (results().length) rows.forEach((x, i) => { pos[x.team] = x.place || i + 1; });
    const name = def.roundName ? def.roundName(S, r) : '';
    return `${name ? `<div class="lt-round">${name}</div>` : ''}<div class="lt-games lt-${design()}">${S.rounds[r].map((g, i) => {
      const s = S.scores[skey(r, i)], res = seasonResult(r, i);
      const side = (t, k) => {
        const c = club(t), sh = shades(c.colour), n = def.nick(t);
        const lost = res && (k === 'home' ? res.h < res.a : res.a < res.h);
        return `<div class="lt-side lt-side-${k}${lost ? ' lt-lost' : ''}" style="--d:${sh.dark};--m:${sh.main}">
          <span class="lt-crest"><img src="${c.logo}" alt=""></span>
          <span class="lt-name${n.length > 11 ? ' lt-long' : n.length > 7 ? ' lt-mid' : ''}"><b>${esc(n)}</b><i>${c.abbr}</i><small>${pos[t] ? ordinal(pos[t]) : ''}</small></span>
          ${scoreBox('lt-score', s && s[k], k, t, !V.animating)}
        </div>`;
      };
      return `<div class="lt-game" data-g="s:${skey(r, i)}">
        <div class="lt-card">${side(g.home, 'home')}${side(g.away, 'away')}${mcButton('mc-btn mc-btn-full', res && res.h + res.a > 0)}</div>
        <div class="lt-note">${noteFor(g, s, def.draws)}</div>
      </div>`;
    }).join('')}</div>${headlinesHTML(r)}`;
  }
  // Not a Tab stop, so Tab goes from one score to the next.
  const mcButton = (cls, show) => (show && window.lpMatchCentre && !V.animating
    ? `<button type="button" class="${cls}" data-lt="mc" tabindex="-1" title="Match centre" aria-label="Match centre">${cls.startsWith('mc-') ? '<span>M</span><span>C</span>' : 'MC'}</button>` : '');
  // Under a card: what's wrong with the score, or what the league has to add.
  function noteFor(g, s, draws) {
    if (!result(s, true)) return '';
    if (!result(s, draws)) return `<span class="lt-warn">${draws === def.draws && !def.draws ? 'No draws: give someone the win' : 'This one needs a winner'}</span>`;
    return def.note ? def.note(S, g, s, ui) : '';
  }

  // Who won the last season sent to Records.
  function lastChampion() {
    try {
      const past = JSON.parse(store().getItem(PAST) || '[]'), p = past[past.length - 1];
      return p ? using(unpack(p), () => finals().champion) || null : null;
    } catch (e) { return null; }
  }
  // The season around round r for its headlines (see SEASON STORY in sim.js).
  // With a game index: the ladder with and without that one result.
  function headlineContext(r, i) {
    const at = (upTo, skip) => ({
      rows: def.rows(S, results(upTo).filter(x => x.g !== skip)).map(x => ({ team: x.team, pts: x.pts != null ? x.pts : x.w })),
      done: (k, j) => k <= upTo && S.rounds[k][j] !== skip && !!seasonResult(k, j),
    });
    const cs = (def.groups && def.groups(S)) || [];
    return {
      before: i != null ? at(r, S.rounds[r][i]) : r > 0 ? at(r - 1) : null, after: at(r),
      points: def.points ? def.points(S) : def.league().ladder, races: def.races ? def.races(S) : LU().RACES[def.sport],
      groupOf: t => { const c = cs.find(x => x.teams.includes(t)); return c ? c.name : null; },
      champion: lastChampion(),
    };
  }

  // The round's stories, from the same engine as the NRL and AFL's.
  function headlinesHTML(r) {
    if (!S.rounds[r].some((g, i) => seasonResult(r, i))) return '';
    const names = upTo => ladder(upTo).map(x => x.team);
    const items = LS().buildHeadlines(Object.assign({
      sport: def.sport, seasonKey: def.seasonKey + S.seed, teams: S.teams, rounds: S.rounds, scores: wholeScores(),
      seeds: seedsNow(), config: def.simCfg(), roundIdx: r, timeline: shownTimeline, context: headlineContext(r),
    }, def.ladderNews ? { ladderBefore: r > 0 ? names(r - 1) : null, ladderAfter: names(r) } : {}));
    return items.length ? `<div class="headlines"><div class="headlines-title">Round ${r + 1}</div>${items.map(h => `<div class="headline">${esc(h.text)}</div>`).join('')}</div>` : '';
  }

  function finalsHTML(po) {
    const modern = design() === 'modern' ? ' nrl-finals-modern' : '';
    const card = id => {
      const g = po.games[id], s = g.typed, can = !!(g.home && g.away) && !V.animating;
      const win = po.results[id] && po.results[id].winner;
      const row = (t, k) => {
        const c = club(t), sh = shades(c.colour);
        return `<div class="finals-team-row" style="${t ? `background:linear-gradient(90deg, ${sh.dark}, ${sh.main})` : ''}">
          <div class="finals-team-logo">${t ? `<img src="${c.logo}" alt="">` : ''}</div>
          <div class="finals-team-abbr"${t ? ` title="${esc(t)}"` : ''}>${c.abbr}</div>
          ${scoreBox('finals-team-score', s && s[k], k, t, can)}
        </div>`;
      };
      const warn = noteFor(g, s, false);
      return `<div class="finals-card${modern}" data-g="f:${id}">
        <div class="finals-card-label">${esc(def.gameName(S, id))}${mcButton('finals-mc-btn', g.score)}</div>
        ${row(g.home, 'home')}${row(g.away, 'away')}
        ${s && warn ? `<div class="lt-note">${warn}</div>` : ''}
        <div class="finals-winner">${win ? 'W: ' + club(win).abbr : ''}</div>
      </div>`;
    };
    return `${def.finalsTools && !def.ladderTools ? def.finalsTools(S, ui) : ''}
      ${seasonDone() ? '' : '<p class="lt-info">The season isn\'t finished, so this is the bracket as the ladder sits now.</p>'}
      ${def.bracket(S).map(sec => `${sec.title ? `<div class="finals-title">${sec.title}</div>` : ''}
        <div class="lt-scroll"><div class="lt-bracket${sec.cols.length === 1 ? ' lt-one' : ''}" style="--cols:${sec.cols.length}">${sec.cols.map(c => `<div class="lt-col">
          <div class="finals-week-title">${c.name}</div><div class="lt-cards">${c.games.map(card).join('')}</div></div>`).join('')}</div></div>`).join('')}`;
  }

  function champHTML(rows, po) {
    const t = po.champion, s = po.games.GF.score, i = rows.findIndex(r => r.team === t), r = rows[i];
    const c = club(t), sh = shades(c.colour);
    const stat = (k, v) => `<div class="gf-stat"><div class="gf-stat-label">${k}</div><div class="gf-stat-value">${v}</div></div>`;
    return `<div class="gf-card" style="background:linear-gradient(135deg, ${sh.dark}, ${sh.main})">
        <div class="gf-eyebrow">${def.title} ${def.champName}</div>
        <img class="gf-logo" src="${c.logo}" alt="">
        <div class="gf-team">${esc(t)}</div>
        <div class="gf-score">${def.finalName}: ${Math.max(s.home, s.away)}–${Math.min(s.home, s.away)} v ${esc(po.results.GF.loser)}</div>
        ${i === 0 ? `<div class="gf-minor">${def.topNote}</div>` : ''}
      </div>
      <div class="gf-summary">${stat('Finished', def.finished ? def.finished(r) : ordinal(i + 1))}${stat('Record', r.w + '-' + r.l + (r.d ? '-' + r.d : ''))}${stat('For', r.f)}${stat('Against', r.a)}${stat('Diff', (r.diff > 0 ? '+' : '') + r.diff)}</div>`;
  }

  // ---------- season preview ----------
  function previewHTML() {
    const cols = `28px 26px minmax(0, 1fr) 92px 52px 52px 96px${S.last ? ' 46px' : ''} 20px`;
    const order = S.order && S.order.length === S.teams.length && S.order.every(t => S.teams.includes(t)) ? S.order : S.teams;
    const seeds = seedsNow();
    const options = (o, cur) => Object.keys(o).map(k => `<option value="${k}"${k === cur ? ' selected' : ''}>${o[k]}</option>`).join('');
    const cm = LS().SIM_CONFIG.common;
    const num = (t, k) => `<input type="number" class="seed-control seed-num${has(inputOf(t)[k]) ? ' is-set' : ''}" min="${cm.RATING_FLOOR}" max="${cm.RATING_CEIL}" step="1" value="${Math.round(seeds[t][k])}" data-seed="${k}" aria-label="${esc(t)} ${k === 'att' ? 'attack' : 'defence'}">`;
    const mid = 'style="text-align:center"';
    return `<div class="preview-section">
      <button type="button" class="preview-toggle${V.preview ? ' open' : ''}" data-lt="preview"><span class="preview-toggle-label">Season Preview</span><span class="preview-toggle-arrow">▼</span></button>
      <div class="preview-body"${V.preview ? '' : ' style="display:none"'}>
        <div class="preview-topbar"><span class="preview-instructions">Drag teams to predict your ranking</span><button type="button" class="preview-reset-btn" data-lt="previewReset">Reset to default</button></div>
        <div class="preview-header" style="grid-template-columns:${cols}"><div ${mid}>#</div><div></div><div>TEAM</div><div ${mid}>PHASE</div><div ${mid}>ATT</div><div ${mid}>DEF</div><div ${mid}>CONSISTENCY</div>${S.last ? `<div ${mid}>LAST</div>` : ''}<div></div></div>
        <div class="preview-list">${order.map((t, i) => {
          const inp = inputOf(t);
          return `<div class="preview-row" draggable="true" data-team="${esc(t)}" style="grid-template-columns:${cols}">
            <div class="preview-pos">${i + 1}</div><img class="preview-logo" src="${club(t).logo}" alt=""><div class="preview-abbr" title="${esc(t)}">${club(t).abbr}</div>
            <select class="seed-control seed-phase" data-seed="phase" aria-label="${esc(t)} phase">${options(PHASES, inp.phase || cm.DEFAULT_PHASE)}</select>
            ${num(t, 'att')}${num(t, 'def')}
            <select class="seed-control seed-consistency" data-seed="consistency" aria-label="${esc(t)} consistency">${options(CONSISTENCY, inp.consistency || cm.DEFAULT_CONSISTENCY)}</select>
            ${S.last ? `<div class="preview-prev">${S.last[t] ? ordinal(S.last[t]) : '—'}</div>` : ''}<div class="preview-drag-handle">≡</div></div>`;
        }).join('')}</div>
      </div>
    </div>`;
  }
  // An emptied rating box hands the team back to its own rating.
  function onSeed(el) {
    const t = el.closest('[data-team]').dataset.team, k = el.dataset.seed;
    S.inputs = S.inputs || {};
    const inp = S.inputs[t] = Object.assign({}, S.inputs[t]);
    const v = el.value.trim();
    if (v === '') delete inp[k];
    else inp[k] = k === 'att' || k === 'def' ? Math.round(clampRating(+v || 0)) : v;
    save();
    if (k === 'att' || k === 'def') {
      el.value = Math.round(seedsNow()[t][k]);
      el.classList.toggle('is-set', has(inp[k]));
    }
  }
  let dragged = null;
  function bindDrag(el) {
    const rowOf = e => e.target.closest && e.target.closest('.preview-row');
    const clear = () => el.querySelectorAll('.preview-row.drag-over').forEach(r => r.classList.remove('drag-over'));
    // Not while working a control inside the row.
    el.addEventListener('pointerdown', e => { const r = rowOf(e); if (r) r.draggable = !e.target.closest('.seed-control'); });
    el.addEventListener('dragstart', e => { dragged = rowOf(e); if (dragged) dragged.classList.add('dragging'); });
    el.addEventListener('dragover', e => {
      const r = rowOf(e);
      if (!dragged || !r) return;
      e.preventDefault(); clear();
      if (r !== dragged) r.classList.add('drag-over');
    });
    el.addEventListener('drop', e => {
      const r = rowOf(e);
      if (!dragged || !r || r === dragged) return;
      e.preventDefault();
      const list = [...r.parentNode.children];
      if (list.indexOf(dragged) < list.indexOf(r)) r.after(dragged); else r.before(dragged);
    });
    el.addEventListener('dragend', () => {
      if (!dragged) return;
      dragged.classList.remove('dragging'); clear();
      const list = [...dragged.parentNode.children];
      list.forEach((r, i) => { r.querySelector('.preview-pos').textContent = i + 1; });
      S.order = list.map(r => r.dataset.team);
      dragged = null;
      save();
    });
  }

  // ---------- events ----------
  let bound = null;
  function bind(el) {
    if (bound === el) return;
    bound = el;
    el.addEventListener('click', onClick);
    el.addEventListener('input', e => {
      if (!e.target.matches('.lt-in')) return;
      const clean = e.target.value.replace(/\D/g, '').slice(0, 3);
      if (clean !== e.target.value) e.target.value = clean;
    });
    el.addEventListener('change', e => {
      if (e.target.matches('[data-seed]')) onSeed(e.target);
      else if (e.target.matches('.lt-in')) onScore(e.target);
    });
    el.addEventListener('focusin', e => { const x = e.target; if (x.matches('.lt-in')) setTimeout(() => { if (document.activeElement === x) x.select(); }, 0); });
    el.addEventListener('mouseup', e => { if (e.target.matches('.lt-in') && e.target.selectionStart === e.target.selectionEnd) e.target.select(); });
    el.addEventListener('keydown', e => { if (e.target.matches('.lt-in, .seed-num') && e.key === 'Enter') e.target.blur(); });
    bindDrag(el);
  }
  // Saved on leaving the box, so the page can redraw without losing the cursor
  // halfway through a number.
  function onScore(el) {
    const card = el.closest('[data-g]');
    const [kind, key] = card.dataset.g.split(':');
    const v = {};
    card.querySelectorAll('.lt-in').forEach(x => { v[x.dataset.side] = x.value === '' ? '' : +x.value; });
    const empty = v.home === '' && v.away === '';
    if (kind === 's') {
      const [r, i] = key.slice(1).split('G').map(Number);
      if (empty) delete S.scores[key];
      else { S.scores[key] = v; complete(v, S.rounds[r - 1][i], r - 1, i); }
    } else {
      const g = finals().games[key];
      if (empty) delete S.finals[key];
      else completeFinal(S.finals[key] = { home: g.home, away: g.away, h: v.home, a: v.away }, g.r, g.i);
    }
    save();
    V.manual = true;             // stay on this round while its scores go in
    setTimeout(redraw, 0);       // once focus has landed on the next box
  }
  // After a typed score: the games and the ladder again but not the buttons (a
  // click on one may be what ended the typing), keeping the cursor where it went.
  function redraw() {
    const el = root(), main = el && el.querySelector('.lt-main');
    if (!main || V.animating) return;
    const at = document.activeElement;
    const held = at && at.matches && at.matches('.lt-in') ? [at.closest('[data-g]').dataset.g, at.dataset.side] : null;
    const scroll = [...main.querySelectorAll('.lt-scroll')].map(x => x.scrollLeft);
    const rows = ladder(), po = finals(rows);
    main.innerHTML = mainHTML(rows, po);
    main.querySelectorAll('.lt-scroll').forEach((x, i) => { x.scrollLeft = scroll[i] || 0; });
    el.querySelector('.ladder').innerHTML = def.ladderHTML(rows, S, ui);
    el.querySelector('[data-v="champ"]').hidden = !po.champion;
    if (held) {
      const box = main.querySelector(`[data-g="${held[0]}"] [data-side="${held[1]}"]`);
      if (box) { box.focus({ preventScroll: true }); box.select(); }
    }
  }
  function onClick(e) {
    const b = e.target.closest('[data-lt]');
    if (!b || b.disabled) return;
    const act = b.dataset.lt, v = b.dataset.v;
    if (act === 'preview') {
      V.preview = !V.preview;
      b.classList.toggle('open', V.preview);
      b.nextElementSibling.style.display = V.preview ? '' : 'none';
      return;
    }
    if (V.animating) return;
    if (act === 'view') { V.view = v; render(); return; }
    if (act === 'round') { V.round = +v; V.manual = true; render(); return; }
    if (act === 'design') { S.design = v; save(); render(); return; }
    if (act === 'mc') { openGame(b.closest('[data-g]').dataset.g); return; }
    if (act === 'tool') { if (def.onTool(S, v)) { save(); render(); } return; }
    if (act === 'previewReset') {
      if (!confirm(`Reset the ${def.title} season preview?\n\nPhase, attack, defence and consistency go back to default for every team, and your drag order is cleared.\n\nScores are not affected.`)) return;
      delete S.inputs; delete S.order; save(); render(); return;
    }
    if (act === 'reset') {
      if (!confirm(`Clear every score, season and ${def.finalsName.toLowerCase()}? The fixture stays.`)) return;
      S.scores = {}; S.finals = {}; V.manual = false; if (V.view === 'champ') V.view = 'season';
      save(); render(); return;
    }
    if (act === 'new') {
      if (!confirm('Start a new season?\n\nA new fixture and no scores. This season goes to Records, and teams start from how this season left them.')) return;
      nextSeason(); V.manual = false; V.view = 'season'; save(); render(); return;
    }
    if (V.view !== 'season') return simFinals(act);
    V.manual = true;             // a simmed round stays on screen
    if (act === 'automate') { automate(V.round); return; }
    if (act === 'quick') Object.assign(S.scores, simRound(V.round));
    else if (act === 'reroll') Object.assign(S.scores, simRound(V.round, true));
    else if (act === 'rest') for (let r = V.round; r < S.rounds.length; r++) Object.assign(S.scores, simRound(r));
    else return;
    save(); render();
  }
  function simFinals(act) {
    const stages = def.stages(S), games = finals().games;
    let si = stages.findIndex(st => st.games.some(id => !games[id].score));
    // Re-roll goes back over the latest week with a simmed game in it.
    if (act === 'reroll') {
      const last = stages.map(st => st.games.some(id => games[id].score && games[id].score.sim)).lastIndexOf(true);
      if (last >= 0) si = last;
    }
    if (si < 0) return;
    if (act === 'rest') for (let k = si; k < stages.length; k++) simStage(k);
    else simStage(si, act === 'reroll');
    if (V.view === 'champ' && !finals().champion) V.view = 'finals';
    save(); render();
  }

  function openGame(id) {
    const [kind, key] = id.split(':');
    let g, s, r, i, meta;
    if (kind === 's') {
      [r, i] = key.slice(1).split('G').map(Number); r--;
      g = S.rounds[r][i]; s = S.scores[key];
      const ground = (def.clubs()[g.home] || [])[1];
      meta = `Round ${r + 1}${ground ? ' · ' + ground : ''}`;
    } else {
      g = finals().games[key]; s = g.score; r = g.r; i = g.i; meta = def.gameMeta(S, key);
    }
    if (!s || !window.lpMatchCentre) return;
    window.lpMatchCentre({
      sport: def.sport, tl: timeline(g, r, i, s), game: { home: g.home, away: g.away }, hCfg: club(g.home), aCfg: club(g.away), meta,
      headline: () => {
        if (kind !== 's') return '';
        const h = LS().buildHeadlines({ sport: def.sport, seasonKey: def.seasonKey + S.seed, teams: S.teams, rounds: S.rounds, scores: wholeScores(), seeds: seedsNow(), config: def.simCfg(), roundIdx: r, onlyGame: i, timeline: shownTimeline, context: headlineContext(r, i) })[0];
        return h ? h.text : '';
      },
    });
  }

  // Automate: the round's empty games play out live over about ten seconds,
  // then the scores stay.
  function automate(r) {
    const sims = simRound(r), keys = Object.keys(sims);
    if (!keys.length) return;
    V.animating = true;
    render();
    const tls = keys.map(k => { const i = +k.split('G')[1]; return { k, tl: timeline(S.rounds[r][i], r, i, sims[k]) }; });
    const start = performance.now(), dur = 10000;
    const frame = () => {
      const t = Math.min(1, (performance.now() - start) / dur);
      tls.forEach(({ k, tl }) => {
        let st = null;
        for (const s of tl.steps) { if (s.t <= t) st = s; else break; }
        const card = root().querySelector(`[data-g="s:${k}"]`);
        if (!card) return;
        card.querySelectorAll('.lt-in').forEach(x => { x.value = st ? st[x.dataset.side] : 0; });
        const p = tl.periods.find(x => t < x.end) || tl.periods[tl.periods.length - 1];
        card.querySelector('.lt-note').innerHTML = `<span class="lt-warn">${t >= 1 ? 'Full time' : def.periodName ? def.periodName(p) : p.label}</span>`;
      });
      if (t < 1) requestAnimationFrame(frame);
      else { Object.assign(S.scores, sims); V.animating = false; save(); render(); }
    };
    requestAnimationFrame(frame);
  }

  return { render, records, _debug: { get S() { return S; }, ladder: () => ladder(), finals: () => finals(), simRound, seedsNow, timeline } };
}

// A ladder in index.html's own classes. cols: [[heading, width, row => html, class]];
// the first two are the place and the team. cuts: places with a line under them.
function ladderTable(ui, title, cols, rows, posClass, cuts) {
  const wide = 32 + 150 + cols.reduce((n, c) => n + c[1] + 2, 14);
  const grid = `--lc:32px minmax(150px, 1fr) ${cols.map(c => c[1] + 'px').join(' ')};min-width:${wide}px`;
  return `<div class="ladder-title">${title}</div>
    <div class="ladder-header" style="${grid}"><div>#</div><div>TEAM</div>${cols.map(c => `<div>${c[0]}</div>`).join('')}</div>
    ${rows.map((r, i) => `<div class="ladder-row${cuts.includes(i + 1) ? ' lt-cut' : ''}" style="${grid}">
      <div class="ladder-pos ${posClass(i + 1)}">${i + 1}</div>
      <div class="ladder-team"><img src="${ui.club(r.team).logo}" alt=""><span class="ladder-team-name" title="${ui.esc(r.team)}">${ui.esc(r.name)}</span></div>
      ${cols.map(c => c[2](r)).join('')}</div>`).join('')}`;
}
const cell = v => `<div class="ladder-cell">${v}</div>`;
const signed = v => `<div class="ladder-cell ladder-pd ${v > 0 ? 'positive' : v < 0 ? 'negative' : ''}">${v > 0 ? '+' : ''}${v}</div>`;
function streakCell(form) {
  if (!form.length) return '<div class="ladder-streak">-</div>';
  const last = form[form.length - 1];
  let n = 0;
  while (n < form.length && form[form.length - 1 - n] === last) n++;
  return `<div class="ladder-streak ${last === 'W' ? 'win' : last === 'L' ? 'loss' : ''}">${last}${n}</div>`;
}

// ---------- styles ----------
let styled = false;
function styles() {
  if (styled) return;
  styled = true;
  const el = document.createElement('style');
  const din = "font-family: 'DIN Next LT Pro', sans-serif; font-weight: 700;";
  el.textContent = `
/* The shared panel, with its header and buttons in the flow: the rounds take
   anything from one row to three. */
.lt .panel { padding-bottom: 16px; box-sizing: border-box; }
.lt .panel-header { position: relative; height: auto; gap: 10px; }
.lt .panel-header-reset .sim-btn, .lt .panel-header-reset .reset-btn { margin: 0 6px 0 0; }
.lt .panel-header-reset .reset-btn:last-child { margin-right: 0; }
.lt .panel-header button:disabled { opacity: .45; cursor: default; }
.lt .design-toggle { position: static; transform: none; justify-content: center; margin: 4px 0 14px; }
.lt .headlines { position: static; transform: none; margin: 14px auto 0; }
.lt [hidden] { display: none !important; }
.lt-nba .round-nav-row { gap: 3px; }
.lt-nba .round-btn { min-width: 0; }
.lt-round { ${din} color: #f0c040; font-size: 12px; text-transform: uppercase; letter-spacing: .5px; text-align: center; margin: -4px 0 10px; }

/* Scorecards */
.lt-games { display: grid; gap: 8px; justify-content: center; grid-template-columns: minmax(0, 600px); padding: 0 26px; }
.lt-game { transition: opacity .2s; min-width: 0; }
.lt-games:has(.lt-in:focus) .lt-game:not(:has(.lt-in:focus)) { opacity: .25; }
.lt-card { position: relative; display: flex; height: 51.4px; }
.lt-side { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; align-items: center; background: linear-gradient(90deg, var(--d), var(--m)); }
.lt-side-away { flex-direction: row-reverse; background: linear-gradient(270deg, var(--d), var(--m)); }
.lt-side.lt-lost { filter: grayscale(10%) brightness(.7); }
.lt-crest { flex: 0 0 62px; height: 100%; padding: 4px 6px; box-sizing: border-box; }
.lt-crest img { width: 100%; height: 100%; object-fit: contain; display: block; filter: drop-shadow(0 0 1px rgba(255,255,255,.55)); }
.lt-name { flex: 1; min-width: 0; position: relative; height: 100%; display: flex; align-items: center; ${din} color: #fff; white-space: nowrap; }
.lt-side-away .lt-name { justify-content: flex-end; }
.lt-name b { font-size: 24px; text-transform: uppercase; padding-top: 4px; overflow: hidden; text-overflow: clip; }
.lt-name.lt-long b { font-size: 18px; }
.lt-name i { display: none; font-style: normal; font-size: 25px; font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; }
.lt-name small { position: absolute; bottom: 2px; left: 0; font-size: 9px; line-height: 1; color: rgba(255,255,255,.65); }
.lt-side-away .lt-name small { left: auto; right: 0; }
.lt-in { min-width: 0; border: 0; border-radius: 0; margin: 0; text-align: center; font-variant-numeric: tabular-nums; }
.lt-in:focus { outline: none; }
.lt-in::placeholder { color: inherit; opacity: .35; }
.lt-in:disabled { opacity: 1; }
.lt-score { flex: 0 0 71px; width: 71px; height: 100%; padding: 5px 0 0; box-sizing: border-box; background: #ebebeb; color: #000; border-left: 1px solid #000; ${din} font-size: 34px; }
.lt-side-away .lt-score { border-left: 0; border-right: 1px solid #000; }
.lt-note { ${din} color: #8888aa; font-size: 11px; line-height: 1.2; text-align: center; }
.lt-note:not(:empty) { padding-top: 4px; }
.lt-warn { color: #ffb3b3; }
.lt-info { color: #8888aa; font-size: 12px; margin: 0 0 12px; }

.lt-modern { grid-template-columns: minmax(0, 420px); }
.lt-modern .lt-name b { display: none; } .lt-modern .lt-name i { display: block; }
.lt-modern .lt-name { justify-content: center; }
.lt-modern .lt-name small { left: 0; right: 0; text-align: center; }
.lt-modern .lt-score { background: none; border: 0; color: #fff; font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 31px; padding: 0; }

.lt-stacked { grid-template-columns: repeat(2, minmax(0, 280px)); gap: 12px 34px; }
.lt-stacked .lt-card { flex-direction: column; height: 88px; }
.lt-stacked .lt-side { flex-direction: row; background: linear-gradient(90deg, var(--d), var(--m)); }
.lt-stacked .lt-side + .lt-side { border-top: 1px solid #000; }
.lt-stacked .lt-name { justify-content: flex-start; }
.lt-stacked .lt-name b { font-size: 20px; } .lt-stacked .lt-name.lt-long b { font-size: 16px; }
.lt-stacked .lt-name small { left: 0; right: auto; }
.lt-stacked .lt-crest { flex-basis: 50px; }
.lt-stacked .lt-score { border: 0; border-left: 1px solid #000; flex-basis: 60px; width: 60px; font-size: 26px; }

/* The bracket */
.lt-main > .finals-title, .lt-main > .lt-info, .lt-main > .lt-tools { margin-left: 16px; margin-right: 16px; }
.lt-scroll { overflow-x: auto; padding: 0 16px; margin-bottom: 18px; }
.lt-bracket { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 150px)); gap: 12px; }
.lt-super .lt-bracket { justify-content: center; }
.lt-nba .finals-team-logo { width: 32px; }
.lt-nba .finals-team-abbr { font-size: 16px; padding-left: 5px; }
.lt-nba .finals-team-score { width: 42px; font-size: 20px; }
.lt-bracket.lt-one { justify-content: center; }
.lt-col { display: flex; flex-direction: column; min-width: 0; }
.lt-col .finals-week-title { min-height: 27px; display: flex; align-items: flex-end; justify-content: center; line-height: 1.2; }
.lt-cards { flex: 1; display: flex; flex-direction: column; justify-content: space-around; gap: 10px; }
.lt .finals-card { position: relative; }
.lt .finals-card-label { font-size: 9px; padding: 5px 34px 4px 8px; white-space: nowrap; }
.lt .finals-winner { min-height: 13px; }
.lt .finals-team-score { padding: 3px 0 0; box-sizing: border-box; }
.lt .finals-team-logo { padding: 3px; box-sizing: border-box; }
.lt .finals-team-abbr { min-width: 0; text-shadow: 0 1px 2px rgba(0,0,0,.4); }
.lt-ltools { padding: 14px 12px 0; }
.lt-tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 12px; color: #8888aa; font-size: 12px; }
.lt .gf-card { margin: 0 16px; }

/* The ladder */
.lt .ladder-header, .lt .ladder-row { grid-template-columns: var(--lc) !important; }
.lt .ladder-team { min-width: 0; }
.lt .ladder-team img { width: 34px; object-fit: contain; }
.lt .ladder-team-name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lt .ladder-header div:nth-child(2) { text-align: left; }
.lt .lt-cut { border-bottom: 2px solid #fff; }
.lt .lt-cut + .ladder-row { margin-top: 2px; }
.lt .ladder .ladder-title:not(:first-child) { margin-top: 18px; }
.lt-nba .ladder-row { padding-top: 2px; padding-bottom: 2px; }
.lt-key { color: #8888aa; font-size: 12px; line-height: 1.5; margin: 10px 6px 0; }

/* Two panels on a small laptop. */
@media (min-width: 1001px) and (max-width: 1300px) {
  .lt-classic .lt-crest { flex-basis: 50px; }
  .lt-classic .lt-score { flex-basis: 54px; width: 54px; font-size: 26px; }
  .lt-classic .lt-name b { font-size: 20px; } .lt-classic .lt-name.lt-mid b { font-size: 16px; } .lt-classic .lt-name.lt-long b { font-size: 14px; }
  .lt-stacked .lt-name b { font-size: 17px; } .lt-stacked .lt-name.lt-mid b { font-size: 12.5px; } .lt-stacked .lt-name.lt-long b { font-size: 10.5px; }
}
@media (max-width: 700px) {
  .lt-games { padding: 0 18px 0 8px; gap: 8px; }
  .lt-card { height: 42px; }
  .lt-crest { flex-basis: 42px; padding: 3px 4px; }
  .lt-name b { font-size: 15px; } .lt-name.lt-mid b { font-size: 11.5px; letter-spacing: -.2px; }
  .lt-name.lt-long b { font-size: 11px; line-height: 1; white-space: normal; padding: 0 0 8px; }
  .lt-name i { font-size: 21px; }
  .lt-score { flex-basis: 40px; width: 40px; font-size: 20px; }
  .lt-modern .lt-score { font-size: 23px; }
  .lt-stacked { gap: 10px 20px; }
  .lt-stacked .lt-card { height: 72px; }
  .lt-stacked .lt-crest { flex-basis: 36px; }
  .lt-stacked .lt-name b, .lt-stacked .lt-name.lt-long b { display: none; } .lt-stacked .lt-name i { display: block; font-size: 18px; }
  .lt-stacked .lt-score { flex-basis: 44px; width: 44px; font-size: 20px; }
  .lt .round-nav { flex-direction: row; flex-wrap: wrap; }
  .lt .round-nav-row { display: contents; }
  .lt-bracket { grid-template-columns: repeat(var(--cols), 124px); }
  .lt-super .lt-bracket { justify-content: start; }
}
`;
  document.head.appendChild(el);
}

window.LeagueTab = { create, ladderTable, cell, signed, streakCell };
})();
