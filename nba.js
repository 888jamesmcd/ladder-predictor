// NBA predictor: one top-bar tab, the same season as the NBA Universe.
//
// A 41-game season (every side plays once a round), East and West standings,
// then single-game playoffs: a play-in for 7th to 10th in each conference,
// 1v8 / 2v7 / 3v6 / 4v5, the conference semis and finals, the NBA Finals.
// The fixture comes from universe.js (UNIVERSE_CONFIG.nba) and the games from
// sim.js, so a sim here plays exactly like a Universe game.
//
// Self-contained like cricket.js: index.html gives it a panel (#nba-content),
// calls window.NBA.render() when the tab opens, and hands it the save-slot
// aware storage as window.lpCloudStorage. Everything lives under lp_nba.
(function () {
'use strict';

const KEY = 'lp_nba';
const LS = () => window.LadderSim;
const LU = () => window.LadderUniverse;
const scfg = () => LU().UNIVERSE_CONFIG.nba;
const SEASON_KEY = 'nbaManual';

const STAGES = [
  { id: 'PI', name: 'Play-in', games: ['EPI1', 'EPI2', 'WPI1', 'WPI2'] },
  { id: 'PI2', name: 'Play-in: last spot', games: ['EPI3', 'WPI3'] },
  { id: 'R1', name: 'First Round', games: ['ER1', 'ER4', 'ER3', 'ER2', 'WR1', 'WR4', 'WR3', 'WR2'] },
  { id: 'R2', name: 'Conference Semi-finals', games: ['ESF1', 'ESF2', 'WSF1', 'WSF2'] },
  { id: 'CF', name: 'Conference Finals', games: ['ECF', 'WCF'] },
  { id: 'NF', name: 'NBA Finals', games: ['GF'] },
];
const GAME_NAMES = {
  PI1: '7th v 8th, winner is the 7 seed', PI2: '9th v 10th, loser is out',
  PI3: 'For the 8 seed', R1: '1 v 8', R2: '2 v 7', R3: '3 v 6', R4: '4 v 5',
  SF1: 'Semi-final', SF2: 'Semi-final', CF: 'Conference Final',
};

let S = null;                 // the saved season
let V = { view: 'season', round: null, manual: false, animating: false };
let runSeed = Date.now() % 100000;

// ---------- data ----------
function store() { return window.lpCloudStorage || null; }
function load() {
  S = null;
  try { const raw = store() && store().getItem(KEY); if (raw) S = JSON.parse(raw); } catch (e) { console.warn('NBA load failed', e); }
  if (!S || !S.rounds) { S = newSeason('level'); save(); }
}
function save() { try { if (store()) store().setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn('NBA save failed', e); } }

function newSeason(strength, seed) {
  seed = seed || String(Math.floor(Math.random() * 1e9));
  const c = scfg();
  const teams = c.teams.slice();
  const rng = LS().makeRng(LS().hashKey(seed + '|fixture'));
  const pairings = LU().generatePairings(teams, c.rounds, rng, c, [], []);
  const rounds = LU().assignHomeAway(pairings, teams, rng).map(r => r.map(g => ({ home: g.home, away: g.away })));
  return { v: 1, seed, strength, seeds: LU().startingTalent(teams, strength, seed, LU().UNIVERSE_CONFIG), teams, rounds, scores: {}, finals: {} };
}

// ---------- clubs ----------
function club(t) {
  const c = window.nbaClubs && window.nbaClubs()[t];
  return { name: t, abbr: c ? c[0] : (t || 'TBC').slice(0, 3).toUpperCase(), colour: c ? c[2][0] : '#22223a', logo: t ? `logos/${t} Logo.png` : '' };
}
const nick = t => t.split(' ').slice(t === 'Portland Trail Blazers' ? 1 : -1).join(' ');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const crest = (t, s) => t ? `<span class="nb-crest" style="--s:${s || 30}px"><img src="${encodeURI(club(t).logo)}" alt="" loading="lazy"></span>` : `<span class="nb-crest nb-crest-tbc" style="--s:${s || 30}px">?</span>`;

// ---------- results ----------
// A typed score counts once both sides have one and they differ (no draws).
function result(s) {
  if (!s || s.home === '' || s.away === '' || s.home == null || s.away == null) return null;
  const h = +s.home, a = +s.away;
  if (!(h >= 0) || !(a >= 0) || h === a) return null;
  return { h, a };
}
function standings() {
  const rows = {};
  S.teams.forEach(t => { rows[t] = { team: t, p: 0, w: 0, l: 0, f: 0, a: 0, diff: 0, form: [] }; });
  S.rounds.forEach((round, r) => round.forEach((g, i) => {
    const res = result(S.scores[LS().scoreKey(r, i)]);
    if (!res) return;
    const H = rows[g.home], A = rows[g.away];
    H.p++; A.p++; H.f += res.h; H.a += res.a; A.f += res.a; A.a += res.h;
    if (res.h > res.a) { H.w++; A.l++; H.form.push('W'); A.form.push('L'); } else { A.w++; H.l++; H.form.push('L'); A.form.push('W'); }
  }));
  const list = Object.values(rows);
  list.forEach(r => { r.diff = r.f - r.a; });
  const pct = r => (r.p ? r.w / r.p : 0);
  return list.sort((x, y) => pct(y) - pct(x) || y.w - x.w || y.diff - x.diff || y.f - x.f || x.team.localeCompare(y.team));
}
function streak(form) {
  if (!form.length) return '';
  const last = form[form.length - 1];
  let n = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === last; i--) n++;
  return last + n;
}
function seasonDone() { return S.rounds.every((round, r) => round.every((g, i) => result(S.scores[LS().scoreKey(r, i)]))); }

// The playoffs, from the standings as they are. A stored score only counts
// while the same two sides are still in that game.
function playoffs(ladder) {
  const order = ladder.map(r => r.team);
  const results = {}, games = {};
  STAGES.forEach(st => st.games.forEach(id => {
    const m = LU().nbaMatchup(id, order, results, scfg());
    const f = S.finals[id];
    const g = { id, home: m && m.home, away: m && m.away, score: null };
    if (m && f && f.home === m.home && f.away === m.away) {
      const res = result(finalScore(f));
      if (res) {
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
  return LS().computeRatings({ teams: S.teams, rounds: S.rounds, scores: scoresForSim(), seeds: S.seeds, config: LS().SIM_CONFIG, sport: 'nba', upToRound }).current;
}
// computeRatings reads 0-0 as no game; typed level scores shouldn't teach it anything either.
function scoresForSim() {
  const out = {};
  Object.keys(S.scores).forEach(k => { if (result(S.scores[k])) out[k] = S.scores[k]; });
  return out;
}
function simOne(home, away, ratings, rng) {
  const res = LS().simulateGame({ home, away, ratings, config: LS().SIM_CONFIG, sport: 'nba', rng });
  return res.ot ? { home: res.home, away: res.away, ot: res.ot, sim: true } : { home: res.home, away: res.away, sim: true };
}
// Fill this round's empty games (reroll: the simmed ones too; typed scores stay).
function simRound(r, reroll) {
  const rng = LS().makeRng(runSeed++);
  const ratings = ratingsNow(r);
  const out = {};
  S.rounds[r].forEach((g, i) => {
    const k = LS().scoreKey(r, i), cur = S.scores[k];
    if (result(cur) && !(reroll && cur.sim)) return;
    out[k] = simOne(g.home, g.away, ratings, rng);
  });
  return out;
}
function simStage(si, reroll) {
  const lad = standings();
  const po = playoffs(lad);
  const rng = LS().makeRng(runSeed++);
  const ratings = ratingsNow(S.rounds.length);
  let n = 0;
  STAGES[si].games.forEach(id => {
    const g = po.games[id];
    if (!g.home || !g.away) return;
    if (g.score && !(reroll && g.score.sim)) return;
    const r = simOne(g.home, g.away, ratings, rng);
    S.finals[id] = { home: g.home, away: g.away, h: r.home, a: r.away, sim: true };
    if (r.ot) S.finals[id].ot = r.ot;
    po.results[id] = r.home > r.away ? { winner: g.home, loser: g.away } : { winner: g.away, loser: g.home };
    n++;
  });
  return n;
}
// Finals are stored as { home, away, h, a, ot, sim }: the two sides by name
// (so a changed ladder drops the score) and the score in h and a.
function finalScore(f) { return f ? { home: f.h, away: f.a, ot: f.ot, sim: f.sim } : null; }

function currentStage() {
  const po = playoffs(standings());
  return STAGES.findIndex(st => st.games.some(id => { const g = po.games[id]; return !g.score; }));
}

// ---------- render ----------
let lastSig = '';
function render(root) {
  root = root || document.getElementById('nba-inner');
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
  root.innerHTML = `<div class="nb">
    <div class="nb-top">
      <div class="nb-title"><h2>NBA</h2><span>41-game season · single-game playoffs</span></div>
      <div class="nb-toggle">
        <button type="button" class="nb-tbtn${V.view === 'season' ? ' on' : ''}" data-nb="view" data-v="season">Season</button>
        <button type="button" class="nb-tbtn${V.view === 'playoffs' ? ' on' : ''}" data-nb="view" data-v="playoffs">Playoffs</button>
      </div>
    </div>
    <div class="nb-sims">
      <button type="button" class="sim-btn" data-nb="automate"${V.animating ? ' disabled' : ''}>Automate</button>
      <button type="button" class="sim-btn" data-nb="quick">Quick Sim</button>
      <button type="button" class="sim-btn" data-nb="reroll">Re-roll</button>
      <button type="button" class="sim-btn" data-nb="rest">Sim Rest</button>
      <button type="button" class="reset-btn" data-nb="reset">Reset</button>
      <button type="button" class="reset-btn" data-nb="new">New season</button>
    </div>
    <div class="nb-strength">Strength:
      ${['level', 'random'].map(k => `<button type="button" class="nb-chip${S.strength === k ? ' on' : ''}" data-nb="strength" data-v="${k}">${k === 'level' ? 'Level' : 'Random'}</button>`).join('')}
      <small>${S.strength === 'random' ? 'A random pecking order. Tap Random again for a new one.' : 'Everyone starts even; form decides the rest.'}</small>
    </div>
    <div class="nb-body">
      <div class="nb-main">${V.view === 'season' ? seasonHTML() : playoffsHTML(lad, done)}</div>
      <div class="nb-side">${standingsHTML(lad)}</div>
    </div>
  </div>`;
}

function seasonHTML() {
  const r = V.round;
  const nav = S.rounds.map((round, ri) => {
    const full = round.every((g, i) => result(S.scores[LS().scoreKey(ri, i)]));
    return `<button type="button" class="nb-rbtn${ri === r ? ' on' : ''}${full ? ' done' : ''}" data-nb="round" data-v="${ri}">R${ri + 1}</button>`;
  }).join('');
  const games = S.rounds[r].map((g, i) => gameHTML('s', LS().scoreKey(r, i), g.home, g.away, S.scores[LS().scoreKey(r, i)])).join('');
  return `<div class="nb-rnav">${nav}</div><h3 class="nb-h">Round ${r + 1}</h3><div class="nb-games">${games}</div>`;
}

function gameHTML(kind, key, home, away, s, label) {
  const h = home ? club(home) : null, a = away ? club(away) : null;
  const val = v => (v == null || v === '' ? '' : v);
  const hs = s ? val(s.home) : '', as = s ? val(s.away) : '';
  const level = s && hs !== '' && as !== '' && +hs === +as;
  const res = result(s);
  const win = res ? (res.h > res.a ? 'h' : 'a') : '';
  const can = home && away;
  const bg = can ? `background-image: linear-gradient(90deg, ${h.colour}55 0%, transparent 40%, transparent 60%, ${a.colour}55 100%)` : '';
  return `<div class="nb-game" style="${bg}" data-gkey="${kind}:${key}">
    ${label ? `<div class="nb-glabel">${esc(label)}</div>` : ''}
    <div class="nb-grow">
      <span class="nb-team${win === 'a' ? ' lost' : ''}">${crest(home)}<span class="nb-name"><b>${h ? h.abbr : 'TBC'}</b><small>${h ? esc(nick(home)) : ''}</small></span></span>
      <span class="nb-scores">
        <input class="nb-in" inputmode="numeric" maxlength="3" value="${hs}" data-side="home" aria-label="${esc(home || 'TBC')} score"${can ? '' : ' disabled'}>
        <input class="nb-in" inputmode="numeric" maxlength="3" value="${as}" data-side="away" aria-label="${esc(away || 'TBC')} score"${can ? '' : ' disabled'}>
      </span>
      <span class="nb-team nb-away${win === 'h' ? ' lost' : ''}"><span class="nb-name"><b>${a ? a.abbr : 'TBC'}</b><small>${a ? esc(nick(away)) : ''}</small></span>${crest(away)}</span>
    </div>
    ${level ? '<div class="nb-warn">No draws in the NBA: give someone the win.</div>' : s && s.ot && res ? `<div class="nb-tag">Final · ${s.ot > 1 ? s.ot + 'OT' : 'OT'}</div>` : ''}
  </div>`;
}

function playoffsHTML(lad, done) {
  const po = playoffs(lad);
  const head = po.champion
    ? `<div class="nb-champ">${crest(po.champion, 56)}<div><small>NBA champions</small><b>${esc(po.champion)}</b></div></div>`
    : done ? '' : `<p class="nb-note">The regular season isn't finished, so these are the playoffs as the standings sit now.</p>`;
  return head + STAGES.map(st => `<h3 class="nb-h">${st.name}</h3><div class="nb-games">${st.games.map(id => {
    const g = po.games[id];
    const f = S.finals[id];
    const s = f && g.home && f.home === g.home && f.away === g.away ? f : null;
    const conf = id === 'GF' ? '' : (id[0] === 'E' ? 'East' : 'West') + ' · ';
    return gameHTML('f', id, g.home, g.away, finalScore(s), id === 'GF' ? 'NBA Finals' : conf + GAME_NAMES[id.slice(1)]);
  }).join('')}</div>`).join('');
}

function standingsHTML(lad) {
  const c = scfg().conferences;
  const pct = r => (r.p ? (r.w / r.p).toFixed(3).replace(/^0/, '') : '.000');
  return ['East', 'West'].map(conf => {
    const rows = lad.filter(r => c[conf].includes(r.team));
    const top = rows[0];
    const gb = r => { const v = ((top.w - r.w) + (r.l - top.l)) / 2; return v === 0 ? '—' : v.toFixed(1).replace(/\.0$/, ''); };
    return `<div class="nb-conf">${conf}ern Conference</div>
      <div class="nb-lrow nb-lhead"><span>#</span><span></span><span>Team</span><span>W</span><span>L</span><span>PCT</span><span>GB</span><span>PD</span><span>Strk</span></div>
      ${rows.map((r, i) => `<div class="nb-lrow${i === 5 ? ' cut6' : i === 9 ? ' cut10' : ''}"><span class="nb-lpos">${i + 1}</span>${crest(r.team, 22)}<span class="nb-lteam">${club(r.team).abbr}</span>
        <span>${r.w}</span><span>${r.l}</span><span>${pct(r)}</span><span>${gb(r)}</span><span>${r.p ? (r.diff > 0 ? '+' : '') + r.diff : '—'}</span><span class="nb-strk nb-strk-${(streak(r.form)[0] || '').toLowerCase()}">${streak(r.form) || '—'}</span></div>`).join('')}`;
  }).join('') + '<div class="nb-key"><span class="k6"></span>Top 6 into the playoffs <span class="k10"></span>7–10 play-in</div>';
}

// ---------- events ----------
let boundRoot = null;
function bind(root) {
  if (boundRoot === root) return;
  boundRoot = root;
  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', e => { if (e.target.matches('.nb-in') && e.key === 'Enter') e.target.blur(); });
}
function onInput(e) {
  const el = e.target;
  if (!el.matches('.nb-in')) return;
  const clean = el.value.replace(/\D/g, '').slice(0, 3);
  if (clean !== el.value) el.value = clean;
}
// Saved on change (leaving the box), so the page can redraw without losing focus mid-number.
function onChange(e) {
  const el = e.target;
  if (!el.matches('.nb-in')) return;
  const card = el.closest('[data-gkey]');
  const [kind, key] = card.dataset.gkey.split(':');
  const ins = card.querySelectorAll('.nb-in');
  const hs = ins[0].value, as = ins[1].value;
  if (kind === 's') {
    if (hs === '' && as === '') delete S.scores[key];
    else S.scores[key] = { home: hs === '' ? '' : +hs, away: as === '' ? '' : +as };
  } else {
    const po = playoffs(standings());
    const g = po.games[key];
    if (hs === '' && as === '') delete S.finals[key];
    else S.finals[key] = { home: g.home, away: g.away, h: hs === '' ? '' : +hs, a: as === '' ? '' : +as };
  }
  save();
  render();
}
function onClick(e) {
  const b = e.target.closest('[data-nb]');
  if (!b || b.disabled || V.animating) return;
  const act = b.dataset.nb, v = b.dataset.v;
  if (act === 'view') { V.view = v; render(); return; }
  if (act === 'round') { V.round = +v; V.manual = true; render(); return; }
  if (act === 'strength') {
    if (S.strength === v && v !== 'random') return;
    if (Object.keys(S.scores).length + Object.keys(S.finals).length && !confirm('Change the teams\' strength? Scores stay; only sims from here on use it.')) return;
    S.strength = v;
    S.seeds = LU().startingTalent(S.teams, v, String(Math.floor(Math.random() * 1e9)), LU().UNIVERSE_CONFIG);
    save(); render(); return;
  }
  if (act === 'reset') {
    if (!confirm('Clear every score, season and playoffs? The fixture stays.')) return;
    S.scores = {}; S.finals = {}; V.manual = false; save(); render(); return;
  }
  if (act === 'new') {
    if (!confirm('Start a new season? A new fixture, and every score goes.')) return;
    S = newSeason(S.strength); V.manual = false; save(); render(); return;
  }
  if (V.view === 'playoffs') return playoffSim(act);
  if (act === 'quick') { Object.assign(S.scores, simRound(V.round)); }
  else if (act === 'reroll') { Object.assign(S.scores, simRound(V.round, true)); }
  else if (act === 'rest') {
    for (let r = V.round; r < S.rounds.length; r++) Object.assign(S.scores, simRound(r));
    V.manual = false;
  } else if (act === 'automate') { automate(V.round); return; }
  save(); render();
}
function playoffSim(act) {
  let si = currentStage();
  if (si < 0) { if (act === 'reroll') si = STAGES.length - 1; else return; }
  if (act === 'quick' || act === 'automate') simStage(si);
  else if (act === 'reroll') simStage(si, true);
  else if (act === 'rest') for (let k = si; k < STAGES.length; k++) simStage(k);
  save(); render();
}

// Automate: the round's empty games play out live, quarter by quarter, over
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
    return { k, tl: LS().buildMatchTimeline({ sport: 'nba', seasonKey: SEASON_KEY, roundIdx: r, gameIdx: gi, game: g, score: sims[k] }) };
  });
  const root = document.getElementById('nba-inner');
  const start = performance.now(), dur = 10000;
  const frame = () => {
    const t = Math.min(1, (performance.now() - start) / dur);
    tls.forEach(({ k, tl }) => {
      let st = null;
      for (const s of tl.steps) { if (s.t <= t) st = s; else break; }
      const card = root.querySelector(`[data-gkey="s:${k}"]`);
      if (!card) return;
      const ins = card.querySelectorAll('.nb-in');
      ins[0].value = st ? st.home : 0; ins[1].value = st ? st.away : 0;
      const p = tl.periods.find(x => t < x.end) || tl.periods[tl.periods.length - 1];
      let tag = card.querySelector('.nb-live');
      if (!tag) { tag = document.createElement('div'); tag.className = 'nb-live'; card.appendChild(tag); }
      tag.textContent = t >= 1 ? 'Final' : p.label;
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
.nb { max-width: 1180px; margin: 0 auto; padding: 14px 16px 40px; color: #fff; }
.nb-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.nb-title h2 { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 30px; margin: 0; display: inline; }
.nb-title span { color: #8888aa; font-size: 13px; margin-left: 10px; }
.nb-toggle { display: flex; gap: 4px; background: #16213E; border-radius: 10px; padding: 3px; }
.nb-tbtn { background: none; border: 0; color: #aab; font-weight: 700; padding: 7px 16px; border-radius: 8px; cursor: pointer; }
.nb-tbtn.on { background: #fff; color: #111; }
.nb-sims { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 8px; }
.nb-strength { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; color: #aab; font-size: 13px; margin-bottom: 12px; }
.nb-strength small { color: #8888aa; }
.nb-chip { background: #16213E; border: 1px solid #2a2a4a; color: #ccd; border-radius: 999px; padding: 4px 12px; cursor: pointer; font-size: 12px; font-weight: 700; }
.nb-chip.on { background: #fff; color: #111; border-color: #fff; }
.nb-body { display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 18px; align-items: start; }
@media (max-width: 860px) { .nb-body { grid-template-columns: 1fr; } }
.nb-rnav { display: flex; flex-wrap: wrap; gap: 4px; }
.nb-rbtn { background: #16213E; border: 1px solid #2a2a4a; color: #aab; border-radius: 6px; font-size: 11px; font-weight: 700; padding: 4px 0; width: 38px; cursor: pointer; }
.nb-rbtn.done { color: #6fd08c; }
.nb-rbtn.on { background: #fff; color: #111; border-color: #fff; }
.nb-h { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 20px; margin: 16px 0 8px; }
.nb-games { display: grid; gap: 6px; }
.nb-game { background-color: #16213E; border: 1px solid #2a2a4a; border-radius: 10px; padding: 8px 10px; }
.nb-glabel { color: #8888aa; font-size: 11px; font-weight: 700; text-align: center; margin-bottom: 4px; letter-spacing: .3px; }
.nb-grow { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
.nb-team { display: flex; align-items: center; gap: 8px; min-width: 0; }
.nb-team.lost { opacity: .55; }
.nb-away { justify-content: flex-end; text-align: right; }
.nb-name { display: flex; flex-direction: column; min-width: 0; }
.nb-name b { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 18px; line-height: 1; }
.nb-name small { color: #aab; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nb-crest { width: var(--s); height: var(--s); flex: none; display: inline-flex; align-items: center; justify-content: center; }
.nb-crest img { width: 100%; height: 100%; object-fit: contain; }
.nb-crest-tbc { background: #22223a; border-radius: 50%; color: #8888aa; font-weight: 700; font-size: 12px; }
.nb-scores { display: flex; gap: 6px; }
.nb-in { width: 54px; height: 40px; text-align: center; font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 22px; background: #0d1530; color: #fff; border: 1px solid #2a2a4a; border-radius: 8px; font-variant-numeric: tabular-nums; }
.nb-in:focus { outline: none; border-color: #fff; }
.nb-in:disabled { opacity: .4; }
.nb-warn { color: #ffb3b3; font-size: 12px; text-align: center; margin-top: 4px; }
.nb-tag, .nb-live { color: #8888aa; font-size: 11px; font-weight: 700; text-align: center; margin-top: 4px; letter-spacing: .4px; }
.nb-live { color: #ffb3b3; }
.nb-note { color: #8888aa; font-size: 13px; }
.nb-champ { display: flex; align-items: center; gap: 14px; background: linear-gradient(90deg, #3a2f10, #16213E); border: 1px solid #c9a227; border-radius: 12px; padding: 12px 16px; margin-top: 6px; }
.nb-champ small { display: block; color: #e6c766; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .6px; }
.nb-champ b { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 24px; }
.nb-side { background: #16213E; border: 1px solid #2a2a4a; border-radius: 12px; padding: 10px 12px 12px; position: sticky; top: 10px; }
.nb-conf { font-family: 'AFL Modern', 'DIN Next LT Pro', sans-serif; font-size: 16px; margin: 6px 0 4px; }
.nb-conf ~ .nb-conf { margin-top: 14px; }
.nb-lrow { display: grid; grid-template-columns: 18px 26px minmax(36px, 1fr) 24px 24px 40px 32px 40px 34px; align-items: center; gap: 2px; font-size: 13px; padding: 3px 0; border-bottom: 1px solid #22223a; font-variant-numeric: tabular-nums; }
.nb-lrow > span:nth-child(n+4) { text-align: right; }
.nb-lhead { color: #8888aa; font-size: 11px; font-weight: 700; }
.nb-lpos { color: #8888aa; }
.nb-lteam { font-weight: 700; }
.nb-lrow.cut6 { border-bottom: 2px solid #6fd08c; }
.nb-lrow.cut10 { border-bottom: 2px dashed #e6c766; }
.nb-strk-w { color: #6fd08c; } .nb-strk-l { color: #ff8a8a; }
.nb-key { display: flex; align-items: center; gap: 6px; color: #8888aa; font-size: 11px; margin-top: 8px; }
.nb-key span { display: inline-block; width: 14px; height: 0; }
.nb-key .k6 { border-top: 2px solid #6fd08c; } .nb-key .k10 { border-top: 2px dashed #e6c766; margin-left: 8px; }
`;
  const el = document.createElement('style');
  el.textContent = css;
  document.head.appendChild(el);
}

window.NBA = { render, _debug: { get S() { return S; }, standings, playoffs } };
})();
