// Cricket predictor: one top-bar tab with a Tests | BBL switch.
//
// Self-contained on purpose: NRL, AFL, the World Cup and the Universe don't
// know it exists. index.html only gives it a panel (#cricket-content), calls
// window.Cricket.render() when the tab is opened, and hands it the save-slot
// aware storage as window.lpCloudStorage. Everything it keeps lives under one
// key, lp_cricket.
//
// No real-world fixtures or results: both seasons are our own draws, made in
// rounds where a side plays once, the same way the Cricket Universe makes its
// (cricket-universe.js, CricketUniverseEngine). Only the squads are real.
(function () {
'use strict';

// ============================================================
// BBL DATA
// Squads: sportstralia, as of 7 Dec 2026.
// ============================================================
const BBL_TEAMS = {
  STR: { name: 'Adelaide Strikers',   short: 'Strikers',   bg: '#0a8fd6', fg: '#ffffff', logo: 'logos/Adelaide Strikers Logo.svg' },
  HEA: { name: 'Brisbane Heat',       short: 'Heat',       bg: '#00a6a0', fg: '#ffffff', logo: 'logos/Brisbane Heat Logo.svg' },
  HUR: { name: 'Hobart Hurricanes',   short: 'Hurricanes', bg: '#6b2c91', fg: '#ffffff', logo: 'logos/Hobart Hurricanes Logo.svg' },
  REN: { name: 'Melbourne Renegades', short: 'Renegades',  bg: '#e0242b', fg: '#ffffff', logo: 'logos/Melbourne Renegades Logo.svg' },
  STA: { name: 'Melbourne Stars',     short: 'Stars',      bg: '#00a651', fg: '#ffffff', logo: 'logos/Melbourne Stars Logo.svg' },
  SCO: { name: 'Perth Scorchers',     short: 'Scorchers',  bg: '#f47b20', fg: '#ffffff', logo: 'logos/Perth Scorchers Logo.svg' },
  SIX: { name: 'Sydney Sixers',       short: 'Sixers',     bg: '#e4087e', fg: '#ffffff', logo: 'logos/Sydney Sixers Logo.svg' },
  THU: { name: 'Sydney Thunder',      short: 'Thunder',    bg: '#9bc53d', fg: '#14210a', logo: 'logos/Sydney Thunder Logo.svg' },
};
const BBL_CODES = Object.keys(BBL_TEAMS);

// The first eleven names are a likely starting XI in batting order (at most
// three overseas players); the rest are the bench. Everyone can be reordered
// or swapped on the Squads page.
const BBL_SQUADS = {
  STR: ['Matt Short', 'Mackenzie Harvey', 'Mark Chapman', 'Alex Carey', 'Ben Stokes', 'Jason Sangha', 'Liam Scott', 'Thomas Kelly', 'Henry Thornton', 'Lloyd Pope', 'Haris Rauf',
        'Nathan McAndrew', 'Harjas Singh', 'Harry Nielsen', 'Lachie Bangs', 'Tom Straker', 'Jerrssis Wadia'],
  HEA: ['Matthew Renshaw', 'Usman Khawaja', 'Marnus Labuschagne', 'Nathan McSweeney', 'Tim Robinson', 'Jimmy Peirson', 'Jack Wildermuth', 'Michael Neser', 'Xavier Bartlett', 'Spencer Johnson', 'Matt Kuhnemann',
        'Tom Curran', 'Max Bryant', 'Hugh Weibgen', 'Lachlan Hearne', 'Tom Balkin', 'Callum Vidler', 'Oli Patterson', 'Bevon Jacobs'],
  HUR: ['Mitch Owen', 'Tim Ward', 'Shai Hope', 'Ben McDermott', 'Tim David', 'Beau Webster', 'Nikhil Chaudhary', 'Nathan Ellis', 'Adam Zampa', 'Rishad Hossain', 'Riley Meredith',
        'Jake Weatherald', 'Nick Hobson', 'Billy Stanlake', 'Marcus Bean', 'Iain Carlisle', 'Will Prestwidge'],
  REN: ['Josh Brown', 'Jake Fraser-McGurk', 'Jonny Bairstow', 'Chris Lynn', 'Ollie Peake', 'Michael Bracewell', 'Will Sutherland', 'Tom Rogers', 'Callum Stow', 'Jason Behrendorff', 'Mustafizur Rahman',
        'Harry Dixon', 'Caleb Jewell', 'Sam Elliott', 'Matt Hennig', 'Ben Manenti', 'Brendan Doggett', 'Michael Archer'],
  STA: ['Finn Allen', 'Sam Harper', 'Hilton Cartwright', 'Glenn Maxwell', 'Marcus Stoinis', 'Blake Macdonald', 'Jamie Overton', 'Todd Murphy', 'Mark Steketee', 'Peter Siddle', 'Mitch Swepson',
        'Craig Overton', 'Campbell Kellaway', 'Austin Anlezark', 'Liam Hatcher', 'Tom Whitney'],
  SCO: ['Mitch Marsh', 'Zak Crawley', 'Cooper Connolly', 'Aaron Hardie', 'Ashton Turner', 'Joel Curtis', 'Ashton Agar', 'Jhye Richardson', 'Mahli Beardman', 'Lance Morris', 'Brody Couch',
        'Aneurin Donald', 'Sam Fanning', 'Calvin Harrison', 'Will Malajczuk', 'Albert Esterhuysen', 'Joel Paris'],
  SIX: ['Josh Philippe', 'Tim Seifert', 'Steve Smith', 'Jordan Silk', 'Jack Edwards', 'Lachlan Shaw', 'Sean Abbott', 'Chris Jordan', 'Ben Dwarshuis', 'Jafer Chohan', "Fergus O'Neill",
        'Hayden Kerr', 'Riley Kingsell', 'Corey Rocchiccioli', 'Jake Scott', 'Joel Davies', 'Ollie Davies'],
  THU: ['David Warner', 'Sam Konstas', 'Cameron Bancroft', 'Sam Billings', 'Nic Maddinson', 'Daniel Sams', 'Chris Green', 'Wes Agar', 'Tanveer Sangha', 'Lockie Ferguson', 'Trent Boult',
        'Matt Gilkes', 'Hugo Burdon', 'Ryan Hadley', 'Harry Hoekstra', "Aidan O'Connor", 'Will Salzmann'],
};
const BBL_OVERSEAS = new Set(['Mark Chapman', 'Haris Rauf', 'Ben Stokes', 'Tom Curran', 'Bevon Jacobs', 'Tim Robinson',
  'Shai Hope', 'Rishad Hossain', 'Jonny Bairstow', 'Michael Bracewell', 'Mustafizur Rahman', 'Finn Allen', 'Craig Overton',
  'Jamie Overton', 'Zak Crawley', 'Aneurin Donald', 'Calvin Harrison', 'Jafer Chohan', 'Chris Jordan', 'Tim Seifert',
  'Sam Billings', 'Trent Boult', 'Lockie Ferguson']);
const BBL_CAPTAINS = { STR: 'Matt Short', HUR: 'Nathan Ellis', REN: 'Will Sutherland', STA: 'Marcus Stoinis', SCO: 'Ashton Turner' };
const BBL_KEEPERS = { STR: 'Alex Carey', HEA: 'Jimmy Peirson', HUR: 'Shai Hope', REN: 'Jonny Bairstow', STA: 'Sam Harper', SCO: 'Joel Curtis', SIX: 'Josh Philippe', THU: 'Sam Billings' };

const BBL_FINALS = [
  { id: 'Q', name: 'Qualifier',  note: '1st v 2nd · winner to the Final' },
  { id: 'K', name: 'Knockout',   note: '3rd v 4th · loser out' },
  { id: 'C', name: 'Challenger', note: 'Qualifier loser v Knockout winner' },
  { id: 'F', name: 'Final',      note: 'The decider' },
];

// ============================================================
// STATE
// ============================================================
const KEY = 'lp_cricket';
let S = null;

const V_NOW = 2;                 // 2: our own draws, in rounds
const CU = () => window.CricketUniverseEngine;
// The first draw is the same every time until something is saved, so opening
// the tab never has to write.
function blankState() {
  return {
    v: V_NOW,
    view: { sport: 'bbl', tab: 'fixtures', round: null, squad: 'STR', ttab: 'rounds', tround: null },
    bbl: { rounds: CU().drawBBL('first'), matches: {}, finals: {}, sheets: {} },
    tests: { seed: 'first', rounds: CU().drawWTC('first'), matches: {}, custom: [], ded: {}, sheets: {} },
  };
}
// Saves from when the tab followed the real BBL|16 and 2025–27 WTC: squads and
// custom series carry over. Scorecards for the old fixtures have no game to
// belong to now, so they're set aside in S.old.
function fromV1(saved) {
  const bbl = saved.bbl || {}, tests = saved.tests || {}, view = saved.view || {};
  const custom = tests.custom || [], mine = {}, rest = {};
  Object.entries(tests.matches || {}).forEach(([id, m]) => {
    (custom.some(c => id.startsWith(c.id + '-')) ? mine : rest)[id] = m;
  });
  const ttab = { series: 'rounds', final: 'finals' }[view.ttab] || view.ttab || 'rounds';
  return {
    view: { sport: view.sport || 'bbl', tab: view.tab || 'fixtures', squad: view.squad || 'STR', tsquad: view.tsquad, ttab },
    bbl: { sheets: bbl.sheets || {} },
    tests: { sheets: tests.sheets || {}, custom, matches: mine },
    old: { bbl: { matches: bbl.matches || {}, finals: bbl.finals || {} }, tests: { matches: rest, ded: tests.ded || {} } },
  };
}
function store() { return window.lpCloudStorage || null; }
function load() {
  S = blankState();
  try {
    const raw = store() && store().getItem(KEY);
    if (raw) {
      let saved = JSON.parse(raw);
      if (!saved.v) saved = fromV1(saved);
      S.view = Object.assign(S.view, saved.view || {});
      S.bbl = Object.assign(S.bbl, saved.bbl || {});
      S.tests = Object.assign(S.tests, saved.tests || {});
      if (saved.old) S.old = saved.old;
    }
  } catch (e) { console.warn('cricket load failed', e); }
}
function save() {
  try { if (store()) store().setItem(KEY, JSON.stringify(S)); } catch (e) { console.warn('cricket save failed', e); }
}

// ============================================================
// HELPERS
// ============================================================
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseInt(v, 10); return isNaN(n) || n < 0 ? 0 : n; };
const ballsToOvers = b => Math.floor(b / 6) + (b % 6 ? '.' + (b % 6) : '');
function oversToBalls(s) {
  if (s === '' || s == null) return null;
  const m = String(s).trim().match(/^(\d+)(?:\.(\d))?$/);
  if (!m) return null;
  return parseInt(m[1], 10) * 6 + Math.min(5, parseInt(m[2] || '0', 10));
}
function tile(code, size) {
  const t = BBL_TEAMS[code];
  if (!t) return `<span class="ck-tile ck-tile-tbd" style="--s:${size || 34}px">?</span>`;
  if (t.logo) return `<span class="ck-tile ck-logo" style="--s:${size || 34}px"><img src="${encodeURI(t.logo)}" width="${size || 34}" height="${size || 34}" alt="${t.name}" loading="lazy"></span>`;
  return `<span class="ck-tile" style="--s:${size || 34}px;background:${t.bg};color:${t.fg}">${code}</span>`;
}

// comp is 'bbl' or 'tests': the two share the scorecard and squad pages.
function baseSquad(comp, code) { return (comp === 'tests' ? TEST_SQUADS[code] : BBL_SQUADS[code]) || []; }
function sheetsOf(comp) {
  if (comp === 'tests') return S.tests.sheets || (S.tests.sheets = {});
  return S.bbl.sheets;
}
function squadOf(code, comp = 'bbl') {
  const sheet = sheetsOf(comp)[code] || {};
  const gone = sheet.gone || [];
  return baseSquad(comp, code).concat(sheet.added || []).filter(p => !gone.includes(p));
}
// The side's current XI in batting order.
function xiOf(code, comp = 'bbl') {
  const sheet = sheetsOf(comp)[code];
  const all = squadOf(code, comp);
  if (sheet && Array.isArray(sheet.xi) && sheet.xi.length) return sheet.xi.filter(p => all.includes(p));
  return all.slice(0, 11);
}
function teamName(comp, code) { return comp === 'tests' ? TEST_TEAMS[code].name : BBL_TEAMS[code].name; }
function teamShort(comp, code) { return comp === 'tests' ? TEST_TEAMS[code].name : BBL_TEAMS[code].short; }
function teamTile(comp, code, size) { return comp === 'tests' ? ttile(code, size) : tile(code, size); }

// ============================================================
// SCORECARD MATHS
// A card: { format: 't20' | 'test', teams: [home, away], batFirst, inn: [...] }
// T20 adds overs and superOver; a Test adds followOn and drawn (time ran out).
// ============================================================
const OUT_TYPES = { b: 'bowled', c: 'caught', lbw: 'lbw', st: 'stumped', hw: 'hit wicket', ro: 'run out', rto: 'retired out' };
const BOWLER_CREDIT = new Set(['b', 'c', 'lbw', 'st', 'hw']);
const HOW_OPTIONS = [
  ['', 'did not bat'], ['no', 'not out'], ['b', 'bowled'], ['c', 'caught'], ['lbw', 'lbw'], ['st', 'stumped'],
  ['ro', 'run out'], ['hw', 'hit wicket'], ['rto', 'retired out'], ['rh', 'retired hurt'],
];

function blankInnings(batSide, comp) {
  return {
    bat: xiOf(batSide, comp).map(p => ({ p, r: '', b: '', how: '', bw: '', f: '' })),
    ex: { w: '', nb: '', b: '', lb: '' },
    ov: '',
    dec: false,
    bowlers: null,
    bm: {},
  };
}

// Totals for one innings. allotted = overs per side (null: no limit).
function inningsTotals(inn, allotted) {
  let runs = 0, faced = 0, wkts = 0, started = false;
  inn.bat.forEach(r => {
    runs += num(r.r); faced += num(r.b);
    if (r.r !== '' || r.b !== '' || r.how) started = true;
    if (OUT_TYPES[r.how]) wkts++;
  });
  const ex = { w: num(inn.ex.w), nb: num(inn.ex.nb), b: num(inn.ex.b), lb: num(inn.ex.lb) };
  const extras = ex.w + ex.nb + ex.b + ex.lb;
  if (extras) started = true;
  runs += extras;
  const maxBalls = allotted ? allotted * 6 : Infinity;
  // A typed total is the innings; the players are filled in to match it.
  if (inn.tot) {
    const T = inn.tot, r = num(T.r), w = Math.min(10, T.w === '' ? T.aw || 0 : num(T.w)), typed = oversToBalls(T.o);
    return { runs: r, wkts: w, balls: Math.min(typed != null ? typed : T.ab || 0, maxBalls), extras, ex, allOut: w >= 10, dec: !!inn.dec && w < 10, started: T.r !== '', bowlerRuns: Math.max(0, r - ex.b - ex.lb), maxBalls };
  }
  let balls = Math.max(0, faced - ex.nb);
  const override = oversToBalls(inn.ov);
  if (override != null) balls = override;
  balls = Math.min(balls, maxBalls);
  const allOut = wkts >= 10;
  return { runs, wkts: Math.min(wkts, 10), balls, extras, ex, allOut, dec: !!inn.dec && !allOut, started, bowlerRuns: Math.max(0, runs - ex.b - ex.lb), maxBalls };
}
function scoreText(t) {
  if (!t || !t.started) return '–';
  return `${t.allOut ? '' : t.wkts + '/'}${t.runs}${t.dec ? 'd' : ''}`;
}

// Bowlers for an innings: the saved list, or the bowling XI's last five (not
// the keeper), plus
// anyone named as the bowler in a dismissal.
function bowlerList(inn, bowlSide, comp) {
  const keeper = keeperOf(bowlSide, comp);
  let list = inn.bowlers ? inn.bowlers.slice() : xiOf(bowlSide, comp).filter(p => p !== keeper).slice(-5).reverse();
  inn.bat.forEach(r => { if (BOWLER_CREDIT.has(r.how) && r.bw && !list.includes(r.bw)) list.push(r.bw); });
  return list;
}

// Overs and runs come from the batting card, spread across bowlers who
// haven't been set by hand: whole overs in turn (T20: max 4 each), runs by
// share of balls. Wickets are whoever the dismissals name.
function bowlingFigures(inn, bowlSide, tot, comp) {
  const cap = comp === 'tests' ? Infinity : 24;
  const list = bowlerList(inn, bowlSide, comp);
  const credited = {};
  inn.bat.forEach(r => { if (BOWLER_CREDIT.has(r.how) && r.bw) credited[r.bw] = (credited[r.bw] || 0) + 1; });
  const rows = list.map(p => {
    const m = inn.bm[p];
    if (m) return { p, manual: true, balls: oversToBalls(m.o) || 0, m: num(m.m), r: num(m.r), w: num(m.w) };
    return { p, manual: false, balls: 0, m: 0, r: 0, w: credited[p] || 0 };
  });
  const auto = rows.filter(r => !r.manual);
  let remBalls = Math.max(0, tot.balls - rows.filter(r => r.manual).reduce((s, r) => s + r.balls, 0));
  const remRuns = Math.max(0, tot.bowlerRuns - rows.filter(r => r.manual).reduce((s, r) => s + r.r, 0));
  // Whole overs in turn, then the part over to the next bowler with room.
  // Behind a typed total nobody's overs or economy come out quite even.
  const rnd = inn.tot ? seeded(`${inn.tot.s}|bowl`) : null;
  const eco = {};
  if (rnd) auto.forEach(r => { eco[r.p] = { turn: 0.6 + rnd() * 0.4, cost: (0.7 + rnd() * 0.65) * Math.pow(0.92, r.w) }; });
  let i = 0, guard = 0;
  while (remBalls > 0 && auto.length && guard < 5000) {
    const r = auto[i % auto.length];
    if (rnd && cap === Infinity && remBalls >= 6 && rnd() > eco[r.p].turn) { i++; guard++; continue; }
    if (r.balls < cap) {
      const give = Math.min(6, remBalls, cap - r.balls);
      r.balls += give; remBalls -= give;
    }
    i++; guard++;
    if (auto.every(a => a.balls >= cap)) break;
  }
  const autoBalls = auto.reduce((s, r) => s + r.balls, 0);
  if (autoBalls > 0) {
    let given = 0;
    const share = r => r.balls * (rnd ? eco[r.p].cost : 1), all = auto.reduce((s, r) => s + share(r), 0);
    auto.forEach(r => { r.r = Math.floor(remRuns * share(r) / all); given += r.r; });
    // Hand the rounding leftovers to the bowlers who bowled most.
    const order = auto.slice().sort((a, b) => b.balls - a.balls);
    let k = 0;
    while (given < remRuns) { order[k % order.length].r++; given++; k++; }
    // Maidens: a Test bowler's tidy overs.
    if (rnd) auto.forEach(r => {
      const ov = Math.floor(r.balls / 6);
      const rate = cap === Infinity ? Math.max(0, 0.42 - (r.r / Math.max(1, ov)) * 0.07) : r.r < ov * 5 ? 0.1 : 0;
      r.m = Math.max(0, Math.min(ov, Math.round(ov * rate * (0.6 + rnd() * 0.8))));
    });
  }
  const sum = { balls: rows.reduce((s, r) => s + r.balls, 0), r: rows.reduce((s, r) => s + r.r, 0), w: rows.reduce((s, r) => s + r.w, 0) };
  const creditedTotal = Object.values(credited).reduce((s, v) => s + v, 0);
  const warnings = [];
  if (sum.balls !== tot.balls) warnings.push(`Bowlers' overs add to ${ballsToOvers(sum.balls)}, the innings is ${ballsToOvers(tot.balls)}.` + (remBalls > 0 ? ' Add another bowler.' : ''));
  if (sum.r !== tot.bowlerRuns) warnings.push(`Bowlers' runs add to ${sum.r}, should be ${tot.bowlerRuns} (total less byes and leg byes).`);
  if (sum.w !== creditedTotal) warnings.push(`Bowlers' wickets add to ${sum.w}, the batting card credits ${creditedTotal}.`);
  if (cap !== Infinity) rows.forEach(r => { if (r.balls > cap) warnings.push(`${r.p} has bowled more than 4 overs.`); });
  return { rows, warnings };
}

// Who bats in each innings: [[batting, bowling], ...].
function cardSides(card) {
  const A = card.batFirst;
  const B = A === card.teams[0] ? card.teams[1] : card.teams[0];
  if (card.format !== 'test') return [[A, B], [B, A]];
  const third = card.followOn ? B : A;
  const fourth = third === A ? B : A;
  return [[A, B], [B, A], [third, fourth], [fourth, third]];
}
function cardAllotted(card) { return card.format === 'test' ? null : (card.overs || 20); }
function cardTotals(card) { return card.inn.map(inn => inningsTotals(inn, cardAllotted(card))); }

// Is innings i finished, so the next one can start?
function inningsDone(card, i, totals) {
  const t = totals[i];
  if (!t.started) return false;
  if (t.allOut || t.dec) return true;
  if (card.format !== 'test') {
    if (t.balls >= t.maxBalls) return true;
    return i === 1 && t.runs > totals[0].runs;
  }
  if (i === 3) {
    const sides = cardSides(card);
    const chaser = sides[3][0];
    const runsOf = side => totals.reduce((s, tt, k) => s + (sides[k][0] === side ? tt.runs : 0), 0);
    return runsOf(chaser) > runsOf(sides[3][1]);
  }
  return false;
}

// ============================================================
// TYPED TOTALS
// Type an innings' total and the app fills in a scorecard that adds up to it.
// inn.tot = { r, w, o, s, aw, ab, ax }: what was typed (w and o can be left
// blank), the seed for the rest, the app's own wickets and balls where they're
// blank, and whether the extras are the app's. Each batter's `auto` lists the
// parts the app may change: r runs, b balls, h how they got out. Changing a
// player takes that part off the list, and everyone else shifts to fit.
// ============================================================
const AUTO_ALL = 'rbh';
const isAuto = (row, x) => (row.auto || '').includes(x);
const isSet = row => (row.auto || '').length < 3;
// t: the innings as it stands; done: it's over, so its wickets and overs count too.
function startTotal(inn, t, done) {
  inn.tot = { r: t.started ? String(t.runs) : '', w: done ? String(t.wkts) : '', o: done ? ballsToOvers(t.balls) : '', s: Math.floor(Math.random() * 1e9), aw: 0, ab: 0, ax: t.extras ? 0 : 1 };
  inn.ov = '';
  inn.bat.forEach(r => { r.auto = (r.r === '' ? 'r' : '') + (r.b === '' ? 'b' : '') + (r.how === '' ? 'h' : ''); });
}
// Back to a scorecard filled in by hand: only what the user set stays.
function dropTotal(inn) {
  inn.bat.forEach(r => { blankAuto(r); delete r.auto; });
  if (inn.tot.ax) inn.ex = { w: '', nb: '', b: '', lb: '' };
  delete inn.tot;
}
function blankAuto(r) {
  if (isAuto(r, 'r')) r.r = '';
  if (isAuto(r, 'b')) r.b = '';
  if (isAuto(r, 'h')) { r.how = ''; r.bw = ''; r.f = ''; }
}
function unlock(row, x) { if (!isAuto(row, x)) row.auto = (row.auto || '') + x; }
function lock(inn, row, x) { if (inn.tot) row.auto = (row.auto || '').replace(x, ''); }
// Split a whole number by weight, every share at least min.
function splitBy(total, weights, min) {
  const n = weights.length, out = weights.map(() => 0);
  if (!n || total <= 0) return out;
  const floor = Math.min(min || 0, Math.floor(total / n)), rest = total - floor * n, sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map(w => rest * w / sum);
  raw.forEach((v, i) => { out[i] = floor + Math.floor(v); });
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return out;
}
// Wickets and balls for a total typed without them.
function estimate(card, i, rnd) {
  const T = card.inn[i].tot, t = cardTotals(card), sides = cardSides(card), R = num(T.r);
  const u = rnd(), v = rnd(), W = w => (T.w === '' ? w : num(T.w));
  if (card.format === 'test') {
    const runsOf = (side, upto) => t.reduce((s, tt, k) => s + (k < upto && sides[k][0] === side ? tt.runs : 0), 0);
    const won = i === 3 && R + runsOf(sides[3][0], 3) > runsOf(sides[3][1], 3);
    T.aw = won ? 2 + Math.floor(u * 7) : 10;
    T.ab = Math.max(W(T.aw) * 6, Math.round(R / (2.8 + v * 1.1) * 6));
    return;
  }
  const max = cardAllotted(card) * 6, won = i === 1 && R > t[0].runs, per20 = R * 120 / max;
  if (won) T.aw = 2 + Math.floor(u * 6);
  else if (i === 1) T.aw = u < 0.4 ? 10 : 7 + Math.floor(v * 3);
  else T.aw = per20 < 95 && u < 0.7 ? 10 : Math.max(2, Math.min(9, Math.round(8.5 - per20 / 42 + (u - 0.5) * 4)));
  const w = W(T.aw);
  if (won) T.ab = Math.max(Math.ceil(R / 4), Math.round(max * (0.84 + v * 0.155)));
  else if (w >= 10) T.ab = Math.round(Math.max(max * 0.45, Math.min(max - 1, R / (7 + v * 1.6) * 6)));
  else T.ab = max;
  T.ab = Math.min(T.ab, max);
}
// Fill in one innings to match its typed total. The same total and the same
// choices always give the same card, so it doesn't jump about while typing.
function fillInnings(card, i, comp) {
  const inn = card.inn[i], T = inn.tot, bowlSide = cardSides(card)[i][1];
  inn.bat.forEach(blankAuto);
  if (T.ax) inn.ex = { w: '', nb: '', b: '', lb: '' };
  if (T.r === '') return;
  const roll = k => { const f = seeded(`${T.s}|${k}`); f(); return f; };
  estimate(card, i, roll('est'));
  const tests = comp === 'tests';
  let tot = inningsTotals(inn, cardAllotted(card));
  // A side that's typed in after this one means this one was closed.
  if (card.format === 'test' && i < 3 && !tot.allOut && cardTotals(card)[i + 1].started) inn.dec = true;

  // Who batted: anyone the user has touched, then down the order.
  const outs = inn.bat.filter(r => !isAuto(r, 'h') && OUT_TYPES[r.how]).length;
  const ins = inn.bat.filter(r => !isAuto(r, 'h') && r.how === 'no').length;
  let needOut = Math.max(0, tot.wkts - outs), needIn = Math.max(0, (tot.wkts >= 10 ? 1 : 2) - ins);
  const free = inn.bat.filter(r => isAuto(r, 'h'));
  const batted = free.filter(isSet).concat(free.filter(r => !isSet(r))).slice(0, needOut + needIn).sort((a, b) => inn.bat.indexOf(a) - inn.bat.indexOf(b));
  needIn = Math.min(needIn, Math.max(0, batted.length - needOut));
  // The last man in is usually still there; the other is anyone.
  const rOut = roll('out'), notOut = new Set();
  while (notOut.size < needIn) {
    const pool = batted.filter(r => !notOut.has(r));
    notOut.add(pool[pool.length - 1 - Math.floor(Math.pow(rOut(), notOut.size ? 1 : 4) * pool.length)]);
  }
  const outRows = batted.filter(r => !notOut.has(r));
  notOut.forEach(r => { r.how = 'no'; });

  // Wickets: first the bowlers whose figures are set, then whoever's left.
  const list = bowlerList(inn, bowlSide, comp), took = {}, rW = roll('wkt');
  inn.bat.forEach(r => { if (BOWLER_CREDIT.has(r.how) && r.bw) took[r.bw] = (took[r.bw] || 0) + 1; });
  const names = [];
  list.forEach(p => { if (inn.bm[p]) for (let k = took[p] || 0; k < num(inn.bm[p].w); k++) names.push(p); });
  names.length = Math.min(names.length, outRows.length);
  const others = list.filter(p => !inn.bm[p]), form = others.map(() => 0.35 + rW());
  while (names.length < outRows.length) {
    if (!others.length || rW() < (tests ? 0.03 : 0.07)) { names.push(''); continue; }
    let x = rW() * form.reduce((a, b) => a + b, 0), k = 0;
    while (k < others.length - 1 && (x -= form[k]) > 0) k++;
    names.push(others[k]);
    // Four overs only stretch so far: each wicket makes the next less likely.
    if (!tests) form[k] *= 0.6;
  }
  for (let k = names.length - 1; k > 0; k--) { const j = Math.floor(rW() * (k + 1)); [names[k], names[j]] = [names[j], names[k]]; }
  outRows.forEach((r, k) => {
    if (!names[k]) { r.how = 'ro'; r.bw = ''; r.f = fielderFor(seeded(`${T.s}|${r.p}|ro`), bowlSide, comp, ''); return; }
    const d = autoDismissal(r, names[k], bowlSide, comp, T.s);
    r.how = d.how; r.f = d.f; r.bw = names[k];
  });

  // Runs, less whatever is set and a few extras.
  const rows = inn.bat.filter(r => r.how !== ''), at = r => inn.bat.indexOf(r);
  const setRuns = rows.reduce((s, r) => s + (isAuto(r, 'r') ? 0 : num(r.r)), 0), rR = roll('run');
  if (T.ax) {
    const e = Math.min(Math.round(tot.runs * (0.03 + rR() * 0.035)), Math.max(0, tot.runs - setRuns));
    const [w, nb, b, lb] = splitBy(e, tests ? [1 + rR(), 1 + rR(), 1 + rR() * 2, 2 + rR() * 2] : [4 + rR() * 3, 0.3 + rR() * 0.5, 0.3 + rR(), 1 + rR()]);
    inn.ex = { w: String(w), nb: String(nb), b: String(b), lb: String(lb) };
    tot = inningsTotals(inn, cardAllotted(card));
  }
  const runRows = rows.filter(r => isAuto(r, 'r'));
  const place = tests ? [1.1, 1, 1.2, 1.3, 1.15, 1, 0.9, 0.65, 0.4, 0.3, 0.2] : [1.4, 1.3, 1.3, 1.15, 1, 0.85, 0.65, 0.45, 0.3, 0.2, 0.15];
  // Every batter's luck is rolled, batting or not, so changing one never reshuffles the rest.
  const luck = inn.bat.map(() => ({ r: -Math.log(1 - rR() * 0.97) + 0.12, b: 0.75 + rR() * 0.55 }));
  splitBy(tot.runs - tot.extras - setRuns, runRows.map(r => (place[at(r)] || 0.2) * luck[at(r)].r)).forEach((v, k) => { runRows[k].r = String(v); });

  // Balls, so the card lasts as long as the innings did.
  const ballRows = rows.filter(r => isAuto(r, 'b'));
  const setBalls = rows.reduce((s, r) => s + (isAuto(r, 'b') ? 0 : num(r.b)), 0);
  const balls = splitBy(tot.balls + tot.ex.nb - setBalls, ballRows.map(r => (num(r.r) + (tests ? 4 : 1.5)) * luck[at(r)].b), 1);
  // Nobody can score faster than a six a ball.
  const spare = k => balls[k] - Math.max(1, Math.ceil(num(ballRows[k].r) / 5));
  ballRows.forEach((r, k) => {
    while (spare(k) < 0) {
      const j = balls.reduce((best, _, q) => (spare(q) > spare(best) ? q : best), k);
      if (j === k || spare(j) <= 0) break;
      balls[j]--; balls[k]++;
    }
  });
  ballRows.forEach((r, k) => { r.b = String(balls[k]); });
}
function fillCard(card, comp) { card.inn.forEach((inn, i) => { if (inn.tot) fillInnings(card, i, comp); }); }
// What the players set by hand leave not adding up.
function totalWarnings(inn, tot) {
  if (!inn.tot || !tot.started) return [];
  const runs = inn.bat.reduce((s, r) => s + num(r.r), 0) + tot.extras, outs = inn.bat.filter(r => OUT_TYPES[r.how]).length, balls = inn.bat.reduce((s, r) => s + num(r.b), 0) - tot.ex.nb;
  const w = [];
  if (runs !== tot.runs) w.push(`The batters and extras add to ${runs}, the total is ${tot.runs}.`);
  if (outs !== tot.wkts) w.push(`${plural(outs, 'wicket')} on the card, ${tot.wkts} in the total.`);
  if (balls !== tot.balls) w.push(`The batters' balls come to ${ballsToOvers(Math.max(0, balls))} overs, the innings is ${ballsToOvers(tot.balls)}.`);
  return w;
}

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// A Test card's result: { winner, draw, tie, margin } or null if unfinished.
function testCardResult(card) {
  const t = cardTotals(card);
  const sides = cardSides(card);
  const runsOf = side => t.reduce((s, tt, k) => s + (sides[k][0] === side ? tt.runs : 0), 0);
  const drawn = { winner: null, draw: true, margin: 'Match drawn' };
  if (!t[0].started || !t[1].started) return card.drawn && t[0].started ? drawn : null;
  // Bowled out twice without passing the other side's one innings.
  if (t[2].started && !t[3].started && inningsDone(card, 2, t) && !t[2].dec) {
    const twice = sides[2][0], once = sides[2][1];
    if (runsOf(twice) < runsOf(once)) return { winner: once, margin: `by an innings and ${plural(runsOf(once) - runsOf(twice), 'run')}` };
  }
  if (t[3].started) {
    const chaser = sides[3][0], opp = sides[3][1];
    if (runsOf(chaser) > runsOf(opp)) return { winner: chaser, margin: `by ${plural(10 - t[3].wkts, 'wicket')}` };
    if (t[3].allOut) {
      if (runsOf(chaser) === runsOf(opp)) return { winner: null, tie: true, margin: 'Match tied' };
      return { winner: opp, margin: `by ${plural(runsOf(opp) - runsOf(chaser), 'run')}` };
    }
    // The chase didn't finish either way.
    return drawn;
  }
  return card.drawn ? drawn : null;
}

// What a T20 card says, if it says anything yet.
function cardResult(match, home, away) {
  const card = match && match.card;
  if (!card || card.teams.join() !== [home, away].join() || card.format === 'test') return null;
  const allotted = card.overs || 20;
  const first = card.batFirst === away ? away : home;
  const second = first === home ? away : home;
  const t1 = inningsTotals(card.inn[0], allotted);
  const t2 = inningsTotals(card.inn[1], allotted);
  if (!t1.started || !t2.started) return null;
  let winner, margin;
  if (t2.runs > t1.runs) { winner = second; margin = `by ${plural(10 - t2.wkts, 'wkt')}`; }
  else if (t1.runs > t2.runs) { winner = first; margin = `by ${plural(t1.runs - t2.runs, 'run')}`; }
  else {
    winner = card.superOver === home || card.superOver === away ? card.superOver : null;
    margin = winner ? '(Super Over)' : 'tied: pick the Super Over winner';
  }
  return { winner, margin, first, second, t1, t2, allotted };
}

// The decided outcome of a BBL match: { winner, nr, card }.
function outcome(match, home, away) {
  if (!home || !away) return null;
  const cr = cardResult(match, home, away);
  if (cr) return cr.winner ? { winner: cr.winner, card: cr } : null;
  // Winners come only from a scorecard; a tap can only call it off.
  if (match && match.pick === 'NR') return { nr: true };
  return null;
}

// ============================================================
// LADDER
// ============================================================
const bblGames = () => S.bbl.rounds.flatMap((games, r) => games.map((g, i) => ({ id: `r${r + 1}g${i + 1}`, r, home: g.home, away: g.away, venue: g.venue })));
const bblLadder = () => bblRows(bblGames().map(fx => ({ home: fx.home, away: fx.away, o: outcome(S.bbl.matches[fx.id], fx.home, fx.away) })));
// list: [{ home, away, o: an outcome() or null }]
function bblRows(games) {
  const rows = {};
  BBL_CODES.forEach(c => { rows[c] = { code: c, p: 0, w: 0, l: 0, nr: 0, pts: 0, rf: 0, bf: 0, ra: 0, bb: 0 }; });
  games.forEach(fx => {
    const o = fx.o;
    if (!o) return;
    const h = rows[fx.home], a = rows[fx.away];
    h.p++; a.p++;
    if (o.nr) { h.nr++; a.nr++; h.pts++; a.pts++; return; }
    const win = rows[o.winner], lose = o.winner === fx.home ? a : h;
    win.w++; win.pts += 2; lose.l++;
    if (o.card) {
      // Net run rate: a side bowled out is charged its full overs.
      const add = (bat, bowl, t, allotted) => {
        const balls = t.allOut ? allotted * 6 : t.balls;
        rows[bat].rf += t.runs; rows[bat].bf += balls;
        rows[bowl].ra += t.runs; rows[bowl].bb += balls;
      };
      add(o.card.first, o.card.second, o.card.t1, o.card.allotted);
      add(o.card.second, o.card.first, o.card.t2, o.card.allotted);
    }
  });
  const list = Object.values(rows);
  list.forEach(r => {
    r.nrr = (r.bf ? r.rf / (r.bf / 6) : 0) - (r.bb ? r.ra / (r.bb / 6) : 0);
  });
  list.sort((a, b) => b.pts - a.pts || b.nrr - a.nrr || b.w - a.w || BBL_TEAMS[a.code].name.localeCompare(BBL_TEAMS[b.code].name));
  return list;
}

// Finals teams follow the ladder as it stands.
function finalsTeams() {
  const lad = bblLadder().map(r => r.code);
  const seed = c => lad.indexOf(c);
  const res = {};
  const decide = (id, home, away) => {
    res[id] = { home, away };
    if (!home || !away) return null;
    const m = S.bbl.finals[id];
    const o = outcome(m, home, away);
    if (!o) return null;
    // A washed-out final goes to the higher-placed side.
    if (o.nr) return seed(home) < seed(away) ? home : away;
    return o.winner;
  };
  const other = (id, w) => w ? (w === res[id].home ? res[id].away : res[id].home) : null;
  const q = decide('Q', lad[0], lad[1]);
  const k = decide('K', lad[2], lad[3]);
  const c = decide('C', other('Q', q), k);
  const f = decide('F', q, c);
  res.champion = f;
  return res;
}

// ============================================================
// RENDER: SHELL
// ============================================================
let rootEl = null;
function root() { return rootEl || (rootEl = document.getElementById('cricket-inner')); }

function render() {
  if (!S) load();
  const el = root();
  if (!el) return;
  injectStyles();
  const sport = S.view.sport;
  el.innerHTML = `
    <div class="ck-head">
      <span class="ck-title">Cricket</span>
      <div class="ck-seg">
        <button data-act="sport" data-v="tests" class="${sport === 'tests' ? 'on' : ''}">Tests</button>
        <button data-act="sport" data-v="bbl" class="${sport === 'bbl' ? 'on' : ''}">BBL</button>
      </div>
    </div>
    <div id="ck-body">${sport === 'tests' ? renderTests() : renderBBL()}</div>`;
}

// ============================================================
// TESTS: THE WORLD TEST CHAMPIONSHIP
// Ten rounds, one Test each a round, as in the Universe: rounds 1 to 9 are a
// round robin (nine nations, so one sits out each round), round 10 pairs off
// the table (1st v 2nd, 3rd v 4th...), then semi-finals and a Final.
// Win 12, tie 6, draw 4; ranked by percentage of points contested won.
// ============================================================
const TEST_TEAMS = {
  AUS: { name: 'Australia',    flag: '🇦🇺', tint: '#f0b90b', bg: '#0b5a3c', fg: '#ffcd00', wtc: true },
  BAN: { name: 'Bangladesh',   flag: '🇧🇩', tint: '#e0344a', bg: '#006a4e', fg: '#ffffff', wtc: true },
  ENG: { name: 'England',      flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', tint: '#3f66d8', bg: '#1b2a6b', fg: '#ffffff', wtc: true },
  IND: { name: 'India',        flag: '🇮🇳', tint: '#f28c28', bg: '#1f5fbf', fg: '#ffffff', wtc: true },
  NZ:  { name: 'New Zealand',  flag: '🇳🇿', tint: '#8a93a3', bg: '#111111', fg: '#ffffff', wtc: true },
  PAK: { name: 'Pakistan',     flag: '🇵🇰', tint: '#12924c', bg: '#01411c', fg: '#ffffff', wtc: true },
  SA:  { name: 'South Africa', flag: '🇿🇦', tint: '#00a068', bg: '#007a4d', fg: '#ffb612', wtc: true },
  SL:  { name: 'Sri Lanka',    flag: '🇱🇰', tint: '#2f62dd', bg: '#0b3d91', fg: '#ffbe29', wtc: true },
  WI:  { name: 'West Indies',  flag: '🌴', tint: '#b3264f', bg: '#7b1e3a', fg: '#ffcc00', wtc: true },
  AFG: { name: 'Afghanistan',  flag: '🇦🇫', tint: '#d8392b', bg: '#0066b3', fg: '#ffffff' },
  IRE: { name: 'Ireland',      flag: '🇮🇪', tint: '#20b574', bg: '#169b62', fg: '#ffffff' },
  ZIM: { name: 'Zimbabwe',     flag: '🇿🇼', tint: '#e8b800', bg: '#d40000', fg: '#ffd200' },
};
const WTC_CODES = Object.keys(TEST_TEAMS).filter(c => TEST_TEAMS[c].wtc);
// Test squads, first eleven = likely XI in batting order. AUS, NZ, ENG, SA and
// BAN are from their Dec 2026 series squads (Wikipedia); the rest are a best
// guess and editable on the Squads page.
const TEST_SQUADS = {
  AUS: ['Jake Weatherald', 'Matt Renshaw', 'Steve Smith', 'Travis Head', 'Cameron Green', 'Alex Carey', 'Michael Neser', 'Pat Cummins', 'Mitchell Starc', 'Josh Hazlewood', 'Scott Boland',
        'Josh Inglis', 'Corey Rocchiccioli', 'Clayton'],
  NZ:  ['Tom Latham', 'Devon Conway', 'Will Young', 'Rachin Ravindra', 'Daryl Mitchell', 'Glenn Phillips', 'Tom Blundell', 'Matt Henry', 'Kyle Jamieson', 'Jacob Duffy', "Will O'Rourke",
        'Henry Nicholls', 'Nathan Smith', 'Fisher', 'Foxcroft', 'Rae'],
  ENG: ['Ben Duckett', 'Emilio Gay', 'Joe Root', 'Harry Brook', 'Dan Lawrence', 'Jamie Smith', 'Sonny Baker', 'Gus Atkinson', 'Jofra Archer', 'Ollie Robinson', 'Liam Patterson-White',
        'Ben McKinney', 'Jordan Cox', 'Sam Cook'],
  SA:  ['Aiden Markram', 'Tony de Zorzi', 'Zubayr Hamza', 'Temba Bavuma', 'David Bedingham', 'Ryan Rickelton', 'Wiaan Mulder', 'Marco Jansen', 'Keshav Maharaj', 'Kagiso Rabada', 'Lungi Ngidi',
        'Lhuan-dre Pretorius', 'Simon Harmer', 'Corbin Bosch', 'Anrich Nortje', 'Ackerman'],
  BAN: ['Tanzid Hasan', 'Mohammad Naim', 'Najmul Hossain Shanto', 'Mominul Haque', 'Mushfiqur Rahim', 'Litton Das', 'Mehidy Hasan Miraz', 'Taijul Islam', 'Taskin Ahmed', 'Hasan Mahmud', 'Ebadot Hossain',
        'Towhid Hridoy', 'Jaker Ali', 'Khaled Ahmed', 'Mahfijul Islam', 'Shoriful Islam'],
  IND: ['Yashasvi Jaiswal', 'KL Rahul', 'Sai Sudharsan', 'Shubman Gill', 'Rishabh Pant', 'Ravindra Jadeja', 'Washington Sundar', 'Nitish Kumar Reddy', 'Kuldeep Yadav', 'Jasprit Bumrah', 'Mohammed Siraj',
        'Dhruv Jurel', 'Axar Patel', 'Akash Deep', 'Prasidh Krishna', 'Devdutt Padikkal'],
  PAK: ['Abdullah Shafique', 'Imam-ul-Haq', 'Shan Masood', 'Babar Azam', 'Saud Shakeel', 'Mohammad Rizwan', 'Salman Ali Agha', 'Noman Ali', 'Sajid Khan', 'Shaheen Shah Afridi', 'Abrar Ahmed',
        'Kamran Ghulam', 'Khurram Shahzad', 'Hasan Ali', 'Naseem Shah', 'Sarfaraz Ahmed'],
  SL:  ['Pathum Nissanka', 'Oshada Fernando', 'Dinesh Chandimal', 'Kamindu Mendis', 'Dhananjaya de Silva', 'Kusal Mendis', 'Milan Rathnayake', 'Prabath Jayasuriya', 'Vishwa Fernando', 'Asitha Fernando', 'Lahiru Kumara',
        'Lahiru Udara', 'Sonal Dinusha', 'Tharindu Rathnayake', 'Pavan Rathnayake'],
  WI:  ['John Campbell', 'Brandon King', 'Kavem Hodge', 'Alick Athanaze', 'Roston Chase', 'Shai Hope', 'Justin Greaves', 'Jomel Warrican', 'Alzarri Joseph', 'Shamar Joseph', 'Jayden Seales',
        'Kraigg Brathwaite', 'Keacy Carty', 'Tevin Imlach', 'Anderson Phillip', 'Khary Pierre'],
  AFG: ['Ibrahim Zadran', 'Abdul Malik', 'Rahmat Shah', 'Hashmatullah Shahidi', 'Ismat Alam', 'Afsar Zazai', 'Gulbadin Naib', 'Rashid Khan', 'Zia-ur-Rehman', 'Naveed Zadran', 'Yamin Ahmadzai',
        'Bahir Shah', 'Ikram Alikhil', 'Fareed Ahmad', 'Zahir Khan'],
  IRE: ['Peter Moor', 'Andrew Balbirnie', 'Paul Stirling', 'Harry Tector', 'Curtis Campher', 'Lorcan Tucker', 'Andy McBrine', 'Mark Adair', 'Barry McCarthy', 'Matthew Humphreys', 'Craig Young',
        'Cade Carmichael', 'Stephen Doheny', 'Gavin Hoey', 'Fionn Hand'],
  ZIM: ['Brian Bennett', 'Ben Curran', 'Nick Welch', 'Sean Williams', 'Craig Ervine', 'Sikandar Raza', 'Tafadzwa Tsiga', 'Wellington Masakadza', 'Blessing Muzarabani', 'Richard Ngarava', 'Vincent Masekesa',
        'Wessly Madhevere', 'Brandon Mavuta', 'Tanaka Chivanga', 'Trevor Gwandu'],
};
const TEST_SQUAD_CHECKED = new Set(['AUS', 'NZ', 'ENG', 'SA', 'BAN']);
const TEST_CAPTAINS = { AUS: 'Pat Cummins', NZ: 'Tom Latham', ENG: 'Joe Root', SA: 'Temba Bavuma', BAN: 'Najmul Hossain Shanto', IND: 'Shubman Gill', PAK: 'Shan Masood', SL: 'Dhananjaya de Silva', WI: 'Roston Chase', AFG: 'Hashmatullah Shahidi', IRE: 'Andrew Balbirnie', ZIM: 'Craig Ervine' };
const TEST_KEEPERS = { AUS: 'Alex Carey', NZ: 'Tom Blundell', ENG: 'Jamie Smith', SA: 'Ryan Rickelton', BAN: 'Litton Das', IND: 'Rishabh Pant', PAK: 'Mohammad Rizwan', SL: 'Kusal Mendis', WI: 'Shai Hope', AFG: 'Afsar Zazai', IRE: 'Lorcan Tucker', ZIM: 'Tafadzwa Tsiga' };

// The user's own series: friendlies, nothing to do with the WTC table.
function customSeries() {
  return (S.tests.custom || []).map(c => ({
    id: c.id, home: c.home, away: c.away, trophy: c.name || '',
    tests: c.dates.map((date, k) => ({ id: c.id + '-' + k, date })),
  })).sort((a, b) => a.tests[0].date.localeCompare(b.tests[0].date));
}
function testCard(id, home, away) {
  const m = (S.tests.matches || {})[id];
  return m && m.card && m.card.teams.join() === [home, away].join() ? m.card : null;
}
// What your scorecard for a Test says: { winner, draw, tie, margin } or null.
function testResult(id, home, away) {
  const card = testCard(id, home, away);
  return card ? testCardResult(card) : null;
}
function seriesScore(s) {
  let h = 0, a = 0, done = 0;
  s.tests.forEach(t => { const r = testResult(t.id, s.home, s.away); if (!r) return; done++; if (r.winner === s.home) h++; if (r.winner === s.away) a++; });
  return { h, a, done, complete: done === s.tests.length };
}

const WTC_SEMIS = [{ id: 'sf1', seeds: [0, 3], note: '1st v 4th' }, { id: 'sf2', seeds: [1, 2], note: '2nd v 3rd' }];
const ROUND10 = ['1st v 2nd', '3rd v 4th', '5th v 6th', '7th v 8th'];
// All ten rounds. Round 10 follows the table as it stands after the first nine.
function wtcRounds() {
  const rounds = S.tests.rounds.map((games, r) => games.map((g, i) => ({ id: `r${r + 1}t${i + 1}`, home: g.home, away: g.away, venue: g.venue, trophy: g.trophy })));
  const tab = tableOf(rounds);
  return rounds.concat([ROUND10.map((note, i) => {
    const home = tab[2 * i].code, away = tab[2 * i + 1].code;
    return Object.assign({ id: `r10t${i + 1}`, home, away, note }, CU().testMeta(S.tests.seed, home, away));
  })]);
}
const wtcTable = () => tableOf(wtcRounds());
const roundDone = games => games.every(g => testResult(g.id, g.home, g.away));
// The semis (a draw sends the higher side through) and the Final.
function wtcKnockouts() {
  const tab = wtcTable();
  const semis = WTC_SEMIS.map(sf => {
    const home = tab[sf.seeds[0]].code, away = tab[sf.seeds[1]].code;
    const res = testResult(sf.id, home, away);
    return { id: sf.id, home, away, note: sf.note, venue: CU().testMeta(S.tests.seed, home, away).venue, label: 'Semi-final', through: res ? res.winner || home : null };
  });
  return { semis, final: { id: 'final', home: semis[0].through, away: semis[1].through, venue: "Lord's", label: 'Final' } };
}
function wtcGame(id) {
  const ko = wtcKnockouts();
  return wtcRounds().flat().concat(ko.semis, ko.final).find(g => g.id === id);
}
const tableOf = rounds => wtcRows(rounds.flat().map(g => ({ home: g.home, away: g.away, res: testResult(g.id, g.home, g.away) })), S.tests.ded);
// list: [{ home, away, res: a testCardResult() or null }]
function wtcRows(games, ded) {
  const rows = {};
  WTC_CODES.forEach(c => { rows[c] = { code: c, p: 0, w: 0, l: 0, d: 0, t: 0, ded: num(ded[c]) }; });
  games.forEach(g => {
    const r = g.res;
    if (!r) return;
    const h = rows[g.home], a = rows[g.away];
    h.p++; a.p++;
    if (r.winner) { rows[r.winner].w++; (r.winner === g.home ? a : h).l++; }
    else if (r.tie) { h.t++; a.t++; }
    else { h.d++; a.d++; }
  });
  const list = Object.values(rows);
  list.forEach(r => {
    r.con = r.p * 12;
    r.pts = r.w * 12 + r.t * 6 + r.d * 4 - r.ded;
    r.pct = r.con ? r.pts * 100 / r.con : 0;
  });
  list.sort((a, b) => b.pct - a.pct || b.w - a.w || TEST_TEAMS[a.code].name.localeCompare(TEST_TEAMS[b.code].name));
  return list;
}

// The nation's flag (logos/). The West Indies have no national flag, so
// theirs is the cricket team's own.
function ttile(code, size) {
  const t = TEST_TEAMS[code];
  if (!t) return `<span class="ck-flag ck-flag-tbd" style="--s:${size || 30}px">?</span>`;
  return `<span class="ck-flag" style="--s:${size || 30}px" title="${t.name}"><img src="logos/${encodeURI(t.name)}.svg" width="${size || 30}" height="${Math.round((size || 30) * 0.75)}" alt="${t.name}"></span>`;
}
// A card's two team colours, home from the left and away from the right.
const tintOf = c => { const t = TEST_TEAMS[c] || BBL_TEAMS[c]; return t ? t.tint || t.bg : '#2a3560'; };
const tints = (h, a) => `--h:${tintOf(h)};--a:${tintOf(a)}`;
const ORD = ['1st', '2nd', '3rd', '4th', '5th'];
function fmtTestDate(d) {
  return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderTests() {
  const tab = S.view.ttab;
  const tabs = [['rounds', 'Rounds'], ['table', 'Table'], ['finals', 'Finals'], ['custom', 'My series'], ['squads', 'Squads']]
    .map(([v, l]) => `<button data-act="t-tab" data-v="${v}" class="${tab === v ? 'on' : ''}">${l}</button>`).join('');
  let body;
  if (tab === 'table') body = `<div class="ck-tablepage">${renderWTCTable(true)}</div>`;
  else if (tab === 'finals') body = renderWTCFinals();
  else if (tab === 'custom') body = renderCustom();
  else if (tab === 'squads') body = renderSquads('tests');
  else body = renderWTCRounds();
  return `
    <div class="ck-subhead">
      <span class="ck-season">World Test Championship</span>
      <div class="ck-tabs">${tabs}</div>
      <button class="ck-ghost" data-act="t-reset">Reset</button><button class="ck-ghost" data-act="t-season">New season</button>
    </div>
    ${body}`;
}

// The round pager, for both competitions. done: which rounds are all filled in.
function roundPager(act, done, on) {
  return `<div class="ck-weeks"><span>Round</span>${done.map((d, i) => `<button data-act="${act}" data-v="${i}" class="${i === on ? 'on' : ''}${d ? ' done' : ''}" aria-label="Round ${i + 1}${d ? ', finished' : ''}" aria-pressed="${i === on}">${i + 1}</button>`).join('')}</div>`;
}
// Open on the first round with something left to fill in.
function openRound(saved, done) {
  if (saved != null && done[saved] != null) return saved;
  const i = done.indexOf(false);
  return i < 0 ? done.length - 1 : i;
}

function renderWTCRounds() {
  const rounds = wtcRounds(), done = rounds.map(roundDone);
  const r = S.view.tround = openRound(S.view.tround, done), games = rounds[r];
  const bye = WTC_CODES.find(c => !games.some(g => g.home === c || g.away === c));
  const last = r === rounds.length - 1;
  const note = last ? `<div class="ck-lnote">Round 10 pairs off the table after round 9, the higher side at home. ${done.slice(0, r).every(Boolean) ? '' : 'Rounds 1 to 9 aren’t finished, so these can still change.'}</div>` : '';
  return `<div class="ck-grid">
    <div>
      ${roundPager('t-round', done, r)}
      <div class="ck-list">${games.map(testMatchCard).join('')}</div>
      <div class="ck-bye">${ttile(bye, 24)}<span><b>${TEST_TEAMS[bye].name}</b> ${last ? 'are 9th, so they sit this one out' : 'have the bye'}</span></div>
      ${note}
    </div>
    <div>${renderWTCTable(false)}</div>
  </div>`;
}

// One WTC Test: g is { id, home, away, venue, trophy, label, note }.
function testMatchCard(g) {
  const ready = g.home && g.away;
  const card = ready ? testCard(g.id, g.home, g.away) : null;
  const res = card ? testCardResult(card) : null;
  const tt = card ? cardTotals(card) : null, sides = card ? cardSides(card) : null;
  const side = code => {
    if (!code) return `<div class="ck-mteam tbd">${ttile(null, 44)}<span class="ck-mname">Semi-final winner</span></div>`;
    const parts = card ? sides.map((sd, k) => sd[0] === code && tt[k].started ? scoreText(tt[k]) : null).filter(Boolean) : [];
    const won = res && res.winner === code, lost = res && res.winner && res.winner !== code;
    return `<div class="ck-mteam${won ? ' won' : ''}${lost ? ' lost' : ''}">${ttile(code, 44)}<span class="ck-mname">${TEST_TEAMS[code].name}</span>${parts.length ? `<span class="ck-mscore ck-tscore">${parts.join(' & ')}</span>` : ''}</div>`;
  };
  const meta = [g.label ? `<b>${g.label}</b>` : '', g.trophy ? `<b>${esc(g.trophy)}</b>` : '', g.note, g.home || g.id === 'final' ? esc(g.venue) : ''].filter(Boolean).join(' · ');
  const status = res ? (res.winner ? `${TEST_TEAMS[res.winner].name} won ${res.margin}` : res.margin + (g.through ? `: ${TEST_TEAMS[g.through].name} go through as the higher side` : ''))
    : card && tt[0].started ? 'In progress' : '';
  const open = ready ? ` data-act="t-card" data-id="${g.id}" role="button" tabindex="0" aria-label="Open the scorecard: ${TEST_TEAMS[g.home].name} v ${TEST_TEAMS[g.away].name}"` : '';
  return `<div class="ck-card${ready ? ' go' : ''}" style="${tints(g.home, g.away)}"${open}>
    <div class="ck-meta">${meta}</div>
    ${side(g.home)}${side(g.away)}
    <div class="ck-foot"><span class="ck-status${res ? '' : ' todo'}">${esc(status || (ready ? 'Tap to fill in the scorecard' : ''))}</span></div>
  </div>`;
}

function renderCustom() {
  const list = customSeries();
  return `<div class="ck-filters"><button class="ck-ghost" data-act="t-new">+ New series</button><span class="ck-lnote">Extra series of your own. They don’t count for the WTC.</span></div>
    ${S.view.tnew ? renderNewSeries() : ''}
    <div class="ck-series-list">${list.length ? list.map(seriesCard).join('') : S.view.tnew ? '' : '<div class="ck-lnote">No series yet.</div>'}</div>`;
}

function seriesCard(s) {
  const sc = seriesScore(s);
  const H = TEST_TEAMS[s.home], A = TEST_TEAMS[s.away];
  let state = '';
  if (sc.done) {
    if (sc.h === sc.a) state = sc.complete ? `Drawn ${sc.h}–${sc.a}` : `Level ${sc.h}–${sc.a}`;
    else {
      const lead = sc.h > sc.a ? s.home : s.away;
      state = `${TEST_TEAMS[lead].name} ${sc.complete ? 'win' : 'lead'} ${Math.max(sc.h, sc.a)}–${Math.min(sc.h, sc.a)}`;
    }
  }
  const tests = s.tests.map((t, k) => {
    const res = testResult(t.id, s.home, s.away);
    const label = `<span class="ck-tn">${ORD[k] || (k + 1) + 'th'} Test</span><span class="ck-td">${fmtTestDate(t.date)}</span>`;
    const card = testCard(t.id, s.home, s.away);
    let right = '<span class="ck-tgo">Start scorecard ›</span>';
    if (card) {
      const tt = cardTotals(card), sides = cardSides(card);
      const line = code => {
        const parts = sides.map((sd, k) => sd[0] === code && tt[k].started ? scoreText(tt[k]) : null).filter(Boolean);
        return parts.length ? `<span class="ck-tline">${ttile(code, 18)}${parts.join(' & ')}</span>` : '';
      };
      const txt = res ? (res.winner ? `${TEST_TEAMS[res.winner].name} won ${res.margin}` : res.margin) : 'In progress ›';
      right = `<span class="ck-tsum">${line(s.home) + line(s.away)}</span><span class="ck-tres${res ? ' mine' : ''}">${esc(txt)}</span>`;
    }
    return `<div class="ck-test go" data-act="t-card" data-id="${t.id}" role="button" tabindex="0" aria-label="Open the scorecard"><div class="ck-tl">${label}</div>
      <div class="ck-tright">${right}</div></div>`;
  }).join('');
  return `<div class="ck-series" style="${tints(s.home, s.away)}">
    <div class="ck-sh">
      ${ttile(s.home, 48)}<span class="ck-sv"><b>${H.name} v ${A.name}</b>
      <small>${s.trophy ? esc(s.trophy) + ' · ' : ''}${s.tests.length === 1 ? 'One Test' : s.tests.length + '-Test series'}</small></span>${ttile(s.away, 48)}
    </div>
    ${state ? `<div class="ck-sstate">${state}</div>` : ''}
    <div class="ck-tests">${tests}</div>
    <div class="ck-foot"><span></span><button class="ck-link" data-act="t-del" data-v="${s.id}">Delete series</button></div>
  </div>`;
}

function renderWTCTable(full) { return wtcTableHTML(wtcTable(), full, full); }
function wtcTableHTML(tab, full, edit) {
  const rows = tab.map((r, i) => `
    <div class="ck-wrow${i === 3 ? ' cut' : ''}" style="--t:${tintOf(r.code)};--w:${Math.max(0, Math.min(100, r.pct)).toFixed(1)}%">
      <span>${i + 1}</span>
      <span class="ck-lteam">${ttile(r.code, 28)}<span>${TEST_TEAMS[r.code].name}</span></span>
      <span>${r.p}</span><span>${r.w}</span><span>${r.l}</span><span>${r.d}</span>
      ${full ? `<span>${r.t}</span><span>${r.ded || ''}</span><span>${r.pts}</span>` : ''}
      <span class="ck-pts">${r.pct.toFixed(2)}</span>
    </div>`).join('');
  const ded = edit ? `<div class="ck-ded">
      <div class="ck-xi-h">Over-rate deductions</div>
      <div class="ck-ded-grid">${WTC_CODES.map(c => `<label>${ttile(c, 22)}<input data-tfield="ded" data-v="${c}" value="${esc(S.tests.ded[c] || '')}" inputmode="numeric" placeholder="0"></label>`).join('')}</div>
      <div class="ck-lnote">Points off for slow over rates, if you want them.</div>
    </div>` : '';
  return `<div class="ck-ladder${full ? ' full' : ''}">
    <div class="ck-wh"><span>#</span><span>Team</span><span>P</span><span>W</span><span>L</span><span>D</span>${full ? '<span>T</span><span>Ded</span><span>Pts</span>' : ''}<span>PCT</span></div>
    ${rows}
    <div class="ck-lnote">Top four play the semi-finals. Win 12, tie 6, draw 4; ranked by percentage of points won.</div>
    ${ded}
  </div>`;
}

function renderWTCFinals() {
  const { semis, final } = wtcKnockouts();
  const res = final.home && final.away ? testResult('final', final.home, final.away) : null;
  let champ = '';
  if (res && res.winner) champ = `<div class="ck-champ">${ttile(res.winner, 56)}<div><small>World Test Champions</small><b>${TEST_TEAMS[res.winner].name}</b></div></div>`;
  else if (res) champ = `<div class="ck-champ">${ttile(final.home, 48)}${ttile(final.away, 48)}<div><small>Joint World Test Champions</small><b>${TEST_TEAMS[final.home].name} &amp; ${TEST_TEAMS[final.away].name}</b></div></div>`;
  const allDone = wtcRounds().every(roundDone);
  return `<div class="ck-grid">
    <div>
      ${champ}
      <div class="ck-finals">${semis.map(testMatchCard).join('')}${testMatchCard(final)}</div>
      <div class="ck-lnote">${allDone ? '' : 'The semi-finals follow the table as it stands, so they can still change. '}A drawn semi-final sends the higher side through. A drawn Final means joint champions.</div>
    </div>
    <div>${renderWTCTable(false)}</div>
  </div>`;
}

function renderNewSeries() {
  const teams = Object.keys(TEST_TEAMS);
  const sel = (name, v) => `<select data-new="${name}">${teams.map(c => `<option value="${c}"${c === v ? ' selected' : ''}>${TEST_TEAMS[c].flag} ${TEST_TEAMS[c].name}</option>`).join('')}</select>`;
  const today = new Date().toISOString().slice(0, 10);
  return `<div class="ck-newseries">
    <div class="ck-xi-h">New series</div>
    <div class="ck-nsgrid">
      <label>Host ${sel('home', 'AUS')}</label>
      <label>Visitor ${sel('away', 'IND')}</label>
      <label>Tests <select data-new="n">${[1, 2, 3, 4, 5].map(n => `<option${n === 3 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>First Test <input type="date" data-new="date" value="${today}"></label>
      <label>Days between Tests <input data-new="gap" value="8" inputmode="numeric"></label>
      <label class="wide">Name (optional) <input data-new="name" placeholder="e.g. Border–Gavaskar Trophy"></label>
    </div>
    <div class="ck-nserr" id="ck-nserr"></div>
    <div class="ck-mfoot"><button class="ck-ghost" data-act="t-new-cancel">Cancel</button><button class="ck-primary" data-act="t-create">Create series</button></div>
  </div>`;
}

function createSeries() {
  const el = root();
  const v = n => { return el.querySelector(`[data-new="${n}"]`).value; };
  const home = v('home'), away = v('away'), n = +v('n'), start = v('date'), gap = Math.max(1, num(v('gap')) || 8);
  const err = msg => { el.querySelector('#ck-nserr').textContent = msg; };
  if (home === away) return err('Pick two different teams.');
  if (!start) return err('Pick a date for the first Test.');
  const dates = [];
  const d0 = new Date(start + 'T00:00:00');
  for (let k = 0; k < n; k++) {
    const d = new Date(d0); d.setDate(d.getDate() + k * gap);
    dates.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  S.tests.custom = (S.tests.custom || []).concat([{ id: 'c' + Date.now().toString(36), home, away, name: v('name').trim(), dates }]);
  S.view.tnew = false;
  save(); render();
}

const newSeed = () => String(Math.floor(Math.random() * 1e9));
// Every WTC scorecard; the user's own series keep theirs.
function clearWTC() {
  const own = customSeries().flatMap(s => s.tests.map(t => t.id));
  Object.keys(S.tests.matches).forEach(id => { if (!own.includes(id)) delete S.tests.matches[id]; });
  S.tests.ded = {};
  S.view.tround = null;
}
function testsClick(act, b) {
  const v = b.dataset.v;
  switch (act) {
    case 't-tab': S.view.ttab = v; break;
    case 't-round': S.view.tround = +v; break;
    case 't-card': return openCard('t', b.dataset.id);
    case 't-new': S.view.tnew = !S.view.tnew; break;
    case 't-new-cancel': S.view.tnew = false; break;
    case 't-create': return createSeries();
    case 't-del':
      if (!confirm('Delete this series and its scorecards?')) return;
      S.tests.custom = S.tests.custom.filter(c => c.id !== v);
      Object.keys(S.tests.matches || {}).forEach(k => { if (k.startsWith(v + '-')) delete S.tests.matches[k]; });
      break;
    case 't-reset':
      if (!confirm('Clear every WTC scorecard and deduction? The fixtures, your own series and your squads stay.')) return;
      clearWTC();
      break;
    case 't-season':
      if (!confirm('Start a new WTC? New fixtures and blank scorecards. This one goes to Records, and your own series and your squads stay.')) return;
      keepSeason('tests', wtcSeason());
      clearWTC();
      S.tests.seed = newSeed();
      S.tests.rounds = CU().drawWTC(S.tests.seed);
      break;
    default: return;
  }
  save(); render();
}

function testsChange(t) {
  const f = t.dataset.tfield;
  if (f === 'ded') {
    const n = num(t.value);
    if (n) S.tests.ded[t.dataset.v] = n; else delete S.tests.ded[t.dataset.v];
  } else return;
  save(); render();
}

function renderBBL() {
  const tab = S.view.tab;
  const tabs = [['fixtures', 'Fixtures'], ['finals', 'Finals'], ['squads', 'Squads']]
    .map(([v, l]) => `<button data-act="tab" data-v="${v}" class="${tab === v ? 'on' : ''}">${l}</button>`).join('');
  let body = '';
  if (tab === 'finals') body = renderFinals();
  else if (tab === 'squads') body = renderSquads('bbl');
  else body = renderFixtures();
  return `
    <div class="ck-subhead">
      <span class="ck-season">Big Bash League</span>
      <div class="ck-tabs">${tabs}</div>
      <button class="ck-ghost" data-act="reset">Reset</button><button class="ck-ghost" data-act="season">New season</button>
    </div>
    ${body}`;
}

// ============================================================
// RENDER: FIXTURES + LADDER
// ============================================================
function renderFixtures() {
  const games = bblGames();
  const done = S.bbl.rounds.map((_, r) => games.filter(g => g.r === r).every(g => outcome(S.bbl.matches[g.id], g.home, g.away) != null));
  const r = S.view.round = openRound(S.view.round, done);
  return `
    <div class="ck-grid">
      <div>
        ${roundPager('round', done, r)}
        <div class="ck-list">${games.filter(g => g.r === r).map(g => matchCard(g, S.bbl.matches[g.id], g.home, g.away, 'm')).join('')}</div>
      </div>
      <div>${renderLadder()}</div>
    </div>`;
}

function matchCard(fx, match, home, away, kind, label) {
  const o = outcome(match, home, away);
  const cr = home && away ? cardResult(match, home, away) : null;
  const pick = match && match.pick;
  const ready = home && away;
  const card = ready && match && match.card && match.card.teams.join() === [home, away].join() ? match.card : null;
  const tots = card ? cardTotals(card) : null;
  const side = (code) => {
    if (!code) return `<div class="ck-mteam tbd">${tile(null, 40)}<span class="ck-mname">TBC</span></div>`;
    const won = o && o.winner === code;
    const lost = o && o.winner && o.winner !== code;
    const k = card ? cardSides(card).findIndex(s => s[0] === code) : -1;
    const sc = k >= 0 && tots[k].started ? tots[k] : null;
    return `<div class="ck-mteam${won ? ' won' : ''}${lost ? ' lost' : ''}">
      ${tile(code, 40)}<span class="ck-mname">${BBL_TEAMS[code].name}</span>
      ${sc ? `<span class="ck-mscore">${scoreText(sc)}<small>(${ballsToOvers(sc.balls)})</small></span>` : ''}
    </div>`;
  };
  let status = '';
  if (cr) status = cr.winner ? `${BBL_TEAMS[cr.winner].short} won ${cr.margin}` : cr.margin;
  else if (pick === 'NR') status = 'No result';
  else if (card && tots[0].started) status = 'In progress';
  const meta = label ? `<b>${label}</b>` : `<b>Round ${fx.r + 1}</b> · ${esc(fx.venue)}`;
  const open = ready ? ` data-act="card" data-kind="${kind}" data-id="${fx.id}" role="button" tabindex="0" aria-label="Open the scorecard"` : '';
  return `<div class="ck-card${ready ? ' go' : ''}" style="${tints(home, away)}"${open}>
    <div class="ck-meta">${meta}</div>
    ${side(home)}${side(away)}
    <div class="ck-foot">
      <span class="ck-status${cr || pick === 'NR' ? '' : ' todo'}">${esc(status || (ready ? 'Tap to fill in the scorecard' : ''))}</span>
      ${ready && !cr ? `<button class="ck-nr${pick === 'NR' ? ' on' : ''}" data-act="pick" data-kind="${kind}" data-id="${fx.id}" data-v="NR" title="No result (washed out)">${pick === 'NR' ? 'No result ✓' : 'Washed out?'}</button>` : ''}
    </div>
  </div>`;
}

function renderLadder(lad = bblLadder()) {
  const rows = lad.map((r, i) => `
    <div class="ck-lrow${i === 3 ? ' cut' : ''}">
      <span>${i + 1}</span>
      <span class="ck-lteam">${tile(r.code, 24)}<span>${BBL_TEAMS[r.code].short}</span></span>
      <span>${r.p}</span><span>${r.w}</span><span>${r.l}</span><span>${r.nr}</span>
      <span class="ck-nrr">${(r.nrr >= 0 ? '+' : '') + r.nrr.toFixed(3)}</span>
      <span class="ck-pts">${r.pts}</span>
    </div>`).join('');
  return `<div class="ck-ladder">
    <div class="ck-lh"><span>#</span><span>Team</span><span>P</span><span>W</span><span>L</span><span>NR</span><span>NRR</span><span>Pts</span></div>
    ${rows}
    <div class="ck-lnote">Top four make the finals. Results come from your scorecards; NR calls a game off.</div>
  </div>`;
}

// ============================================================
// RENDER: FINALS
// ============================================================
function renderFinals() {
  const ft = finalsTeams();
  const cards = BBL_FINALS.map(f => {
    const t = ft[f.id];
    return `<div>${matchCard({ id: f.id }, S.bbl.finals[f.id], t.home, t.away, 'f', f.name)}
      <div class="ck-fnote">${f.note}</div></div>`;
  }).join('');
  const champ = ft.champion
    ? `<div class="ck-champ">${tile(ft.champion, 56)}<div><small>BBL champions</small><b>${BBL_TEAMS[ft.champion].name}</b></div></div>`
    : '';
  return `<div class="ck-grid">
    <div>${champ}<div class="ck-finals">${cards}</div>
      <div class="ck-lnote">Finals teams follow the ladder. A washed-out final goes to the higher-placed side.</div></div>
    <div>${renderLadder()}</div>
  </div>`;
}

// ============================================================
// RENDER: SQUADS (team sheets), for BBL clubs and Test nations
// ============================================================
function renderSquads(comp) {
  const tests = comp === 'tests';
  const codes = tests ? Object.keys(TEST_TEAMS) : BBL_CODES;
  const code = squadCode(comp);
  const xi = xiOf(code, comp);
  const bench = squadOf(code, comp).filter(p => !xi.includes(p));
  const os = tests ? 0 : xi.filter(p => BBL_OVERSEAS.has(p)).length;
  const cap = (tests ? TEST_CAPTAINS : BBL_CAPTAINS)[code], keeper = keeperOf(code, comp);
  const gone = (sheetsOf(comp)[code] || {}).gone || [];
  const bowls = xi.filter(p => p !== keeper).slice(-5);
  const d = `data-comp="${comp}"`;
  const clubBtns = codes.map(c => `<button data-act="squad" ${d} data-v="${c}" class="${c === code ? 'on' : ''}" aria-pressed="${c === code}" title="${teamName(comp, c)}">${teamTile(comp, c, 30)}</button>`).join('');
  const row = p => ({ p, name: esc(p), tags: `${p === cap ? '<em>C</em>' : ''}${p === keeper ? '<em>WK</em>' : ''}${!tests && BBL_OVERSEAS.has(p) ? '<em class="os">OS</em>' : ''}`, bowls: bowls.includes(p),
    end: `<button class="cksq-x" data-act="drop-player" ${d} data-v="${esc(p)}" aria-label="Delete ${esc(p)}" title="Delete">✕</button>` });
  return `
    <div class="ck-clubs">${clubBtns}</div>
    <div class="ck-sheet" style="--t:${tintOf(code)}">
      <div class="ck-sheet-h">${teamTile(comp, code, 46)}<div><b>${teamName(comp, code)}</b><small>New scorecards start from this side.${tests && !TEST_SQUAD_CHECKED.has(code) ? ' This squad is a best guess, so check it.' : ''}</small></div></div>
      ${squadList({ own: 'predictor', comp, code, xi: xi.map(row), bench: bench.map(row), note: os > 3 ? `${os} overseas (max 3)` : xi.length < 11 ? `${xi.length} of 11` : '',
        hint: 'Drag to set the batting order. Drop a player from the bench onto someone to take his place. The last five bowl (red dot).' })}
      ${goneHTML(gone, p => `data-act="back-player" ${d} data-v="${esc(p)}"`)}
      <div class="ck-add"><label>Keeper <select data-ckkeep="${comp}">${keeper ? '' : '<option value="">Pick one</option>'}${xi.map(p => `<option${p === keeper ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
        <input id="ck-add-name" placeholder="Add a player" aria-label="Add a player"><button data-act="add-player" ${d}>Add</button></div>
      <button class="ck-ghost" data-act="sheet-reset" ${d}>Back to default XI</button>
    </div>`;
}

function squadCode(comp) { return comp === 'tests' ? (S.view.tsquad || 'AUS') : S.view.squad; }
function setXI(comp, code, xi, more) {
  const sh = sheetsOf(comp);
  sh[code] = Object.assign({}, sh[code], { xi }, more);
  save(); render();
}

// ============================================================
// THE SQUAD LIST: drag and drop (here and in the Cricket Universe)
// ============================================================
// squadList({ own, comp, code, xi, bench, hint, note }) draws the XI and the
// bench; a row is { p, name (HTML), tags, bowls, ctl (a second cell), end }.
// Dragging within the XI moves a player in the order; dragging between the XI
// and the bench swaps the two. Every move is announced as a 'ck-squad' event
// on document: { own, comp, code, xi, inn, out, focus }. Three ways to do it: drag
// (the handle on a touch screen, anywhere on the row with a mouse), tap one
// handle then another to swap them, or arrow keys on a handle.
let picked = null;             // the player tapped first, waiting for the second
function squadList(o) {
  const row = (r, i, g) => `<div class="cksq-r${r.ctl ? ' cksq-r2' : ''}${picked === `${o.own}|${o.comp}|${r.p}` ? ' pick' : ''}" data-p="${esc(r.p)}" data-g="${g}">
    <button type="button" class="cksq-h" aria-label="${esc(r.p)}: ${g === 'xi' ? `batting ${i + 1}. Arrow keys move him` : 'on the bench'}. Tap, then tap another player to swap"><svg viewBox="0 0 12 18" width="12" height="18" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></g></svg></button>
    <span class="cksq-n">${g === 'xi' ? i + 1 : ''}</span>
    <span class="cksq-p">${r.name}${r.tags || ''}${r.bowls ? '<i class="cksq-ball" title="Bowls"></i>' : ''}</span>
    ${r.end || ''}${r.ctl ? `<span class="cksq-c">${r.ctl}</span>` : ''}</div>`;
  return `<div class="cksq" data-own="${o.own}" data-comp="${o.comp}" data-code="${o.code}">
    <p class="cksq-hint">${o.hint}</p>
    <div class="cksq-t">Playing XI${o.note ? ` <span class="warn">${o.note}</span>` : ''}</div>
    <div class="cksq-g" data-g="xi">${o.xi.map((r, i) => row(r, i, 'xi')).join('')}</div>
    <div class="cksq-t">Bench</div>
    <div class="cksq-g" data-g="bench">${o.bench.map((r, i) => row(r, i, 'bench')).join('') || '<p class="cksq-hint">Nobody on the bench.</p>'}</div>
  </div>`;
}
// The deleted, each a tap from coming back. attrs(p) is the button's action.
function goneHTML(list, attrs) {
  return list.length ? `<div class="cksq-t">Deleted</div><div class="cksq-gone">${list.map(p => `<button type="button" ${attrs(p)} aria-label="Bring back ${esc(p)}">${esc(p)} <b>Bring back</b></button>`).join('')}</div>` : '';
}
const rowsIn = (box, g) => [...box.querySelectorAll(`.cksq-r[data-g="${g}"]`)].map(r => r.dataset.p);
// how: 'before' or 'after' the target (a drag in the order), or 'swap'.
function squadMove(box, p, t, how, focus) {
  const xi = rowsIn(box, 'xi'), i = xi.indexOf(p), j = xi.indexOf(t);
  let inn = null, out = null;
  if (i < 0 && t != null && j < 0) return;                        // bench to bench: nothing to do
  if (i >= 0 && j >= 0) {
    if (i === j) return;
    if (how === 'swap') { xi[i] = t; xi[j] = p; }
    else { xi.splice(i, 1); xi.splice(xi.indexOf(t) + (how === 'after' ? 1 : 0), 0, p); }
  } else if (i < 0 && xi.length < 11) { xi.splice(t == null ? xi.length : j + (how === 'after' ? 1 : 0), 0, p); inn = p; }
  else if (t == null) return;
  else if (i < 0) { xi[j] = p; inn = p; out = t; }
  else { xi[i] = t; inn = t; out = p; }
  if (xi.join('|') === rowsIn(box, 'xi').join('|')) return;
  const { own, comp, code } = box.dataset;
  document.dispatchEvent(new CustomEvent('ck-squad', { detail: { own, comp, code, xi, inn, out } }));
  if (!focus) return;
  const r = [...document.querySelectorAll(`.cksq[data-own="${own}"] .cksq-r`)].find(x => x.dataset.p === p);
  if (r) r.querySelector('.cksq-h').focus();
}
let drag = null;
// The thing that scrolls around el: a scrolling box, or the page.
function scrollerOf(el) {
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
  }
  return document.scrollingElement || document.documentElement;
}
function dragStart() {
  const r = drag.row.getBoundingClientRect();
  drag.on = true;
  picked = null;
  drag.box.querySelectorAll('.pick').forEach(x => x.classList.remove('pick'));
  drag.dy = drag.y0 - r.top;
  // The carried copy sits outside the list, so it needs the list's colours.
  const g = drag.ghost = drag.row.cloneNode(true);
  g.classList.add('cksq-ghost');
  // Narrower than a row, so the mark on the one beneath shows.
  g.style.cssText = `left:${r.left + 12}px;top:${r.top}px;width:${Math.max(210, r.width * 0.62)}px;font-family:${getComputedStyle(drag.row).fontFamily}`;
  g.setAttribute('aria-hidden', 'true');
  // Typed values and picks aren't copied with the markup.
  const from = drag.row.querySelectorAll('input, select');
  g.querySelectorAll('input, select').forEach((x, i) => { x.value = from[i].value; x.tabIndex = -1; });
  document.body.appendChild(g);
  drag.row.classList.add('lift');
  // Rows shrink to their names while one's carried, so the side fits on a
  // phone; the page scrolls to keep the gap under the finger.
  drag.scroll = scrollerOf(drag.box);
  document.body.classList.add('cksq-on');
  drag.scroll.scrollTop += drag.row.getBoundingClientRect().top - r.top;
  drag.dy = Math.min(drag.dy, 30);
  const tick = () => {
    if (!drag || !drag.on) return;
    const top = 160, foot = 90, h = window.innerHeight;       // the page header covers the top
    const v = drag.y < top ? drag.y - top : drag.y > h - foot ? drag.y - (h - foot) : 0;
    if (v) { drag.scroll.scrollTop += v / 6; dragOver(); }
    drag.raf = requestAnimationFrame(tick);
  };
  drag.raf = requestAnimationFrame(tick);
}
function dragOver() {
  drag.ghost.style.top = drag.y - drag.dy + 'px';
  const el = document.elementFromPoint(drag.x, drag.y);
  const row = el && el.closest('.cksq-r'), box = el && el.closest('.cksq');
  clearMarks();
  drag.to = null;
  if (box !== drag.box) return;
  const from = drag.row.dataset.g, n = rowsIn(box, 'xi').length;
  if (!row) {
    const g = el.closest('.cksq-g');
    if (from === 'bench' && n < 11 && g && g.dataset.g === 'xi') drag.to = { t: null };
    return;
  }
  if (row === drag.row || (from === 'bench' && row.dataset.g === 'bench')) return;
  const r = row.getBoundingClientRect();
  const how = (from === 'xi' && row.dataset.g === 'xi') || (from === 'bench' && n < 11) ? (drag.y > r.top + r.height / 2 ? 'after' : 'before') : 'swap';
  row.classList.add('to-' + how);
  drag.to = { t: row.dataset.p, how };
}
function clearMarks() { drag.box.querySelectorAll('.to-before, .to-after, .to-swap').forEach(x => x.classList.remove('to-before', 'to-after', 'to-swap')); }
function dragEnd(drop) {
  const d = drag;
  if (!d) return;
  if (d.on) {
    cancelAnimationFrame(d.raf);
    clearMarks();
    d.ghost.remove();
    d.row.classList.remove('lift');
    document.body.classList.remove('cksq-on');
    // The click that follows a drag isn't a click on anything.
    const stop = e => { e.stopPropagation(); e.preventDefault(); };
    document.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => document.removeEventListener('click', stop, true), 50);
  }
  drag = null;
  if (!d.on) return;
  const p = d.row.dataset.p;
  if (drop && d.to) squadMove(d.box, p, d.to.t, d.to.how);
  // Full rows again: leave the player where he was dropped.
  const row = [...document.querySelectorAll(`.cksq[data-own="${d.box.dataset.own}"] .cksq-r`)].find(x => x.dataset.p === p);
  if (row) d.scroll.scrollTop += row.getBoundingClientRect().top - (d.y - d.dy);
}
function bindSquads() {
  document.addEventListener('pointerdown', e => {
    if (drag || e.button || !e.target.closest) return;
    const row = e.target.closest('.cksq-r'), h = e.target.closest('.cksq-h');
    if (!row || (!h && (e.pointerType !== 'mouse' || e.target.closest('input, select, label, .cksq-x')))) return;
    drag = { row, box: row.closest('.cksq'), id: e.pointerId, x: e.clientX, y: e.clientY, y0: e.clientY, x0: e.clientX, on: false };
  });
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.on) { if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 5) return; dragStart(); }
    e.preventDefault();
    dragOver();
  }, { passive: false });
  document.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) dragEnd(true); });
  document.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) dragEnd(false); });
  document.addEventListener('click', e => {
    const h = e.target.closest && e.target.closest('.cksq-h');
    if (!h) return;
    const row = h.closest('.cksq-r'), box = h.closest('.cksq'), p = row.dataset.p;
    const was = [...box.querySelectorAll('.cksq-r')].find(x => x.classList.contains('pick'));
    box.querySelectorAll('.pick').forEach(x => x.classList.remove('pick'));
    picked = null;
    if (!was) { row.classList.add('pick'); picked = `${box.dataset.own}|${box.dataset.comp}|${p}`; }
    else if (was !== row) squadMove(box, was.dataset.p, p, 'swap', true);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && drag) { dragEnd(false); return; }
    const h = e.target.closest && e.target.closest('.cksq-h');
    if (!h || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const box = h.closest('.cksq'), p = h.closest('.cksq-r').dataset.p, xi = rowsIn(box, 'xi');
    const t = xi[xi.indexOf(p) + (e.key === 'ArrowUp' ? -1 : 1)];
    if (xi.includes(p) && t) squadMove(box, p, t, 'swap', true);
  });
  document.addEventListener('ck-squad', e => {
    const d = e.detail;
    if (d.own !== 'predictor') return;
    // Whoever comes in for the keeper takes the gloves.
    const k = keeperOf(d.code, d.comp);
    setXI(d.comp, d.code, d.xi, d.out && d.out === k ? { keeper: d.inn } : null);
  });
  document.addEventListener('change', e => {
    if (!e.target.matches || !e.target.matches('[data-ckkeep]') || !e.target.value) return;
    const comp = e.target.dataset.ckkeep, code = squadCode(comp);
    setXI(comp, code, xiOf(code, comp), { keeper: e.target.value });
  });
}

