// cricket-universe.js — the Cricket Universe: BBL seasons that play themselves
// in real time, ball by ball.
//
// Like the AFL/NRL Universe, nothing runs in the background: every game's
// state is a function of the clock. A game is simulated ball by ball the
// moment it first starts (or the first time the app is opened after that)
// and the deliveries are stored, so a later engine change never rewrites a
// game already played. Each delivery has a time, so a game in progress shows
// exactly where it's up to.
//
// Squads come from cricket.js (window.Cricket.data). Screens go into the
// Universe screen (#universe-content) as a Cricket tab next to AFL, NRL and
// Norsk NRL. Stored in lp_universe_cricket.
(function () {
'use strict';

const KEY = 'lp_universe_cricket';
const MIN = 60000, DAY = 86400000;
const BNE = 600;                       // Brisbane, UTC+10 all year
const OVER_MINS = 4;                   // a T20 over takes about four minutes
const BREAK_MINS = 15;                 // innings break
const OVERS = 20;
const INN_MINS = OVERS * OVER_MINS;
const GAME_MINS = INN_MINS * 2 + BREAK_MINS + 10;   // with room for a Super Over
const ROUNDS = 10;                     // 40 games: everyone plays ten
const SLOTS = ['16:00', '19:15'];      // two games a day, two days a round
const FINALS = [
  { id: 'Q', name: 'Qualifier',  day: 1, time: '19:15', note: '1st v 2nd · winner to the Final' },
  { id: 'K', name: 'Knockout',   day: 2, time: '19:15', note: '3rd v 4th · loser out' },
  { id: 'C', name: 'Challenger', day: 3, time: '19:15', note: 'Qualifier loser v Knockout winner' },
  { id: 'F', name: 'Final',      day: 5, time: '19:15', note: 'The decider' },
];
const BREAK_DAYS = 3;                  // after the Final, before the next season
const VENUES = { STR: 'Adelaide Oval', HEA: 'The Gabba', HUR: 'Ninja Stadium', REN: 'Marvel Stadium', STA: 'MCG',
  SCO: 'Optus Stadium', SIX: 'SCG', THU: 'ENGIE Stadium' };
// How a ground plays: runs per innings against an average ground.
const GROUND = { STR: 1.0, HEA: 1.04, HUR: 1.05, REN: 1.02, STA: 0.95, SCO: 1.0, SIX: 0.97, THU: 0.98 };

// Who bowls spin (only spinners get stumpings, and they bowl the middle overs).
const SPIN = new Set(['Lloyd Pope', 'Matt Short', 'Jason Sangha', 'Matt Kuhnemann', 'Adam Zampa', 'Rishad Hossain',
  'Nikhil Chaudhary', 'Michael Bracewell', 'Callum Stow', 'Ben Manenti', 'Todd Murphy', 'Mitch Swepson', 'Glenn Maxwell',
  'Ashton Agar', 'Cooper Connolly', 'Brody Couch', 'Chris Green', 'Tanveer Sangha', 'Jafer Chohan', 'Harjas Singh',
  'Corey Rocchiccioli', 'Will Salzmann', 'Lachlan Shaw', 'Hugh Weibgen', 'Ashton Turner']);
// A nudge for players known for it, on top of where they bat or bowl.
const BAT_STAR = { 'Mitch Marsh': 7, 'Tim David': 7, 'Glenn Maxwell': 6, 'Finn Allen': 6, 'Steve Smith': 5, 'Ben Stokes': 5,
  'Jake Fraser-McGurk': 4, 'Marcus Stoinis': 5, 'Matt Short': 4, 'David Warner': 5, 'Josh Brown': 3, 'Chris Lynn': 3,
  'Jonny Bairstow': 5, 'Zak Crawley': 2, 'Mitch Owen': 4, 'Shai Hope': 4, 'Cooper Connolly': 3, 'Sam Konstas': 2,
  'Josh Philippe': 2, 'Matthew Renshaw': 2, 'Ben McDermott': 3, 'Mackenzie Harvey': 2, 'Alex Carey': 2 };
const BOWL_STAR = { 'Haris Rauf': 6, 'Adam Zampa': 7, 'Spencer Johnson': 4, 'Mustafizur Rahman': 5, 'Lockie Ferguson': 5,
  'Trent Boult': 6, 'Nathan Ellis': 5, 'Jhye Richardson': 4, 'Sean Abbott': 4, 'Ben Dwarshuis': 4, 'Xavier Bartlett': 4,
  'Tanveer Sangha': 4, 'Lance Morris': 3, 'Riley Meredith': 3, 'Michael Neser': 3, 'Chris Jordan': 3, 'Jason Behrendorff': 4,
  'Mark Steketee': 2, 'Todd Murphy': 2, 'Lloyd Pope': 3, 'Ashton Agar': 2, 'Daniel Sams': 3, 'Wes Agar': 2 };

// ============================================================
// RANDOM
// ============================================================
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rngOf(seed) {
  let a = hash(String(seed)) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rng) { let u = 0; while (!u) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng()); }
function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function D() { return window.Cricket.data; }

// ============================================================
// PLAYERS
// ============================================================
// Ratings come from the squad sheet: the XI's batting order says who bats,
// the last five (not the keeper) bowl, then a nudge for the known stars.
// Bat and bowl run about 25 (a tailender, a part-timer) to 90.
// What the men on the bench do, now that they can be picked: w a bowler, a an
// all-rounder, b a batter (or keeper). Anyone not listed keeps the luck of
// the draw. Set apart from the seeding so it can mend older Universes too:
// nobody on a bench had ever played, so no game or record changes.
const BENCH = {};
[['w', 'Corey Rocchiccioli|Fisher|Rae|Sam Cook|Simon Harmer|Anrich Nortje|Khaled Ahmed|Shoriful Islam|Akash Deep|Prasidh Krishna|Khurram Shahzad|Hasan Ali|Naseem Shah|Anderson Phillip|Khary Pierre|Tom Straker|Callum Vidler|Billy Stanlake|Iain Carlisle|Will Prestwidge|Brendan Doggett|Austin Anlezark|Liam Hatcher|Tom Whitney|Joel Paris|Ryan Hadley'],
  ['a', 'Nathan Smith|Foxcroft|Corbin Bosch|Axar Patel|Sonal Dinusha|Tharindu Rathnayake|Nathan McAndrew|Jerrssis Wadia|Tom Curran|Hugh Weibgen|Sam Elliott|Ben Manenti|Craig Overton|Calvin Harrison|Hayden Kerr|Joel Davies|Aidan O\'Connor|Will Salzmann'],
  ['b', 'Josh Inglis|Henry Nicholls|Ben McKinney|Jordan Cox|Lhuan-dre Pretorius|Ackerman|Towhid Hridoy|Jaker Ali|Mahfijul Islam|Dhruv Jurel|Devdutt Padikkal|Kamran Ghulam|Sarfaraz Ahmed|Lahiru Udara|Pavan Rathnayake|Kraigg Brathwaite|Keacy Carty|Tevin Imlach|Harjas Singh|Harry Nielsen|Max Bryant|Lachlan Hearne|Bevon Jacobs|Jake Weatherald|Nick Hobson|Harry Dixon|Caleb Jewell|Campbell Kellaway|Aneurin Donald|Sam Fanning|Will Malajczuk|Riley Kingsell|Ollie Davies|Matt Gilkes'],
].forEach(([r, names]) => names.split('|').forEach(p => (BENCH[p] = r)));
function settleBench(players, squads, stars) {
  Object.keys(squads).forEach(code => squads[code].slice(11).forEach(q => {
    const p = nameIn(players, q), pl = players[p], r = BENCH[q];
    if (!pl || !r || pl.team !== code || pl.orig) return;
    const rng = rngOf('bench|' + q), about = (v, k) => Math.round(clamp(v + gauss(rng) * 3 + (stars[k][q] || 0), 15, 92));
    if (r === 'w') pl.bat = pl.bat0 = about(30, 0);
    if (r === 'a') pl.bat = pl.bat0 = about(52, 0);
    if (r === 'b') pl.bowl = pl.bowl0 = 25;
    else if (r === 'w' ? pl.bowl < 60 : pl.bowl < 50 || pl.bowl > 60) pl.bowl = pl.bowl0 = about(r === 'w' ? 62 : 55, 1);
  }));
}
// A Universe from before benches had jobs: once only.
function mendBench(X, squads, stars) {
  if (X && X.players && !X.bench) { settleBench(X.players, squads, stars); X.bench = 1; }
  return X;
}
function seedPlayers(seed) {
  const d = D();
  const rng = rngOf(seed + '|players');
  const players = {};
  const BAT = [76, 75, 73, 71, 68, 62, 55, 45, 38, 32, 28];
  d.BBL_CODES.forEach(code => {
    const squad = d.BBL_SQUADS[code];
    const keeper = d.BBL_KEEPERS[code];
    const xi = squad.slice(0, 11);
    const bowlers = xi.filter(p => p !== keeper).slice(-5);
    const sixth = xi.filter(p => p !== keeper && !bowlers.includes(p)).slice(-1)[0];
    squad.forEach((p, i) => {
      let bat = i < 11 ? BAT[i] : 50 + rng() * 14;
      let bowl = i < 11 ? (bowlers.includes(p) ? 66 : p === sixth ? 50 : 26) : (rng() < 0.5 ? 58 : 30);
      bat += gauss(rng) * 3 + (BAT_STAR[p] || 0);
      bowl += (bowl > 40 ? gauss(rng) * 4 : 0) + (BOWL_STAR[p] || 0);
      bat = Math.round(clamp(bat, 20, 92)); bowl = Math.round(clamp(bowl, 15, 92));
      players[p] = { team: code, bat, bowl, bat0: bat, bowl0: bowl, spin: SPIN.has(p) };
    });
  });
  settleBench(players, d.BBL_SQUADS, [BAT_STAR, BOWL_STAR]);
  return players;
}

// Between seasons each player's game moves a little: a good or bad year,
// drawn back toward where they started so no club sinks for good.
function driftPlayers(players, seed) {
  const rng = rngOf(seed);
  Object.values(players).forEach(pl => {
    const b0 = pl.bat0 != null ? pl.bat0 : pl.bat, w0 = pl.bowl0 != null ? pl.bowl0 : pl.bowl;
    pl.bat = Math.round(clamp(pl.bat + (b0 - pl.bat) * 0.35 + gauss(rng) * 3, 20, 92));
    if (w0 > 40) pl.bowl = Math.round(clamp(pl.bowl + (w0 - pl.bowl) * 0.35 + gauss(rng) * 3, 15, 92));
  });
}

// ============================================================
// PERSONALITIES
// ============================================================
// How a player goes about it, on top of how good he is. Batting: tempo
// (-1 a blocker, +1 all-out attack), solid (hard to shift once in; below
// 0, loose all innings), nerves (shaky for his first few balls), big
// (lifts in finals, semis and the big series), finish/pp (T20: the last
// five overs / the powerplay). Bowling: strike (takes wickets, goes for
// a few), econ (dries it up), newBall, death (T20: the last five overs),
// golden (a part-timer who breaks partnerships). t20 and test hold
// changes for one format; tag is how the player's page describes him.
const TRAITS = {
  // Tests, and the BBL where they play it
  'Steve Smith': { tempo: -0.15, solid: 1, big: 1, tag: 'Run machine', t20: { tempo: 0.25, solid: 0.5 } },
  'Joe Root': { tempo: 0.05, solid: 1, tag: 'Run machine' },
  'Rishabh Pant': { tempo: 1, solid: -0.35, big: 0.5, tag: 'Daredevil' },
  'Travis Head': { tempo: 0.8, big: 1, golden: 1, tag: 'Big-game hitter' },
  'Harry Brook': { tempo: 0.65, solid: 0.3, tag: 'Aggressor' },
  'Ben Duckett': { tempo: 0.7, tag: 'Aggressor' },
  'Jamie Smith': { tempo: 0.6, tag: 'Aggressor' },
  'Yashasvi Jaiswal': { tempo: 0.5, solid: 0.4, big: 0.4, tag: 'Aggressor' },
  'Shubman Gill': { tempo: 0.1, solid: 0.6, tag: 'Run machine' },
  'KL Rahul': { tempo: -0.25, solid: 0.5, tag: 'Anchor' },
  'Sai Sudharsan': { tempo: -0.2, solid: 0.3 },
  'Tom Latham': { tempo: -0.4, solid: 0.5, tag: 'Anchor' },
  'Devon Conway': { tempo: -0.15, solid: 0.4, tag: 'Anchor' },
  'Daryl Mitchell': { tempo: 0.1, solid: 0.5, tag: 'Run machine' },
  'Rachin Ravindra': { tempo: 0.25, big: 0.6, tag: 'Big-game player' },
  'Glenn Phillips': { tempo: 0.6, golden: 0.8, tag: 'Livewire' },
  'Temba Bavuma': { tempo: -0.3, solid: 0.7, big: 0.6, tag: 'Anchor' },
  'Aiden Markram': { tempo: 0.25, big: 1, tag: 'Big-game player' },
  'Tony de Zorzi': { tempo: -0.2, solid: 0.3 },
  'David Bedingham': { tempo: 0.3 },
  'Kamindu Mendis': { tempo: 0.1, solid: 0.8, tag: 'Run machine' },
  'Pathum Nissanka': { tempo: 0.2, solid: 0.3 },
  'Dinesh Chandimal': { tempo: -0.2, solid: 0.4, tag: 'Anchor' },
  'Babar Azam': { tempo: 0.1, solid: 0.3, nerves: 0.6, tag: 'Classy but jittery' },
  'Saud Shakeel': { tempo: -0.45, solid: 0.6, tag: 'Anchor' },
  'Abdullah Shafique': { tempo: -0.1, nerves: 0.6 },
  'Shan Masood': { tempo: 0.2, nerves: 0.4 },
  'Mohammad Rizwan': { tempo: -0.1, solid: 0.5, tag: 'Fighter' },
  'Mushfiqur Rahim': { tempo: -0.2, solid: 0.5, tag: 'Anchor' },
  'Mominul Haque': { tempo: -0.2, solid: 0.3 },
  'Litton Das': { tempo: 0.3, nerves: 0.4 },
  'Kavem Hodge': { tempo: -0.2, solid: 0.3 },
  'John Campbell': { tempo: 0.3, nerves: 0.4 },
  'Shai Hope': { tempo: -0.1, solid: 0.4, tag: 'Anchor', t20: { tempo: 0 } },
  'Alex Carey': { tempo: 0.3, solid: 0.4, tag: 'Rescue act' },
  'Cameron Green': { tempo: 0.15, solid: 0.2 },
  'Matt Renshaw': { tempo: -0.35, solid: 0.3, tag: 'Anchor' },
  'Matthew Renshaw': { tempo: -0.2, solid: 0.3 },
  'Jake Weatherald': { tempo: 0.2, nerves: 0.3 },
  'Ravindra Jadeja': { tempo: 0.2, solid: 0.5, econ: 1, tag: 'All-round gun' },
  'Washington Sundar': { solid: 0.3, econ: 0.6 },
  'Nitish Kumar Reddy': { tempo: 0.4 },
  // Bowlers
  'Jasprit Bumrah': { strike: 1, econ: 0.8, big: 0.6, tag: 'Unplayable' },
  'Pat Cummins': { strike: 0.6, econ: 0.4, big: 1, tag: 'Big-game captain' },
  'Josh Hazlewood': { econ: 1, newBall: 0.4, tag: 'Metronome' },
  'Scott Boland': { econ: 0.9, tag: 'Metronome' },
  'Mitchell Starc': { strike: 1, econ: -0.6, newBall: 1, tag: 'New-ball menace' },
  'Michael Neser': { econ: 0.6, newBall: 0.5, tag: 'Swing merchant' },
  'Kagiso Rabada': { strike: 0.9, econ: -0.2, tag: 'Strike bowler' },
  'Marco Jansen': { strike: 0.4, newBall: 0.6, tag: 'Tall left-armer' },
  'Lungi Ngidi': { strike: 0.4, econ: -0.3 },
  'Keshav Maharaj': { econ: 0.7, tag: 'Holds an end' },
  'Simon Harmer': { strike: 0.5 },
  'Jofra Archer': { strike: 0.8, econ: 0.2, tag: 'Express pace' },
  'Gus Atkinson': { strike: 0.6, newBall: 0.4 },
  'Ollie Robinson': { econ: 0.8, tag: 'Metronome' },
  'Matt Henry': { econ: 0.5, newBall: 0.7, tag: 'Swing merchant' },
  'Kyle Jamieson': { strike: 0.4, newBall: 0.5 },
  "Will O'Rourke": { strike: 0.7, econ: -0.5, tag: 'Tearaway' },
  'Shaheen Shah Afridi': { strike: 0.6, econ: -0.4, newBall: 1, tag: 'New-ball menace' },
  'Abrar Ahmed': { strike: 0.6, econ: -0.4, tag: 'Mystery spinner' },
  'Noman Ali': { econ: 0.5 },
  'Mohammed Siraj': { strike: 0.6, econ: -0.3, tag: 'Wholehearted' },
  'Kuldeep Yadav': { strike: 0.7, econ: -0.3, tag: 'Wrist-spin wizard' },
  'Prabath Jayasuriya': { strike: 0.5 },
  'Jayden Seales': { strike: 0.4, newBall: 0.5 },
  'Shamar Joseph': { strike: 0.8, econ: -0.5, big: 0.6, tag: 'Tearaway' },
  'Taijul Islam': { econ: 0.4 },
  'Mehidy Hasan Miraz': { econ: 0.5 },
  'Taskin Ahmed': { strike: 0.4 },
  // BBL
  'Glenn Maxwell': { tempo: 1, solid: -0.5, finish: 0.6, golden: 0.6, tag: 'The Big Show' },
  'Tim David': { tempo: 0.8, finish: 1, tag: 'Finisher' },
  'Marcus Stoinis': { tempo: 0.6, finish: 0.8, tag: 'Finisher' },
  'Mitch Marsh': { tempo: 0.6, pp: 0.6, tag: 'Powerplay bully' },
  'Finn Allen': { tempo: 0.9, pp: 1, nerves: 0.4, tag: 'Powerplay bully' },
  'Jake Fraser-McGurk': { tempo: 1, pp: 0.8, nerves: 1, tag: 'Daredevil' },
  'Chris Lynn': { tempo: 0.8, tag: 'Six machine' },
  'Matt Short': { tempo: 0.5, pp: 0.6, golden: 0.5, tag: 'Powerplay bully' },
  'Mitch Owen': { tempo: 0.8, pp: 0.6, tag: 'Six machine' },
  'Josh Brown': { tempo: 0.7, pp: 0.5, nerves: 0.5, tag: 'Six machine' },
  'Sam Konstas': { tempo: 0.7, nerves: 0.8, tag: 'Daredevil' },
  'David Warner': { tempo: 0.5, pp: 0.7, big: 0.6, tag: 'Powerplay bully' },
  'Jonny Bairstow': { tempo: 0.5, pp: 0.5 },
  'Ben Stokes': { tempo: 0.3, big: 1, finish: 0.5, tag: 'Big-game player' },
  'Usman Khawaja': { tempo: -0.3, solid: 0.5, tag: 'Anchor' },
  'Marnus Labuschagne': { tempo: -0.3, solid: 0.6, tag: 'Anchor' },
  'Cameron Bancroft': { tempo: -0.3, solid: 0.4, tag: 'Anchor' },
  'Ben McDermott': { tempo: 0.4 },
  'Josh Philippe': { tempo: 0.4, pp: 0.4 },
  'Cooper Connolly': { tempo: 0.4, finish: 0.4 },
  'Ashton Turner': { tempo: 0.4, finish: 0.6, tag: 'Finisher' },
  'Daniel Sams': { tempo: 0.6, finish: 0.5, death: 0.4 },
  'Haris Rauf': { strike: 0.7, econ: -0.4, death: 1, tag: 'Death specialist' },
  'Adam Zampa': { strike: 0.6, econ: 0.6, tag: 'Wrist-spin wizard' },
  'Spencer Johnson': { strike: 0.5, newBall: 0.8, tag: 'Left-arm thunder' },
  'Lockie Ferguson': { strike: 0.8, econ: -0.2, tag: 'Express pace' },
  'Trent Boult': { newBall: 1, strike: 0.4, tag: 'New-ball menace' },
  'Nathan Ellis': { death: 1, econ: 0.4, tag: 'Death specialist' },
  'Mustafizur Rahman': { death: 0.8, econ: 0.6, tag: 'Slower-ball king' },
  'Jason Behrendorff': { newBall: 1, econ: 0.4, tag: 'New-ball menace' },
  'Ben Dwarshuis': { newBall: 0.6, death: 0.3 },
  'Sean Abbott': { strike: 0.5, death: 0.4 },
  'Chris Jordan': { death: 0.7, tag: 'Death specialist' },
  'Xavier Bartlett': { newBall: 0.8, strike: 0.4, tag: 'Swing merchant' },
  'Jhye Richardson': { strike: 0.5, death: 0.4 },
  'Tanveer Sangha': { strike: 0.6, econ: -0.3 },
  'Lloyd Pope': { strike: 0.7, econ: -0.6, tag: 'Mystery spinner' },
  'Riley Meredith': { strike: 0.5, econ: -0.5 },
  'Lance Morris': { strike: 0.6, econ: -0.4, tag: 'Express pace' },
};
// The personalities to choose from. A player's record holds his pick:
// style 'none', one of these, or 'own' (his TRAITS entry above). Without a
// pick the players with a tag above have their own and everyone else has
// none: no hidden extras. t20: only means something in the BBL.
const STYLES = {
  anchor: { name: 'Anchor', kind: 'Batting', blurb: 'Bats time: scores slowly, hard to shift.', tempo: -0.35, solid: 0.55 },
  machine: { name: 'Run machine', kind: 'Batting', blurb: 'Once he\'s in, he stays in.', solid: 1 },
  aggressor: { name: 'Aggressor', kind: 'Batting', blurb: 'Scores quickly and takes a few risks.', tempo: 0.6, solid: 0.1 },
  daredevil: { name: 'Daredevil', kind: 'Batting', blurb: 'All-out attack: boundaries or bust.', tempo: 1, solid: -0.4, nerves: 0.4 },
  powerplay: { name: 'Powerplay bully', kind: 'Batting', blurb: 'At his best in the first six overs.', tempo: 0.6, pp: 1, t20: true },
  finisher: { name: 'Finisher', kind: 'Batting', blurb: 'At his best in the last five overs.', tempo: 0.5, finish: 1, t20: true },
  nervy: { name: 'Nervy starter', kind: 'Batting', blurb: 'Easy to get early.', nerves: 1 },
  strike: { name: 'Strike bowler', kind: 'Bowling', blurb: 'Takes wickets, goes for a few.', strike: 1, econ: -0.3 },
  metronome: { name: 'Metronome', kind: 'Bowling', blurb: 'Dries up the runs.', econ: 1 },
  newball: { name: 'New-ball menace', kind: 'Bowling', blurb: 'Dangerous with the new ball.', newBall: 1, strike: 0.3 },
  death: { name: 'Death specialist', kind: 'Bowling', blurb: 'At his best in the last five overs.', death: 1, econ: 0.3, t20: true },
  golden: { name: 'Golden arm', kind: 'Bowling', blurb: 'A part-timer who breaks partnerships.', golden: 1 },
  biggame: { name: 'Big-game player', kind: 'Either', blurb: 'Lifts in finals and the big series.', big: 1 },
  allround: { name: 'All-round gun', kind: 'Either', blurb: 'Hard to shift with the bat, tight with the ball.', solid: 0.5, econ: 0.7 },
};
const NO_TRAITS = { tempo: 0, solid: 0, nerves: 0, strike: 0, econ: 0, big: 0, finish: 0, pp: 0, newBall: 0, death: 0, golden: 0, tag: '' };
const traitCache = new Map();
const renameIdx = new WeakMap();
// A squad list's name as it is now in this players table.
function nameIn(players, p) {
  if (!p || players[p]) return p;
  let idx = renameIdx.get(players);
  if (!idx) { idx = {}; Object.keys(players).forEach(k => { if (players[k].was) idx[players[k].was] = k; }); renameIdx.set(players, idx); }
  return idx[p] || p;
}
// A player's own preset, if he has one (a renamed player keeps his).
function presetOf(name, pl) { const t = TRAITS[(pl && pl.was) || name]; return t && t.tag ? t : null; }
// What a player has now: 'own', 'none' or a STYLES id.
function styleOf(name, pl) {
  const own = presetOf(name, pl), s = pl && pl.style;
  if (s === 'none' || STYLES[s]) return s;
  return own ? 'own' : 'none';
}
function traitsOf(name, fmt, pl) {
  const s = styleOf(name, pl);
  if (s === 'none') return NO_TRAITS;
  const who = s === 'own' ? (pl && pl.was) || name : '', key = who + '|' + s + '|' + fmt;
  if (traitCache.has(key)) return traitCache.get(key);
  const from = s === 'own' ? TRAITS[who] : STYLES[s];
  const t = Object.assign({}, NO_TRAITS, from, s === 'own' ? from[fmt] : { tag: from.name });
  delete t.t20; delete t.test;
  traitCache.set(key, t);
  return t;
}
// The eleven who play, in batting order: the side picked in Squads
// (sides[code] = { xi, keeper }), or the squad list's first eleven. Short a
// player, the next on the list fills in. A deleted player (gone) never plays.
function sideXI(sides, players, code, list) {
  const all = list.map(p => nameIn(players, p)).filter(p => players[p] && !players[p].gone);
  const mine = sides && sides[code] && sides[code].xi;
  const xi = [...new Set((mine || all).filter(p => players[p] && players[p].team === code && !players[p].gone))].slice(0, 11);
  const fill = p => { if (xi.length < 11 && !xi.includes(p)) xi.push(p); };
  all.forEach(fill);
  // Still short (men on the list deleted): anyone added to the squad since.
  if (xi.length < 11) Object.keys(players).forEach(p => { if (players[p].team === code && !players[p].gone) fill(p); });
  return xi;
}
// Who keeps: the one picked, the usual one, or the eleven's worst bowler.
function sideKeeper(sides, players, code, usual, xi) {
  const k = sides && sides[code] && sides[code].keeper, u = nameIn(players, usual);
  if (k && xi.includes(k)) return k;
  if (xi.includes(u)) return u;
  return xi.slice().sort((a, b) => players[a].bowl - players[b].bowl)[0];
}
// A prize wicket: the best batters, the known stars, and the ones built to bat long.
function bigWicket(p, pl, fmt) {
  if (!pl) return false;
  const tr = traitsOf(p, fmt, pl), star = (fmt === 'test' ? T_BAT_STAR : BAT_STAR)[p] || 0;
  return pl.bat >= 80 || star >= 4 || (pl.bat >= 76 && (tr.solid >= 0.5 || tr.big >= 0.5));
}

// ============================================================
// CALENDAR (Brisbane)
// ============================================================
function bneMidnight(ms) { const off = BNE * MIN; return Math.floor((ms + off) / DAY) * DAY - off; }
const bneHHMM = ms => new Date(ms + BNE * MIN).toISOString().slice(11, 16);
function at(day0, dayIdx, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return day0 + dayIdx * DAY + (h * 60 + m) * MIN;
}

// Every pair once (7 rounds), then three of those rounds again with the
// grounds swapped: ten games each, five at home.
function makeFixture(codes, rng) {
  const t = shuffle(codes, rng);
  const n = t.length, rr = [];
  // Circle method: the first side stays put, the rest turn round it.
  for (let r = 0; r < n - 1; r++) {
    const ring = [t[0]].concat(t.slice(1).slice(r).concat(t.slice(1).slice(0, r)));
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      games.push([ring[i], ring[n - 1 - i]]);
    }
    rr.push(games);
  }
  // A pair who meet twice get one home game each. The pairs who meet once are
  // walked in loops, each side hosting the next, so every side hosts half.
  const order = shuffle(rr, rng), twice = ROUNDS - rr.length;
  const left = order.slice(twice).flat();
  while (left.length) {
    for (let v = left[0][0]; ;) {
      const i = left.findIndex(g => g.includes(v));
      if (i < 0) break;
      const g = left.splice(i, 1)[0];
      if (g[0] !== v) g.reverse();
      v = g[1];
    }
  }
  const extra = order.slice(0, twice).map(g => g.map(([h, a]) => [a, h]));
  // Keep a rematch away from its first meeting: first half, then the rest.
  return shuffle(rr, rng).concat(shuffle(extra, rng)).map(g => shuffle(g, rng));
}

// A season's plan. mode: 'normal' (two days a round), 'test' (a round's four
// games at once, back to back), with startNow putting the first ball a
// minute away.
function planSeason(u, n, startMs) {
  const rng = rngOf(u.seed + '|season' + n);
  const rounds = makeFixture(D().BBL_CODES, rng);
  const test = u.mode === 'test';
  const fixtures = [];
  const gap = (GAME_MINS + 5) * MIN;
  let day0 = bneMidnight(startMs);
  const days = daysOf(u), slots = flatSlots(days);
  rounds.forEach((games, r) => {
    games.forEach(([home, away], g) => {
      let ko;
      if (test) ko = startMs + r * gap;
      else if (u.startNow && n === 1 && r === 0) ko = startMs + Math.floor(g / 2) * gap + (g % 2) * 0;
      else ko = at(day0, r * days.length + slots[g][0], slots[g][1]);
      fixtures.push({ id: `r${r + 1}g${g + 1}`, r, home, away, ko, venue: VENUES[home] });
    });
  });
  const last = Math.max(...fixtures.map(f => f.ko));
  const finals = {};
  FINALS.forEach((f, i) => {
    finals[f.id] = { id: f.id, ko: test ? last + (i + 1) * gap : at(bneMidnight(last), f.day, finalTimeOf(u, f.id)) };
  });
  const end = finals.F.ko + GAME_MINS * MIN;
  const next = test ? end + 5 * MIN : at(bneMidnight(end), BREAK_DAYS, '00:00');
  return { n, year: 2026 + n, fixtures, finals, games: {}, next, champion: null };
}

// A Universe's start times (Kick-off times). u.days: one list of times per
// day of a round, four in all. u.finalTimes: { Q: 'HH:MM', ... }. (u.slots and
// u.finalsTime are the older early/late pair and one time for every final.)
const ROUND_GAMES = 4;
const isTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const toMins = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
function slotsOf(u) { return (u && u.slots) || SLOTS; }
function daysOf(u) { return ((u && u.days) || [slotsOf(u), slotsOf(u)]).map(d => d.slice().sort()); }
function finalTimeOf(u, id) { return (u.finalTimes && u.finalTimes[id]) || u.finalsTime || slotsOf(u)[1]; }
// 'YYYY-MM-DD' to that day's midnight in Brisbane, and back.
const dayMs = ymd => Date.parse(ymd + 'T00:00:00Z') - BNE * MIN;
const ymdOf = ms => new Date(bneMidnight(ms) + BNE * MIN).toISOString().slice(0, 10);
const flatSlots = days => days.flatMap((d, i) => d.map(t => [i, t]));
const seasonEnd = season => at(bneMidnight(season.finals.F.ko + GAME_MINS * MIN), BREAK_DAYS, '00:00');
// What's wrong with a set of times, or null if they'll do.
function bblProblem(days, finals) {
  if (!days.length) return 'Add at least one day.';
  for (let d = 0; d < days.length; d++) {
    if (!days[d].length) return `Day ${d + 1} has no games. Add a time or remove the day.`;
    if (!days[d].every(isTime)) return `Day ${d + 1} has a time that isn't a time.`;
    if (new Set(days[d]).size !== days[d].length) return `Day ${d + 1} has the same time twice.`;
  }
  const flat = flatSlots(days), n = flat.length;
  if (n < ROUND_GAMES) return `A round has four games, so it needs four start times. You have ${n}.`;
  if (n > ROUND_GAMES) return `A round has only four games. Take out ${n - ROUND_GAMES} of the ${n} times.`;
  const first = toMins(flat[0][1]), last = toMins(flat[n - 1][1]);
  if (last + GAME_MINS > first + 1440) return 'The last game of a round would still be going when the next round starts. Start it earlier, or the first one later.';
  if (!FINALS.every(f => isTime(finals[f.id]))) return 'A final is missing its time.';
  let prev = last, name = 'last game of round 10';
  for (const f of FINALS) {
    const t = f.day * 1440 + toMins(finals[f.id]);
    if (prev + GAME_MINS > t) return `The ${name} would still be going when the ${f.name} starts.`;
    prev = t; name = f.name;
  }
  return null;
}
// Change a Universe's times: { days, finals: { id: 'HH:MM' }, one: { gameId: 'HH:MM' },
// moves: { final id: 'YYYY-MM-DD' } }. A moved final takes the ones after it
// along by as many days, unless they have a day of their own; days are for this
// season only, while times carry on. usualDays: finals not picked go back to their
// usual days after round 10.
// New days move every round from the next one not under way (and, when each
// day keeps as many games, what's left of this one). Returns
// { err } or { from: the first round moved, or null, ko: its first ball }.
// On an error the universe may be half changed: try it on a copy first.
function setBBLTimes(u, o, now) {
  const days = o.days.map(d => d.slice().sort()), err = bblProblem(days, o.finals);
  if (err) return { err };
  const season = seasonOf(u), was = daysOf(u);
  const open = f => !season.games[f.id] && f.ko > now;
  const out = { from: null, ko: null };
  FINALS.forEach(fd => { if (!season.games[fd.id]) u.finalTimes = Object.assign({}, u.finalTimes, { [fd.id]: o.finals[fd.id] }); });
  if (JSON.stringify(days) !== JSON.stringify(was)) {
    u.days = days;
    const flat = flatSlots(days), same = days.length === was.length && days.every((d, i) => d.length === was[i].length);
    const rounds = Array.from({ length: ROUNDS }, (_, r) => season.fixtures.filter(f => f.r === r));
    const r0 = rounds.findIndex((fs, r) => fs.length && rounds.slice(r).every(x => x.every(open)));
    if (same) rounds.slice(0, r0 < 0 ? ROUNDS : r0).forEach(fs => fs.forEach((f, g) => {
      const ko = at(bneMidnight(f.ko), 0, flat[g][1]);
      if (open(f) && ko > now + MIN) f.ko = ko;
    }));
    if (r0 >= 0) {
      // How long after the last round each final is, so moved ones stay moved.
      const lastOf = () => bneMidnight(Math.max(...season.fixtures.map(f => f.ko))), was0 = lastOf();
      const after = Object.fromEntries(FINALS.map(fd => [fd.id, Math.round((bneMidnight(season.finals[fd.id].ko) - was0) / DAY)]));
      const before = Math.max(now + MIN, ...rounds.slice(0, r0).flat().map(f => f.ko + GAME_MINS * MIN));
      let day0 = bneMidnight(Math.min(...rounds[r0].map(f => f.ko)));
      while (at(day0, 0, days[0][0]) <= before) day0 += DAY;
      rounds.slice(r0).forEach((fs, k) => fs.forEach((f, g) => (f.ko = at(day0, k * days.length + flat[g][0], flat[g][1]))));
      const last = lastOf();
      FINALS.forEach(fd => (season.finals[fd.id].ko = at(last, after[fd.id], o.finals[fd.id])));
      out.from = r0; out.ko = Math.min(...rounds[r0].map(f => f.ko));
    }
  }
  const moves = o.moves || {}, lastRound = bneMidnight(Math.max(...season.fixtures.map(f => f.ko)));
  let shift = 0;
  for (const fd of FINALS) {
    const f = season.finals[fd.id], day = o.usualDays ? lastRound + fd.day * DAY : bneMidnight(f.ko);
    if (season.games[fd.id]) continue;
    if (moves[fd.id]) shift = dayMs(moves[fd.id]) - day;
    const ko = at(day + shift, 0, o.finals[fd.id]);
    if (!Number.isFinite(ko)) return { err: `The ${fd.name} needs a day.` };
    if (ko === f.ko) continue;
    if (ko <= now + MIN) return { err: `The ${fd.name} can't move to a time that has already gone.` };
    if (ko > lastRound + 90 * DAY) return { err: 'That\'s too far away: keep the finals within 90 days of round 10.' };
    f.ko = ko;
  }
  for (const id of Object.keys(o.one || {})) { const e = setGameTime(u, id, o.one[id], now); if (e) return { err: e }; }
  // A game moved on its own, or a last round that kept its old times, can run
  // later than the usual times say.
  let prev = Math.max(...season.fixtures.map(f => f.ko)), name = 'last game of round 10';
  for (const fd of FINALS) {
    const f = season.finals[fd.id];
    if (open(f) && f.ko < prev) return { err: `The ${fd.name} has to come after the ${name}.` };
    if (open(f) && prev + GAME_MINS * MIN > f.ko) return { err: `The ${name} would still be going when the ${fd.name} starts.` };
    prev = f.ko; name = fd.name;
  }
  if (!season.champion) season.next = seasonEnd(season);
  return out;
}
// One game to a new time of day (same day). Returns an error, or null.
function setGameTime(u, id, hhmm, now) {
  const season = seasonOf(u);
  const f = season.fixtures.find(x => x.id === id);
  if (!f || season.games[id] || f.ko <= now) return 'That game has already started.';
  if (!isTime(hhmm)) return 'That isn\'t a time.';
  const ko = at(bneMidnight(f.ko), 0, hhmm), name = `${D().BBL_TEAMS[f.home].short} v ${D().BBL_TEAMS[f.away].short}`;
  if (ko <= now + MIN) return `${name} can't move to a time that has already gone.`;
  // Neither side can be in another game, and the finals wait for round 10.
  const clash = season.fixtures.some(x => x !== f && [x.home, x.away].some(c => c === f.home || c === f.away) && Math.abs(x.ko - ko) < GAME_MINS * MIN)
    || ko + GAME_MINS * MIN > season.finals.Q.ko;
  if (clash) return `${name} would still be going when the next game starts. Pick an earlier time.`;
  f.ko = ko;
  return null;
}
// Pause: nothing new starts (games under way finish). Resume: everything
// not yet started moves back by whole days, keeping its start time, so the
// next game is still to come.
function pauseBBL(u, now) { if (!u.pause) u.pause = now; }
function daysToCatchUp(first, now) { return first > now + MIN ? 0 : Math.ceil((now + MIN - first) / DAY); }
function resumeBBL(u, now) {
  if (!u.pause) return;
  const from = u.pause;
  delete u.pause;
  if (u.mode === 'test') {
    const season = seasonOf(u), d = Math.max(0, now - from);
    season.fixtures.concat(FINALS.map(fd => season.finals[fd.id])).forEach(f => { if (!season.games[f.id] && f.ko >= from) f.ko += d; });
    if (season.next >= from) season.next += d;
    return;
  }
  const season = seasonOf(u);
  const open = season.fixtures.concat(FINALS.map(fd => season.finals[fd.id])).filter(f => !season.games[f.id]);
  if (!open.length) { if (season.next < now) season.next = now + MIN; return; }
  const k = daysToCatchUp(Math.min(...open.map(f => f.ko)), now);
  if (!k) return;
  open.forEach(f => (f.ko += k * DAY));
  season.next += k * DAY;
}
const bblClock = (u, now) => (u.pause ? Math.min(now, u.pause) : now);

// When a normal season starts: the next 4pm Brisbane that's at least an hour off.
function firstStart(now) {
  const day = bneMidnight(now);
  const today = at(day, 0, SLOTS[0]);
  return today - now > 60 * MIN ? day : day + DAY;
}

function createUniverse(opts) {
  const now = opts.now;
  const u = { v: 1, seed: opts.seed || String(Math.floor(Math.random() * 1e9)), mode: opts.mode || 'normal',
    startNow: !!opts.startNow, created: now, seasons: [], players: null, history: [] };
  u.players = seedPlayers(u.seed); u.bench = 1;
  const start = u.mode === 'test' || u.startNow ? now + MIN : firstStart(now);
  u.seasons.push(planSeason(u, 1, start));
  return u;
}

// ============================================================
// THE SIM: one innings, ball by ball
// ============================================================
// A delivery is one character: '0'-'6' runs off the bat, 'W' a wicket,
// 'w' a wide, 'a'-'g' a no ball plus 0-6 off the bat, 'l' a leg bye.
// Wickets and who bowled each over are stored alongside.
const BASE = { 0: 0.345, 1: 0.372, 2: 0.074, 3: 0.006, 4: 0.110, 6: 0.050, W: 0.052 };

function ballProbs(bat, bowl, over, aggro, ground, bt, wt, bf) {
  const d = (bat - bowl) / 20;
  const p = Object.assign({}, BASE);
  if (over < 6) { p[4] *= 1.2; p[6] *= 0.8; p.W *= 0.92; }
  else if (over < 15) { p[4] *= 0.85; p[6] *= 0.92; p[1] *= 1.1; p.W *= 0.95; }
  else { p[4] *= 1.12; p[6] *= 1.6; p.W *= 1.45; p[0] *= 0.85; }
  const sk = Math.exp(0.24 * d), wk = Math.exp(-0.3 * d);
  p[4] *= sk; p[6] *= sk * sk; p[2] *= Math.sqrt(sk); p.W *= wk;
  p[4] *= 1 + 0.35 * aggro; p[6] *= 1 + 0.55 * aggro; p.W *= 1 + 0.5 * aggro; p[0] *= 1 - 0.12 * aggro;
  p[4] *= ground; p[6] *= ground;
  if (bt) styleT20(p, bt, wt, bf);
  let tot = 0; for (const k in p) tot += p[k];
  for (const k in p) p[k] /= tot;
  return p;
}
// How the batter and bowler go about it (see PERSONALITIES). bf: balls the batter has faced.
function styleT20(p, bt, wt, bf) {
  const t = bt.tempo;
  p[4] *= 1 + 0.3 * t; p[6] *= Math.max(0.25, 1 + 0.6 * t); p[0] *= 1 - 0.1 * t; p[1] *= 1 - 0.05 * t; p.W *= 1 + 0.2 * t;
  p.W *= bf < 6 ? 1.12 + 0.25 * bt.nerves - 0.08 * bt.solid : bf > 25 ? 0.95 - 0.08 * bt.solid : 1 - 0.05 * bt.solid;
  p.W *= 1 + 0.12 * wt.strike;
  p[4] *= 1 + 0.05 * wt.strike - 0.08 * wt.econ; p[6] *= 1 + 0.05 * wt.strike - 0.08 * wt.econ; p[0] *= 1 + 0.05 * wt.econ;
}
// A player's rating for this ball: the phase of the innings and the occasion.
function t20Rating(pl, tr, k, over, big) {
  const phase = k === 'bat' ? (over < 6 ? tr.pp : over >= 15 ? tr.finish : 0) * 5
    : (over >= 15 ? tr.death * 6 : over < 4 && !pl.spin ? tr.newBall * 4 : 0) + (pl.bowl < 50 ? tr.golden * 6 : 0);
  return pl[k] + phase + (big ? 3 * tr.big : 0);
}
function pick(p, rng) {
  let x = rng();
  for (const k in p) { x -= p[k]; if (x <= 0) return k; }
  return '0';
}

// Who bowls each over: the best bowler for the phase who isn't on a
// spell's end, no more than four each, never two overs running.
function bowlingPlan(order, players, rng) {
  const quota = {};
  order.forEach(p => (quota[p] = 4));
  const plan = [];
  let last = null;
  for (let o = 0; o < OVERS; o++) {
    const rem = OVERS - o - 1;
    const ok = p => {
      if (p === last || quota[p] <= 0) return false;
      // Can the rest still be bowled with nobody bowling twice running?
      let cover = 0;
      order.forEach(q => { const left = quota[q] - (q === p ? 1 : 0); cover += Math.min(left, q === p ? Math.floor(rem / 2) : Math.ceil(rem / 2)); });
      return cover >= rem;
    };
    const mid = o >= 6 && o < 15;
    const score = p => {
      const pl = players[p];
      return pl.bowl + (pl.spin ? (mid ? 10 : -8) : (mid ? -5 : 6)) + rng() * 10;
    };
    let cands = order.filter(ok);
    if (!cands.length) cands = order.filter(p => p !== last && quota[p] > 0);
    if (!cands.length) cands = order.filter(p => quota[p] > 0);
    const p = cands.sort((a, b) => score(b) - score(a))[0];
    plan.push(p); quota[p]--; last = p;
  }
  return plan;
}

// Who's out, and how. Only the keeper stumps; the keeper takes the most catches.
function dismissal(rng, bowler, xi, keeper, players, striker, nonStriker) {
  const spin = players[bowler] && players[bowler].spin;
  const fielder = () => {
    const others = xi.filter(p => p !== bowler && p !== keeper);
    if (keeper && rng() < (spin ? 0.15 : 0.3)) return keeper;
    return others[Math.floor(rng() * others.length)];
  };
  const x = rng();
  if (x < 0.055) return { how: 'ro', f: fielder(), out: rng() < 0.6 ? striker : nonStriker };
  if (spin && keeper && x < 0.13) return { how: 'st', f: keeper, out: striker };
  if (x < 0.66) return { how: 'c', f: rng() < 0.05 ? bowler : fielder(), out: striker };
  if (x < 0.85) return { how: 'b', f: '', out: striker };
  return { how: 'lbw', f: '', out: striker };
}

// An innings: batting XI in order, the bowling side's XI, and the target
// (null batting first). Returns the stored innings.
function simInnings(rng, batXI, bowlXI, bowlKeeper, players, target, ground, big) {
  const bowlers = bowlXI.filter(p => p !== bowlKeeper).sort((a, b) => players[b].bowl - players[a].bowl).slice(0, 6);
  const plan = bowlingPlan(bowlers, players, rng);
  let balls = '', runs = 0, wkts = 0, legal = 0;
  let s = 0, ns = 1, next = 2;
  const wk = [], bf = batXI.map(() => 0);
  const probs = (o, aggro) => {
    const b = batXI[s], w = plan[o], bt = traitsOf(b, 't20', players[b]), wt = traitsOf(w, 't20', players[w]);
    return ballProbs(t20Rating(players[b], bt, 'bat', o, big), t20Rating(players[w], wt, 'bowl', o, big), o, aggro + 0.4 * bt.tempo, ground, bt, wt, bf[s]);
  };
  for (let o = 0; o < OVERS && wkts < 10; o++) {
    const bowler = plan[o];
    let inOver = 0;
    while (inOver < 6 && wkts < 10) {
      if (target != null && runs >= target) break;
      const ballsLeft = OVERS * 6 - legal;
      let aggro;
      if (target != null) {
        const rrr = (target - runs) / Math.max(1, ballsLeft) * 6;
        aggro = clamp((rrr - 8.5) / 4, -0.7, 1.6);
      } else aggro = o >= 15 ? 0.5 : o < 6 ? 0.15 : 0;
      if (wkts >= 7) aggro -= 0.35;
      const x = rng();
      if (x < 0.032) { balls += 'w'; runs += 1; continue; }
      if (x < 0.037) {
        const r = pick(probs(o, aggro), rng);
        const off = r === 'W' ? 0 : +r;
        balls += 'abcdefg'[off]; runs += 1 + off; bf[s]++;
        if (off % 2) [s, ns] = [ns, s];
        continue;
      }
      if (x < 0.052) { balls += 'l'; runs += 1; legal++; inOver++; bf[s]++; [s, ns] = [ns, s]; continue; }
      const r = pick(probs(o, aggro), rng);
      legal++; inOver++; bf[s]++;
      if (r === 'W') {
        const d = dismissal(rng, bowler, bowlXI, bowlKeeper, players, s, ns);
        balls += 'W'; wkts++;
        // [delivery, who's out (batting position), how, fielder]; the bowler is the over's.
        wk.push([balls.length - 1, d.out, d.how, d.f || '']);
        if (wkts < 10) { if (d.out === s) s = next++; else ns = next++; }
      } else {
        balls += r; runs += +r;
        if (+r % 2) [s, ns] = [ns, s];
      }
    }
    [s, ns] = [ns, s];
    if (target != null && runs >= target) break;
  }
  return { bat: batXI, bw: bowlers, plan: plan.map(p => bowlers.indexOf(p)).join(''), balls, wk };
}

// A Super Over: the best three batters, the best bowler, six balls or two wickets.
function superOver(rng, batXI, bowlXI, keeper, players, target) {
  const top = batXI.slice().sort((a, b) => players[b].bat - players[a].bat).slice(0, 3);
  const bowler = bowlXI.filter(p => p !== keeper).sort((a, b) => players[b].bowl - players[a].bowl)[0];
  let runs = 0, w = 0, s = 0;
  for (let b = 0; b < 6 && w < 2; b++) {
    if (target != null && runs >= target) break;
    const r = pick(ballProbs(players[top[s]].bat, players[bowler].bowl, 19, 1.2, 1), rng);
    if (r === 'W') { w++; s = 2; } else runs += +r;
  }
  return runs;
}

// A whole game, decided the moment it starts.
function simGame(u, season, id, home, away) {
  const rng = rngOf(`${u.seed}|${season.n}|${id}`);
  const P = u.players;
  const tossWin = rng() < 0.5 ? home : away;
  const batFirst = rng() < 0.62 ? (rng() < 0.5 ? tossWin : (tossWin === home ? away : home)) : tossWin;
  const bowlFirst = batFirst === home ? away : home;
  const ground = GROUND[home] || 1;
  const d = D(), xiFor = c => sideXI(u.sides, P, c, d.BBL_SQUADS[c]);
  const xiA = xiFor(batFirst), xiB = xiFor(bowlFirst);
  const keepA = sideKeeper(u.sides, P, batFirst, d.BBL_KEEPERS[batFirst], xiA), keepB = sideKeeper(u.sides, P, bowlFirst, d.BBL_KEEPERS[bowlFirst], xiB);
  const big = FINALS.some(f => f.id === id);
  const i1 = simInnings(rng, xiA, xiB, keepB, P, null, ground, big);
  const r1 = replay(i1).runs;
  const i2 = simInnings(rng, xiB, xiA, keepA, P, r1 + 1, ground, big);
  const g = { id, home, away, toss: tossWin, batFirst, inn: [i1, i2] };
  const r2 = replay(i2).runs;
  if (r1 === r2) {
    // Super Overs until someone wins one.
    for (let k = 0; k < 5; k++) {
      const a = superOver(rng, xiB, xiA, keepA, P, null);
      const b = superOver(rng, xiA, xiB, keepB, P, a + 1);
      if (a !== b || k === 4) { g.so = [a, b]; g.soWinner = b > a ? batFirst : bowlFirst; break; }
    }
  }
  return g;
}

// ============================================================
// REPLAY: an innings as far as delivery k
// ============================================================
// With ev (an array), also lists what happened and on which delivery k:
// { kind: 'bat' (a batter reaches m: 50, 100, ...), 'out', 'stand' (a
// partnership reaches m), 'haul' (a bowler reaches m wickets), 'hat' (a
// hat-trick), 'end' (the innings is over) }.
const MS = [50, 100, 150, 200, 250, 300], HAUL = [3, 4, 5, 6, 7, 8, 9, 10], STAND = [100, 150, 200, 250, 300];
function replay(inn, upto, ev) {
  const balls = inn.balls != null ? inn.balls : unpackBalls(inn.z);
  const n = upto == null ? balls.length : Math.min(upto, balls.length);
  const bat = inn.bat.map(p => ({ p, r: 0, b: 0, f4: 0, f6: 0, out: null, in: false }));
  const bw = {};
  const ex = { w: 0, nb: 0, b: 0, lb: 0 };
  const fow = [];
  let runs = 0, wkts = 0, legal = 0, s = 0, ns = 1, next = 2, wi = 0;
  let overRuns = 0, overLegal = 0;
  bat[0].in = bat[1].in = true;
  const bowlerOf = () => inn.bw[+inn.plan[Math.min(inn.plan.length - 1, Math.floor(legal / 6))]];
  let cur = null, partFrom = 0, partSeen = 0, wSeen = 0;
  const rSeen = ev ? bat.map(() => 0) : null, hSeen = {}, seq = {};
  const check = k => {
    const { c, bowler, cred } = cur;
    if (wkts > wSeen) {
      const fw = fow[fow.length - 1], b = bat.find(x => x.p === fw.p);
      ev.push({ k, kind: 'out', p: b.p, r: b.r, b: b.b, how: b.out.how, bw: b.out.bw, f: b.out.f, w: wkts, runs });
      wSeen = wkts; partFrom = runs; partSeen = 0;
    }
    bat.forEach((b, i) => {
      if (b.r <= rSeen[i]) return;
      MS.forEach(m => { if (rSeen[i] < m && b.r >= m) ev.push({ k, kind: 'bat', m, p: b.p, r: b.r, b: b.b }); });
      rSeen[i] = b.r;
    });
    const part = runs - partFrom;
    STAND.forEach(m => { if (partSeen < m && part >= m) ev.push({ k, kind: 'stand', m, r: part, ps: [bat[s].p, bat[ns].p] }); });
    partSeen = Math.max(partSeen, part);
    const f = bw[bowler];
    if (f) { const was = hSeen[bowler] || 0; HAUL.forEach(m => { if (was < m && f.w >= m) ev.push({ k, kind: 'haul', m, p: bowler, w: f.w, r: f.r }); }); hSeen[bowler] = f.w; }
    if (c === 'W' && cred) { seq[bowler] = (seq[bowler] || 0) + 1; if (seq[bowler] === 3) ev.push({ k, kind: 'hat', p: bowler }); }
    else if (c !== 'w' && 'abcdefg'.indexOf(c) < 0) seq[bowler] = 0;
  };
  for (let k = 0; k < n; k++) {
    const c = balls[k];
    if (ev && k > 0) check(k - 1);
    const bowler = bowlerOf();
    if (ev) cur = { c, bowler, cred: false };
    const f = bw[bowler] || (bw[bowler] = { p: bowler, balls: 0, m: 0, r: 0, w: 0 });
    if (c === 'w') { ex.w++; runs++; f.r++; overRuns++; continue; }
    const nb = 'abcdefg'.indexOf(c);
    if (nb >= 0) {
      ex.nb++; runs += 1 + nb; f.r += 1 + nb; overRuns += 1 + nb;
      bat[s].r += nb; bat[s].b++; if (nb === 4) bat[s].f4++; if (nb === 6) bat[s].f6++;
      if (nb % 2) [s, ns] = [ns, s];
      continue;
    }
    legal++; f.balls++; overLegal++;
    if (c === 'l') { ex.lb++; runs++; bat[s].b++; [s, ns] = [ns, s]; }
    else if (c === 'W') {
      const [, out, how, fld] = inn.wk[wi++];
      bat[s].b++;
      const outIdx = out === s || out === ns ? out : s;
      const credit = how !== 'ro';
      if (ev) cur.cred = credit;
      bat[outIdx].out = { how, bw: credit ? bowler : '', f: fld };
      wkts++;
      if (credit) f.w++;
      fow.push({ w: wkts, runs, p: bat[outIdx].p, over: legal });
      if (wkts < 10 && next < bat.length) {
        bat[next].in = true;
        if (outIdx === s) s = next++; else ns = next++;
      }
    } else {
      const r = +c;
      runs += r; f.r += r; overRuns += r;
      bat[s].r += r; bat[s].b++; if (r === 4) bat[s].f4++; if (r === 6) bat[s].f6++;
      if (r % 2) [s, ns] = [ns, s];
    }
    if (overLegal === 6) {
      if (overRuns === 0) f.m++;
      overRuns = 0; overLegal = 0;
      [s, ns] = [ns, s];
    }
  }
  const done = n >= balls.length;
  if (ev && n > 0) { check(n - 1); if (done) ev.push({ k: n - 1, kind: 'end', runs, wkts, dec: !!inn.dec }); }
  return { runs, wkts, legal, bat, bowl: Object.values(bw), ex, extras: ex.w + ex.nb + ex.b + ex.lb, fow, striker: s, nonStriker: ns,
    done, allOut: wkts >= 10, bowler: bowlerOf() };
}

// When each delivery is bowled: an over takes OVER_MINS, its deliveries
// spread evenly. Innings two starts BREAK_MINS after innings one ends.
const timesCache = new Map();
function inningsTimes(inn, start) {
  const key = inn.balls + '|' + start;
  if (timesCache.has(key)) return timesCache.get(key);
  const t = [];
  let legal = 0, k = 0;
  while (k < inn.balls.length) {
    const over = Math.floor(legal / 6);
    let j = k, l = 0;
    while (j < inn.balls.length && l < 6) { if ('wabcdefg'.indexOf(inn.balls[j]) < 0) l++; j++; }
    const len = j - k;
    for (let q = 0; q < len; q++) t.push(start + (over * OVER_MINS + (q + 1) * OVER_MINS / (len + 0.5)) * MIN);
    legal += l; k = j;
  }
  const out = { t, end: t.length ? t[t.length - 1] + 0.5 * MIN : start };
  if (timesCache.size > 400) timesCache.clear();
  timesCache.set(key, out);
  return out;
}
function gameClock(g, ko) {
  const a = inningsTimes(g.inn[0], ko);
  const s2 = a.end + BREAK_MINS * MIN;
  const b = inningsTimes(g.inn[1], s2);
  const end = b.end + (g.so ? 8 * MIN : 0);
  return { a, b, s2, end };
}

// Where a game is at time now: { phase: 'pre' | 'live' | 'break' | 'done', inn: [state, state], ... }
function gameAt(g, ko, now) {
  if (!g || now < ko) return { phase: 'pre' };
  const c = gameClock(g, ko);
  const count = (times) => { let k = 0; while (k < times.length && times[k] <= now) k++; return k; };
  if (now < c.a.end) {
    const s = replay(g.inn[0], count(c.a.t));
    return { phase: 'live', cur: 0, inn: [s, null], clock: c };
  }
  const s1 = replay(g.inn[0]);
  if (now < c.s2) return { phase: 'break', cur: 0, inn: [s1, null], clock: c };
  if (now < c.b.end) return { phase: 'live', cur: 1, inn: [s1, replay(g.inn[1], count(c.b.t))], clock: c };
  const s2 = replay(g.inn[1]);
  if (now < c.end) return { phase: 'super', cur: 1, inn: [s1, s2], clock: c };
  return { phase: 'done', cur: 1, inn: [s1, s2], clock: c, result: result(g, s1, s2) };
}

function result(g, s1, s2) {
  const A = g.batFirst, B = A === g.home ? g.away : g.home;
  if (s2.runs > s1.runs) return { winner: B, loser: A, margin: `by ${10 - s2.wkts} wicket${10 - s2.wkts === 1 ? '' : 's'}`, ballsLeft: OVERS * 6 - s2.legal };
  if (s1.runs > s2.runs) return { winner: A, loser: B, margin: `by ${s1.runs - s2.runs} run${s1.runs - s2.runs === 1 ? '' : 's'}` };
  return { winner: g.soWinner, loser: g.soWinner === A ? B : A, margin: 'in a Super Over', tie: true };
}

// ============================================================
// ADVANCE: simulate every game that has started
// ============================================================
function seasonOf(u) { return u.seasons[u.seasons.length - 1]; }
function finalsTeams(season, id, now) {
  const lad = ladder(season, Infinity).map(r => r.team);
  const res = k => season.games[k] && gameAt(season.games[k], season.finals[k].ko, Infinity).result;
  if (id === 'Q') return [lad[0], lad[1]];
  if (id === 'K') return [lad[2], lad[3]];
  if (id === 'C') { const q = res('Q'), k = res('K'); return [q ? q.loser : null, k ? k.winner : null]; }
  if (id === 'F') { const q = res('Q'), c = res('C'); return [q ? q.winner : null, c ? c.winner : null]; }
  return [null, null];
}
// The sides a final's card can name at `now`: a place is filled once the games
// that decide it are over, so nothing is given away while one is being played.
function finalSidesAt(season, id, now) {
  const g = season.games[id];
  if (g) return [g.home, g.away];
  const over = (k, ko) => !!season.games[k] && scoreOf(season.games[k], ko, now).phase === 'done';
  const need = { C: ['Q', 'K'], F: ['Q', 'C'] }[id];
  if (!need) return season.fixtures.every(f => over(f.id, f.ko)) ? finalsTeams(season, id, now) : [null, null];
  return finalsTeams(season, id, now).map((c, i) => (over(need[i], season.finals[need[i]].ko) ? c : null));
}
function advance(u, now) {
  let changed = false;
  for (;;) {
    const season = seasonOf(u);
    season.fixtures.forEach(f => {
      if (!season.games[f.id] && now >= f.ko) { season.games[f.id] = simGame(u, season, f.id, f.home, f.away); changed = true; }
    });
    FINALS.forEach(fd => {
      const f = season.finals[fd.id];
      if (season.games[fd.id] || now < f.ko) return;
      const [h, a] = finalsTeams(season, fd.id, now);
      if (!h || !a) return;
      season.games[fd.id] = simGame(u, season, fd.id, h, a);
      changed = true;
    });
    const fin = season.games.F;
    if (fin && !season.champion && now >= gameClock(fin, season.finals.F.ko).end) {
      const r = gameAt(fin, season.finals.F.ko, Infinity).result;
      season.champion = r.winner;
      u.history.push({ n: season.n, champion: r.winner, runnerUp: r.loser, minor: ladder(season, Infinity)[0].team });
      changed = true;
    }
    if (season.champion && now >= season.next) {
      nextSeason(u);
      changed = true;
      continue;
    }
    break;
  }
  return changed;
}
function nextSeason(u) {
  const season = seasonOf(u);
  driftPlayers(u.players, u.seed + '|drift' + season.n);
  // A finished season keeps its scores, scorecard stats and ladder, not every delivery.
  u.seasons.forEach(s => { if (!s.slim) { bankSeason(u, s); slimSeason(s); } });
  u.seasons.push(planSeason(Object.assign({}, u, { startNow: false }), season.n + 1, season.next));
}
// "Start tonight": which season could start today instead of on a later day,
// or null (one's under way, starts today anyway, or is paused).
function tonightSeason(u, now) {
  if (u.pause || u.mode === 'test') return null;
  const season = seasonOf(u);
  if (season.champion) return bneMidnight(season.next) > bneMidnight(now) ? season.n + 1 : null;
  if (Object.keys(season.games).length) return null;
  return bneMidnight(Math.min(...season.fixtures.map(f => f.ko))) > bneMidnight(now) ? season.n : null;
}
// Bring that season forward to today. The whole calendar comes with it, a day
// for a day. Round 1 games whose time has gone today start with the next one
// still to come, or in a minute if there isn't one.
function startTonight(u, now) {
  if (tonightSeason(u, now) == null) return false;
  const today = bneMidnight(now);
  if (seasonOf(u).champion) { seasonOf(u).next = today; nextSeason(u); }
  const season = seasonOf(u), finals = FINALS.map(fd => season.finals[fd.id]), all = season.fixtures.concat(finals);
  const back = bneMidnight(Math.min(...season.fixtures.map(f => f.ko))) - today;
  all.forEach(f => (f.ko -= back));
  season.next -= back;
  const gone = f => f.ko <= now + MIN;
  const left = season.fixtures.filter(f => f.ko < today + DAY && !gone(f)).map(f => f.ko);
  const ko = left.length ? Math.min(...left) : now + MIN;
  season.fixtures.filter(gone).forEach(f => (f.ko = ko));
  // A very late start could still be going when Round 2 begins: that waits a day.
  const r1 = Math.max(...season.fixtures.filter(f => f.r === 0).map(f => f.ko)), rest = all.filter(f => f.r !== 0);
  if (Math.min(...rest.map(f => f.ko)) < r1 + GAME_MINS * MIN) { rest.forEach(f => (f.ko += DAY)); season.next += DAY; }
  return true;
}
// A finished season keeps its ladder, its champion and its leading players,
// not every game.
function slimSeason(s) {
  const st = seasonStats(s, Infinity);
  const top = (list, key, n) => list.slice().sort((a, b) => b[key] - a[key]).slice(0, n);
  const bat = new Set(top(st.bat, 'r', 20).concat(top(st.bat, 'f6', 10)));
  s.stats = { bat: [...bat], bowl: top(st.bowl, 'w', 20) };
  s.table = ladder(s, Infinity);
  s.games = {};
  s.fixtures = [];
  s.slim = true;
}

// ============================================================
// LADDER AND STATS
// ============================================================
function scoreOf(g, ko, now) {
  if (g.slim) return { phase: 'done', inn: g.score.map(([runs, wkts, legal]) => ({ runs, wkts, legal, allOut: wkts >= 10 })), result: g.result };
  return gameAt(g, ko, now);
}
function ladder(season, now) {
  if (season.table && now === Infinity) return season.table;
  const T = {};
  D().BBL_CODES.forEach(c => (T[c] = { team: c, p: 0, w: 0, l: 0, nr: 0, pts: 0, rf: 0, bf: 0, ra: 0, bb: 0 }));
  season.fixtures.forEach(f => {
    const g = season.games[f.id];
    if (!g) return;
    const st = scoreOf(g, f.ko, now);
    if (st.phase !== 'done') return;
    const A = g.batFirst, B = A === g.home ? g.away : g.home;
    const [a, b] = st.inn;
    const ballsOf = x => (x.allOut ? OVERS * 6 : x.legal);
    T[A].rf += a.runs; T[A].bf += ballsOf(a); T[A].ra += b.runs; T[A].bb += ballsOf(b);
    T[B].rf += b.runs; T[B].bf += ballsOf(b); T[B].ra += a.runs; T[B].bb += ballsOf(a);
    T[A].p++; T[B].p++;
    T[st.result.winner].w++; T[st.result.winner].pts += 2; T[st.result.loser].l++;
  });
  const rows = Object.values(T);
  rows.forEach(r => { r.nrr = (r.bf ? r.rf * 6 / r.bf : 0) - (r.bb ? r.ra * 6 / r.bb : 0); });
  return rows.sort((x, y) => y.pts - x.pts || y.nrr - x.nrr || x.team.localeCompare(y.team));
}

function allGames(season) {
  return season.fixtures.map(f => ({ f, ko: f.ko, id: f.id }))
    .concat(FINALS.map(fd => ({ f: Object.assign({ final: fd }, season.finals[fd.id]), ko: season.finals[fd.id].ko, id: fd.id })));
}
function seasonStats(season, now) {
  if (season.stats && now === Infinity) return season.stats;
  const bat = {}, bowl = {};
  allGames(season).forEach(({ id, ko }) => {
    const g = season.games[id];
    if (!g || g.slim) return;
    const st = gameAt(g, ko, now);
    if (st.phase === 'pre') return;
    st.inn.forEach((s, k) => {
      if (!s) return;
      const team = k === 0 ? g.batFirst : (g.batFirst === g.home ? g.away : g.home);
      s.bat.forEach(b => {
        if (!b.in) return;
        const x = bat[b.p] || (bat[b.p] = { p: b.p, team, inn: 0, no: 0, r: 0, b: 0, hs: 0, hsNo: false, f50: 0, f100: 0, f6: 0 });
        x.inn++; x.r += b.r; x.b += b.b; x.f6 += b.f6;
        if (!b.out) x.no++;
        if (b.r > x.hs || (b.r === x.hs && !b.out)) { x.hs = b.r; x.hsNo = !b.out; }
        if (b.r >= 100) x.f100++; else if (b.r >= 50) x.f50++;
      });
      const other = team === g.home ? g.away : g.home;
      s.bowl.forEach(b => {
        const x = bowl[b.p] || (bowl[b.p] = { p: b.p, team: other, balls: 0, r: 0, w: 0, best: [0, 0] });
        x.balls += b.balls; x.r += b.r; x.w += b.w;
        if (b.w > x.best[0] || (b.w === x.best[0] && b.r < x.best[1])) x.best = [b.w, b.r];
      });
    });
  });
  return { bat: Object.values(bat), bowl: Object.values(bowl) };
}

// ============================================================
// TESTS: a WTC-style cycle, a whole Test in one day
// ============================================================
// Nine nations each play six series (three home, three away) of two to
// five Tests, worth 12 a win, 4 a draw, 6 a tie, ranked on percentage of
// points available. The top four play semi-finals and the winners the
// WTC Final, then a new cycle. Each Test runs 10am to 4pm Brisbane.
const TKEY = 'lp_universe_tests';
// A whole Test in one real day, 10am to 4pm Brisbane: each Test "day" is
// 90 overs in an hour (40 seconds an over) with three-minute lunch and tea
// breaks, then fifteen minutes for stumps before the next day.
const T_OVER_MINS = 0.6;
const T_DAY_OVERS = 90;
const T_SESSION = 30;
const T_BREAK_MINS = 3;
const T_START = '10:00';
const T_DAY_MINS = T_DAY_OVERS * T_OVER_MINS + 2 * T_BREAK_MINS;   // 60
const T_DAY_STEP = T_DAY_MINS + 15;                                 // 75: day 2 starts 11:15
const T_TEST_UNIT = (6 * T_DAY_STEP + 10) * MIN;   // test mode: Tests back to back
// WTC 2 onwards (c.fmt 2): a Test over three real days, two Test days a
// day: day 1 from 8am, day 2 from 12:20pm, days 3 and 4 the next day,
// day 5 (if it gets there) the morning after. An over takes two minutes,
// with lunch and tea, so a Test day is three hours forty. Pace changes that.
const T2_START = '08:00', T2_SECOND = '12:20';
const T2_PACE = {
  quick: { om: 1.2, lunch: 15, tea: 10, name: 'Quick', blurb: 'about 2h15 a Test day' },
  standard: { om: 2, lunch: 25, tea: 15, name: 'Standard', blurb: '3h40 a Test day' },
  long: { om: 2.8, lunch: 35, tea: 20, name: 'Long', blurb: 'about 5h a Test day' },
};
const T2_TESTMODE = { om: 0.1, lunch: 1, tea: 1 };
const paceMins = pc => T_DAY_OVERS * pc.om + pc.lunch + pc.tea;
const T2_ROUNDS = 10, T2_ROUND_DAYS = 7;   // two Tests a round: they start on days 0 and 3
const T_CODES = ['AUS', 'ENG', 'IND', 'NZ', 'SA', 'SL', 'PAK', 'WI', 'BAN'];
const T_GROUNDS = {
  AUS: ['Perth Stadium', 'The Gabba', 'Adelaide Oval', 'MCG', 'SCG'],
  ENG: ["Lord's", 'The Oval', 'Edgbaston', 'Headingley', 'Old Trafford'],
  IND: ['Wankhede, Mumbai', 'Eden Gardens, Kolkata', 'Chepauk, Chennai', 'Ahmedabad', 'Arun Jaitley, Delhi'],
  NZ: ['Basin Reserve', 'Hagley Oval', 'Seddon Park', 'Eden Park'],
  SA: ['Newlands', 'Wanderers', 'Kingsmead', 'SuperSport Park', "St George's Park"],
  SL: ['Galle', 'SSC, Colombo', 'P Sara Oval', 'Pallekele'],
  PAK: ['Rawalpindi', 'Gaddafi Stadium, Lahore', 'National Stadium, Karachi', 'Multan'],
  WI: ['Kensington Oval', "Queen's Park Oval", 'Sabina Park', 'Providence'],
  BAN: ['Mirpur', 'Chattogram', 'Sylhet'],
};
// How each country's pitches play: [pace, spin] wicket factors.
const T_PITCH = { AUS: [1.15, 0.85], ENG: [1.18, 0.82], NZ: [1.18, 0.82], SA: [1.15, 0.88], WI: [1.05, 1.0],
  IND: [0.85, 1.32], SL: [0.85, 1.32], PAK: [0.92, 1.2], BAN: [0.85, 1.3] };
const T_TROPHY = { 'AUS-ENG': 'The Ashes', 'AUS-IND': 'Border–Gavaskar Trophy', 'ENG-IND': 'Anderson–Tendulkar Trophy',
  'AUS-NZ': 'Trans-Tasman Trophy', 'IND-SA': 'Freedom Trophy', 'AUS-WI': 'Frank Worrell Trophy', 'ENG-SA': "Basil D'Oliveira Trophy",
  'AUS-SL': 'Warne–Muralitharan Trophy', 'AUS-PAK': 'Benaud–Qadir Trophy', 'ENG-WI': 'Richards–Botham Trophy',
  'SL-WI': 'Sobers–Tissera Trophy', 'NZ-SA': 'Tangiwai Shield' };
const T_BIG = new Set(['AUS', 'ENG', 'IND']);
const T_STRONG = new Set(['AUS', 'ENG', 'IND', 'SA', 'NZ']);
const T_SPIN = new Set(['Ravindra Jadeja', 'Washington Sundar', 'Kuldeep Yadav', 'Axar Patel', 'Keshav Maharaj', 'Simon Harmer',
  'Mehidy Hasan Miraz', 'Taijul Islam', 'Noman Ali', 'Sajid Khan', 'Abrar Ahmed', 'Salman Ali Agha', 'Prabath Jayasuriya',
  'Dhananjaya de Silva', 'Kamindu Mendis', 'Jomel Warrican', 'Roston Chase', 'Khary Pierre', 'Rachin Ravindra', 'Glenn Phillips',
  'Liam Patterson-White', 'Corey Rocchiccioli', 'Travis Head', 'Joe Root', 'Aiden Markram', 'Tharindu Rathnayake', 'Kavem Hodge',
  'Mominul Haque', 'Shan Masood']);
const T_BAT_STAR = { 'Joe Root': 4, 'Harry Brook': 4, 'Steve Smith': 4, 'Shubman Gill': 4, 'Yashasvi Jaiswal': 4, 'Travis Head': 3,
  'Kamindu Mendis': 5, 'Rachin Ravindra': 4, 'Daryl Mitchell': 4, 'Temba Bavuma': 4, 'Aiden Markram': 3, 'Babar Azam': 3,
  'Saud Shakeel': 3, 'Rishabh Pant': 1, 'KL Rahul': 3, 'Ben Duckett': 3, 'Tom Latham': 2, 'Pathum Nissanka': 3, 'Devon Conway': 2,
  'Mushfiqur Rahim': 2, 'Ravindra Jadeja': 4, 'Cameron Green': 2, 'Alex Carey': 3, 'Jamie Smith': 3, 'Dhananjaya de Silva': 2 };
const T_BOWL_STAR = { 'Jasprit Bumrah': 8, 'Pat Cummins': 6, 'Josh Hazlewood': 5, 'Kagiso Rabada': 6, 'Mitchell Starc': 5,
  'Scott Boland': 5, 'Matt Henry': 6, 'Marco Jansen': 5, 'Jofra Archer': 5, 'Gus Atkinson': 5, 'Ravindra Jadeja': 5,
  'Shaheen Shah Afridi': 4, 'Mohammed Siraj': 4, 'Kuldeep Yadav': 4, 'Keshav Maharaj': 4, 'Prabath Jayasuriya': 4,
  'Kyle Jamieson': 4, 'Noman Ali': 3, 'Taijul Islam': 3, 'Mehidy Hasan Miraz': 3, 'Jayden Seales': 3, 'Shamar Joseph': 3,
  'Lungi Ngidi': 3, 'Simon Harmer': 3, 'Will O\'Rourke': 3, 'Abrar Ahmed': 2, 'Sajid Khan': 2 };
// Where a side sits against the pack, on top of its players.
const T_TEAM = { AUS: 3, IND: 2, ENG: 2, SA: 2, NZ: 1, SL: 0, PAK: -1, WI: -2, BAN: -2 };
const T_REAL_RATING = code => ({ bat: 50 + 5 * T_TEAM[code], bowl: 50 + 5 * T_TEAM[code] });
// Starting points, like the AFL and NRL Universes.
function testRatings(preset, seed) {
  const out = {};
  if (preset === 'level') T_CODES.forEach(c => (out[c] = { bat: 50, bowl: 50 }));
  else if (preset === 'random') {
    const rng = rngOf('trate|' + seed);
    const vals = shuffle(T_CODES.map(c => T_TEAM[c]), rng);
    T_CODES.forEach((c, i) => {
      const v = 50 + 5 * vals[i];
      out[c] = { bat: Math.round(clamp(v + gauss(rng) * 4, 30, 70)), bowl: Math.round(clamp(v + gauss(rng) * 4, 30, 70)) };
    });
  } else T_CODES.forEach(c => (out[c] = T_REAL_RATING(c)));
  return out;
}

function TD() { return window.Cricket.data; }
function seedTestPlayers(seed, ratings) {
  const d = TD();
  const rng = rngOf(seed + '|tplayers');
  const players = {};
  const BAT = [72, 71, 76, 75, 70, 64, 56, 44, 36, 28, 24];
  T_CODES.forEach(code => {
    const squad = d.TEST_SQUADS[code];
    const keeper = d.TEST_KEEPERS[code];
    const xi = squad.slice(0, 11);
    const bowlers = xi.filter(p => p !== keeper).slice(-5);
    const sixth = xi.filter(p => p !== keeper && !bowlers.includes(p)).slice(-1)[0];
    squad.forEach((p, i) => {
      if (players[p]) return;
      let bat = i < 11 ? BAT[i] : 52 + rng() * 12;
      let bowl = i < 11 ? (bowlers.includes(p) ? 64 : p === sixth ? 48 : 24) : (rng() < 0.5 ? 56 : 28);
      // A nation's batting and bowling ratings: 50 is an average side, and
      // every 5 is a point on each player.
      const r = (ratings && ratings[code]) || T_REAL_RATING(code);
      bat += gauss(rng) * 3 + (T_BAT_STAR[p] || 0) + (r.bat - 50) / 5;
      bowl += (bowl > 40 ? gauss(rng) * 3 : 0) + (T_BOWL_STAR[p] || 0) + (bowl > 40 ? (r.bowl - 50) / 5 : 0);
      bat = Math.round(clamp(bat, 18, 94)); bowl = Math.round(clamp(bowl, 15, 94));
      players[p] = { team: code, bat, bowl, bat0: bat, bowl0: bowl, spin: T_SPIN.has(p) };
    });
  });
  settleBench(players, d.TEST_SQUADS, [T_BAT_STAR, T_BOWL_STAR]);
  return players;
}

// --- deliveries, packed: a run of 3 to 21 dots is one letter D..V (W is a wicket).
const RUN_CH = 'DEFGHIJKLMNOPQRSTUV';
function packBalls(s) {
  return s.replace(/0{3,}/g, m => {
    let out = '', n = m.length;
    while (n >= 3) { const k = Math.min(21, n); out += RUN_CH[k - 3]; n -= k; }
    return out + '0'.repeat(n);
  });
}
const unpackCache = new Map();
function unpackBalls(z) {
  if (unpackCache.has(z)) return unpackCache.get(z);
  const s = z.replace(/[D-V]/g, c => '0'.repeat(RUN_CH.indexOf(c) + 3));
  if (unpackCache.size > 300) unpackCache.clear();
  unpackCache.set(z, s);
  return s;
}

// --- one ball in a Test
const T_BASE = { 0: 0.745, 1: 0.138, 2: 0.034, 3: 0.007, 4: 0.071, 6: 0.0045, W: 0.0148 };
let T_EARLY = 1.12, T_SET = 0.95;      // wicket chances for a new batter, and one who's in
// Sides are closer than their players say (about half the gap goes), and
// each brings its own form to a Test: no result is a given.
let T_PULL = 0.55, T_FORM = 1, T_HOME = 1.8;
// Rain: a washed-out day, a day that loses some overs. Chasing: give up and
// bat for the draw above this rate (or the second, five down). Fight: a
// side well behind digs in, but not in the last innings.
let T_RAIN = [0.03, 0.2], T_BLOCK = [5.4, 4.2], T_FIGHT = 5, T_SURFACE = 0.3;
// The last innings is the hardest: the pitch wears from day 3 on (per day),
// and a big target brings its own pressure (the most it adds, and the target
// it starts from).
let T_WEAR = 0.06, T_CHASE = [0.22, 130];
// The lead a captain wants before declaring, by the overs left. Enough to be
// safe, with time to take ten wickets; short of both, they bat on.
const T_DECLARE = [[40, 230], [60, 270], [80, 310], [100, 350], [130, 390], [170, 430], [250, 480]];
function declareLead(left) {
  const t = T_DECLARE;
  if (left < t[0][0]) return Infinity;   // too late to bowl anyone out
  for (let i = 1; i < t.length; i++) if (left <= t[i][0]) {
    const [x0, y0] = t[i - 1], [x1, y1] = t[i];
    return y0 + (y1 - y0) * (left - x0) / (x1 - x0);
  }
  return t[t.length - 1][1];
}
function testBallProbs(bat, bowl, ctx) {
  const d = (bat - bowl) / 20;
  const p = Object.assign({}, T_BASE);
  const sk = Math.exp(0.2 * d);
  p[4] *= sk; p[6] *= sk; p[1] *= Math.sqrt(sk); p[2] *= Math.sqrt(sk);
  p.W *= Math.exp(-0.42 * d) * ctx.wf;
  const a = ctx.aggro;
  if (a >= 0) { p[4] *= 1 + 0.6 * a; p[6] *= 1 + 1.4 * a; p[1] *= 1 + 0.35 * a; p[2] *= 1 + 0.3 * a; p.W *= 1 + 0.5 * a; p[0] *= 1 - 0.15 * a; }
  else { p[4] *= 1 + 0.6 * a; p[6] *= 1 + 0.9 * a; p[1] *= 1 + 0.3 * a; p.W *= 1 + 0.62 * a; }
  if (ctx.bt) {
    const bt = ctx.bt, wt = ctx.wt, bf = ctx.bf;
    // Batting for a draw, even the dashers mostly dig in.
    const t = bt.tempo * (a < -0.5 ? 0.35 : 1);
    p[4] *= 1 + 0.55 * t; p[6] *= Math.max(0.2, 1 + 1.6 * t); p[1] *= 1 + 0.12 * t; p[2] *= 1 + 0.12 * t; p[0] *= 1 - 0.1 * t; p.W *= 1 + 0.35 * t;
    // Getting in is the hard part; batting all day wears anyone down.
    p.W *= bf < 10 ? T_EARLY + 0.3 * bt.nerves - 0.1 * bt.solid : bf < 30 ? 1.05 : bf < 220 ? T_SET - 0.12 * bt.solid : 1.25 - 0.1 * bt.solid;
    p.W *= 1 + 0.14 * wt.strike + 0.03 * wt.econ;
    p[4] *= 1 + 0.06 * wt.strike - 0.1 * wt.econ; p[1] *= 1 - 0.08 * wt.econ; p[2] *= 1 - 0.08 * wt.econ;
  }
  let tot = 0; for (const k in p) tot += p[k];
  for (const k in p) p[k] /= tot;
  return p;
}

// The clock of a Test in over slots: each day holds 90 less any lost to rain.
function dayCaps(lost) { return lost.map(l => T_DAY_OVERS - l); }
function slotDay(slot, caps) {
  let d = 0, s = slot;
  while (d < caps.length - 1 && s >= caps[d]) { s -= caps[d]; d++; }
  return [d, s];
}

// A whole Test. Returns { home, away, toss, lost, inn: [...], followOn, result }.
function simTest(players, seed, home, away, opts) {
  const rng = rngOf(seed);
  const d = TD();
  // Rain and bad light: most days are full, some lose a session or more, a few are washed out.
  const lost = [0, 1, 2, 3, 4].map(() => { const x = rng(); return x < T_RAIN[0] ? 90 : x < T_RAIN[1] ? Math.round(15 + rng() * 45) : 0; });
  if (opts && opts.final) lost.push(0);   // the Final has a reserve day: only used for overs lost
  const caps = dayCaps(lost);
  if (opts && opts.final) caps[5] = Math.min(T_DAY_OVERS, lost.reduce((s, l) => s + l, 0));
  const total = caps.reduce((s, c) => s + c, 0);
  const neutral = opts && opts.neutral;
  const [pace, spin] = neutral ? [1.1, 0.92] : T_PITCH[home] || [1, 1];
  // This pitch: a road, a minefield or in between, for both sides.
  const surface = Math.exp(gauss(rng) * T_SURFACE);
  const toss = rng() < 0.5 ? home : away;
  const batFirst = rng() < 0.75 ? toss : (toss === home ? away : home);
  const other = c => (c === home ? away : home);
  const sides = opts && opts.sides, elevens = {};
  const xi = c => elevens[c] || (elevens[c] = sideXI(sides, players, c, d.TEST_SQUADS[c]));
  const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const strength = c => { const x = xi(c); return mean(x.slice(0, 7).map(p => players[p].bat)) + mean(x.map(p => players[p].bowl).sort((a, b) => b - a).slice(0, 5)); };
  const pull = (strength(home) - strength(away)) * T_PULL / 4;
  const adj = { [home]: { bat: -pull + gauss(rng) * T_FORM, bowl: -pull + gauss(rng) * T_FORM }, [away]: { bat: pull + gauss(rng) * T_FORM, bowl: pull + gauss(rng) * T_FORM } };
  const big = !!(opts && opts.big);
  const rating = (p, k, c) => players[p][k] + adj[c][k] + (c === home && !neutral ? T_HOME : 0) + (big ? 3 * traitsOf(p, 'test', players[p]).big : 0);
  let slot = 0;
  const inns = [];
  const totals = [];
  let followOn = false;
  // Some captains are braver than others, and all of them want more on a road.
  const nerve = clamp(gauss(rngOf(seed + '|declare')) * 15, -25, 35) + clamp((1 - surface) * 180, -40, 90);

  function innings(k, bat, target) {
    const bowl = other(bat);
    const batXI = xi(bat).slice(), bowlXI = xi(bowl), keeper = sideKeeper(sides, players, bowl, d.TEST_KEEPERS[bowl], bowlXI);
    const bowlers = bowlXI.filter(p => p !== keeper).sort((a, b) => players[b].bowl - players[a].bowl).slice(0, 6);
    const start = slot;
    let balls = '', runs = 0, wkts = 0, legal = 0, s = 0, ns = 1, next = 2;
    const wk = [], plan = [], bf = batXI.map(() => 0);
    // Two ends, each with a bowler in a spell.
    const ends = [null, null], spell = [0, 0], spellLen = [0, 0], today = {}, lastOff = {}, match = opts.bowled || (opts.bowled = {});
    let dec = false;
    const lead = () => {
      const mine = totals.reduce((acc, t, j) => acc + (inns[j].team === bat ? t : 0), 0) + runs;
      const theirs = totals.reduce((acc, t, j) => acc + (inns[j].team !== bat ? t : 0), 0);
      return mine - theirs;
    };
    let o = 0;
    while (wkts < 10 && slot < total) {
      if (target != null && runs >= target) break;
      const [day, inDay] = slotDay(slot, caps);
      if (inDay === 0) { for (const p in today) today[p] = 0; }
      const end = o % 2;
      const ballAge = o >= 80 ? o - 80 : o;
      const newBall = ballAge < 15;
      // Change the bowler at this end at the end of a spell (or for the new ball).
      if (!ends[end] || spell[end] >= spellLen[end] || o === 80 || inDay === 0 && spell[end] > 3) {
        const score = p => {
          const pl = players[p];
          const fit = pl.spin ? (newBall ? -14 : day * 2) * spin : (newBall ? 12 : 0) * pace;
          const tired = (today[p] || 0) * (pl.spin ? 0.9 : 2.4) + (match[p] || 0) * 0.12;
          const rested = lastOff[p] != null && o - lastOff[p] < 4 ? -25 : 0;
          return pl.bowl + fit - tired + rested + rng() * 12;
        };
        const cands = bowlers.filter(p => p !== ends[1 - end]);
        const pickB = cands.sort((a, b) => score(b) - score(a))[0];
        if (ends[end] && ends[end] !== pickB) lastOff[ends[end]] = o;
        ends[end] = pickB; spell[end] = 0;
        spellLen[end] = players[pickB].spin ? 6 + Math.floor(rng() * 7) : 4 + Math.floor(rng() * 4);
      }
      const bowler = ends[end];
      plan.push(bowlers.indexOf(bowler));
      spell[end]++; today[bowler] = (today[bowler] || 0) + 1; match[bowler] = (match[bowler] || 0) + 1;
      // How they bat this over.
      const remaining = total - slot;
      let aggro = 0;
      if (target != null) {
        const need = target - runs;
        const rpo = need / Math.max(1, remaining);
        // Out of reach: bat for the draw.
        aggro = rpo > T_BLOCK[0] || (wkts >= 5 && rpo > T_BLOCK[1]) ? -0.9 : rpo > 4.2 ? 0.8 : rpo > 3.2 ? 0.5 : rpo > 2.4 ? 0.15 : 0;
      } else if (k === 2 && lead() > 250) aggro = 0.9;   // quick runs before a declaration
      else if (k === 2 && lead() > 120) aggro = 0.5;
      else if (k === 0 && runs > 380) aggro = 0.35;
      const wt = traitsOf(bowler, 'test', players[bowler]);
      const fightNow = lead() < -150;
      const wf = (players[bowler].spin ? spin * 0.92 * (1 + 0.05 * day) : pace) * (newBall ? 1.3 * (1 + 0.15 * wt.newBall) : ballAge > 50 && !players[bowler].spin ? 0.85 : 0.95)
        * (players[bowler].bowl < 50 ? 1 + 0.35 * wt.golden : 1) * surface
        * (1 + T_WEAR * Math.max(0, day - 1)) * (target != null ? 1 + clamp((target - T_CHASE[1]) / 250, 0, 1) * T_CHASE[0] : 1);
      let inOver = 0;
      while (inOver < 6 && wkts < 10) {
        if (target != null && runs >= target) break;
        const x = rng();
        const ctx = { aggro, wf, bt: traitsOf(batXI[s], 'test', players[batXI[s]]), wt, bf: bf[s] };
        const lift = k > 0 && target == null && fightNow ? T_FIGHT : 0;
        if (x < 0.006) { balls += 'w'; runs += 1; continue; }
        if (x < 0.011) {
          const r = pick(testBallProbs(rating(batXI[s], 'bat', bat) + lift, rating(bowler, 'bowl', bowl), ctx), rng);
          const off = r === 'W' ? 0 : +r;
          balls += 'abcdefg'[off]; runs += 1 + off; bf[s]++;
          if (off % 2) [s, ns] = [ns, s];
          continue;
        }
        if (x < 0.024) { balls += 'l'; runs += 1; legal++; inOver++; bf[s]++; [s, ns] = [ns, s]; continue; }
        const r = pick(testBallProbs(rating(batXI[s], 'bat', bat) + lift, rating(bowler, 'bowl', bowl), ctx), rng);
        legal++; inOver++; bf[s]++;
        if (r === 'W') {
          const dm = dismissal(rng, bowler, bowlXI, keeper, players, s, ns);
          if (dm.how === 'ro' && rng() < 0.55) dm.how = 'c';   // fewer run-outs in Tests
          balls += 'W'; wkts++;
          wk.push([balls.length - 1, dm.out, dm.how, dm.how === 'b' || dm.how === 'lbw' ? '' : dm.f || '']);
          if (wkts < 10) { if (dm.out === s) s = next++; else ns = next++; }
        } else {
          balls += r; runs += +r;
          if (+r % 2) [s, ns] = [ns, s];
        }
      }
      [s, ns] = [ns, s];
      slot++; o++;
      if (target != null && runs >= target) break;
      if (wkts >= 10) break;
      // Declare?
      const left = total - slot;
      const L = lead();
      if (k === 0 && wkts < 9 && (runs >= opts.dec1 || (runs >= 400 && o >= 150))) { dec = true; break; }
      if (k === 1 && wkts < 9 && L >= 150 && runs >= 520) { dec = true; break; }
      if (k === 2 && wkts < 9 && L >= declareLead(left) + nerve) { dec = true; break; }
    }
    const inn = { team: bat, s0: start, bat: batXI, bw: bowlers, plan: plan.join(''), z: packBalls(balls), wk, dec };
    inns.push(inn);
    totals.push(runs);
    slot += 2;   // changeover between innings
    return { runs, wkts };
  }

  opts = Object.assign({ dec1: 470 + Math.round(rng() * 140) }, opts || {});
  const A = batFirst, B = other(batFirst);
  const r1 = innings(0, A, null);
  let r2 = null, r3 = null, r4 = null;
  if (slot < total) r2 = innings(1, B, null);
  if (r2 && slot < total) {
    const trail = r1.runs - r2.runs;
    followOn = trail >= 200 && rng() < (total - slot < 200 ? 0.85 : 0.55);
    r3 = innings(2, followOn ? B : A, null);
  }
  if (r3 && slot < total) {
    const third = inns[2].team, fourth = other(third);
    const tFor = c => totals.reduce((acc, t, j) => acc + (inns[j].team === c ? t : 0), 0);
    const target = tFor(third) - tFor(fourth) + 1;
    if (target > 0) r4 = innings(3, fourth, target);
  }
  const g = { home, away, toss, batFirst: A, lost, caps, followOn, inn: inns };
  g.result = testResult(g);
  return g;
}

function ballsOf(inn) { return inn.balls != null ? inn.balls : unpackBalls(inn.z); }

// Who won: by an innings, by runs, by wickets; or drawn.
function testResult(g, states) {
  const st = states || g.inn.map(i => replay(i));
  const tot = c => st.reduce((acc, s, j) => acc + (g.inn[j].team === c ? s.runs : 0), 0);
  const n = g.inn.length;
  const A = g.batFirst, B = A === g.home ? g.away : g.home;
  const last = n ? g.inn[n - 1].team : null;
  const lastS = st[n - 1];
  const totalSlots = g.caps.reduce((s, c) => s + c, 0);
  if (n === 4) {
    const chaser = last, other = chaser === A ? B : A;
    if (tot(chaser) > tot(other)) return { winner: chaser, loser: other, margin: `by ${10 - lastS.wkts} wicket${10 - lastS.wkts === 1 ? '' : 's'}` };
    if (lastS.allOut && tot(chaser) === tot(other)) return { tie: true, margin: 'Match tied' };
    if (lastS.allOut) return { winner: other, loser: chaser, margin: `by ${tot(other) - tot(chaser)} runs` };
    return { draw: true, margin: 'Match drawn' };
  }
  if (n === 3) {
    const third = g.inn[2].team, other = third === A ? B : A;
    // Batting third and still behind when bowled out: beaten by an innings.
    if (st[2].allOut && tot(third) < tot(other)) return { winner: other, loser: third, margin: `by an innings and ${tot(other) - tot(third)} runs` };
  }
  return { draw: true, margin: 'Match drawn' };
}

// When each delivery of a Test is bowled. Day d starts at dayStart(d).
// dayStart(d) is when Test day d starts; dayStart.om / .lunch / .tea its pace.
const omOf = ds => ds.om || T_OVER_MINS;
const breaksTo = (ds, s) => (s >= T_SESSION ? (ds.lunch != null ? ds.lunch : T_BREAK_MINS) : 0) + (s >= 2 * T_SESSION ? (ds.tea != null ? ds.tea : T_BREAK_MINS) : 0);
const dayMinsOf = ds => T_DAY_OVERS * omOf(ds) + breaksTo(ds, T_DAY_OVERS);
function testTimes(g, dayStart) {
  const caps = g.caps, om = omOf(dayStart);
  const overTime = slot => {
    const [d, s] = slotDay(slot, caps);
    return dayStart(d) + (s * om + breaksTo(dayStart, s)) * MIN;
  };
  return g.inn.map(inn => {
    const balls = ballsOf(inn);
    const t = [];
    let legal = 0, k = 0, o = 0;
    while (k < balls.length) {
      let j = k, l = 0;
      while (j < balls.length && l < 6) { if ('wabcdefg'.indexOf(balls[j]) < 0) l++; j++; }
      const len = j - k, t0 = overTime(inn.s0 + o);
      for (let q = 0; q < len; q++) t.push(t0 + (q + 1) * om / (len + 0.5) * MIN);
      legal += l; k = j; o++;
    }
    return { t, end: t.length ? t[t.length - 1] + Math.min(0.5, om / 2) * MIN : overTime(inn.s0) };
  });
}
// When Test day d stops (rain included).
function dayClose(g, ds, d) { return ds(d) + (g.caps[d] ? (g.caps[d] * omOf(ds) + breaksTo(ds, g.caps[d] - 1)) * MIN : 0); }
function testEnd(g, dayStart) {
  const tt = testTimes(g, dayStart);
  const last = tt[tt.length - 1];
  if (!g.result.draw) return last.end;
  // A draw runs to the close of the last day with play.
  let d = g.caps.length - 1;
  while (d > 0 && !g.caps[d]) d--;
  const close = dayStart(d) + (g.caps[d] * omOf(dayStart) + breaksTo(dayStart, Math.max(0, g.caps[d] - 1))) * MIN;
  return Math.max(last.end, close);
}

// Where a Test is at `now`: innings states, the day, and what's happening.
function testAt(g, dayStart, now) {
  if (!g || now < dayStart(0)) return { phase: 'pre' };
  const tt = testTimes(g, dayStart);
  const end = testEnd(g, dayStart);
  const done = now >= end;
  const inn = g.inn.map((inn, j) => {
    let n = 0; const t = tt[j].t; while (n < t.length && t[n] <= now) n++;
    return n || done ? replay(inn, done ? null : n) : null;
  });
  let cur = -1;
  inn.forEach((s, j) => { if (s) cur = j; });
  let day = 0;
  while (day < g.caps.length - 1 && now >= dayStart(day + 1)) day++;
  if (done) return { phase: 'done', inn, cur, day, result: g.result };
  const dayClose = dayStart(day) + dayMinsOf(dayStart) * MIN;
  const om = omOf(dayStart), lb = breaksTo(dayStart, T_SESSION), tb = breaksTo(dayStart, 2 * T_SESSION) - lb;
  const s = cur >= 0 ? inn[cur] : null;
  let phase = 'live', note = '';
  if (!g.caps[day]) { phase = 'stumps'; note = `Day ${day + 1}: no play, rain`; }
  else if (now >= dayClose) { phase = 'stumps'; note = `Stumps, day ${day + 1}`; }
  else if (s && !s.done) {
    // Between sessions?
    const mins = (now - dayStart(day)) / MIN;
    const lunch = T_SESSION * om, tea = 2 * T_SESSION * om + lb;
    if (mins >= lunch && mins < lunch + lb) { phase = 'break'; note = 'Lunch'; }
    else if (mins >= tea && mins < tea + tb) { phase = 'break'; note = 'Tea'; }
  } else if (s && s.done && cur < g.inn.length - 1) { phase = 'break'; note = 'Innings break'; }
  if (phase === 'live' && g.lost[day] && now >= dayStart(day) + ((T_DAY_OVERS - g.lost[day]) * om + lb + tb) * MIN - 1) {
    phase = 'stumps'; note = `Rain: stumps, day ${day + 1}`;
  }
  return { phase, note, inn, cur, day };
}

// --- the cycle
// Nine sides, six opponents each: every pair but the nine of a random ring
// (never the Ashes or the other big ones), oriented so each side has three
// home and three away series.
function cyclePairs(rng) {
  const marquee = new Set(['AUS-ENG', 'AUS-IND', 'ENG-IND']);
  const key = (a, b) => [a, b].sort().join('-');
  let ring;
  for (let tries = 0; tries < 500; tries++) {
    ring = shuffle(T_CODES, rng);
    if (ring.every((c, i) => !marquee.has(key(c, ring[(i + 1) % ring.length])))) break;
  }
  const skip = new Set(ring.map((c, i) => key(c, ring[(i + 1) % ring.length])));
  const adj = {};
  T_CODES.forEach(c => (adj[c] = []));
  for (let i = 0; i < T_CODES.length; i++) for (let j = i + 1; j < T_CODES.length; j++) {
    const a = T_CODES[i], b = T_CODES[j];
    if (!skip.has(key(a, b))) { adj[a].push(b); adj[b].push(a); }
  }
  // Walk an Euler circuit: each step is home -> away, so in = out = 3.
  const used = new Set(), pairs = [];
  const stack = [T_CODES[0]];
  const left = {}; T_CODES.forEach(c => (left[c] = shuffle(adj[c], rng)));
  const path = [];
  while (stack.length) {
    const v = stack[stack.length - 1];
    while (left[v].length && used.has(key(v, left[v][left[v].length - 1]))) left[v].pop();
    if (left[v].length) { const w = left[v].pop(); used.add(key(v, w)); stack.push(w); path.push([v, w]); }
    else stack.pop();
  }
  path.forEach(([h, a]) => pairs.push([h, a]));
  return pairs;
}
function seriesLength(h, a, rng) {
  const k = [h, a].sort().join('-');
  if (k === 'AUS-ENG' || k === 'AUS-IND' || k === 'ENG-IND') return 5;
  if (T_STRONG.has(h) && T_STRONG.has(a)) return rng() < 0.5 ? 3 : 4;
  if (T_BIG.has(h) || T_BIG.has(a)) return rng() < 0.6 ? 3 : 2;
  return rng() < 0.65 ? 2 : 3;
}

// A cycle's plan, in "day units": a real day, or a short block in test mode.
function planCycle(T, n, startMs) {
  const rng = rngOf(T.seed + '|cycle' + n);
  const pairs = shuffle(cyclePairs(rng), rng);
  const free = {};
  T_CODES.forEach(c => (free[c] = 0));
  // A Test takes one day; the next in a series is two days later, and a
  // side gets two clear days between series. Fill the calendar greedily: always schedule
  // the series that can start soonest (longer ones first on a tie).
  const todo = pairs.map(([home, away], i) => ({ i, home, away, len: seriesLength(home, away, rng) }));
  const series = [];
  while (todo.length) {
    todo.sort((a, b) => Math.max(free[a.home], free[a.away]) - Math.max(free[b.home], free[b.away]) || b.len - a.len);
    const x = todo.shift();
    const start = Math.max(free[x.home], free[x.away]);
    const grounds = shuffle(T_GROUNDS[x.home], rng);
    const tests = [];
    for (let k = 0; k < x.len; k++) tests.push({ id: `c${n}s${x.i + 1}t${k + 1}`, day: start + k * 2, venue: grounds[k % grounds.length] });
    free[x.home] = free[x.away] = start + x.len * 2 + 1;
    series.push({ id: `c${n}s${x.i + 1}`, home: x.home, away: x.away, trophy: T_TROPHY[[x.home, x.away].sort().join('-')] || '', tests });
  }
  series.sort((a, b) => a.tests[0].day - b.tests[0].day);
  const lastDay = Math.max(...series.map(s => s.tests[s.tests.length - 1].day));
  // Top four: semi-finals 1st v 4th and 2nd v 3rd at the higher seed's
  // home, then the Final at a neutral ground.
  const semiDay = lastDay + 4, finalDay = semiDay + 4;
  return { n, start: startMs, unit: T.mode === 'test' ? T_TEST_UNIT : DAY, series,
    semis: [{ id: `c${n}sf1`, day: semiDay, seeds: [0, 3] }, { id: `c${n}sf2`, day: semiDay, seeds: [1, 2] }],
    final: { id: `c${n}final`, day: finalDay, venue: n % 2 ? "Lord's" : 'The Oval' },
    games: {}, nextDay: finalDay + 7, champion: null };
}
// The first WTC 2 cycles (no c.series[].legs) were ten rounds of two-Test series. Rounds 1 to 9 are a round
// robin (everyone plays everyone once, one nation sits each round out).
// Round 10 is the decider round: the table pairs off, 1st v 2nd, 3rd v
// 4th, 5th v 6th, 7th v 8th, the higher side at home. Then semi-finals
// (1st v 4th, 2nd v 3rd) and the Final, each three days.
function roundRobin(rng) {
  const home = hostOrder(rng);
  const t = shuffle(T_CODES, rng).concat([null]);
  const n = t.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const ring = [t[0]].concat(t.slice(1).slice(r).concat(t.slice(1).slice(0, r)));
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i], b = ring[n - 1 - i];
      if (a && b) pairs.push(home.has(a + '>' + b) ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
  }
  return shuffle(rounds, rng);
}
// Who hosts whom: an Euler circuit round every pair, so each nation has
// four home series and four away.
function hostOrder(rng) {
  const left = {};
  T_CODES.forEach(c => (left[c] = shuffle(T_CODES.filter(x => x !== c), rng)));
  const used = new Set(), home = new Set(), stack = [T_CODES[0]];
  while (stack.length) {
    const v = stack[stack.length - 1];
    while (left[v].length && used.has(pairKey(v, left[v][left[v].length - 1]))) left[v].pop();
    if (left[v].length) { const w = left[v].pop(); used.add(pairKey(v, w)); home.add(v + '>' + w); stack.push(w); }
    else stack.pop();
  }
  return home;
}
const T_MARQUEE = new Set(['AUS-ENG', 'AUS-IND', 'ENG-IND']);
const pairKey = (a, b) => [a, b].sort().join('-');
function seriesOf(n, r, i, home, away, rng) {
  const id = `c${n}r${r + 1}s${i + 1}`;
  const grounds = home ? shuffle(T_GROUNDS[home], rng) : [];
  return { id, round: r, home, away, trophy: home ? T_TROPHY[pairKey(home, away)] || '' : '',
    tests: [0, 1].map(k => ({ id: `${id}t${k + 1}`, day: r * T2_ROUND_DAYS + 3 * k, venue: grounds[k % grounds.length] || '' })) };
}
function timesOf(T) { return Object.assign({ a: T2_START, b: T2_SECOND, pace: 'standard' }, T.times || {}); }
// Ten rounds, two Tests a round (slots 0 and 1): every pair meets twice,
// once at each end, so 16 Tests and 4 byes a nation. Each half is a round
// robin (nine sets of four Tests, one nation sitting out), with one set
// split in two to fill the ten rounds' twenty slots. The return Tests are
// all in rounds 6 to 10.
function drawLegs(rng) {
  const half = rounds => {
    const k = Math.floor(rng() * rounds.length);
    const split = shuffle(rounds[k], rng);
    const rest = rounds.filter((_, i) => i !== k);
    const at = 2 * Math.floor(rng() * 5);
    rest.splice(at, 0, split.slice(0, 2), split.slice(2));
    return rest;
  };
  const first = roundRobin(rng);
  const back = first.map(r => r.map(([h, a]) => [a, h]));
  let a = half(first), b;
  // No pair back to back across the halfway mark.
  for (let tries = 0; tries < 50; tries++) {
    b = half(shuffle(back, rng));
    const last = new Set(a[a.length - 1].map(([h, x]) => pairKey(h, x)));
    if (!b[0].some(([h, x]) => last.has(pairKey(h, x)))) break;
  }
  return a.concat(b);
}
// The WTC from 2026-12-15 (c.one): ten rounds and every nation plays once a
// round. Rounds 1 to 9 are a round robin (four Tests a round, one nation
// sitting out; each nation hosts four), and round 10 pairs off the table once
// round 9 is over: 1st v 2nd, 3rd v 4th, 5th v 6th, 7th v 8th, the higher side
// at home. A round is three real days (a Test's two days a day, day 5 on the
// third morning). Then the semi-finals and the Final.
const ONE_ROUND_DAYS = 3;
const roundDays = c => (c.one ? ONE_ROUND_DAYS : T2_ROUND_DAYS);
function planCycle2(T, n, startMs) {
  const rng = rngOf(T.seed + '|cycle' + n);
  const series = [];
  roundRobin(rng).forEach((pairs, r) => pairs.forEach(([h, a], i) => series.push(oneTest(n, r, i, h, a, rng))));
  for (let i = 0; i < 4; i++) series.push(oneTest(n, T2_ROUNDS - 1, i, null, null, rng));
  const semiDay = T2_ROUNDS * ONE_ROUND_DAYS, finalDay = semiDay + 4;
  return Object.assign(cycleShape(T, n, startMs, semiDay, finalDay), { one: true, series });
}
function oneTest(n, r, i, home, away, rng) {
  const id = `c${n}r${r + 1}s${i + 1}`;
  const grounds = home ? T_GROUNDS[home] : [];
  return { id, round: r, home, away, trophy: home ? T_TROPHY[pairKey(home, away)] || '' : '',
    tests: [{ id: `${id}t1`, day: r * ONE_ROUND_DAYS, venue: home ? grounds[Math.floor(rng() * grounds.length)] : '' }] };
}
// Times, pace, knockouts: the same for every WTC 2-style cycle.
function cycleShape(T, n, startMs, semiDay, finalDay) {
  const tm = timesOf(T);
  const test = T.mode === 'test';
  const pace = test ? T2_TESTMODE : T2_PACE[tm.pace] || T2_PACE.standard;
  const dm = paceMins(pace);
  const gap = test ? dm + 1 : (toMins(tm.b) - toMins(tm.a) + 1440) % 1440;
  return { fmt: 2, n, start: startMs, tw: !test && tm.rows ? { rows: tm.rows, ko: tm.ko, one: {} } : undefined, unit: test ? (2 * dm + 3) * MIN : DAY, gap: gap * MIN, pace: { om: pace.om, lunch: pace.lunch, tea: pace.tea },
    semis: [{ id: `c${n}sf1`, day: semiDay, seeds: [0, 3] }, { id: `c${n}sf2`, day: semiDay, seeds: [1, 2] }],
    final: { id: `c${n}final`, day: finalDay, venue: n % 2 ? "Lord's" : 'The Oval' },
    games: {}, nextDay: finalDay + 6, champion: null };
}
// Round 10's pairs, once rounds 1 to 9 are all over.
const endCache = new WeakMap();
function testDone(c, t, now) {
  const g = c.games[t.id];
  if (!g) return false;
  if (g.slim) return true;
  if (!endCache.has(g)) endCache.set(g, testEnd(g, testDayStart(c, t.day, g)));
  return now >= endCache.get(g);
}
function fillDecider(c, now) {
  if (c.fmt !== 2 || c.decided || c.series.every(s => s.home)) return false;
  const early = c.series.filter(s => s.round < T2_ROUNDS - 1);
  if (early.some(s => s.tests.some(t => !c.games[t.id]))) return false;
  if (!early.every(s => s.tests.every(t => testDone(c, t, now)))) return false;
  const tab = wtcTable(c, now);
  c.series.filter(s => s.round === T2_ROUNDS - 1).forEach((s, i) => {
    const home = tab[2 * i].team, away = tab[2 * i + 1].team;
    s.home = home; s.away = away; s.decider = [2 * i, 2 * i + 1];
    s.trophy = T_TROPHY[pairKey(home, away)] || '';
    const grounds = shuffle(T_GROUNDS[home], rngOf(c.n + '|' + s.id));
    s.tests.forEach((t, k) => (t.venue = grounds[k % grounds.length]));
  });
  c.decided = true;
  return true;
}
// The round under way (or next): T2_ROUNDS once only the knockouts are left.
function roundOfNow(c, t) {
  const all = allTests(c).filter(x => x.round != null);
  for (let r = 0; r < T2_ROUNDS; r++) if (all.some(x => x.round === r && (!x.series.home || !testDone(c, x, t)))) return r;
  return T2_ROUNDS;
}
// Who's in a series: round 10's are on track from the table until set.
function seriesSides(c, s, t) {
  if (s.home) return { home: s.home, away: s.away, proj: false };
  const i = c.series.filter(x => x.round === s.round).indexOf(s);
  const tab = wtcTable(c, t);
  return { home: tab[2 * i].team, away: tab[2 * i + 1].team, proj: true, seeds: [2 * i, 2 * i + 1] };
}
// Every Test, simulated the same way whether it's being played or looked
// ahead to for the alerts.
function simFor(T, c, x, h, a) {
  const seed = `${T.seed}|${c.n}|${x.id}`;
  if (x.final) return simTest(T.players, seed, h, a, { final: true, neutral: true, big: true, sides: T.sides });
  return simTest(T.players, seed, h, a, { big: !!x.semi || T_MARQUEE.has(pairKey(h, a)), sides: T.sides });
}
// New times for a WTC 2 cycle: when the first and second Test day of each
// real day start, and the pace. Moves the Tests not yet under way. Returns
// an error, or null.
function setTestTimes(T, a, b, pace, now) {
  const c = cycleOf(T);
  const pc = T2_PACE[pace] || T2_PACE.standard;
  const dm = paceMins(pc);
  const gap = (toMins(b) - toMins(a) + 1440) % 1440;
  if (gap < dm + 5 || gap > 1440 - dm - 5) return `The second day has to start after the first one finishes (a ${pc.name.toLowerCase()} Test day takes ${Math.floor(dm / 60)}h${String(Math.round(dm % 60)).padStart(2, '0')}), and end before the next morning's.`;
  if (c.fmt !== 2) {
    if (!setTestStart(T, a, now)) return 'That time has already gone for the next Test. Pick a later one.';
    T.times = { a, b, pace };
    return null;
  }
  const d0 = firstOpenDay(c, now);
  const was = cycleDay(c, d0);
  const to = at(bneMidnight(was), 0, a);
  if (to <= now + MIN) return 'That time has already gone for the next Test. Pick a later one.';
  T.times = { a, b, pace };
  if (to !== was) (c.shifts = c.shifts || []).push({ from: d0, ms: to - was });
  if (T.mode !== 'test') { c.gap = gap * MIN; c.pace = { om: pc.om, lunch: pc.lunch, tea: pc.tea }; }
  return null;
}
// The same for a one-Test-a-round cycle, Test by Test:
// { rows: [[first, second] x 4], ko: { sf1, sf2, final }, pace, one: { testId: [first, second] } }.
const T_KO = [['sf1', 'Semi-final 1'], ['sf2', 'Semi-final 2'], ['final', 'Final']];
function roundTimesOf(T) {
  const tm = timesOf(T), c = T.cycles && cycleOf(T);
  let a = tm.a, b = tm.b;
  // Started with "Start now": the cycle plays at the time it began.
  if (c && c.fmt === 2 && !(c.tw && c.tw.rows)) { const t = cycleDay(c, c.final.day); a = bneHHMM(t); b = bneHHMM(t + c.gap); }
  const d = () => [a, b];
  return { rows: (tm.rows || [0, 1, 2, 3].map(d)).map(r => r.slice()), pace: tm.pace,
    ko: Object.fromEntries(T_KO.map(([k]) => [k, tm.ko ? tm.ko[k].slice() : d()])) };
}
const hm = m => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`;
function roundProblem(o) {
  const pc = T2_PACE[o.pace] || T2_PACE.standard, dm = paceMins(pc);
  const all = o.rows.map((r, i) => [`Test ${i + 1}`, r]).concat(T_KO.map(([k, n]) => [n, o.ko[k]]));
  for (const [name, r] of all) { const e = pairProblem(name, r, pc, dm); if (e) return e; }
  const inRound = all.slice(0, 6), late = inRound.reduce((p, x) => (x[1][0] > p[1][0] ? x : p)), soon = inRound.reduce((p, x) => (x[1][0] < p[1][0] ? x : p));
  if (toMins(late[1][0]) + dm > toMins(soon[1][0]) + 1440) return `Day 5 of ${late[0]} would still be going when the next round starts. Start it earlier, or ${soon[0]} later.`;
  return null;
}
function pairProblem(name, r, pc, dm) {
  if (!r.every(isTime)) return `${name} is missing a time.`;
  const gap = gapOf(r);
  if (gap < dm + 5) return `${name}: the second Test day starts before the first one finishes. A ${pc.name.toLowerCase()} Test day takes ${hm(dm)}.`;
  if (gap > 1440 - dm - 5) return `${name}: the second Test day would still be going when play starts the next morning.`;
  return null;
}
const openStart = (c, d) => { const xs = allTests(c).filter(x => x.day === d && !c.games[x.id]); return xs.length ? Math.min(...xs.map(x => testStart(c, x))) : cycleDay(c, d); };
// When everything that starts before day d is sure to be over.
function overBy(c, d) {
  return Math.max(0, ...allTests(c).filter(x => x.day < d && !(c.games[x.id] && c.games[x.id].slim)).map(x => {
    const ds = testDayStart(c, x.day, c.games[x.id] || null, x.id);
    return ds(4) + dayMinsOf(ds) * MIN;
  }));
}
// Returns { err } or { day: the first day moved, ko: its first ball }. On an
// error the universe may be half changed: try it on a copy first.
function setRoundTimes(T, o, now) {
  const err = roundProblem(o);
  if (err) return { err };
  const c = cycleOf(T), pc = T2_PACE[o.pace] || T2_PACE.standard, was = roundTimesOf(T);
  const d0 = firstOpenDay(c, now), left = d0 !== c.nextDay;
  if (JSON.stringify([o.rows, o.ko, o.pace]) !== JSON.stringify([was.rows, was.ko, was.pace])) {
    T.times = { a: o.rows[0][0], b: o.rows[0][1], pace: o.pace, rows: o.rows, ko: o.ko };
    c.tw = { rows: o.rows, ko: o.ko, one: {} };
    c.pace = { om: pc.om, lunch: pc.lunch, tea: pc.tea };
    // Already gone today, or the round before isn't over: from the next day.
    [...new Set(allTests(c).filter(x => x.day >= d0 && !c.games[x.id]).map(x => x.day))].sort((p, q) => p - q).slice(0, 2).forEach(d => {
      while (openStart(c, d) <= Math.max(now + MIN, overBy(c, d))) (c.shifts = c.shifts || []).push({ from: d, ms: DAY });
    });
  }
  const dm = paceMins(pc);
  for (const id of Object.keys(o.one || {})) {
    const x = allTests(c).find(t => t.id === id), w = o.one[id];
    const name = x && x.home ? `${x.home} v ${x.away}` : 'That Test';
    if (!x || c.games[id] || testStart(c, x) <= now) return { err: `${name} has already started.` };
    const e = pairProblem(name, w, pc, dm);
    if (e) return { err: e };
    if (!c.tw) c.tw = { rows: null, ko: null, one: {} };
    c.tw.one = Object.assign({}, c.tw.one, { [id]: w });
    if (testStart(c, x) <= now + MIN) return { err: `${name} can't move to a time that has already gone.` };
    const later = allTests(c).filter(t => t.day > x.day && !c.games[t.id]).map(t => t.day), next = later.length ? Math.min(...later) : null;
    if (testStart(c, x) < overBy(c, x.day)) return { err: `${name} would start before the round before it is over.` };
    if (next != null && overBy(c, next) > openStart(c, next)) return { err: `Day 5 of ${name} would still be going when the next round starts.` };
  }
  // New days: { cycle day: 'YYYY-MM-DD' }. Each moves that round (or the
  // semi-finals, or the Final) to the date given, and everything after it
  // along with it.
  const moved = moveTestDays(c, o.moves, now);
  if (moved) return { err: moved };
  return { day: left ? d0 : null, ko: left ? openStart(c, d0) : null };
}
// The days still to come in a cycle, each with what's on it, in order.
function testDayGroups(c, now) {
  const by = new Map();
  allTests(c).forEach(x => { if (!by.has(x.day)) by.set(x.day, []); by.get(x.day).push(x); });
  return [...by.keys()].sort((a, b) => a - b).map(day => {
    const xs = by.get(day);
    const started = xs.some(x => c.games[x.id] || testStart(c, x) <= now);
    const x = xs[0];
    return { day, started, start: Math.min(...xs.map(t => testStart(c, t))),
      name: x.final ? 'Final' : x.semi ? 'Semi-finals' : x.round != null ? `Round ${x.round + 1}` : `Day ${day + 1}` };
  });
}
function moveTestDays(c, moves, now) {
  const keys = Object.keys(moves || {}).map(Number).sort((a, b) => a - b);
  if (!keys.length) return null;
  if (c.unit !== DAY) return 'Test mode has no days to move.';
  const groups = testDayGroups(c, now);
  for (const day of keys) {
    const g = groups.find(x => x.day === day);
    if (!g) continue;
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(moves[day] || '');
    if (!m) return `${g.name} needs a date.`;
    const want = Date.UTC(+m[1], +m[2] - 1, +m[3]) - BNE * MIN;
    const ms = want - bneMidnight(cycleDay(c, day));
    if (!ms) continue;
    if (g.started) return `${g.name} has already started.`;
    (c.shifts = c.shifts || []).push({ from: day, ms });
  }
  const after = Math.min(...keys);
  for (const g of testDayGroups(c, now).filter(x => x.day >= after && !x.started)) {
    if (g.start <= now + MIN) return `${g.name} can't move to a time that has already gone.`;
    if (g.start < overBy(c, g.day)) return `${g.name} would start before the Tests before it are over.`;
  }
  return null;
}
// An old one-Test-a-day cycle, ended where it stands for the new format:
// finished Tests go into the table and the records, ones under way are
// dropped, and WTC n+1 starts at the next first-day time.
const isLegs = c => c.fmt === 2 && !!(c.series[0] && c.series[0].legs);
const isOne = c => !!c.one;
// Over to the one-Test-a-round WTC: the Test Universe starts again at WTC 01
// (the old cycles, their history and records go). The players, their talent
// and names, the times, the follows and the mode stay.
function switchFormat(T, now) {
  if (isOne(cycleOf(T))) return false;
  const start = T.mode === 'test' ? now + MIN : testsFirstStart(now, timesOf(T).a);
  T.cycles = [planCycle2(T, 1, start)];
  T.history = [];
  delete T.records;
  delete T.pause;
  return true;
}
// Kick-off times and pauses move a cycle's later days: c.shifts holds
// { from: day, ms } and every day from `from` on moves by ms.
// A one-Test-a-round cycle can have its own times for each Test of a round
// and each knockout (c.tw, from setRoundTimes): [first, second] Test day of a
// real day. A Test's id says which it is: c1r3s2t1, c1sf1, c1final.
function ownTimes(c, id) {
  if (!c.tw || !id) return null;
  if (c.tw.one[id]) return c.tw.one[id];
  if (!c.tw.rows) return null;
  const m = /s(\d)t1$/.exec(id);
  return m ? c.tw.rows[m[1] - 1] : c.tw.ko[id.replace(/^c\d+/, '')];
}
const gapOf = ([a, b]) => (toMins(b) - toMins(a) + 1440) % 1440;
// The first ball of a Test not yet started.
function testStart(c, x) { const w = ownTimes(c, x.id), t = cycleDay(c, x.day); return w ? at(bneMidnight(t), 0, w[0]) : t; }
function cycleDay(c, d) { return c.start + d * c.unit + (c.shifts || []).reduce((a, x) => a + (d >= x.from ? x.ms : 0), 0); }
// When each day of a Test starts. A Test under way keeps the times it
// started with (g.ds), whatever happens to the calendar after.
function testDayStart(c, startDay, g, id) {
  let f;
  if (g && g.ds) { f = k => g.ds[Math.min(k, g.ds.length - 1)]; Object.assign(f, g.pace); return f; }
  const w = ownTimes(c, id), t0 = testStart(c, { id, day: startDay }), gap = w ? gapOf(w) * MIN : c.gap;
  if (c.fmt === 2) {
    f = k => t0 + Math.floor(k / 2) * c.unit + (k % 2 ? gap : 0);
    Object.assign(f, c.pace);
    return f;
  }
  return k => t0 + k * T_DAY_STEP * MIN;
}
function freezeDays(c, x, g) {
  if (c.fmt !== 2) return;
  const f = testDayStart(c, x.day, null, x.id);
  g.ds = [0, 1, 2, 3, 4, 5].map(f);
  g.pace = Object.assign({}, c.pace);
}
// The first day of a cycle with nothing started yet (its next Tests, or the
// next cycle's start).
function firstOpenDay(c, after) {
  const days = allTests(c).filter(x => !c.games[x.id] && testStart(c, x) > after).map(x => x.day);
  return days.length ? Math.min(...days) : c.nextDay;
}
// A new start time of day ('HH:MM') from the next Tests not yet under way.
// Returns false if that would be in the past.
function setTestStart(T, hhmm, now) {
  const c = cycleOf(T);
  const d0 = firstOpenDay(c, now);
  const was = cycleDay(c, d0);
  let to = at(bneMidnight(was), 0, hhmm);
  if (to <= now + MIN) return false;
  T.start = hhmm;
  if (to !== was) (c.shifts = c.shifts || []).push({ from: d0, ms: to - was });
  return true;
}
function pauseTests(T, now) { if (!T.pause) T.pause = now; }
function resumeTests(T, now) {
  if (!T.pause) return;
  const from = T.pause;
  delete T.pause;
  const c = cycleOf(T);
  const d0 = firstOpenDay(c, from - 1);
  const k = T.mode === 'test' ? 0 : daysToCatchUp(openStart(c, d0), now);
  const ms = T.mode === 'test' ? Math.max(0, now - from) : k * DAY;
  if (ms) (c.shifts = c.shifts || []).push({ from: d0, ms });
}
const testClock = (T, now) => (T.pause ? Math.min(now, T.pause) : now);
function testsFirstStart(now, hhmm) {
  const day = bneMidnight(now);
  const today = at(day, 0, hhmm || T_START);
  return (today - now > 60 * MIN ? today : today + DAY);
}
function createTests(opts) {
  const now = opts.now;
  const T = { v: 2, kind: 'tests', seed: opts.seed || String(Math.floor(Math.random() * 1e9)), mode: opts.mode || 'normal',
    created: now, cycles: [], players: null, history: [] };
  T.ratings = opts.ratings || null;
  T.times = { a: T2_START, b: T2_SECOND, pace: 'standard' };
  T.players = seedTestPlayers(T.seed, T.ratings); T.bench = 1;
  const start = T.mode === 'test' || opts.startNow ? now + MIN : testsFirstStart(now, T2_START);
  T.cycles.push(planCycle2(T, 1, start));
  return T;
}
function cycleOf(T) { return T.cycles[T.cycles.length - 1]; }
function allTests(c) {
  const out = [];
  c.series.forEach(s => s.tests.forEach((t, k) => out.push({ id: t.id, day: t.day, venue: t.venue, home: t.home || s.home, away: t.away || s.away,
    series: s, k, round: t.round != null ? t.round : s.round, slot: t.slot })));
  (c.semis || []).forEach((sf, k) => { const g = c.games[sf.id]; out.push({ id: sf.id, day: sf.day, venue: g && g.venue ? g.venue : 'Home of the higher seed', semi: k + 1, seeds: sf.seeds, k: 0 }); });
  out.push({ id: c.final.id, day: c.final.day, venue: c.final.venue, final: true, k: 0 });
  return out;
}
function wtcTable(c, now, upto) {
  const T = {};
  T_CODES.forEach(x => (T[x] = { team: x, m: 0, w: 0, l: 0, d: 0, t: 0, pts: 0 }));
  allTests(c).forEach(x => {
    if (x.final || x.semi) return;
    const g = c.games[x.id];
    if (!g) return;
    if (upto != null && x.day > upto) return;
    const st = g.slim ? { phase: 'done', result: g.result } : testAt(g, testDayStart(c, x.day, g), now);
    if (st.phase !== 'done') return;
    const r = st.result;
    [x.home, x.away].forEach(t => T[t].m++);
    if (r.draw) { T[x.home].d++; T[x.away].d++; T[x.home].pts += 4; T[x.away].pts += 4; }
    else if (r.tie) { T[x.home].t++; T[x.away].t++; T[x.home].pts += 6; T[x.away].pts += 6; }
    else { T[r.winner].w++; T[r.winner].pts += 12; T[r.loser].l++; }
  });
  const rows = Object.values(T);
  rows.forEach(r => (r.pct = r.m ? r.pts * 100 / (r.m * 12) : 0));
  return rows.sort((a, b) => b.pct - a.pct || b.w - a.w || a.team.localeCompare(b.team));
}
function seriesScore(c, s, now) {
  const sc = { [s.home]: 0, [s.away]: 0, d: 0, played: 0, live: false };
  s.tests.forEach(t => {
    const g = c.games[t.id];
    if (!g) return;
    const st = g.slim ? { phase: 'done', result: g.result } : testAt(g, testDayStart(c, t.day, g), now);
    if (st.phase !== 'done') { if (st.phase !== 'pre') sc.live = true; return; }
    sc.played++;
    if (st.result.winner) sc[st.result.winner]++; else sc.d++;
  });
  return sc;
}
// Who's in a semi or the Final: the table's seeds for a semi; the semi
// winners for the Final (a drawn semi sends the higher seed through).
// Before they start this is who's on track; null when not yet known.
function semiWinner(c, sf, now) {
  const g = c.games[sf.id];
  if (!g) return null;
  const r = g.slim ? g.result : (testAt(g, testDayStart(c, sf.day, g), now).phase === 'done' ? g.result : null);
  return r ? (r.winner || g.home) : null;
}
function knockoutSides(c, x, now) {
  const g = c.games[x.id];
  if (g) return [g.home, g.away];
  if (x.semi) { const tab = wtcTable(c, now); return [tab[x.seeds[0]].team, tab[x.seeds[1]].team]; }
  if (x.final && c.semis) {
    const a = semiWinner(c, c.semis[0], now), b = semiWinner(c, c.semis[1], now);
    return [a, b];
  }
  if (x.final) { const tab = wtcTable(c, now); return [tab[0].team, tab[1].team]; }
  return [x.home, x.away];
}
function advanceTests(T, now) {
  let changed = false;
  for (;;) {
    const c = cycleOf(T);
    if (fillDecider(c, now)) changed = true;
    allTests(c).forEach(x => {
      if (c.games[x.id] || now < testStart(c, x)) return;
      let g;
      if (x.semi) {
        const [h, a] = knockoutSides(c, x, Infinity);
        g = simFor(T, c, x, h, a);
        g.venue = T_GROUNDS[h][hash(x.id) % T_GROUNDS[h].length];
      } else if (x.final) {
        const [h, a] = knockoutSides(c, x, Infinity);
        if (!h || !a) return;
        g = simFor(T, c, x, h, a);
        g.neutral = true;
      } else {
        if (!x.home) return;
        g = simFor(T, c, x, x.home, x.away);
      }
      freezeDays(c, x, g);
      c.games[x.id] = g;
      changed = true;
    });
    if (fillDecider(c, now)) { changed = true; continue; }
    const fin = c.games[c.final.id];
    if (fin && !c.champion && now >= testEnd(fin, testDayStart(c, c.final.day, fin))) {
      const r = fin.result;
      const tab = wtcTable(c, Infinity);
      c.champion = r.winner || 'joint';
      c.finalists = [fin.home, fin.away];
      T.history.push({ n: c.n, champion: r.winner || null, joint: r.winner ? null : [fin.home, fin.away], runnerUp: r.loser || null,
        margin: r.margin, top: tab[0].team });
      changed = true;
    }
    if (c.champion && now >= cycleDay(c, c.nextDay)) {
      driftPlayers(T.players, T.seed + '|tdrift' + c.n);
      bankCycle(T, c);
      slimCycle(c);
      const next = cycleDay(c, c.nextDay);
      T.cycles.push(planCycle2(T, c.n + 1, T.mode === 'test' ? next : at(bneMidnight(next), 0, timesOf(T).a)));
      changed = true;
      continue;
    }
    break;
  }
  return changed;
}
function testStats(c, now) {
  if (c.stats && now === Infinity) return c.stats;
  const bat = {}, bowl = {};
  allTests(c).forEach(x => {
    const g = c.games[x.id];
    if (!g || g.slim) return;
    const st = testAt(g, testDayStart(c, x.day, g), now);
    if (st.phase === 'pre') return;
    st.inn.forEach((s, j) => {
      if (!s) return;
      const team = g.inn[j].team, opp = team === g.home ? g.away : g.home;
      s.bat.forEach(b => {
        if (!b.in) return;
        const r = bat[b.p] || (bat[b.p] = { p: b.p, team, inn: 0, no: 0, r: 0, b: 0, hs: 0, hsNo: false, f50: 0, f100: 0 });
        r.inn++; r.r += b.r; r.b += b.b; if (!b.out) r.no++;
        if (b.r > r.hs || (b.r === r.hs && !b.out)) { r.hs = b.r; r.hsNo = !b.out; }
        if (b.r >= 100) r.f100++; else if (b.r >= 50) r.f50++;
      });
      s.bowl.forEach(b => {
        const r = bowl[b.p] || (bowl[b.p] = { p: b.p, team: opp, balls: 0, r: 0, w: 0, best: [0, 0], f5: 0 });
        r.balls += b.balls; r.r += b.r; r.w += b.w; if (b.w >= 5) r.f5++;
        if (b.w > r.best[0] || (b.w === r.best[0] && b.r < r.best[1])) r.best = [b.w, b.r];
      });
    });
  });
  return { bat: Object.values(bat), bowl: Object.values(bowl) };
}
function slimCycle(c) {
  const st = testStats(c, Infinity);
  const top = (list, key, n) => list.slice().sort((a, b) => b[key] - a[key]).slice(0, n);
  c.stats = { bat: top(st.bat, 'r', 20), bowl: top(st.bowl, 'w', 20) };
  c.table = wtcTable(c, Infinity);
  Object.keys(c.games).forEach(id => {
    const g = c.games[id];
    c.games[id] = { slim: true, home: g.home, away: g.away, result: g.result, venue: g.venue };
  });
  c.slim = true;
}

// ============================================================
// STORIES: player of the match, a headline, the talking points
// ============================================================
function sideOf(g, j) {
  const inn = g.inn[j];
  if (inn.team) return inn.team;
  return j === 0 ? g.batFirst : (g.batFirst === g.home ? g.away : g.home);
}
const oppSide = (g, c) => (c === g.home ? g.away : g.home);
// The best all-round match: runs, wickets, and a bit extra on the winning side.
function potmOf(kind, g, states, result) {
  const t20 = kind === 't20', sc = {};
  states.forEach((s, j) => {
    if (!s) return;
    const bat = sideOf(g, j), bowl = oppSide(g, bat);
    s.bat.forEach(b => {
      if (!b.in) return;
      const x = sc[b.p] || (sc[b.p] = { p: b.p, team: bat, bat: [], bowl: [], v: 0 });
      x.bat.push(b);
      x.v += t20 ? b.r + clamp((b.r - b.b * 1.3) * 0.6, -15, 25) : b.r + (b.r >= 100 ? 15 : 0);
    });
    s.bowl.forEach(b => {
      const x = sc[b.p] || (sc[b.p] = { p: b.p, team: bowl, bat: [], bowl: [], v: 0 });
      x.bowl.push(b);
      x.v += t20 ? b.w * 22 + clamp((b.balls * 1.4 - b.r) * 0.6, -15, 20) : b.w * 20 + (b.w >= 5 ? 15 : 0);
    });
  });
  const list = Object.values(sc);
  list.forEach(x => { if (result && result.winner === x.team) x.v *= 1.25; });
  const best = list.sort((a, b) => b.v - a.v)[0];
  if (!best) return null;
  const bat = best.bat.map(b => `${b.r}${b.out ? '' : '*'}${t20 ? ` (${b.b})` : ''}`).join(' & ');
  const bowl = best.bowl.filter(b => b.w).map(b => `${b.w}/${b.r}`).join(' & ');
  const showBat = best.bat.length && (best.bat.some(b => b.r >= 15) || !bowl);
  return { p: best.p, team: best.team, line: [showBat ? bat : '', bowl].filter(Boolean).join(', ') };
}
// The most wickets lost for the fewest runs in an innings: [wickets, runs].
function worstCollapse(s, maxRuns) {
  const pts = [{ w: 0, runs: 0 }].concat(s.fow);
  let best = [0, 0];
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
    const w = pts[j].w - pts[i].w, r = pts[j].runs - pts[i].runs;
    if (r <= maxRuns && w > best[0]) best = [w, r];
  }
  return best;
}
const storyCache = new WeakMap();
// A finished game's story: { head, notes: [..], potm }. states: every
// innings in full; result as testResult / result give it.
function matchStory(kind, g, states, result, venue) {
  if (storyCache.has(g)) return storyCache.get(g);
  const t20 = kind === 't20';
  const nm = c => (t20 ? D().BBL_TEAMS[c].short : TD().TEST_TEAMS[c].name);
  const cands = [];
  const add = (w, text, tag) => cands.push({ w, text, tag });
  const num = m => +(String(m).match(/\d+/) || [0])[0];
  const W = result.winner, L = result.loser, n = states.length;
  const margin = String(result.margin || '').replace(/^by /, '');
  // How it finished.
  if (t20) {
    if (result.tie) add(100, `${nm(W)} win a Super Over thriller against ${nm(L)}`, 'finish');
    else if (/wicket/.test(result.margin)) {
      if (result.ballsLeft === 0) add(96, `Off the last ball! ${nm(W)} chase down ${states[0].runs + 1}`, 'finish');
      else if (result.ballsLeft <= 3) add(88, `${nm(W)} get home with ${result.ballsLeft} ball${result.ballsLeft === 1 ? '' : 's'} to spare`, 'finish');
      if (states[0].runs >= 200) add(84, `${nm(W)} chase down ${states[0].runs + 1} to beat ${nm(L)}`, 'finish');
    } else if (num(result.margin) <= 4) add(92, `${nm(W)} hold their nerve to win by ${margin}`, 'finish');
  } else if (result.tie) add(100, `A tied Test! ${nm(g.home)} and ${nm(g.away)} can't be split`, 'finish');
  else if (result.draw) {
    const last = states[n - 1];
    const lost = (g.lost || []).reduce((a, x) => a + x, 0);
    if (n === 4 && last.wkts >= 8) add(92, `${nm(sideOf(g, 3))} hang on for a draw, ${last.wkts} down`, 'finish');
    else if (n === 4 && last.wkts >= 6) add(70, `${nm(sideOf(g, 3))} bat out the last day to save the Test`, 'finish');
    if (lost >= 120) add(40, `Rain has the last word: ${nm(g.home)} and ${nm(g.away)} draw`, 'finish');
    add(20, `${nm(g.home)} and ${nm(g.away)} draw${venue ? ' at ' + venue : ''}`, 'finish');
  } else {
    if (/wicket/.test(result.margin) && num(result.margin) <= 2) add(94, `${nm(W)} scrape home by ${margin} against ${nm(L)}`, 'finish');
    if (/runs/.test(result.margin) && !/innings/.test(result.margin) && num(result.margin) <= 30) add(92, `${nm(W)} hold off ${nm(L)} to win by ${margin}`, 'finish');
    if (n === 4 && W === sideOf(g, 3) && states[3].runs >= 300) add(86, `${nm(W)} chase ${states[3].runs} to beat ${nm(L)}`, 'finish');
    const first = c => states.slice(0, 2).reduce((a, s, j) => a + (sideOf(g, j) === c ? s.runs : 0), 0);
    const deficit = first(L) - first(W);
    if (g.followOn && n > 2 && W === sideOf(g, 2)) add(99, `${nm(W)} follow on and still beat ${nm(L)}!`, 'finish');
    else if (deficit >= 100) add(83, `${nm(W)} come from ${deficit} behind to beat ${nm(L)}`, 'finish');
    if (/innings/.test(result.margin)) add(48, `${nm(W)} thrash ${nm(L)} by an innings`, 'finish');
  }
  // Who did what.
  const outcome = c => (W === c ? `as ${nm(c)} win` : W ? `but ${nm(W)} win` : 'in a draw');
  states.forEach((s, j) => {
    const team = sideOf(g, j), opp = oppSide(g, team);
    s.bat.forEach(b => {
      if (!b.in) return;
      const sc = `${b.r}${b.out ? '' : '*'}`;
      if (b.r >= 300) add(97, `${b.p} makes a triple century, ${sc}`, b.p);
      else if (b.r >= 200) add(t20 ? 99 : 80, `${b.p} hits a double hundred, ${sc}`, b.p);
      else if (b.r >= 100) add(t20 ? 86 : 45 + (b.r - 100) / 4, `${b.p} ${sc}${t20 ? ` off ${b.b}` : ''} ${W === team ? `leads ${nm(team)} to victory` : outcome(team)}`, b.p);
      else if (t20 && b.r >= 50 && b.b <= 22) add(55, `${b.p} blasts ${sc} off ${b.b}`, b.p);
    });
    s.bowl.forEach(b => {
      if (t20 ? b.w >= 4 : b.w >= 5) add(t20 ? 60 + 10 * (b.w - 4) : 40 + 6 * (b.w - 5), `${b.p} takes ${b.w}/${b.r} ${outcome(opp)}`, b.p);
    });
    const [cw, cr] = worstCollapse(s, t20 ? 20 : 30);
    if (cw >= (t20 ? 5 : 6)) add(62, `${nm(team)} lose ${cw} wickets for ${cr}`, 'collapse');
    if (t20 && s.runs >= 220) add(58, `${nm(team)} pile on ${s.runs}`, 'big' + j);
    if (s.allOut && s.runs < (t20 ? 100 : 120)) add(64 - s.runs / 50, `${nm(team)} bowled out for ${s.runs}`, 'low');
  });
  const hats = [];
  g.inn.forEach(inn => { const e = []; replay(inn, null, e); e.forEach(x => { if (x.kind === 'hat') hats.push(x.p); }); });
  hats.forEach(p => add(91, `Hat-trick for ${p}!`, p + 'hat'));
  if (W) add(10, `${nm(W)} beat ${nm(L)} by ${margin}`, 'finish');
  cands.sort((a, b) => b.w - a.w);
  const head = cands[0];
  const seen = new Set([head.tag]);
  const notes = [];
  cands.slice(1).forEach(c => { if (notes.length < 3 && c.w >= 40 && !seen.has(c.tag)) { seen.add(c.tag); notes.push(c.text); } });
  const out = { head: head.text, plain: head.w <= 20, notes, potm: potmOf(kind, g, states, result) };
  storyCache.set(g, out);
  return out;
}

// ============================================================
// RECORDS: careers and the record book, kept across seasons
// ============================================================
// A finished game boiled down: who made what, the totals, the chase.
const factsCache = new WeakMap();
function factsOf(kind, g, states, result, meta) {
  if (factsCache.has(g)) return factsCache.get(g);
  const t20 = kind === 't20';
  const f = { id: meta.id, n: meta.n, home: g.home, away: g.away, winner: result.winner || null, xi: {}, bat: [], bowl: [], totals: [], fifties: [], hats: [] };
  g.inn.forEach((inn, j) => { const c = sideOf(g, j); inn.bat.forEach(p => (f.xi[p] = c)); });
  states.forEach((s, j) => {
    const team = sideOf(g, j), opp = oppSide(g, team);
    s.bat.forEach(b => { if (b.in) f.bat.push({ p: b.p, team, opp, r: b.r, b: b.b, f4: b.f4, f6: b.f6, out: !!b.out }); });
    s.bowl.forEach(b => f.bowl.push({ p: b.p, team: opp, opp: team, balls: b.balls, r: b.r, w: b.w }));
    f.totals.push({ team, opp, runs: s.runs, wkts: s.wkts, allOut: s.allOut, dec: !!g.inn[j].dec && s.done, won: result.winner === team, last: j === states.length - 1, j });
    const ev = [];
    replay(g.inn[j], null, ev);
    ev.forEach(e => {
      if (e.kind === 'hat') f.hats.push({ p: e.p, team: opp, opp: team });
      if (t20 && e.kind === 'bat' && (e.m === 50 || e.m === 100)) f.fifties.push({ p: e.p, team, opp, m: e.m, b: e.b });
    });
  });
  const last = f.totals[f.totals.length - 1];
  if (last && last.won && f.totals.length > 1) f.chase = { team: last.team, opp: last.opp, runs: last.runs };
  const pm = potmOf(kind, g, states, result);
  f.potm = pm ? pm.p : null;
  factsCache.set(g, f);
  return f;
}
function newRecords(from) { return { from, games: 0, car: {}, hs: [], bb: [], hi: [], lo: [], chase: [], fast50: [], fast100: [], hats: [] }; }
// Keep the best n of a list.
function keep(list, item, better, n) {
  list.push(item);
  list.sort(better);
  if (list.length > (n || 10)) list.length = n || 10;
}
function addFacts(R, f) {
  R.games++;
  const tag = { id: f.id, n: f.n };
  const car = (p, team) => {
    const c = R.car[p] || (R.car[p] = { team, m: 0, inn: 0, no: 0, r: 0, b: 0, hs: 0, hsNo: false, f50: 0, f100: 0, f200: 0, ducks: 0, f4: 0, f6: 0, balls: 0, rc: 0, w: 0, f4w: 0, f5: 0, best: [0, 0], potm: 0 });
    c.team = team;
    return c;
  };
  Object.keys(f.xi).forEach(p => car(p, f.xi[p]).m++);
  f.bat.forEach(b => {
    const c = car(b.p, b.team);
    c.inn++; c.r += b.r; c.b += b.b; c.f4 += b.f4; c.f6 += b.f6;
    if (!b.out) c.no++;
    if (b.out && !b.r) c.ducks++;
    if (b.r > c.hs || (b.r === c.hs && !b.out)) { c.hs = b.r; c.hsNo = !b.out; }
    if (b.r >= 200) c.f200++;
    if (b.r >= 100) c.f100++; else if (b.r >= 50) c.f50++;
    if (b.r >= 50) keep(R.hs, Object.assign({ p: b.p, team: b.team, opp: b.opp, r: b.r, b: b.b, no: !b.out }, tag), (x, y) => y.r - x.r || x.b - y.b);
  });
  f.bowl.forEach(b => {
    const c = car(b.p, b.team);
    c.balls += b.balls; c.rc += b.r; c.w += b.w;
    if (b.w >= 5) c.f5++; else if (b.w >= 4) c.f4w++;
    if (b.w > c.best[0] || (b.w === c.best[0] && b.r < c.best[1])) c.best = [b.w, b.r];
    if (b.w >= 3) keep(R.bb, Object.assign({ p: b.p, team: b.team, opp: b.opp, w: b.w, r: b.r }, tag), (x, y) => y.w - x.w || x.r - y.r);
  });
  f.totals.forEach(t => {
    keep(R.hi, Object.assign({ team: t.team, opp: t.opp, runs: t.runs, wkts: t.wkts, allOut: t.allOut, dec: t.dec }, tag), (x, y) => y.runs - x.runs);
    if (t.allOut) keep(R.lo, Object.assign({ team: t.team, opp: t.opp, runs: t.runs }, tag), (x, y) => x.runs - y.runs);
  });
  if (f.chase) keep(R.chase, Object.assign({}, f.chase, tag), (x, y) => y.runs - x.runs);
  f.fifties.forEach(x => keep(x.m === 50 ? R.fast50 : R.fast100, Object.assign({ p: x.p, team: x.team, opp: x.opp, b: x.b }, tag), (a, b) => a.b - b.b));
  f.hats.forEach(h => R.hats.push(Object.assign({ p: h.p, team: h.team, opp: h.opp }, tag)));
  if (f.potm) car(f.potm, f.xi[f.potm] || '').potm++;
  return R;
}
const cloneRec = R => JSON.parse(JSON.stringify(R));
// A finished BBL game's facts (null until it's over at now).
function bblFacts(season, x, now) {
  const g = season.games[x.id];
  if (!g || g.slim) return null;
  const st = gameAt(g, x.ko, now);
  if (st.phase !== 'done') return null;
  return factsOf('t20', g, st.inn, st.result, { id: x.id, n: season.n });
}
function testFacts(c, x, now) {
  const g = c.games[x.id];
  if (!g || g.slim || !testDone(c, x, now)) return null;
  return factsOf('test', g, g.inn.map(i => replay(i)), g.result, { id: x.id, n: c.n });
}
// The record book as it stands: the stored seasons plus this one so far.
const recCache = new Map();
function recordsBBL(u, now) {
  const season = seasonOf(u);
  const facts = season.slim ? [] : allGames(season).map(x => bblFacts(season, x, now)).filter(Boolean);
  const key = `bbl|${u.seed}|${season.n}|${facts.length}|${u.records ? u.records.games : 0}`;
  if (recCache.has(key)) return recCache.get(key);
  const R = u.records ? cloneRec(u.records) : newRecords(season.n);
  facts.forEach(f => addFacts(R, f));
  recCache.set(key, R);
  return R;
}
function recordsTests(T, now) {
  const c = cycleOf(T);
  const facts = c.slim ? [] : allTests(c).map(x => testFacts(c, x, now)).filter(Boolean);
  const key = `tests|${T.seed}|${c.n}|${facts.length}|${T.records ? T.records.games : 0}`;
  if (recCache.has(key)) return recCache.get(key);
  const R = T.records ? cloneRec(T.records) : newRecords(c.n);
  facts.forEach(f => addFacts(R, f));
  recCache.set(key, R);
  return R;
}
// Into the book for good, just before a season's deliveries are let go.
function bankSeason(u, s) {
  if (s.slim) return;
  u.records = u.records || newRecords(s.n);
  allGames(s).forEach(x => { const f = bblFacts(s, x, Infinity); if (f) addFacts(u.records, f); });
}
function bankCycle(T, c) {
  if (c.slim) return;
  T.records = T.records || newRecords(c.n);
  allTests(c).forEach(x => { const f = testFacts(c, x, Infinity); if (f) addFacts(T.records, f); });
}


function _tune(o) { if ('early' in o) T_EARLY = o.early; if ('set' in o) T_SET = o.set; if ('pull' in o) T_PULL = o.pull; if ('form' in o) T_FORM = o.form; if ('home' in o) T_HOME = o.home; if ('rain' in o) T_RAIN = o.rain; if ('block' in o) T_BLOCK = o.block; if ('fight' in o) T_FIGHT = o.fight; if ('wear' in o) T_WEAR = o.wear; if ('chase' in o) T_CHASE = o.chase; if ('surface' in o) T_SURFACE = o.surface; }
// Draws for the Cricket tab (cricket.js), made the same way as the seasons here.
function drawBBL(seed) {
  return makeFixture(D().BBL_CODES, rngOf(seed + '|bbl')).map(games => games.map(([home, away]) => ({ home, away, venue: VENUES[home] })));
}
// Where a Test between these two is played, and what for.
function testMeta(seed, home, away) {
  const grounds = T_GROUNDS[home];
  return { venue: grounds[Math.floor(rngOf(`${seed}|${home}>${away}`)() * grounds.length)], trophy: T_TROPHY[pairKey(home, away)] || '' };
}
function drawWTC(seed) {
  return roundRobin(rngOf(seed + '|wtc')).map(pairs => pairs.map(([home, away]) => Object.assign({ home, away }, testMeta(seed, home, away))));
}
const engine = { drawBBL, drawWTC, testMeta, isLegs, drawLegs, switchFormat, setGameTime, dayClose, dayMinsOf, roundOfNow, seriesSides, factsOf, addFacts, newRecords, cloneRec, bblFacts, testFacts, recordsBBL, recordsTests, matchStory, potmOf, sideOf, planCycle2, setTestTimes, timesOf, fillDecider, simFor, traitsOf, styleOf, STYLES, sideXI, sideKeeper, T2_PACE, T2_ROUNDS, testDone, _tune, testRatings, setBBLTimes, bblProblem, daysOf, finalTimeOf, setRoundTimes, roundTimesOf, roundProblem, testStart, pauseBBL, resumeBBL, setTestStart, pauseTests, resumeTests, slotsOf, createTests, advanceTests, testAt, testEnd, simTest, wtcTable, seriesScore, cycleOf, allTests, testStats, testDayStart, cycleDay, planCycle, seedTestPlayers,
  createUniverse, advance, startTonight, tonightSeason, gameAt, gameClock, replay, ladder, seasonStats, simGame, seedPlayers, planSeason,
  FINALS, OVERS, GAME_MINS, seasonOf, finalsTeams, scoreOf, allGames };
if (typeof module === 'object' && module.exports) { module.exports = engine; return; }
window.CricketUniverseEngine = engine;
// ============================================================
// SCREENS
// ============================================================
let U = null;                 // the universe, or null before it starts
let loaded = false;
let offset = 0;               // test clock shift; 0 in normal use
const V = { comp: 'bbl', tab: 'games', page: null, manual: false, open: null, oInn: null, stat: 'runs', seasonN: null, ttab: 'today', tstat: 'runs', series: null };
let lastHTML = '', lastModal = '', koChecked = false, alertsAsked = false;
const now = () => Date.now() + offset;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ordinalOf = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const ov = b => Math.floor(b / 6) + (b % 6 ? '.' + (b % 6) : '');
const fmtT = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Brisbane', hour: 'numeric', minute: '2-digit', hour12: true });
const fmtD = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Brisbane', weekday: 'short', day: 'numeric', month: 'short' });
const tm = ms => fmtT.format(ms).replace(/\s/g, '').toLowerCase();
const dy = ms => fmtD.format(ms);
function store() { return window.lpCloudStorage || null; }
function load() {
  loaded = true;
  loadTests();
  U = null;
  try { const raw = store() && store().getItem(KEY); if (raw) U = mendBench(JSON.parse(raw), D().BBL_SQUADS, [BAT_STAR, BOWL_STAR]); } catch (e) { console.warn('Cricket Universe load failed', e); }
}
function save() { try { if (store() && U) store().setItem(KEY, JSON.stringify(U)); } catch (e) { console.warn('Cricket Universe save failed', e); } saveKickoffs(); }

const team = c => D().BBL_TEAMS[c];
const tile = (c, s) => window.Cricket.ui.tile(c, s);
const label = n => `BBL|${String(n).padStart(2, '0')}`;
function until(ms) {
  const m = Math.max(0, Math.round((ms - now()) / MIN));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.round(h / 24)} days`;
}

// Every game this season with where it's up to.
function gamesOn(season, page, t) {
  if (page < ROUNDS) {
    return season.fixtures.filter(f => f.r === page).map(f => ({ id: f.id, ko: f.ko, home: f.home, away: f.away, venue: f.venue, tag: `Round ${f.r + 1}` }));
  }
  return FINALS.map(fd => {
    const f = season.finals[fd.id];
    const [h, a] = finalSidesAt(season, fd.id, t);
    return { id: fd.id, ko: f.ko, home: h, away: a, venue: h ? VENUES[h] : '', tag: fd.name, note: fd.note, final: true };
  });
}
function defaultPage(season, t) {
  for (let r = 0; r < ROUNDS; r++) {
    if (season.fixtures.some(f => f.r === r && (!season.games[f.id] || scoreOf(season.games[f.id], f.ko, t).phase !== 'done'))) return r;
  }
  return ROUNDS;
}
function oppOf(g, c) { return c === g.home ? g.away : g.home; }
function scoreTxt(s) { return s ? `${s.allOut ? '' : s.wkts + '/'}${s.runs}` : ''; }

// One line on where a game is.
function statusOf(g, st, x) {
  const short = c => team(c).short;
  if (st.phase === 'pre') return U && U.pause && x.ko <= now() ? 'Paused' : x.ko - now() < DAY ? `Starts in ${until(x.ko)}` : `${dy(x.ko)} · ${tm(x.ko)}`;
  const A = g.batFirst, B = oppOf(g, A);
  if (st.phase === 'done') return `${team(st.result.winner).name} won ${st.result.margin}`;
  if (st.phase === 'super') return 'Tied! Super Over…';
  if (st.phase === 'break') return `Innings break · ${short(B)} need ${st.inn[0].runs + 1} to win`;
  if (st.cur === 0) {
    const s = st.inn[0];
    return `${short(A)} ${scoreTxt(s)} · ${ov(s.legal)} ov · RR ${(s.legal ? s.runs * 6 / s.legal : 0).toFixed(2)}`;
  }
  const s = st.inn[1];
  const need = st.inn[0].runs + 1 - s.runs, left = OVERS * 6 - s.legal;
  return `${short(B)} need ${need} from ${left} ball${left === 1 ? '' : 's'}`;
}

function cardHTML(x, season, t) {
  const g = season.games[x.id];
  const st = g ? scoreOf(g, x.ko, t) : { phase: 'pre' };
  const live = st.phase === 'live' || st.phase === 'break' || st.phase === 'super';
  const side = c => {
    if (!c) return `<div class="ck-mteam tbd">${tile(null, 40)}<span class="ck-mname">TBC</span></div>`;
    let sc = '';
    if (g && st.phase !== 'pre') {
      const k = c === g.batFirst ? 0 : 1;
      const s = st.inn[k];
      if (s && (k === 0 || st.cur === 1)) sc = `<span class="ck-mscore">${scoreTxt(s)}<small>(${ov(s.legal)})</small></span>`;
    }
    const won = st.result && st.result.winner === c, lost = st.result && st.result.loser === c;
    const bat = live && st.phase === 'live' && ((st.cur === 0 && c === g.batFirst) || (st.cur === 1 && c !== g.batFirst));
    return `<div class="ck-mteam${won ? ' won' : ''}${lost ? ' lost' : ''}${bat ? ' bat' : ''}">${tile(c, 40)}<span class="ck-mname">${team(c).name}</span>${sc}</div>`;
  };
  const home = g ? g.home : x.home, away = g ? g.away : x.away;
  const meta = `${live ? '<span class="cku-live">LIVE</span>' : ''}<b>${esc(x.tag)}</b> · ${dy(x.ko)} · ${tm(x.ko)}${x.venue ? ' · ' + esc(x.venue) : ''}`;
  const status = g ? statusOf(g, st, x) : (x.final ? x.note : statusOf({}, st, x));
  const open = g ? ` data-cact="open" data-id="${x.id}" role="button" tabindex="0"` : '';
  const fav = isFav(U, home) || isFav(U, away);
  const story = st.phase === 'done' && g && !g.slim ? storyLine(matchStory('t20', g, st.inn, st.result)) : '';
  const mid = st.phase === 'live' && st.clock ? middleHTML(st.inn[st.cur], g.inn[st.cur], countUpto(st, st.cur)) : '';
  return `<div class="ck-card${g ? ' go' : ''}${live ? ' cku-on' : ''}${fav ? ' cku-fav' : ''}" style="${tints(home, away)}"${open}>
    <div class="ck-meta">${fav ? '<span class="cku-star">★</span>' : ''}${meta}</div>
    ${side(home)}${side(away)}
    ${mid}${story}
    <div class="ck-foot"><span class="ck-status${st.phase === 'done' ? '' : ' todo'}">${esc(status)}</span>${g ? '<span class="ck-link">Scorecard ›</span>' : ''}</div>
  </div>`;
}

function introHTML() {
  return `<div class="uni-wrap cku">
    ${typeof window.uniSportTabsHTML === 'function' ? window.uniSportTabsHTML() : ''}
    <div class="cku-top"><div><div class="uni-eyebrow">Cricket Universe</div><h1 class="uni-title">A BBL that plays itself</h1></div>${compSwitch()}</div>
    <p class="uni-copy">Every game starts at a real time and is played ball by ball: check in during a game and the scorecard is
      exactly where the game is up to. Two games a day, 4:00pm and 7:15pm (Brisbane). Ten rounds, then the Qualifier,
      Knockout, Challenger and Final, a few days off, and the next season. Players come from the BBL squads, and their game
      moves a little each season.</p>
    <div class="uni-intro-sched"><div><span>Each day</span>4:00 · 7:15pm</div><div><span>Season</span>10 rounds over 20 days, then finals</div></div>
    <button type="button" class="uni-start" data-cact="start">Start season</button>
    ${bneMidnight(firstStart(now())) > bneMidnight(now()) ? '<button type="button" class="uni-start uni-start-now" data-cact="tonight">Start tonight</button>' : ''}
    <button type="button" class="uni-start uni-start-now" data-cact="start-now">Start now: first ball in a minute</button>
    <button type="button" class="uni-start uni-start-now" data-cact="start-test">Test mode: a round's games all at once</button>
    <p class="uni-muted">Round 1 starts ${dy(at(firstStart(now()), 0, SLOTS[0]))}, ${tm(at(firstStart(now()), 0, SLOTS[0]))} (Brisbane).
</p>
  </div>`;
}

function ladderHTML(season, t) {
  const rows = ladder(season, t);
  return `<div class="cku-table"><table>
    <thead><tr><th></th><th class="l">Team</th><th>P</th><th>W</th><th>L</th><th>Pts</th><th>NRR</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr class="${i === 3 ? 'cut' : ''}"><td>${i + 1}</td><td class="l"><span class="cku-tn">${tile(r.team, 24)} ${team(r.team).name}</span></td>
      <td>${r.p}</td><td>${r.w}</td><td>${r.l}</td><td class="b">${r.pts}</td><td>${r.p ? (r.nrr >= 0 ? '+' : '') + r.nrr.toFixed(3) : '–'}</td></tr>`).join('')}</tbody>
  </table><p class="uni-muted">Top four play finals: 1st v 2nd in the Qualifier, 3rd v 4th in the Knockout. Win 2 points, then net run rate.</p></div>`;
}

function statsHTML(season, t) {
  const st = seasonStats(season, t);
  const tabs = [['runs', 'Most runs'], ['wkts', 'Most wickets'], ['sixes', 'Most sixes']].map(([k, l]) =>
    `<button class="${V.stat === k ? 'on' : ''}" data-cact="stat" data-v="${k}">${l}</button>`).join('');
  const nm = x => `<button class="cku-pl" data-cact="player" data-v="${esc(x.p)}">${tile(x.team, 22)} ${esc(x.p)}</button>`;
  let body;
  if (V.stat === 'wkts') {
    const rows = st.bowl.filter(x => x.balls).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 20);
    body = `<thead><tr><th></th><th class="l">Bowler</th><th>O</th><th>W</th><th>Econ</th><th>Avg</th><th>Best</th></tr></thead><tbody>${rows.map((x, i) =>
      `<tr><td>${i + 1}</td><td class="l">${nm(x)}</td><td>${ov(x.balls)}</td><td class="b">${x.w}</td><td>${(x.r * 6 / x.balls).toFixed(2)}</td><td>${x.w ? (x.r / x.w).toFixed(1) : '–'}</td><td>${x.best[0]}/${x.best[1]}</td></tr>`).join('')}</tbody>`;
  } else {
    const key = V.stat === 'sixes' ? 'f6' : 'r';
    const rows = st.bat.filter(x => x.inn).sort((a, b) => b[key] - a[key] || b.r - a.r).slice(0, 20);
    body = `<thead><tr><th></th><th class="l">Batter</th><th>Inn</th><th>${key === 'f6' ? '6s' : 'Runs'}</th><th>${key === 'f6' ? 'Runs' : 'HS'}</th><th>Avg</th><th>SR</th></tr></thead><tbody>${rows.map((x, i) =>
      `<tr><td>${i + 1}</td><td class="l">${nm(x)}</td><td>${x.inn}</td><td class="b">${x[key]}</td><td>${key === 'f6' ? x.r : x.hs + (x.hsNo ? '*' : '')}</td><td>${x.inn - x.no ? (x.r / (x.inn - x.no)).toFixed(1) : '–'}</td><td>${x.b ? (x.r * 100 / x.b).toFixed(1) : '–'}</td></tr>`).join('')}</tbody>`;
  }
  return `<div class="cku-pills">${tabs}</div><div class="cku-table"><table>${body}</table>${(st.bat.length ? '' : '<p class="uni-muted">Nothing yet: stats start with the first ball.</p>')}</div>`;
}

function historyHTML() {
  if (!U.history.length) return '<p class="uni-muted">No season has finished yet.</p>';
  const top = (s, k) => {
    const st = s.stats || seasonStats(s, Infinity);
    if (k === 'r') { const x = st.bat.slice().sort((a, b) => b.r - a.r)[0]; return x ? `${esc(x.p)} ${x.r}` : ''; }
    const x = st.bowl.slice().sort((a, b) => b.w - a.w || a.r - b.r)[0]; return x ? `${esc(x.p)} ${x.w}` : '';
  };
  const titles = {};
  U.history.forEach(h => (titles[h.champion] = (titles[h.champion] || 0) + 1));
  return `<div class="cku-table"><table><thead><tr><th class="l">Season</th><th class="l">Champion</th><th class="l">Runner-up</th><th class="l">Top of the table</th><th class="l">Most runs</th><th class="l">Most wickets</th></tr></thead>
    <tbody>${U.history.slice().reverse().map(h => { const s = U.seasons.find(x => x.n === h.n);
      return `<tr><td class="l">${label(h.n)}</td><td class="l"><span class="cku-tn">${tile(h.champion, 22)} <b>${team(h.champion).short}</b></span></td><td class="l">${team(h.runnerUp).short}</td><td class="l">${team(h.minor).short}</td><td class="l">${s ? top(s, 'r') : ''}</td><td class="l">${s ? top(s, 'w') : ''}</td></tr>`; }).join('')}</tbody></table></div>
    <h3 class="cku-h">Titles</h3><div class="cku-titles">${Object.entries(titles).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<span>${tile(c, 22)} ${team(c).short} <b>${n}</b></span>`).join('')}</div>`;
}

function screenHTML() {
  const t = now();
  const season = seasonOf(U);
  if (V.page == null || !V.manual) V.page = defaultPage(season, t);
  const subs = [['games', 'Games'], ['ladder', 'Ladder'], ['stats', 'Stats'], ['records', 'Records'], ['history', 'History']].map(([k, l]) =>
    `<button class="${V.tab === k ? 'on' : ''}" data-cact="tab" data-v="${k}">${l}</button>`).join('');
  let body = '';
  if (V.tab === 'games') {
    const games = gamesOn(season, V.page, t);
    const name = V.page < ROUNDS ? `Round ${V.page + 1}` : 'Finals';
    const first = Math.min(...games.map(g => g.ko));
    body = `<div class="cku-pager">
        <button data-cact="page" data-v="${V.page - 1}" ${V.page <= 0 ? 'disabled' : ''} aria-label="Previous">‹</button>
        <div><b>${name}</b><small>${dy(first)}</small></div>
        <button data-cact="page" data-v="${V.page + 1}" ${V.page >= ROUNDS ? 'disabled' : ''} aria-label="Next">›</button>
      </div>
      <div class="cku-games">${games.map(x => cardHTML(x, season, t)).join('')}</div>`;
  } else if (V.tab === 'ladder') body = ladderHTML(season, t);
  else if (V.tab === 'stats') body = statsHTML(season, t);
  else if (V.tab === 'records') body = recordsHTML(false);
  else body = historyHTML();
  let banner = '';
  if (season.champion) banner = `<div class="cku-banner">${tile(season.champion, 30)}<div><b>${team(season.champion).name} are ${label(season.n)} champions</b><small>${label(season.n + 1)} starts ${dy(season.next)}</small></div></div>`;
  return `<div class="uni-wrap cku">
    ${typeof window.uniSportTabsHTML === 'function' ? window.uniSportTabsHTML() : ''}
    <div class="cku-top"><div><div class="uni-eyebrow">Cricket Universe${U.mode === 'test' ? ' · test mode' : ''}</div><h1 class="uni-title">${label(season.n)}</h1></div>
      ${compSwitch()}</div>
    ${controlsHTML(false)}
    ${banner}
    <div class="cku-subs">${subs}</div>
    ${body}
  </div>`;
}

// ---------- scorecard ----------
function overSoFar(inn, n) {
  let legal = 0, start = 0;
  const balls = ballsOf(inn);
  for (let k = 0; k < n; k++) { if ('wabcdefg'.indexOf(balls[k]) < 0) { legal++; if (legal % 6 === 0) start = k + 1; } }
  return balls.slice(start, n).split('').map(c => c === '0' ? '•' : c === 'w' ? 'wd' : c === 'l' ? '1lb' : 'abcdefg'.indexOf(c) >= 0 ? 'nb' + ('abcdefg'.indexOf(c) || '') : c);
}
function howText(o, live) {
  if (!o) return live ? 'batting' : 'not out';
  const n = x => x || '?';
  switch (o.how) {
    case 'b': return `b: ${n(o.bw)}`;
    case 'c': return o.f === o.bw ? `c & b: ${n(o.bw)}` : `c: ${n(o.f)} b: ${n(o.bw)}`;
    case 'lbw': return `lbw b: ${n(o.bw)}`;
    case 'st': return `st: ${n(o.f)} b: ${n(o.bw)}`;
    case 'ro': return `run out (${n(o.f)})`;
  }
  return '';
}
// One innings' batting and bowling, shared by the BBL and Test scorecards.
function inningsBody(s, inn, batName, bowlName, live, upto, stillToBat, batCol, bowlCol) {
    const top = Math.max(1, ...s.bat.map(b => b.r));
    const rows = s.bat.filter(b => b.in).map((b, i) => {
      const atCrease = live && !b.out && (s.bat.indexOf(b) === s.striker || s.bat.indexOf(b) === s.nonStriker);
      const onStrike = live && s.bat.indexOf(b) === s.striker;
      return `<div class="sc-brow cku-brow${atCrease ? ' crease' : ''}" style="--w:${Math.round(b.r * 100 / top)}%"><span class="sc-name"><button class="cku-pl" data-cact="player" data-v="${esc(b.p)}">${esc(b.p)}</button>${onStrike ? ' <i class="cku-strike">●</i>' : ''}</span>
        <span class="sc-how"><span>${esc(howText(b.out, live))}</span></span><span class="sc-runs"><b>${b.r}${b.out ? '' : '*'}</b></span><span class="sc-balls">${b.b}</span>
        <span class="cku-x">${b.f4}</span><span class="cku-x">${b.f6}</span><span class="cku-x">${b.b ? (b.r * 100 / b.b).toFixed(1) : '–'}</span></div>`;
    }).join('');
    const yet = s.bat.filter(b => !b.in).map(b => esc(b.p));
    const fow = s.fow.map(f => `${f.w}-${f.runs} (${esc(f.p)}, ${ov(f.over)})`).join(', ');
    const bowl = s.bowl.map(b => `<div class="sc-wrow cku-wrow${live && b.p === s.bowler ? ' crease' : ''}"><span class="sc-name"><button class="cku-pl" data-cact="player" data-v="${esc(b.p)}">${esc(b.p)}</button>${live && b.p === s.bowler ? ' <i class="cku-strike">●</i>' : ''}</span>
      <span>${ov(b.balls)}</span><span>${b.m}</span><span>${b.r}</span><span class="w"><b>${b.w}</b></span><span class="cku-x">${b.balls ? (b.r * 6 / b.balls).toFixed(2) : '–'}</span></div>`).join('');
    const thisOver = live ? overSoFar(inn, upto) : [];
    return `<div style="--t:${batCol};--o:${bowlCol}">${live && thisOver.length ? `<div class="cku-over"><span>This over</span>${thisOver.map(c => `<i class="${c === 'W' ? 'w' : c === '4' || c === '6' ? 'b' : ''}">${c}</i>`).join('')}</div>` : ''}
      <div class="sc-sect sc-brow cku-brow"><span class="sc-name">${esc(batName)} batting</span><span class="sc-how"></span><span class="sc-runs">R</span><span class="sc-balls">B</span><span class="cku-x">4s</span><span class="cku-x">6s</span><span class="cku-x">SR</span></div>
      ${rows}
      <div class="sc-brow cku-brow sc-ex"><span class="sc-name">Extras</span><span class="sc-how"><span>w ${s.ex.w}, nb ${s.ex.nb}, lb ${s.ex.lb}</span></span><span class="sc-runs"><b>${s.extras}</b></span><span class="sc-balls"></span></div>
      <div class="sc-total"><span><b>Total</b><small>${ov(s.legal)} ov · RR ${(s.legal ? s.runs * 6 / s.legal : 0).toFixed(2)}</small></span><b>${scoreTxt(s)}</b></div>
      ${yet.length ? `<p class="cku-small"><b>${stillToBat ? 'Yet to bat' : 'Did not bat'}:</b> ${yet.join(', ')}</p>` : ''}
      ${fow ? `<p class="cku-small"><b>Fall of wickets:</b> ${fow}</p>` : ''}
      <div class="sc-sect sc-wrow cku-wrow bowl"><span class="sc-name">${esc(bowlName)} bowling</span><span>O</span><span>M</span><span>R</span><span>W</span><span class="cku-x">Econ</span></div>
      ${bowl}</div>`;
}
function modalHTML() {
  if (V.open && V.open[0] === '@') return playerHTML(V.open.slice(1));
  if (V.comp === 'tests') return testModalHTML();
  const season = seasonOf(U);
  const x = allGames(season).find(a => a.id === V.open);
  const g = season.games[V.open];
  if (!x || !g || g.slim) return '';
  const t = now();
  const st = gameAt(g, x.ko, t);
  const A = g.batFirst, B = oppOf(g, A);
  const sides = [A, B];
  const shown = V.oInn == null ? (st.phase === 'pre' ? 0 : st.cur) : V.oInn;
  const label2 = x.f.final ? x.f.final.name : `Round ${x.f.r + 1}`;
  const line = c => {
    const k = sides.indexOf(c);
    const s = st.inn && st.inn[k];
    const has = s && (k === 0 || st.cur === 1);
    return `<div class="sc-team${(st.cur === k && st.phase === 'live') ? ' now' : ''}">${tile(c, 30)}<span class="sc-tn">${team(c).short}</span>
      <span class="sc-ts">${has ? `<small>${ov(s.legal)} ov</small>${scoreTxt(s)}` : '<span class="dim">Yet to bat</span>'}</span></div>`;
  };
  const live = st.phase === 'live' && st.cur === shown;
  const s = st.inn && st.inn[shown];
  let body = '';
  if (!s || (shown === 1 && st.cur === 0)) body = `<p class="uni-muted" style="padding:16px 2px">${team(sides[shown]).short} haven't batted yet.</p>`;
  else {
    body = inningsBody(s, g.inn[shown], team(sides[shown]).name, team(oppOf(g, sides[shown])).name, live, live ? countUpto(st, shown) : 0, live || st.phase === 'pre', tintOf(sides[shown]), tintOf(oppOf(g, sides[shown])));
  }
  if (st.phase === 'done') body = storyBox(matchStory('t20', g, st.inn, st.result)) + body;
  let status = st.phase === 'pre' ? `Starts ${dy(x.ko)}, ${tm(x.ko)}` : statusOf(g, st, x);
  if (st.phase === 'done' && g.so) status += ` (Super Over ${g.so[1]} v ${g.so[0]})`;
  const toss = `${team(g.toss).short} won the toss and ${g.toss === A ? 'batted' : 'bowled'}`;
  const tabs = sides.map((c, k) => `<button data-cact="inn" data-v="${k}" class="${k === shown ? 'on' : ''}" ${k === 1 && st.cur === 0 && st.phase !== 'done' ? 'disabled' : ''}>${team(c).short}</button>`).join('');
  return `<div class="sc-panel cku-panel" role="dialog" aria-modal="true" aria-label="Scorecard">
    <div class="sc-head cku-tint" style="${tints(g.home, g.away)}">
      <div class="sc-bar"><button class="sc-icon" data-cact="close" aria-label="Close">✕</button><span class="sc-label">${esc(label2)} · ${label(season.n)} · ${esc(VENUES[g.home])}</span><span class="sc-icon"></span></div>
      ${line(g.home)}${line(g.away)}
      <div class="sc-status">${esc(status)}${st.phase !== 'pre' ? `<small class="cku-toss">${esc(toss)}</small>` : ''}</div>
      <div class="sc-tabs">${tabs}</div>
    </div>
    <div class="sc-body">${body}</div>
  </div>`;
}
function countUpto(st, k) {
  const c = st.clock, times = k === 0 ? c.a.t : c.b.t;
  let n = 0; const t = now(); while (n < times.length && times[n] <= t) n++;
  return n;
}

// A scorecard opened from the Live tab goes back there once it's closed by hand.
let onClosed = null;
function closed() { const f = onClosed; onClosed = null; if (f) f(); return !!f; }
function drawModal() {
  let wrap = document.getElementById('cku-modal');
  if (!V.open) { if (wrap) wrap.remove(); lastModal = ''; document.body.classList.remove('ck-modal-open'); return; }
  const html = modalHTML();
  if (!html) { V.open = null; return drawModal(); }
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'cku-modal';
    wrap.className = 'ck-modal';
    wrap.addEventListener('click', e => { if (e.target === wrap) { V.open = null; V.back = null; drawModal(); closed(); } });
    document.body.appendChild(wrap);
    lastModal = '';
  }
  if (html === lastModal) return;
  const body = wrap.querySelector('.sc-body');
  const top = body ? body.scrollTop : 0;
  wrap.innerHTML = html;
  lastModal = html;
  const nb = wrap.querySelector('.sc-body');
  if (nb) nb.scrollTop = top;
  document.body.classList.add('ck-modal-open');
}

// ---------- Tests screens ----------
let TS = null;                // the Test universe, or null before it starts
function loadTests() { TS = null; try { const raw = store() && store().getItem(TKEY); if (raw) TS = mendBench(JSON.parse(raw), D().TEST_SQUADS, [T_BAT_STAR, T_BOWL_STAR]); } catch (e) { console.warn('Tests Universe load failed', e); } }
// A name that used to be someone else's is free to use again. The squad list
// still says it, so his side is written down first and he keeps his place.
function holdSide(X, tests, name, not) {
  const p = Object.keys(X.players).find(k => k !== not && X.players[k].was === name);
  if (!p) return;
  const code = X.players[p].team, side = sideNow(X, tests, code);
  X.sides = X.sides || {};
  X.sides[code] = Object.assign({}, X.sides[code], { xi: side.xi, keeper: side.keeper });
}
// A new name for a player, everywhere in this Universe: squads, scorecards,
// records, history and follows. He keeps his talent and his style. Returns an
// error to show, or null.
function renamePlayer(tests, from, to) {
  const X = tests ? TS : U;
  to = String(to || '').replace(/\s+/g, ' ').trim();
  if (!X || !X.players[from] || to === from) return null;
  if (!to) return 'A player needs a name.';
  if (to.length > 40) return 'That name is too long.';
  if (X.players[to]) return `There's already a ${to} in this Universe.`;
  holdSide(X, tests, to, from);
  const was = X.players[from].was || from;
  const json = JSON.stringify(X).split(JSON.stringify(from)).join(JSON.stringify(to));
  const Y = JSON.parse(json);
  if (was !== to) Y.players[to].was = was; else delete Y.players[to].was;
  if (tests) TS = Y; else U = Y;
  return null;
}
function saveTests() { try { if (store() && TS) store().setItem(TKEY, JSON.stringify(TS)); } catch (e) { console.warn('Tests Universe save failed', e); } saveKickoffs(); }
const nation = c => TD().TEST_TEAMS[c];
const flag = (c, s) => window.Cricket.ui.ttile(c, s);
const tints = (h, a) => window.Cricket.ui.tints(h, a);
const tintOf = c => window.Cricket.ui.tintOf(c);
// "165 & 6/172" for a card: the innings gone by small, the latest one big.
function bigScore(txt, small) {
  const p = txt.split(' & ');
  return `<span class="ck-mscore">${p.length > 1 ? `<em>${p.slice(0, -1).join(' & ')} &amp;</em>` : ''}${p[p.length - 1]}${small ? `<small>${small}</small>` : ''}</span>`;
}
// The middle, on a live card: who's batting, who's bowling, this over's balls.
function middleHTML(s, inn, upto) {
  if (!s || s.done) return '';
  const bats = [s.striker, s.nonStriker].map(k => [s.bat[k], k === s.striker]).filter(([b]) => b && b.in && !b.out);
  const w = s.bowl.find(b => b.p === s.bowler);
  const balls = upto ? overSoFar(inn, upto) : [];
  return `<div class="cku-mid">
    <div class="cku-bats">${bats.map(([b, on]) => `<span class="${on ? 'on' : ''}">${esc(lastName(b.p))} <b>${b.r}*</b><small>${b.b}</small></span>`).join('')}</div>
    ${w ? `<div class="cku-bwl">${esc(lastName(w.p))} <b>${w.w}/${w.r}</b><small>${ov(w.balls)}</small></div>` : ''}
    ${balls.length ? `<div class="cku-over" aria-label="This over">${balls.map(b => `<i class="${b === 'W' ? 'w' : b === '4' || b === '6' ? 'b' : ''}">${b}</i>`).join('')}</div>` : ''}
  </div>`;
}
// Five days as five bars: the ones gone, and how far today has got.
function dayBarHTML(g, st, ds) {
  if (!ds || st.day == null) return '';
  const len = dayClose(g, ds, st.day) - ds(st.day);
  const part = st.phase === 'stumps' ? 1 : clamp((now() - ds(st.day)) / (len || 1), 0, 1);
  return `<div class="cku-dbar" role="img" aria-label="Day ${st.day + 1} of 5">${[0, 1, 2, 3, 4].map(d =>
    `<i><u style="width:${d < st.day ? 100 : d > st.day ? 0 : Math.round(part * 20) * 5}%"></u></i>`).join('')}</div>`;
}
const cycleName = n => `WTC ${String(n).padStart(2, '0')}`;
const ORDN = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

function testInfo(c, x) {
  const g = c.games[x.id];
  const ds = testDayStart(c, x.day, g && !g.slim ? g : null, x.id);
  const st = g && !g.slim ? testAt(g, ds, now()) : g ? { phase: 'done', result: g.result } : { phase: 'pre' };
  const home = g ? g.home : x.home, away = g ? g.away : x.away;
  return { g, st, ds, home, away, ko: ds(0), semi: !!x.semi };
}
// A finished game's headline and player of the match, for a card.
function storyLine(sty) {
  if (!sty) return '';
  return `<div class="cku-sline2">${sty.plain ? '' : `<b>${esc(sty.head)}</b>`}${sty.potm ? `<small>Player of the Match: ${esc(sty.potm.p)}${sty.potm.line ? ' · ' + esc(sty.potm.line) : ''}</small>` : ''}</div>`;
}
// "445 & 120/2d"
function testScores(g, st, c) {
  if (!g || g.slim || !st.inn) return '';
  return st.inn.map((s, j) => (s && g.inn[j].team === c ? `${s.allOut ? '' : s.wkts + '/'}${s.runs}${g.inn[j].dec && s.done ? 'd' : ''}` : null)).filter(Boolean).join(' & ');
}
function testLead(g, st) {
  const k = st.cur;
  if (k < 0) return '';
  const tot = c => st.inn.reduce((acc, s, j) => acc + (s && g.inn[j].team === c ? s.runs : 0), 0);
  const bat = g.inn[k].team, other = bat === g.home ? g.away : g.home;
  const nm = c => nation(c).name;
  if (k === 3) { const need = tot(other) - tot(bat) + 1; return `${nm(bat)} need ${need} to win`; }
  const d = tot(bat) - tot(other);
  if (k === 0) return `${nm(bat)} ${st.inn[0].wkts}/${st.inn[0].runs}`;
  return d > 0 ? `${nm(bat)} lead by ${d}` : d < 0 ? `${nm(bat)} trail by ${-d}` : 'Scores level';
}
function testStatus(i) {
  const { g, st, ko } = i;
  if (st.phase === 'pre') return TS && TS.pause && ko <= now() ? 'Paused' : ko - now() < DAY ? `Starts in ${until(ko)} (${tm(ko)})` : `${dy(ko)} · ${tm(ko)}`;
  if (st.phase === 'done') {
    const r = st.result;
    if (!r.winner && i.semi && g) return `${r.margin}: ${nation(g.home).name} go through as the higher seed`;
    return r.winner ? `${nation(r.winner).name} won ${r.margin}` : r.margin;
  }
  const lead = testLead(g, st);
  if (st.phase === 'stumps') {
    const nx = i.ds && st.day + 1 < g.caps.length ? i.ds(st.day + 1) : null;
    return `${st.note}: ${lead}${nx && nx > now() && nx - now() < 20 * 3600000 ? ` · Day ${st.day + 2} from ${tm(nx)}` : ''}`;
  }
  if (st.phase === 'break') return `${st.note} · Day ${st.day + 1}: ${lead}`;
  return `Day ${st.day + 1}: ${lead}`;
}
function testCardHTML(c, x) {
  const i = testInfo(c, x);
  const { g, st } = i;
  const live = st.phase === 'live' || st.phase === 'break' || (st.phase === 'stumps');
  const side = code => {
    if (!code) return `<div class="ck-mteam tbd">${flag(null, 44)}<span class="ck-mname">TBC</span></div>`;
    const sc = testScores(g, st, code);
    const r = st.result;
    const batting = st.phase === 'live' && g && st.cur >= 0 && g.inn[st.cur].team === code;
    return `<div class="ck-mteam${r && r.winner === code ? ' won' : ''}${r && r.loser === code ? ' lost' : ''}${batting ? ' bat' : ''}">${flag(code, 44)}<span class="ck-mname">${nation(code).name}</span>${sc ? bigScore(sc, batting ? `${ov(st.inn[st.cur].legal)} ov` : '') : ''}</div>`;
  };
  const what = koLabel(c, x, true);
  const badge = st.phase === 'live' ? '<span class="cku-live">LIVE</span>' : st.phase === 'break' || st.phase === 'stumps' ? `<span class="cku-day">DAY ${st.day + 1}</span>` : '';
  const open = g && !g.slim ? ` data-cact="topen" data-id="${x.id}" role="button" tabindex="0"` : '';
  const fav = isFav(TS, i.home) || isFav(TS, i.away);
  const story = st.phase === 'done' && g && !g.slim ? storyLine(matchStory('test', g, g.inn.map(z => replay(z)), g.result, x.venue)) : '';
  let mid = '';
  if (live && g && !g.slim) {
    let upto = 0;
    if (st.phase === 'live' && st.cur >= 0) { const ts = testTimes(g, i.ds)[st.cur].t, t = now(); while (upto < ts.length && ts[upto] <= t) upto++; }
    mid = middleHTML(st.inn[st.cur], g.inn[st.cur], upto) + dayBarHTML(g, st, i.ds);
  }
  return `<div class="ck-card${open ? ' go' : ''}${st.phase === 'live' ? ' cku-on' : ''}${fav ? ' cku-fav' : ''}" style="${tints(i.home, i.away)}"${open}>
    <div class="ck-meta">${badge}${fav ? '<span class="cku-star">★</span>' : ''}${what}${x.venue ? ' · ' + esc(x.venue) : ''}</div>
    ${side(i.home)}${side(i.away)}
    ${mid}${story}
    <div class="ck-foot"><span class="ck-status${st.phase === 'done' ? '' : ' todo'}">${esc(testStatus(i))}</span>${open ? '<span class="ck-link">Scorecard ›</span>' : ''}</div>
  </div>`;
}

// "1st Test · The Ashes", "WTC Semi-final · 1st v 4th", "WTC Final · WTC 01".
function koLabel(c, x, html) {
  const b = t => (html ? `<b>${t}</b>` : t);
  const e = t => (html ? esc(t) : t);
  if (x.final) return `${b('WTC Final')} · ${cycleName(c.n)}`;
  if (x.semi) return `${b('WTC Semi-final')} · ${x.semi === 1 ? '1st v 4th' : '2nd v 3rd'}`;
  const rd = c.fmt === 2 && x.round != null ? ` · Round ${x.round + 1}` : '';
  const seeds = c.fmt === 2 && !x.series.legs && x.round === T2_ROUNDS - 1 ? x.series.decider || seriesSides(c, x.series, now()).seeds : null;
  const trophy = x.series.trophy ? ' · ' + e(x.series.trophy) : '';
  const sd = seeds ? ` · ${ORDN[seeds[0]]} v ${ORDN[seeds[1]]}` : '';
  // One Test a round: the round is the name ("Round 3 · The Ashes").
  if (c.one && x.round != null) return `${b(`Round ${x.round + 1}`)}${sd}${trophy}`;
  return `${b(`${ORDN[x.k] || (x.k + 1) + 'th'} Test`)}${rd}${sd}${trophy}`;
}
function testsIntroHTML() {
  const first = testsFirstStart(now(), T2_START);
  return `<div class="uni-wrap cku">
    ${typeof window.uniSportTabsHTML === 'function' ? window.uniSportTabsHTML() : ''}
    <div class="cku-top"><div><div class="uni-eyebrow">Cricket Universe</div><h1 class="uni-title">Test cricket that plays itself</h1></div>${compSwitch()}</div>
    <p class="uni-copy">The nine World Test Championship nations play ten rounds, two Tests a round. Every nation meets every
      other twice, once at home and once away (a two-Test series spread across the cycle, the return Test in the second half),
      so each plays 16 Tests and has four byes. Every Test is played ball by ball over three real days: Test days 1 and 2 from 8am and 12:20pm (Brisbane),
      days 3 and 4 the next day, day 5 the morning after, if it gets there. Some days lose overs to rain. 12 points a win, 4 a draw,
      ranked on percentage. The top four play semi-finals (1st v 4th, 2nd v 3rd), then the WTC Final. Then a new cycle.</p>
    <div class="uni-intro-sched"><div><span>Each day</span>Two Test days: 8:00–11:40am and 12:20–4:00pm</div><div><span>Cycle</span>Ten rounds, a week each, then semis and the Final</div></div>
    ${tpickHTML()}
    <button type="button" class="uni-start" data-cact="tstart">Start the cycle</button>
    <button type="button" class="uni-start uni-start-now" data-cact="tstart-now">Start now: first ball in a minute</button>
    <button type="button" class="uni-start uni-start-now" data-cact="tstart-test">Test mode: days back to back</button>
    <p class="uni-muted">The first Test starts ${dy(first)}, ${tm(first)} (Brisbane).</p>
  </div>`;
}
// The starting point, like the AFL and NRL Universes: each nation's
// batting and bowling (50 is an average side).
const T_PRESETS = [
  { id: 'real', name: 'Real world', blurb: 'Every nation as it stands now: Australia on top, then India, England and South Africa.' },
  { id: 'level', name: 'Level', blurb: 'Every nation starts dead even. Players still differ, so a pecking order sorts itself out.' },
  { id: 'random', name: 'Random', blurb: 'A fresh pecking order, drawn at random.' },
  { id: 'custom', name: 'Custom', blurb: 'Set every nation yourself: batting and bowling, 50 is an average side.' },
];
function tpick() {
  if (!V.tpick) { const seed = String(Math.floor(Math.random() * 1e9)); V.tpick = { preset: 'real', seed, r: testRatings('real', seed), editing: false }; }
  return V.tpick;
}
function tpickHTML() {
  const p = tpick();
  const pr = T_PRESETS.find(x => x.id === p.preset);
  const rows = T_CODES.slice().sort((a, b) => (p.r[b].bat + p.r[b].bowl) - (p.r[a].bat + p.r[a].bowl));
  const field = (c, k) => `<input class="cku-tin" type="number" inputmode="numeric" min="20" max="80" step="1" value="${p.r[c][k]}" data-trate="${c}" data-k="${k}" aria-label="${nation(c).name} ${k === 'bat' ? 'batting' : 'bowling'}">`;
  return `<div class="cku-tpick">
    <div class="uni-eyebrow">Starting point</div>
    <div class="cku-pills">${T_PRESETS.map(x => `<button class="${x.id === p.preset ? 'on' : ''}" data-cact="tpreset" data-v="${x.id}">${x.name}</button>`).join('')}</div>
    <p class="uni-muted">${pr.blurb}</p>
    <div class="cku-tctl"><button class="cku-ctl" data-cact="tedit">${p.editing ? 'Hide nations' : 'Edit nations'}</button>${p.preset === 'random' ? '<button class="cku-ctl" data-cact="treroll">Re-roll</button>' : ''}</div>
    ${p.editing ? `<div class="cku-table"><table><thead><tr><th class="l">Nation</th><th>Bat</th><th>Bowl</th><th>OVR</th></tr></thead><tbody>${rows.map(c =>
      `<tr><td class="l"><span class="cku-tn">${flag(c, 22)} ${nation(c).name}</span></td><td>${field(c, 'bat')}</td><td>${field(c, 'bowl')}</td><td class="b">${Math.round((p.r[c].bat + p.r[c].bowl) / 2)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  </div>`;
}
function onTRate(e) {
  const inp = e.target;
  if (inp.matches && inp.matches('.cku [data-ptal], .cku-panel [data-ptal]')) { setTalent(inp.dataset.ptal, inp.dataset.k, inp.value); redraw(); return; }
  if (inp.matches && inp.matches('.cku [data-psty], .cku-panel [data-psty]')) { setStyle(inp.dataset.psty, inp.value); redraw(); return; }
  if (inp.matches && inp.matches('.cku [data-pkeep]')) { setSide(V.tteam, { keeper: inp.value }); redraw(); return; }
  if (inp.matches && inp.matches('.cku [data-pren]')) {
    const tests = V.comp === 'tests';
    V.nameErr = renamePlayer(tests, inp.dataset.pren, inp.value) || '';
    if (!V.nameErr) saveAny();
    lastHTML = '';
    window.CricketUniverse.render();
    return;
  }
  if (!inp.matches || !inp.matches('.cku [data-trate]')) return;
  const p = tpick();
  const v = Math.round(clamp(Number(inp.value) || 50, 20, 80));
  p.r[inp.dataset.trate][inp.dataset.k] = v;
  p.preset = 'custom';
  window.CricketUniverse.render();
}
function compSwitch() {
  return `<div class="cku-comp"><button class="${V.comp !== 'tests' ? 'on' : ''}" data-cact="comp" data-v="bbl">BBL</button><button class="${V.comp === 'tests' ? 'on' : ''}" data-cact="comp" data-v="tests">Tests</button></div>`;
}

// The top four as the table stands: who'd play the semi-finals.
function raceHTML(c) {
  const rows = c.table || wtcTable(c, now());
  if (c.champion || !rows.some(r => r.m)) return '';
  return `<div class="cku-race"><span class="cku-race-t">${c.games[c.final.id] ? 'Final table' : 'On track for the semis'}</span>${rows.slice(0, 4).map((r, k) =>
    `<span class="cku-race-n" style="--t:${tintOf(r.team)}">${flag(r.team, 34)}<span><b>${k + 1}. ${nation(r.team).name}</b><small>${r.m ? r.pct.toFixed(1) + '%' : 'Yet to play'}</small></span></span>`).join('')}</div>`;
}
// A nation's finished Tests this cycle, oldest first: 'W', 'L' or 'D'.
function formOf(c, code) {
  return allTests(c).filter(x => c.games[x.id]).map(x => testInfo(c, x))
    .filter(i => i.st.phase === 'done' && (i.home === code || i.away === code)).sort((a, b) => a.ko - b.ko)
    .map(i => (!i.st.result.winner ? 'D' : i.st.result.winner === code ? 'W' : 'L'));
}
function testsTodayHTML(c) {
  const t = now();
  const all = allTests(c).filter(x => !x.final || c.games[x.id] || true);
  const info = all.map(x => ({ x, i: testInfo(c, x) }));
  const on = info.filter(a => a.i.st.phase !== 'pre' && a.i.st.phase !== 'done');
  const next = info.filter(a => a.i.st.phase === 'pre').sort((a, b) => a.x.day - b.x.day).slice(0, 4);
  const done = info.filter(a => a.i.st.phase === 'done').sort((a, b) => b.x.day - a.x.day).slice(0, 4);
  // Semis and the Final: who's on track until they start.
  const card = a => {
    if (!a.i.g && a.x.series && !a.x.home) { const sd = seriesSides(c, a.x.series, t); return testCardHTML(c, Object.assign({}, a.x, { home: sd.home, away: sd.away })); }
    if (!(a.x.final || a.x.semi) || a.i.g) return testCardHTML(c, a.x);
    const [home, away] = knockoutSides(c, a.x, t);
    const venue = a.x.semi && home ? T_GROUNDS[home][hash(a.x.id) % T_GROUNDS[home].length] : a.x.venue;
    return testCardHTML(c, Object.assign({}, a.x, { home, away, venue }));
  };
  const block = (title, list) => list.length ? `<h3 class="cku-h">${title}</h3><div class="cku-games">${list.map(card).join('')}</div>` : '';
  return raceHTML(c) + block('Now', on) + block('Coming up', next) + block('Results', done) || '<p class="uni-muted">Nothing on yet.</p>';
}
function testsSeriesHTML(c) {
  const t = now();
  const rows = c.series.map(s => {
    const sc = seriesScore(c, s, t);
    const n = s.tests.length;
    let state;
    const over = sc.played === n;
    const lead = sc[s.home] - sc[s.away];
    const nm = x => nation(x).name;
    if (!sc.played && !sc.live) state = `Starts ${dy(cycleDay(c, s.tests[0].day))}`;
    else if (over) state = lead ? `${nm(lead > 0 ? s.home : s.away)} won ${Math.max(sc[s.home], sc[s.away])}–${Math.min(sc[s.home], sc[s.away])}` : `Drawn ${sc[s.home]}–${sc[s.away]}`;
    else state = lead ? `${nm(lead > 0 ? s.home : s.away)} lead ${Math.max(sc[s.home], sc[s.away])}–${Math.min(sc[s.home], sc[s.away])}` : `Level ${sc[s.home]}–${sc[s.away]}`;
    const openS = V.series === s.id;
    return { s, sc, over, html: `<div class="cku-series${openS ? ' open' : ''}">
      <button class="cku-sline" data-cact="series" data-v="${s.id}">
        <span class="cku-sflags">${flag(s.home, 34)}${flag(s.away, 34)}</span>
        <span class="cku-sname"><b>${nm(s.home)} v ${nm(s.away)}</b><small>${s.trophy ? esc(s.trophy) + ' · ' : ''}${n} Tests${s.legs ? ` · rounds ${s.tests.map(x => x.round + 1).join(' and ')}` : ''}</small></span>
        <span class="cku-sstate${sc.live ? ' live' : ''}">${sc.live ? '<span class="cku-live">LIVE</span> ' : ''}${esc(state)}</span>
      </button>
      ${openS ? `<div class="cku-games">${allTests(c).filter(x => x.series === s).map(x => testCardHTML(c, x)).join('')}</div>` : ''}
    </div>` };
  });
  const live = rows.filter(r => r.sc.live || (r.sc.played && !r.over));
  const upcoming = rows.filter(r => !r.sc.live && !r.sc.played);
  const done = rows.filter(r => r.over).reverse();
  const sect = (h, list) => list.length ? `<h3 class="cku-h">${h}</h3>${list.map(r => r.html).join('')}` : '';
  return sect('In progress', live) + sect('Coming up', upcoming) + sect('Finished', done);
}
// WTC 2 on: a round at a time, each series with its two Tests.
function seriesState(c, s, t) {
  const sc = seriesScore(c, s, t), n = s.tests.length, nm = x => nation(x).name;
  const lead = sc[s.home] - sc[s.away], hi = Math.max(sc[s.home], sc[s.away]), lo = Math.min(sc[s.home], sc[s.away]);
  if (!sc.played && !sc.live) return { sc, text: `Starts ${dy(cycleDay(c, s.tests[0].day))}` };
  if (sc.played === n) return { sc, over: true, text: lead ? `${nm(lead > 0 ? s.home : s.away)} win ${hi}–${lo}` : `Drawn ${hi}–${lo}` };
  return { sc, text: lead ? `${nm(lead > 0 ? s.home : s.away)} lead ${hi}–${lo}` : `Level ${hi}–${lo}` };
}
function testsRoundsHTML(c) {
  const t = now();
  if (V.tround == null || !V.tmanual) V.tround = roundOfNow(c, t);
  const r = V.tround;
  const legs = c.series[0] && c.series[0].legs;
  const name = r < T2_ROUNDS ? `Round ${r + 1}${r === T2_ROUNDS - 1 && !legs ? ': the decider' : ''}` : 'Semi-finals and Final';
  const first = r < T2_ROUNDS ? cycleDay(c, r * roundDays(c)) : cycleDay(c, c.semis[0].day);
  const pager = `<div class="cku-pager">
      <button data-cact="tround" data-v="${r - 1}" ${r <= 0 ? 'disabled' : ''} aria-label="Previous">‹</button>
      <div><b>${name}</b><small>${dy(first)}</small></div>
      <button data-cact="tround" data-v="${r + 1}" ${r >= T2_ROUNDS ? 'disabled' : ''} aria-label="Next">›</button>
    </div>`;
  if (r >= T2_ROUNDS) {
    const ko = allTests(c).filter(x => x.semi || x.final).map(x => {
      if (c.games[x.id]) return testCardHTML(c, x);
      const [home, away] = knockoutSides(c, x, t);
      const venue = x.semi && home ? T_GROUNDS[home][hash(x.id) % T_GROUNDS[home].length] : x.venue;
      return testCardHTML(c, Object.assign({}, x, { home, away, venue }));
    });
    return pager + `<div class="cku-games">${ko.join('')}</div>`;
  }
  if (isOne(c)) {
    const inR = c.series.filter(s => s.round === r);
    const note = r === T2_ROUNDS - 1 && !c.decided ? '<p class="uni-muted">Round 10 pairs off the table once round 9 is over: 1st v 2nd, 3rd v 4th, 5th v 6th, 7th v 8th, the higher side at home. These are the pairs if it finished now.</p>' : '';
    const cards = inR.map(s => {
      const sd = seriesSides(c, s, t);
      const tt = s.tests[0];
      const venue = tt.venue || (sd.home ? T_GROUNDS[sd.home][hash(s.id) % T_GROUNDS[sd.home].length] : '');
      return testCardHTML(c, { id: tt.id, day: tt.day, venue, home: sd.home, away: sd.away, series: s, k: 0, round: r });
    });
    const out = T_CODES.filter(n => !inR.some(s => { const sd = seriesSides(c, s, t); return sd.home === n || sd.away === n; }));
    return pager + note + `<div class="cku-games">${cards.join('')}</div>` + (out.length ? `<p class="uni-muted">Sitting this round out: ${out.map(n => nation(n).name).join(', ')}.</p>` : '');
  }
  if (c.series[0] && c.series[0].legs) {
    const inR = allTests(c).filter(x => x.round === r);
    const slot = k => {
      const xs = inR.filter(x => x.slot === k);
      if (!xs.length) return '';
      const out = T_CODES.filter(n => !xs.some(x => x.home === n || x.away === n));
      return `<h3 class="cku-h">${k ? 'Second' : 'First'} Test of the round · ${dy(cycleDay(c, xs[0].day))}</h3>
        <div class="cku-games">${xs.map(x => {
          return testCardHTML(c, x);
        }).join('')}</div>${out.length ? `<p class="uni-muted">Bye: ${out.map(n => nation(n).name).join(', ')}.</p>` : ''}`;
    };
    return pager + slot(0) + slot(1);
  }
  const list = c.series.filter(s => s.round === r);
  const bye = r < T2_ROUNDS - 1 ? T_CODES.filter(x => !list.some(s => s.home === x || s.away === x)) : [];
  const note = r === T2_ROUNDS - 1 && !c.decided ? '<p class="uni-muted">Round 10 pairs off the table once round 9 is over: 1st v 2nd, 3rd v 4th, 5th v 6th, 7th v 8th, the higher side at home. These are the pairs if it finished now.</p>' : '';
  return pager + note + list.map(s => {
    const sd = seriesSides(c, s, t);
    const st = s.home ? seriesState(c, s, t) : { sc: {}, text: `${ORDN[sd.seeds[0]]} v ${ORDN[sd.seeds[1]]} · starts ${dy(cycleDay(c, s.tests[0].day))}` };
    const fav = isFav(TS, sd.home) || isFav(TS, sd.away);
    return `<div class="cku-series open${fav ? ' cku-fav' : ''}">
      <div class="cku-sline">
        <span class="cku-sflags">${flag(sd.home, 34)}${flag(sd.away, 34)}</span>
        <span class="cku-sname"><b>${nation(sd.home).name} v ${nation(sd.away).name}</b><small>${s.trophy ? esc(s.trophy) + ' · ' : ''}${sd.proj ? 'on track' : 'two Tests'}</small></span>
        <span class="cku-sstate${st.sc.live ? ' live' : ''}">${st.sc.live ? '<span class="cku-live">LIVE</span> ' : ''}${esc(st.text)}</span>
      </div>
      <div class="cku-games">${s.tests.map((tt, k) => testCardHTML(c, { id: tt.id, day: tt.day, venue: tt.venue, home: sd.home, away: sd.away, series: s, k })).join('')}</div>
    </div>`;
  }).join('') + (bye.length ? `<p class="uni-muted">Sitting this round out: ${bye.map(x => nation(x).name).join(', ')}.</p>` : '');
}
function testsTableHTML(c) {
  const rows = c.table || wtcTable(c, now());
  return `<div class="cku-table"><table>
    <thead><tr><th></th><th class="l">Team</th><th>M</th><th>W</th><th>L</th><th>D</th><th>Pts</th><th class="l cku-fcol">Form</th><th>PCT</th></tr></thead>
    <tbody>${rows.map((r, k) => `<tr class="cku-trow${k === 3 ? ' cut' : ''}" style="--t:${tintOf(r.team)}"><td>${k + 1}</td><td class="l"><span class="cku-tn">${flag(r.team, 32)} ${nation(r.team).name}</span></td>
      <td>${r.m}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td>${r.pts}</td><td class="l cku-fcol"><span class="cku-form">${formOf(c, r.team).slice(-5).map(f => `<i class="${f}">${f}</i>`).join('')}</span></td>
      <td class="b cku-pct"><span>${r.m ? r.pct.toFixed(1) : '–'}</span><i><u style="width:${clamp(r.pct || 0, 0, 100).toFixed(0)}%"></u></i></td></tr>`).join('')}</tbody>
  </table><p class="uni-muted">Win 12, draw 4, tie 6. Ranked on the percentage of points played for.${c.fmt === 2 && !(c.series[0] && c.series[0].legs) ? ' After round 9 the table pairs off for round 10 (1st v 2nd, 3rd v 4th and so on).' : ''} The top four play semi-finals (1st v 4th, 2nd v 3rd) at the higher seed's home from ${dy(cycleDay(c, c.semis ? c.semis[0].day : c.final.day))}; a drawn semi sends the higher seed through. The winners meet in the WTC Final at ${esc(c.final.venue)}, ${dy(cycleDay(c, c.final.day))}.</p></div>`;
}
function testsStatsHTML(c) {
  const st = testStats(c, now());
  const tabs = [['runs', 'Most runs'], ['wkts', 'Most wickets']].map(([k, l]) => `<button class="${V.tstat === k ? 'on' : ''}" data-cact="tstat" data-v="${k}">${l}</button>`).join('');
  const nm = x => `<button class="cku-pl" data-cact="player" data-v="${esc(x.p)}">${flag(x.team, 22)} ${esc(x.p)}</button>`;
  let body, top = '';
  const lead = (x, n, what, more) => `<button class="cku-lead" data-cact="player" data-v="${esc(x.p)}" style="--t:${tintOf(x.team)}">${flag(x.team, 64)}<span><small>${nation(x.team).name}</small><b>${esc(x.p)}</b><small>${more}</small></span><span class="cku-lead-n">${n}<small>${what}</small></span></button>`;
  if (V.tstat === 'wkts') {
    const rows = st.bowl.filter(x => x.balls).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 20);
    if (rows[0]) top = lead(rows[0], rows[0].w, 'wickets', `Avg ${rows[0].w ? (rows[0].r / rows[0].w).toFixed(1) : '–'} · best ${rows[0].best[0]}/${rows[0].best[1]}`);
    body = `<thead><tr><th></th><th class="l">Bowler</th><th>Wkts</th><th>Avg</th><th>Econ</th><th>5w</th><th>Best</th></tr></thead><tbody>${rows.map((x, k) =>
      `<tr><td>${k + 1}</td><td class="l">${nm(x)}</td><td class="b">${x.w}</td><td>${x.w ? (x.r / x.w).toFixed(1) : '–'}</td><td>${(x.r * 6 / x.balls).toFixed(2)}</td><td>${x.f5}</td><td>${x.best[0]}/${x.best[1]}</td></tr>`).join('')}</tbody>`;
  } else {
    const rows = st.bat.filter(x => x.inn).sort((a, b) => b.r - a.r).slice(0, 20);
    if (rows[0]) top = lead(rows[0], rows[0].r, 'runs', `Avg ${rows[0].inn - rows[0].no ? (rows[0].r / (rows[0].inn - rows[0].no)).toFixed(1) : '–'} · highest ${rows[0].hs}${rows[0].hsNo ? '*' : ''}`);
    body = `<thead><tr><th></th><th class="l">Batter</th><th>Inn</th><th>Runs</th><th>HS</th><th>Avg</th><th>100s</th><th>50s</th></tr></thead><tbody>${rows.map((x, k) =>
      `<tr><td>${k + 1}</td><td class="l">${nm(x)}</td><td>${x.inn}</td><td class="b">${x.r}</td><td>${x.hs}${x.hsNo ? '*' : ''}</td><td>${x.inn - x.no ? (x.r / (x.inn - x.no)).toFixed(1) : '–'}</td><td>${x.f100}</td><td>${x.f50}</td></tr>`).join('')}</tbody>`;
  }
  return `<div class="cku-pills">${tabs}</div>${top}<div class="cku-table"><table>${body}</table>${st.bat.length ? '' : '<p class="uni-muted">Nothing yet: stats start with the first ball.</p>'}</div>`;
}
function testsHistoryHTML() {
  if (!TS.history.length) return '<p class="uni-muted">No cycle has finished yet.</p>';
  const nm = c => (c ? nation(c).name : '');
  const titles = {};
  TS.history.forEach(h => (h.champion ? [h.champion] : h.joint || []).forEach(c => (titles[c] = (titles[c] || 0) + 1)));
  return `<div class="cku-table"><table><thead><tr><th class="l">Cycle</th><th class="l">Champion</th><th class="l">Final</th><th class="l">Top of the table</th><th class="l">Most runs</th><th class="l">Most wickets</th></tr></thead>
    <tbody>${TS.history.slice().reverse().map(h => { const c = TS.cycles.find(x => x.n === h.n); const st = c && (c.stats || testStats(c, Infinity));
      const tb = st && st.bat.slice().sort((a, b) => b.r - a.r)[0], tw = st && st.bowl.slice().sort((a, b) => b.w - a.w)[0];
      return `<tr><td class="l">${cycleName(h.n)}</td><td class="l">${h.champion ? `<span class="cku-tn">${flag(h.champion, 22)} <b>${nm(h.champion)}</b></span>` : h.unfinished ? 'Not finished' : `Joint: ${h.joint.map(nm).join(' & ')}`}</td>
        <td class="l">${h.champion ? `beat ${nm(h.runnerUp)} ${esc(h.margin)}` : h.unfinished ? 'Ended early for the new format' : 'Drawn'}</td><td class="l">${nm(h.top)}</td><td class="l">${tb ? esc(tb.p) + ' ' + tb.r : ''}</td><td class="l">${tw ? esc(tw.p) + ' ' + tw.w : ''}</td></tr>`; }).join('')}</tbody></table></div>
    <h3 class="cku-h">WTC titles</h3><div class="cku-titles">${Object.entries(titles).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<span>${flag(c, 22)} ${nm(c)} <b>${n}</b></span>`).join('')}</div>`;
}
function testsScreenHTML() {
  const c = cycleOf(TS);
  const legs = c.series[0] && c.series[0].legs;
  const subs = [['today', 'Today'], ['series', c.fmt === 2 ? 'Rounds' : 'Series'], ...(legs ? [['rivals', 'Series']] : []), ['table', 'Table'], ['stats', 'Stats'], ['records', 'Records'], ['history', 'History']].map(([k, l]) =>
    `<button class="${V.ttab === k ? 'on' : ''}" data-cact="ttab" data-v="${k}">${l}</button>`).join('');
  let body;
  if (V.ttab === 'series') body = c.fmt === 2 ? testsRoundsHTML(c) : testsSeriesHTML(c);
  else if (V.ttab === 'rivals') body = testsSeriesHTML(c);
  else if (V.ttab === 'records') body = recordsHTML(true);
  else if (V.ttab === 'table') body = testsTableHTML(c);
  else if (V.ttab === 'stats') body = testsStatsHTML(c);
  else if (V.ttab === 'history') body = testsHistoryHTML();
  else body = testsTodayHTML(c);
  let banner = '';
  if (!isOne(c)) banner = `<div class="cku-banner cku-new"><div><b>New: ten rounds, every nation plays once a round</b><small>${cycleName(c.n)} is in an old format. Switch now and the Test Universe starts again at ${cycleName(1)}, from ${dy(testsFirstStart(now(), timesOf(TS).a))} at ${hhmm12(timesOf(TS).a)}: rounds 1 to 9 everyone plays everyone, round 10 pairs off the table, then the semi-finals and the Final. Your players, their talent and names stay; the old cycles and their records go. Or let ${cycleName(c.n)} finish and the new format starts after it.</small></div><button type="button" class="uni-ctl uni-ctl-go" data-cact="tswitch">Switch now</button></div>`;
  if (c.champion && c.champion !== 'none') {
    const h = TS.history[TS.history.length - 1];
    banner = `<div class="cku-banner">${c.champion !== 'joint' ? flag(c.champion, 30) : ''}<div><b>${c.champion !== 'joint' ? nation(c.champion).name + ' are World Test Champions' : 'Joint World Test Champions: ' + h.joint.map(x => nation(x).name).join(' & ')}</b><small>${cycleName(c.n + 1)} starts ${dy(cycleDay(c, c.nextDay))}</small></div></div>`;
  }
  return `<div class="uni-wrap cku">
    ${typeof window.uniSportTabsHTML === 'function' ? window.uniSportTabsHTML() : ''}
    <div class="cku-top"><div><div class="uni-eyebrow">Cricket Universe · Tests${TS.mode === 'test' ? ' · test mode' : ''}</div><h1 class="uni-title">${cycleName(c.n)}</h1></div>${compSwitch()}</div>
    ${controlsHTML(true)}
    ${banner}
    <div class="cku-subs">${subs}</div>
    ${body}
  </div>`;
}

function testModalHTML() {
  if (!TS) return '';
  const c = cycleOf(TS);
  const x = allTests(c).find(a => a.id === V.open);
  const g = x && c.games[x.id];
  if (!g || g.slim) return '';
  const i = testInfo(c, x);
  const st = i.st;
  const started = st.inn ? st.inn.map((s, j) => !!s) : [];
  const shown = V.oInn == null || !started[V.oInn] ? Math.max(0, st.cur) : V.oInn;
  const nm = cd => nation(cd).name;
  const line = cd => {
    const sc = testScores(g, st, cd);
    const bat = st.phase === 'live' && st.cur >= 0 && g.inn[st.cur].team === cd;
    return `<div class="sc-team${bat ? ' now' : ''}">${flag(cd, 40)}<span class="sc-tn">${nm(cd)}</span><span class="sc-ts">${sc ? sc.replace(/^(.*) & /, '<em>$1 &amp;</em> ') : '<span class="dim">Yet to bat</span>'}</span></div>`;
  };
  const innN = j => g.inn.slice(0, j + 1).filter(n => n.team === g.inn[j].team).length;
  // Only innings that have started: the rest would give the game away.
  const tabs = g.inn.map((inn, j) => started[j] ? `<button data-cact="inn" data-v="${j}" class="${j === shown ? 'on' : ''}">${inn.team} ${innN(j) === 1 ? '1st' : '2nd'}</button>` : '').join('');
  const s = st.inn && st.inn[shown];
  const live = st.phase === 'live' && st.cur === shown;
  let upto = 0;
  if (live) { const tt = testTimes(g, i.ds)[shown].t; const t = now(); while (upto < tt.length && tt[upto] <= t) upto++; }
  const inn = g.inn[shown];
  const story = st.phase === 'done' ? storyBox(matchStory('test', g, g.inn.map(z => replay(z)), g.result, x.venue)) : '';
  const days = dayByDay(c, x, g, i.ds, st);
  const body = story + (days ? `<div class="cku-days"><b>Stumps, day by day</b>${days}</div>` : '') + (s ? inningsBody(s, inn, nm(inn.team), nm(inn.team === g.home ? g.away : g.home), live, upto, st.phase !== 'done' && !s.done, tintOf(inn.team), tintOf(inn.team === g.home ? g.away : g.home))
    + (inn.dec && s.done ? '<p class="cku-small"><b>Declared.</b></p>' : '')
    : '<p class="uni-muted" style="padding:16px 2px">Play hasn\'t started.</p>');
  const what = koLabel(c, x, false);
  const toss = `${nm(g.toss)} won the toss and ${g.toss === g.batFirst ? 'batted' : 'bowled'}${g.followOn && started[2] ? ` · ${nm(g.inn[2].team)} followed on` : ''}`;
  const full = testStatus(i), stand = st.phase === 'pre' || st.phase === 'done' ? '' : testLead(g, st);
  const when = stand ? full.replace(': ' + stand, '') : '';
  const rain = g.lost.map((l, d) => (l && (st.phase === 'done' || d < st.day || (d === st.day && st.phase === 'stumps')) ? `day ${d + 1}: ${l === 90 ? 'washed out' : l + ' overs lost'}` : null)).filter(Boolean);
  return `<div class="sc-panel cku-panel" role="dialog" aria-modal="true" aria-label="Scorecard">
    <div class="sc-head cku-tint" style="${tints(g.home, g.away)}">
      <div class="sc-bar"><button class="sc-icon" data-cact="close" aria-label="Close">✕</button><span class="sc-label">${esc(what)} · ${esc(x.venue)}</span><span class="sc-icon"></span></div>
      ${line(g.home)}${line(g.away)}
      <div class="sc-status">${esc(stand || full)}${when ? `<small class="cku-when">${esc(when)}</small>` : ''}<small class="cku-toss">${esc(toss)}${rain.length ? ' · Rain: ' + esc(rain.join(', ')) : ''}</small></div>
      <div class="sc-tabs">${tabs}</div>
    </div>
    <div class="sc-body">${body}</div>
  </div>`;
}

function storyBox(sty) {
  if (!sty) return '';
  return `<div class="cku-story"><b>${esc(sty.head)}</b>${sty.notes.map(n => `<span>${esc(n)}</span>`).join('')}${sty.potm ? `<small>Player of the Match: <b>${esc(sty.potm.p)}</b>${sty.potm.line ? ' · ' + esc(sty.potm.line) : ''}</small>` : ''}</div>`;
}
// "Smith 112*, Head 40*"
function notOuts(s) { return s && !s.done ? s.bat.filter(b => b.in && !b.out).map(b => `${b.p.split(' ').slice(-1)[0]} ${b.r}*`).join(', ') : ''; }
// One line on where a Test is: "Australia 3/245 (Smith 112*, Head 40*) · lead by 45"
function testLine(g, s) {
  if (s.cur < 0) return '';
  const k = s.cur, inn = s.inn[k], team = g.inn[k].team;
  const no = notOuts(inn);
  const lead = k === 0 ? '' : testLead(g, s).replace(nation(team).name + ' ', '');
  return `${nation(team).name} ${inn.allOut ? '' : inn.wkts + '/'}${inn.runs}${g.inn[k].dec && inn.done ? 'd' : ''}${no ? ` (${no})` : ''}${lead ? ' · ' + lead : ''}`;
}
// Each day's close of play, as far as it's got.
function dayByDay(c, x, g, ds, st) {
  const t = now(), rows = [], end = testEnd(g, ds);
  for (let d = 0; d < g.caps.length; d++) {
    if (d === 5 && !g.caps[5]) break;
    const close = dayClose(g, ds, d);
    if (ds(d) > t) break;
    if (!g.caps[d]) { rows.push(`<li><span>Day ${d + 1}</span><p>Washed out</p></li>`); continue; }
    if (end <= t && (end <= close || close > t)) { rows.push(`<li><span>Day ${d + 1}</span><p>${esc(testStatus({ g, st: { phase: 'done', result: g.result }, ds, semi: !!x.semi }))}</p></li>`); break; }
    if (close > t) { rows.push(`<li class="now"><span>Day ${d + 1}</span><p>Play under way</p></li>`); break; }
    rows.push(`<li><span>Day ${d + 1}</span><p>${esc(testLine(g, testAt(g, ds, close - 1)))}${g.lost[d] ? ' <i>Rain</i>' : ''}</p></li>`);
  }
  return rows.length ? `<ul>${rows.join('')}</ul>` : '';
}
function startTests(mode) {
  const p = tpick();
  TS = createTests({ now: now(), mode: mode === 'test' ? 'test' : 'normal', startNow: mode !== 'normal', ratings: p.r, preset: p.preset });
  saveKickoffs(true);
  V.tpick = null;
  advanceTests(TS, now());
  saveTests();
  V.ttab = 'today';
}

// ---------- following: your teams and players ----------
// X.follow = { teams, players, level } on the BBL and Tests universes.
// level: 'quiet' (only what you follow), 'mine' (everything on what you
// follow, the headlines elsewhere), 'all' (everything everywhere).
function followOf(X) { const f = (X && X.follow) || {}; return { teams: f.teams || [], players: f.players || [], level: f.level || 'mine' }; }
function isFav(X, c) { return !!c && followOf(X).teams.includes(c); }
function toggleFollow(X, kind, v) {
  const f = followOf(X);
  const list = f[kind];
  const i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1); else list.push(v);
  X.follow = f;
}
const LEVELS = [
  { id: 'quiet', name: 'Just mine', blurb: 'Only games with your teams or players: first ball, their big moments, the result.' },
  { id: 'mine', name: 'Mine + headlines', blurb: 'Everything on your teams and players. Every other game: first ball, the result and anything special (a hat-trick, a double hundred), plus the stumps round-up in the Tests.' },
  { id: 'all', name: 'Everything', blurb: 'Every game in full: innings breaks, milestones, big wickets, lunch, tea and stumps. A lot of alerts.' },
];
function followHTML(tests) {
  const X = tests ? TS : U, f = followOf(X);
  const codes = tests ? T_CODES : D().BBL_CODES;
  const tl = tests ? flag : tile, tn = tests ? c => nation(c).name : c => team(c).short;
  const names = Object.keys(X.players).filter(p => !X.players[p].gone).sort((a, b) => a.localeCompare(b));
  return `<div class="cku-times cku-follow">
    <div class="uni-eyebrow">Your ${tests ? 'nations' : 'teams'}</div>
    <div class="cku-chips">${codes.map(c => `<button class="cku-chip${f.teams.includes(c) ? ' on' : ''}" data-cact="follow-team" data-v="${c}">${tl(c, 20)} ${tn(c)}</button>`).join('')}</div>
    <div class="uni-eyebrow">Your players</div>
    <div class="cku-chips">${f.players.map(p => `<button class="cku-chip on" data-cact="follow-player" data-v="${esc(p)}" title="Stop following">${esc(p)} ✕</button>`).join('') || '<span class="uni-muted">None yet: add one here, or tap a name in the stats or records.</span>'}</div>
    <div class="cku-times-row"><input class="cku-pinput" list="cku-plist" placeholder="Add a player" data-follow-input aria-label="Player to follow">
      <datalist id="cku-plist">${names.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
      <button type="button" class="uni-ctl" data-cact="follow-add">Follow</button></div>
    <div class="uni-eyebrow">Alerts</div>
    <div class="cku-pills">${LEVELS.map(l => `<button class="${f.level === l.id ? 'on' : ''}" data-cact="follow-level" data-v="${l.id}">${l.name}</button>`).join('')}</div>
    <p class="uni-muted">${LEVELS.find(l => l.id === f.level).blurb}${alertsApi() && !alertsApi().on ? ' Turn on Kick-off alerts to get them on this device.' : ''}</p>
    <div class="cku-times-row"><button type="button" class="uni-ctl" data-cact="follow">Done</button></div>
  </div>`;
}
function followAdd() {
  const X = V.comp === 'tests' ? TS : U;
  const inp = document.querySelector('.cku [data-follow-input]');
  if (!inp || !X) return;
  const q = inp.value.trim().toLowerCase();
  const p = Object.keys(X.players).find(n => n.toLowerCase() === q) || Object.keys(X.players).find(n => n.toLowerCase().includes(q) && q.length >= 3);
  if (!p) { alert('No player by that name in this Universe.'); return; }
  const f = followOf(X);
  if (!f.players.includes(p)) f.players.push(p);
  X.follow = f;
  saveAny();
}
// The Squads panel. Per nation or club: the batting order and the eleven
// (X.sides, dragged about in cricket.js's squad list), and per player his
// batting and bowling (50 is an average Test or BBL player) and personality.
// A change counts from the next game to start (ones under way are already
// played out) and moves where the player drifts back to between seasons.
const tier = v => (v >= 80 ? ' t4' : v >= 65 ? ' t3' : v >= 45 ? ' t2' : '');
function talentInput(p, pl, k) {
  return `<input class="cku-tin${tier(pl[k])}" type="number" inputmode="numeric" min="15" max="95" step="1" value="${pl[k]}" data-ptal="${esc(p)}" data-k="${k}" aria-label="${esc(p)} ${k === 'bat' ? 'batting' : 'bowling'}">`;
}
function styleSelect(p, pl, tests) {
  const s = styleOf(p, pl), own = presetOf(p, pl);
  const opt = (id, name) => `<option value="${id}"${id === s ? ' selected' : ''}>${esc(name)}</option>`;
  return `<select class="cku-sty${s === 'none' ? '' : ' on'}" data-psty="${esc(p)}" aria-label="${esc(p)} personality">${opt('none', 'No personality')}${own ? `<optgroup label="His own">${opt('own', '★ ' + own.tag)}</optgroup>` : ''}${
    ['Batting', 'Bowling', 'Either'].map(k => `<optgroup label="${k}">${Object.keys(STYLES).filter(id => STYLES[id].kind === k && (!tests || !STYLES[id].t20 || id === s)).map(id => opt(id, STYLES[id].name)).join('')}</optgroup>`).join('')}</select>`;
}
const squadLists = tests => (tests ? D().TEST_SQUADS : D().BBL_SQUADS);
function sideNow(X, tests, code) {
  const list = squadLists(tests)[code] || [], xi = sideXI(X.sides, X.players, code, list);
  const keeper = sideKeeper(X.sides, X.players, code, (tests ? D().TEST_KEEPERS : D().BBL_KEEPERS)[code], xi);
  const all = list.map(p => nameIn(X.players, p)).filter(p => X.players[p] && X.players[p].team === code && !X.players[p].gone);
  const gone = [];
  Object.keys(X.players).forEach(p => { const pl = X.players[p]; if (pl.team !== code) return; if (pl.gone) gone.push(p); else if (!all.includes(p)) all.push(p); });
  const bowls = xi.filter(p => p !== keeper).sort((a, b) => X.players[b].bowl - X.players[a].bowl).slice(0, 6);
  return { xi, keeper, bench: all.filter(p => !xi.includes(p)), bowls, gone };
}
const changed = pl => !!pl.orig || pl.style !== undefined || pl.spin0 !== undefined;
function talentHTML(tests) {
  const X = tests ? TS : U;
  const codes = tests ? T_CODES : D().BBL_CODES;
  const tl = tests ? flag : tile, tn = tests ? c => nation(c).name : c => team(c).name;
  if (!codes.includes(V.tteam)) V.tteam = codes[0];
  const code = V.tteam, side = sideNow(X, tests, code), P = X.players;
  const edits = side.xi.concat(side.bench).filter(p => changed(P[p])).length + side.gone.length + (X.sides && X.sides[code] ? 1 : 0);
  const mean = (list, k, n) => { const v = list.map(p => P[p][k]).sort((a, b) => b - a).slice(0, n); return Math.round(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)); };
  const os = tests ? 0 : side.xi.filter(p => D().BBL_OVERSEAS.has(P[p].was || p)).length;
  const real = side.bowls.filter(p => P[p].bowl >= 45).length;
  const row = p => {
    const pl = P[p];
    return { p, bowls: side.bowls.includes(p),
      name: V.names ? `<input class="cku-nin" type="text" maxlength="40" value="${esc(p)}" data-pren="${esc(p)}" aria-label="Rename ${esc(p)}">`
        : `<button type="button" class="cku-pl" data-cact="player" data-v="${esc(p)}">${esc(p)}</button>`,
      tags: `${p === side.keeper ? '<em>WK</em>' : ''}${!tests && D().BBL_OVERSEAS.has(pl.was || p) ? '<em class="os">OS</em>' : ''}${changed(pl) ? '<span class="cku-star" title="Changed">●</span>' : ''}`,
      ctl: `<label class="cku-rt">Bat ${talentInput(p, pl, 'bat')}</label><label class="cku-rt">Bowl ${talentInput(p, pl, 'bowl')}</label>${styleSelect(p, pl, tests)}`,
      end: V.names ? '' : `<button type="button" class="cksq-x" data-cact="squad-del" data-v="${esc(p)}" aria-label="Delete ${esc(p)}" title="Delete">✕</button>` };
  };
  return `<div class="cku-times cku-follow cku-squad" style="--t:${tintOf(code)}">
    <div class="cku-chips">${codes.map(c => `<button class="cku-chip${c === code ? ' on' : ''}" data-cact="talent-team" data-v="${c}" aria-pressed="${c === code}">${tl(c, 20)} ${tests ? tn(c) : team(c).short}</button>`).join('')}</div>
    <div class="cku-sqh">${tl(code, 46)}<b>${tn(code)}</b><span><big>${mean(side.xi, 'bat', 7)}</big>Batting</span><span><big>${mean(side.xi.filter(p => p !== side.keeper), 'bowl', 5)}</big>Bowling</span></div>
    ${window.Cricket.ui.squadList({ own: 'universe', comp: V.comp, code, xi: side.xi.map(row), bench: side.bench.map(row),
      note: [os > 3 ? `${os} overseas (max 3)` : '', real < 5 ? `Only ${real} proper bowler${real === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · '),
      hint: 'Drag to set the batting order. Drop a player from the bench onto someone to take his place. A red dot means he bowls.' })}
    ${window.Cricket.ui.goneHTML(side.gone, p => `data-cact="squad-back" data-v="${esc(p)}"`)}
    ${V.nameErr ? `<p class="cku-err">${esc(V.nameErr)}</p>` : ''}
    <div class="cku-times-row cku-sqf"><label>Keeper <select data-pkeep>${side.xi.map(p => `<option${p === side.keeper ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
      <label>New player <input class="cku-nin" type="text" maxlength="40" placeholder="Name" data-padd></label><button type="button" class="uni-ctl" data-cact="squad-add">Add</button></div>
    <details class="cku-sties"${V.sties ? ' open' : ''}><summary>What each personality does</summary><dl>${Object.keys(STYLES).filter(id => !tests || !STYLES[id].t20).map(id => `<div><dt>${STYLES[id].name}</dt><dd>${esc(STYLES[id].blurb)}</dd></div>`).join('')}<div><dt>★ His own</dt><dd>The big names start with one made for them.</dd></div></dl></details>
    <p class="uni-muted">50 is an average ${tests ? 'Test' : 'BBL'} player; the best are in the high 80s. Changes count from the next game to start, and ratings still move a little between ${tests ? 'cycles' : 'seasons'}.</p>
    <div class="cku-times-row">${edits ? `<button type="button" class="uni-ctl" data-cact="talent-undo">Put ${esc(tn(code))} back to default</button>` : ''}<button type="button" class="uni-ctl${V.names ? ' uni-ctl-on' : ''}" data-cact="names">${V.names ? 'Names done' : 'Edit names'}</button><button type="button" class="uni-ctl" data-cact="talent">Done</button></div>
  </div>`;
}
const curX = () => (V.comp === 'tests' ? TS : U);
function setTalent(p, k, v) {
  const X = curX(), pl = X && X.players[p];
  if (!pl || v === '' || !isFinite(v)) return;
  v = Math.round(clamp(Number(v), 15, 95));
  if (v === pl[k]) return;
  if (!pl.orig) pl.orig = { bat: pl.bat, bowl: pl.bowl, bat0: pl.bat0, bowl0: pl.bowl0 };
  pl[k] = v; pl[k + '0'] = v;
  if (pl.orig.bat === pl.bat && pl.orig.bowl === pl.bowl) { Object.assign(pl, pl.orig); delete pl.orig; }
  saveAny();
}
function setStyle(p, s) {
  const pl = curX() && curX().players[p];
  if (!pl) return;
  if (s === (presetOf(p, pl) ? 'own' : 'none')) delete pl.style; else pl.style = s;
  saveAny();
}
function setSpin(p) {
  const pl = curX() && curX().players[p];
  if (!pl) return;
  if (pl.spin0 === undefined) pl.spin0 = !!pl.spin;
  pl.spin = !pl.spin;
  if (pl.spin === pl.spin0) delete pl.spin0;
  saveAny();
}
function setSide(code, change) {
  const X = curX();
  X.sides = X.sides || {};
  X.sides[code] = Object.assign({}, X.sides[code], change);
  saveAny();
}
// The squad list says who moved. Whoever comes in for the keeper takes the
// gloves, unless he's a bowler.
function onSquad(e) {
  const d = e.detail, X = curX();
  if (d.own !== 'universe' || d.comp !== V.comp || !X) return;
  const tests = V.comp === 'tests', k = sideNow(X, tests, d.code).keeper;
  setSide(d.code, d.out === k && X.players[d.inn].bowl < 45 ? { xi: d.xi, keeper: d.inn } : { xi: d.xi });
  lastHTML = '';
  api.render();
}
function squadAdd() {
  const X = curX(), inp = document.querySelector('.cku [data-padd]');
  const name = inp ? inp.value.replace(/\s+/g, ' ').trim() : '';
  V.nameErr = '';
  if (!X || !name) return;
  if (X.players[name] && X.players[name].gone && X.players[name].team === V.tteam) { squadBack(name); return; }
  if (X.players[name]) { V.nameErr = `There's already a ${name} in this Universe.`; return; }
  holdSide(X, V.comp === 'tests', name);
  X.players[name] = { team: V.tteam, bat: 50, bowl: 30, bat0: 50, bowl0: 30, spin: false, added: true };
  saveAny();
}
// Out of the squad. A man who's played keeps his scorecards and records, so
// he's only marked gone (and can come back); one you added who never played
// goes for good. In the XI, the most similar player on the bench takes his
// spot, and a side can't drop below eleven.
function squadDel(p) {
  const X = curX(), pl = X && X.players[p];
  if (!pl || pl.gone) return;
  const tests = V.comp === 'tests', code = pl.team, side = sideNow(X, tests, code), P = X.players;
  V.nameErr = '';
  if (side.xi.length + side.bench.length <= 11) { alert('A side needs eleven. Add a player first, then delete this one.'); return; }
  const played = (tests ? recordsTests(TS, now()) : recordsBBL(U, now())).car[p]
    || (tests ? Object.values(cycleOf(TS).games) : Object.values(seasonOf(U).games)).some(g => (g.inn || []).some(i => i.bat.includes(p)));
  if (pl.added && !played && !confirm(`Delete ${p}? He hasn't played yet, so he can't be brought back.`)) return;
  const i = side.xi.indexOf(p);
  if (i >= 0) {
    const far = q => Math.abs(P[q].bat - pl.bat) + Math.abs(P[q].bowl - pl.bowl);
    const xi = side.xi.slice(), sub = side.bench.slice().sort((a, b) => far(a) - far(b))[0];
    xi[i] = sub;
    X.sides = X.sides || {};
    X.sides[code] = Object.assign({}, X.sides[code], { xi }, side.keeper === p && P[sub].bowl < 45 ? { keeper: sub } : null);
  }
  if (pl.added && !played) delete P[p]; else pl.gone = true;
  if (X.follow && X.follow.players) X.follow.players = X.follow.players.filter(x => x !== p);
  saveAny();
}
function squadBack(p) {
  const X = curX(), pl = X && X.players[p];
  if (!pl) return;
  delete pl.gone;
  V.nameErr = '';
  saveAny();
}
function talentUndo() {
  const X = curX();
  Object.values(X.players).forEach(pl => {
    if (pl.team !== V.tteam) return;
    delete pl.gone;
    if (pl.orig) { Object.assign(pl, pl.orig); delete pl.orig; }
    if (pl.spin0 !== undefined) { pl.spin = pl.spin0; delete pl.spin0; }
    delete pl.style;
  });
  if (X.sides) delete X.sides[V.tteam];
  saveAny();
}
// The games looked ahead to for the alerts are worked out again: the change counts in them too.
function saveAny() { simAhead.clear(); if (V.comp === 'tests') saveTests(); else save(); saveKickoffs(true); }

// ---------- records ----------
function recordsHTML(tests) {
  const R = tests ? recordsTests(TS, now()) : recordsBBL(U, now());
  const tl = tests ? flag : tile, tn = tests ? c => nation(c).name : c => team(c).short;
  const pn = (p, c) => `<button class="cku-pl" data-cact="player" data-v="${esc(p)}">${tl(c, 20)} ${esc(p)}</button>`;
  const vs = r => `v ${tn(r.opp)} · ${tests ? cycleName(r.n) : label(r.n)}`;
  const tbl = (title, heads, rows) => `<h3 class="cku-h">${title}</h3><div class="cku-table"><table><thead><tr><th></th>${heads.map((h, i) => `<th class="${i === 0 || i === heads.length - 1 ? 'l' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r, i) => `<tr><td>${i + 1}</td>${r.map((c, j) => `<td class="${j === 0 || j === r.length - 1 ? 'l' : ''}${j === 1 ? ' b' : ''}">${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${heads.length + 1}" class="l uni-muted">Nothing yet.</td></tr>`}</tbody></table></div>`;
  const car = Object.entries(R.car).map(([p, c]) => Object.assign({ p }, c));
  const top = (key, f, n) => car.filter(f || (x => x[key] > 0)).sort((a, b) => b[key] - a[key] || b.r - a.r).slice(0, n || 10);
  const avg = c => (c.inn - c.no ? (c.r / (c.inn - c.no)).toFixed(1) : '–');
  const tab = V.rec || 'bat';
  const pills = [['bat', 'Batting'], ['bowl', 'Bowling'], ['team', 'Teams'], ['awards', 'Awards']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-cact="rec" data-v="${k}">${l}</button>`).join('');
  let body = '';
  if (tab === 'bat') {
    body = tbl('Most runs', ['Player', 'Runs', 'M', 'Avg', tests ? '100s' : 'SR', 'Best'], top('r').map(c => [pn(c.p, c.team), c.r, c.m, avg(c), tests ? c.f100 : (c.b ? (c.r * 100 / c.b).toFixed(0) : '–'), `${c.hs}${c.hsNo ? '*' : ''}`]))
      + tbl('Highest scores', ['Player', 'Score', 'Balls', 'Game'], R.hs.map(r => [pn(r.p, r.team), `${r.r}${r.no ? '*' : ''}`, r.b, vs(r)]))
      + tbl('Most hundreds', ['Player', '100s', tests ? '200s' : '50s', 'Runs'], top('f100').map(c => [pn(c.p, c.team), c.f100, tests ? c.f200 : c.f50, c.r]))
      + (tests ? '' : tbl('Most sixes', ['Player', '6s', 'Runs', 'M'], top('f6').map(c => [pn(c.p, c.team), c.f6, c.r, c.m]))
        + tbl('Fastest fifties', ['Player', 'Balls', 'Game'], R.fast50.map(r => [pn(r.p, r.team), r.b, vs(r)]))
        + tbl('Fastest hundreds', ['Player', 'Balls', 'Game'], R.fast100.map(r => [pn(r.p, r.team), r.b, vs(r)])))
      + tbl('Most ducks', ['Player', '0s', 'Inn'], top('ducks', null, 5).map(c => [pn(c.p, c.team), c.ducks, c.inn]));
  } else if (tab === 'bowl') {
    body = tbl('Most wickets', ['Player', 'Wkts', 'M', 'Avg', tests ? '5w' : 'Econ', 'Best'], top('w').map(c => [pn(c.p, c.team), c.w, c.m, c.w ? (c.rc / c.w).toFixed(1) : '–', tests ? c.f5 : (c.balls ? (c.rc * 6 / c.balls).toFixed(2) : '–'), `${c.best[0]}/${c.best[1]}`]))
      + tbl('Best bowling', ['Player', 'Figures', 'Game'], R.bb.map(r => [pn(r.p, r.team), `${r.w}/${r.r}`, vs(r)]))
      + tbl(tests ? 'Most five-fors' : 'Most four-fors (or better)', ['Player', tests ? '5w' : '4w+', 'Wkts'], top(tests ? 'f5' : 'f4w', tests ? null : x => x.f4w + x.f5 > 0).map(c => [pn(c.p, c.team), tests ? c.f5 : c.f4w + c.f5, c.w]))
      + `<h3 class="cku-h">Hat-tricks</h3>${R.hats.length ? `<ul class="cku-list">${R.hats.map(h => `<li>${pn(h.p, h.team)} <span class="uni-muted">${vs(h)}</span></li>`).join('')}</ul>` : '<p class="uni-muted">None yet.</p>'}`;
  } else if (tab === 'team') {
    const tot = r => `${r.allOut || r.wkts >= 10 ? '' : r.wkts + '/'}${r.runs}${r.dec ? 'd' : ''}`;
    body = tbl('Highest totals', ['Team', 'Total', 'Game'], R.hi.map(r => [`<span class="cku-tn">${tl(r.team, 20)} ${tn(r.team)}</span>`, tot(r), vs(r)]))
      + tbl('Lowest totals', ['Team', 'Total', 'Game'], R.lo.map(r => [`<span class="cku-tn">${tl(r.team, 20)} ${tn(r.team)}</span>`, r.runs, vs(r)]))
      + tbl('Highest chases', ['Team', 'Runs', 'Game'], R.chase.map(r => [`<span class="cku-tn">${tl(r.team, 20)} ${tn(r.team)}</span>`, r.runs, vs(r)]));
  } else {
    body = tbl('Most Player of the Match awards', ['Player', 'Awards', 'M'], top('potm', null, 10).map(c => [pn(c.p, c.team), c.potm, c.m]));
  }
  return `<div class="cku-pills">${pills}</div><p class="uni-muted">Every game since ${tests ? cycleName(R.from) : label(R.from)} (${R.games} so far). Tap a name for the player's page.</p>${body}`;
}

// ---------- a player's page ----------
function styleChips(p, tests) {
  const X = tests ? TS : U, pl = X.players[p];
  const tr = traitsOf(p, tests ? 'test' : 't20', pl);
  const out = [];
  if (tr.tag) out.push(tr.tag);
  if (bigWicket(p, pl, tests ? 'test' : 't20')) out.push('Prize wicket');
  if (tr.tempo >= 0.45) out.push('Attacking'); else if (tr.tempo <= -0.3) out.push('Patient');
  if (tr.solid >= 0.45) out.push('Hard to dislodge'); else if (tr.solid <= -0.3) out.push('Loose');
  if (tr.nerves >= 0.45) out.push('Nervy starter');
  if (tr.big >= 0.5) out.push('Big-game player');
  if (!tests && tr.finish >= 0.5) out.push('Finisher');
  if (!tests && tr.pp >= 0.5) out.push('Powerplay hitter');
  if (pl && pl.bowl >= 45) {
    if (tr.strike >= 0.45) out.push('Wicket-taker');
    if (tr.econ >= 0.45) out.push('Economical'); else if (tr.econ <= -0.4) out.push('Expensive');
    if (tr.newBall >= 0.5) out.push('New-ball bowler');
    if (!tests && tr.death >= 0.5) out.push('Death bowler');
  }
  if (tr.golden >= 0.5) out.push('Golden arm');
  return [...new Set(out)];
}
function playerHTML(p) {
  const tests = V.comp === 'tests', X = tests ? TS : U;
  const pl = X && X.players[p];
  if (!pl) return '';
  const R = tests ? recordsTests(TS, now()) : recordsBBL(U, now());
  const c = R.car[p];
  const tl = tests ? flag : tile, tn = tests ? x => nation(x).name : x => team(x).name;
  const fol = followOf(X).players.includes(p);
  const cur = tests ? testStats(cycleOf(TS), now()) : seasonStats(seasonOf(U), now());
  const sb = cur.bat.find(x => x.p === p), sw = cur.bowl.find(x => x.p === p);
  const line = (a, b) => `<div class="cku-kv"><span>${a}</span><b>${b}</b></div>`;
  let career = '<p class="uni-muted">No games yet.</p>';
  if (c) {
    const bat = c.inn ? [line('Matches', c.m), line('Runs', c.r), line('Average', c.inn - c.no ? (c.r / (c.inn - c.no)).toFixed(1) : '–'), line('Strike rate', c.b ? (c.r * 100 / c.b).toFixed(1) : '–'),
      line('Best', `${c.hs}${c.hsNo ? '*' : ''}`), line('100s / 50s', `${c.f100} / ${c.f50}`), tests ? line('Double hundreds', c.f200) : line('Sixes', c.f6), line('Ducks', c.ducks)].join('') : '';
    const bowl = c.w || c.balls >= 60 ? [line('Wickets', c.w), line('Average', c.w ? (c.rc / c.w).toFixed(1) : '–'), line('Economy', c.balls ? (c.rc * 6 / c.balls).toFixed(2) : '–'),
      line('Best', `${c.best[0]}/${c.best[1]}`), line(tests ? 'Five-fors' : 'Four-fors+', tests ? c.f5 : c.f4w + c.f5)].join('') : '';
    career = `${bat ? `<div class="cku-kvs">${bat}</div>` : ''}${bowl ? `<div class="cku-kvs">${bowl}</div>` : ''}${c.potm ? `<p class="cku-small"><b>Player of the Match</b> ${c.potm} time${c.potm === 1 ? '' : 's'}</p>` : ''}`;
  }
  const now1 = [sb ? `${sb.r} runs at ${sb.inn - sb.no ? (sb.r / (sb.inn - sb.no)).toFixed(1) : '–'}${sb.hs ? `, best ${sb.hs}${sb.hsNo ? '*' : ''}` : ''}` : '', sw && sw.w ? `${sw.w} wickets at ${(sw.r / sw.w).toFixed(1)}` : ''].filter(Boolean).join(' · ');
  const chips = styleChips(p, tests);
  return `<div class="sc-panel cku-panel cku-player" role="dialog" aria-modal="true" aria-label="${esc(p)}">
    <div class="sc-head">
      <div class="sc-bar"><button class="sc-icon" data-cact="${V.back ? 'pback' : 'close'}" aria-label="${V.back ? 'Back' : 'Close'}">${V.back ? '‹' : '✕'}</button><span class="sc-label">${tests ? 'Tests' : 'BBL'} · ${esc(tn(pl.team))}</span><span class="sc-icon"></span></div>
      <div class="cku-phead">${tl(pl.team, 40)}<div><h2>${esc(p)}</h2><div class="cku-chips">${chips.map(x => `<span class="cku-chip on">${esc(x)}</span>`).join('')}</div></div></div>
      <div class="cku-rate"><label>Bat ${talentInput(p, pl, 'bat')}</label><label>Bowl ${talentInput(p, pl, 'bowl')}</label>${styleSelect(p, pl, tests)}${pl.bowl >= 45 ? `<button type="button" class="uni-ctl cku-spin" data-cact="spin" data-v="${esc(p)}">Bowls ${pl.spin ? 'spin' : 'pace'}</button>` : ''}<button class="uni-ctl${fol ? ' uni-ctl-on' : ''}" data-cact="follow-player" data-v="${esc(p)}">${fol ? '★ Following' : '☆ Follow'}</button></div>
    </div>
    <div class="sc-body">
      ${now1 ? `<h3 class="cku-h">${tests ? cycleName(cycleOf(TS).n) : label(seasonOf(U).n)} so far</h3><p class="cku-small">${esc(now1)}</p>` : ''}
      <h3 class="cku-h">Career in this Universe</h3>${career}
    </div>
  </div>`;
}

// ---------- the control row: next game, alerts, pause, start times, reset ----------
// Like the AFL and NRL Universes. Alerts are this device's push alerts,
// shared with the other sports (index.html hands over window.uniAlerts).
const alertsApi = () => window.uniAlerts || null;
function nextLineBBL(t) {
  if (U.pause) return 'Season paused';
  const season = seasonOf(U);
  const codes = (h, a) => `${h || 'TBC'} v ${a || 'TBC'}`;
  const all = allGames(season).map(x => {
    const g = season.games[x.id];
    const [h, a] = g ? [g.home, g.away] : x.f.final ? finalSidesAt(season, x.id, t) : [x.f.home, x.f.away];
    return { x, g, h, a };
  });
  const live = all.filter(o => o.g && gameAt(o.g, o.x.ko, t).phase !== 'done');
  const next = all.filter(o => !o.g && o.x.ko > t).sort((p, q) => p.x.ko - q.x.ko)[0];
  const parts = [];
  if (live.length) parts.push(`Live: ${live.map(o => codes(o.h, o.a)).join(', ')}`);
  if (next) parts.push(`Next: ${codes(next.h, next.a)} · ${next.x.ko - t > DAY ? dy(next.x.ko) + ', ' : ''}${tm(next.x.ko)} · in ${until(next.x.ko)}`);
  else if (season.champion) parts.push(`${label(season.n + 1)} starts ${dy(season.next)}`);
  return parts.join(' · ');
}
function nextLineTests(t) {
  if (TS.pause) return 'Cycle paused';
  const c = cycleOf(TS);
  const info = allTests(c).map(x => ({ x, i: testInfo(c, x) }));
  const live = info.filter(o => o.i.st.phase !== 'pre' && o.i.st.phase !== 'done');
  const next = info.filter(o => o.i.st.phase === 'pre' && o.i.ko > t).sort((p, q) => p.i.ko - q.i.ko)[0];
  const codes = o => { const [h, a] = o.i.g ? [o.i.home, o.i.away] : (o.x.semi || o.x.final) ? knockoutSides(c, o.x, t) : [o.x.home, o.x.away]; return `${h || 'TBC'} v ${a || 'TBC'}`; };
  const parts = [];
  if (live.length) parts.push(`Live: ${live.map(codes).join(', ')}`);
  if (next) parts.push(`Next: ${codes(next)} · ${next.i.ko - t > DAY ? dy(next.i.ko) + ', ' : ''}${tm(next.i.ko)} · in ${until(next.i.ko)}`);
  else if (c.champion) parts.push(`${cycleName(c.n + 1)} starts ${dy(cycleDay(c, c.nextDay))}`);
  return parts.join(' · ');
}
function controlsHTML(tests) {
  const X = tests ? TS : U;
  const t = now();
  const al = alertsApi();
  const on = al && al.on;
  const what = tests ? 'cycle' : 'season';
  const tonight = tests ? null : tonightSeason(U, t);
  const timesBtn = X.mode === 'test' ? '' : `<button type="button" class="uni-ctl${V.times ? ' uni-ctl-on' : ''}" data-cact="times">Kick-off times</button>`;
  return `<p class="cku-next">${esc(tests ? nextLineTests(t) : nextLineBBL(t))}</p>
    <div class="uni-controls cku-controls">
      ${tonight ? `<button type="button" class="uni-ctl uni-ctl-go" data-cact="tonight">Start ${label(tonight)} tonight</button>` : ''}
      ${al ? `<button type="button" class="uni-ctl${on ? ' uni-ctl-on' : ''}" data-cact="alerts" aria-pressed="${!!on}">Kick-off alerts: ${on ? 'On' : 'Off'}</button>` : ''}
      <button type="button" class="uni-ctl${X.pause ? ' uni-ctl-go' : ''}" data-cact="${X.pause ? 'resume' : 'pause'}">${X.pause ? `Resume ${what}` : `Pause ${what}`}</button>
      ${timesBtn}
      <button type="button" class="uni-ctl${V.follow ? ' uni-ctl-on' : ''}" data-cact="follow">★ Following${(() => { const f = followOf(X), n = f.teams.length + f.players.length; return n ? ` (${n})` : ''; })()}</button>
      <button type="button" class="uni-ctl${V.talent ? ' uni-ctl-on' : ''}" data-cact="talent">Squads</button>
      <button type="button" class="uni-ctl" data-cact="reset">Reset</button>
    </div>
    ${V.follow ? followHTML(tests) : ''}
    ${V.talent ? talentHTML(tests) : ''}
    ${V.times && tests && X.mode !== 'test' ? timesHTML() : ''}`;
}
// "16:00" -> "4:00pm"
const hhmm12 = s => { const [h, m] = s.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
// A Test cycle in one of the old formats: the panel under the buttons.
// Everything else uses the popup (see openSched).
function timesHTML() {
  if (cycleOf(TS).fmt === 2) {
    const tmv = timesOf(TS), pc = T2_PACE[tmv.pace] || T2_PACE.standard;
    const dm = paceMins(pc);
    return `<div class="cku-times">
      <div class="cku-times-row"><label>First Test day <input type="time" step="300" value="${tmv.a}" data-time="0"></label><label>Second Test day <input type="time" step="300" value="${tmv.b}" data-time="1"></label>
        <label>Pace <select data-tpace>${Object.keys(T2_PACE).map(k => `<option value="${k}"${k === tmv.pace ? ' selected' : ''}>${T2_PACE[k].name}: ${T2_PACE[k].blurb}</option>`).join('')}</select></label></div>
      <p class="uni-muted">Two Test days each real day: now ${hhmm12(tmv.a)} to ${hhmm12(addMins(tmv.a, Math.round(dm)))} and ${hhmm12(tmv.b)} to ${hhmm12(addMins(tmv.b, Math.round(dm)))}. A Test plays days 1–2 on its first day, 3–4 the next, day 5 the morning after. Tests already under way keep their times; the rest move.</p>
      <div class="cku-times-row"><button type="button" class="uni-ctl uni-ctl-go" data-cact="times-save">Save</button><button type="button" class="uni-ctl" data-cact="times">Cancel</button></div>
    </div>`;
  }
  const cur = TS.start || T_START;
  return `<div class="cku-times">
    <div class="cku-times-row"><label>Play starts <input type="time" step="300" value="${cur}" data-time="0"></label></div>
    <p class="uni-muted">A Test runs six hours from here (now ${hhmm12(cur)} to ${hhmm12(addMins(cur, 360))}). The next Tests not yet under way move; any under way keep their times.</p>
    <div class="cku-times-row"><button type="button" class="uni-ctl uni-ctl-go" data-cact="times-save">Save</button><button type="button" class="uni-ctl" data-cact="times">Cancel</button></div>
  </div>`;
}
const addMins = (s, m) => { const [h, mm] = s.split(':').map(Number); const t = (h * 60 + mm + m) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
function saveTimes() {
  const val = k => { const i = document.querySelector(`.cku [data-time="${k}"]`); return i && isTime(i.value) ? i.value : null; };
  if (!val(0)) return;
  if (cycleOf(TS).fmt === 2) {
    const pace = (document.querySelector('.cku [data-tpace]') || {}).value || 'standard';
    const err = setTestTimes(TS, val(0), val(1) || timesOf(TS).b, pace, now());
    if (err) { alert(err); return; }
  } else if (!setTestStart(TS, val(0), now())) { alert('That time has already gone for the next Test. Pick a later one.'); return; }
  saveTests();
  V.times = false;
}

// ---------- the start times popup ----------
// Set out like the other leagues' Kick-off times (its .uni-sched styles are in
// index.html). Nothing changes until Save: the draft is tried on a copy, and
// the foot says what it would do or what's wrong with it.
let sched = null;             // { tests, d: the draft, was: it as opened, usual }
const copyOf = x => JSON.parse(JSON.stringify(x));
function openSched() {
  const tests = V.comp === 'tests';
  let d, usual;
  if (tests) {
    d = Object.assign(roundTimesOf(TS), { one: {}, moves: {} });
    usual = Object.assign(roundTimesOf({}), { one: {}, moves: {} });
  } else {
    const season = seasonOf(U);
    d = { days: daysOf(U), finals: Object.fromEntries(FINALS.map(f => [f.id, bneHHMM(season.finals[f.id].ko)])), one: {}, moves: {} };
    usual = { days: daysOf(null), finals: Object.fromEntries(FINALS.map(f => [f.id, f.time])), one: {}, moves: {} };
    usual.usualDays = true;
    FINALS.forEach(f => { if (season.games[f.id]) usual.finals[f.id] = d.finals[f.id]; });
  }
  sched = { tests, d, was: JSON.stringify(d), usual };
  const wrap = document.createElement('div');
  wrap.id = 'cku-sched';
  wrap.className = 'mc-overlay';
  wrap.innerHTML = '<div class="mc-panel uni-sched" role="dialog" aria-modal="true" aria-label="Kick-off times"></div>';
  wrap.addEventListener('click', e => { if (e.target === wrap) closeSched(); });
  // Only the foot is redrawn while a time's being picked: redrawing the field
  // would shut the phone's time wheel.
  wrap.addEventListener('change', e => { schedField(e.target); schedFoot(); });
  document.body.appendChild(wrap);
  document.body.classList.add('cku-noscroll');
  drawSched();
}
function closeSched() {
  sched = null;
  const el = document.getElementById('cku-sched');
  if (el) el.remove();
  document.body.classList.remove('cku-noscroll');
}
const timeField = (attr, v, label, off) => `<input type="time" step="300" ${attr} value="${v}" aria-label="${esc(label)}"${off ? ' disabled title="Already started"' : ''}>`;
function drawSched() {
  const p = document.querySelector('#cku-sched .mc-panel');
  if (!p || !sched) return;
  p.innerHTML = `<button type="button" class="mc-close" aria-label="Close" data-cact="sched" data-v="close">×</button>
    <div class="mc-meta">${sched.tests ? 'Tests' : 'BBL'} · kick-off times</div>
    ${sched.tests ? schedTestsHTML() : schedBBLHTML()}
    <div class="cku-sfoot" data-sfoot></div>`;
  schedFoot();
}
function schedBBLHTML() {
  const { d } = sched, season = seasonOf(U), t = bblClock(U, now());
  const nextIn = day => (day.length ? addMins(bneMax(day), Math.min(195, 1435 - toMins(bneMax(day)))) : '16:00');
  const soon = season.fixtures.filter(f => !season.games[f.id] && f.ko > t).sort((a, b) => a.ko - b.ko).slice(0, 8);
  return `<p class="uni-sched-help">Times for each day of a round, Brisbane time. A round has four games, and each takes about three hours.</p>
    ${d.days.map((day, i) => `<div class="uni-sched-day">
      <div class="uni-sched-dhead"><span>Day ${i + 1}</span>${d.days.length > 1 ? `<button type="button" class="uni-sched-x" data-cact="sched" data-v="del-day" data-day="${i}">Remove day</button>` : ''}</div>
      <div class="uni-sched-times">${day.slice().sort().map(x => `<span class="uni-sched-chip">${hhmm12(x)}<button type="button" aria-label="Remove ${hhmm12(x)}" data-cact="sched" data-v="del" data-day="${i}" data-t="${x}">×</button></span>`).join('')}
        <span class="uni-sched-add">${timeField(`data-sadd="${i}"`, nextIn(day), `New time for day ${i + 1}`)}<button type="button" class="uni-ctl" data-cact="sched" data-v="add" data-day="${i}">Add</button></span></div>
    </div>`).join('')}
    ${d.days.length < ROUND_GAMES ? '<button type="button" class="uni-ctl" data-cact="sched" data-v="add-day">Add a day</button>' : ''}
    <div class="uni-sched-finals"><div class="uni-sched-ftitle">Finals</div>
      <p class="uni-sched-help">Move a final and the ones after it go with it. New days are for this season only.</p>
      <div class="cku-srows" data-sfinals>${schedFinalsHTML()}</div></div>
    ${soon.length ? `<div class="uni-sched-finals"><div class="uni-sched-ftitle">Move one game</div>
      <div class="cku-srows">${soon.map(f => `<label class="cku-srow"><span>${esc(team(f.home).short)} v ${esc(team(f.away).short)}<small>Round ${f.r + 1} · ${dy(f.ko)}</small></span>${timeField(`data-sone="${f.id}"`, d.one[f.id] || bneHHMM(f.ko), `${team(f.home).short} v ${team(f.away).short}`)}</label>`).join('')}</div></div>` : ''}`;
}
// Each final's day and time. A changed day shows as picked; the rest show where
// saving would put them.
function schedFinalsHTML() {
  const { d } = sched, season = seasonOf(U);
  const res = d.usualDays || Object.keys(d.moves).length ? trySched() : null;
  const at = res && !res.err ? res.season.finals : season.finals;
  return FINALS.map(f => {
    const off = season.games[f.id], day = d.moves[f.id] || ymdOf(at[f.id].ko);
    const date = U.mode === 'test' ? '' : `<input type="date" data-sfday="${f.id}" value="${day}" aria-label="${f.name} day" style="color-scheme:dark"${off ? ' disabled title="Already started"' : ''}>`;
    return `<div class="cku-srow"><span>${f.name}<small>${dy(d.moves[f.id] ? dayMs(day) : at[f.id].ko)}</small></span><span class="cku-spair">${date}${timeField(`data-sfinal="${f.id}"`, d.finals[f.id], `${f.name} time`, off)}</span></div>`;
  }).join('');
}
const bneMax = day => day.slice().sort()[day.length - 1];
function schedTestsHTML() {
  const { d } = sched, c = cycleOf(TS), t = testClock(TS, now());
  const pair = (attr, r, name, off) => `<span class="cku-spair">${timeField(`${attr} data-k="0"`, r[0], `${name}, Test days 1, 3 and 5`, off)}${timeField(`${attr} data-k="1"`, r[1], `${name}, Test days 2 and 4`, off)}</span>`;
  const head = '<div class="cku-srow cku-shead"><span></span><span class="cku-spair"><small>Days 1, 3, 5</small><small>Days 2, 4</small></span></div>';
  const soon = allTests(c).filter(x => !x.semi && !x.final && !c.games[x.id] && testStart(c, x) > t).sort((a, b) => testStart(c, a) - testStart(c, b)).slice(0, 8);
  const who = x => { if (x.home) return `${nation(x.home).name} v ${nation(x.away).name}`; const s = seriesSides(c, x.series, t).seeds; return `${ORDN[s[0]]} v ${ORDN[s[1]]}`; };
  return `<p class="uni-sched-help">Brisbane time. Two Test days are played each real day, so a Test takes up to three days: days 1 and 2, then 3 and 4, then day 5.</p>
    <div data-sdays>${schedDaysHTML()}</div>
    <label class="cku-srow"><span>Pace</span><select data-space>${Object.keys(T2_PACE).map(k => `<option value="${k}"${k === d.pace ? ' selected' : ''}>${T2_PACE[k].name}: ${T2_PACE[k].blurb}</option>`).join('')}</select></label>
    <div class="uni-sched-finals"><div class="uni-sched-ftitle">Each round</div>${head}
      <div class="cku-srows">${d.rows.map((r, i) => `<div class="cku-srow"><span>Test ${i + 1}</span>${pair(`data-srow="${i}"`, r, `Test ${i + 1}`)}</div>`).join('')}</div>
      <button type="button" class="uni-ctl" data-cact="sched" data-v="same">Use Test 1's times for all</button></div>
    <div class="uni-sched-finals"><div class="uni-sched-ftitle">Semi-finals and Final</div>${head}
      <div class="cku-srows">${T_KO.map(([k, n]) => `<div class="cku-srow"><span>${n}</span>${pair(`data-sko="${k}"`, d.ko[k], n, c.games[`c${c.n}${k}`])}</div>`).join('')}</div></div>
    ${soon.length ? `<div class="uni-sched-finals"><div class="uni-sched-ftitle">Move one Test</div>${head}
      <div class="cku-srows">${soon.map(x => { const ds = testDayStart(c, x.day, null, x.id); return `<div class="cku-srow"><span>${esc(who(x))}<small>Round ${x.round + 1} · ${dy(ds(0))}</small></span>${pair(`data-sone="${x.id}"`, d.one[x.id] || [bneHHMM(ds(0)), bneHHMM(ds(1))], who(x))}</div>`; }).join('')}</div></div>` : ''}`;
}
// The day each round, the semi-finals and the Final start on. A changed date
// shows as typed; the rest show where saving would put them.
function schedDaysHTML() {
  const { d } = sched, c = cycleOf(TS), t = testClock(TS, now());
  if (c.unit !== DAY) return '';
  const res = Object.keys(d.moves).length ? trySched() : null;
  const shown = res && !res.err ? res.c : c;
  const ymd = ms => new Date(bneMidnight(ms) + BNE * MIN).toISOString().slice(0, 10);
  const groups = testDayGroups(shown, t).filter(g => !g.started);
  if (!groups.length) return '';
  return `<div class="uni-sched-finals"><div class="uni-sched-ftitle">Days</div>
    <p class="uni-sched-help">Move a round, the semi-finals or the Final to another day. Everything after it moves along with it.</p>
    <div class="cku-srows">${groups.map(g => `<label class="cku-srow"><span>${g.name}<small>${dy(g.start)}</small></span>
      <input type="date" data-sday="${g.day}" value="${d.moves[g.day] || ymd(g.start)}" aria-label="${g.name} day" style="color-scheme:dark"></label>`).join('')}</div></div>`;
}
// Brings a list of days up to date without touching the field in use: replacing
// it would shut the phone's date wheel and cut typing off after one digit.
function refreshRows(box, html, el) {
  const next = document.createElement('div');
  next.innerHTML = html;
  const parts = b => [...b.querySelectorAll('small, input')], a = parts(box), b = parts(next);
  if (a.length !== b.length) { if (!box.contains(document.activeElement)) box.innerHTML = html; return; }
  a.forEach((x, i) => {
    if (x === el) return;
    if (x.tagName === 'INPUT') { if (x.value !== b[i].value) x.value = b[i].value; } else x.textContent = b[i].textContent;
  });
}
// A field's new value into the draft. A Test's second day keeps its distance
// from the first, and a slower pace pushes it back to fit.
function schedField(el) {
  if (!sched || !el.dataset) return;
  const d = sched.d, s = el.dataset, v = (el.value || '').slice(0, 5);
  if (s.sday != null) {
    const c = cycleOf(TS), g = testDayGroups(c, testClock(TS, now())).find(x => x.day === +s.sday);
    const cur = g && new Date(bneMidnight(g.start) + BNE * MIN).toISOString().slice(0, 10);
    // Typed back to where it is now: no move, unless an earlier one shifts it.
    if (!el.value || (el.value === cur && !Object.keys(d.moves).some(k => +k < +s.sday))) delete d.moves[s.sday];
    else d.moves[s.sday] = el.value;
    const box = document.querySelector('#cku-sched [data-sdays]');
    if (box) refreshRows(box, schedDaysHTML(), el);
  } else if (s.sfday) {
    const ids = FINALS.map(f => f.id), before = ids.slice(0, ids.indexOf(s.sfday));
    if (!el.value || (el.value === ymdOf(seasonOf(U).finals[s.sfday].ko) && !d.usualDays && !before.some(k => d.moves[k]))) delete d.moves[s.sfday];
    else d.moves[s.sfday] = el.value;
    const box = document.querySelector('#cku-sched [data-sfinals]');
    if (box) refreshRows(box, schedFinalsHTML(), el);
  } else if (s.sfinal) d.finals[s.sfinal] = v;
  else if (s.space != null) {
    d.pace = el.value;
    const dm = paceMins(T2_PACE[d.pace]), need = Math.ceil((dm + 20) / 5) * 5;
    d.rows.concat(Object.values(d.ko), Object.values(d.one)).forEach(r => { if (r.every(isTime) && gapOf(r) < dm + 5) r[1] = addMins(r[0], need); });
    drawSched();
  } else if (sched.tests && s.k != null) {
    const [a, b] = [...el.parentNode.querySelectorAll('input')];
    const r = s.srow != null ? d.rows[s.srow] : s.sko ? d.ko[s.sko] : d.one[s.sone] || (d.one[s.sone] = [a.defaultValue, b.defaultValue]);
    if (s.k === '0' && isTime(v) && r.every(isTime)) { r[1] = addMins(v, gapOf(r)); b.value = r[1]; }
    r[+s.k] = v;
  } else if (s.sone) { if (v === el.defaultValue) delete d.one[s.sone]; else d.one[s.sone] = v; }
}
// What saving would do, tried on a copy with only what the calendar needs.
function trySched() {
  const { d, tests } = sched;
  if (tests) {
    const c = cycleOf(TS), t = testClock(TS, now()), games = {};
    Object.keys(c.games).forEach(id => { const g = c.games[id]; games[id] = { ds: g.ds, pace: g.pace, slim: g.slim }; });
    const T = { mode: TS.mode, times: TS.times, cycles: [copyOf(Object.assign({}, c, { games }))] };
    const res = setRoundTimes(T, copyOf(d), t);
    return res.err ? res : Object.assign(res, { c: T.cycles[0] });
  }
  const season = seasonOf(U), games = {};
  Object.keys(season.games).forEach(id => (games[id] = 1));
  const u = copyOf({ slots: U.slots, days: U.days, finalTimes: U.finalTimes, finalsTime: U.finalsTime, seasons: [Object.assign({}, season, { games, stats: null, table: null })] });
  const res = setBBLTimes(u, copyOf(d), bblClock(U, now()));
  return res.err ? res : Object.assign(res, { season: u.seasons[0] });
}
function schedFoot() {
  const box = document.querySelector('#cku-sched [data-sfoot]');
  if (!box || !sched) return;
  const { d, tests } = sched, changed = JSON.stringify(d) !== sched.was;
  const res = changed ? trySched() : {};
  let say = '';
  if (changed && !res.err) {
    const moves = (a, b, name) => (dy(a) === dy(b) ? `${name} stays on ${dy(a)}, at ${tm(b)}.` : `${name} moves to ${dy(b)}, ${tm(b)} (was ${dy(a)}).`);
    const was = JSON.parse(sched.was);
    if (tests) {
      const c = cycleOf(TS), usual = JSON.stringify([d.rows, d.ko, d.pace]) !== JSON.stringify([was.rows, was.ko, was.pace]);
      say = res.day == null ? `Nothing left to move in ${cycleName(c.n)}: the new times start with ${cycleName(c.n + 1)}.`
        : `${usual ? `From ${dy(res.ko)} at ${tm(res.ko)}. ` : ''}${moves(testStart(c, c.final), testStart(res.c, res.c.final), 'The Final')} Tests under way keep their times.`;
    } else {
      const s = seasonOf(U);
      const part = JSON.stringify(d.days) !== JSON.stringify(was.days) ? res.from == null ? `No full rounds left to move this season: the new round times start with ${label(s.n + 1)}. ` : `From Round ${res.from + 1}, ${dy(res.ko)} at ${tm(res.ko)}. ` : '';
      say = `${part}${moves(s.finals.F.ko, res.season.finals.F.ko, 'The Final')} Games under way keep their times.`;
    }
  }
  // Finals on their usual days already count as put back.
  const s0 = tests ? null : seasonOf(U), end = s0 && bneMidnight(Math.max(...s0.fixtures.map(f => f.ko)));
  const onUsual = s0 && (U.mode === 'test' || FINALS.every(f => s0.games[f.id] || bneMidnight(s0.finals[f.id].ko) === end + f.day * DAY));
  const usual = JSON.stringify(Object.assign({}, d, { one: {} }, onUsual ? { usualDays: true } : {})) === JSON.stringify(sched.usual);
  box.innerHTML = `${res.err ? `<div class="uni-sched-bad" role="alert">${esc(res.err)}</div>` : say ? `<div class="uni-sched-effect">${esc(say)}</div>` : ''}
    <div class="uni-sched-btns"><button type="button" class="uni-ctl uni-ctl-go" data-cact="sched" data-v="save"${changed && !res.err ? '' : ' disabled'}>Save</button>
      ${usual ? '' : '<button type="button" class="uni-ctl" data-cact="sched" data-v="usual">Back to the usual times</button>'}
      <button type="button" class="uni-ctl" data-cact="sched" data-v="close">Cancel</button></div>`;
}
function schedAct(act, b) {
  if (!sched) return;
  const d = sched.d, i = +b.dataset.day;
  if (act === 'close') return closeSched();
  if (act === 'add') {
    const el = document.querySelector(`#cku-sched [data-sadd="${i}"]`), v = el ? el.value.slice(0, 5) : '';
    if (isTime(v) && !d.days[i].includes(v)) d.days[i] = d.days[i].concat(v).sort();
  } else if (act === 'del') d.days[i] = d.days[i].filter(x => x !== b.dataset.t);
  else if (act === 'del-day') d.days.splice(i, 1);
  else if (act === 'add-day') d.days.push([]);
  else if (act === 'same') { d.rows = d.rows.map(() => d.rows[0].slice()); T_KO.forEach(([k]) => { if (!cycleOf(TS).games[`c${cycleOf(TS).n}${k}`]) d.ko[k] = d.rows[0].slice(); }); }
  else if (act === 'usual') sched.d = copyOf(sched.usual);
  else if (act === 'save') {
    if (trySched().err) return schedFoot();
    if (sched.tests) { setRoundTimes(TS, d, testClock(TS, now())); saveTests(); } else { setBBLTimes(U, d, bblClock(U, now())); save(); }
    return closeSched();
  }
  drawSched();
}

// The alerts list (lp_kickoffs_cricket), worked out ahead from the same
// seeds the games will use, so it's ready before anything happens. What
// goes in depends on who you follow (see LEVELS).
const KO_KEY = 'lp_kickoffs_cricket';
const simAhead = new Map();
let lastKo = '';
function timedEvents(inn, times) { const ev = []; replay(inn, null, ev); ev.forEach(e => (e.t = times[Math.min(e.k, times.length - 1)])); return ev; }
const lastName = p => p.split(' ').slice(-1)[0];
function bblItems(t, items) {
  const season = seasonOf(U), F = followOf(U);
  allGames(season).forEach(x => {
    if (x.ko > t + 14 * DAY || x.ko + GAME_MINS * MIN < t) return;
    const [h, a] = season.games[x.id] ? [season.games[x.id].home, season.games[x.id].away] : x.f.final ? finalsTeams(season, x.id, Infinity) : [x.f.home, x.f.away];
    if (!h || !a) return;
    const key = `${U.seed}|${season.n}|${x.id}|${h}|${a}`;
    const g = season.games[x.id] || simAhead.get(key) || simAhead.set(key, simGame(U, season, x.id, h, a)).get(key);
    const mine = F.teams.includes(h) || F.teams.includes(a);
    const full = mine || F.level === 'all', general = F.level !== 'quiet';
    const tag = `cricket-bbl-${season.n}-${x.id}-${x.ko}`;
    const what = x.f.final ? x.f.final.name : `Round ${x.f.r + 1}`;
    const title = `${team(h).short} v ${team(a).short}`;
    const push = (when, body, tg) => items.push({ t: when, title, body, tag: tg || tag });
    const ck = gameClock(g, x.ko), st = gameAt(g, x.ko, Infinity);
    const A = g.batFirst, B = oppOf(g, A);
    const anyFollowed = [0, 1].some(j => g.inn[j].bat.some(p => F.players.includes(p)));
    if (full || general || anyFollowed) push(x.ko, `First ball · ${label(season.n)} ${what} · ${VENUES[h]}`);
    [0, 1].forEach(j => {
      const inn = g.inn[j], bt = j ? B : A;
      timedEvents(inn, j ? ck.b.t : ck.a.t).forEach(e => {
        const pf = F.players.includes(e.p);
        const at = () => { const s = replay(inn, e.k + 1); return `${team(bt).short} ${scoreTxt(s)} (${ov(s.legal)})`; };
        if (e.kind === 'bat' && e.m >= 100 && (full || general || pf)) push(e.t, `Hundred! ${e.p} ${e.r} off ${e.b} · ${at()}`, `${tag}-${e.p}-100`);
        else if (e.kind === 'bat' && e.m === 50 && (full || pf)) push(e.t, `${e.p} fifty, ${e.b} balls · ${at()}`, `${tag}-${e.p}-50`);
        else if (e.kind === 'hat' && (full || general || pf)) push(e.t, `Hat-trick for ${e.p}! · ${at()}`, `${tag}-${e.p}-hat`);
        else if (e.kind === 'haul' && (e.m >= 5 ? full || general || pf : e.m >= 3 && (full || pf))) push(e.t, `${e.p} has ${e.w}/${e.r} · ${at()}`, `${tag}-${e.p}-w${e.m}`);
        else if (e.kind === 'out' && (pf || (full && bigWicket(e.p, U.players[e.p], 't20') && e.r < 50))) push(e.t, `${pf || isFav(U, bt) ? '' : 'Big wicket: '}${e.p} out for ${e.r} (${e.b}) · ${at()}`, `${tag}-${e.p}-out`);
      });
    });
    if (full) {
      push(ck.a.end + MIN, `Innings break · ${team(A).short} ${scoreTxt(st.inn[0])} · ${team(B).short} need ${st.inn[0].runs + 1}`);
      // Down to the last over.
      const balls = ballsOf(g.inn[1]);
      let legal = 0;
      for (let k = 0; k < balls.length; k++) {
        if (legal === 114) {
          const s = replay(g.inn[1], k), need = st.inn[0].runs + 1 - s.runs;
          if (need > 0 && need <= 18 && s.wkts < 10) push(ck.b.t[k] - 20000, `${team(B).short} need ${need} off the last over, ${10 - s.wkts} wicket${s.wkts === 9 ? '' : 's'} left`, `${tag}-last`);
          break;
        }
        if ('wabcdefg'.indexOf(balls[k]) < 0) legal++;
      }
    }
    if (full || general || anyFollowed) {
      const sty = matchStory('t20', g, st.inn, st.result);
      const res = `${team(st.result.winner).name} won ${st.result.margin}`;
      push(ck.end + 30000, `${res}${sty.plain ? '' : ' · ' + sty.head}${sty.potm ? ` · POTM ${sty.potm.p} ${sty.potm.line}` : ''}`);
    }
  });
}
function testItems(t, items) {
  const c = cycleOf(TS), F = followOf(TS);
  const blocks = new Map();    // stumps round-ups, by the time play started
  const starts = new Map();    // first-ball round-ups
  allTests(c).forEach(x => {
    let g = c.games[x.id];
    const ds = testDayStart(c, x.day, g && !g.slim ? g : null, x.id);
    if (ds(0) > t + 7 * DAY || ds(5) + DAY < t) return;
    if (!g) {
      if (x.semi || x.final || !x.home) return;     // who plays isn't settled yet
      const key = `${TS.seed}|${c.n}|${x.id}|${x.home}|${x.away}`;
      g = simAhead.get(key) || simAhead.set(key, simFor(TS, c, x, x.home, x.away)).get(key);
    }
    if (g.slim) return;
    const h = g.home, a = g.away;
    const mine = F.teams.includes(h) || F.teams.includes(a);
    const anyFollowed = g.inn.some(i => i.bat.some(p => F.players.includes(p)));
    const full = mine || F.level === 'all', general = F.level !== 'quiet';
    const tag = `cricket-test-${c.n}-${x.id}-${ds(0)}`;
    const title = `${nation(h).name} v ${nation(a).name}`;
    const what = koLabel(c, x, false);
    const push = (when, body, tg) => items.push({ t: when, title, body, tag: tg || tag });
    const end = testEnd(g, ds), tt = testTimes(g, ds);
    const code = `${h} v ${a}`;
    if (full || general || anyFollowed) {
      const k = ds(0);
      if (!starts.has(k)) starts.set(k, []);
      starts.get(k).push({ code, what, mine: full || anyFollowed });
    }
    g.inn.forEach((inn, j) => {
      const bt = inn.team;
      timedEvents(inn, tt[j].t).forEach(e => {
        const pf = F.players.includes(e.p);
        const at = () => { const s = replay(inn, e.k + 1); return `${nation(bt).name} ${s.wkts}/${s.runs}`; };
        if (e.kind === 'bat' && e.m >= 200 && (full || general || pf)) push(e.t, `${e.m === 200 ? 'Double hundred' : e.m + ' up'} for ${e.p}! ${e.r}* · ${at()}`, `${tag}-${e.p}-${e.m}`);
        else if (e.kind === 'bat' && e.m >= 100 && (full || pf)) push(e.t, `${e.m === 100 ? 'Hundred' : e.m} for ${e.p}, ${e.b} balls · ${at()}`, `${tag}-${e.p}-${e.m}`);
        else if (e.kind === 'bat' && e.m === 50 && pf) push(e.t, `${e.p} fifty · ${at()}`, `${tag}-${e.p}-50`);
        else if (e.kind === 'hat' && (full || general || pf)) push(e.t, `Hat-trick for ${e.p}! · ${at()}`, `${tag}-${e.p}-hat`);
        else if (e.kind === 'haul' && (e.m >= 7 ? full || general || pf : e.m === 5 ? full || pf : e.m === 3 && pf)) push(e.t, `${e.p} has ${e.w}/${e.r} · ${at()}`, `${tag}-${e.p}-w${e.m}`);
        else if (e.kind === 'stand' && e.m >= 150 && full) push(e.t, `${lastName(e.ps[0])} and ${lastName(e.ps[1])}: a ${e.m} stand · ${at()}`, `${tag}-st${j}-${e.m}`);
        else if (e.kind === 'out' && (pf || (full && bigWicket(e.p, TS.players[e.p], 'test')))) push(e.t, `${pf || isFav(TS, bt) ? '' : 'Big wicket: '}${e.p} out for ${e.r} · ${at()}`, `${tag}-${e.p}-out${j}`);
      });
    });
    // A tight finish: the first time it's within 30 runs and three wickets.
    if (full && g.inn.length === 4) {
      const inn = g.inn[3], times = tt[3].t, target = g.inn.slice(0, 3).reduce((s, i, j) => s + (i.team === inn.team ? -1 : 1) * replay(i).runs, 0) + 1;
      for (let k = 6; k < times.length; k += 6) {
        const s = replay(inn, k), need = target - s.runs;
        if (need <= 0) break;
        if (need <= 30 && s.wkts >= 7) { push(times[k], `${nation(inn.team).name} need ${need} with ${10 - s.wkts} wicket${s.wkts === 9 ? '' : 's'} left`, `${tag}-tight`); break; }
      }
    }
    // Each Test day: lunch and tea for yours; stumps for the round-up.
    const om = omOf(ds), lb = breaksTo(ds, T_SESSION);
    for (let d = 0; d < g.caps.length; d++) {
      if (!g.caps[d] || ds(d) >= end) continue;
      const close = dayClose(g, ds, d);
      if (full) [[T_SESSION, 'Lunch', ds(d) + T_SESSION * om * MIN], [2 * T_SESSION, 'Tea', ds(d) + (2 * T_SESSION * om + lb) * MIN]].forEach(([o, nm, when]) => {
        if (g.caps[d] > o && when < end) push(when + 20000, `${nm}, day ${d + 1} · ${testLine(g, testAt(g, ds, when))}`, `${tag}-${nm}-${d}`);
      });
      const k = ds(d);
      if (!blocks.has(k)) blocks.set(k, []);
      const done = end <= close;
      blocks.get(k).push({ when: done ? end : close, code, d, mine: full || anyFollowed, general,
        text: done ? (g.result.winner ? `${nation(g.result.winner).name} won ${g.result.margin}` : g.result.margin) : testLine(g, testAt(g, ds, close - 1)) });
    }
    if (full || general || anyFollowed) {
      const sty = matchStory('test', g, g.inn.map(z => replay(z)), g.result, x.venue);
      const r = g.result;
      const res = r.winner ? `${nation(r.winner).name} won ${r.margin}` : r.margin;
      push(end + 30000, `${res}${sty.plain ? '' : ' · ' + sty.head}${sty.potm ? ` · POTM ${sty.potm.p} ${sty.potm.line}` : ''} · ${what}`);
    }
  });
  starts.forEach((list, k) => {
    const show = list.filter(s => s.mine || F.level !== 'quiet');
    if (!show.length) return;
    items.push({ t: k, title: show.length > 1 ? 'Play under way' : show[0].code, body: show.map(s => `${s.code}: ${s.what}`).join('\n'), tag: `cricket-tests-start-${c.n}-${k}` });
  });
  blocks.forEach((list, k) => {
    const show = list.filter(s => s.mine || (F.level !== 'quiet' && s.general));
    if (!show.length) return;
    const when = Math.max(...show.map(s => s.when));
    const days = [...new Set(show.map(s => s.d + 1))];
    items.push({ t: when + MIN, title: `Stumps${days.length === 1 ? `, day ${days[0]}` : ''}`, body: show.map(s => `${s.code}: ${s.text}`).join('\n'), tag: `cricket-tests-stumps-${c.n}-${k}` });
  });
}
function kickoffItems() {
  const t = now(), items = [];
  if (U && !U.pause) bblItems(t, items);
  if (TS && !TS.pause) testItems(t, items);
  return items.filter(it => it.t >= t - MIN).sort((p, q) => p.t - q.t);
}
function saveKickoffs(force) {
  try {
    if (!store()) return;
    const items = kickoffItems();
    const sig = JSON.stringify(items);
    if (!force && sig === lastKo) return;
    lastKo = sig;
    store().setItem(KO_KEY, JSON.stringify({ items, savedAt: Date.now() }));
  } catch (e) { console.warn('cricket kick-off list not saved', e); }
}

const CSS = `
.cku { --ck-card:#16213E; --ck-line:#2a2a4a; --ck-dim:#9a9ab8; --ck-acc:#7B4FD4; --ck-good:#3fbf7f; }
.cku .ck-card.go { cursor:pointer; }
.cku .ck-card.cku-on { border-color:#3fbf7f99; }
.cku .ck-card.cku-on .ck-mteam:not(.bat) { opacity:.75; }
.cku .ck-meta { font-size:12px; color:var(--ck-dim); margin-bottom:6px; display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.cku .ck-meta b { color:#dcdcf0; }
.cku .ck-foot { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:6px; font-size:12px; }
.cku .ck-status { color:#bfe8d2; font-weight:700; }
.cku .ck-status.todo { color:var(--ck-dim); }
.cku .ck-link { color:#a98cf0; font-weight:700; }
.cku .ck-mteam.bat .ck-mname::after { content:''; display:inline-block; width:8px; height:8px; margin-left:8px; border-radius:50%; background:#3fbf7f; vertical-align:middle; }
.cku-mid { display:flex; align-items:center; flex-wrap:wrap; gap:6px 14px; margin-top:8px; padding:9px 11px; background:rgba(9,13,32,.55); border-radius:10px; font-size:13px; color:#c8cce4; }
.cku-bats { display:flex; gap:14px; flex:1; white-space:nowrap; }
.cku-bats .on { color:#fff; }
.cku-bats .on::before { content:''; display:inline-block; width:0; height:0; margin-right:6px; border:4px solid transparent; border-left:6px solid #3fbf7f; border-right:0; }
.cku-mid b { color:#fff; font-size:15px; }
.cku-mid small { color:#9aa0c4; margin-left:4px; font-size:12px; }
.cku-bwl { white-space:nowrap; }
.cku-mid .cku-over { width:100%; margin:2px 0 0; gap:5px; }
.cku-mid .cku-over i { min-width:22px; height:22px; font-size:11px; }
.cku-dbar { display:flex; gap:4px; margin-top:10px; }
.cku-dbar i { flex:1; height:5px; border-radius:3px; background:rgba(255,255,255,.13); overflow:hidden; }
.cku-dbar u { display:block; height:100%; background:#3fbf7f; }
.cku-race { display:flex; align-items:stretch; flex-wrap:wrap; gap:8px; margin:4px 0 6px; }
.cku-race-t { width:100%; font-size:12px; font-weight:700; color:var(--ck-dim); }
.cku-race-n { flex:1 1 190px; display:flex; align-items:center; gap:10px; padding:9px 12px; border-radius:12px; background:linear-gradient(100deg, color-mix(in srgb, var(--t) 38%, #16213E), #16213E 80%); }
.cku-race-n > span:last-child { display:flex; flex-direction:column; min-width:0; }
.cku-race-n b { font-size:14px; white-space:nowrap; }
.cku-race-n small { color:#c8cce4; font-size:12px; font-variant-numeric:tabular-nums; }
.cku-table tr.cku-trow td { padding:10px 6px; }
.cku-trow td:first-child { box-shadow:inset 4px 0 0 var(--t); padding-left:12px !important; }
.cku-trow .cku-tn { font-weight:700; font-size:15px; gap:10px; }
.cku-form { display:inline-flex; gap:3px; }
.cku-form i { width:20px; height:20px; border-radius:5px; display:inline-flex; align-items:center; justify-content:center; font-style:normal; font-size:11px; font-weight:800; color:#fff; background:#4a5178; }
.cku-form i.W { background:#23804f; } .cku-form i.L { background:#a8323a; }
.cku-table .cku-pct { min-width:74px; }
.cku-pct i { display:block; height:4px; margin-top:4px; border-radius:2px; background:rgba(255,255,255,.12); overflow:hidden; }
.cku-pct u { display:block; height:100%; background:var(--t); }
.cku-lead { display:flex; align-items:center; gap:16px; width:100%; margin:4px 0 12px; padding:14px 18px; border:0; border-radius:14px; color:#fff; font:inherit; text-align:left; cursor:pointer; background:linear-gradient(100deg, color-mix(in srgb, var(--t) 48%, #16213E), #16213E 75%); }
.cku-lead > span:nth-child(2) { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
.cku-lead b { font-size:21px; }
.cku-lead small { color:#d0d4ea; font-size:13px; }
.cku-lead-n { font-family:'AFL Modern','DIN Next LT Pro',sans-serif; font-size:44px; line-height:1; text-align:center; }
.cku-lead-n small { display:block; font-family:'DIN Next LT Pro',sans-serif; margin-top:3px; }
.sc-head.cku-tint { background:linear-gradient(100deg, color-mix(in srgb, var(--h) 34%, transparent), transparent 46%), linear-gradient(280deg, color-mix(in srgb, var(--a) 34%, transparent), transparent 46%), #16213E; }
.cku-live { background:#d9363e; color:#fff; font-weight:800; font-size:10px; border-radius:4px; padding:2px 6px; letter-spacing:.06em; }
.cku-games { display:grid; grid-template-columns:repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap:12px; }
.cku-top { display:flex; justify-content:space-between; align-items:flex-end; gap:12px; flex-wrap:wrap; }
.cku-comp, .cku-subs, .cku-pills { display:flex; gap:4px; background:#121933; border:1px solid var(--ck-line); border-radius:999px; padding:3px; width:max-content; max-width:100%; overflow-x:auto; }
.cku-comp button, .cku-subs button, .cku-pills button { background:none; border:0; color:var(--ck-dim); font-family:inherit; font-weight:700; font-size:13px; padding:7px 14px; border-radius:999px; cursor:pointer; white-space:nowrap; }
.cku-comp button.on, .cku-subs button.on, .cku-pills button.on { background:var(--ck-acc); color:#fff; }
.cku-comp button[disabled] { opacity:.45; cursor:default; }
.cku-subs { margin:14px 0; }
.cku-pills { margin-bottom:10px; }
.cku-pager { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; max-width:420px; }
.cku-pager > div { text-align:center; display:flex; flex-direction:column; }
.cku-pager small { color:var(--ck-dim); font-size:12px; }
.cku-pager button { background:#121933; border:1px solid var(--ck-line); color:#fff; width:38px; height:38px; border-radius:10px; font-size:20px; cursor:pointer; }
.cku-pager button[disabled] { opacity:.35; cursor:default; }
.cku-table { overflow-x:auto; }
.cku-table table { width:100%; border-collapse:collapse; font-size:14px; }
.cku-table th { color:var(--ck-dim); font-size:11px; text-transform:uppercase; letter-spacing:.05em; font-weight:700; padding:8px 6px; border-bottom:1px solid var(--ck-line); text-align:center; }
.cku-table td { padding:8px 6px; border-bottom:1px solid #1f2747; text-align:center; font-variant-numeric:tabular-nums; }
.cku-table .l { text-align:left; }
.cku-table .b { font-weight:800; }
.cku-table tr.cut td { border-bottom:2px solid var(--ck-acc); }
.cku-tn { display:inline-flex; align-items:center; gap:8px; white-space:nowrap; }
.cku-banner { display:flex; align-items:center; gap:12px; background:#1c2a1f; border:1px solid #2f6b4f; border-radius:12px; padding:10px 14px; margin-top:12px; }
.cku-banner div { display:flex; flex-direction:column; }
.cku-banner small { color:var(--ck-dim); }
.cku-banner.cku-new { background:#211d3d; border-color:#7B4FD4; flex-wrap:wrap; }
.cku-banner.cku-new > div { flex:1; min-width:240px; }
.cku-h { font-size:17px; margin:20px 0 10px; }
.cku-titles { display:flex; flex-wrap:wrap; gap:12px; }
.cku-titles span { display:inline-flex; align-items:center; gap:6px; }
.cku-footer { margin-top:28px; text-align:center; }
.cku-next { color:#c8c8dc; font-weight:700; font-size:14px; margin:4px 0 10px; }
.cku-controls { margin-bottom:14px; }
.cku-times { border:1px solid var(--ck-line); border-radius:12px; padding:12px 14px; margin:-4px 0 16px; background:var(--ck-card); }
.cku-times-row { display:flex; flex-wrap:wrap; gap:14px; align-items:center; }
.cku-times label { display:flex; flex-direction:column; gap:4px; font-size:12px; color:var(--ck-dim); font-weight:700; }
.cku-times input { background:#14142a; border:1px solid var(--ck-line); color:#fff; border-radius:8px; padding:6px 8px; font:inherit; font-size:15px; color-scheme:dark; }
.cku-tpick { margin:18px 0 14px; }
.cku-tpick .cku-pills { margin:8px 0 4px; }
.cku-tctl { display:flex; gap:8px; margin:6px 0 10px; }
.cku-ctl { background:transparent; border:1px solid var(--ck-line); color:#c8c8dc; border-radius:8px; padding:6px 12px; font:inherit; font-size:13px; cursor:pointer; }
.cku-tin { width:56px; background:#14142a; border:1px solid var(--ck-line); color:#fff; border-radius:6px; padding:4px 6px; font:inherit; text-align:center; }
.cku-tin.t2 { color:#cfd6ff; }
.cku-tin.t3 { background:#17392f; border-color:#2f7a5d; color:#a6f0cd; }
.cku-tin.t4 { background:#4a3a10; border-color:#b98f1f; color:#ffe08a; }
.cku-tin, .cku-rt { font-variant-numeric:tabular-nums; }
.cku-squad .cku-tin { width:50px; padding:6px 2px; font-size:16px; font-weight:800; -moz-appearance:textfield; }
.cku-squad .cku-tin::-webkit-inner-spin-button { display:none; }
.cku-times .cku-rt { flex-direction:row; align-items:center; gap:5px; font-size:12px; color:#a9a9c6; font-weight:600; }
.cku .cku-sty, .cku-panel .cku-sty { background:#14142a; border:1px solid #2a3560; color:#8f97bd; border-radius:8px; padding:7px 8px; font:inherit; font-size:13px; width:158px; min-width:0; color-scheme:dark; text-overflow:ellipsis; }
.cku .cku-sty.on, .cku-panel .cku-sty.on { background:#3a2a66; border-color:#7B4FD4; color:#fff; font-weight:700; }
.cku-squad { border-top:3px solid var(--t); background:linear-gradient(180deg, color-mix(in srgb, var(--t) 26%, transparent), transparent 260px), var(--ck-card); }
.cku-sqh { display:flex; align-items:center; gap:14px; margin:14px 0 12px; }
.cku-sqh b { font-size:22px; flex:1; line-height:1.1; }
.cku-sqh span { text-align:center; font-size:12px; color:#c4c8e6; }
.cku-sqh big { display:block; font-size:28px; font-weight:800; line-height:1; color:#fff; font-variant-numeric:tabular-nums; }
.cku-squad .cksq-p .cku-pl { font-size:15px; font-weight:600; text-align:left; }
.cku-squad .cku-sqf { align-items:flex-end; margin:12px 0; gap:10px; }
.cku-sqf label:first-child { flex:1 0 100%; }
.cku-sqf label + label { flex:1 1 150px; }
.cku-sqf .cku-nin, .cku-sqf select { width:100%; box-sizing:border-box; min-width:0; }
.cku-sties { margin:4px 0 10px; font-size:13px; color:#c4c8e6; }
.cku-sties summary { cursor:pointer; font-weight:700; }
.cku-sties dl { margin:8px 0 0; display:grid; grid-template-columns:repeat(auto-fill, minmax(230px, 1fr)); gap:8px 16px; }
.cku-sties dt { font-weight:700; color:#fff; }
.cku-sties dd { margin:0; color:#a9a9c6; }
.cku-squad .cksq-c .cku-sty { flex:1 1 120px; width:auto; }
.cku-nin { width:min(210px, 100%); background:#14142a; border:1px solid var(--ck-line); color:#fff; border-radius:6px; padding:4px 8px; font:inherit; }
.cku-err { color:#ffb3b3; font-size:13px; margin:6px 0 0; }
.cku-day { background:#2a3466; color:#dcdcf0; font-weight:800; font-size:10px; border-radius:4px; padding:2px 6px; letter-spacing:.06em; }
.cku-series { border:1px solid var(--ck-line); border-radius:14px; margin-bottom:8px; background:var(--ck-card); }
.cku-series.open { padding-bottom:10px; }
.cku-series .cku-games { padding:0 10px; }
.cku-sline { display:flex; align-items:center; gap:12px; width:100%; background:none; border:0; color:#fff; font-family:inherit; padding:10px 14px; cursor:pointer; text-align:left; }
.cku-sflags { display:flex; gap:4px; }
.cku-sname { flex:1; min-width:0; display:flex; flex-direction:column; }
.cku-sname b { font-size:15px; }
.cku-sname small { color:var(--ck-dim); font-size:12px; }
.cku-sstate { font-size:13px; font-weight:700; color:#bfe8d2; text-align:right; }
@media (max-width: 600px) { .cku-sline { flex-wrap:wrap; } .cku-sstate { width:100%; text-align:left; padding-left:64px; } }
/* The scorecard. It borrows the frame from cricket.js's entry screen; its own
   rows and scoreboard are set out here, under .cku-panel, so a change to that
   screen can't move them. */
.cku-panel .sc-team { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:12px; padding:6px 4px; }
.cku-panel .sc-team .sc-tn { font-size:17px; }
.cku-panel .sc-team .sc-ts { font-size:34px; text-align:right; }
.cku-panel .sc-team .sc-ts small { font-family:'DIN Next LT Pro',sans-serif; font-size:13px; color:#c3c7df; margin-right:9px; }
.cku-panel .sc-team .sc-ts .dim { font-family:'DIN Next LT Pro',sans-serif; font-size:14px; color:#b4b8d4; }
.cku-panel .sc-team.now .sc-tn::after { content:''; display:inline-block; width:7px; height:7px; margin-left:8px; border-radius:50%; background:#3fbf7f; vertical-align:2px; }
.cku-panel .sc-status { width:auto; margin:6px 0 10px; border-radius:12px; padding:8px 12px; font-size:15px; line-height:1.3; }
.cku-panel .sc-status small { display:block; margin-top:2px; font-weight:400; font-size:12px; color:#c3c7df; }
.cku-panel .cku-brow { grid-template-columns:minmax(150px,1.1fr) minmax(0,1.5fr) 52px 44px 36px 36px 54px; gap:0 8px; cursor:default; }
.cku-panel .cku-brow:hover { box-shadow:none; }
.cku-panel .cku-brow .sc-runs, .cku-panel .cku-brow .sc-balls, .cku-panel .cku-x { text-align:right; font-variant-numeric:tabular-nums; }
.cku-panel .cku-x { font-size:14px; color:#c3c7df; }
.cku-panel .cku-brow.crease { box-shadow:inset 0 0 0 1px #3fbf7f88; }
.cku-panel .cku-brow.crease .sc-how { color:#bfe8d2; }
.cku-panel .cku-brow.sc-ex { display:grid; background:none; }
.cku-panel .cku-brow.sc-ex .sc-runs { font-size:17px; }
.cku-panel .cku-wrow { grid-template-columns:minmax(0,1fr) 46px 36px 44px 36px 54px; min-height:38px; padding-right:10px; }
.cku-panel .cku-wrow > span:not(.sc-name) { text-align:right; font-variant-numeric:tabular-nums; }
.cku-panel .cku-wrow .w { font-size:17px; }
.cku-panel .sc-sect.sc-brow, .cku-panel .sc-sect.sc-wrow { background:none; min-height:0; padding-top:4px; padding-bottom:6px; margin:10px 0 0; border-radius:0; }
.cku-panel .sc-sect.sc-wrow { margin-top:18px; }
.cku-panel .sc-sect > span:not(.sc-name) { font-size:12px; font-weight:700; color:#b4b8d4; }
.cku-panel .sc-name .cku-pl { display:inline; }
.cku-brow.crease .sc-name, .cku-wrow.crease .sc-name { color:#bfe8d2; }
.cku-strike { color:#3fbf7f; font-style:normal; font-size:9px; vertical-align:middle; }
.cku-small { font-size:12px; color:var(--ck-dim); line-height:1.5; margin:6px 2px; }
.cku-small b { color:#dcdcf0; }
.cku-over { display:flex; align-items:center; gap:6px; margin:10px 0 2px; font-size:12px; color:var(--ck-dim); flex-wrap:wrap; }
.cku-over span { margin-right:4px; font-weight:700; }
.cku-over i { font-style:normal; min-width:26px; height:26px; padding:0 4px; border-radius:13px; background:#232c55; color:#fff; display:inline-flex; align-items:center; justify-content:center; font-weight:700; font-size:12px; }
.cku-over i.b { background:#2f6b4f; }
.cku-over i.w { background:#b3323a; }
.cku .ck-card.cku-fav, .cku-series.cku-fav { border-color:#a88a2c; box-shadow:0 0 0 1px #a88a2c55 inset; }
.cku-star { color:#f2c94c; font-size:13px; }
.cku-sline2 { display:flex; flex-direction:column; gap:2px; margin-top:8px; padding:7px 10px; background:#121933; border-radius:8px; font-size:13px; line-height:1.35; }
.cku-sline2 b { color:#f0e6c8; }
.cku-sline2 small { color:#9a9ab8; font-size:12px; }
.cku-story { display:flex; flex-direction:column; gap:4px; margin:12px 0 6px; padding:10px 12px; background:#1b2244; border:1px solid #33407a; border-radius:10px; font-size:13px; line-height:1.4; }
.cku-story b { color:#f0e6c8; font-size:15px; }
.cku-story span { color:#c8c8dc; }
.cku-story span::before { content:'· '; color:#7B4FD4; }
.cku-story small { color:#9a9ab8; margin-top:2px; }
.cku-story small b { font-size:13px; color:#dcdcf0; }
.cku-days { margin:10px 0 6px; font-size:13px; }
.cku-days ul { list-style:none; padding:0; margin:6px 0 0; display:flex; flex-direction:column; gap:4px; }
.cku-days li { display:flex; gap:10px; color:#c8c8dc; line-height:1.35; }
.cku-days li span { color:#9a9ab8; flex:0 0 40px; font-weight:700; }
.cku-days li p { margin:0; min-width:0; }
.cku-days li.now { color:#bfe8d2; }
.cku-days li i { color:#7fb0ff; font-style:normal; font-size:11px; }
.cku-chips { display:flex; flex-wrap:wrap; gap:6px; margin:6px 0 10px; }
.cku-chip { display:inline-flex; align-items:center; gap:6px; background:#14142a; border:1px solid #2a2a4a; color:#c8c8dc; border-radius:999px; padding:5px 11px; font:inherit; font-size:13px; cursor:pointer; }
span.cku-chip { cursor:default; }
.cku-chip.on { background:#2a2350; border-color:#7B4FD4; color:#fff; }
.cku-follow .uni-eyebrow { margin-top:4px; }
.cku-pinput, .cku-times select { background:#14142a; border:1px solid #2a2a4a; color:#fff; border-radius:8px; padding:7px 10px; font:inherit; font-size:14px; min-width:200px; color-scheme:dark; }
.cku-pl { background:none; border:0; padding:0; color:inherit; font:inherit; cursor:pointer; display:inline-flex; align-items:center; gap:8px; text-align:left; white-space:nowrap; }
.cku-pl:hover { color:#c9b6ff; text-decoration:underline; }
.cku-list { list-style:none; padding:0; display:flex; flex-direction:column; gap:6px; }
body.cku-noscroll { overflow:hidden; }
.cku-srows { margin:4px 0 8px; }
.cku-srow { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:7px 0; font-size:14px; font-weight:700; }
.cku-srows .cku-srow + .cku-srow { border-top:1px solid #22304f; }
.cku-srow > span:first-child { min-width:0; }
.cku-srow small { display:block; color:#a8a8c4; font-size:12px; font-weight:400; }
.cku-spair { display:flex; gap:6px; flex:none; }
.cku-spair > * { width:116px; box-sizing:border-box; }
.cku-srow .cku-spair input { font-size:13px; padding:6px 4px 6px 6px; }
.cku-shead { padding:8px 0 0; }
.cku-srow input, .cku-srow select { background:#0f1830; color:#fff; border:1px solid #2a2a4a; border-radius:6px; padding:6px; font:inherit; font-size:14px; color-scheme:dark; min-height:34px; box-sizing:border-box; }
.cku-srow select { min-width:0; max-width:100%; }
.cku-srow input:disabled { opacity:.45; }
.cku-sfoot { position:sticky; bottom:-14px; margin:14px -18px -14px; padding:10px 18px 14px; background:#16213E; border-top:1px solid #2a2a4a; }
.cku-sfoot .uni-sched-btns { margin-top:0; }
.cku-gtimes label span { color:#c8c8dc; }
.cku-phead { display:flex; align-items:center; gap:14px; margin:10px 0 6px; }
.cku-phead h2 { margin:0 0 4px; font-size:22px; }
.cku-phead .cku-chips { margin:0; }
.cku-rate { display:flex; align-items:center; gap:14px; flex-wrap:wrap; margin-bottom:10px; color:#9a9ab8; font-size:13px; }
.cku-rate b { color:#fff; font-size:16px; margin-left:4px; }
.cku-rate label { display:flex; align-items:center; gap:6px; }
.cku-rate small { color:#7a7a98; }
.cku-rate .uni-ctl { margin-left:auto; }
.cku-kvs { display:grid; grid-template-columns:repeat(auto-fill, minmax(120px, 1fr)); gap:8px; margin:8px 0 12px; }
.cku-kv { background:#121933; border:1px solid #2a2a4a; border-radius:8px; padding:8px 10px; display:flex; flex-direction:column; gap:2px; }
.cku-kv span { color:#9a9ab8; font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
.cku-kv b { font-size:17px; }
.cku-player .cku-h { font-size:14px; margin:14px 0 6px; }
div.cku-sline { cursor:default; }
@media (max-width: 600px) {
  .cku-games { grid-template-columns:minmax(0, 1fr); }
  .cku-race-n { flex-basis:calc(50% - 4px); padding:8px 9px; gap:8px; }
  .cku-race-n b { font-size:13px; }
  .cku-fcol { display:none; }
  .cku-lead { padding:12px 14px; gap:12px; }
  .cku-lead-n { font-size:34px; }
  .cku-lead b { font-size:18px; }
  .cku-panel .sc-team { gap:10px; padding:5px 0; }
  .cku-panel .sc-team .sc-ts { font-size:28px; }
  .cku-panel .cku-brow { grid-template-columns:minmax(0,1fr) 46px 40px; grid-template-areas:"name runs balls" "how runs balls"; min-height:50px; }
  .cku-panel .cku-brow .sc-name { grid-area:name; align-self:end; }
  .cku-panel .cku-brow .sc-how { grid-area:how; align-self:start; white-space:nowrap; }
  .cku-panel .cku-brow .sc-runs { grid-area:runs; }
  .cku-panel .cku-brow .sc-balls { grid-area:balls; }
  .cku-panel .sc-sect.sc-brow { grid-template-areas:"name runs balls"; }
  .cku-panel .sc-sect.sc-brow .sc-how, .cku-panel .cku-brow .cku-x, .cku-panel .cku-wrow .cku-x { display:none; }
  .cku-panel .cku-wrow { grid-template-columns:minmax(0,1fr) 42px 32px 42px 32px; }
  .cku-table table { font-size:13px; }
}`;
let styled = false;
function styles() {
  window.Cricket.ui.styles();
  if (styled) return;
  styled = true;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
}

function start(mode) {
  U = createUniverse({ now: now(), mode: mode === 'test' ? 'test' : 'normal', startNow: mode !== 'normal' });
  advance(U, now());
  save();
  V.page = null; V.manual = false; V.tab = 'games';
}

function onClick(e) {
  const inside = e.target.closest('.cku, #cku-modal, #cku-sched');
  if (!inside) return;
  const sport = e.target.closest('[data-act="sport"]');
  if (sport && inside.classList.contains('cku')) { if (typeof window.uniOpenTab === 'function') window.uniOpenTab(sport.dataset.sportKey); return; }
  const b = e.target.closest('[data-cact]');
  if (!b || b.disabled) return;
  const v = b.dataset.v;
  switch (b.dataset.cact) {
    case 'comp': V.comp = v; V.open = null; V.times = false; V.follow = false; V.talent = false; break;
    case 'talent': V.talent = !V.talent; V.follow = false; V.times = false; break;
    case 'talent-team': V.tteam = v; V.nameErr = ''; break;
    case 'talent-undo': talentUndo(); break;
    case 'squad-add': squadAdd(); break;
    case 'squad-del': squadDel(v); break;
    case 'squad-back': squadBack(v); break;
    case 'spin': setSpin(v); break;
    case 'names': V.names = !V.names; V.nameErr = ''; break;
    case 'tround': V.tround = +v; V.tmanual = true; break;
    case 'rec': V.rec = v; break;
    case 'player': V.back = V.open && V.open[0] !== '@' ? V.open : null; V.open = '@' + v; V.oInnBack = V.oInn; break;
    case 'pback': V.open = V.back; V.back = null; V.oInn = V.oInnBack; break;
    case 'follow': V.follow = !V.follow; V.times = false; V.talent = false; break;
    case 'follow-team': toggleFollow(V.comp === 'tests' ? TS : U, 'teams', v); saveAny(); break;
    case 'follow-player': toggleFollow(V.comp === 'tests' ? TS : U, 'players', v); saveAny(); break;
    case 'follow-add': followAdd(); break;
    case 'follow-level': { const X = V.comp === 'tests' ? TS : U; X.follow = Object.assign(followOf(X), { level: v }); saveAny(); break; }
    case 'alerts': { const al = alertsApi(); if (al) { al.toggle(); return; } break; }
    case 'pause': if (V.comp === 'tests') { pauseTests(TS, now()); saveTests(); } else { pauseBBL(U, now()); save(); } break;
    case 'resume': if (V.comp === 'tests') { resumeTests(TS, now()); saveTests(); } else { resumeBBL(U, now()); save(); } break;
    case 'times':
      if (V.comp !== 'tests' || isOne(cycleOf(TS))) { openSched(); return; }
      V.times = !V.times; V.follow = false; V.talent = false; break;
    case 'times-save': saveTimes(); break;
    case 'sched': schedAct(v, b); if (sched) return; break;
    case 'reset':
      if (V.comp === 'tests') {
        if (!confirm('Reset the Test Universe? Every cycle so far goes with it.')) return;
        TS = null; V.open = null; V.times = false;
        try { store() && store().removeItem(TKEY); } catch (err) {}
      } else {
        if (!confirm('Reset the BBL Universe? Every season so far goes with it.')) return;
        U = null; V.open = null; V.times = false;
        try { store() && store().removeItem(KEY); } catch (err) {}
      }
      saveKickoffs(true);
      break;
    case 'tstart': startTests('normal'); break;
    case 'tswitch':
      if (!confirm(`Start the Test Universe again at ${cycleName(1)} in the new format? Every cycle so far and its records go; your players, their talent and names stay.`)) return;
      switchFormat(TS, now()); saveTests(); saveKickoffs(true); V.ttab = 'today'; V.tmanual = false;
      break;
    case 'tstart-now': startTests('now'); break;
    case 'tstart-test': startTests('test'); break;
    case 'ttab': V.ttab = v; break;
    case 'tpreset': { const p = tpick(); p.preset = v; if (v === 'custom') p.editing = true; else p.r = testRatings(v, p.seed); break; }
    case 'treroll': { const p = tpick(); p.seed = String(Math.floor(Math.random() * 1e9)); p.r = testRatings('random', p.seed); break; }
    case 'tedit': tpick().editing = !tpick().editing; break;
    case 'tstat': V.tstat = v; break;
    case 'series': V.series = V.series === v ? null : v; break;
    case 'topen': V.open = b.dataset.id; V.oInn = null; break;
    case 'tdelete':
      if (!confirm('Delete the Test Universe? Every cycle so far goes with it.')) return;
      TS = null; V.open = null;
      try { store() && store().removeItem(TKEY); } catch (err) {}
      break;
    case 'start': start('normal'); break;
    case 'start-now': start('now'); break;
    case 'tonight':
      if (!U) start('normal');
      startTonight(U, now()); save();
      V.page = null; V.manual = false; V.tab = 'games';
      break;
    case 'start-test': start('test'); break;
    case 'tab': V.tab = v; break;
    case 'page': V.page = +v; V.manual = true; break;
    case 'stat': V.stat = v; break;
    case 'open': V.open = b.dataset.id; V.oInn = null; break;
    case 'close': V.open = null; V.back = null; drawModal(); if (closed()) return; break;
    case 'inn': V.oInn = +v; break;
    case 'delete':
      if (!confirm('Delete the Cricket Universe? Every season so far goes with it.')) return;
      U = null; V.open = null;
      try { store() && store().removeItem(KEY); } catch (err) {}
      break;
  }
  touched = 0;
  api.render();
}
function onKey(e) {
  if (e.key === 'Enter' && e.target.matches && e.target.matches('.cku [data-padd]')) { e.preventDefault(); squadAdd(); redraw(); return; }
  if (e.key === 'Enter' && e.target.matches && e.target.matches('.cku [data-follow-input]')) { e.preventDefault(); followAdd(); api.render(); return; }
  if (e.key === 'Escape' && sched) { closeSched(); return; }
  if (e.key === 'Escape' && V.open) { V.open = null; V.back = null; drawModal(); if (closed()) return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.cku [data-cact="open"], .cku [data-cact="topen"]')) { e.preventDefault(); e.target.click(); }
}
// While a player's being dragged, or a field's in use, the second-by-second
// redraw waits: it would take the row or the list out of your hand.
let touched = 0;
function busy() {
  if (window.Cricket.ui.dragging()) return true;
  const a = document.activeElement;
  return !!(a && a.matches && a.matches('.cku input, .cku select, #cku-modal input, #cku-modal select') && Date.now() - touched < 30000);
}
// Redraw after a change, and put the cursor back where it was.
function redraw() {
  const a = document.activeElement, d = a && a.dataset;
  const k = d && (d.ptal != null ? ['ptal', d.ptal, d.k] : d.psty != null ? ['psty', d.psty] : d.pkeep != null ? ['pkeep', ''] : null);
  const home = a && a.closest && a.closest('#cku-modal') ? '#cku-modal' : '.cku';
  lastHTML = ''; touched = 0;
  api.render();
  if (!k) return;
  const el = [...document.querySelectorAll(`${home} [data-${k[0]}]`)].find(x => x.dataset[k[0]] === k[1] && (!k[2] || x.dataset.k === k[2]));
  if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); touched = 0; }
}
let bound = false;
function bind() {
  if (bound) return;
  bound = true;
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  document.addEventListener('change', onTRate);
  document.addEventListener('ck-squad', onSquad);
  // Opening a list or typing holds the live redraw (see busy).
  ['focusin', 'input', 'pointerdown'].forEach(k => document.addEventListener(k, e => { if (e.target.closest && e.target.closest('.cku input, .cku select, #cku-modal input, #cku-modal select')) touched = Date.now(); }));
  document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('.cku-sties')) V.sties = e.target.open; }, true);
}

const api = {
  render(root) {
    root = root || document.getElementById('universe-content');
    if (!root || !window.Cricket) return;
    styles(); bind();
    if (!loaded) load();
    if (U && advance(U, bblClock(U, now()))) save();
    if (TS && advanceTests(TS, testClock(TS, now()))) saveTests();
    if ((U || TS) && !koChecked) { koChecked = true; saveKickoffs(); }
    const al = alertsApi();
    if (al && al.on == null && !alertsAsked) { alertsAsked = true; al.check(); }
    const tests = V.comp === 'tests';
    const html = tests ? (TS ? testsScreenHTML() : testsIntroHTML()) : (U ? screenHTML() : introHTML());
    if (lastHTML && busy() && root.querySelector('.cku')) return;
    if (html !== lastHTML || !root.querySelector('.cku')) { root.innerHTML = html; lastHTML = html; }
    if (tests ? TS : U) drawModal(); else if (V.open) { V.open = null; drawModal(); }
  },
  // Re-read storage: when the Universe screen opens, or cloud data arrives.
  reload() { closeSched(); load(); lastHTML = ''; },
  // Leaving the Cricket tab: take the scorecard down.
  hide() { closeSched(); onClosed = null; V.open = null; if (document.getElementById('cku-modal')) drawModal(); lastHTML = ''; },
  // "Cricket S1 R3", for the save menu.
  summary() {
    if (!loaded) load();
    const parts = [];
    if (U) { const s = seasonOf(U), p = defaultPage(s, now()); parts.push(`BBL S${s.n} ${p < ROUNDS ? 'R' + (p + 1) : 'finals'}`); }
    else parts.push('BBL not started');
    if (TS) parts.push(`Tests cycle ${cycleOf(TS).n}`);
    return parts.join(' · ');
  },
  saveKickoffs() { if (!loaded) load(); saveKickoffs(true); },
  // For the Live tab in index.html: the BBL and the Tests, each with the games
  // on now or finished in the last five minutes ({ id, home, away, tileH,
  // tileA, clock, sH, sA, done }), positions() for the ladder spots and, when
  // nothing's in play, the next one up. Plain text, so the tab can refill it every tick.
  live() {
    window.Cricket.ui.styles();        // the flags and logos need their sizes here too
    if (!loaded) load();
    const out = [], STAY = 5 * MIN;
    const spots = (rows, played) => Object.fromEntries(rows.map((r, i) => [r.team, r[played] ? ordinalOf(i + 1) : '']));
    if (!U) out.push({ comp: 'bbl', name: 'BBL', has: false, live: [] });
    else {
      const t = bblClock(U, now());
      if (advance(U, t)) save();
      const season = seasonOf(U);
      const live = [];
      allGames(season).forEach(x => {
        const g = season.games[x.id];
        if (!g || g.slim) return;
        const st = gameAt(g, x.ko, t);
        const done = st.phase === 'done';
        if (st.phase === 'pre' || (done && now() >= st.clock.end + STAY)) return;
        const second = g.batFirst === g.home ? g.away : g.home;
        const [s1, s2] = st.inn;
        const sc = (s, batting) => (s ? scoreTxt(s) + (batting && st.phase === 'live' ? ` (${ov(s.legal)})` : '') : 'Yet to bat');
        const by = { [g.batFirst]: sc(s1, st.cur === 0), [second]: sc(s2, st.cur === 1) };
        const clock = done ? `${team(st.result.winner).name} won ${st.result.margin}` : st.phase === 'break' ? 'Innings break' : st.phase === 'super' ? 'Super Over'
          : st.cur === 0 ? `1st innings · ${team(g.batFirst).short} batting`
          : `${team(second).short} need ${s1.runs + 1 - s2.runs} from ${OVERS * 6 - s2.legal}`;
        live.push({ id: x.id, done, home: g.home, away: g.away, tileH: tile(g.home, 26), tileA: tile(g.away, 26), clock, sH: by[g.home], sA: by[g.away] });
      });
      out.push({ comp: 'bbl', name: 'BBL', has: true, paused: !!U.pause, live, positions: () => spots(ladder(season, t), 'p'), next: live.some(g => !g.done) ? '' : nextLineBBL(t) });
    }
    if (!TS) out.push({ comp: 'tests', name: 'Tests', has: false, live: [] });
    else {
      if (advanceTests(TS, testClock(TS, now()))) saveTests();
      const c = cycleOf(TS);
      const live = [];
      allTests(c).forEach(x => {
        const i = testInfo(c, x);
        if (!i.g || i.g.slim || i.st.phase === 'pre') return;
        const done = i.st.phase === 'done';
        if (done && now() >= testEnd(i.g, i.ds) + STAY) return;
        const lead = i.st.cur > 0 ? testLead(i.g, i.st) : '';   // first innings: the score says it
        const r = i.g.result;
        const clock = done ? (r.winner ? `${nation(r.winner).name} won ${r.margin}` : r.margin) : (i.st.note || `Day ${i.st.day + 1}`) + (lead ? ' · ' + lead : '');
        live.push({ id: x.id, done, home: i.home, away: i.away, tileH: flag(i.home, 24), tileA: flag(i.away, 24), clock,
          sH: testScores(i.g, i.st, i.home) || 'Yet to bat', sA: testScores(i.g, i.st, i.away) || 'Yet to bat' });
      });
      out.push({ comp: 'tests', name: 'Tests', has: true, paused: !!TS.pause, live, positions: () => spots(c.table || wtcTable(c, now()), 'm'), next: live.some(g => !g.done) ? '' : nextLineTests(now()) });
    }
    return out;
  },
  // A tap on the Live tab: that competition, that game's scorecard.
  // onClose, if given, runs when the user closes it.
  openGame(comp, id, onClose) { onClosed = onClose || null; V.comp = comp; V.open = id; V.oInn = null; V.back = null; V.times = false; V.follow = false; V.talent = false; lastHTML = ''; },
  _debug: { get u() { return U; }, get ts() { return TS; }, set offset(v) { offset = v; }, get offset() { return offset; }, engine, V },
};
window.CricketUniverse = api;

})();
