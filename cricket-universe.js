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
// Norsk Rugby. Stored in lp_universe_cricket.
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
// CALENDAR (Brisbane)
// ============================================================
function bneMidnight(ms) { const off = BNE * MIN; return Math.floor((ms + off) / DAY) * DAY - off; }
function at(day0, dayIdx, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return day0 + dayIdx * DAY + (h * 60 + m) * MIN;
}

// Every pair once (7 rounds), then three of those rounds again with the
// grounds swapped: ten games each.
function makeFixture(codes, rng) {
  const t = shuffle(codes, rng);
  const n = t.length, rr = [];
  // Circle method: the first side stays put, the rest turn round it.
  for (let r = 0; r < n - 1; r++) {
    const ring = [t[0]].concat(t.slice(1).slice(r).concat(t.slice(1).slice(0, r)));
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = ring[i], b = ring[n - 1 - i];
      games.push((r + i) % 2 ? [a, b] : [b, a]);
    }
    rr.push(games);
  }
  const extra = shuffle(rr, rng).slice(0, ROUNDS - rr.length).map(g => g.map(([h, a]) => [a, h]));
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
  rounds.forEach((games, r) => {
    games.forEach(([home, away], g) => {
      let ko;
      if (test) ko = startMs + r * gap;
      else if (u.startNow && n === 1 && r === 0) ko = startMs + Math.floor(g / 2) * gap + (g % 2) * 0;
      else ko = at(day0, r * 2 + Math.floor(g / 2), slotsOf(u)[g % 2]);
      fixtures.push({ id: `r${r + 1}g${g + 1}`, r, home, away, ko, venue: VENUES[home] });
    });
  });
  const last = Math.max(...fixtures.map(f => f.ko));
  const finals = {};
  FINALS.forEach((f, i) => {
    finals[f.id] = { id: f.id, ko: test ? last + (i + 1) * gap : at(bneMidnight(last), f.day, slotsOf(u)[1]) };
  });
  const end = finals.F.ko + GAME_MINS * MIN;
  const next = test ? end + 5 * MIN : at(bneMidnight(end), BREAK_DAYS, '00:00');
  return { n, year: 2026 + n, fixtures, finals, games: {}, next, champion: null };
}