// ============================================================
// SCORECARD EDITOR (modal)
// kind: 'm' BBL match, 'f' BBL final, 't' Test (id 'final' = WTC Final)
// ============================================================
let ed = null; // { comp, kind, id, home, away, card, inn, dirty }

function matchStore(kind) {
  if (kind === 't') return S.tests.matches || (S.tests.matches = {});
  return kind === 'f' ? S.bbl.finals : S.bbl.matches;
}
function teamsFor(kind, id) {
  if (kind === 'f') { const t = finalsTeams()[id]; return [t.home, t.away]; }
  if (kind === 't') {
    const s = wtcGame(id) || customSeries().find(x => x.tests.some(t => t.id === id));
    return s ? [s.home, s.away] : [null, null];
  }
  const fx = bblGames().find(f => f.id === id);
  return [fx.home, fx.away];
}
function savedCard(kind, id, home, away) {
  const m = matchStore(kind)[id];
  return m && m.card && m.card.teams.join() === [home, away].join() ? m.card : null;
}

function matchLabel(kind, id) {
  if (kind === 'm') return `BBL · Round ${bblGames().find(g => g.id === id).r + 1}`;
  if (kind === 'f') return `BBL · ${BBL_FINALS.find(x => x.id === id).name}`;
  const r = wtcRounds().findIndex(games => games.some(g => g.id === id));
  const g = wtcGame(id);
  if (g) return `WTC · ${g.label || 'Round ' + (r + 1)}${g.trophy ? ' · ' + g.trophy : ''}`;
  const s = customSeries().find(x => x.tests.some(t => t.id === id));
  if (!s) return 'Test';
  const k = s.tests.findIndex(t => t.id === id);
  return `${ORD[k] || (k + 1) + 'th'} Test${s.trophy ? ' · ' + s.trophy : ''}`;
}

