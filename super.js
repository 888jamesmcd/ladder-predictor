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
// A score is points plus tries. Tries only matter for the bonus point, so they
// can be left blank; the losing bonus point needs the points alone.
//
// Self-contained like nba.js: index.html gives it a panel (#super-content),
// calls window.SuperRugby.render() when the tab opens, and hands it the
// save-slot aware storage as window.lpCloudStorage. Everything lives under
// lp_super.
(function () {
'use strict';

const KEY = 'lp_super';
const LS = () => window.LadderSim;
const LU = () => window.LadderUniverse;
const scfg = () => LU().UNIVERSE_CONFIG.super;
const SEASON_KEY = 'superManual';

// The two finals formats (S.finalsFormat; none stored is 'lucky').
const FORMATS = {
  lucky: {
    name: 'Lucky loser', blurb: 'Three winners and the best-placed loser make the semis.', first: ['QF1', 'QF2', 'QF3'],
    games: { QF1: '1st v 6th', QF2: '2nd v 5th', QF3: '3rd v 4th', SF1: 'Best-placed winner v lucky loser', SF2: 'The other two winners' },
  },
  top2: {
    name: '2027 format', blurb: 'The top two go straight to the semis; 3v6 and 4v5 are knockouts.', first: ['QF1', 'QF2'],
    games: { QF1: '3rd v 6th', QF2: '4th v 5th', SF1: '1st v lowest-placed winner', SF2: '2nd v best-placed winner' },
  },
};
const formatId = () => (FORMATS[S.finalsFormat] ? S.finalsFormat : 'lucky');
const stages = () => [
  { id: 'QL', name: 'Qualifying Finals', games: FORMATS[formatId()].first },
  { id: 'SF', name: 'Semi-finals', games: ['SF1', 'SF2'] },
  { id: 'GF', name: 'Grand Final', games: ['GF'] },
];
const STRENGTHS = {
  real: ['Real', 'Rated on the real 2026 season (the Rebels on 2024, their last).'],
  level: ['Level', 'Everyone starts even; form decides the rest.'],
  random: ['Random', 'A random pecking order. Tap Random again for a new one.'],
};

let S = null;                 // the saved season
let V = { view: 'season', round: null, manual: false, animating: false };
let runSeed = Date.now() % 100000;

// ---------- data ----------
function store() { return window.lpCloudStorage || null; }
function load() {
  S = null;
  try { const raw = store() && store().getItem(KEY); if (raw) S = JSON.parse(raw); } catch (e) { console.warn('Super Rugby load failed', e); }
  if (!S || !S.rounds) { S = newSeason('real'); save(); }
}
function save() { try { if (store()) store().setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn('Super Rugby save failed', e); } }

function strengthSeeds(strength, teams, seed) {
  return strength === 'real' ? LU().realWorldTalent('super', teams)
    : LU().startingTalent(teams, strength, seed, LU().UNIVERSE_CONFIG);
}
function newSeason(strength, seed) {
  seed = seed || String(Math.floor(Math.random() * 1e9));
  const teams = scfg().teams.slice();
  // The Universe's own fixture, Derby Rounds and all, without its calendar.
  const plan = LU().planSeason({ sport: 'super', teams, n: 1, day0: 0, seed });
  const rounds = plan.rounds.map(r => r.map(g => ({ home: g.home, away: g.away })));
  return { v: 1, seed, strength, seeds: strengthSeeds(strength, teams, seed), teams, rounds, scores: {}, finals: {} };
}

// ---------- clubs ----------
function club(t) {
  const c = window.superClubs && window.superClubs()[t];
  return { name: t, abbr: c ? c[0] : (t || 'TBC').slice(0, 3).toUpperCase(), colour: c ? c[2][0] : '#22223a', logo: t ? `logos/${t} Logo.png` : '' };
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const crest = (t, s) => t ? `<span class="sr-crest" style="--s:${s || 30}px"><img src="${encodeURI(club(t).logo)}" alt="" loading="lazy"></span>` : `<span class="sr-crest sr-crest-tbc" style="--s:${s || 30}px">?</span>`;

// ---------- results ----------
// A typed score counts once both sides have one. Draws stand in the season.
function result(s) {
  if (!s || s.home === '' || s.away === '' || s.home == null || s.away == null) return null;
  const h = +s.home, a = +s.away;
  return h >= 0 && a >= 0 ? { h, a } : null;
}
const has = v => v != null && v !== '';
// Both sides' tries, or null until both are in (and possible for the points).
function tries(s) {
  if (!s || !has(s.ht) || !has(s.at)) return null;
  return s.ht * 5 <= +s.home && s.at * 5 <= +s.away ? { home: +s.ht, away: +s.at } : null;
}
function bonus(s) {
  return LU().bonusPoints(scfg().ladder, { home: +s.home, away: +s.away }, tries(s));
}
function standings() {
  const pts = scfg().ladder;
  const rows = {};
  S.teams.forEach(t => { rows[t] = { team: t, p: 0, w: 0, l: 0, d: 0, f: 0, a: 0, diff: 0, bp: 0, pts: 0, form: [] }; });
  S.rounds.forEach((round, r) => round.forEach((g, i) => {
    const s = S.scores[LS().scoreKey(r, i)], res = result(s);
    if (!res) return;
    const H = rows[g.home], A = rows[g.away];
    H.p++; A.p++; H.f += res.h; H.a += res.a; A.f += res.a; A.a += res.h;
    if (res.h === res.a) { H.d++; A.d++; H.pts += pts.draw; A.pts += pts.draw; H.form.push('D'); A.form.push('D'); }
    else {
      const [W, L] = res.h > res.a ? [H, A] : [A, H];
      W.w++; L.l++; W.pts += pts.win; W.form.push('W'); L.form.push('L');
    }
    const b = bonus(s);
    H.bp += b.home; H.pts += b.home; A.bp += b.away; A.pts += b.away;
  }));
  const list = Object.values(rows);
  list.forEach(r => { r.diff = r.f - r.a; });
  return list.sort((x, y) => y.pts - x.pts || y.w - x.w || y.diff - x.diff || x.team.localeCompare(y.team));
}
function streak(form) {
  if (!form.length) return '';
  const last = form[form.length - 1];
  let n = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === last; i--) n++;
  return last + n;
}
function seasonDone() { return S.rounds.every((round, r) => round.every((g, i) => result(S.scores[LS().scoreKey(r, i)]))); }

// The finals, from the ladder as it is. A stored score only counts
// while the same two sides are still in that game.
function finals(ladder) {
  const league = Object.assign({}, scfg(), scfg().finalsFormats[formatId()]);
  const matchup = (id, o, res) => LU().finalMatchupFor(league, id, o, res);
  const order = ladder.map(r => r.team);
  const results = {}, games = {};
  stages().forEach(st => st.games.forEach(id => {
    const m = matchup(id, order, results);
    const f = S.finals[id];
    const g = { id, home: m && m.home, away: m && m.away, score: null };
    if (m && f && f.home === m.home && f.away === m.away) {
      const res = result(finalScore(f));
      if (res && res.h !== res.a) {
        g.score = f;
        results[id] = res.h > res.a ? { winner: m.home, loser: m.away } : { winner: m.away, loser: m.home };
      }
    }
    games[id] = g;
  }));
  return { games, results, champion: results.GF && results.GF.winner };
}

// ---------- sims ----------
function ratingsNow(upToRound) {
  return LS().computeRatings({ teams: S.teams, rounds: S.rounds, scores: scoresForSim(), seeds: S.seeds, config: simCfg(), sport: 'super', upToRound }).current;
}
// Only whole scores teach the ratings anything (0-0 reads as no game there).
function scoresForSim() {
  const out = {};
  Object.keys(S.scores).forEach(k => { if (result(S.scores[k])) out[k] = S.scores[k]; });
  return out;
}
// The play-by-play behind a score: where its tries come from, and what
// Automate plays out. The same score in the same game always gives the same one.
function timeline(game, r, i, score) {
  return LS().buildMatchTimeline({ sport: 'super', seasonKey: SEASON_KEY + S.seed, roundIdx: r, gameIdx: i, game, score });
}
function simOne(home, away, ratings, rng, r, i, decider) {
  let res;
  do { res = LS().simulateGame({ home, away, ratings, config: simCfg(), sport: 'super', rng }); } while (decider && res.home === res.away);
  const out = { home: res.home, away: res.away, sim: true };
  if (res.goldenPoint) out.gp = true;
  const ps = timeline({ home, away }, r, i, out).periods, ft = ps[ps.length - 1].score;
  out.ht = ft.home.tries; out.at = ft.away.tries;
  return out;
}
// SIM_CONFIG with the Universe's Super Rugby tweaks on top.
function simCfg() {
  const base = LS().SIM_CONFIG;
  return Object.assign({}, base, { super: Object.assign({}, base.super, scfg().sim) });
}
// Fill this round's empty games (reroll: the simmed ones too; typed scores stay).
function simRound(r, reroll) {
  const rng = LS().makeRng(runSeed++);
  const ratings = ratingsNow(r);
  const out = {};
  S.rounds[r].forEach((g, i) => {
    const k = LS().scoreKey(r, i), cur = S.scores[k];
    if (result(cur) && !(reroll && cur.sim)) return;
    out[k] = simOne(g.home, g.away, ratings, rng, r, i);
  });
  return out;
}
function simStage(si, reroll) {
  const lad = standings();
  const po = finals(lad);
  const rng = LS().makeRng(runSeed++);
  const ratings = ratingsNow(S.rounds.length);
  let n = 0;
  stages()[si].games.forEach((id, i) => {
    const g = po.games[id];
    if (!g.home || !g.away) return;
    if (g.score && !(reroll && g.score.sim)) return;
    const r = simOne(g.home, g.away, ratings, rng, 900 + si, i, true);
    S.finals[id] = { home: g.home, away: g.away, h: r.home, a: r.away, ht: r.ht, at: r.at, sim: true };
    if (r.gp) S.finals[id].gp = true;
    po.results[id] = r.home > r.away ? { winner: g.home, loser: g.away } : { winner: g.away, loser: g.home };
    n++;
  });
  return n;
}
// Finals are stored as { home, away, h, a, ht, at, gp, sim }: the two sides by
// name (so a changed ladder drops the score), points in h and a, tries in ht
// and at.
function finalScore(f) { return f ? { home: f.h, away: f.a, ht: f.ht, at: f.at, gp: f.gp, sim: f.sim } : null; }

function currentStage() {
  const po = finals(standings());
  return stages().findIndex(st => st.games.some(id => { const g = po.games[id]; return !g.score; }));
}

// ---------- render ----------
let lastSig = '';
function render(root) {
  root = root || document.getElementById('super-inner');
  if (!root || !LS() || !LU()) return;
  styles();
  load();
  bind(root);
  const lad = standings();
  const done = seasonDone();
  if (V.round == null || !V.manual) {
    const r = S.rounds.findIndex((round, ri) => round.some((g, i) => !result(S.scores[LS().scoreKey(ri, i)])));
    V.round = r < 0 ? S.rounds.length - 1 : r;
  }
  root.innerHTML = `<div class="sr">
    <div class="sr-top">
      <div class="sr-title"><h2>Super Rugby Pacific</h2><span>14 rounds · top-six finals</span></div>
      <div class="sr-toggle">
        <button type="button" class="sr-tbtn${V.view === 'season' ? ' on' : ''}" data-sr="view" data-v="season">Season</button>
        <button type="button" class="sr-tbtn${V.view === 'finals' ? ' on' : ''}" data-sr="view" data-v="finals">Finals</button>
      </div>
    </div>
    <div class="sr-sims">
      <button type="button" class="sim-btn" data-sr="automate"${V.animating ? ' disabled' : ''}>Automate</button>
      <button type="button" class="sim-btn" data-sr="quick">Quick Sim</button>
      <button type="button" class="sim-btn" data-sr="reroll">Re-roll</button>
      <button type="button" class="sim-btn" data-sr="rest">Sim Rest</button>
      <button type="button" class="reset-btn" data-sr="reset">Reset</button>
      <button type="button" class="reset-btn" data-sr="new">New season</button>
    </div>
    <div class="sr-strength">Strength:
      ${Object.keys(STRENGTHS).map(k => `<button type="button" class="sr-chip${S.strength === k ? ' on' : ''}" data-sr="strength" data-v="${k}">${STRENGTHS[k][0]}</button>`).join('')}
      <small>${STRENGTHS[S.strength][1]}</small>
    </div>
    <div class="sr-body">
      <div class="sr-main">${V.view === 'season' ? seasonHTML() : finalsHTML(lad, done)}</div>
      <div class="sr-side">${standingsHTML(lad)}</div>
    </div>
  </div>`;
}

function seasonHTML() {
  const r = V.round;
  const nav = S.rounds.map((round, ri) => {
    const full = round.every((g, i) => result(S.scores[LS().scoreKey(ri, i)]));
    return `<button type="button" class="sr-rbtn${ri === r ? ' on' : ''}${full ? ' done' : ''}" data-sr="round" data-v="${ri}">R${ri + 1}</button>`;
  }).join('');
  const games = S.rounds[r].map((g, i) => gameHTML('s', LS().scoreKey(r, i), g.home, g.away, S.scores[LS().scoreKey(r, i)])).join('');
  return `<div class="sr-rnav">${nav}</div><h3 class="sr-h">Round ${r + 1}${r >= 11 ? ' <small>Derby Round</small>' : ''}</h3><div class="sr-games">${games}</div>`;
}

function gameHTML(kind, key, home, away, s, label) {
  const h = home ? club(home) : null, a = away ? club(away) : null;
  const val = v => (has(v) ? v : '');
  const res = result(s);
  const win = res && res.h !== res.a ? (res.h > res.a ? 'h' : 'a') : '';
  const can = home && away;
  const bg = can ? `background-image: linear-gradient(90deg, ${h.colour}55 0%, transparent 40%, transparent 60%, ${a.colour}55 100%)` : '';
  const box = (f, v, what) => `<input class="sr-in${f === 'ht' || f === 'at' ? ' sr-try' : ''}" inputmode="numeric" maxlength="${f === 'ht' || f === 'at' ? 2 : 3}" value="${val(v)}" data-f="${f}" aria-label="${esc(what)}"${can ? '' : ' disabled'}>`;
  // Under the boxes: bonus points, or what's wrong with the score.
  let note = '';
  if (res) {
    const tags = [];
    const t = tries(s);
    if (kind === 'f' && res.h === res.a) note = '<div class="sr-warn">A final needs a winner.</div>';
    else if (!t && has(s.ht) && has(s.at)) note = '<div class="sr-warn">That\'s more tries than the points allow (5 each).</div>';
    else {
      if (s.gp) tags.push('Golden point');
      if (kind === 's') {
        const b = bonus(s);
        if (b.home) tags.push(`${h.abbr} +${b.home} BP`);
        if (b.away) tags.push(`${a.abbr} +${b.away} BP`);
      }
      if (tags.length) note = `<div class="sr-tag">${tags.join(' · ')}</div>`;
    }
  }
  return `<div class="sr-game" style="${bg}" data-gkey="${kind}:${key}">
    ${label ? `<div class="sr-glabel">${esc(label)}</div>` : ''}
    <div class="sr-grow">
      <span class="sr-team${win === 'a' ? ' lost' : ''}">${crest(home, 46)}<span class="sr-name"><b>${h ? esc(home) : 'TBC'}</b></span></span>
      <span class="sr-scores">
        <span class="sr-cap">Points</span>${box('home', s && s.home, (home || 'TBC') + ' points')}${box('away', s && s.away, (away || 'TBC') + ' points')}
        <span class="sr-cap">Tries</span>${box('ht', s && s.ht, (home || 'TBC') + ' tries')}${box('at', s && s.at, (away || 'TBC') + ' tries')}
      </span>
      <span class="sr-team sr-away${win === 'h' ? ' lost' : ''}"><span class="sr-name"><b>${a ? esc(away) : 'TBC'}</b></span>${crest(away, 46)}</span>
    </div>
    ${note}
  </div>`;
}

function finalsHTML(lad, done) {
  const po = finals(lad);
  const head = po.champion
    ? `<div class="sr-champ">${crest(po.champion, 56)}<div><small>Super Rugby champions</small><b>${esc(po.champion)}</b></div></div>`
    : done ? '' : `<p class="sr-note">The regular season isn't finished, so these are the finals as the ladder sits now.</p>`;
  const pick = `<div class="sr-strength">Finals:
      ${Object.keys(FORMATS).map(k => `<button type="button" class="sr-chip${formatId() === k ? ' on' : ''}" data-sr="format" data-v="${k}" aria-pressed="${formatId() === k}">${FORMATS[k].name}</button>`).join('')}
      <small>${FORMATS[formatId()].blurb}</small></div>`;
  return pick + head + stages().map(st => `<h3 class="sr-h">${st.name}</h3><div class="sr-games">${st.games.map(id => {
    const g = po.games[id];
    const f = S.finals[id];
    const s = f && g.home && f.home === g.home && f.away === g.away ? f : null;
    return gameHTML('f', id, g.home, g.away, finalScore(s), id === 'GF' ? '' : FORMATS[formatId()].games[id]);
  }).join('')}</div>`).join('');
}

function standingsHTML(lad) {
  return `<div class="sr-lrow sr-lhead"><span>#</span><span></span><span>Team</span><span>P</span><span>W</span><span>L</span><span>D</span><span>BP</span><span>PD</span><span>Strk</span><span>Pts</span></div>
    ${lad.map((r, i) => `<div class="sr-lrow${i === 5 ? ' cut6' : i === 1 && formatId() === 'top2' ? ' cut2' : ''}" title="${esc(r.team)}"><span class="sr-lpos">${i + 1}</span>${crest(r.team, 30)}<span class="sr-lteam">${club(r.team).abbr}</span>
      <span>${r.p}</span><span>${r.w}</span><span>${r.l}</span><span>${r.d}</span><span>${r.bp}</span><span>${r.p ? (r.diff > 0 ? '+' : '') + r.diff : '—'}</span><span class="sr-strk sr-strk-${(streak(r.form)[0] || '').toLowerCase()}">${streak(r.form) || '—'}</span><span class="sr-lpts">${r.pts}</span></div>`).join('')}
    <div class="sr-key">${formatId() === 'top2' ? '<span class="k2"></span>Top 2 straight to the semis ' : ''}<span class="k6"></span>Top 6 make the finals</div>
    <p class="sr-note">Win 4, draw 2. Bonus points (BP): 1 for scoring three or more tries than the other side, 1 for losing by 7 or less.</p>`;
}

// ---------- events ----------
let boundRoot = null;
function bind(root) {
  if (boundRoot === root) return;
  boundRoot = root;
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', e => { if (e.target.matches('.sr-in') && e.key === 'Enter') e.target.blur(); });
}
function onInput(e) {
  const el = e.target;
  if (!el.matches('.sr-in')) return;
  const clean = el.value.replace(/\D/g, '').slice(0, 3);
  if (clean !== el.value) el.value = clean;
}
// Saved on change (leaving the box), so the page can redraw without losing focus mid-number.
function onChange(e) {
  const el = e.target;
  if (!el.matches('.sr-in')) return;
  const card = el.closest('[data-gkey]');
  const [kind, key] = card.dataset.gkey.split(':');
  const v = {};
  card.querySelectorAll('.sr-in').forEach(x => { v[x.dataset.f] = x.value === '' ? '' : +x.value; });
  // New points on a simmed game: its tries were for the old score.
  const was = kind === 's' ? S.scores[key] : S.finals[key];
  if (was && was.sim && (el.dataset.f === 'home' || el.dataset.f === 'away')) { v.ht = ''; v.at = ''; }
  const empty = ['home', 'away', 'ht', 'at'].every(f => v[f] === '');
  if (kind === 's') {
    if (empty) delete S.scores[key];
    else S.scores[key] = { home: v.home, away: v.away, ht: v.ht, at: v.at };
  } else {
    const g = finals(standings()).games[key];
    if (empty) delete S.finals[key];
    else S.finals[key] = { home: g.home, away: g.away, h: v.home, a: v.away, ht: v.ht, at: v.at };
  }
  save();
  V.manual = true;   // stay on this round while its scores go in
  // Once focus has landed on the next box.
  setTimeout(redraw, 0);
}
// After a typed score: the games and the ladder again, but not the buttons (a
// click on one is what may have just ended the typing), keeping the cursor in
// whichever box it has moved to.
function redraw() {
  const root = document.getElementById('super-inner');
  if (!root || V.animating || !root.querySelector('.sr-main')) return;
  const at = document.activeElement;
  const held = at && at.matches && at.matches('.sr-in') ? [at.closest('[data-gkey]').dataset.gkey, at.dataset.f] : null;
  const lad = standings();
  const tmp = document.createElement('div');
  if (V.view === 'season') {
    tmp.innerHTML = seasonHTML();
    root.querySelector('.sr-games').innerHTML = tmp.querySelector('.sr-games').innerHTML;
    const fresh = tmp.querySelectorAll('.sr-rbtn');
    root.querySelectorAll('.sr-rbtn').forEach((b, k) => { b.className = fresh[k].className; });
  } else root.querySelector('.sr-main').innerHTML = finalsHTML(lad, seasonDone());
  root.querySelector('.sr-side').innerHTML = standingsHTML(lad);
  if (held) {
    const el = root.querySelector(`[data-gkey="${held[0]}"] [data-f="${held[1]}"]`);
    if (el) { el.focus({ preventScroll: true }); el.select(); }
  }
}
function onClick(e) {
  const b = e.target.closest('[data-sr]');
  if (!b || b.disabled || V.animating) return;
  const act = b.dataset.sr, v = b.dataset.v;
  if (act === 'view') { V.view = v; render(); return; }
  if (act === 'round') { V.round = +v; V.manual = true; render(); return; }
  if (act === 'format') {
    if (v === formatId()) return;
    // Scores stay with the two sides that played, so a final both formats
    // share keeps its score.
    if (Object.keys(S.finals).length && !confirm('Change the finals format? Finals scores that no longer fit drop out.')) return;
    if (v === 'lucky') delete S.finalsFormat; else S.finalsFormat = v;
    save(); render(); return;
  }
  if (act === 'strength') {
    if (S.strength === v && v !== 'random') return;
    if (Object.keys(S.scores).length + Object.keys(S.finals).length && !confirm('Change the teams\' strength? Scores stay; only sims from here on use it.')) return;
    S.strength = v;
    S.seeds = strengthSeeds(v, S.teams, String(Math.floor(Math.random() * 1e9)));
    save(); render(); return;
  }
  if (act === 'reset') {
    if (!confirm('Clear every score, season and finals? The fixture stays.')) return;
    S.scores = {}; S.finals = {}; V.manual = false; save(); render(); return;
  }
  if (act === 'new') {
    if (!confirm('Start a new season? A new fixture, and every score goes.')) return;
    const fmt = S.finalsFormat;
    S = newSeason(S.strength);
    if (fmt) S.finalsFormat = fmt; V.manual = false; save(); render(); return;
  }
  if (V.view === 'finals') return finalsSim(act);
  V.manual = true;   // a simmed round stays on screen
  if (act === 'quick') { Object.assign(S.scores, simRound(V.round)); }
  else if (act === 'reroll') { Object.assign(S.scores, simRound(V.round, true)); }
  else if (act === 'rest') {
    for (let r = V.round; r < S.rounds.length; r++) Object.assign(S.scores, simRound(r));
    V.manual = false;
  } else if (act === 'automate') { automate(V.round); return; }
  save(); render();
}
function finalsSim(act) {
  let si = currentStage();
  // Re-roll goes back over the latest week with a simmed game in it.
  if (act === 'reroll') {
    const po = finals(standings());
    const last = stages().map(st => st.games.some(id => po.games[id].score && po.games[id].score.sim)).lastIndexOf(true);
    if (last >= 0) si = last;
  }
  if (si < 0) return;
  if (act === 'quick' || act === 'automate') simStage(si);
  else if (act === 'reroll') simStage(si, true);
  else if (act === 'rest') for (let k = si; k < stages().length; k++) simStage(k);
  save(); render();
}

// Automate: the round's empty games play out live, half by half, over
// about ten seconds, then the scores stay.
function automate(r) {
  const sims = simRound(r);
  const keys = Object.keys(sims);
  if (!keys.length) return;
  V.animating = true;
  render();
  const tls = keys.map(k => {
    const gi = +k.split('G')[1];
    const g = S.rounds[r][gi];
    return { k, tl: timeline(g, r, gi, sims[k]) };
  });
  const root = document.getElementById('super-inner');
  const start = performance.now(), dur = 10000;
  const frame = () => {
    const t = Math.min(1, (performance.now() - start) / dur);
    tls.forEach(({ k, tl }) => {
      let st = null;
      for (const s of tl.steps) { if (s.t <= t) st = s; else break; }
      const card = root.querySelector(`[data-gkey="s:${k}"]`);
      if (!card) return;
      const ins = card.querySelectorAll('.sr-in');
      const now = { home: st ? st.home : 0, away: st ? st.away : 0, ht: st ? st.homeTries : 0, at: st ? st.awayTries : 0 };
      ins.forEach(x => { x.value = now[x.dataset.f]; });
      const p = tl.periods.find(x => t < x.end) || tl.periods[tl.periods.length - 1];
      let tag = card.querySelector('.sr-live');
      if (!tag) { tag = document.createElement('div'); tag.className = 'sr-live'; card.appendChild(tag); }
      tag.textContent = t >= 1 ? 'Full time' : ({ '1H': '1st half', '2H': '2nd half', GP: 'Golden point' })[p.label] || p.label;
    });
    if (t < 1) requestAnimationFrame(frame);
    else { Object.assign(S.scores, sims); V.animating = false; save(); render(); }
  };
  requestAnimationFrame(frame);
}

// ---------- styles ----------
let styled = false;
function styles() {
  if (styled) return;
  styled = true;
  const css = `
.sr { max-width: 1180px; margin: 0 auto; padding: 14px 16px 40px; color: #fff; }
.sr-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.sr-title h2 { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 30px; margin: 0; display: inline; }
.sr-title span { color: #8888aa; font-size: 13px; margin-left: 10px; }
.sr-toggle { display: flex; gap: 4px; background: #16213E; border-radius: 10px; padding: 3px; }
.sr-tbtn { background: none; border: 0; color: #aab; font-weight: 700; padding: 7px 16px; border-radius: 8px; cursor: pointer; }
.sr-tbtn.on { background: #fff; color: #111; }
.sr-sims { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 8px; }
.sr-strength { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; color: #aab; font-size: 13px; margin-bottom: 12px; }
.sr-strength small { color: #8888aa; }
.sr-chip { background: #16213E; border: 1px solid #2a2a4a; color: #ccd; border-radius: 999px; padding: 4px 12px; cursor: pointer; font-size: 12px; font-weight: 700; }
.sr-chip.on { background: #fff; color: #111; border-color: #fff; }
.sr-body { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 18px; align-items: start; }
@media (max-width: 860px) { .sr-body { grid-template-columns: 1fr; } }
.sr-rnav { display: flex; flex-wrap: wrap; gap: 4px; }
.sr-rbtn { background: #16213E; border: 1px solid #2a2a4a; color: #aab; border-radius: 6px; font-size: 11px; font-weight: 700; padding: 4px 0; width: 38px; cursor: pointer; }
.sr-rbtn.done { color: #6fd08c; }
.sr-rbtn.on { background: #fff; color: #111; border-color: #fff; }
.sr-h { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 20px; margin: 16px 0 8px; }
.sr-games { display: grid; gap: 6px; }
.sr-game { background-color: #16213E; border: 1px solid #2a2a4a; border-radius: 10px; padding: 8px 10px; }
.sr-glabel { color: #8888aa; font-size: 11px; font-weight: 700; text-align: center; margin-bottom: 4px; letter-spacing: .3px; }
.sr-grow { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
.sr-team { display: flex; align-items: center; gap: 8px; min-width: 0; }
.sr-team.lost { opacity: .55; }
.sr-away { justify-content: flex-end; text-align: right; }
.sr-name { display: flex; flex-direction: column; min-width: 0; }
.sr-name b { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 18px; line-height: 1.05; }
@media (max-width: 480px) { .sr-name b { font-size: 14px; } .sr-team { flex-direction: column; gap: 4px; text-align: center; } .sr-team.sr-away { flex-direction: column-reverse; } .sr-in { width: 46px; } }
.sr-h small { color: #e6c766; font-size: 13px; margin-left: 6px; }
.sr-name small { color: #aab; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sr-crest { width: var(--s); height: calc(var(--s) * .8); flex: none; display: inline-flex; align-items: center; justify-content: center; }
.sr-crest img { width: 100%; height: 100%; object-fit: contain; }
.sr-crest-tbc { background: #22223a; border-radius: 50%; color: #8888aa; font-weight: 700; font-size: 12px; }
.sr-scores { display: grid; grid-template-columns: auto auto; gap: 2px 6px; justify-items: center; }
.sr-cap { grid-column: 1 / -1; color: #8888aa; font-size: 10px; font-weight: 700; letter-spacing: .4px; text-transform: uppercase; }
.sr-in.sr-try { height: 26px; font-size: 15px; }
.sr-in { width: 54px; height: 40px; text-align: center; font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 22px; background: #0d1530; color: #fff; border: 1px solid #2a2a4a; border-radius: 8px; font-variant-numeric: tabular-nums; }
.sr-in:focus { outline: none; border-color: #fff; }
.sr-in:disabled { opacity: .4; }
.sr-warn { color: #ffb3b3; font-size: 12px; text-align: center; margin-top: 4px; }
.sr-tag, .sr-live { color: #8888aa; font-size: 11px; font-weight: 700; text-align: center; margin-top: 4px; letter-spacing: .4px; }
.sr-live { color: #ffb3b3; }
.sr-note { color: #8888aa; font-size: 13px; }
.sr-champ { display: flex; align-items: center; gap: 14px; background: linear-gradient(90deg, #3a2f10, #16213E); border: 1px solid #c9a227; border-radius: 12px; padding: 12px 16px; margin-top: 6px; }
.sr-champ small { display: block; color: #e6c766; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .6px; }
.sr-champ b { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 24px; }
.sr-side { background: #16213E; border: 1px solid #2a2a4a; border-radius: 12px; padding: 10px 12px 12px; position: sticky; top: 10px; }
.sr-conf { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 16px; margin: 6px 0 4px; }
.sr-conf ~ .sr-conf { margin-top: 14px; }
.sr-lrow { display: grid; grid-template-columns: 18px 34px minmax(36px, 1fr) 20px 20px 20px 20px 24px 40px 32px 30px; align-items: center; gap: 2px; font-size: 13px; padding: 3px 0; border-bottom: 1px solid #22223a; font-variant-numeric: tabular-nums; }
.sr-lrow > span:nth-child(n+4) { text-align: right; }
.sr-lhead { color: #8888aa; font-size: 11px; font-weight: 700; }
.sr-lpos { color: #8888aa; }
.sr-lteam { font-weight: 700; padding-left: 4px; }
.sr-lpts { font-weight: 700; }
.sr-lrow.cut6 { border-bottom: 2px solid #6fd08c; }
.sr-strk-w { color: #6fd08c; } .sr-strk-l { color: #ff8a8a; }
.sr-key { display: flex; align-items: center; gap: 6px; color: #8888aa; font-size: 11px; margin-top: 8px; }
.sr-key span { display: inline-block; width: 14px; height: 0; }
.sr-key .k6 { border-top: 2px solid #6fd08c; }
.sr-lrow.cut2 { border-bottom: 2px dashed #a98cf0; }
.sr-key .k2 { border-top: 2px dashed #a98cf0; }
`;
  const el = document.createElement('style');
  el.textContent = css;
  document.head.appendChild(el);
}

window.SuperRugby = { render, _debug: { get S() { return S; }, standings, finals } };
})();