// A Universe's start times (Kick-off times): the early and late game.
function slotsOf(u) { return (u && u.slots) || SLOTS; }
// New start times from the next game not yet under way: each keeps its day.
// Returns how many games moved.
function setBBLTimes(u, slots, now) {
  slots = slots.slice().sort();
  u.slots = slots;
  const season = seasonOf(u);
  let moved = 0;
  const move = (f, slot) => {
    if (season.games[f.id] || f.ko <= now) return;
    const ko = at(bneMidnight(f.ko), 0, slot);
    if (ko <= now + MIN || ko === f.ko) return;
    f.ko = ko; moved++;
  };
  season.fixtures.forEach(f => move(f, slots[(Number(f.id.split('g')[1]) - 1) % 2]));
  FINALS.forEach(fd => move(season.finals[fd.id], slots[1]));
  if (!season.champion) season.next = at(bneMidnight(season.finals.F.ko + GAME_MINS * MIN), BREAK_DAYS, '00:00');
  return moved;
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
  u.players = seedPlayers(u.seed);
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

function ballProbs(bat, bowl, over, aggro, ground) {
  const d = (bat - bowl) / 20;
  const p = Object.assign({}, BASE);
  if (over < 6) { p[4] *= 1.2; p[6] *= 0.8; p.W *= 0.92; }
  else if (over < 15) { p[4] *= 0.85; p[6] *= 0.92; p[1] *= 1.1; p.W *= 0.95; }
  else { p[4] *= 1.12; p[6] *= 1.6; p.W *= 1.45; p[0] *= 0.85; }
  const sk = Math.exp(0.24 * d), wk = Math.exp(-0.3 * d);
  p[4] *= sk; p[6] *= sk * sk; p[2] *= Math.sqrt(sk); p.W *= wk;
  p[4] *= 1 + 0.35 * aggro; p[6] *= 1 + 0.55 * aggro; p.W *= 1 + 0.5 * aggro; p[0] *= 1 - 0.12 * aggro;
  p[4] *= ground; p[6] *= ground;
  let tot = 0; for (const k in p) tot += p[k];
  for (const k in p) p[k] /= tot;
  return p;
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
function simInnings(rng, batXI, bowlXI, bowlKeeper, players, target, ground) {
  const bowlers = bowlXI.filter(p => p !== bowlKeeper).sort((a, b) => players[b].bowl - players[a].bowl).slice(0, 6);
  const plan = bowlingPlan(bowlers, players, rng);
  let balls = '', runs = 0, wkts = 0, legal = 0;
  let s = 0, ns = 1, next = 2;
  const wk = [];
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
        const r = pick(ballProbs(players[batXI[s]].bat, players[bowler].bowl, o, aggro, ground), rng);
        const off = r === 'W' ? 0 : +r;
        balls += 'abcdefg'[off]; runs += 1 + off;
        if (off % 2) [s, ns] = [ns, s];
        continue;
      }
      if (x < 0.052) { balls += 'l'; runs += 1; legal++; inOver++; [s, ns] = [ns, s]; continue; }
      const r = pick(ballProbs(players[batXI[s]].bat, players[bowler].bowl, o, aggro, ground), rng);
      legal++; inOver++;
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

function xiFor(code, players) {
  return D().BBL_SQUADS[code].slice(0, 11).filter(p => players[p]);
}

// A whole game, decided the moment it starts.
function simGame(u, season, id, home, away) {
  const rng = rngOf(`${u.seed}|${season.n}|${id}`);
  const P = u.players;
  const tossWin = rng() < 0.5 ? home : away;
  const batFirst = rng() < 0.62 ? (rng() < 0.5 ? tossWin : (tossWin === home ? away : home)) : tossWin;
  const bowlFirst = batFirst === home ? away : home;
  const ground = GROUND[home] || 1;
  const K = D().BBL_KEEPERS;
  const xiA = xiFor(batFirst, P), xiB = xiFor(bowlFirst, P);
  const i1 = simInnings(rng, xiA, xiB, K[bowlFirst], P, null, ground);
  const r1 = replay(i1).runs;
  const i2 = simInnings(rng, xiB, xiA, K[batFirst], P, r1 + 1, ground);
  const g = { id, home, away, toss: tossWin, batFirst, inn: [i1, i2] };
  const r2 = replay(i2).runs;
  if (r1 === r2) {
    // Super Overs until someone wins one.
    for (let k = 0; k < 5; k++) {
      const a = superOver(rng, xiB, xiA, K[batFirst], P, null);
      const b = superOver(rng, xiA, xiB, K[bowlFirst], P, a + 1);
      if (a !== b || k === 4) { g.so = [a, b]; g.soWinner = b > a ? batFirst : bowlFirst; break; }
    }
  }
  return g;
}

// ============================================================
// REPLAY: an innings as far as delivery k
// ============================================================
function replay(inn, upto) {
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
  for (let k = 0; k < n; k++) {
    const c = balls[k];
    const bowler = bowlerOf();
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
      driftPlayers(u.players, u.seed + '|drift' + season.n);
      // A finished season keeps its scores, scorecard stats and ladder, not every delivery.
      u.seasons.forEach(s => { if (!s.slim) slimSeason(s); });
      u.seasons.push(planSeason(Object.assign({}, u, { startNow: false }), season.n + 1, season.next));
      changed = true;
      continue;
    }
    break;
  }
  return changed;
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
  'Saud Shakeel': 3, 'Rishabh Pant': 4, 'KL Rahul': 3, 'Ben Duckett': 3, 'Tom Latham': 2, 'Pathum Nissanka': 3, 'Devon Conway': 2,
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
function testBallProbs(bat, bowl, ctx) {
  const d = (bat - bowl) / 20;
  const p = Object.assign({}, T_BASE);
  const sk = Math.exp(0.2 * d);
  p[4] *= sk; p[6] *= sk; p[1] *= Math.sqrt(sk); p[2] *= Math.sqrt(sk);
  p.W *= Math.exp(-0.42 * d) * ctx.wf;
  const a = ctx.aggro;
  if (a >= 0) { p[4] *= 1 + 0.6 * a; p[6] *= 1 + 1.4 * a; p[1] *= 1 + 0.35 * a; p[2] *= 1 + 0.3 * a; p.W *= 1 + 0.5 * a; p[0] *= 1 - 0.15 * a; }
  else { p[4] *= 1 + 0.6 * a; p[6] *= 1 + 0.9 * a; p[1] *= 1 + 0.3 * a; p.W *= 1 + 0.62 * a; }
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
  const lost = [0, 1, 2, 3, 4].map(() => { const x = rng(); return x < 0.01 ? 90 : x < 0.12 ? Math.round(15 + rng() * 45) : 0; });
  if (opts && opts.final) lost.push(0);   // the Final has a reserve day: only used for overs lost
  const caps = dayCaps(lost);
  if (opts && opts.final) caps[5] = Math.min(T_DAY_OVERS, lost.reduce((s, l) => s + l, 0));
  const total = caps.reduce((s, c) => s + c, 0);
  const neutral = opts && opts.neutral;
  const [pace, spin] = neutral ? [1.1, 0.92] : T_PITCH[home] || [1, 1];
  const toss = rng() < 0.5 ? home : away;
  const batFirst = rng() < 0.75 ? toss : (toss === home ? away : home);
  const other = c => (c === home ? away : home);
  const xi = c => d.TEST_SQUADS[c].slice(0, 11).filter(p => players[p]);
  const rating = (p, k, c) => players[p][k] + (c === home && !neutral ? 2.5 : 0);
  let slot = 0;
  const inns = [];
  const totals = [];
  let followOn = false;

  function innings(k, bat, target) {
    const bowl = other(bat);
    const batXI = xi(bat), bowlXI = xi(bowl), keeper = d.TEST_KEEPERS[bowl];
    const bowlers = bowlXI.filter(p => p !== keeper).sort((a, b) => players[b].bowl - players[a].bowl).slice(0, 6);
    const start = slot;
    let balls = '', runs = 0, wkts = 0, legal = 0, s = 0, ns = 1, next = 2;
    const wk = [], plan = [];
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
        aggro = rpo > 5 || (wkts >= 6 && rpo > 3.5) ? -0.9 : rpo > 4.2 ? 0.8 : rpo > 3.2 ? 0.5 : rpo > 2.4 ? 0.15 : 0;
      } else if (k === 2 && lead() > 120) aggro = 0.6;
      else if (k === 0 && runs > 380) aggro = 0.35;
      const wf = (players[bowler].spin ? spin * 0.92 * (1 + 0.05 * day) : pace) * (newBall ? 1.3 : ballAge > 50 && !players[bowler].spin ? 0.85 : 0.95);
      let inOver = 0;
      while (inOver < 6 && wkts < 10) {
        if (target != null && runs >= target) break;
        const x = rng();
        const ctx = { aggro, wf };
        if (x < 0.006) { balls += 'w'; runs += 1; continue; }
        if (x < 0.011) {
          const r = pick(testBallProbs(rating(batXI[s], 'bat', bat), rating(bowler, 'bowl', bowl), ctx), rng);
          const off = r === 'W' ? 0 : +r;
          balls += 'abcdefg'[off]; runs += 1 + off;
          if (off % 2) [s, ns] = [ns, s];
          continue;
        }
        if (x < 0.024) { balls += 'l'; runs += 1; legal++; inOver++; [s, ns] = [ns, s]; continue; }
        const r = pick(testBallProbs(rating(batXI[s], 'bat', bat), rating(bowler, 'bowl', bowl), ctx), rng);
        legal++; inOver++;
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
      if (k === 2 && L >= 150 && ((L >= 450) || (L >= 350 && left <= 170) || (L >= 280 && left <= 125) || (L >= 220 && left <= 95) || (L >= 180 && left <= 70))) { dec = true; break; }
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
function testTimes(g, dayStart) {
  const caps = g.caps;
  const overTime = slot => {
    const [d, s] = slotDay(slot, caps);
    return dayStart(d) + (s * T_OVER_MINS + Math.floor(s / T_SESSION) * T_BREAK_MINS) * MIN;
  };
  return g.inn.map(inn => {
    const balls = ballsOf(inn);
    const t = [];
    let legal = 0, k = 0, o = 0;
    while (k < balls.length) {
      let j = k, l = 0;
      while (j < balls.length && l < 6) { if ('wabcdefg'.indexOf(balls[j]) < 0) l++; j++; }
      const len = j - k, t0 = overTime(inn.s0 + o);
      for (let q = 0; q < len; q++) t.push(t0 + (q + 1) * T_OVER_MINS / (len + 0.5) * MIN);
      legal += l; k = j; o++;
    }
    return { t, end: t.length ? t[t.length - 1] + 0.5 * MIN : overTime(inn.s0) };
  });
}
function testEnd(g, dayStart) {
  const tt = testTimes(g, dayStart);
  const last = tt[tt.length - 1];
  if (!g.result.draw) return last.end;
  // A draw runs to the close of the last day with play.
  let d = g.caps.length - 1;
  while (d > 0 && !g.caps[d]) d--;
  const close = dayStart(d) + (g.caps[d] * T_OVER_MINS + Math.floor(Math.max(0, g.caps[d] - 1) / T_SESSION) * T_BREAK_MINS) * MIN;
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
  const dayClose = dayStart(day) + T_DAY_MINS * MIN;
  const s = cur >= 0 ? inn[cur] : null;
  let phase = 'live', note = '';
  if (!g.caps[day]) { phase = 'stumps'; note = `Day ${day + 1}: no play, rain`; }
  else if (now >= dayClose) { phase = 'stumps'; note = `Stumps, day ${day + 1}`; }
  else if (s && !s.done) {
    // Between sessions?
    const mins = (now - dayStart(day)) / MIN;
    const lunch = T_SESSION * T_OVER_MINS, tea = 2 * T_SESSION * T_OVER_MINS + T_BREAK_MINS;
    if (mins >= lunch && mins < lunch + T_BREAK_MINS) { phase = 'break'; note = 'Lunch'; }
    else if (mins >= tea && mins < tea + T_BREAK_MINS) { phase = 'break'; note = 'Tea'; }
  } else if (s && s.done && cur < g.inn.length - 1) { phase = 'break'; note = 'Innings break'; }
  if (phase === 'live' && g.lost[day] && now >= dayStart(day) + ((T_DAY_OVERS - g.lost[day]) * T_OVER_MINS + 2 * T_BREAK_MINS) * MIN - 1) {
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
// Kick-off times and pauses move a cycle's later days: c.shifts holds
// { from: day, ms } and every day from `from` on moves by ms.
function cycleDay(c, d) { return c.start + d * c.unit + (c.shifts || []).reduce((a, x) => a + (d >= x.from ? x.ms : 0), 0); }
function testDayStart(c, startDay) { const t0 = cycleDay(c, startDay); return k => t0 + k * T_DAY_STEP * MIN; }
// The first day of a cycle with nothing started yet (its next Tests, or the
// next cycle's start).
function firstOpenDay(c, after) {
  const days = allTests(c).filter(x => !c.games[x.id] && cycleDay(c, x.day) > after).map(x => x.day);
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
  const k = T.mode === 'test' ? 0 : daysToCatchUp(cycleDay(c, d0), now);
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
  const T = { v: 1, kind: 'tests', seed: opts.seed || String(Math.floor(Math.random() * 1e9)), mode: opts.mode || 'normal',
    created: now, cycles: [], players: null, history: [] };
  T.ratings = opts.ratings || null;
  T.players = seedTestPlayers(T.seed, T.ratings);
  const start = T.mode === 'test' || opts.startNow ? now + MIN : testsFirstStart(now);
  T.cycles.push(planCycle(T, 1, start));
  return T;
}
function cycleOf(T) { return T.cycles[T.cycles.length - 1]; }
function allTests(c) {
  const out = [];
  c.series.forEach(s => s.tests.forEach((t, k) => out.push({ id: t.id, day: t.day, venue: t.venue, home: s.home, away: s.away, series: s, k })));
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
    const st = g.slim ? { phase: 'done', result: g.result } : testAt(g, testDayStart(c, x.day), now);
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
    const st = g.slim ? { phase: 'done', result: g.result } : testAt(g, testDayStart(c, t.day), now);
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
  const r = g.slim ? g.result : (testAt(g, testDayStart(c, sf.day), now).phase === 'done' ? g.result : null);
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
    allTests(c).forEach(x => {
      if (c.games[x.id] || now < cycleDay(c, x.day)) return;
      if (x.semi) {
        const [h, a] = knockoutSides(c, x, Infinity);
        const g = simTest(T.players, `${T.seed}|${c.n}|${x.id}`, h, a);
        g.venue = T_GROUNDS[h][hash(x.id) % T_GROUNDS[h].length];
        c.games[x.id] = g;
      } else if (x.final) {
        const [h, a] = knockoutSides(c, x, Infinity);
        if (!h || !a) return;
        const g = simTest(T.players, `${T.seed}|${c.n}|${x.id}`, h, a, { final: true, neutral: true });
        g.neutral = true;
        c.games[x.id] = g;
      } else {
        c.games[x.id] = simTest(T.players, `${T.seed}|${c.n}|${x.id}`, x.home, x.away);
      }
      changed = true;
    });
    const fin = c.games[c.final.id];
    if (fin && !c.champion && now >= testEnd(fin, testDayStart(c, c.final.day))) {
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
      slimCycle(c);
      T.cycles.push(planCycle(T, c.n + 1, cycleDay(c, c.nextDay)));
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
    const st = testAt(g, testDayStart(c, x.day), now);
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

const engine = { testRatings, setBBLTimes, pauseBBL, resumeBBL, setTestStart, pauseTests, resumeTests, slotsOf, createTests, advanceTests, testAt, testEnd, simTest, wtcTable, seriesScore, cycleOf, allTests, testStats, testDayStart, cycleDay, planCycle, seedTestPlayers,
  createUniverse, advance, gameAt, gameClock, replay, ladder, seasonStats, simGame, seedPlayers, planSeason,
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
  try { const raw = store() && store().getItem(KEY); if (raw) U = JSON.parse(raw); } catch (e) { console.warn('Cricket Universe load failed', e); }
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
    const g = season.games[fd.id];
    const [h, a] = g ? [g.home, g.away] : [null, null];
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
function scoreTxt(s) { return s ? `${s.runs}${s.allOut ? '' : '/' + s.wkts}` : ''; }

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
    if (!c) return `<div class="mc-team tbd">${tile(null, 28)}<span class="mc-name">TBC</span></div>`;
    let sc = '';
    if (g && st.phase !== 'pre') {
      const k = c === g.batFirst ? 0 : 1;
      const s = st.inn[k];
      if (s && (k === 0 || st.cur === 1)) sc = `<span class="mc-score">${scoreTxt(s)}<small>(${ov(s.legal)})</small></span>`;
    }
    const won = st.result && st.result.winner === c, lost = st.result && st.result.loser === c;
    const bat = live && st.phase === 'live' && ((st.cur === 0 && c === g.batFirst) || (st.cur === 1 && c !== g.batFirst));
    return `<div class="mc-team${won ? ' won' : ''}${lost ? ' lost' : ''}${bat ? ' bat' : ''}">${tile(c, 28)}<span class="mc-name">${team(c).name}</span>${sc}</div>`;
  };
  const home = g ? g.home : x.home, away = g ? g.away : x.away;
  const meta = `${live ? '<span class="cku-live">LIVE</span>' : ''}<b>${esc(x.tag)}</b> · ${dy(x.ko)} · ${tm(x.ko)}${x.venue ? ' · ' + esc(x.venue) : ''}`;
  const status = g ? statusOf(g, st, x) : (x.final ? x.note : statusOf({}, st, x));
  const open = g ? ` data-cact="open" data-id="${x.id}" role="button" tabindex="0"` : '';
  return `<div class="ck-card${g ? ' go' : ''}${live ? ' cku-on' : ''}"${open}>
    <div class="ck-meta">${meta}</div>
    ${side(home)}${side(away)}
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
  const nm = x => `<span class="cku-tn">${tile(x.team, 22)} ${esc(x.p)}</span>`;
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
  const subs = [['games', 'Games'], ['ladder', 'Ladder'], ['stats', 'Stats'], ['history', 'History']].map(([k, l]) =>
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
function inningsBody(s, inn, batName, bowlName, live, upto, stillToBat) {
    const rows = s.bat.filter(b => b.in).map((b, i) => {
      const atCrease = live && !b.out && (s.bat.indexOf(b) === s.striker || s.bat.indexOf(b) === s.nonStriker);
      const onStrike = live && s.bat.indexOf(b) === s.striker;
      return `<div class="sc-brow cku-brow${atCrease ? ' crease' : ''}"><span class="sc-name">${esc(b.p)}${onStrike ? ' <i class="cku-strike">●</i>' : ''}</span>
        <span class="sc-how"><span>${esc(howText(b.out, live))}</span></span><span class="sc-runs"><b>${b.r}${b.out ? '' : '*'}</b></span><span class="sc-balls">${b.b}</span>
        <span class="cku-x">${b.f4}</span><span class="cku-x">${b.f6}</span><span class="cku-x">${b.b ? (b.r * 100 / b.b).toFixed(1) : '–'}</span></div>`;
    }).join('');
    const yet = s.bat.filter(b => !b.in).map(b => esc(b.p));
    const fow = s.fow.map(f => `${f.runs}-${f.w} (${esc(f.p)}, ${ov(f.over)})`).join(', ');
    const bowl = s.bowl.map(b => `<div class="sc-wrow cku-wrow${live && b.p === s.bowler ? ' crease' : ''}"><span class="sc-name">${esc(b.p)}${live && b.p === s.bowler ? ' <i class="cku-strike">●</i>' : ''}</span>
      <span>${ov(b.balls)}</span><span>${b.m}</span><span>${b.r}</span><span class="w"><b>${b.w}</b></span><span class="cku-x">${b.balls ? (b.r * 6 / b.balls).toFixed(2) : '–'}</span></div>`).join('');
    const thisOver = live ? overSoFar(inn, upto) : [];
    return `${live && thisOver.length ? `<div class="cku-over"><span>This over</span>${thisOver.map(c => `<i class="${c === 'W' ? 'w' : c === '4' || c === '6' ? 'b' : ''}">${c}</i>`).join('')}</div>` : ''}
      <div class="sc-sect sc-brow cku-brow"><span class="sc-name">${esc(batName)} batting</span><span class="sc-how"></span><span class="sc-runs">R</span><span class="sc-balls">B</span><span class="cku-x">4s</span><span class="cku-x">6s</span><span class="cku-x">SR</span></div>
      ${rows}
      <div class="sc-brow cku-brow sc-ex"><span class="sc-name">Extras</span><span class="sc-how"><span>w ${s.ex.w}, nb ${s.ex.nb}, lb ${s.ex.lb}</span></span><span class="sc-runs"><b>${s.extras}</b></span><span class="sc-balls"></span></div>
      <div class="sc-total"><span><b>Total</b><small>${ov(s.legal)} ov · RR ${(s.legal ? s.runs * 6 / s.legal : 0).toFixed(2)}</small></span><b>${scoreTxt(s)}</b></div>
      ${yet.length ? `<p class="cku-small"><b>${stillToBat ? 'Yet to bat' : 'Did not bat'}:</b> ${yet.join(', ')}</p>` : ''}
      ${fow ? `<p class="cku-small"><b>Fall of wickets:</b> ${fow}</p>` : ''}
      <div class="sc-sect sc-wrow cku-wrow bowl"><span class="sc-name">${esc(bowlName)} bowling</span><span>O</span><span>M</span><span>R</span><span>W</span><span class="cku-x">Econ</span></div>
      ${bowl}`;
}
function modalHTML() {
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
      <span class="sc-ts">${has ? scoreTxt(s) : '<span class="dim">Yet to bat</span>'}${has ? `<small>(${ov(s.legal)}/${OVERS} ov)</small>` : ''}</span></div>`;
  };
  const live = st.phase === 'live' && st.cur === shown;
  const s = st.inn && st.inn[shown];
  let body = '';
  if (!s || (shown === 1 && st.cur === 0)) body = `<p class="uni-muted" style="padding:16px 2px">${team(sides[shown]).short} haven't batted yet.</p>`;
  else {
    body = inningsBody(s, g.inn[shown], team(sides[shown]).name, team(oppOf(g, sides[shown])).name, live, live ? countUpto(st, shown) : 0, live || st.phase === 'pre');
  }
  let status = st.phase === 'pre' ? `Starts ${dy(x.ko)}, ${tm(x.ko)}` : statusOf(g, st, x);
  if (st.phase === 'done' && g.so) status += ` (Super Over ${g.so[1]} v ${g.so[0]})`;
  const toss = `${team(g.toss).short} won the toss and ${g.toss === A ? 'batted' : 'bowled'}`;
  const tabs = sides.map((c, k) => `<button data-cact="inn" data-v="${k}" class="${k === shown ? 'on' : ''}" ${k === 1 && st.cur === 0 && st.phase !== 'done' ? 'disabled' : ''}>${team(c).short}</button>`).join('');
  return `<div class="sc-panel cku-panel" role="dialog" aria-modal="true" aria-label="Scorecard">
    <div class="sc-head">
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

function drawModal() {
  let wrap = document.getElementById('cku-modal');
  if (!V.open) { if (wrap) wrap.remove(); lastModal = ''; document.body.classList.remove('ck-modal-open'); return; }
  const html = modalHTML();
  if (!html) { V.open = null; return drawModal(); }
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'cku-modal';
    wrap.className = 'ck-modal';
    wrap.addEventListener('click', e => { if (e.target === wrap) { V.open = null; drawModal(); } });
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
function loadTests() { TS = null; try { const raw = store() && store().getItem(TKEY); if (raw) TS = JSON.parse(raw); } catch (e) { console.warn('Tests Universe load failed', e); } }
function saveTests() { try { if (store() && TS) store().setItem(TKEY, JSON.stringify(TS)); } catch (e) { console.warn('Tests Universe save failed', e); } saveKickoffs(); }
const nation = c => TD().TEST_TEAMS[c];
const flag = (c, s) => window.Cricket.ui.ttile(c, s);
const cycleName = n => `WTC ${String(n).padStart(2, '0')}`;
const ORDN = ['1st', '2nd', '3rd', '4th', '5th'];

function testInfo(c, x) {
  const g = c.games[x.id];
  const ds = testDayStart(c, x.day);
  const st = g && !g.slim ? testAt(g, ds, now()) : g ? { phase: 'done', result: g.result } : { phase: 'pre' };
  const home = g ? g.home : x.home, away = g ? g.away : x.away;
  return { g, st, ds, home, away, ko: ds(0), semi: !!x.semi };
}
// "445 & 120/2d"
function testScores(g, st, c) {
  if (!g || g.slim || !st.inn) return '';
  return st.inn.map((s, j) => (s && g.inn[j].team === c ? `${s.runs}${s.allOut ? '' : '/' + s.wkts}${g.inn[j].dec && s.done ? 'd' : ''}` : null)).filter(Boolean).join(' & ');
}
function testLead(g, st) {
  const k = st.cur;
  if (k < 0) return '';
  const tot = c => st.inn.reduce((acc, s, j) => acc + (s && g.inn[j].team === c ? s.runs : 0), 0);
  const bat = g.inn[k].team, other = bat === g.home ? g.away : g.home;
  const nm = c => nation(c).name;
  if (k === 3) { const need = tot(other) - tot(bat) + 1; return `${nm(bat)} need ${need} to win`; }
  const d = tot(bat) - tot(other);
  if (k === 0) return `${nm(bat)} ${st.inn[0].runs}/${st.inn[0].wkts}`;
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
  if (st.phase === 'stumps') return `${st.note}: ${lead}`;
  if (st.phase === 'break') return `${st.note} · Day ${st.day + 1}: ${lead}`;
  return `Day ${st.day + 1}: ${lead}`;
}
function testCardHTML(c, x) {
  const i = testInfo(c, x);
  const { g, st } = i;
  const live = st.phase === 'live' || st.phase === 'break' || (st.phase === 'stumps');
  const side = code => {
    if (!code) return `<div class="mc-team tbd">${flag(null, 28)}<span class="mc-name">TBC</span></div>`;
    const sc = testScores(g, st, code);
    const r = st.result;
    const batting = st.phase === 'live' && g && st.cur >= 0 && g.inn[st.cur].team === code;
    return `<div class="mc-team${r && r.winner === code ? ' won' : ''}${r && r.loser === code ? ' lost' : ''}${batting ? ' bat' : ''}">${flag(code, 28)}<span class="mc-name">${nation(code).name}</span>${sc ? `<span class="mc-score">${sc}</span>` : ''}</div>`;
  };
  const what = koLabel(c, x, true);
  const badge = st.phase === 'live' ? '<span class="cku-live">LIVE</span>' : st.phase === 'break' || st.phase === 'stumps' ? `<span class="cku-day">DAY ${st.day + 1}</span>` : '';
  const open = g && !g.slim ? ` data-cact="topen" data-id="${x.id}" role="button" tabindex="0"` : '';
  return `<div class="ck-card${open ? ' go' : ''}${st.phase === 'live' ? ' cku-on' : ''}"${open}>
    <div class="ck-meta">${badge}${what} · ${esc(x.venue)}</div>
    ${side(i.home)}${side(i.away)}
    <div class="ck-foot"><span class="ck-status${st.phase === 'done' ? '' : ' todo'}">${esc(testStatus(i))}</span>${open ? '<span class="ck-link">Scorecard ›</span>' : ''}</div>
  </div>`;
}

// "1st Test · The Ashes", "WTC Semi-final · 1st v 4th", "WTC Final · WTC 01".
function koLabel(c, x, html) {
  const b = t => (html ? `<b>${t}</b>` : t);
  const e = t => (html ? esc(t) : t);
  if (x.final) return `${b('WTC Final')} · ${cycleName(c.n)}`;
  if (x.semi) return `${b('WTC Semi-final')} · ${x.semi === 1 ? '1st v 4th' : '2nd v 3rd'}`;
  return `${b(`${ORDN[x.k] || (x.k + 1) + 'th'} Test`)}${x.series.trophy ? ' · ' + e(x.series.trophy) : ''}`;
}
function testsIntroHTML() {
  const first = testsFirstStart(now());
  return `<div class="uni-wrap cku">
    ${typeof window.uniSportTabsHTML === 'function' ? window.uniSportTabsHTML() : ''}
    <div class="cku-top"><div><div class="uni-eyebrow">Cricket Universe</div><h1 class="uni-title">Test cricket that plays itself</h1></div>${compSwitch()}</div>
    <p class="uni-copy">The nine World Test Championship nations each play six series, three at home and three away, of two to
      five Tests: the Ashes, the Border–Gavaskar and the rest. A whole Test is played in a day, 10am to 4pm (Brisbane):
      five Test days of 90 overs, an hour each, ball by ball. Some days lose overs to rain. 12 points a win, 4 a draw, ranked on
      percentage. The top four play semi-finals (1st v 4th, 2nd v 3rd) and the winners meet in the WTC Final. Then a new cycle.</p>
    <div class="uni-intro-sched"><div><span>Days</span>10:00 · 11:15 · 12:30 · 1:45 · 3:00, done by 4pm</div><div><span>Cycle</span>About 80 Tests over ten weeks, then semis and the Final</div></div>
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

function testsTodayHTML(c) {
  const t = now();
  const all = allTests(c).filter(x => !x.final || c.games[x.id] || true);
  const info = all.map(x => ({ x, i: testInfo(c, x) }));
  const on = info.filter(a => a.i.st.phase !== 'pre' && a.i.st.phase !== 'done');
  const next = info.filter(a => a.i.st.phase === 'pre').sort((a, b) => a.x.day - b.x.day).slice(0, 4);
  const done = info.filter(a => a.i.st.phase === 'done').sort((a, b) => b.x.day - a.x.day).slice(0, 4);
  // Semis and the Final: who's on track until they start.
  const card = a => {
    if (!(a.x.final || a.x.semi) || a.i.g) return testCardHTML(c, a.x);
    const [home, away] = knockoutSides(c, a.x, t);
    const venue = a.x.semi && home ? T_GROUNDS[home][hash(a.x.id) % T_GROUNDS[home].length] : a.x.venue;
    return testCardHTML(c, Object.assign({}, a.x, { home, away, venue }));
  };
  const block = (title, list) => list.length ? `<h3 class="cku-h">${title}</h3><div class="cku-games">${list.map(card).join('')}</div>` : '';
  return block('Now', on) + block('Coming up', next) + block('Results', done) || '<p class="uni-muted">Nothing on yet.</p>';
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
        <span class="cku-sflags">${flag(s.home, 26)}${flag(s.away, 26)}</span>
        <span class="cku-sname"><b>${nm(s.home)} v ${nm(s.away)}</b><small>${s.trophy ? esc(s.trophy) + ' · ' : ''}${n} Tests</small></span>
        <span class="cku-sstate${sc.live ? ' live' : ''}">${sc.live ? '<span class="cku-live">LIVE</span> ' : ''}${esc(state)}</span>
      </button>
      ${openS ? `<div class="cku-games">${s.tests.map((tt, k) => testCardHTML(c, { id: tt.id, day: tt.day, venue: tt.venue, home: s.home, away: s.away, series: s, k })).join('')}</div>` : ''}
    </div>` };
  });
  const live = rows.filter(r => r.sc.live || (r.sc.played && !r.over));
  const upcoming = rows.filter(r => !r.sc.live && !r.sc.played);
  const done = rows.filter(r => r.over).reverse();
  const sect = (h, list) => list.length ? `<h3 class="cku-h">${h}</h3>${list.map(r => r.html).join('')}` : '';
  return sect('In progress', live) + sect('Coming up', upcoming) + sect('Finished', done);
}
function testsTableHTML(c) {
  const rows = c.table || wtcTable(c, now());
  return `<div class="cku-table"><table>
    <thead><tr><th></th><th class="l">Team</th><th>M</th><th>W</th><th>L</th><th>D</th><th>Pts</th><th>PCT</th></tr></thead>
    <tbody>${rows.map((r, k) => `<tr class="${k === 3 ? 'cut' : ''}"><td>${k + 1}</td><td class="l"><span class="cku-tn">${flag(r.team, 24)} ${nation(r.team).name}</span></td>
      <td>${r.m}</td><td>${r.w}</td><td>${r.l}</td><td>${r.d}</td><td>${r.pts}</td><td class="b">${r.m ? r.pct.toFixed(1) : '–'}</td></tr>`).join('')}</tbody>
  </table><p class="uni-muted">Win 12, draw 4, tie 6. Ranked on the percentage of points played for. The top four play semi-finals (1st v 4th, 2nd v 3rd) at the higher seed's home from ${dy(cycleDay(c, c.semis ? c.semis[0].day : c.final.day))}; a drawn semi sends the higher seed through. The winners meet in the WTC Final at ${esc(c.final.venue)}, ${dy(cycleDay(c, c.final.day))}.</p></div>`;
}
function testsStatsHTML(c) {
  const st = testStats(c, now());
  const tabs = [['runs', 'Most runs'], ['wkts', 'Most wickets']].map(([k, l]) => `<button class="${V.tstat === k ? 'on' : ''}" data-cact="tstat" data-v="${k}">${l}</button>`).join('');
  const nm = x => `<span class="cku-tn">${flag(x.team, 22)} ${esc(x.p)}</span>`;
  let body;
  if (V.tstat === 'wkts') {
    const rows = st.bowl.filter(x => x.balls).sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 20);
    body = `<thead><tr><th></th><th class="l">Bowler</th><th>Wkts</th><th>Avg</th><th>Econ</th><th>5w</th><th>Best</th></tr></thead><tbody>${rows.map((x, k) =>
      `<tr><td>${k + 1}</td><td class="l">${nm(x)}</td><td class="b">${x.w}</td><td>${x.w ? (x.r / x.w).toFixed(1) : '–'}</td><td>${(x.r * 6 / x.balls).toFixed(2)}</td><td>${x.f5}</td><td>${x.best[0]}/${x.best[1]}</td></tr>`).join('')}</tbody>`;
  } else {
    const rows = st.bat.filter(x => x.inn).sort((a, b) => b.r - a.r).slice(0, 20);
    body = `<thead><tr><th></th><th class="l">Batter</th><th>Inn</th><th>Runs</th><th>HS</th><th>Avg</th><th>100s</th><th>50s</th></tr></thead><tbody>${rows.map((x, k) =>
      `<tr><td>${k + 1}</td><td class="l">${nm(x)}</td><td>${x.inn}</td><td class="b">${x.r}</td><td>${x.hs}${x.hsNo ? '*' : ''}</td><td>${x.inn - x.no ? (x.r / (x.inn - x.no)).toFixed(1) : '–'}</td><td>${x.f100}</td><td>${x.f50}</td></tr>`).join('')}</tbody>`;
  }
  return `<div class="cku-pills">${tabs}</div><div class="cku-table"><table>${body}</table>${st.bat.length ? '' : '<p class="uni-muted">Nothing yet: stats start with the first ball.</p>'}</div>`;
}
function testsHistoryHTML() {
  if (!TS.history.length) return '<p class="uni-muted">No cycle has finished yet.</p>';
  const nm = c => (c ? nation(c).name : '');
  const titles = {};
  TS.history.forEach(h => (h.champion ? [h.champion] : h.joint || []).forEach(c => (titles[c] = (titles[c] || 0) + 1)));
  return `<div class="cku-table"><table><thead><tr><th class="l">Cycle</th><th class="l">Champion</th><th class="l">Final</th><th class="l">Top of the table</th><th class="l">Most runs</th><th class="l">Most wickets</th></tr></thead>
    <tbody>${TS.history.slice().reverse().map(h => { const c = TS.cycles.find(x => x.n === h.n); const st = c && (c.stats || testStats(c, Infinity));
      const tb = st && st.bat.slice().sort((a, b) => b.r - a.r)[0], tw = st && st.bowl.slice().sort((a, b) => b.w - a.w)[0];
      return `<tr><td class="l">${cycleName(h.n)}</td><td class="l">${h.champion ? `<span class="cku-tn">${flag(h.champion, 22)} <b>${nm(h.champion)}</b></span>` : `Joint: ${h.joint.map(nm).join(' & ')}`}</td>
        <td class="l">${h.champion ? `beat ${nm(h.runnerUp)} ${esc(h.margin)}` : 'Drawn'}</td><td class="l">${nm(h.top)}</td><td class="l">${tb ? esc(tb.p) + ' ' + tb.r : ''}</td><td class="l">${tw ? esc(tw.p) + ' ' + tw.w : ''}</td></tr>`; }).join('')}</tbody></table></div>
    <h3 class="cku-h">WTC titles</h3><div class="cku-titles">${Object.entries(titles).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<span>${flag(c, 22)} ${nm(c)} <b>${n}</b></span>`).join('')}</div>`;
}
function testsScreenHTML() {
  const c = cycleOf(TS);
  const subs = [['today', 'Today'], ['series', 'Series'], ['table', 'Table'], ['stats', 'Stats'], ['history', 'History']].map(([k, l]) =>
    `<button class="${V.ttab === k ? 'on' : ''}" data-cact="ttab" data-v="${k}">${l}</button>`).join('');
  let body;
  if (V.ttab === 'series') body = testsSeriesHTML(c);
  else if (V.ttab === 'table') body = testsTableHTML(c);
  else if (V.ttab === 'stats') body = testsStatsHTML(c);
  else if (V.ttab === 'history') body = testsHistoryHTML();
  else body = testsTodayHTML(c);
  let banner = '';
  if (c.champion) {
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
    return `<div class="sc-team${bat ? ' now' : ''}">${flag(cd, 30)}<span class="sc-tn">${nm(cd)}</span><span class="sc-ts">${sc || '<span class="dim">Yet to bat</span>'}</span></div>`;
  };
  const innN = j => g.inn.slice(0, j + 1).filter(n => n.team === g.inn[j].team).length;
  // Only innings that have started: the rest would give the game away.
  const tabs = g.inn.map((inn, j) => started[j] ? `<button data-cact="inn" data-v="${j}" class="${j === shown ? 'on' : ''}">${inn.team} ${innN(j) === 1 ? '1st' : '2nd'}</button>` : '').join('');
  const s = st.inn && st.inn[shown];
  const live = st.phase === 'live' && st.cur === shown;
  let upto = 0;
  if (live) { const tt = testTimes(g, i.ds)[shown].t; const t = now(); while (upto < tt.length && tt[upto] <= t) upto++; }
  const inn = g.inn[shown];
  const body = s ? inningsBody(s, inn, nm(inn.team), nm(inn.team === g.home ? g.away : g.home), live, upto, st.phase !== 'done' && !s.done)
    + (inn.dec && s.done ? '<p class="cku-small"><b>Declared.</b></p>' : '')
    : '<p class="uni-muted" style="padding:16px 2px">Play hasn\'t started.</p>';
  const what = koLabel(c, x, false);
  const toss = `${nm(g.toss)} won the toss and ${g.toss === g.batFirst ? 'batted' : 'bowled'}${g.followOn && started[2] ? ` · ${nm(g.inn[2].team)} followed on` : ''}`;
  const rain = g.lost.map((l, d) => (l && (st.phase === 'done' || d < st.day || (d === st.day && st.phase === 'stumps')) ? `day ${d + 1}: ${l === 90 ? 'washed out' : l + ' overs lost'}` : null)).filter(Boolean);
  return `<div class="sc-panel cku-panel" role="dialog" aria-modal="true" aria-label="Scorecard">
    <div class="sc-head">
      <div class="sc-bar"><button class="sc-icon" data-cact="close" aria-label="Close">✕</button><span class="sc-label">${esc(what)} · ${esc(x.venue)}</span><span class="sc-icon"></span></div>
      ${line(g.home)}${line(g.away)}
      <div class="sc-status">${esc(testStatus(i))}<small class="cku-toss">${esc(toss)}${rain.length ? ' · Rain: ' + esc(rain.join(', ')) : ''}</small></div>
      <div class="sc-tabs">${tabs}</div>
    </div>
    <div class="sc-body">${body}</div>
  </div>`;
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
    const [h, a] = g ? [g.home, g.away] : x.f.final ? finalsTeams(season, x.id, t) : [x.f.home, x.f.away];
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
  const timesBtn = X.mode === 'test' ? '' : `<button type="button" class="uni-ctl${V.times ? ' uni-ctl-on' : ''}" data-cact="times">Kick-off times</button>`;
  return `<p class="cku-next">${esc(tests ? nextLineTests(t) : nextLineBBL(t))}</p>
    <div class="uni-controls cku-controls">
      ${al ? `<button type="button" class="uni-ctl${on ? ' uni-ctl-on' : ''}" data-cact="alerts" aria-pressed="${!!on}">Kick-off alerts: ${on ? 'On' : 'Off'}</button>` : ''}
      <button type="button" class="uni-ctl${X.pause ? ' uni-ctl-go' : ''}" data-cact="${X.pause ? 'resume' : 'pause'}">${X.pause ? `Resume ${what}` : `Pause ${what}`}</button>
      ${timesBtn}
      <button type="button" class="uni-ctl" data-cact="reset">Reset</button>
    </div>
    ${V.times && X.mode !== 'test' ? timesHTML(tests) : ''}`;
}
// "16:00" -> "4:00pm"
const hhmm12 = s => { const [h, m] = s.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`; };
function timesHTML(tests) {
  if (tests) {
    const cur = TS.start || T_START;
    return `<div class="cku-times">
      <div class="cku-times-row"><label>Play starts <input type="time" step="300" value="${cur}" data-time="0"></label></div>
      <p class="uni-muted">A Test runs six hours from here (now ${hhmm12(cur)} to ${hhmm12(addMins(cur, 360))}). The next Tests not yet under way move; any under way keep their times.</p>
      <div class="cku-times-row"><button type="button" class="uni-ctl uni-ctl-go" data-cact="times-save">Save</button><button type="button" class="uni-ctl" data-cact="times">Cancel</button></div>
    </div>`;
  }
  const [a, b] = slotsOf(U);
  return `<div class="cku-times">
    <div class="cku-times-row"><label>Early game <input type="time" step="300" value="${a}" data-time="0"></label><label>Late game <input type="time" step="300" value="${b}" data-time="1"></label></div>
    <p class="uni-muted">Two games a day; finals use the late game. A game takes about three hours. Games already under way keep their times, everything after moves.</p>
    <div class="cku-times-row"><button type="button" class="uni-ctl uni-ctl-go" data-cact="times-save">Save</button><button type="button" class="uni-ctl" data-cact="times">Cancel</button></div>
  </div>`;
}
const addMins = (s, m) => { const [h, mm] = s.split(':').map(Number); const t = (h * 60 + mm + m) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
function saveTimes() {
  const vals = [...document.querySelectorAll('.cku [data-time]')].map(i => i.value).filter(v => /^\d\d:\d\d$/.test(v));
  if (V.comp === 'tests') {
    if (!vals[0]) return;
    if (!setTestStart(TS, vals[0], now())) { alert('That time has already gone for the next Test. Pick a later one.'); return; }
    saveTests();
  } else {
    if (vals.length < 2) return;
    setBBLTimes(U, vals, now());
    save();
  }
  V.times = false;
}

// The alerts list (lp_kickoffs_cricket): first ball and the result of every
// BBL game and Test in the next while, worked out ahead from the same seeds.
const KO_KEY = 'lp_kickoffs_cricket';
const simAhead = new Map();
let lastKo = '';
function kickoffItems() {
  const t = now(), items = [];
  if (U && !U.pause) {
    const season = seasonOf(U);
    allGames(season).forEach(x => {
      if (x.ko > t + 14 * DAY || x.ko + GAME_MINS * MIN < t) return;
      const [h, a] = season.games[x.id] ? [season.games[x.id].home, season.games[x.id].away] : x.f.final ? finalsTeams(season, x.id, Infinity) : [x.f.home, x.f.away];
      if (!h || !a) return;
      const key = `${U.seed}|${season.n}|${x.id}|${h}|${a}`;
      const g = season.games[x.id] || simAhead.get(key) || simAhead.set(key, simGame(U, season, x.id, h, a)).get(key);
      const tag = `cricket-bbl-${season.n}-${x.id}-${x.ko}`;
      const what = x.f.final ? x.f.final.name : `Round ${x.f.r + 1}`;
      const title = `${team(h).short} v ${team(a).short}`;
      items.push({ t: x.ko, title, body: `First ball · ${label(season.n)} ${what} · ${VENUES[h]}`, tag });
      const st = gameAt(g, x.ko, Infinity);
      items.push({ t: gameClock(g, x.ko).end + 30000, title, body: `${team(st.result.winner).name} won ${st.result.margin} · ${what}`, tag });
    });
  }
  if (TS && !TS.pause) {
    const c = cycleOf(TS);
    allTests(c).forEach(x => {
      const ds = testDayStart(c, x.day);
      if (ds(0) > t + 7 * DAY || ds(5) < t) return;
      let g = c.games[x.id];
      if (!g) {
        if (x.semi || x.final) return;     // who plays isn't settled yet
        const key = `${TS.seed}|${c.n}|${x.id}`;
        g = simAhead.get(key) || simAhead.set(key, simTest(TS.players, key, x.home, x.away)).get(key);
      }
      if (g.slim) return;
      const tag = `cricket-test-${c.n}-${x.id}-${ds(0)}`;
      const title = `${nation(g.home).name} v ${nation(g.away).name}`;
      const what = koLabel(c, x, false);
      items.push({ t: ds(0), title, body: `First ball · ${what} · ${x.venue}`, tag });
      const r = g.result;
      items.push({ t: testEnd(g, ds) + 30000, title, body: `${r.winner ? `${nation(r.winner).name} won ${r.margin}` : r.margin} · ${what}`, tag });
    });
  }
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
.cku .ck-card { background:var(--ck-card); border:1px solid var(--ck-line); border-radius:12px; padding:10px 14px; }
.cku .ck-card.go { cursor:pointer; }
.cku .ck-card.go:hover { border-color:#3a4270; }
.cku .ck-card.cku-on { border-color:#2f6b4f; box-shadow:0 0 0 1px #2f6b4f inset; }
.cku .ck-meta { font-size:12px; color:var(--ck-dim); margin-bottom:6px; display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.cku .ck-meta b { color:#dcdcf0; }
.cku .ck-foot { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:6px; font-size:12px; }
.cku .ck-status { color:#bfe8d2; font-weight:700; }
.cku .ck-status.todo { color:var(--ck-dim); }
.cku .ck-link { color:#a98cf0; font-weight:700; }
.cku .mc-team.bat .mc-name::after { content:' •'; color:#3fbf7f; }
.cku-live { background:#d9363e; color:#fff; font-weight:800; font-size:10px; border-radius:4px; padding:2px 6px; letter-spacing:.06em; }
.cku-games { display:grid; grid-template-columns:repeat(auto-fill, minmax(300px, 1fr)); gap:12px; }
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
.cku-h { font-size:14px; margin:18px 0 8px; }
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
.cku-day { background:#2a3466; color:#dcdcf0; font-weight:800; font-size:10px; border-radius:4px; padding:2px 6px; letter-spacing:.06em; }
.cku-series { border:1px solid var(--ck-line); border-radius:12px; margin-bottom:8px; background:var(--ck-card); }
.cku-series.open { padding-bottom:10px; }
.cku-series .cku-games { padding:0 10px; }
.cku-sline { display:flex; align-items:center; gap:12px; width:100%; background:none; border:0; color:#fff; font-family:inherit; padding:10px 14px; cursor:pointer; text-align:left; }
.cku-sflags { display:flex; gap:4px; }
.cku-sname { flex:1; min-width:0; display:flex; flex-direction:column; }
.cku-sname b { font-size:15px; }
.cku-sname small { color:var(--ck-dim); font-size:12px; }
.cku-sstate { font-size:13px; font-weight:700; color:#bfe8d2; text-align:right; }
@media (max-width: 600px) { .cku-sline { flex-wrap:wrap; } .cku-sstate { width:100%; text-align:left; padding-left:64px; } }
.cku-panel .sc-status small.cku-toss { display:block; color:var(--ck-dim); font-weight:400; font-size:11px; margin-top:2px; }
.cku-brow { grid-template-columns:minmax(150px,1.3fr) 1.7fr 48px 40px 36px 36px 52px; }
.cku-panel .sc-sect .sc-name { overflow:visible; }
.cku-wrow { grid-template-columns:1fr 44px 36px 44px 36px 52px; }
.cku-brow .sc-runs, .cku-brow .sc-balls { justify-content:center; }
.cku-brow .sc-runs b { font-size:16px; }
.cku-brow .sc-balls, .cku-x { color:#b8b8d4; text-align:center; font-size:14px; font-variant-numeric:tabular-nums; }
.cku-wrow > span:not(.sc-name) { text-align:center; font-variant-numeric:tabular-nums; }
.cku-brow.crease .sc-name, .cku-wrow.crease .sc-name { color:#bfe8d2; }
.cku-strike { color:#3fbf7f; font-style:normal; font-size:9px; vertical-align:middle; }
.cku-small { font-size:12px; color:var(--ck-dim); line-height:1.5; margin:6px 2px; }
.cku-small b { color:#dcdcf0; }
.cku-over { display:flex; align-items:center; gap:6px; margin:10px 0 2px; font-size:12px; color:var(--ck-dim); flex-wrap:wrap; }
.cku-over span { margin-right:4px; font-weight:700; }
.cku-over i { font-style:normal; min-width:26px; height:26px; padding:0 4px; border-radius:13px; background:#232c55; color:#fff; display:inline-flex; align-items:center; justify-content:center; font-weight:700; font-size:12px; }
.cku-over i.b { background:#2f6b4f; }
.cku-over i.w { background:#b3323a; }
@media (max-width: 600px) {
  .cku-games { grid-template-columns:1fr; }
  .cku-brow { grid-template-columns:1fr 44px 36px; grid-template-areas:"name runs balls" "how runs balls"; row-gap:0; }
  .cku-brow .cku-x, .cku-wrow .cku-x { display:none; }
  .cku-wrow { grid-template-columns:1fr 40px 32px 40px 32px; }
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
  const inside = e.target.closest('.cku, #cku-modal');
  if (!inside) return;
  const sport = e.target.closest('[data-act="sport"]');
  if (sport && inside.classList.contains('cku')) { if (typeof window.uniSwitchSport === 'function') window.uniSwitchSport(sport.dataset.sportKey); return; }
  const b = e.target.closest('[data-cact]');
  if (!b || b.disabled) return;
  const v = b.dataset.v;
  switch (b.dataset.cact) {
    case 'comp': V.comp = v; V.open = null; V.times = false; break;
    case 'alerts': { const al = alertsApi(); if (al) { al.toggle(); return; } break; }
    case 'pause': if (V.comp === 'tests') { pauseTests(TS, now()); saveTests(); } else { pauseBBL(U, now()); save(); } break;
    case 'resume': if (V.comp === 'tests') { resumeTests(TS, now()); saveTests(); } else { resumeBBL(U, now()); save(); } break;
    case 'times': V.times = !V.times; break;
    case 'times-save': saveTimes(); break;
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
    case 'start-test': start('test'); break;
    case 'tab': V.tab = v; break;
    case 'page': V.page = +v; V.manual = true; break;
    case 'stat': V.stat = v; break;
    case 'open': V.open = b.dataset.id; V.oInn = null; break;
    case 'close': V.open = null; break;
    case 'inn': V.oInn = +v; break;
    case 'delete':
      if (!confirm('Delete the Cricket Universe? Every season so far goes with it.')) return;
      U = null; V.open = null;
      try { store() && store().removeItem(KEY); } catch (err) {}
      break;
  }
  api.render();
}
function onKey(e) {
  if (e.key === 'Escape' && V.open) { V.open = null; drawModal(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.cku [data-cact="open"], .cku [data-cact="topen"]')) { e.preventDefault(); e.target.click(); }
}
let bound = false;
function bind() {
  if (bound) return;
  bound = true;
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  document.addEventListener('change', onTRate);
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
    if (html !== lastHTML || !root.querySelector('.cku')) { root.innerHTML = html; lastHTML = html; }
    if (tests ? TS : U) drawModal(); else if (V.open) { V.open = null; drawModal(); }
  },
  // Re-read storage: when the Universe screen opens, or cloud data arrives.
  reload() { load(); lastHTML = ''; },
  // Leaving the Cricket tab: take the scorecard down.
  hide() { V.open = null; if (document.getElementById('cku-modal')) drawModal(); lastHTML = ''; },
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
  _debug: { get u() { return U; }, get ts() { return TS; }, set offset(v) { offset = v; }, get offset() { return offset; }, engine, V },
};
window.CricketUniverse = api;

})();