function openCard(kind, id) {
  const [home, away] = teamsFor(kind, id);
  if (!home || !away) return;
  const comp = kind === 't' ? 'tests' : 'bbl';
  const old = savedCard(kind, id, home, away);
  let card = old ? JSON.parse(JSON.stringify(old)) : null;
  if (!card && comp === 'tests') {
    card = { format: 'test', teams: [home, away], batFirst: home, followOn: false, drawn: false,
      inn: [blankInnings(home, comp), blankInnings(away, comp), blankInnings(home, comp), blankInnings(away, comp)] };
  } else if (!card) {
    card = { format: 't20', teams: [home, away], batFirst: home, overs: 20, superOver: '', inn: [blankInnings(home, comp), blankInnings(away, comp)] };
  }
  // Open where the game is up to: the first innings that isn't finished.
  const t = cardTotals(card);
  let inn = 0;
  while (inn < card.inn.length - 1 && inningsDone(card, inn, t)) inn++;
  // Totals first, unless it's being filled in player by player.
  const totals = !card.inn.some((x, k) => t[k].started && !x.tot);
  ed = { comp, kind, id, home, away, card, inn, totals, label: matchLabel(kind, id), dirty: false, advanced: {}, flash: '', open: null, focusFid: null, settings: false };
  if (totals) { const k = t.findIndex(x => !x.started); if (k >= 0 && !result()) ed.focusFid = `T${k}-r`; }
  else if (!inningsDone(card, inn, t)) openBatter(nextBatter(-1));
  drawModal();
}

