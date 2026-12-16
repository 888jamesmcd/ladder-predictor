// Cricket predictor: one top-bar tab with a Tests | BBL switch.
//
// Self-contained on purpose: NRL, AFL, the World Cup and the Universe don't
// know it exists. index.html only gives it a panel (#cricket-content), calls
// window.Cricket.render() when the tab is opened, and hands it the save-slot
// aware storage as window.lpCloudStorage. Everything it keeps lives under one
// key, lp_cricket.
(function () {
'use strict';

// ============================================================
// BBL|16 (2026–27) DATA
// Fixtures and squads: Wikipedia's 2026–27 season page and sportstralia
// (squads as of 7 Dec 2026). Start times are AEDT.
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

// [match, date, AEDT start, home, away, venue]
const BBL_FIXTURES = [
  [1, '2026-12-12', '20:10', 'REN', 'SCO', 'Chepauk, Chennai'],
  [2, '2026-12-15', '19:15', 'HEA', 'SIX', 'The Gabba'],
  [3, '2026-12-16', '19:15', 'THU', 'STR', 'Manuka Oval'],
  [4, '2026-12-17', '19:15', 'HUR', 'HEA', 'Ninja Stadium'],
  [5, '2026-12-18', '19:15', 'STA', 'STR', 'MCG'],
  [6, '2026-12-19', '19:15', 'THU', 'SIX', 'ENGIE Stadium'],
  [7, '2026-12-20', '19:15', 'SCO', 'HUR', 'Optus Stadium'],
  [8, '2026-12-21', '19:15', 'STA', 'HEA', 'Junction Oval'],
  [9, '2026-12-22', '19:15', 'SIX', 'REN', 'SCG'],
  [10, '2026-12-23', '19:15', 'STR', 'THU', 'Adelaide Oval'],
  [11, '2026-12-24', '19:15', 'REN', 'HUR', 'Junction Oval'],
  [12, '2026-12-26', '18:05', 'SIX', 'HEA', 'SCG'],
  [13, '2026-12-26', '21:15', 'SCO', 'STA', 'Optus Stadium'],
  [14, '2026-12-27', '19:15', 'THU', 'REN', 'ENGIE Stadium'],
  [15, '2026-12-28', '19:15', 'HEA', 'STR', 'The Gabba'],
  [16, '2026-12-29', '19:15', 'HUR', 'STA', 'Ninja Stadium'],
  [17, '2026-12-30', '19:15', 'SCO', 'THU', 'Optus Stadium'],
  [18, '2026-12-31', '19:15', 'STR', 'STA', 'Adelaide Oval'],
  [19, '2027-01-01', '16:00', 'REN', 'SIX', 'MCG'],
  [20, '2027-01-01', '19:15', 'HEA', 'HUR', 'The Gabba'],
  [21, '2027-01-02', '19:15', 'THU', 'SCO', 'ENGIE Stadium'],
  [22, '2027-01-03', '19:15', 'SIX', 'STR', 'Manuka Oval'],
  [23, '2027-01-04', '18:05', 'STA', 'REN', 'MCG'],
  [24, '2027-01-04', '21:15', 'SCO', 'HEA', 'Optus Stadium'],
  [25, '2027-01-05', '19:15', 'HUR', 'THU', 'Ninja Stadium'],
  [26, '2027-01-06', '19:15', 'STR', 'REN', 'Adelaide Oval'],
  [27, '2027-01-07', '19:15', 'STA', 'SIX', 'MCG'],
  [28, '2027-01-08', '19:15', 'HEA', 'SCO', 'The Gabba'],
  [29, '2027-01-09', '19:15', 'HUR', 'STR', 'UTAS Stadium, Launceston'],
  [30, '2027-01-10', '14:10', 'SIX', 'SCO', 'SCG'],
  [31, '2027-01-10', '19:15', 'REN', 'HEA', 'Junction Oval'],
  [32, '2027-01-11', '19:15', 'THU', 'STA', 'Manuka Oval'],
  [33, '2027-01-12', '19:15', 'STR', 'HUR', 'Adelaide Oval'],
  [34, '2027-01-13', '19:15', 'SCO', 'REN', 'Optus Stadium'],
  [35, '2027-01-14', '19:15', 'STA', 'HUR', 'MCG'],
  [36, '2027-01-15', '19:15', 'SIX', 'THU', 'SCG'],
  [37, '2027-01-16', '16:00', 'STR', 'SCO', 'Adelaide Oval'],
  [38, '2027-01-16', '19:15', 'REN', 'STA', 'MCG'],
  [39, '2027-01-17', '13:40', 'HUR', 'SIX', 'Ninja Stadium'],
  [40, '2027-01-17', '19:15', 'HEA', 'THU', 'The Gabba'],
].map(([n, date, time, home, away, venue]) => ({ id: String(n), n, date, time, home, away, venue }));

const BBL_FINALS = [
  { id: 'Q', name: 'Qualifier',  date: '2027-01-19', note: '1st v 2nd · winner to the Final' },
  { id: 'K', name: 'Knockout',   date: '2027-01-20', note: '3rd v 4th · loser out' },
  { id: 'C', name: 'Challenger', date: '2027-01-23', note: 'Qualifier loser v Knockout winner' },
  { id: 'F', name: 'Final',      date: '2027-01-26', note: 'Australia Day' },
];

// Weeks for the fixture pager (BBL has no rounds).
const BBL_WEEKS = [
  { label: 'Week 1', from: '2026-12-12', to: '2026-12-18' },
  { label: 'Week 2', from: '2026-12-19', to: '2026-12-25' },
  { label: 'Week 3', from: '2026-12-26', to: '2027-01-01' },
  { label: 'Week 4', from: '2027-01-02', to: '2027-01-08' },
  { label: 'Week 5', from: '2027-01-09', to: '2027-01-15' },
  { label: 'Week 6', from: '2027-01-16', to: '2027-01-17' },
];

// ============================================================
// STATE
// ============================================================
const KEY = 'lp_cricket';
let S = null;

function blankState() {
  return {
    view: { sport: 'bbl', tab: 'fixtures', week: null, squad: 'STR', ttab: 'series', tfilter: 'upcoming', tteam: '' },
    bbl: { matches: {}, finals: {}, sheets: {} },
    tests: { matches: {}, custom: [], ded: {}, sheets: {} },
  };
}
function store() { return window.lpCloudStorage || null; }
function load() {
  S = blankState();
  try {
    const raw = store() && store().getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      S.view = Object.assign(S.view, saved.view || {});
      S.bbl = Object.assign(S.bbl, saved.bbl || {});
      S.tests = Object.assign(S.tests, saved.tests || {});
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
function startDate(fx) { return new Date(fx.date + 'T' + (fx.time || '19:15') + ':00+11:00'); }
function fmtDay(fx) {
  const d = startDate(fx);
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
function fmtTime(fx) {
  if (!fx.time) return 'TBC';
  return startDate(fx).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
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
  let i = 0, guard = 0;
  while (remBalls > 0 && auto.length && guard < 5000) {
    const r = auto[i % auto.length];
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
    auto.forEach(r => { r.r = Math.floor(remRuns * r.balls / autoBalls); given += r.r; });
    // Hand the rounding leftovers to the bowlers who bowled most.
    const order = auto.slice().sort((a, b) => b.balls - a.balls);
    let k = 0;
    while (given < remRuns) { order[k % order.length].r++; given++; k++; }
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
function bblLadder() {
  const rows = {};
  BBL_CODES.forEach(c => { rows[c] = { code: c, p: 0, w: 0, l: 0, nr: 0, pts: 0, rf: 0, bf: 0, ra: 0, bb: 0 }; });
  BBL_FIXTURES.forEach(fx => {
    const o = outcome(S.bbl.matches[fx.id], fx.home, fx.away);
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
// TESTS: WORLD TEST CHAMPIONSHIP 2025–27
// Series and results to 1 Dec 2026 from Wikipedia's 2025–27 WTC page.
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
// Over-rate points already taken off.
const WTC_DED = { ENG: 14, WI: 2, SL: 15, PAK: 24 };
const WTC_FINAL = { venue: 'The Oval, London', when: 'June 2027' };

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

// [host, visitor, trophy, [[date, venue, result, margin], ...]]
// result: H host won, A visitor won, D draw, T tie, null still to play.
// A date ending in '?' is only known to the month.
const WTC_SERIES_RAW = [
  ['SL', 'BAN', '', [['2025-06-17', 'Galle', 'D'], ['2025-06-25', 'SSC, Colombo', 'H', 'inns & 78 runs']]],
  ['ENG', 'IND', 'Anderson–Tendulkar Trophy', [['2025-06-20', 'Headingley', 'H', '5 wkts'], ['2025-07-02', 'Edgbaston', 'A', '336 runs'], ['2025-07-10', "Lord's", 'H', '22 runs'], ['2025-07-23', 'Old Trafford', 'D'], ['2025-07-31', 'The Oval', 'A', '6 runs']]],
  ['WI', 'AUS', 'Frank Worrell Trophy', [['2025-06-25', 'Bridgetown', 'A', '159 runs'], ['2025-07-03', "St George's, Grenada", 'A', '133 runs'], ['2025-07-12', 'Sabina Park, Kingston', 'A', '176 runs']]],
  ['IND', 'WI', '', [['2025-10-02', 'Ahmedabad', 'H', 'inns & 140 runs'], ['2025-10-10', 'Delhi', 'H', '7 wkts']]],
  ['PAK', 'SA', '', [['2025-10-12', 'Lahore', 'H', '93 runs'], ['2025-10-20', 'Rawalpindi', 'A', '8 wkts']]],
  ['IND', 'SA', 'Freedom Trophy', [['2025-11-14', 'Eden Gardens, Kolkata', 'A', '30 runs'], ['2025-11-22', 'Guwahati', 'A', '408 runs']]],
  ['AUS', 'ENG', 'The Ashes', [['2025-11-21', 'Perth Stadium', 'H', '8 wkts'], ['2025-12-04', 'The Gabba', 'H', '8 wkts'], ['2025-12-17', 'Adelaide Oval', 'H', '82 runs'], ['2025-12-26', 'MCG', 'A', '4 wkts'], ['2026-01-04', 'SCG', 'H', '5 wkts']]],
  ['NZ', 'WI', '', [['2025-12-02', 'Hagley Oval, Christchurch', 'D'], ['2025-12-10', 'Basin Reserve, Wellington', 'H', '9 wkts'], ['2025-12-18', 'Bay Oval, Mount Maunganui', 'H', '323 runs']]],
  ['BAN', 'PAK', '', [['2026-05-08', 'Mirpur, Dhaka', 'H', '104 runs'], ['2026-05-16', 'Sylhet', 'H', '78 runs']]],
  ['ENG', 'NZ', 'Crowe–Thorpe Trophy', [['2026-06-04', "Lord's", 'H', '115 runs'], ['2026-06-17', 'The Oval', 'A', '253 runs'], ['2026-06-25', 'Trent Bridge', 'A', '160 runs']]],
  ['WI', 'SL', 'Sobers–Tissera Trophy', [['2026-06-25', 'North Sound, Antigua', 'H', 'inns & 217 runs'], ['2026-07-03', 'North Sound, Antigua', 'D']]],
  ['WI', 'PAK', '', [['2026-07-25', 'San Fernando', 'H', '90 runs'], ['2026-08-02', "Queen's Park Oval", 'A', '8 wkts']]],
  ['AUS', 'BAN', '', [['2026-08-13', 'Marrara Oval, Darwin', 'A', '9 wkts'], ['2026-08-22', 'Mackay', 'H', 'inns & 51 runs']]],
  ['SL', 'IND', '', [['2026-08-15', 'Galle', 'A', '165 runs'], ['2026-08-23', 'SSC, Colombo', 'D']]],
  ['ENG', 'PAK', '', [['2026-08-19', 'Headingley', 'H', 'inns & 103 runs'], ['2026-08-27', "Lord's", 'H', '194 runs'], ['2026-09-09', 'Edgbaston', 'H', '8 wkts']]],
  ['SA', 'AUS', '', [['2026-10-09', 'Kingsmead, Durban', 'A', '214 runs'], ['2026-10-18', "St George's Park, Gqeberha", 'H', 'inns & 31 runs'], ['2026-10-27', 'Newlands, Cape Town', 'H', '176 runs']]],
  ['BAN', 'WI', '', [['2026-10-28', 'Mirpur, Dhaka', 'A', '8 wkts'], ['2026-11-05', 'Sylhet', 'D']]],
  ['PAK', 'SL', '', [['2026-11-09', 'Rawalpindi', 'D'], ['2026-11-17', 'Rawalpindi', 'H', '8 wkts']]],
  ['SA', 'BAN', '', [['2026-11-15', 'Wanderers, Johannesburg', 'H', '9 wkts'], ['2026-11-23', 'Centurion', 'H', 'inns & 219 runs']]],
  ['NZ', 'IND', '', [['2026-11-19', 'Basin Reserve, Wellington', 'D'], ['2026-11-27', 'Hagley Oval, Christchurch', 'D']]],
  ['AUS', 'NZ', 'Trans-Tasman Trophy', [['2026-12-09', 'Perth Stadium', null], ['2026-12-17', 'Adelaide Oval', null], ['2026-12-26', 'MCG', null], ['2027-01-04', 'SCG', null]]],
  ['SA', 'ENG', "Basil D'Oliveira Trophy", [['2026-12-17', 'Wanderers, Johannesburg', null], ['2026-12-26', 'Centurion', null], ['2027-01-03', 'Newlands, Cape Town', null]]],
  ['IND', 'AUS', 'Border–Gavaskar Trophy', [['2027-01-21', 'Nagpur', null], ['2027-01-29', 'Chennai', null], ['2027-02-11', 'Guwahati', null], ['2027-02-19', 'Ranchi', null], ['2027-02-27', 'Ahmedabad', null]]],
  ['NZ', 'SL', '', [['2027-02-04', 'Bay Oval, Mount Maunganui', null], ['2027-02-12', 'Seddon Park, Hamilton', null]]],
  ['BAN', 'ENG', '', [['2027-02-14', 'Mirpur, Dhaka', null], ['2027-02-22', 'Sylhet', null]]],
  ['SL', 'SA', '', [['2027-02?', '', null], ['2027-03?', '', null]]],
  ['PAK', 'NZ', '', [['2027-03?', '', null], ['2027-03?', '', null]]],
];
const WTC_SERIES = WTC_SERIES_RAW.map(([home, away, trophy, tests], i) => ({
  id: 's' + i, home, away, trophy, wtc: true, custom: false,
  tests: tests.map(([date, venue, res, margin], k) => ({ id: 's' + i + '-' + k, date, venue, res: res || null, margin: margin || '' })),
}));

function allSeries() {
  const custom = (S.tests.custom || []).map(c => ({
    id: c.id, home: c.home, away: c.away, trophy: c.name || '', wtc: !!c.wtc && TEST_TEAMS[c.home].wtc && TEST_TEAMS[c.away].wtc, custom: true,
    tests: c.dates.map((date, k) => ({ id: c.id + '-' + k, date, venue: '', res: null, margin: '' })),
  }));
  return WTC_SERIES.concat(custom).sort((a, b) => a.tests[0].date.localeCompare(b.tests[0].date));
}
// A Test's result: the real one if it's been played, otherwise whatever
// your scorecard for it says.
function testCard(id, home, away) {
  const m = (S.tests.matches || {})[id];
  return m && m.card && m.card.teams.join() === [home, away].join() ? m.card : null;
}
function testResult(t, home, away) {
  if (t.res) return { r: t.res, real: true };
  const card = testCard(t.id, home, away);
  const res = card && testCardResult(card);
  if (!res) return null;
  const r = res.winner === home ? 'H' : res.winner === away ? 'A' : res.tie ? 'T' : 'D';
  return { r, real: false, card, res };
}
function seriesScore(s) {
  let h = 0, a = 0, done = 0;
  s.tests.forEach(t => { const r = testResult(t, s.home, s.away); if (!r) return; done++; if (r.r === 'H') h++; if (r.r === 'A') a++; });
  return { h, a, done, complete: done === s.tests.length };
}
function wtcTable() {
  const rows = {};
  WTC_CODES.forEach(c => { rows[c] = { code: c, p: 0, w: 0, l: 0, d: 0, t: 0, ded: (WTC_DED[c] || 0) + num(S.tests.ded[c]), sw: 0 }; });
  allSeries().filter(s => s.wtc).forEach(s => {
    s.tests.forEach(t => {
      const r = testResult(t, s.home, s.away);
      if (!r) return;
      const h = rows[s.home], a = rows[s.away];
      h.p++; a.p++;
      if (r.r === 'H') { h.w++; a.l++; }
      else if (r.r === 'A') { a.w++; h.l++; }
      else if (r.r === 'D') { h.d++; a.d++; }
      else if (r.r === 'T') { h.t++; a.t++; }
    });
    const sc = seriesScore(s);
    if (sc.complete && sc.h !== sc.a) rows[sc.h > sc.a ? s.home : s.away].sw++;
  });
  const list = Object.values(rows);
  list.forEach(r => {
    r.con = r.p * 12;
    r.pts = r.w * 12 + r.t * 6 + r.d * 4 - r.ded;
    r.pct = r.con ? r.pts * 100 / r.con : 0;
  });
  list.sort((a, b) => b.pct - a.pct || b.sw - a.sw || TEST_TEAMS[a.code].name.localeCompare(TEST_TEAMS[b.code].name));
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
  if (/\?$/.test(d)) {
    const [y, m] = d.slice(0, 7).split('-');
    return new Date(+y, +m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) + ' (TBC)';
  }
  return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function renderTests() {
  const tab = S.view.ttab;
  const tabs = [['series', 'Series'], ['table', 'Table'], ['final', 'Final'], ['squads', 'Squads']]
    .map(([v, l]) => `<button data-act="t-tab" data-v="${v}" class="${tab === v ? 'on' : ''}">${l}</button>`).join('');
  let body;
  if (tab === 'table') body = `<div class="ck-tablepage">${renderWTCTable(true)}</div>`;
  else if (tab === 'final') body = renderWTCFinal();
  else if (tab === 'squads') body = renderSquads('tests');
  else body = renderSeriesList();
  return `
    <div class="ck-subhead">
      <span class="ck-season">World Test Championship · 2025–27</span>
      <div class="ck-tabs">${tabs}</div>
      <button class="ck-ghost" data-act="t-reset">Reset</button>
    </div>
    ${body}`;
}

function renderSeriesList() {
  const f = S.view.tfilter, team = S.view.tteam;
  let list = allSeries();
  if (team) list = list.filter(s => s.home === team || s.away === team);
  if (f === 'upcoming') list = list.filter(s => s.tests.some(t => !t.res));
  if (f === 'completed') list = list.filter(s => !s.custom && s.tests.every(t => t.res));
  const filters = [['upcoming', 'To play'], ['completed', 'Played'], ['all', 'All']]
    .map(([v, l]) => `<button data-act="t-filter" data-v="${v}" class="${f === v ? 'on' : ''}">${l}</button>`).join('');
  const teamSel = `<select data-tfield="team" aria-label="Team"><option value="">All teams</option>${Object.keys(TEST_TEAMS).map(c => `<option value="${c}"${c === team ? ' selected' : ''}>${TEST_TEAMS[c].flag} ${TEST_TEAMS[c].name}</option>`).join('')}</select>`;
  return `<div class="ck-grid">
    <div>
      <div class="ck-filters"><div class="ck-tabs">${filters}</div>${teamSel}
        <button class="ck-ghost" data-act="t-new">+ New series</button></div>
      ${S.view.tnew ? renderNewSeries() : ''}
      <div class="ck-series-list">${list.length ? list.map(seriesCard).join('') : '<div class="ck-lnote">No series here.</div>'}</div>
    </div>
    <div>${renderWTCTable(false)}</div>
  </div>`;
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
    const r = testResult(t, s.home, s.away);
    const label = `<span class="ck-tn">${ORD[k] || (k + 1) + 'th'} Test</span><span class="ck-td">${fmtTestDate(t.date)}${t.venue ? ' · ' + esc(t.venue) : ''}</span>`;
    if (t.res) {
      const txt = t.res === 'D' ? 'Drawn' : t.res === 'T' ? 'Tied' : `${(t.res === 'H' ? H : A).name} won${t.margin ? ' by ' + esc(t.margin) : ''}`;
      return `<div class="ck-test real"><div class="ck-tl">${label}</div><div class="ck-tres">${txt}</div></div>`;
    }
    const card = testCard(t.id, s.home, s.away);
    let right = '<span class="ck-tgo">Start scorecard ›</span>';
    if (card) {
      const tt = cardTotals(card), sides = cardSides(card);
      const line = code => {
        const parts = sides.map((sd, k) => sd[0] === code && tt[k].started ? scoreText(tt[k]) : null).filter(Boolean);
        return parts.length ? `<span class="ck-tline">${ttile(code, 18)}${parts.join(' & ')}</span>` : '';
      };
      const res = r ? (r.res.winner ? `${TEST_TEAMS[r.res.winner].name} won ${r.res.margin}` : r.res.margin) : 'In progress ›';
      right = `<span class="ck-tsum">${line(s.home) + line(s.away)}</span><span class="ck-tres${r ? ' mine' : ''}">${esc(res)}</span>`;
    }
    return `<div class="ck-test go" data-act="t-card" data-id="${t.id}" role="button" tabindex="0" aria-label="Open the scorecard"><div class="ck-tl">${label}</div>
      <div class="ck-tright">${right}</div></div>`;
  }).join('');
  return `<div class="ck-series${s.custom ? ' custom' : ''}" style="${tints(s.home, s.away)}">
    <div class="ck-sh">
      ${ttile(s.home, 48)}<span class="ck-sv"><b>${H.name} v ${A.name}</b>
      <small>${s.trophy ? esc(s.trophy) + ' · ' : ''}${s.tests.length}-Test series${s.custom ? ` · Custom${s.wtc ? ' · counts for WTC' : ''}` : ''}</small></span>${ttile(s.away, 48)}
    </div>
    ${state ? `<div class="ck-sstate">${state}</div>` : ''}
    <div class="ck-tests">${tests}</div>
    ${s.custom ? `<div class="ck-foot"><span></span><button class="ck-link" data-act="t-del" data-v="${s.id}">Delete series</button></div>` : ''}
  </div>`;
}

function renderWTCTable(full) {
  const tab = wtcTable();
  const rows = tab.map((r, i) => `
    <div class="ck-wrow${i === 1 ? ' cut' : ''}" style="--t:${tintOf(r.code)};--w:${Math.max(0, Math.min(100, r.pct)).toFixed(1)}%">
      <span>${i + 1}</span>
      <span class="ck-lteam">${ttile(r.code, 28)}<span>${TEST_TEAMS[r.code].name}</span></span>
      <span>${r.p}</span><span>${r.w}</span><span>${r.l}</span><span>${r.d}</span>
      ${full ? `<span>${r.t}</span><span>${r.ded || ''}</span><span>${r.pts}</span>` : ''}
      <span class="ck-pts">${r.pct.toFixed(2)}</span>
    </div>`).join('');
  const ded = full ? `<div class="ck-ded">
      <div class="ck-xi-h">Predict over-rate deductions</div>
      <div class="ck-ded-grid">${WTC_CODES.map(c => `<label>${ttile(c, 22)}<input data-tfield="ded" data-v="${c}" value="${esc(S.tests.ded[c] || '')}" inputmode="numeric" placeholder="0"></label>`).join('')}</div>
      <div class="ck-lnote">On top of points already taken off: ${Object.entries(WTC_DED).map(([c, n]) => `${c} ${n}`).join(', ')}.</div>
    </div>` : '';
  return `<div class="ck-ladder${full ? ' full' : ''}">
    <div class="ck-wh"><span>#</span><span>Team</span><span>P</span><span>W</span><span>L</span><span>D</span>${full ? '<span>T</span><span>Ded</span><span>Pts</span>' : ''}<span>PCT</span></div>
    ${rows}
    <div class="ck-lnote">Top two play the final. Win 12, tie 6, draw 4; ranked by percentage of points won.</div>
    ${ded}
  </div>`;
}

function renderWTCFinal() {
  const tab = wtcTable();
  const a = tab[0].code, b = tab[1].code;
  const allDone = allSeries().filter(s => s.wtc).every(s => s.tests.every(t => testResult(t, s.home, s.away)));
  const card = testCard('final', a, b);
  const res = card ? testCardResult(card) : null;
  let champ = '';
  if (res && res.winner) champ = `<div class="ck-champ">${ttile(res.winner, 56)}<div><small>World Test Champions 2025–27</small><b>${TEST_TEAMS[res.winner].name}</b></div></div>`;
  else if (res) champ = `<div class="ck-champ">${ttile(a, 48)}${ttile(b, 48)}<div><small>Joint World Test Champions</small><b>${TEST_TEAMS[a].name} &amp; ${TEST_TEAMS[b].name}</b></div></div>`;
  const tt = card ? cardTotals(card) : null, sides = card ? cardSides(card) : null;
  const side = code => {
    const parts = card ? sides.map((sd, k) => sd[0] === code && tt[k].started ? scoreText(tt[k]) : null).filter(Boolean) : [];
    const won = res && res.winner === code, lost = res && res.winner && res.winner !== code;
    return `<div class="ck-mteam${won ? ' won' : ''}${lost ? ' lost' : ''}">${ttile(code, 44)}<span class="ck-mname">${TEST_TEAMS[code].name}</span>${parts.length ? `<span class="ck-mscore">${parts.join(' & ')}</span>` : ''}</div>`;
  };
  return `<div class="ck-grid">
    <div>
      ${champ}
      <div class="ck-card ck-final go" style="${tints(a, b)}" data-act="t-card" data-id="final" role="button" tabindex="0" aria-label="Open the scorecard">
        <div class="ck-meta"><b>WTC Final</b> · ${WTC_FINAL.venue} · ${WTC_FINAL.when}</div>
        ${side(a)}${side(b)}
        <div class="ck-foot"><span class="ck-status${res ? '' : ' todo'}">${res ? esc(res.winner ? `${TEST_TEAMS[res.winner].name} won ${res.margin}` : res.margin) : ''}</span>
          <span class="ck-link">${card ? 'Open scorecard ›' : 'Start scorecard ›'}</span></div>
      </div>
      <div class="ck-lnote">${allDone ? 'Every WTC Test has a result, so these are your finalists.' : 'Finalists are the top two as the table stands. Fill in the rest of the Tests to lock them in.'}
        A drawn or tied final means joint champions.</div>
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
      <label class="chk"><input type="checkbox" data-new="wtc" checked> Counts for the WTC (both teams must be WTC nations)</label>
    </div>
    <div class="ck-nserr" id="ck-nserr"></div>
    <div class="ck-mfoot"><button class="ck-ghost" data-act="t-new-cancel">Cancel</button><button class="ck-primary" data-act="t-create">Create series</button></div>
  </div>`;
}

function createSeries() {
  const el = root();
  const v = n => { const x = el.querySelector(`[data-new="${n}"]`); return x.type === 'checkbox' ? x.checked : x.value; };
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
  S.tests.custom = (S.tests.custom || []).concat([{ id: 'c' + Date.now().toString(36), home, away, name: v('name').trim(), wtc: v('wtc'), dates }]);
  S.view.tnew = false;
  S.view.tfilter = 'upcoming';
  save(); render();
}

function testsClick(act, b) {
  const v = b.dataset.v;
  switch (act) {
    case 't-tab': S.view.ttab = v; break;
    case 't-filter': S.view.tfilter = v; break;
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
      if (!confirm('Clear every Test scorecard and deduction? Your custom series and squads stay.')) return;
      S.tests.matches = {}; S.tests.ded = {};
      break;
    default: return;
  }
  save(); render();
}

function testsChange(t) {
  const f = t.dataset.tfield;
  if (f === 'team') S.view.tteam = t.value;
  else if (f === 'ded') {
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
      <span class="ck-season">BBL|16 · 2026–27</span>
      <div class="ck-tabs">${tabs}</div>
      <button class="ck-ghost" data-act="reset">Reset</button>
    </div>
    ${body}`;
}

// ============================================================
// RENDER: FIXTURES + LADDER
// ============================================================
function defaultWeek() {
  const today = new Date().toISOString().slice(0, 10);
  const i = BBL_WEEKS.findIndex(w => w.to >= today);
  return i < 0 ? BBL_WEEKS.length - 1 : i;
}

function renderFixtures() {
  if (S.view.week == null || !BBL_WEEKS[S.view.week]) S.view.week = defaultWeek();
  const wk = BBL_WEEKS[S.view.week];
  const weekBtns = BBL_WEEKS.map((w, i) => {
    const done = BBL_FIXTURES.filter(fx => fx.date >= w.from && fx.date <= w.to)
      .every(fx => outcome(S.bbl.matches[fx.id], fx.home, fx.away));
    return `<button data-act="week" data-v="${i}" class="${i === S.view.week ? 'on' : ''}${done ? ' done' : ''}">${i + 1}</button>`;
  }).join('');
  const games = BBL_FIXTURES.filter(fx => fx.date >= wk.from && fx.date <= wk.to);
  return `
    <div class="ck-grid">
      <div>
        <div class="ck-weeks"><span>Week</span>${weekBtns}</div>
        <div class="ck-list">${games.map(fx => matchCard(fx, S.bbl.matches[fx.id], fx.home, fx.away, 'm')).join('')}</div>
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
  const meta = label
    ? `<b>${label}</b> · ${fmtDay(fx)}`
    : `<b>Match ${fx.n}</b> · ${fmtDay(fx)} · ${fmtTime(fx)} · ${esc(fx.venue)}`;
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

function renderLadder() {
  const lad = bblLadder();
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
    return `<div>${matchCard({ id: f.id, n: f.id, date: f.date, venue: '' }, S.bbl.finals[f.id], t.home, t.away, 'f', f.name)}
      <div class="ck-fnote">${f.note}</div></div>`;
  }).join('');
  const champ = ft.champion
    ? `<div class="ck-champ">${tile(ft.champion, 56)}<div><small>BBL|16 champions</small><b>${BBL_TEAMS[ft.champion].name}</b></div></div>`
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
    if (id === 'final') { const tab = wtcTable(); return [tab[0].code, tab[1].code]; }
    const s = allSeries().find(x => x.tests.some(t => t.id === id));
    return s ? [s.home, s.away] : [null, null];
  }
  const fx = BBL_FIXTURES.find(f => f.id === id);
  return [fx.home, fx.away];
}
function savedCard(kind, id, home, away) {
  const m = matchStore(kind)[id];
  return m && m.card && m.card.teams.join() === [home, away].join() ? m.card : null;
}

function matchLabel(kind, id) {
  if (kind === 'm') return `Match ${id} · BBL|16`;
  if (kind === 'f') { const f = BBL_FINALS.find(x => x.id === id); return `${f ? f.name : 'Final'} · BBL|16`; }
  if (id === 'final') return 'WTC Final';
  const s = allSeries().find(x => x.tests.some(t => t.id === id));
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
  ed = { comp, kind, id, home, away, card, inn, label: matchLabel(kind, id), dirty: false, advanced: {}, flash: '', open: null, focusFid: null, settings: false };
  if (!t[inn].started) openBatter(0);
  drawModal();
}

// Open batter k's editor and put the cursor in their runs.
function openBatter(k) {
  ed.focusFid = `b${ed.inn}-${k}-r`;
}

function drawModal() {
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
  }
  // Redraw on every keystroke, keeping the cursor where it was.
  const a = document.activeElement;
  const fid = a && a.dataset ? a.dataset.fid : null;
  const sel = fid && a.setSelectionRange ? [a.selectionStart, a.selectionEnd] : null;
  const panel = wrap.querySelector('.sc-body');
  const scroll = panel ? panel.scrollTop : 0;
  wrap.innerHTML = modalHTML();
  document.body.classList.add('ck-modal-open');
  const body = wrap.querySelector('.sc-body');
  if (body) body.scrollTop = scroll;
  if (ed.focusFid) {
    const n = wrap.querySelector(`[data-fid="${ed.focusFid}"]`);
    ed.focusFid = null;
    if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest' }); if (n.select) n.select(); }
    return;
  }
  if (fid) {
    const n = wrap.querySelector(`[data-fid="${fid}"]`);
    if (n) { n.focus({ preventScroll: true }); if (sel && n.setSelectionRange) { try { n.setSelectionRange(sel[0], sel[1]); } catch (e) {} } }
  }
}

// Enter moves runs -> balls -> next batter.
function onModalKey(e) {
  if (e.key !== 'Enter' || !ed) return;
  const fid = e.target.dataset && e.target.dataset.fid;
  const m = fid && fid.match(/^b(\d)-(\d+)-(r|b)$/);
  if (!m) return;
  e.preventDefault();
  if (m[3] === 'r') { ed.focusFid = `b${m[1]}-${m[2]}-b`; drawModal(); return; }
  if (maybeAdvance()) { drawModal(); return; }
  if (+m[2] < edInn().bat.length - 1) openBatter(+m[2] + 1);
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
  const i = ed.inn;
  const [batSide, bowlSide] = sides[i];
  const inn = card.inn[i];
  const tot = t[i];
  const fig = bowlingFigures(inn, bowlSide, tot, comp);
  const batSquad = squadOf(batSide, comp), bowlSquad = squadOf(bowlSide, comp);
  const short = c => teamShort(comp, c);
  const opt = (list, v, blank) => (blank != null ? `<option value="">${blank}</option>` : '') +
    list.map(p => `<option value="${esc(p)}"${p === v ? ' selected' : ''}>${esc(p)}</option>`).join('');
  const runsOf = (side, upto) => t.reduce((s, tt, k) => s + (k < upto && sides[k][0] === side ? tt.runs : 0), 0);

  // --- Score header: one line per team, like a match centre.
  const lastInn = side => { let k = -1; sides.forEach((sd, j) => { if (sd[0] === side && t[j].started) k = j; }); return k; };
  const teamLine = code => {
    const parts = sides.map((sd, k) => sd[0] === code && t[k].started ? scoreText(t[k]) : null).filter(Boolean);
    const k = lastInn(code);
    const ov = k >= 0 ? `(${ballsToOvers(t[k].balls)}${tests ? '' : '/' + (card.overs || 20)} ov)` : '';
    return `<div class="sc-team${sides[i][0] === code ? ' now' : ''}">${teamTile(comp, code, 30)}<span class="sc-tn">${short(code)}</span>
      <span class="sc-ts">${parts.length ? parts.join(' & ') : '<span class="dim">Yet to bat</span>'}<small>${ov}</small></span></div>`;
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
      <label>This innings' overs, if different <input data-f="ov" data-fid="ov${i}" value="${esc(inn.ov)}" placeholder="${ballsToOvers(tot.balls)}" inputmode="decimal" class="num"></label>
      ${tests ? `<label class="chk"><input type="checkbox" data-f="dec" data-fid="dec${i}" ${inn.dec ? 'checked' : ''}> ${esc(short(batSide))} declared</label>` : ''}
    </div>` : '';

  const tabs = sides.map(([b], k) => {
    const locked = k > 0 && !t[k - 1].started && !t[k].started;
    return `<button data-act="inn" data-v="${k}" class="${k === i ? 'on' : ''}" ${locked ? 'disabled' : ''}>${short(b)}${tests ? ' ' + innLabel(card, k, sides).replace(' inns', '') : ''}</button>`;
  }).join('');

  // --- Batting, laid out like a scorecard: name | how out | R | B.
  // Click a number or the dismissal and a box appears to change it.
  const outOpts = bowlerList(inn, bowlSide, comp);
  const batRows = inn.bat.map((r, k) => {
    const notOut = r.how === 'no' || r.how === 'rh';
    const cur = r.how === 'ro' ? 'ro' : BOWLER_CREDIT.has(r.how) ? r.bw : r.how === '' ? '' : 'no';
    const opts = (r.how === '' ? `<option value="" selected hidden>yet to bat</option>` : '') +
      `<option value="no"${cur === 'no' ? ' selected' : ''}>not out</option>` +
      outOpts.map(p => `<option value="${esc(p)}"${cur === p ? ' selected' : ''}>b: ${esc(p)}</option>`).join('') +
      `<option value="ro"${cur === 'ro' ? ' selected' : ''}>run out</option>`;
    // Once out, the app's pick of how (caught, bowled, lbw...) and the
    // fielder can be changed: the pencil opens a line under the batter.
    const out = BOWLER_CREDIT.has(r.how) || r.how === 'ro';
    const editing = out && ed.howEdit === `${i}-${k}`;
    const kind = r.how === 'c' && r.f && r.f === r.bw ? 'cb' : r.how;
    const fielders = xiOf(bowlSide, comp);
    const det = !editing ? '' : `<div class="sc-bdet">
      ${r.how === 'ro' ? '' : `<label>How <select class="sc-box" data-f="howkind" data-k="${k}" data-fid="b${i}-${k}-hk">${
        [['c', 'caught'], ['cb', 'caught & bowled'], ['b', 'bowled'], ['lbw', 'lbw'], ['st', 'stumped'], ['hw', 'hit wicket']]
          .map(([v, l]) => `<option value="${v}"${kind === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`}
      ${kind === 'c' || kind === 'st' || kind === 'ro' ? `<label>${kind === 'ro' ? 'Fielder' : kind === 'st' ? 'Keeper' : 'Caught by'} <select class="sc-box" data-f="fielder" data-k="${k}" data-fid="b${i}-${k}-fd">${
        (kind === 'ro' ? '<option value="">—</option>' : '') +
        fielders.map(p => `<option value="${esc(p)}"${r.f === p ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>` : ''}
      <button class="sc-text" data-act="how-done">Done</button>
    </div>`;
    return `<div class="sc-brow${r.how === '' ? ' yet' : ''}">
      <span class="sc-name">${esc(r.p || '—')}${out && !editing ? `<button class="sc-mini" data-act="how-edit" data-v="${i}-${k}" title="Change how out">✎</button>` : ''}</span>
      <label class="sc-how sc-box"><span>${esc(dismissal(r))}</span><select data-f="out" data-k="${k}" data-fid="b${i}-${k}-o" aria-label="How ${esc(r.p)} got out">${opts}</select></label>
      <span class="sc-runs"><input class="sc-box" data-f="bat" data-k="${k}" data-x="r" data-fid="b${i}-${k}-r" value="${esc(r.r)}" inputmode="numeric" enterkeyhint="next" aria-label="Runs">${notOut && r.r !== '' ? '<i>*</i>' : ''}</span>
      <span class="sc-balls"><input class="sc-box" data-f="bat" data-k="${k}" data-x="b" data-fid="b${i}-${k}-b" value="${esc(r.b)}" inputmode="numeric" enterkeyhint="next" aria-label="Balls"></span>
    </div>${det}`;
  }).join('');

  const ex = tot.ex;
  const exIn = (x, l) => `<label>${l}<input class="sc-box" data-f="ex" data-x="${x}" data-fid="e${i}-${x}" value="${esc(inn.ex[x])}" inputmode="numeric" placeholder="0"></label>`;
  const extrasRow = `<div class="sc-brow sc-ex">
    <span class="sc-name">Extras</span>
    <span class="sc-how sc-exin">${exIn('w', 'w')}${exIn('nb', 'nb')}${exIn('b', 'b')}${exIn('lb', 'lb')}</span>
    <span class="sc-runs"><b>${tot.extras}</b></span><span class="sc-balls"></span>
  </div>`;
  const rr = tot.balls ? (tot.runs * 6 / tot.balls).toFixed(2) : '0.00';
  const totalRow = `<div class="sc-total"><span><b>Total</b><small>${ballsToOvers(tot.balls)} ov · RR ${rr}</small></span><b>${scoreText(tot) === '–' ? '0/0' : scoreText(tot)}</b></div>`;

  // --- Bowling: O M R W, click a number to change it.
  const bowlRows = fig.rows.map(r => {
    const m = inn.bm[r.p];
    const cell = (x, v) => `<span><input class="sc-box" data-f="bowl" data-p="${esc(r.p)}" data-x="${x}" data-fid="w${i}-${esc(r.p)}-${x}" value="${esc(v)}" inputmode="decimal"></span>`;
    return `<div class="sc-wrow">
      <span class="sc-name">${esc(r.p)}${r.manual ? ` <button class="sc-mini" data-act="bowl-auto" data-p="${esc(r.p)}" title="Back to automatic">↺</button>` : ''}<button class="sc-mini x" data-act="bowl-remove" data-p="${esc(r.p)}" title="Remove bowler">✕</button></span>
      ${cell('o', m ? m.o : ballsToOvers(r.balls))}${cell('m', m ? m.m : r.m)}${cell('r', m ? m.r : r.r)}${cell('w', m ? m.w : r.w)}
    </div>`;
  }).join('');
  const notBowling = bowlSquad.filter(p => !fig.rows.some(r => r.p === p));

  // This innings is over: offer the next one.
  const done = inningsDone(card, i, t);
  let next = '';
  if (done && i < card.inn.length - 1 && !(tests && testCardResult(card) && testCardResult(card).winner)) {
    next = `<button class="sc-nextinn" data-act="inn-next">${short(sides[i + 1][0])} to bat${tests ? ` · ${innLabel(card, i + 1, sides)}` : ''} ›</button>`;
  }

  return `<div class="sc-panel" role="dialog" aria-modal="true" aria-label="Scorecard">
    <div class="sc-head">
      <div class="sc-bar">
        <button class="sc-icon" data-act="close" aria-label="Close">✕</button>
        <span class="sc-label">${esc(ed.label)}</span>
        <button class="sc-icon${ed.settings ? ' on' : ''}" data-act="ed-settings" aria-label="Match settings" title="Match settings">⚙</button>
      </div>
      ${settings}
      ${teamLine(ed.home)}${teamLine(ed.away)}
      <div class="sc-status">${status || '&nbsp;'}</div>
      <div class="sc-tabs">${tabs}</div>
    </div>
    <div class="sc-body">
      ${ed.flash ? `<div class="sc-flash">${esc(ed.flash)}</div>` : ''}
      <div class="sc-sect sc-brow"><span class="sc-name">${esc(teamName(comp, batSide))} batting</span><span class="sc-how"></span><span class="sc-runs">R</span><span class="sc-balls">B</span></div>
      ${batRows}
      ${extrasRow}
      ${totalRow}
      ${next}
      <div class="sc-sect sc-wrow bowl"><span class="sc-name">${esc(teamName(comp, bowlSide))} bowling</span><span>O</span><span>M</span><span>R</span><span>W</span></div>
      ${bowlRows}
      <select class="sc-addbowl" data-f="add-bowler" data-fid="add-bowler"><option value="">+ Add a bowler</option>${notBowling.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}</select>
      ${fig.warnings.length ? `<div class="sc-warn">${fig.warnings.map(esc).join('<br>')}</div>` : ''}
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
    if (t.dataset.x === 'b' && allotted && row.b !== '') {
      const others = inn.bat.reduce((s, r) => s + (r === row ? 0 : num(r.b)), 0);
      const room = Math.max(0, allotted * 6 + num(inn.ex.nb) - others);
      if (num(row.b) > room) { row.b = String(room); t.value = row.b; }
    }
    // Runs or balls typed against a batter who "didn't bat" means they batted.
    if ((t.dataset.x === 'r' || t.dataset.x === 'b') && !row.how && v !== '') row.how = 'no';
  } else if (f === 'out') {
    const row = inn.bat[+t.dataset.k];
    const side = edBowlSide();
    if (v === 'no' || v === '') { row.how = v; row.bw = ''; row.f = ''; }
    else if (v === 'ro') { row.how = 'ro'; row.bw = ''; row.f = fielderFor(seeded(`${ed.inn}|${row.p}|ro`), side, ed.comp, ''); }
    else { const d = autoDismissal(row, v, side, ed.comp, ed.inn); row.how = d.how; row.f = d.f; row.bw = v; }
  } else if (f === 'howkind') {
    const row = inn.bat[+t.dataset.k];
    const side = edBowlSide();
    if (v === 'cb') { row.how = 'c'; row.f = row.bw; }
    else if (v === 'c') { row.how = 'c'; if (!row.f || row.f === row.bw) row.f = fielderFor(seeded(`${ed.inn}|${row.p}|c`), side, ed.comp, row.bw); }
    else if (v === 'st') { row.how = 'st'; row.f = keeperOf(side, ed.comp) || row.f || fielderFor(seeded(`${ed.inn}|${row.p}|st`), side, ed.comp, row.bw); }
    else { row.how = v; row.f = ''; }
  } else if (f === 'fielder') {
    inn.bat[+t.dataset.k].f = v;
  } else if (f === 'ex') {
    inn.ex[t.dataset.x] = v.replace(/[^\d]/g, '');
  } else if (f === 'ov') {
    inn.ov = v.replace(/[^\d.]/g, '');
    const allotted = cardAllotted(ed.card);
    if (allotted && (oversToBalls(inn.ov) || 0) > allotted * 6) { inn.ov = String(allotted); t.value = inn.ov; }
  } else if (f === 'dec') {
    inn.dec = t.checked;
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
    if (v !== ed.card.batFirst) {
      ed.card.batFirst = v;
      swapInn(0, 1);
      if (ed.card.inn.length === 4) swapInn(2, 3);
    }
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
  if (ed.advanced[i] || i >= card.inn.length - 1 || !inningsDone(card, i, t)) return false;
  if (card.format === 'test') { const r = testCardResult(card); if (r && r.winner) return false; }
  if (t[i + 1].started) return false;
  // Wait until the last wicket has its bowler (or catcher / fielder).
  const pending = card.inn[i].bat.some(r => (BOWLER_CREDIT.has(r.how) && !r.bw) || ((r.how === 'c' || r.how === 'st') && !r.f));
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
  if (!t[k].started) openBatter(0);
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
  if (isText && e.type === 'change') { if (maybeAdvance()) drawModal(); return; }
  // Selects and checkboxes fire both events: act on change only.
  if (!isText && e.type === 'input') return;
  if (onInputModal(t)) {
    if (!isText) maybeAdvance();
    drawModal();
  }
}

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
    case 'week': S.view.week = +v; save(); render(); break;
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
      if (confirm('Clear every BBL scorecard and no-result? Your squads stay.')) {
        S.bbl.matches = {}; S.bbl.finals = {}; save(); render();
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
    case 'how-edit': ed.howEdit = v; drawModal(); break;
    case 'how-done': ed.howEdit = null; drawModal(); break;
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
#cricket-inner { --ck-card:#16213E; --ck-line:#2a2a4a; --ck-dim:#9a9ab8; --ck-acc:#7B4FD4; --ck-good:#3fbf7f;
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


/* Scorecard: a match-centre sheet */
.sc-panel { background:#121933; border:1px solid var(--ck-line); border-radius:16px; width:100%; max-width:860px; display:flex; flex-direction:column; max-height:calc(100vh - 48px); overflow:hidden; }
.sc-brow { display:grid; grid-template-columns:minmax(120px,1.1fr) 2fr 56px 48px; align-items:center; gap:8px; padding:9px 2px; border-bottom:1px solid #1f2747; }
.sc-wrow { display:grid; grid-template-columns:1fr 48px 40px 48px 40px; align-items:center; gap:6px; padding:7px 2px; border-bottom:1px solid #1f2747; }
.sc-sect { padding:14px 2px 6px; font-size:11px; font-weight:700; color:var(--ck-dim); text-transform:uppercase; letter-spacing:.05em; border-bottom:1px solid var(--ck-line); }
.sc-sect > span:not(.sc-name) { text-align:center; }
.sc-sect.bowl { margin-top:8px; }
.sc-name { font-weight:700; font-size:15px; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sc-brow.yet .sc-name { color:#9a9ab8; font-weight:400; }
.sc-how { position:relative; color:var(--ck-dim); font-size:14px; min-width:0; }
.sc-how > span { display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; padding:3px 6px; }
.sc-how select { position:absolute; inset:0; opacity:0; width:100%; cursor:pointer; }
.sc-brow.yet .sc-how > span { font-style:italic; opacity:.7; }
.sc-runs, .sc-balls { display:flex; align-items:center; justify-content:center; position:relative; }
.sc-runs i { position:absolute; right:2px; font-style:normal; font-weight:800; pointer-events:none; }
.ck-modal .sc-runs input.sc-box { text-align:right; padding-right:12px; }
.sc-sect .sc-name { font-size:inherit; }
.ck-modal input.sc-box { background:transparent; border:1px solid transparent; border-radius:6px; color:#fff; width:100%; text-align:center; padding:3px 2px; font-size:16px; font-variant-numeric:tabular-nums; }
.sc-runs input.sc-box { font-weight:800; font-size:17px; }
.sc-balls input.sc-box { color:#b8b8d4; }
.sc-box { border:1px solid transparent; border-radius:6px; cursor:pointer; }
.sc-box:hover, .ck-modal input.sc-box:hover { border-color:#3a4270; }
.sc-box:focus-within, .ck-modal input.sc-box:focus { border-color:var(--ck-acc); background:#0f1530; outline:none; box-shadow:0 0 0 2px rgba(123,79,212,.25); }
.sc-wrow > span:not(.sc-name) { text-align:center; }
.sc-wrow input.sc-box { font-size:15px; }
.sc-wrow > span:last-child input.sc-box { font-weight:800; }
.sc-mini { background:none; border:0; color:#6f6f96; cursor:pointer; font-size:12px; padding:0 4px; margin-left:4px; }
.sc-mini:hover { color:#fff; }
.sc-bdet { display:flex; flex-wrap:wrap; align-items:center; gap:10px 14px; padding:8px 6px 10px; border-bottom:1px solid #1f2747; background:#11173a; font-size:13px; color:var(--ck-dim); }
.sc-bdet label { display:flex; align-items:center; gap:6px; }
.sc-bdet select { background:#0b1030; color:#fff; border:1px solid #2a3462; border-radius:6px; padding:4px 6px; font:inherit; }
.sc-bdet .sc-text { margin-left:auto; }
.sc-mini.x { opacity:0; }
.sc-wrow:hover .sc-mini.x { opacity:1; }
.sc-exin { display:flex; gap:10px; flex-wrap:wrap; font-size:12px; }
.sc-exin label { display:flex; align-items:center; gap:3px; }
.ck-modal .sc-exin input.sc-box { width:34px; font-size:14px; }
@media (max-width: 600px) {
  .sc-brow { grid-template-columns:1fr 50px 42px; grid-template-areas:"name runs balls" "how runs balls"; row-gap:0; }
  .sc-brow .sc-name { grid-area:name; }
  .sc-brow .sc-how { grid-area:how; font-size:12px; margin-left:-6px; }
  .sc-brow .sc-runs { grid-area:runs; }
  .sc-brow .sc-balls { grid-area:balls; }
  .sc-sect.sc-brow .sc-how { display:none; }
  .sc-mini.x { opacity:1; }
  .ck-modal { padding:0; }
  .sc-panel { max-width:none; max-height:none; height:100%; border-radius:0; border:0; }
}
.sc-head { padding:10px 14px 0; background:linear-gradient(180deg,#1b2347,#141b36); border-bottom:1px solid var(--ck-line); }
.sc-bar { display:flex; align-items:center; gap:8px; margin-bottom:6px; }
.sc-label { flex:1; text-align:center; font-size:12px; color:var(--ck-dim); font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.sc-icon { background:none; border:0; color:var(--ck-dim); font-size:17px; width:32px; height:32px; border-radius:8px; cursor:pointer; }
.sc-icon:hover, .sc-icon.on { color:#fff; background:#232c55; }
.sc-settings { display:flex; flex-wrap:wrap; gap:10px 16px; font-size:12px; color:var(--ck-dim); padding:8px 2px 10px; }
.sc-settings label { display:flex; align-items:center; gap:6px; }
.sc-settings label.chk { color:#dcdcf0; }
.sc-settings input.num { width:52px; text-align:right; }
.sc-team { display:flex; align-items:center; gap:10px; padding:5px 0; opacity:.72; }
.sc-team.now { opacity:1; }
.sc-tn { font-weight:700; font-size:16px; flex:1; min-width:0; }
.sc-ts { font-weight:800; font-size:20px; text-align:right; white-space:nowrap; }
.sc-ts small { font-size:12px; font-weight:400; color:var(--ck-dim); margin-left:6px; }
.sc-ts .dim { font-size:13px; font-weight:400; color:var(--ck-dim); }
.sc-status { font-size:13px; color:#bfe8d2; padding:4px 0 8px; min-height:18px; }
.sc-status select { font-size:12px; padding:2px 6px; }
.sc-tabs { display:flex; gap:4px; overflow-x:auto; }
.sc-tabs button { background:none; border:0; border-bottom:2px solid transparent; color:var(--ck-dim); font-weight:700; font-size:13px; padding:8px 10px; cursor:pointer; white-space:nowrap; }
.sc-tabs button.on { color:#fff; border-bottom-color:var(--ck-acc); }
.sc-tabs button[disabled] { opacity:.35; cursor:default; }
.sc-body { overflow-y:auto; padding:4px 14px 14px; flex:1; }
.sc-flash { margin:8px 0 2px; background:#2a2150; color:#e6dcff; border-radius:8px; padding:8px 10px; font-size:13px; }
.sc-hint { font-size:11px; color:var(--ck-dim); }
.sc-text { background:none; border:0; color:#a98cf0; font-weight:700; font-size:12px; cursor:pointer; padding:4px 0; margin-right:12px; }
.sc-text:hover { color:#fff; }
.ck-primary.sm { padding:7px 14px; font-size:13px; }
.sc-total { display:flex; align-items:center; justify-content:space-between; padding:12px 2px; }
.sc-total span { display:flex; flex-direction:column; }
.sc-total span b { font-size:15px; }
.sc-total small { font-size:12px; color:var(--ck-dim); }
.sc-total > b { font-size:20px; font-weight:800; }
.sc-nextinn { width:100%; margin:4px 0 6px; background:#1c2a1f; border:1px solid #2f6b4f; color:#bfe8d2; border-radius:10px; padding:12px; font-weight:700; font-size:14px; cursor:pointer; }
.sc-nextinn:hover { background:#21352a; color:#fff; }
.ck-modal .sc-addbowl { margin-top:10px; background:none; border:1px dashed var(--ck-line); color:#a98cf0; font-weight:700; font-size:13px; border-radius:8px; padding:8px 10px; width:100%; }
.sc-warn { margin-top:10px; color:#ffb4a8; font-size:12px; line-height:1.5; }
.sc-foot { display:flex; align-items:center; justify-content:space-between; padding:10px 14px; border-top:1px solid var(--ck-line); background:#121933; }
@media (max-width: 600px) {
  .ck-modal { padding:0; }
}

/* Tests */
.ck-filters { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:10px; }
.ck-filters select { max-width:180px; }
.ck-series-list { display:grid; grid-template-columns:repeat(auto-fill, minmax(380px, 1fr)); gap:10px; }
.ck-series { background:var(--ck-card); border:1px solid var(--ck-line); border-radius:14px; padding:0 14px 10px; overflow:hidden; }
.ck-series.custom { border-style:dashed; }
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
.ck-test.real .ck-tn { color:#cfcfe8; }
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
  .ck-test:not(.real) { flex-wrap:wrap; }
  .ck-ladder.full .ck-wh, .ck-ladder.full .ck-wrow { grid-template-columns:18px minmax(0,1fr) 22px 22px 22px 22px 22px 28px 30px 48px; font-size:12px; }
}
@media (max-width: 900px) {
  #cricket-inner { padding:12px 16px; }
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
// PUBLIC
// ============================================================
window.Cricket = {
  render() { if (!S) load(); bind(); render(); },
  // Re-read storage (e.g. after the cloud state arrives).
  reload() { load(); if (root() && root().offsetParent) render(); },
  // Shared with the Cricket Universe (cricket-universe.js).
  data: { BBL_TEAMS, BBL_CODES, BBL_SQUADS, BBL_KEEPERS, BBL_CAPTAINS, BBL_OVERSEAS, TEST_TEAMS, TEST_SQUADS, TEST_KEEPERS, TEST_CAPTAINS },
  ui: { tile, ttile, tints, tintOf, esc, ballsToOvers, styles: injectStyles, squadList, goneHTML, dragging: () => !!(drag && drag.on) },
  // For tests.
  _debug: { get state() { return S; }, bblLadder, finalsTeams, inningsTotals, bowlingFigures, cardResult, BBL_FIXTURES },
};
})();