// Open batter k's editor and put the cursor in their runs (or balls). null: shut it.
function openBatter(k, x) {
  ed.open = k;
  ed.focusFid = k == null ? null : `b${ed.inn}-${k}-${x || 'r'}`;
}
// Whoever's still to bat after k, going round to the top if need be.
function nextBatter(k) {
  const bat = edInn().bat, i = bat.findIndex((r, j) => j > k && r.how === '');
  if (i >= 0) return i;
  const j = bat.findIndex(r => r.how === '');
  return j < 0 ? null : j;
}

const result = () => (ed.card.format === 'test' ? testCardResult(ed.card) : cardResult({ card: ed.card }, ed.home, ed.away));

function drawModal() {
  if (ed.dirty) fillCard(ed.card, ed.comp);
  let wrap = document.getElementById('ck-modal');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'ck-modal';
    wrap.className = 'ck-modal';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', onClick);
    wrap.addEventListener('input', onInput);
    wrap.addEventListener('change', onInput);
    wrap.addEventListener('keydown', onModalKey);
    // A wicket button mustn't take the cursor out of the runs or balls: leaving
    // a box can end the innings before the tap lands.
    wrap.addEventListener('mousedown', e => { if (e.target.closest('.sc-chip')) e.preventDefault(); });
  }
  // Redraw on every keystroke, keeping the cursor where it was.
  const a = document.activeElement;
  const fid = a && a.dataset ? a.dataset.fid : null;
  const sel = fid && a.setSelectionRange ? [a.selectionStart, a.selectionEnd] : null;
  const panel = wrap.querySelector('.sc-body');
  const scroll = panel ? panel.scrollTop : 0;
  // Redrawn as you type, so the logos can't be lazy: they'd blink.
  wrap.innerHTML = modalHTML().replace(/ loading="lazy"/g, ' decoding="sync"');
  document.body.classList.add('ck-modal-open');
  const body = wrap.querySelector('.sc-body');
  if (body) body.scrollTop = scroll;
  if (ed.focusFid) {
    const n = wrap.querySelector(`[data-fid="${ed.focusFid}"]`);
    ed.focusFid = null;
    if (n) { n.focus({ preventScroll: true }); (n.closest('.sc-edit') || n).scrollIntoView({ block: 'nearest' }); if (n.select) n.select(); }
    if (ed.toTop && body) body.scrollTop = 0;
    ed.toTop = false;
    return;
  }
  if (fid) {
    const n = wrap.querySelector(`[data-fid="${fid}"]`);
    if (n) { n.focus({ preventScroll: true }); if (sel && n.setSelectionRange) { try { n.setSelectionRange(sel[0], sel[1]); } catch (e) {} } }
  }
}

// Enter moves runs -> balls -> next batter.
function onModalKey(e) {
  if (!ed) return;
  if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute('role') === 'button') { e.preventDefault(); e.target.click(); return; }
  if (e.key !== 'Enter') return;
  const fid = e.target.dataset && e.target.dataset.fid;
  // Runs -> wickets -> overs -> the next innings.
  if (/^T\d-/.test(fid || '')) {
    e.preventDefault();
    const boxes = [...document.querySelectorAll('#ck-modal [data-f="tot"]')], n = boxes[boxes.indexOf(e.target) + 1];
    if (n) { n.focus(); n.select(); } else e.target.blur();
    return;
  }
  const m = fid && fid.match(/^b(\d)-(\d+)-(r|b)$/);
  if (!m) return;
  e.preventDefault();
  if (m[3] === 'r') { ed.focusFid = `b${m[1]}-${m[2]}-b`; drawModal(); return; }
  if (maybeAdvance()) { drawModal(); return; }
  openBatter(edInn().tot ? null : nextBatter(+m[2]));
  drawModal();
}

function closeModal() {
  const wrap = document.getElementById('ck-modal');
  if (wrap) wrap.remove();
  document.body.classList.remove('ck-modal-open');
  ed = null;
  render();
}

const INN_ORD = ['1st', '2nd'];
function innLabel(card, i, sides) {
  if (card.format !== 'test') return '';
  const n = sides.slice(0, i).filter(s => s[0] === sides[i][0]).length;
  return `${INN_ORD[n]} inns`;
}

// "Fraser-McGurk", "de Zorzi": what a scorecard calls someone.
function surname(p) {
  const w = String(p || '').trim().split(/\s+/);
  if (w.length < 2) return w[0] || '';
  const k = w.length - 2;
  return /^(de|du|van|von|der|ul|al)$/i.test(w[k]) ? w.slice(k).join(' ') : w[w.length - 1];
}
function dismissal(r) {
  const n = x => x || '?';
  switch (r.how) {
    case '': return 'yet to bat';
    case 'no': return 'not out';
    case 'b': return `b: ${n(r.bw)}`;
    case 'c': return r.f && r.f === r.bw ? `c & b: ${n(r.bw)}` : `c: ${n(r.f)} b: ${n(r.bw)}`;
    case 'lbw': return `lbw b: ${n(r.bw)}`;
    case 'st': return `st: ${n(r.f)} b: ${n(r.bw)}`;
    case 'ro': return r.f ? `run out (${r.f})` : 'run out';
    case 'hw': return `hit wicket b: ${n(r.bw)}`;
    case 'rto': return 'retired out';
    case 'rh': return 'retired hurt';
  }
  return '';
}

// Pick the bowler and the app works out how: mostly caught, then bowled
// and lbw. Only the keeper stumps, and the keeper takes the most catches.
// Seeded on the names, so the same pick always gives the same dismissal.
function seeded(str) {
  let h = 2166136261;
  for (let k = 0; k < str.length; k++) { h ^= str.charCodeAt(k); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}
function keeperOf(side, comp) {
  const xi = xiOf(side, comp), pick = (sheetsOf(comp)[side] || {}).keeper, k = (comp === 'tests' ? TEST_KEEPERS : BBL_KEEPERS)[side];
  return xi.includes(pick) ? pick : xi.includes(k) ? k : null;
}
function fielderFor(rnd, side, comp, not) {
  const keeper = keeperOf(side, comp);
  const others = xiOf(side, comp).filter(p => p !== not && p !== keeper);
  if (keeper && (rnd() < 0.3 || !others.length)) return keeper;
  return others[Math.floor(rnd() * others.length)] || keeper || '';
}
function autoDismissal(row, bowler, side, comp, salt) {
  const rnd = seeded(`${salt}|${row.p}|${bowler}`);
  const keeper = keeperOf(side, comp);
  const st = keeper && keeper !== bowler ? (comp === 'tests' ? 0.025 : 0.05) : 0;
  const x = rnd();
  if (x < st) return { how: 'st', f: keeper };
  if (x < st + 0.58) return rnd() < 0.06 ? { how: 'c', f: bowler } : { how: 'c', f: fielderFor(rnd, side, comp, bowler) };
  if (x < st + 0.78) return { how: 'b', f: '' };
  return { how: 'lbw', f: '' };
}

function modalHTML() {
  const { card, comp } = ed;
  const tests = card.format === 'test';
  const sides = cardSides(card);
  const t = cardTotals(card);
  const i = ed.totals ? Math.max(0, t.map(x => x.started).lastIndexOf(true)) : ed.inn;
  const [batSide, bowlSide] = sides[i];
  const inn = card.inn[i];
  const tot = t[i];
  const fig = bowlingFigures(inn, bowlSide, tot, comp);
  const batSquad = squadOf(batSide, comp), bowlSquad = squadOf(bowlSide, comp);
  const short = c => teamShort(comp, c);
  const opt = (list, v, blank) => (blank != null ? `<option value="">${blank}</option>` : '') +
    list.map(p => `<option value="${esc(p)}"${p === v ? ' selected' : ''}>${esc(p)}</option>`).join('');
  const runsOf = (side, upto) => t.reduce((s, tt, k) => s + (k < upto && sides[k][0] === side ? tt.runs : 0), 0);

  // --- Scoreboard: the two sides facing each other, the latest innings big.
  const sideHTML = code => {
    const mine = sides.map((sd, k) => (sd[0] === code && t[k].started ? k : -1)).filter(k => k >= 0);
    const k = mine[mine.length - 1], batting = batSide === code;
    const score = k != null ? `${mine.length > 1 ? `<em>${scoreText(t[mine[0]])} &amp;</em> ` : ''}${scoreText(t[k])}` : batting ? '0/0' : '–';
    return `<div class="sc-side${batting ? ' now' : ''}">${teamTile(comp, code, 46)}
      <div><span class="sc-tn">${short(code)}</span><span class="sc-ts">${score}</span>
      <small>${k != null ? `${ballsToOvers(t[k].balls)}${tests ? '' : '/' + (card.overs || 20)} ov` : batting ? 'Batting' : 'Yet to bat'}</small></div></div>`;
  };

  // --- One-line status under the score.
  let status = '';
  if (tests) {
    const res = testCardResult(card);
    if (res) status = res.winner ? `${teamName(comp, res.winner)} won ${res.margin}` : res.margin;
    else if (i === 3 && tot.started) status = `${short(batSide)} need ${Math.max(0, runsOf(bowlSide, 4) - runsOf(batSide, 4) + 1)} to win`;
    else if (i > 0 && (tot.started || t[i - 1].started)) {
      const diff = runsOf(batSide, i + 1) - runsOf(bowlSide, i + 1);
      status = `${short(batSide)} ${diff >= 0 ? 'lead' : 'trail'} by ${Math.abs(diff)}`;
    }
  } else {
    const cr = cardResult({ card }, ed.home, ed.away);
    if (cr && cr.winner) status = `${teamName(comp, cr.winner)} won ${cr.margin}`;
    else if (cr) status = `Tied! Super Over: <select data-f="super" data-fid="super"><option value="">who won?</option>${[ed.home, ed.away].map(c => `<option value="${c}"${card.superOver === c ? ' selected' : ''}>${short(c)}</option>`).join('')}</select>`;
    else if (i === 1 && t[0].started) {
      const need = t[0].runs + 1 - tot.runs, left = tot.maxBalls - tot.balls;
      status = `${short(batSide)} need ${Math.max(0, need)} from ${left} ball${left === 1 ? '' : 's'}`;
    }
  }

  const settings = ed.settings ? `<div class="sc-settings">
      <label>Batting first <select data-f="batFirst" data-fid="batFirst">${[ed.home, ed.away].map(c => `<option value="${c}"${c === card.batFirst ? ' selected' : ''}>${short(c)}</option>`).join('')}</select></label>
      ${tests ? `<label class="chk"><input type="checkbox" data-f="followOn" data-fid="followOn" ${card.followOn ? 'checked' : ''}> Follow-on enforced</label>
        <label class="chk"><input type="checkbox" data-f="drawn" data-fid="drawn" ${card.drawn ? 'checked' : ''}> Time ran out (draw)</label>`
        : `<label>Overs per side <input data-f="overs" data-fid="overs" value="${esc(card.overs)}" inputmode="numeric" class="num"></label>`}
      ${ed.totals || inn.tot ? '' : `<label>This innings' overs, if different <input data-f="ov" data-fid="ov${i}" value="${esc(inn.ov)}" placeholder="${ballsToOvers(tot.balls)}" inputmode="decimal" class="num"></label>`}
    </div>` : '';

  const tabs = `<button data-act="totals" class="sc-tott${ed.totals ? ' on' : ''}" aria-pressed="${ed.totals}"><span>Totals</span></button>` + sides.map(([b], k) => {
    const locked = k > 0 && !t[k - 1].started && !t[k].started;
    const which = tests ? innLabel(card, k, sides).replace(' inns', '') : teamShort(comp, b);
    return `<button data-act="inn" data-v="${k}" class="${k === i && !ed.totals ? 'on' : ''}" style="--t:${tintOf(b)}" ${locked ? 'disabled' : ''} aria-pressed="${k === i && !ed.totals}" aria-label="${short(b)} ${innLabel(card, k, sides)}">${teamTile(comp, b, 20)}<span>${which}</span><b>${t[k].started ? scoreText(t[k]) : ''}</b></button>`;
  }).join('');

  // Nobody past the first batter yet: say who bats first right here.
  const toss = !ed.totals && (i > 0 || t.some((x, k) => k && x.started) || inn.bat.some((r, k) => k && r.how !== '')) ? '' : `<div class="sc-toss"><span>Batting first</span>${[ed.home, ed.away].map(c =>
    `<button class="sc-chip${c === card.batFirst ? ' on' : ''}" data-act="bat-first" data-v="${c}" aria-pressed="${c === card.batFirst}">${teamTile(comp, c, 20)}${short(c)}</button>`).join('')}</div>`;

  // --- Totals: every innings on one page, nothing else needed.
  const totalsHTML = !ed.totals ? '' : `<div class="sc-totals">
    <div class="sc-trow sc-thead"><span></span><span>Runs</span><span>Wickets</span><span>Overs</span><span></span></div>
    ${sides.map(([b], k) => {
      const x = card.inn[k], T = x.tot, on = t[k].started;
      const val = { r: T ? T.r : on ? t[k].runs : '', w: T ? T.w : on ? t[k].wkts : '', o: T ? T.o : on ? ballsToOvers(t[k].balls) : '' };
      const ph = { r: '–', w: on ? t[k].wkts : '–', o: on ? ballsToOvers(t[k].balls) : '–' };
      const box = (f, l) => `<input data-f="tot" data-k="${k}" data-x="${f}" data-fid="T${k}-${f}" value="${esc(val[f])}" placeholder="${ph[f]}" inputmode="${f === 'o' ? 'decimal' : 'numeric'}" enterkeyhint="next" autocomplete="off" aria-label="${esc(short(b))}${tests ? ' ' + innLabel(card, k, sides) : ''}, ${l}">`;
      return `<div class="sc-trow" style="--t:${tintOf(b)}"><span class="sc-tteam">${teamTile(comp, b, 30)}<span><b>${esc(short(b))}</b>${tests ? `<small>${innLabel(card, k, sides)}</small>` : ''}</span></span>
        ${box('r', 'runs')}${box('w', 'wickets')}${box('o', 'overs')}
        <button class="sc-text" data-act="inn" data-v="${k}"${on ? '' : ' disabled'}>Players ›</button></div>`;
    }).join('')}
    ${tests ? `<div class="sc-tchips"><button class="sc-chip${card.drawn ? ' on' : ''}" data-act="tot-draw" aria-pressed="${!!card.drawn}">Time ran out (draw)</button><button class="sc-chip${card.followOn ? ' on' : ''}" data-act="tot-follow" aria-pressed="${!!card.followOn}">Follow-on</button></div>` : ''}
    <p class="sc-hint">Runs are enough. Leave wickets or overs blank and the app picks them (in grey). It fills in the players to match; open Players to change anyone.</p>
  </div>`;
  const typed = !!inn.tot && tot.started;
  const auto = typed ? `<div class="sc-autobar"><span>Filled in to match ${scoreText(tot)}. Tap anyone to change them and the rest adjust.</span>
    <button class="sc-chip" data-act="tot-shuffle">Shuffle the rest</button>${inn.bat.some(isSet) || Object.keys(inn.bm).length || !inn.tot.ax ? '<button class="sc-chip" data-act="tot-free">Undo my changes</button>' : ''}</div>` : '';

  // --- Batting: a line each, and one batter open at a time to fill in:
  // runs, balls, then tap whoever got them out (or not out).
  const outOpts = bowlerList(inn, bowlSide, comp);
  const top = Math.max(1, ...inn.bat.map(r => num(r.r)));
  const batRows = inn.bat.map((r, k) => {
    const notOut = r.how === 'no' || r.how === 'rh';
    const out = BOWLER_CREDIT.has(r.how) || r.how === 'ro';
    const bar = `--w:${(num(r.r) * 100 / top).toFixed(1)}%`;
    if (ed.open !== k) return `<div class="sc-brow${r.how === '' ? ' yet' : ''}${notOut ? ' in' : ''}" style="${bar}" data-act="bat-open" data-v="${k}" role="button" tabindex="0" aria-label="${esc(r.p)}, ${esc(dismissal(r))}${r.r !== '' ? `, ${esc(r.r)} off ${esc(r.b || '0')}` : ''}. Edit">
      <span class="sc-no">${k + 1}</span>
      <span class="sc-who"><span class="sc-name">${esc(r.p || '—')}${typed && isSet(r) ? ' <em class="sc-mine">set</em>' : ''}</span>${r.how === '' ? '' : `<span class="sc-how">${esc(dismissal(r))}</span>`}</span>
      ${r.how === '' ? '' : `<span class="sc-runs${num(r.r) >= 50 ? ' big' : ''}">${r.r === '' ? '–' : esc(r.r)}${notOut && r.r !== '' ? '*' : ''}</span><span class="sc-balls">${r.b === '' ? '–' : esc(r.b)}</span>`}
    </div>`;
    const kind = r.how === 'c' && r.f && r.f === r.bw ? 'cb' : r.how;
    const chip = (v, l, on, cls) => `<button class="sc-chip${cls || ''}${on ? ' on' : ''}" data-act="out" data-v="${esc(v)}" aria-pressed="${!!on}">${l}</button>`;
    const field = (x, l) => `<label class="sc-num"><span>${l}</span><input data-f="bat" data-k="${k}" data-x="${x}" data-fid="b${i}-${k}-${x}" value="${esc(r[x])}" inputmode="numeric" enterkeyhint="next" autocomplete="off" placeholder="0" aria-label="${esc(r.p)}, ${l.toLowerCase()}"></label>`;
    // The app works out how they got out; that and the fielder can be changed.
    const det = !out ? '' : `<div class="sc-bdet">
      ${r.how === 'ro' ? '' : `<label>How <select data-f="howkind" data-k="${k}" data-fid="b${i}-${k}-hk">${
        [['c', 'caught'], ['cb', 'caught & bowled'], ['b', 'bowled'], ['lbw', 'lbw'], ['st', 'stumped'], ['hw', 'hit wicket']]
          .map(([v, l]) => `<option value="${v}"${kind === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`}
      ${kind === 'c' || kind === 'st' || kind === 'ro' ? `<label>${kind === 'ro' ? 'Fielder' : kind === 'st' ? 'Keeper' : 'Caught by'} <select data-f="fielder" data-k="${k}" data-fid="b${i}-${k}-fd">${
        (kind === 'ro' ? '<option value="">—</option>' : '') +
        xiOf(bowlSide, comp).map(p => `<option value="${esc(p)}"${r.f === p ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>` : ''}
    </div>`;
    return `<div class="sc-edit">
      <div class="sc-etop"><span class="sc-who"><span class="sc-name">${esc(r.p || '—')}</span><span class="sc-how">${r.how === '' ? `Batting at ${k + 1}` : esc(dismissal(r))}</span></span>${field('r', 'Runs')}${field('b', 'Balls')}</div>
      <div class="sc-chips"><span>Out to</span>${outOpts.map(p => chip(p, esc(outOpts.some(q => q !== p && surname(q) === surname(p)) ? p : surname(p)), BOWLER_CREDIT.has(r.how) && r.bw === p)).join('')}${chip('ro', 'Run out', r.how === 'ro')}${chip('no', 'Not out', notOut, ' safe')}</div>
      ${det}
      ${typed ? `<button class="sc-text" data-act="bat-done">Done</button>${isSet(r) ? '<button class="sc-text" data-act="bat-auto">Back to automatic</button>' : ''}`
        : `<button class="sc-text" data-act="bat-clear"${r.how === '' ? ' style="visibility:hidden"' : ''}>Didn’t bat</button>`}
    </div>`;
  }).join('');

  const exIn = (x, l) => `<label>${l}<input class="sc-box" data-f="ex" data-x="${x}" data-fid="e${i}-${x}" value="${esc(inn.ex[x])}" inputmode="numeric" placeholder="0"></label>`;
  const extrasRow = `<div class="sc-ex"><span class="sc-name">Extras</span><span class="sc-exin">${exIn('w', 'Wides')}${exIn('nb', 'No balls')}${exIn('b', 'Byes')}${exIn('lb', 'Leg byes')}</span><b>${tot.extras}</b></div>`;
  const rr = tot.balls ? (tot.runs * 6 / tot.balls).toFixed(2) : '0.00';
  const canDeclare = tests && tot.started && !tot.allOut && i < 3;
  const totalRow = `<div class="sc-total"><span><b>Total</b><small>${ballsToOvers(tot.balls)} ov · ${rr} an over</small></span>
    ${canDeclare || inn.dec ? `<button class="sc-chip${inn.dec ? ' on' : ''}" data-act="declare" aria-pressed="${!!inn.dec}">${inn.dec ? 'Declared' : 'Declare'}</button>` : ''}<b>${scoreText(tot) === '–' ? '0/0' : scoreText(tot)}</b></div>`;

  // --- Bowling: O M R W, click a number to change it.
  const bowlRows = fig.rows.map(r => {
    const m = inn.bm[r.p];
    const cell = (x, v) => `<span><input class="sc-box" data-f="bowl" data-p="${esc(r.p)}" data-x="${x}" data-fid="w${i}-${esc(r.p)}-${x}" value="${esc(v)}" inputmode="decimal"></span>`;
    return `<div class="sc-wrow${(m ? num(m.w) : r.w) >= (tests ? 5 : 3) ? ' big' : ''}">
      <span class="sc-name">${esc(r.p)}${r.manual ? ` <button class="sc-mini" data-act="bowl-auto" data-p="${esc(r.p)}" title="Back to automatic">↺</button>` : ''}<button class="sc-mini x" data-act="bowl-remove" data-p="${esc(r.p)}" title="Remove bowler">✕</button></span>
      ${cell('o', m ? m.o : ballsToOvers(r.balls))}${cell('m', m ? m.m : r.m)}${cell('r', m ? m.r : r.r)}${cell('w', m ? m.w : r.w)}
    </div>`;
  }).join('');
  const notBowling = bowlSquad.filter(p => !fig.rows.some(r => r.p === p));

  const warnings = tot.started ? totalWarnings(inn, tot).concat(fig.warnings) : [];

  // This innings is over: offer the next one.
  const done = inningsDone(card, i, t);
  let next = '';
  if (done && i < card.inn.length - 1 && !(tests && testCardResult(card) && testCardResult(card).winner)) {
    next = `<button class="sc-nextinn" data-act="inn-next">${short(sides[i + 1][0])} to bat${tests ? ` · ${innLabel(card, i + 1, sides)}` : ''} ›</button>`;
  }

  return `<div class="sc-panel" role="dialog" aria-modal="true" aria-label="Scorecard" style="${tints(ed.home, ed.away)};--t:${tintOf(batSide)};--o:${tintOf(bowlSide)}">
    <div class="sc-head">
      <div class="sc-bar">
        <button class="sc-icon" data-act="close" aria-label="Close">✕</button>
        <span class="sc-label">${esc(ed.label)}</span>
        <button class="sc-icon${ed.settings ? ' on' : ''}" data-act="ed-settings" aria-label="Match settings" title="Match settings">⚙</button>
      </div>
      ${settings}
      <div class="sc-board">${sideHTML(ed.home)}${sideHTML(ed.away)}</div>
      ${status ? `<div class="sc-status">${status}</div>` : ''}
      <div class="sc-tabs${tests ? ' four' : ''}">${tabs}</div>
    </div>
    <div class="sc-body">
      ${ed.flash ? `<div class="sc-flash">${esc(ed.flash)}</div>` : ''}
      ${toss}
      ${ed.totals ? totalsHTML : `${auto}<div class="sc-cols">
        <section>
          <div class="sc-sect"><span>${esc(teamName(comp, batSide))} batting</span><span>R</span><span>B</span></div>
          ${batRows}
          ${extrasRow}
          ${totalRow}
          ${next}
        </section>
        <section class="sc-bowl">
          <div class="sc-sect sc-wrow"><span class="sc-name">${esc(teamName(comp, bowlSide))} bowling</span><span>O</span><span>M</span><span>R</span><span>W</span></div>
          ${bowlRows}
          <select class="sc-addbowl" data-f="add-bowler" data-fid="add-bowler"><option value="">+ Add a bowler</option>${notBowling.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}</select>
          ${warnings.length ? `<div class="sc-warn">${warnings.map(esc).join('<br>')}</div>` : ''}
        </section>
      </div>`}
    </div>
    <div class="sc-foot">
      <button class="sc-text" data-act="card-clear">Clear scorecard</button>
      <button class="ck-primary" data-act="card-save">Save</button>
    </div>
  </div>`;
}

function edInn() { return ed.card.inn[ed.inn]; }
function edBowlSide() { return cardSides(ed.card)[ed.inn][1]; }

// Swap two innings so each stays with the team that batted in it.
function swapInn(a, b) { const x = ed.card.inn; [x[a], x[b]] = [x[b], x[a]]; }

function setBatFirst(v) {
  if (v === ed.card.batFirst) return;
  ed.card.batFirst = v;
  swapInn(0, 1);
  if (ed.card.inn.length === 4) swapInn(2, 3);
  ed.dirty = true;
}
// A wicket button on the open batter: v is the bowler, 'ro' or 'no'.
function setOut(v) {
  const k = ed.open, row = edInn().bat[k], side = edBowlSide(), was = row.how;
  if (v === 'no') { row.how = 'no'; row.bw = ''; row.f = ''; }
  else if (v === 'ro') { row.how = 'ro'; row.bw = ''; row.f = fielderFor(seeded(`${ed.inn}|${row.p}|ro`), side, ed.comp, ''); }
  else { const d = autoDismissal(row, v, side, ed.comp, ed.inn); row.how = d.how; row.f = d.f; row.bw = v; }
  ed.dirty = true;
  ed.flash = '';
  if (edInn().tot) { lock(edInn(), row, 'h'); return; }
  // On to whatever's missing, then the next batter. A second thought about
  // someone already out stays put, so how they got out can be changed too.
  if (row.r === '') openBatter(k);
  else if (row.b === '') openBatter(k, 'b');
  else if (!maybeAdvance() && (was === '' || was === 'no')) openBatter(nextBatter(k));
}

function onInputModal(t) {
  const f = t.dataset.f;
  if (!f) return false;
  const v = t.value;
  const inn = edInn();
  if (f === 'bat') {
    const row = inn.bat[+t.dataset.k];
    row[t.dataset.x] = t.dataset.x === 'r' || t.dataset.x === 'b' ? v.replace(/[^\d]/g, '') : v;
    // T20: balls can't take the innings past its overs (no balls don't count).
    const allotted = cardAllotted(ed.card);
    lock(inn, row, t.dataset.x);
    if (t.dataset.x === 'b' && allotted && row.b !== '') {
      const others = inn.bat.reduce((s, r) => s + (r === row || isAuto(r, 'b') ? 0 : num(r.b)), 0);
      const room = Math.max(0, allotted * 6 + num(inn.ex.nb) - others);
      if (num(row.b) > room) { row.b = String(room); t.value = row.b; }
    }
    // Runs or balls typed against a batter who "didn't bat" means they batted.
    if ((t.dataset.x === 'r' || t.dataset.x === 'b') && !row.how && v !== '' && !inn.tot) row.how = 'no';
  } else if (f === 'howkind') {
    const row = inn.bat[+t.dataset.k];
    const side = edBowlSide();
    lock(inn, row, 'h');
    if (v === 'cb') { row.how = 'c'; row.f = row.bw; }
    else if (v === 'c') { row.how = 'c'; if (!row.f || row.f === row.bw) row.f = fielderFor(seeded(`${ed.inn}|${row.p}|c`), side, ed.comp, row.bw); }
    else if (v === 'st') { row.how = 'st'; row.f = keeperOf(side, ed.comp) || row.f || fielderFor(seeded(`${ed.inn}|${row.p}|st`), side, ed.comp, row.bw); }
    else { row.how = v; row.f = ''; }
  } else if (f === 'fielder') {
    inn.bat[+t.dataset.k].f = v;
    lock(inn, inn.bat[+t.dataset.k], 'h');
  } else if (f === 'tot') {
    const k = +t.dataset.k, x = ed.card.inn[k], a = cardAllotted(ed.card);
    if (!x.tot) { const t = cardTotals(ed.card); startTotal(x, t[k], inningsDone(ed.card, k, t)); }
    let n = v.replace(t.dataset.x === 'o' ? /[^\d.]/g : /[^\d]/g, '');
    if (t.dataset.x === 'r') n = n.slice(0, 4);
    if (t.dataset.x === 'w' && num(n) > 10) n = '10';
    if (t.dataset.x === 'o' && a && (oversToBalls(n) || 0) > a * 6) n = String(a);
    x.tot[t.dataset.x] = t.value = n;
  } else if (f === 'ex') {
    inn.ex[t.dataset.x] = v.replace(/[^\d]/g, '');
    if (inn.tot) inn.tot.ax = 0;
  } else if (f === 'ov') {
    inn.ov = v.replace(/[^\d.]/g, '');
    const allotted = cardAllotted(ed.card);
    if (allotted && (oversToBalls(inn.ov) || 0) > allotted * 6) { inn.ov = String(allotted); t.value = inn.ov; }
  } else if (f === 'overs') {
    ed.card.overs = Math.max(1, Math.min(20, num(v))) || 20;
  } else if (f === 'super') {
    ed.card.superOver = v;
  } else if (f === 'drawn') {
    ed.card.drawn = t.checked;
  } else if (f === 'followOn') {
    ed.card.followOn = t.checked;
    swapInn(2, 3);
  } else if (f === 'batFirst') {
    setBatFirst(v);
  } else if (f === 'bowl') {
    const p = t.dataset.p;
    const tot = inningsTotals(inn, cardAllotted(ed.card));
    const cur = bowlingFigures(inn, edBowlSide(), tot, ed.comp).rows.find(r => r.p === p);
    const m = inn.bm[p] || { o: ballsToOvers(cur.balls), m: cur.m, r: cur.r, w: cur.w };
    m[t.dataset.x] = v.replace(/[^\d.]/g, '');
    // T20: a bowler gets a fifth of the overs (4 of 20).
    const allotted = cardAllotted(ed.card);
    if (t.dataset.x === 'o' && allotted && (oversToBalls(m.o) || 0) > allotted * 6 / 5) { m.o = String(allotted / 5); t.value = m.o; }
    inn.bm[p] = m;
  } else if (f === 'add-bowler') {
    if (!v) return true;
    inn.bowlers = bowlerList(inn, edBowlSide(), ed.comp).concat([v]);
  } else return false;
  ed.dirty = true;
  ed.flash = '';
  return true;
}

// Once an innings is over, move on to the next one (once per innings, and
// only when the user has finished with a field, not mid-keystroke).
function maybeAdvance() {
  const card = ed.card;
  const t = cardTotals(card);
  const i = ed.inn;
  if (ed.totals || card.inn[i].tot) return false;   // a typed total: the user says when
  if (ed.advanced[i] || i >= card.inn.length - 1 || !inningsDone(card, i, t)) return false;
  if (card.format === 'test') { const r = testCardResult(card); if (r && r.winner) return false; }
  if (t[i + 1].started) return false;
  // Wait until the last wicket has its bowler (or catcher / fielder).
  // and everyone who batted has their runs and balls.
  const pending = card.inn[i].bat.some(r => (r.how === '' ? t[i].allOut : r.r === '' || r.b === '') || (BOWLER_CREDIT.has(r.how) && !r.bw) || ((r.how === 'c' || r.how === 'st') && !r.f));
  if (pending) return false;
  ed.advanced[i] = true;
  goInnings(i + 1, true);
  return true;
}
function goInnings(k, auto) {
  const sides = cardSides(ed.card);
  const t = cardTotals(ed.card);
  const prev = ed.inn;
  ed.inn = k;
  ed.totals = false;
  ed.toTop = true;
  openBatter(ed.card.inn[k].tot || inningsDone(ed.card, k, t) ? null : nextBatter(-1));
  ed.flash = auto ? `${teamShort(ed.comp, sides[prev][0])} innings over at ${scoreText(t[prev])}. ${teamShort(ed.comp, sides[k][0])} are batting.` : '';
}

function saveCard() {
  const store = matchStore(ed.kind);
  const m = store[ed.id] || {};
  m.card = ed.card;
  m.pick = null;
  store[ed.id] = m;
  save();
}

// ============================================================
// EVENTS
// ============================================================
function onInput(e) {
  const t = e.target;
  if (!ed || !t.closest('#ck-modal')) return;
  const isText = t.tagName === 'INPUT' && t.type !== 'checkbox';
  // Text fields redraw on every keystroke; leaving one may end the innings.
  if (isText && e.type === 'change') { if (emptied(t) || maybeAdvance()) drawModal(); return; }
  // Selects and checkboxes fire both events: act on change only.
  if (!isText && e.type === 'input') return;
  if (onInputModal(t)) {
    if (!isText) maybeAdvance();
    drawModal();
  }
}

// Leaving a box empty hands it back to the app.
function emptied(t) {
  if (t.value !== '') return false;
  if (t.dataset.f === 'tot') {
    const x = ed.card.inn[+t.dataset.k], T = x.tot;
    if (!T || T.r !== '' || T.w !== '' || T.o !== '') return false;
    dropTotal(x);
    return true;
  }
  const inn = edInn();
  if (t.dataset.f !== 'bat' || !inn.tot) return false;
  unlock(inn.bat[+t.dataset.k], t.dataset.x);
  return true;
}

function clearBBL() { S.bbl.matches = {}; S.bbl.finals = {}; S.view.round = null; }
function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) {
    if (e.target.id === 'ck-modal') confirmClose();
    return;
  }
  const act = b.dataset.act, v = b.dataset.v, comp = b.dataset.comp || 'bbl';
  if (act.startsWith('t-')) { testsClick(act, b); return; }
  switch (act) {
    case 'sport': S.view.sport = v; save(); render(); break;
    case 'tab': S.view.tab = v; save(); render(); break;
    case 'round': S.view.round = +v; save(); render(); break;
    case 'squad': if (comp === 'tests') S.view.tsquad = v; else S.view.squad = v; save(); render(); break;
    case 'pick': {
      e.stopPropagation();
      const st = matchStore(b.dataset.kind);
      const m = st[b.dataset.id] || {};
      m.pick = m.pick === v ? null : v;
      st[b.dataset.id] = m;
      save(); render();
      break;
    }
    case 'card': openCard(b.dataset.kind, b.dataset.id); break;
    case 'reset':
      if (confirm('Clear every BBL scorecard and no-result? The fixtures and your squads stay.')) {
        clearBBL(); save(); render();
      }
      break;
    case 'season':
      if (confirm('Start a new BBL season? New fixtures and blank scorecards. This season goes to Records, and your squads stay.')) {
        keepSeason('bbl', bblSeason()); clearBBL(); S.bbl.rounds = CU().drawBBL(newSeed()); save(); render();
      }
      break;
    case 'drop-player': {
      const code = squadCode(comp), sheets = sheetsOf(comp), sh = sheets[code] = Object.assign({}, sheets[code]);
      const was = xiOf(code, comp), bench = squadOf(code, comp).filter(p => !was.includes(p)), i = was.indexOf(v);
      // The first man on the bench takes his spot.
      if (i >= 0) sh.xi = was.map(p => (p === v ? bench[0] : p)).filter(Boolean);
      if ((sh.added || []).includes(v)) sh.added = sh.added.filter(p => p !== v);
      else sh.gone = (sh.gone || []).concat([v]);
      save(); render();
      break;
    }
    case 'back-player': {
      const code = squadCode(comp), sheets = sheetsOf(comp);
      sheets[code] = Object.assign({}, sheets[code], { xi: xiOf(code, comp), gone: ((sheets[code] || {}).gone || []).filter(p => p !== v) });
      save(); render();
      break;
    }
    case 'add-player': {
      const inp = document.getElementById('ck-add-name');
      const name = inp && inp.value.trim();
      const code = squadCode(comp);
      if (name && !squadOf(code, comp).includes(name)) {
        const sheets = sheetsOf(comp);
        const sh = sheets[code] = Object.assign({ xi: xiOf(code, comp) }, sheets[code]);
        // A deleted player's name brings him back.
        if ((sh.gone || []).includes(name)) sh.gone = sh.gone.filter(p => p !== name);
        else sh.added = (sh.added || []).concat([name]);
        save(); render();
      }
      break;
    }
    case 'sheet-reset': delete sheetsOf(comp)[squadCode(comp)]; save(); render(); break;

    // Modal
    case 'close': confirmClose(); break;
    case 'inn': goInnings(+v, false); drawModal(); break;
    case 'ed-settings': ed.settings = !ed.settings; drawModal(); break;
    case 'inn-next': ed.advanced[ed.inn] = true; goInnings(ed.inn + 1, true); drawModal(); break;
    case 'bat-open': openBatter(+v, e.target.closest('.sc-balls') ? 'b' : 'r'); drawModal(); break;
    case 'totals': ed.totals = true; ed.open = null; ed.flash = ''; ed.toTop = true; drawModal(); break;
    case 'tot-draw': ed.card.drawn = !ed.card.drawn; ed.dirty = true; drawModal(); break;
    case 'tot-follow': ed.card.followOn = !ed.card.followOn; swapInn(2, 3); ed.dirty = true; drawModal(); break;
    case 'tot-shuffle': edInn().tot.s = Math.floor(Math.random() * 1e9); ed.dirty = true; drawModal(); break;
    case 'tot-free': {
      const inn = edInn();
      inn.bat.forEach(r => { r.auto = AUTO_ALL; });
      inn.bm = {}; inn.tot.ax = 1; ed.open = null; ed.dirty = true; drawModal();
      break;
    }
    case 'bat-auto': edInn().bat[ed.open].auto = AUTO_ALL; ed.dirty = true; drawModal(); break;
    case 'bat-done': ed.open = null; drawModal(); break;
    case 'bat-clear': Object.assign(edInn().bat[ed.open], { r: '', b: '', how: '', bw: '', f: '' }); openBatter(ed.open); ed.dirty = true; drawModal(); break;
    case 'out': setOut(v); drawModal(); break;
    case 'bat-first': setBatFirst(v); if (!ed.totals) openBatter(0); drawModal(); break;
    case 'declare': edInn().dec = !edInn().dec; ed.dirty = true; if (edInn().dec) maybeAdvance(); drawModal(); break;
    case 'bowl-auto': delete edInn().bm[b.dataset.p]; ed.dirty = true; drawModal(); break;
    case 'bowl-remove': {
      const inn = edInn();
      inn.bowlers = bowlerList(inn, edBowlSide(), ed.comp).filter(p => p !== b.dataset.p);
      delete inn.bm[b.dataset.p];
      ed.dirty = true; drawModal();
      break;
    }
    case 'card-save': saveCard(); closeModal(); break;
    case 'card-clear':
      if (confirm('Clear this scorecard?')) {
        const st = matchStore(ed.kind);
        if (st[ed.id]) delete st[ed.id].card;
        save(); closeModal();
      }
      break;
  }
}

function confirmClose() {
  if (ed && ed.dirty && !confirm('Close without saving this scorecard?')) return;
  closeModal();
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && ed) confirmClose();
});

bindSquads();

function bind() {
  const el = root();
  if (!el || el.dataset.bound) return;
  el.dataset.bound = '1';
  el.addEventListener('click', onClick);
  el.addEventListener('change', e => { if (e.target.dataset.tfield) testsChange(e.target); });
  // Game cards are clickable divs: let Enter and Space open them too.
  el.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.getAttribute('role') === 'button') { e.preventDefault(); e.target.click(); }
  });
}

// ============================================================
// STYLES
// ============================================================
let styled = false;
function injectStyles() {
  if (styled) return;
  styled = true;
  const css = `
#cricket-inner, .ck-scope { --ck-card:#16213E; --ck-line:#2a2a4a; --ck-dim:#9a9ab8; --ck-acc:#7B4FD4; --ck-good:#3fbf7f;
  font-family:'DIN Next LT Pro', sans-serif; color:#fff; padding:16px; max-width:1280px; margin:0 auto; }
#cricket-inner button { font-family:inherit; }
.ck-head { display:flex; align-items:center; gap:14px; margin-bottom:14px; }
.ck-title { font-size:20px; font-weight:700; }
.ck-seg, .ck-tabs { display:inline-flex; background:#11182f; border:1px solid var(--ck-line); border-radius:999px; padding:3px; }
.ck-seg button, .ck-tabs button { background:none; border:0; color:var(--ck-dim); font-weight:700; font-size:13px; padding:6px 16px; border-radius:999px; cursor:pointer; }
.ck-seg button.on, .ck-tabs button.on { background:var(--ck-acc); color:#fff; }
.ck-subhead { display:flex; align-items:center; gap:12px; margin-bottom:14px; flex-wrap:wrap; }
.ck-season { font-weight:700; font-size:15px; color:#dcdcf0; }
.ck-ghost { background:none; border:1px solid var(--ck-line); color:var(--ck-dim); border-radius:8px; padding:6px 12px; font-weight:700; font-size:12px; cursor:pointer; }
.ck-subhead .ck-ghost { margin-left:auto; }
.ck-subhead .ck-ghost + .ck-ghost { margin-left:0; }
.ck-ghost:hover { color:#fff; border-color:#4a4a6e; }
.ck-grid { display:grid; grid-template-columns:minmax(0,1fr) 380px; gap:18px; align-items:start; }
.ck-weeks { display:flex; align-items:center; gap:6px; margin-bottom:10px; flex-wrap:wrap; }
.ck-weeks span { color:var(--ck-dim); font-size:12px; font-weight:700; margin-right:4px; }
.ck-weeks button { width:34px; height:30px; border-radius:8px; border:1px solid var(--ck-line); background:var(--ck-card); color:var(--ck-dim); font-weight:700; cursor:pointer; }
.ck-weeks button.done { border-color:#2f6b4f; color:#bfe8d2; }
.ck-weeks button.on { background:var(--ck-acc); border-color:var(--ck-acc); color:#fff; }
.ck-list { display:grid; grid-template-columns:repeat(auto-fill, minmax(330px, 1fr)); gap:10px; }
.ck-card { border:1px solid var(--ck-line); border-radius:14px; padding:12px 14px; }
/* Each side's colour washes in from its own side. */
.ck-card, .ck-sh { --h:#2a3560; --a:#2a3560; background:
  linear-gradient(100deg, color-mix(in srgb, var(--h) 34%, transparent), transparent 46%),
  linear-gradient(280deg, color-mix(in srgb, var(--a) 34%, transparent), transparent 46%), var(--ck-card,#16213E); }
.ck-card.go, .ck-test.go { cursor:pointer; }
.ck-card.go { transition:transform .15s, border-color .15s; }
.ck-card.go:hover { border-color:#5a6296; transform:translateY(-2px); }
@media (prefers-reduced-motion: reduce) { .ck-card.go { transition:none; } .ck-card.go:hover { transform:none; } }
.ck-card.go:focus-visible, .ck-test.go:focus-visible { outline:2px solid var(--ck-acc); outline-offset:2px; }
.ck-mteam { display:flex; align-items:center; gap:12px; padding:6px 0; }
.ck-mteam + .ck-mteam { border-top:1px solid rgba(255,255,255,.08); }
.ck-mname { flex:1; min-width:0; font-weight:700; font-size:17px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ck-mscore { font-family:'AFL Modern','DIN Next LT Pro',sans-serif; font-size:27px; line-height:1; white-space:nowrap; font-variant-numeric:tabular-nums; }
.ck-mscore em { font-style:normal; font-size:17px; color:#b4b8d4; margin-right:6px; }
.ck-mscore small { font-family:'DIN Next LT Pro',sans-serif; font-size:12px; font-weight:400; color:#b4b8d4; margin-left:6px; }
.ck-mscore.ck-tscore { font-size:22px; }
.ck-bye { display:flex; align-items:center; gap:10px; margin-top:12px; color:#b4b8d4; font-size:13px; }
.ck-bye b { color:#fff; }
.ck-mteam.lost { opacity:.6; }
.ck-mteam.won .ck-mname::after { content:' ✓'; color:var(--ck-good); }
.ck-mteam.tbd .ck-mname { color:var(--ck-dim); font-weight:400; }
.ck-tright { display:flex; flex-direction:column; align-items:flex-end; gap:2px; text-align:right; min-width:0; }
.ck-tsum { font-size:12px; color:#dcdcf0; font-weight:700; }
.ck-tres.mine { color:#bfe8d2; }
.ck-tgo { font-size:12px; color:#a98cf0; font-weight:700; white-space:nowrap; }
.ck-test.go { border-radius:8px; padding:6px 6px; margin:0 -6px; }
.ck-test.go:hover { background:#1a2648; }
.ck-test.go:hover .ck-tgo { color:#fff; }
.ck-meta { font-size:11px; color:var(--ck-dim); margin-bottom:8px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ck-meta b { color:#dcdcf0; }
.ck-row { display:grid; grid-template-columns:1fr auto 1fr; gap:6px; align-items:stretch; }
.ck-side { display:flex; align-items:center; gap:8px; background:#11182f; border:1px solid var(--ck-line); border-radius:10px; padding:6px 8px; color:#fff; cursor:pointer; text-align:left; min-width:0; }
.ck-row .ck-side:last-child { flex-direction:row-reverse; text-align:right; }
.ck-side:hover:not([disabled]) { border-color:#4a4a6e; }
.ck-side[disabled] { cursor:default; }
.ck-side.won { border-color:var(--ck-good); background:#143326; }
.ck-side.lost { opacity:.5; }
.ck-side.tbd { color:var(--ck-dim); }
.ck-name { font-weight:700; font-size:14px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; min-width:0; }
.ck-score { font-weight:700; font-size:15px; white-space:nowrap; }
.ck-score small { display:block; font-size:10px; color:var(--ck-dim); font-weight:400; text-align:center; }
.ck-nr { background:none; border:1px dashed var(--ck-line); color:var(--ck-dim); border-radius:999px; font-size:11px; font-weight:700; padding:4px 10px; cursor:pointer; }
.ck-nr.on { border-style:solid; border-color:#c9a227; color:#f2d36b; }
.ck-nr[disabled] { opacity:.35; cursor:default; }
.ck-foot { display:flex; align-items:center; justify-content:space-between; margin-top:8px; min-height:20px; }
.ck-status { font-size:12px; color:#bfe8d2; }
.ck-status:empty, .ck-status.todo { color:var(--ck-dim); }
.ck-link { background:none; border:0; color:#a98cf0; font-weight:700; font-size:12px; cursor:pointer; padding:2px 0; }
.ck-link:hover { color:#fff; }
.ck-tile { width:var(--s); height:var(--s); min-width:var(--s); border-radius:8px; display:inline-flex; align-items:center; justify-content:center; font-weight:800; font-size:calc(var(--s) * .3); letter-spacing:.02em; }
.ck-flag { width:var(--s); height:calc(var(--s) * .75); min-width:var(--s); display:inline-flex; align-items:center; justify-content:center; border-radius:calc(var(--s) * .1); overflow:hidden; box-shadow:0 0 0 1px rgba(255,255,255,.2), 0 2px 6px rgba(0,0,0,.35); }
.ck-flag img { width:100%; height:100%; object-fit:cover; display:block; }
.ck-flag-tbd { background:#232a44; color:var(--ck-dim,#9a9ab8); font-size:calc(var(--s) * .4); font-weight:700; }
.ck-tline { display:inline-flex; align-items:center; gap:6px; margin-left:10px; }
.ck-tile-tbd { background:#232a44; color:var(--ck-dim); }
.ck-tile.ck-logo { background:none; border-radius:0; width:calc(var(--s) * 1.25); min-width:calc(var(--s) * 1.25); }
.ck-tile.ck-logo img { width:100%; height:100%; object-fit:contain; display:block; }
.ck-ladder { background:var(--ck-card); border:1px solid var(--ck-line); border-radius:12px; padding:8px 10px; position:sticky; top:calc(var(--nav-h, 0px) + 10px); }
.ck-lh, .ck-lrow { display:grid; grid-template-columns:22px minmax(0,1fr) 26px 26px 26px 30px 58px 34px; gap:4px; align-items:center; font-size:13px; }
.ck-lh { color:var(--ck-dim); font-size:11px; font-weight:700; padding:4px 0 6px; border-bottom:1px solid var(--ck-line); }
.ck-lh span:nth-child(n+3), .ck-lrow span:nth-child(n+3) { text-align:right; }
.ck-lrow { padding:6px 0; border-bottom:1px solid #1f2747; }
.ck-lrow.cut { border-bottom:2px solid var(--ck-acc); }
.ck-lteam { display:flex; align-items:center; gap:8px; font-weight:700; min-width:0; }
.ck-lteam span:last-child { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ck-nrr { color:#c8c8e0; font-variant-numeric:tabular-nums; }
.ck-pts { font-weight:800; }
.ck-lnote, .ck-fnote { color:var(--ck-dim); font-size:11px; margin-top:8px; }
.ck-fnote { margin:4px 2px 0; }
.ck-finals { display:grid; grid-template-columns:repeat(auto-fill, minmax(330px, 1fr)); gap:10px; }
.ck-champ { display:flex; align-items:center; gap:14px; background:linear-gradient(90deg,#2a2150,#16213E); border:1px solid #4b3a8f; border-radius:12px; padding:12px 14px; margin-bottom:12px; }
.ck-champ small { display:block; color:#cbb8ff; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; }
.ck-champ b { font-size:20px; }
.ck-empty { background:var(--ck-card); border:1px solid var(--ck-line); border-radius:12px; padding:28px; max-width:640px; }
.ck-empty-h { font-weight:700; font-size:18px; margin-bottom:8px; }
.ck-empty p { color:var(--ck-dim); font-size:14px; line-height:1.5; }
.ck-clubs { display:flex; gap:6px; flex-wrap:wrap; margin-bottom:12px; }
.ck-clubs button { background:none; border:2px solid transparent; border-radius:10px; padding:2px; cursor:pointer; }
.ck-clubs button.on { border-color:#fff; }
.ck-sheet { background:var(--ck-card); border:1px solid var(--ck-line); border-radius:12px; padding:14px; max-width:720px; }
.ck-sheet-h { display:flex; gap:12px; align-items:center; margin-bottom:12px; }
.ck-sheet-h b { display:block; font-size:17px; }
.ck-sheet-h small { color:var(--ck-dim); font-size:12px; }
.ck-xi { margin-bottom:12px; }
.ck-xi-h { color:var(--ck-dim); font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; padding-bottom:4px; border-bottom:1px solid var(--ck-line); }
.ck-xi-h .warn { color:#ff9b8a; }
.ck-sheet { border-top:3px solid var(--t, var(--ck-line)); background:linear-gradient(180deg, color-mix(in srgb, var(--t, #16213E) 22%, transparent), transparent 130px), var(--ck-card); }
.cksq-hint { color:#a9a9c6; font-size:12.5px; line-height:1.45; margin:0 0 10px; }
.cksq-t { color:#a9a9c6; font-size:12px; font-weight:700; padding:10px 2px 6px; display:flex; gap:10px; }
.cksq-t .warn { color:#ff9b8a; }
.cksq-g { min-height:40px; }
.cksq-r { display:flex; align-items:center; gap:8px; padding:6px 10px 6px 4px; margin-bottom:4px; min-height:46px; box-sizing:border-box; border-radius:10px; background:#1b2547; border:1px solid #2a3560; font-size:15px; color:#fff; position:relative; user-select:none; -webkit-user-select:none; }
.cksq-r[data-g="bench"] { background:transparent; border-style:dashed; }
.cksq-h { touch-action:none; -webkit-touch-callout:none; flex:none; width:36px; height:36px; display:grid; place-items:center; background:none; border:0; border-radius:8px; color:#7f89b8; cursor:grab; }
.cksq-h:hover { color:#fff; }
.cksq-h:focus-visible { outline:2px solid #fff; }
.cksq-n { width:20px; flex:none; text-align:right; font-weight:800; color:#a9a9c6; font-variant-numeric:tabular-nums; }
.cksq-r[data-g="bench"] .cksq-n { display:none; }
.cksq-p { flex:1 1 auto; min-width:0; font-weight:600; display:flex; align-items:center; flex-wrap:wrap; gap:3px 6px; }
.cksq-p em { font-style:normal; font-size:10px; font-weight:800; background:#33406f; color:#dfe3ff; border-radius:4px; padding:2px 5px; }
.cksq-p em.os { background:#3b2a12; color:#f2c27b; }
.cksq-ball { width:9px; height:9px; border-radius:50%; background:radial-gradient(circle at 35% 30%, #ff8a7a, #c62828 60%); flex:none; }
/* A second cell (ratings) sits beside the name when there's room, under it when there isn't. */
.cksq-r2 { flex-wrap:wrap; }
.cksq-r2 .cksq-p { flex:1000 1 170px; }
.cksq-c { display:flex; align-items:center; gap:10px; flex:1 1 345px; min-width:0; max-width:100%; padding:0 0 3px 8px; box-sizing:border-box; }
.cksq-x { flex:none; background:none; border:0; color:#8f97bd; font-size:14px; width:30px; height:30px; cursor:pointer; }
.cksq-x:hover { color:#ff9b8a; }
.cksq-gone { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px; }
.cksq-gone button { background:none; border:1px dashed #3a4570; border-radius:8px; color:#a9a9c6; font:inherit; font-size:13px; padding:7px 10px; cursor:pointer; }
.cksq-gone b { color:#fff; margin-left:6px; }
.cksq-r.lift { opacity:.3; }
.cksq-r.pick { border:1px solid #f2c94c; background:#2c2f4c; }
.cksq-r.to-swap { border:1px solid #f2c94c; background:#3a3650; }
.cksq-r.to-swap::after { content:'Swap'; position:absolute; right:10px; top:50%; transform:translateY(-50%); background:#f2c94c; color:#1a1a2e; font-size:12px; font-weight:800; border-radius:6px; padding:4px 9px; }
.cksq-r.to-before::before, .cksq-r.to-after::before { content:''; position:absolute; left:0; right:0; height:3px; border-radius:2px; background:#f2c94c; }
.cksq-r.to-before::before { top:-4px; }
.cksq-r.to-after::before { bottom:-4px; }
.cksq-ghost { position:fixed; flex-wrap:nowrap; align-items:center; z-index:99999; pointer-events:none; margin:0; background:#2b3a70 !important; border:1px solid #f2c94c !important; box-shadow:0 12px 28px rgba(0,0,0,.5); }
body.cksq-on .cksq-c { display:none; }
.cksq-ghost .cksq-p { flex:1 1 0; }
body.cksq-on, body.cksq-on * { cursor:grabbing !important; }
.ck-add { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin:12px 0; }
.ck-add label { color:#a9a9c6; font-size:13px; display:flex; align-items:center; gap:6px; }
.ck-add select { background:#0f1530; border:1px solid var(--ck-line,#2a2a4a); color:#fff; border-radius:6px; padding:6px 8px; font:inherit; font-size:14px; max-width:190px; }
.ck-add input { flex:1; min-width:130px; }
#cricket-inner input, .ck-modal input, .ck-modal select { background:#0f1530; border:1px solid var(--ck-line,#2a2a4a); color:#fff; border-radius:6px; padding:6px 8px; font:inherit; font-size:14px; }
.ck-add button { background:var(--ck-acc); border:0; color:#fff; border-radius:6px; padding:6px 12px; font-weight:700; cursor:pointer; }

/* Scorecard modal */
body.ck-modal-open { overflow:hidden; }
.ck-modal { position:fixed; inset:0; z-index:1000; background:rgba(5,6,18,.72); display:flex; justify-content:center; align-items:flex-start; overflow-y:auto; padding:24px 12px; font-family:'DIN Next LT Pro', sans-serif; color:#fff;
  --ck-card:#16213E; --ck-line:#2a2a4a; --ck-dim:#9a9ab8; --ck-acc:#7B4FD4; --ck-good:#3fbf7f; }
.ck-modal button { font-family:inherit; }
.ck-primary { background:var(--ck-acc); border:0; color:#fff; border-radius:8px; padding:8px 22px; font-weight:700; font-size:14px; cursor:pointer; }


/* Scorecard: the score up top in the two sides' colours, batting beside bowling. */
.sc-panel { --line:#232c52; background:#111830; border:1px solid var(--ck-line); border-radius:18px; width:100%; max-width:1060px; display:flex; flex-direction:column; max-height:calc(100vh - 48px); overflow:hidden; }
.sc-head { padding:10px 16px 12px; border-bottom:1px solid var(--line); background:
  linear-gradient(100deg, color-mix(in srgb, var(--h) 58%, transparent), transparent 48%),
  linear-gradient(260deg, color-mix(in srgb, var(--a) 58%, transparent), transparent 48%), #141b36; }
.sc-bar { display:flex; align-items:center; gap:8px; }
.sc-label { flex:1; text-align:center; font-size:13px; color:#d5d8ea; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sc-icon { background:none; border:0; color:#d5d8ea; font-size:17px; width:36px; height:36px; border-radius:10px; cursor:pointer; }
.sc-icon:hover, .sc-icon.on { color:#fff; background:rgba(0,0,0,.28); }
.sc-settings { display:flex; flex-wrap:wrap; gap:10px 16px; font-size:12px; color:#d5d8ea; padding:8px 10px; margin:4px 0 8px; background:rgba(8,11,28,.55); border-radius:10px; }
.sc-settings label { display:flex; align-items:center; gap:6px; }
.sc-settings input.num { width:52px; text-align:right; }
.sc-board { display:grid; grid-template-columns:1fr 1fr; gap:12px; padding:6px 4px 12px; }
.sc-side { display:flex; align-items:center; gap:14px; min-width:0; }
.sc-side:last-child { flex-direction:row-reverse; text-align:right; }
.sc-side > div { min-width:0; display:flex; flex-direction:column; gap:1px; }
.sc-side:not(.now) > div { opacity:.78; }
.sc-tn { font-weight:700; font-size:15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sc-ts { font-family:'AFL Modern','DIN Next LT Pro',sans-serif; font-size:40px; line-height:1; white-space:nowrap; font-variant-numeric:tabular-nums; }
.sc-ts em { font-style:normal; font-size:.6em; color:#d5d8ea; }
.sc-side small { font-size:12px; color:#d5d8ea; }
.sc-status { width:max-content; max-width:100%; box-sizing:border-box; margin:0 auto 12px; background:rgba(8,11,28,.6); border-radius:999px; padding:5px 16px; font-size:14px; font-weight:700; color:#fff; text-align:center; }
.sc-status select { font-size:13px; padding:2px 6px; }
.sc-tabs { display:flex; gap:6px; }
.sc-tabs button { flex:1; min-width:0; display:flex; align-items:center; justify-content:center; gap:8px; background:rgba(8,11,28,.5); border:1px solid transparent; border-radius:10px; color:#d5d8ea; font-weight:700; font-size:13px; height:40px; padding:0 8px; cursor:pointer; white-space:nowrap; }
.sc-tabs button b { color:#fff; font-size:15px; font-variant-numeric:tabular-nums; }
.sc-tabs button b:empty { display:none; }
.sc-tabs button:hover:not([disabled]) { border-color:rgba(255,255,255,.35); }
.sc-tabs button.on { background:#fff; color:#141b36; }
.sc-tabs button.on b { color:#141b36; }
.sc-tabs button[disabled] { opacity:.5; cursor:default; }
.sc-body { overflow-y:auto; padding:12px 16px 16px; flex:1; }
.sc-cols { display:grid; grid-template-columns:minmax(0,1.55fr) minmax(0,1fr); gap:24px; align-items:start; }
.sc-bowl { position:sticky; top:0; }
.sc-flash { margin-bottom:10px; background:#2a2150; color:#e6dcff; border-radius:10px; padding:9px 12px; font-size:13px; }
.sc-toss { display:flex; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px; font-size:13px; color:#b4b8d4; }
.sc-toss > span:first-child { margin-right:4px; }

.sc-sect { display:grid; grid-template-columns:1fr 52px 44px; gap:8px; padding:4px 10px 8px; font-size:12px; font-weight:700; color:#b4b8d4; }
.sc-sect > span:not(:first-child) { text-align:right; }
.sc-name { font-weight:700; font-size:15px; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sc-sect .sc-name { font-size:inherit; }
/* A batter: their runs as a bar in the side's colour, against the top score. */
.sc-brow { position:relative; display:grid; grid-template-columns:18px minmax(0,1fr) 52px 44px; align-items:center; gap:8px; min-height:46px; padding:4px 10px; box-sizing:border-box; border-radius:10px; margin-bottom:3px; cursor:pointer;
  background:linear-gradient(90deg, color-mix(in srgb, var(--t) 20%, transparent), color-mix(in srgb, var(--t) 46%, transparent)) no-repeat 0 0 / var(--w) 100%, #18203f; }
.sc-brow:hover { box-shadow:inset 0 0 0 1px #4a5488; }
.sc-brow:focus-visible, .sc-chip:focus-visible, .sc-tabs button:focus-visible, .sc-icon:focus-visible { outline:2px solid #fff; outline-offset:1px; }
.sc-brow.yet { min-height:34px; background:none; }
.sc-brow.yet .sc-name { color:#b4b8d4; font-weight:400; }
.sc-no { font-size:12px; color:#9a9fc2; font-variant-numeric:tabular-nums; }
.sc-who { min-width:0; display:flex; flex-direction:column; gap:1px; }
.sc-how { font-size:12.5px; color:#c3c7df; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sc-brow.in .sc-how { color:#bfe8d2; }
.sc-runs { font-size:21px; font-weight:800; text-align:right; font-variant-numeric:tabular-nums; }
.sc-runs.big, .sc-wrow.big > span:last-child input.sc-box { color:#ffd76a; }
.sc-balls { font-size:14px; color:#c3c7df; text-align:right; font-variant-numeric:tabular-nums; }

.sc-edit { border-radius:14px; padding:12px; margin:6px 0 9px; background:linear-gradient(120deg, color-mix(in srgb, var(--t) 38%, transparent), transparent 70%), #1d2750; box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--t) 60%, #7d86b8); }
.sc-etop { display:flex; align-items:flex-end; gap:10px; }
.sc-etop .sc-who { flex:1; align-self:center; }
.sc-etop .sc-name { font-size:20px; }
.sc-num { display:flex; flex-direction:column; gap:4px; font-size:12px; font-weight:700; color:#d5d8ea; text-align:center; }
.ck-modal .sc-num input { width:78px; height:52px; box-sizing:border-box; background:#0b1030; border:1px solid #4a5488; border-radius:10px; color:#fff; text-align:center; font-size:27px; font-weight:800; padding:0; font-variant-numeric:tabular-nums; }
.ck-modal .sc-num input::placeholder { color:#4a5488; }
.ck-modal .sc-num input:focus { outline:none; border-color:#fff; box-shadow:0 0 0 2px rgba(255,255,255,.22); }
.sc-chips { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:12px; font-size:13px; color:#d5d8ea; }
.sc-chips > span { margin-right:2px; }
.sc-chip { display:inline-flex; align-items:center; gap:7px; min-height:36px; padding:0 13px; border-radius:999px; border:1px solid #4a5488; background:#0f1634; color:#fff; font-weight:700; font-size:13.5px; cursor:pointer; white-space:nowrap; }
.sc-chip:hover { border-color:#fff; }
.sc-chip.safe { border-color:#3c8a66; color:#bfe8d2; }
.sc-chip.on { background:#fff; border-color:#fff; color:#141b36; }
.sc-bdet { display:flex; flex-wrap:wrap; align-items:center; gap:8px 16px; margin-top:12px; font-size:13px; color:#d5d8ea; }
.sc-bdet label { display:flex; align-items:center; gap:7px; }
.sc-edit .sc-text { margin-top:8px; }

.sc-ex { display:flex; align-items:center; gap:12px; padding:10px; }
.sc-ex > b { margin-left:auto; min-width:44px; text-align:right; font-size:17px; }
.sc-exin { display:flex; gap:6px 12px; flex-wrap:wrap; font-size:12px; color:#b4b8d4; }
.sc-exin label { display:flex; align-items:center; gap:5px; }
.ck-modal input.sc-box { background:#0f1634; border:1px solid #2c3664; border-radius:7px; color:#fff; width:100%; box-sizing:border-box; text-align:center; padding:4px 2px; font-size:15px; font-variant-numeric:tabular-nums; }
.ck-modal input.sc-box:hover { border-color:#5a6296; }
.ck-modal input.sc-box:focus { border-color:#fff; outline:none; }
.ck-modal .sc-exin input.sc-box { width:36px; }
.sc-total { display:flex; align-items:center; gap:12px; padding:12px 10px; border-top:1px solid var(--line); }
.sc-total span { display:flex; flex-direction:column; flex:1; }
.sc-total span b { font-size:15px; }
.sc-total small { font-size:12px; color:#b4b8d4; }
.sc-total > b { font-family:'AFL Modern','DIN Next LT Pro',sans-serif; font-size:30px; line-height:1; font-weight:400; }
.sc-nextinn { width:100%; margin:4px 0 6px; background:#1f7a51; border:0; color:#fff; border-radius:12px; padding:14px; font-weight:700; font-size:15px; cursor:pointer; }
.sc-nextinn:hover { background:#248c5e; }

.sc-wrow { display:grid; grid-template-columns:minmax(0,1fr) 46px 36px 44px 36px; align-items:center; gap:5px; padding:5px 0 5px 10px; border-left:3px solid var(--o); margin-bottom:3px; }
.sc-sect.sc-wrow { border-left-color:transparent; padding:4px 0 8px 10px; }
.sc-sect.sc-wrow > span:not(.sc-name) { text-align:center; }
.sc-wrow > span:last-child input.sc-box { font-weight:800; font-size:17px; }
.sc-mini { background:none; border:0; color:#9a9fc2; cursor:pointer; font-size:12px; padding:4px 5px; margin-left:2px; }
.sc-mini:hover { color:#fff; }
.ck-modal .sc-addbowl { margin-top:8px; background:none; border:1px dashed #3a4570; color:#c4b0ff; font-weight:700; font-size:13px; border-radius:10px; padding:10px; width:100%; }
.sc-warn { margin-top:10px; color:#ffb4a8; font-size:12px; line-height:1.5; }
.sc-text { background:none; border:0; color:#c4b0ff; font-weight:700; font-size:13px; cursor:pointer; padding:4px 0; margin-right:12px; }
.sc-text:hover { color:#fff; }
/* Typed totals */
.sc-totals { max-width:640px; margin:0 auto; }
.sc-trow { display:grid; grid-template-columns:minmax(0,1fr) 92px 78px 78px 74px; align-items:center; gap:8px; padding:9px 10px 9px 12px; margin-bottom:6px; border-radius:12px; background:linear-gradient(90deg, color-mix(in srgb, var(--t) 42%, transparent), transparent 75%), #18203f; }
.sc-trow.sc-thead { background:none; padding-top:0; padding-bottom:0; margin-bottom:4px; font-size:12px; font-weight:700; color:#b4b8d4; text-align:center; }
.sc-tteam { display:flex; align-items:center; gap:10px; min-width:0; }
.sc-tteam > span:last-child { min-width:0; display:flex; flex-direction:column; }
.sc-tteam b { font-size:16px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sc-tteam small { font-size:12px; color:#c3c7df; }
.ck-modal .sc-trow input { width:100%; height:48px; box-sizing:border-box; background:#0b1030; border:1px solid #4a5488; border-radius:10px; color:#fff; text-align:center; font-size:23px; font-weight:800; padding:0; font-variant-numeric:tabular-nums; }
.ck-modal .sc-trow input::placeholder { color:#7d84ab; font-weight:400; }
.ck-modal .sc-trow input:focus { outline:none; border-color:#fff; box-shadow:0 0 0 2px rgba(255,255,255,.22); }
.sc-trow .sc-text { margin:0; white-space:nowrap; }
.sc-trow .sc-text:disabled { opacity:.35; cursor:default; color:#b4b8d4; }
.sc-tchips { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
.sc-hint { font-size:13px; line-height:1.5; color:#b4b8d4; margin:12px 2px 4px; }
.sc-autobar { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:12px; font-size:13px; color:#c3c7df; }
.sc-autobar > span { flex:1 1 260px; }
.sc-mine { font-style:normal; font-size:11px; font-weight:700; color:#141b36; background:#ffd76a; border-radius:5px; padding:1px 5px; margin-left:4px; vertical-align:1px; }
.sc-foot { display:flex; align-items:center; justify-content:space-between; padding:10px 16px; border-top:1px solid var(--line); background:#111830; }
.sc-foot .ck-primary { padding:11px 30px; font-size:15px; }
@media (max-width: 800px) {
  .sc-cols { grid-template-columns:minmax(0,1fr); gap:18px; }
  .sc-bowl { position:static; }
}
@media (max-width: 600px) {
  .ck-modal { padding:0; }
  .sc-panel { max-width:none; max-height:none; height:100%; border-radius:0; border:0; }
  .sc-head { padding:6px 12px 10px; }
  .sc-body { padding:10px 12px 14px; }
  .sc-board { gap:8px; padding:4px 0 10px; }
  .sc-side { flex-direction:column; align-items:flex-start; gap:6px; }
  .sc-side:last-child { flex-direction:column; align-items:flex-end; }
  .sc-ts { font-size:32px; }
  .sc-tabs button { gap:5px; padding:0 4px; font-size:12px; }
  .sc-tabs.four button { flex-wrap:wrap; align-content:center; gap:1px 5px; height:48px; }
  .sc-tabs.four button b { flex-basis:100%; font-size:14px; }
  .sc-how { white-space:normal; }
  .sc-trow { grid-template-columns:minmax(0,1fr) 68px 50px 58px; gap:6px; padding:8px; }
  .sc-trow .sc-text { grid-column:1 / -1; text-align:left; padding:2px 0 0; }
  .sc-thead span:last-child { display:none; }
  .ck-modal .sc-trow input { font-size:20px; height:46px; }
  .sc-etop { gap:8px; }
  .sc-etop .sc-name { font-size:17px; white-space:normal; }
  .ck-modal .sc-num input { width:66px; }
  .sc-chip { min-height:40px; }
  .ck-modal input.sc-box { font-size:16px; }
}

/* Tests */
.ck-filters { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:10px; }
.ck-filters .ck-lnote { margin-top:0; font-size:12px; }
.ck-series-list { display:grid; grid-template-columns:repeat(auto-fill, minmax(380px, 1fr)); gap:10px; }
.ck-series { background:var(--ck-card); border:1px solid var(--ck-line); border-radius:14px; padding:0 14px 10px; overflow:hidden; }
.ck-series .ck-sh { --h:inherit; --a:inherit; display:flex; align-items:center; gap:10px; margin:0 -14px; padding:14px; }
.ck-sv { flex:1; min-width:0; text-align:center; }
.ck-sv b { display:block; font-size:17px; }
.ck-sv small { color:#b4b8d4; font-size:12px; }
.ck-sstate { width:max-content; max-width:100%; margin:8px auto 0; background:#173a2b; border-radius:999px; padding:3px 12px; font-size:12px; font-weight:700; color:#bfe8d2; }
.ck-tests { margin-top:8px; }
.ck-test { display:flex; align-items:center; gap:8px; padding:6px 0; border-top:1px solid #1f2747; }
.ck-tl { flex:1; min-width:0; display:flex; flex-direction:column; }
.ck-tn { font-weight:700; font-size:13px; }
.ck-td { font-size:11px; color:var(--ck-dim); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ck-tres { font-size:12px; color:#cfcfe8; text-align:right; }
.ck-wh, .ck-wrow { display:grid; grid-template-columns:22px minmax(0,1fr) 26px 26px 26px 26px 54px; gap:4px; align-items:center; font-size:13px; }
.ck-ladder.full .ck-wh, .ck-ladder.full .ck-wrow { grid-template-columns:22px minmax(0,1fr) 30px 30px 30px 30px 30px 36px 40px 60px; }
.ck-wh { color:var(--ck-dim); font-size:11px; font-weight:700; padding:4px 0 6px; border-bottom:1px solid var(--ck-line); }
.ck-wh span:nth-child(n+3), .ck-wrow span:nth-child(n+3) { text-align:right; }
.ck-wrow { padding:6px 0; border-bottom:1px solid #1f2747; }
.ck-wrow.cut { border-bottom:2px solid var(--ck-acc); }
/* The percentage as a bar behind the row, in the nation's colour. */
.ck-wrow { background:linear-gradient(90deg, color-mix(in srgb, var(--t) 30%, transparent), color-mix(in srgb, var(--t) 12%, transparent)) no-repeat 0 0 / var(--w) 100%; }
.ck-tablepage { max-width:760px; }
.ck-tablepage .ck-ladder { position:static; }
.ck-ded { margin-top:14px; }
.ck-ded-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(96px, 1fr)); gap:8px; margin-top:8px; }
.ck-ded-grid label { display:flex; align-items:center; gap:6px; }
.ck-ded-grid input { width:52px; text-align:right; }
.ck-newseries { background:var(--ck-card); border:1px solid var(--ck-acc); border-radius:12px; padding:12px; margin-bottom:12px; }
.ck-nsgrid { display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:10px; margin-top:10px; }
.ck-nsgrid label { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--ck-dim); }
.ck-nsgrid label.wide { grid-column:1 / -1; }
.ck-nsgrid label.chk { grid-column:1 / -1; flex-direction:row; align-items:center; gap:8px; color:#dcdcf0; }
.ck-nserr { color:#ff9b8a; font-size:12px; margin-top:6px; min-height:14px; }
#cricket-inner select { background:#0f1530; border:1px solid var(--ck-line); color:#fff; border-radius:6px; padding:6px 8px; font:inherit; font-size:13px; }
#cricket-inner input[type=date] { color-scheme:dark; }
.ck-final .ck-row .ck-side:last-child { flex-direction:row-reverse; text-align:right; }

@media (max-width: 900px) {
  .ck-series-list { grid-template-columns:1fr; }
  .ck-test { flex-wrap:wrap; }
  .ck-ladder.full .ck-wh, .ck-ladder.full .ck-wrow { grid-template-columns:18px minmax(0,1fr) 22px 22px 22px 22px 22px 28px 30px 48px; font-size:12px; }
}
@media (max-width: 900px) {
  #cricket-inner { padding:12px 16px; }
  .ck-tabs button { padding:6px 11px; white-space:nowrap; }
  .ck-grid { grid-template-columns:1fr; }
  .ck-ladder { position:static; }
  .ck-list, .ck-finals { grid-template-columns:1fr; }
}`;
  const st = document.createElement('style');
  st.id = 'ck-styles';
  st.textContent = css;
  document.head.appendChild(st);
}

// ============================================================
// RECORDS (records-more.js draws them)
// A season as plain data: { games, finals, champs, runner, ded, stats }. The
// current one is worked out fresh; New season puts it away under PAST.
// ============================================================
const PAST = { bbl: 'lp_cricket_past_bbl', tests: 'lp_cricket_past_tests' };
function keepSeason(comp, s) { if (s.games.length) window.MoreRecords.keep(PAST[comp], s); }

// Runs and wickets out of one scorecard, added to the season's.
function addPlayers(st, card, comp, label) {
  const sides = cardSides(card), t = cardTotals(card);
  card.inn.forEach((inn, i) => {
    if (!t[i].started) return;
    const [bat, bowl] = sides[i];
    const get = (list, p, team, blank) => list[team + p] || (list[team + p] = Object.assign({ p, t: team }, blank));
    inn.bat.forEach(b => {
      if (b.how === '') return;
      const x = get(st.bat, b.p, bat, { i: 0, no: 0, r: 0, b: 0, f: 0, h: 0 }), n = num(b.r), no = !OUT_TYPES[b.how];
      x.i++; x.r += n; x.b += num(b.b);
      if (no) x.no++;
      if (n >= 100) x.h++; else if (n >= 50) x.f++;
      if (n) st.inns.push({ p: b.p, t: bat, o: bowl, r: n, b: num(b.b), no, at: label });
    });
    bowlingFigures(inn, bowl, t[i], comp).rows.forEach(b => {
      if (!b.balls) return;
      const x = get(st.bowl, b.p, bowl, { b: 0, r: 0, w: 0 });
      x.b += b.balls; x.r += b.r; x.w += b.w;
      if (b.w) st.spells.push({ p: b.p, t: bowl, o: bat, w: b.w, r: b.r, b: b.balls, at: label });
    });
  });
}
const newStats = () => ({ bat: {}, bowl: {}, inns: [], spells: [] });
const doneStats = st => ({
  bat: Object.values(st.bat).filter(x => x.r).sort((a, b) => b.r - a.r).slice(0, 40), bowl: Object.values(st.bowl).filter(x => x.w).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 40),
  inns: st.inns.sort((a, b) => b.r - a.r || a.b - b.b).slice(0, 10), spells: st.spells.sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 10),
});
const short = m => m.replace(/^by /, '').replace(/an innings and (\d+) runs?/, 'inns & $1').replace(/ runs?$/, 'r').replace(/ (wkts?|wickets?)$/, 'w').replace('(Super Over)', 'SO');

function bblSeason() {
  const st = newStats(), games = [], finals = [], ft = finalsTeams();
  const add = (out, m, home, away, extra, label) => {
    const o = outcome(m, home, away);
    if (!o) return;
    const g = Object.assign({ home, away }, extra);
    if (o.nr) Object.assign(g, { win: 'nr', m: 'NR' });
    else {
      const c = o.card, h = c.first === home ? c.t1 : c.t2, a = c.first === home ? c.t2 : c.t1;
      const side = t => [t.runs, t.wkts, t.balls];
      Object.assign(g, { win: o.winner === home ? 'home' : 'away', hs: scoreText(h), as: scoreText(a), h: side(h), a: side(a), first: c.first === home ? 'home' : 'away', ov: c.allotted, m: short(c.margin) });
      addPlayers(st, m.card, 'bbl', label);
    }
    out.push(g);
  };
  bblGames().forEach(g => add(games, S.bbl.matches[g.id], g.home, g.away, { r: g.r }, 'R' + (g.r + 1)));
  BBL_FINALS.forEach(f => { const t = ft[f.id]; if (t && t.home && t.away) add(finals, S.bbl.finals[f.id], t.home, t.away, { label: f.name }, f.name); });
  const last = ft.champion;
  return { rounds: S.bbl.rounds.length, games, finals, champs: last ? [last] : [], runner: last ? (last === ft.F.home ? ft.F.away : ft.F.home) : null, stats: doneStats(st) };
}
function wtcSeason() {
  const st = newStats(), games = [], finals = [], ko = wtcKnockouts(), rounds = wtcRounds();
  const add = (out, g, extra, label) => {
    const res = g.home && g.away ? testResult(g.id, g.home, g.away) : null;
    if (!res) return;
    const card = testCard(g.id, g.home, g.away), t = cardTotals(card), sides = cardSides(card);
    const of = code => t.map((x, k) => (sides[k][0] === code && x.started ? x : null)).filter(Boolean);
    const h = of(g.home), a = of(g.away), text = l => l.map(scoreText).join(' & ') || '–';
    out.push(Object.assign({ home: g.home, away: g.away, win: res.winner ? (res.winner === g.home ? 'home' : 'away') : 'draw', tie: !!res.tie,
      hs: text(h), as: text(a), hi: h.map(x => [x.runs, x.wkts]), ai: a.map(x => [x.runs, x.wkts]), m: res.winner ? short(res.margin) : res.tie ? 'Tie' : 'Draw' }, extra));
    addPlayers(st, card, 'tests', label);
  };
  rounds.forEach((gs, r) => gs.forEach(g => add(games, g, { r }, 'R' + (r + 1))));
  ko.semis.forEach(g => add(finals, g, { label: 'Semi-final' }, 'Semi-final'));
  add(finals, ko.final, { label: 'Final' }, 'Final');
  const f = ko.final, res = f.home && f.away ? testResult('final', f.home, f.away) : null;
  return { rounds: rounds.length, games, finals, ded: Object.assign({}, S.tests.ded), champs: !res ? [] : res.winner ? [res.winner] : [f.home, f.away],
    runner: res && res.winner ? (res.winner === f.home ? f.away : f.home) : null, stats: doneStats(st) };
}

function records(comp) {
  if (!S) load();
  const tests = comp === 'tests', codes = tests ? WTC_CODES : BBL_CODES, T = tests ? TEST_TEAMS : BBL_TEAMS;
  const rowsTo = (s, upTo) => {
    const list = s.games.filter(g => upTo == null || g.r <= upTo);
    if (tests) return wtcRows(list.map(g => ({ home: g.home, away: g.away, res: { winner: g.win === 'draw' ? null : g[g.win], tie: g.tie } })), s.ded || {});
    return bblRows(list.map(g => {
      if (g.win === 'nr') return { home: g.home, away: g.away, o: { nr: true } };
      const t = x => ({ runs: x[0], wkts: x[1], balls: x[2], allOut: x[1] >= 10 }), other = g.first === 'home' ? 'away' : 'home';
      return { home: g.home, away: g.away, o: { winner: g[g.win], card: { first: g[g.first], second: g[other], t1: t(g[g.first[0]]), t2: t(g[other[0]]), allotted: g.ov } } };
    }));
  };
  const now = tests ? wtcSeason() : bblSeason();
  const wrap = s => Object.assign({}, s, {
    teams: codes, order: upTo => rowsTo(s, upTo).map(r => r.code),
    ladder: () => { injectStyles(); return `<div class="ck-scope rx-ck">${tests ? wtcTableHTML(rowsTo(s), true, false) : renderLadder(rowsTo(s))}</div>`; },
  });
  return {
    title: tests ? 'WTC' : 'BBL', tab: 'Cricket', cricket: true, cut: 4, pastKey: PAST[comp], finalName: 'Final', rate: tests ? 'avg' : 'sr',
    team: c => ({ name: T[c].name, abbr: c, img: n => (tests ? ttile(c, n) : tile(c, n)).replace(/ loading="lazy"/g, ''), colour: tintOf(c) }),
    now: now.games.length ? wrap(now) : null, wrap,
  };
}

// ============================================================
// PUBLIC
// ============================================================
window.Cricket = {
  render() { if (!S) load(); bind(); render(); },
  records,
  // Re-read storage (e.g. after the cloud state arrives).
  reload() { load(); if (root() && root().offsetParent) render(); },
  // Shared with the Cricket Universe (cricket-universe.js).
  data: { BBL_TEAMS, BBL_CODES, BBL_SQUADS, BBL_KEEPERS, BBL_CAPTAINS, BBL_OVERSEAS, TEST_TEAMS, TEST_SQUADS, TEST_KEEPERS, TEST_CAPTAINS },
  ui: { tile, ttile, tints, tintOf, esc, ballsToOvers, styles: injectStyles, squadList, goneHTML, dragging: () => !!(drag && drag.on) },
  // For tests.
  _debug: { get state() { return S; }, bblLadder, finalsTeams, inningsTotals, bowlingFigures, cardResult, bblGames, wtcRounds, wtcTable, wtcKnockouts, blankInnings, startTotal, fillCard, totalWarnings, cardTotals, cardSides },
};
})();
