// recap.js: the morning recap. What happened in every Universe league in the
// 24 hours to 5am (Brisbane), written as a script to listen to and read out
// by the device's own voice. No server and no paid voice: the script is worked
// out when it's opened, from results the Universes have already decided.
//
// The top half is pure (also loads in Node, for testing): games in, script
// out. Every number comes from the score or from the same timeline the match
// centre shows, never from a rebuilt one. The bottom half is the player.
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./sim.js') : root.LadderSim, node ? require('./universe.js') : root.LadderUniverse);
  if (node) module.exports = api; else root.MorningRecap = api;
}(typeof self !== 'undefined' ? self : this, function (LS, U) {
'use strict';

const DAY = 86400000, HOUR = 3600000;
const READY_HOUR = 5;
const TZ = 'Australia/Brisbane';

// The latest 5am that has gone.
function readyAt(now) {
  const t = U.brisbaneMidnight(now) + READY_HOUR * HOUR;
  return t <= now ? t : t - DAY;
}

// ============================================================
// WORDS
// ============================================================
const AFL_NAMES = { 'Brisbane Lions': 'the Brisbane Lions', 'Geelong Cats': 'Geelong', 'Gold Coast Suns': 'Gold Coast',
  'GWS Giants': 'the Giants', 'West Coast Eagles': 'West Coast', 'Western Bulldogs': 'the Western Bulldogs' };
const OTHER_NAMES = { 'Wests Tigers': 'the Tigers', 'Philadelphia 76ers': 'the Sixers', 'Portland Trail Blazers': 'the Trail Blazers',
  'Moana Pasifika': 'Moana Pasifika', 'Fijian Drua': 'the Drua', 'Melbourne Rebels': 'the Rebels', 'Western Force': 'the Force',
  'West Indies': 'the West Indies' };
// A club as you'd say it: "Collingwood", "the Storm", "the Nuggets".
function say(sport, team) {
  if (sport === 'afl') return AFL_NAMES[team] || team;
  if (OTHER_NAMES[team]) return OTHER_NAMES[team];
  if (sport === 'nba') return 'the ' + team.split(' ').slice(-1)[0];
  if (sport === 'tests') return team;
  return 'the ' + team;
}
const the = n => (/^(Norsk|Super|Test)/.test(n) ? n : 'the ' + n);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const bare = s => s.replace(/^the /, '');
const poss = s => s + (/s$/.test(s) ? '’' : '’s');
const list = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const num = n => WORDS[n] || String(n);
const plural = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const fmtTime = new Intl.DateTimeFormat('en-AU', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const fmtDay = new Intl.DateTimeFormat('en-AU', { timeZone: TZ, weekday: 'long' });
const clock = ms => fmtTime.format(ms).replace(/\s/g, '').toLowerCase().replace(':00', '');
// Picks a wording, and doesn't use the same one twice in a script while there
// are others left.
function picker(seed) {
  const rng = LS.makeRng(LS.hashKey(seed)), used = new Set();
  return (tag, lines) => {
    const free = lines.map((_, i) => i).filter(i => !used.has(tag + i));
    const from = free.length ? free : lines.map((_, i) => i);
    const i = from[Math.floor(rng() * from.length)];
    used.add(tag + i);
    return lines[i];
  };
}

// ============================================================
// WHAT HAPPENED: the football codes and the NBA
// ============================================================
// How a finished game went, from the timeline the match centre shows.
function gameFacts(sport, g, sc, tl) {
  const th = LS.SIM_CONFIG.headlines[sport];
  const homeWon = sc.home > sc.away;
  const [w, l, ws, ls] = homeWon ? [g.home, g.away, sc.home, sc.away] : [g.away, g.home, sc.away, sc.home];
  const x = { w, l, ws, ls, m: ws - ls, draw: ws === ls, down: 0, late: false };
  let side = 0, took = 0;
  tl.steps.forEach(s => {
    const d = homeWon ? s.home - s.away : s.away - s.home;
    if (-d > x.down) x.down = -d;
    const now = Math.sign(d);
    if (now && now !== side) { if (now > 0 && side) took = s.t; side = now; }
  });
  const last = tl.periods[tl.periods.length - 1];
  x.golden = last.label === 'GP';
  x.ot = sport === 'nba' ? Math.max(0, tl.periods.length - 4) : 0;
  x.comeback = !x.draw && x.down >= th.matchCentre.comeback;
  x.close = x.m <= th.close;
  x.nail = x.m <= th.thriller;
  x.late = !x.draw && x.close && !x.golden && !x.ot && took >= (sport === 'afl' || sport === 'nba' ? last.start : 0.8);
  x.smash = x.m >= th.matchCentre.smashing;
  x.weight = x.draw ? 86 : Math.max(30,
    x.golden || x.ot ? 92 : 0,
    x.comeback ? 74 + Math.min(40, 16 * x.down / th.matchCentre.comeback) : 0,
    x.late ? 84 : 0, x.nail ? 82 : 0, x.close ? 60 : 0,
    x.smash ? 58 + Math.min(30, 10 * x.m / th.matchCentre.smashing) : 0);
  return x;
}

// Everything a league did between two moments.
function leagueDay(sport, u, from, to) {
  const now = U.clockOf(u, to);
  const scfg0 = u.config[sport], maxMs = U.UNIVERSE_CONFIG[sport].maxGameMins * 60000;
  const out = { sport, u, games: [], season: null, rounds: [], set: [] };
  const near = t => t <= now && t + maxMs > from;
  u.seasons.forEach(season => {
    const took = (g, sc, tl, extra) => {
      const end = tl ? g.kickoff + U.realDurationMs(tl, scfg0) : Infinity;
      if (end <= from || end > now) return;
      out.season = season;
      out.games.push(Object.assign(gameFacts(sport, g, sc, tl), extra, { end, kickoff: g.kickoff, season }));
    };
    season.rounds.forEach((round, r) => {
      round.forEach((g, i) => {
        const sc = season.scores[LS.scoreKey(r, i)];
        if (sc && near(g.kickoff)) took(g, sc, U.timelineFor(u, season, r, i), { round: r, gi: i });
      });
      if (round.some(g => near(g.kickoff)) && round.every((g, i) => season.scores[LS.scoreKey(r, i)])) {
        const end = U.roundEndMs(u, season, r);
        if (end > from && end <= now) out.rounds.push(r);
      }
    });
    Object.keys(season.finals).forEach(id => {
      const f = season.finals[id];
      if (f.score && near(f.kickoff)) took(f, f.score, U.finalTimeline(u, season, id), { final: id, stage: f.stage });
    });
  });
  const season = out.season;
  if (!season) return out;
  out.games = out.games.filter(g => g.season === season).sort((a, b) => a.kickoff - b.kickoff);

  // Runs of results and places on the ladder, as they stood.
  out.games.forEach(g => {
    if (g.final) return;
    const run = team => {
      let n = 0, res = null;
      for (let r = g.round; r >= 0; r--) {
        const i = season.rounds[r].findIndex(y => y.home === team || y.away === team);
        if (i < 0) continue;
        const s = season.scores[LS.scoreKey(r, i)];
        if (!s) break;
        const d = season.rounds[r][i].home === team ? s.home - s.away : s.away - s.home;
        const now2 = Math.sign(d);
        if (res === null) res = now2; else if (res !== now2) break;
        n++;
      }
      return n;
    };
    if (!g.draw) { g.wRun = run(g.w); g.lRun = run(g.l); }
    // (Not the NBA: its ladders are by conference, so places don't compare.)
    if (g.round >= 5 && !g.draw && sport !== 'nba') {
      const lad = U.ladderAt(u, season, g.kickoff).map(x => x.team);
      g.wPos = lad.indexOf(g.w) + 1; g.lPos = lad.indexOf(g.l) + 1;
      if (g.wPos - g.lPos >= Math.ceil(lad.length / 2)) { g.upset = true; g.weight = Math.max(g.weight, 80) + 4; }
    }
  });
  out.games.forEach(g => { if (g.final) g.weight += g.final === 'GF' ? 300 : g.final === '3RD' ? 20 : 100; });
  // Finals that found their sides since the last recap.
  const atEnd = matchupsAt(u, season, now), atStart = matchupsAt(u, season, from);
  const played = new Set(Object.keys(season.finals).filter(id => finalEnd(u, season, id) <= now));
  out.set = atEnd.filter(x => !played.has(x.id) && !atStart.some(y => y.id === x.id));
  out.now = now;
  return out;
}
function finalEnd(u, season, id) {
  const f = season.finals[id];
  if (!f || !f.score) return Infinity;
  return f.kickoff + U.realDurationMs(U.finalTimeline(u, season, id), u.config[u.sport]);
}
// Every final whose two sides are known at a moment: [{ id, stage, home, away }].
function matchupsAt(u, season, ms) {
  const last = season.rounds.length - 1;
  if (!season.finalLadder || !season.rounds[last].every((g, i) => season.scores[LS.scoreKey(last, i)])) return [];
  if (ms < season.rounds[last][0].kickoff || ms < U.roundEndMs(u, season, last)) return [];
  const results = {};
  Object.keys(season.finals).forEach(id => {
    if (finalEnd(u, season, id) > ms) return;
    const f = season.finals[id];
    results[id] = f.score.home > f.score.away ? { winner: f.home, loser: f.away } : { winner: f.away, loser: f.home };
  });
  const out = [];
  U.finalsOf(u, season).forEach((st, si) => st.games.forEach(([id, time]) => {
    const m = U.finalMatchupFor(U.leagueOf(u, season), id, season.finalLadder, results);
    if (m && m.home && m.away) out.push({ id, stage: st.stage, home: m.home, away: m.away,
      kickoff: season.finals[id] ? season.finals[id].kickoff : U.finalKickoff(u, season, si, time) });
  }));
  return out;
}

// ============================================================
// THE SCRIPT: the football codes and the NBA
// ============================================================
const STAGE_WORDS = { WC: 'wildcard games', W1: 'first week of finals', SF: 'semi finals', PF: 'preliminary finals', GF: 'grand final',
  QF: 'quarter finals', FD: 'grand final', PI: 'play-in games', PI2: 'last-chance play-in games', R1: 'first round of the playoffs',
  R2: 'conference semi finals', CF: 'conference finals', NF: 'NBA Finals', QL: 'qualifying finals' };

// What a final meant, once it's won: a sentence, or ''.
function stakes(sport, g, W, L) {
  const id = g.final, out = `That ends ${poss(L)} season.`;
  if (id === 'GF' || id === '3RD') return '';
  if (sport === 'nba') {
    const conf = id[0] === 'E' ? 'East' : 'West', k = id.slice(1);
    if (k === 'PI1') return `That puts ${W} into the playoffs, while ${L} get one more chance.`;
    if (k === 'PI3') return `That gives ${W} the last playoff spot in the ${conf}.`;
    if (k === 'CF') return `That makes ${W} ${conf} champions, and puts them in the NBA Finals.`;
    return out;
  }
  if (sport === 'rugby') return id[0] === 'Q' ? out : `That puts ${W} into the grand final.`;
  if (sport === 'super') return `That puts ${W} into the ${id[0] === 'Q' ? 'semis' : 'grand final'}.`;
  if (id === 'QF1' || id === 'QF2') return `That earns ${W} a week off and a preliminary final, while ${L} get a second chance.`;
  if (id[0] === 'P') return `That puts ${W} into the grand final.`;
  return out;
}

// One game, as a sentence or two.
function gameLine(sport, g, pick) {
  const W = say(sport, g.w), L = say(sport, g.l), s = `${g.ws} to ${g.ls}`;
  let t;
  if (g.draw) t = `${W} and ${L} couldn’t be split. They finished ${g.ws} all.`;
  else if (g.final === 'GF') t = sport === 'nba' ? `${W} are the NBA champions! They beat ${L} ${s} in the Finals.`
    : `${W} are the season ${num(g.season.n)} ${sport === 'super' ? 'champions' : 'premiers'}! They beat ${L} ${s} in the grand final.`;
  else if (g.final === '3RD') t = `${W} beat ${L} ${s} to finish third.`;
  else if (g.golden) t = pick('gp', g.comeback
    ? [`${W} were down by ${g.down} against ${L}, but won it in golden point, ${s}.`, `${W} came from ${g.down} behind to beat ${L} in golden point, ${s}.`]
    : [`${W} needed golden point, but they got there, ${s} over ${L}.`, `It went to golden point between ${W} and ${L}, and ${W} won it ${s}.`]);
  else if (g.ot) {
    const o = g.ot === 1 ? 'overtime' : g.ot === 2 ? 'double overtime' : g.ot === 3 ? 'triple overtime' : `${num(g.ot)} overtimes`;
    t = pick('ot', [`${W} needed ${o} to get past ${L}, ${s}.`, `It took ${o}, but ${W} beat ${L} ${s}.`]);
  }
  else if (g.comeback) t = pick('cb', [`${W} did it the hard way, coming from ${g.down} down to beat ${L} ${s}.`,
    `${L} led ${W} by ${g.down}, and still lost, ${s}.`, `${W} trailed ${L} by ${g.down}, then turned it around to win ${s}.`,
    `${W} came from ${g.down} behind to beat ${L} ${s}.`]);
  else if (g.late) t = pick('late', [`${W} left it late to beat ${L}, ${s}.`, `${W} pinched it late from ${L}, ${s}.`, `${L} were in front late, but ${W} got them in the end, ${s}.`]);
  else if (g.nail) t = pick('nail', [`There was ${g.m === 1 ? 'just one point' : `only ${num(g.m)}`} in it as ${W} beat ${L} ${s}.`,
    `${W} just got the better of ${L}, ${s}.`, `${W} got home by ${g.m === 1 ? 'a single point' : num(g.m)} against ${L}, ${s}.`]);
  else if (g.smash) t = pick('smash', [`${W} smashed ${L} by ${g.m}, ${s}.`, `${W} thumped ${L} ${s}.`, `It was a rough one for ${L}, beaten by ${g.m} by ${W}.`, `${W} were far too good for ${L}, winning ${s}.`]);
  else if (g.close) t = pick('close', [`${W} held on against ${L}, ${s}.`, `${W} edged ${L} ${s}.`, `${W} won a tight one with ${L}, ${s}.`]);
  else t = pick('win', [`${W} beat ${L} ${s}.`, `${W} got the job done against ${L}, ${s}.`, `${W} were too good for ${L}, ${s}.`, `${W} took care of ${L}, ${s}.`, `${W} had ${L} covered, ${s}.`, `It finished ${s} for ${W} over ${L}.`]);
  const out = [cap(t)];
  if (g.final && !g.draw) { const x = stakes(sport, g, W, L); if (x) out.push(x); }
  if (g.upset) out.push(`That’s ${ord(g.wPos)} beating ${ord(g.lPos)}.`);
  return out;
}

// The attention-grabber, if the day's biggest story earns one: it replaces
// that game's own line.
function hook(sport, g, pick, dayNo) {
  const W = say(sport, g.w), L = say(sport, g.l), s = `${g.ws} to ${g.ls}`;
  const tail = g.final && g.final !== 'GF' && g.final !== '3RD' ? [stakes(sport, g, W, L)] : g.upset ? [`That’s ${ord(g.wPos)} beating ${ord(g.lPos)}.`] : [];
  if (g.final === 'GF') return ['We have a champion.'].concat(gameLine(sport, g, pick));
  if (g.draw || g.weight < 75) return null;
  if (g.golden) return [`Golden point! ${cap(W)} beat ${L} ${s}${g.comeback ? `, after being ${g.down} down` : ''}.`].concat(tail);
  if (g.ot) return [`Forty-eight minutes wasn’t enough for ${W} and ${L}.`].concat(gameLine(sport, g, pick));
  // The commonest opener, so it changes with the day rather than by luck.
  if (g.comeback) return [
    [`If you’re a ${bare(L)} fan, maybe turn this one down.`, `They were ${g.down} points up on ${W}, and they lost by ${num(g.m)}.`],
    [`Never leave early.`, `${cap(W)} were ${g.down} points down against ${L}, and they won by ${num(g.m)}.`],
    [`How’s this for a turnaround?`, `${cap(L)} led ${W} by ${g.down}, and ${W} won it ${s}.`],
    [`We have to start with ${W}.`, `They trailed ${L} by ${g.down}, and came back to win ${s}.`],
    [`No lead is safe.`, `${cap(L)} had ${g.down} points on ${W}, and lost by ${num(g.m)}.`],
  ][dayNo % 5].concat(tail);
  if (g.upset) return [`We’ll start with a boilover.`].concat(gameLine(sport, g, pick));
  if (g.late || g.nail) return [pick('hook', [`If you like them close, you picked the right day.`, `Hope you’ve got your breath back.`])].concat(gameLine(sport, g, pick));
  if (g.smash) return [`Spare a thought for ${bare(L) === L ? L : `${bare(L)} fans`} this morning.`, `${cap(W)} beat them by ${g.m}, ${s}.`].concat(tail);
  return null;
}

// The races, in words (see LadderUniverse.raceNews).
function raceLine(sport, n, u) {
  const names = n.teams.map(t => say(sport, t));
  const m = n.text.match(/^(\d+) clubs, (\d+) spots?: the race for (.*) with (.*) to go$/);
  // Every spot still open: "the last three spots in the top three" is a mouthful.
  if (m && m[3].indexOf('the top ' + num(+m[2])) === 0) return `${cap(num(+m[1]))} clubs are fighting for ${m[3]}, with ${m[4].replace(/^\d+/, d => num(+d))} to go.`;
  if (m) return `${cap(num(+m[1]))} clubs are chasing ${+m[2] === 1 ? 'one last spot' : `the last ${num(+m[2])} spots`} in ${m[3].replace(/\d+/, d => num(+d))}, with ${m[4].replace(/^\d+/, d => num(+d))} to go.`;
  const fin = sport === 'nba' ? 'playoffs' : 'finals';
  if (n.kind === 'finalsOut') return `It’s season over for ${list(names)}, who can’t make the ${fin}.`;
  if (n.kind === 'mpRace' && names.length === 2) return `The race for ${sport === 'nba' ? 'the best record' : 'the minor premiership'} is down to two: ${list(names)}.`;
  if (n.kind === 'finalsIn' && sport === 'nba') return `${cap(list(names))} have locked in at least a play-in spot.`;
  let t = n.text.replace('Three left in', 'Three clubs are left in');
  n.teams.forEach((x, i) => { t = t.split(x).join(names[i]); });
  t = t.replace(' clinch ', ' have clinched ').replace(' lock in ', ' have locked in ').replace(' claim ', ' have claimed ');
  return cap(t.replace(/\b(\d+)\b/g, d => num(+d))) + '.';
}

// A league's section: { sport, name, weight, lines, hook, order }.
function leagueSection(day, name, pick, lead, busy) {
  const { sport, u, season } = day;
  const finals = day.games.filter(g => g.final), games = day.games.filter(g => !g.final);
  const lines = [];
  const skip = lead && lead.game;
  const add = a => a.forEach(x => lines.push(x));
  // Finals: every result.
  const gone = [];
  const fin = finals.filter(g => g !== skip).sort((a, b) => (a.final === 'GF' ? -1 : b.final === 'GF' ? 1 : a.kickoff - b.kickoff));
  const ends = g => /^That ends/.test(stakes(sport, g, say(sport, g.w), say(sport, g.l)));
  const many = fin.filter(ends).length > 1;      // told together, not game by game
  fin.forEach(g => {
    const a = gameLine(sport, g, pick);
    if (many && ends(g)) { gone.push(say(sport, g.l)); a.splice(1, 1); }
    add(a);
  });
  if (gone.length) lines.push(`So it’s season over for ${list(gone)}.`);
  // The rest: the best few, then the other winners together.
  const best = games.filter(g => g !== skip).sort((a, b) => b.weight - a.weight || b.m - a.m);
  const full = Math.max(0, (sport === 'rugby' ? 2 : sport === 'nba' || (busy && !lead) ? 3 : 4) - (skip ? 1 : 0));
  const told = best.slice(0, full), rest = best.slice(full);
  let runs = 0;
  told.forEach(g => {
    add(gameLine(sport, g, pick));
    if (runs || g.draw) return;
    if (g.wRun >= 4) { runs++; lines.push(`That’s ${num(g.wRun)} wins in a row for ${say(sport, g.w)}.`); }
    else if (g.lRun >= 5) { runs++; lines.push(`That’s ${num(g.lRun)} straight losses for ${say(sport, g.l)}.`); }
  });
  if (rest.length) {
    const won = rest.filter(g => !g.draw);
    if (won.length && won.length <= 4) lines.push(`There ${won.length === 1 ? 'was also a win' : 'were also wins'} for ${list(won.map(g => `${say(sport, g.w)} over ${say(sport, g.l)}`))}.`);
    else if (won.length) lines.push(`${cap(list(won.slice(0, 5).map(g => say(sport, g.w))))} ${won.length > 5 ? 'were among the other winners' : 'all won too'}.`);
    rest.filter(g => g.draw).forEach(g => add(gameLine(sport, g, pick)));
  }
  // What it did to the races, once a round is over; else a new leader.
  const r = day.rounds.length ? day.rounds[day.rounds.length - 1] : null;
  if (games.length) {
    const top = ms => U.ladderAt(u, season, ms)[0].team;
    const lastR = Math.max(...games.map(g => g.round));
    const was = top(Math.min(...games.map(g => g.kickoff))), is = top(day.now);
    const news = r == null ? [] : U.raceNews(u, season, r).filter(n => n.weight >= 70 && n.teams.length <= 12);
    // The NBA's two conferences tell the same news separately: once is enough.
    for (let i = 0; i < news.length; i++) for (let j = news.length - 1; j > i; j--) {
      if (news[i].kind === 'finalsIn' && news[j].kind === 'finalsIn') { news[i] = Object.assign({}, news[i], { teams: news[i].teams.concat(news[j].teams) }); news.splice(j, 1); }
    }
    news.splice(2);
    const mp = news.some(n => n.kind === 'mpClinch');
    if (lastR >= 2 && was !== is && !mp) lines.push(`${cap(say(sport, is))} ${sport === 'nba' ? 'now have the best record in the league' : 'have gone to the top of the ladder'}.`);
    else if (r != null && r >= 1 && !news.length) lines.push(`${cap(say(sport, is))} lead the way after round ${num(r + 1)}.`);
    news.forEach(n => lines.push(raceLine(sport, n, u)));
  }
  // Finals with both sides found.
  const stages = [...new Set(day.set.map(x => x.stage))];
  stages.forEach(st => {
    let set = day.set.filter(x => x.stage === st && x.id !== '3RD');
    if (!set.length) return;
    const word = STAGE_WORDS[st] || 'finals', v = x => `${say(sport, x.home)} against ${say(sport, x.away)}`;
    const all = U.finalsOf(u, season).find(x => x.stage === st).games.filter(x => x[0] !== '3RD').length;
    if (set.length === 1 && all === 1) { lines.push(st === 'NF' ? `So that’s your NBA Finals: ${v(set[0])}.` : `So the ${word} is set: ${v(set[0])}.`); return; }
    const more = set.length > 4;
    if (more) {
      const lad = season.finalLadder, topOf = x => Math.min(lad.indexOf(x.home), lad.indexOf(x.away));
      set = set.slice().sort((a, b) => topOf(a) - topOf(b)).slice(0, 2);
    }
    const plu = /s$/.test(word);
    lines.push(set.length === 1 ? `In the ${word}, it’ll be ${v(set[0])}.`
      : `${more ? `The ${word} ${plu ? 'are' : 'is'} set, including` : `In the ${word}, it’s`} ${list(set.map(v))}.`);
  });
  const weight = Math.max(0, ...day.games.map(g => g.weight)) + (day.set.length ? 40 : 0);
  return { sport, name, weight, lines };
}

// ============================================================
// THE SCRIPT: cricket (facts from cricket-universe.js's recapFacts)
// ============================================================
const wr = b => `${b.w} for ${b.r}`;
function batLine(b, balls) {
  const how = `${balls ? ` from ${b.b} balls` : ''}${b.team ? ` for ${b.team}` : ''}`;
  return b.no ? `${b.p} finished ${b.r} not out${how}` : `${b.p} made ${b.r}${how}`;
}
function bblLine(g, pick) {
  const W = 'the ' + g.w, L = 'the ' + g.l, out = [];
  const at = g.final && !g.champs ? ` in the ${g.final}` : '';
  if (g.champs) out.push(`${cap(W)} are the Big Bash champions! They beat ${L} ${g.margin} in the final.`);
  else if (g.tie) out.push(`It went to a Super Over${at}, and ${W} beat ${L}.`);
  else if (g.chase) out.push(pick('bblc', [`${cap(W)} chased down ${g.target} to beat ${L} ${g.margin}${at}`, `${cap(W)} beat ${L} ${g.margin}${at}, chasing ${g.target}`])
    + (g.ballsLeft === 0 ? ', off the very last ball.' : g.ballsLeft <= 6 ? `, with ${plural(g.ballsLeft, 'ball')} to spare.` : '.'));
  else out.push(pick('bbld', [`${cap(W)} made ${g.first} and beat ${L} ${g.margin}${at}.`, `${cap(W)} defended ${g.first} to beat ${L} ${g.margin}${at}.`]));
  const bat = g.bats[0], bowl = g.bowls[0];
  if (bat && bat.r >= 50) out.push(batLine(bat, true) + '.');
  if (bowl && bowl.w >= 4) out.push(`${bowl.p} took ${wr(bowl)}.`);
  return out;
}
function testLine(g, pick) {
  const n = c => say('tests', c), out = [];
  if (g.done) {
    const R = g.result, W = R.winner && n(R.winner), L = R.loser && n(R.loser);
    const where = g.final ? ' in the World Test Championship final' : g.semi ? ' in their semi final' : '';
    if (g.final && W) out.push(`${cap(W)} are the world Test champions! They beat ${L} ${R.margin}.`);
    else if (W) out.push(pick('tw', [`${cap(W)} have beaten ${L} ${R.margin}${where}.`, `${cap(W)} wrapped up a win over ${L}${where}, ${R.margin}.`]));
    else if (R.tie) out.push(`It’s a tied Test between ${n(g.home)} and ${n(g.away)}${where}!`);
    else out.push(`${cap(n(g.home))} and ${n(g.away)} played out a draw${where}.`);
    if (g.bats[0]) out.push(`${batLine(g.bats[0])}${g.bowls[0] ? `, and ${g.bowls[0].p} took ${wr(g.bowls[0])}` : ''}.`);
    else if (g.bowls[0]) out.push(`${g.bowls[0].p} took ${wr(g.bowls[0])}.`);
    return out;
  }
  const A = n(g.bat), B = n(g.bowl), at = g.stumps ? ` at stumps on day ${num(g.day)}` : ` on day ${num(g.day)}`;
  const left = 10 - g.wkts;
  if (g.inn === 3) out.push(`${cap(A)} need ${g.need} more to beat ${B}, with ${plural(left, 'wicket')} in hand${at}.`);
  else if (g.inn === 0) out.push(g.allOut ? `${cap(A)} were all out for ${g.runs} against ${B}${at}.` : `${cap(A)} are ${g.wkts} for ${g.runs} against ${B}${at}.`);
  else if (g.lead === 0) out.push(`${cap(A)} and ${B} are dead level${at}.`);
  else out.push(`${cap(A)} ${g.lead > 0 ? 'lead' : 'trail'} ${B} by ${Math.abs(g.lead)}${at}${g.allOut || g.declared ? '' : `, with ${plural(left, 'wicket')} in hand`}.`);
  const b = g.bats[0];
  if (b) out.push(b.in ? `${b.p} is ${b.r} not out.` : `${batLine(b)}.`);
  if (g.bowls[0]) out.push(`${g.bowls[0].p} has ${wr(g.bowls[0])}.`);
  return out;
}
function cricketWeight(g) {
  const bat = g.bats[0] ? g.bats[0].r : 0, bowl = g.bowls[0] ? g.bowls[0].w : 0;
  if (g.kind === 'bbl') return (g.champs ? 300 : g.final ? 70 : 0) + Math.max(35, g.tie ? 93 : 0, g.chase && g.ballsLeft === 0 ? 90 : 0, /by [1-4] runs?$/.test(g.margin) ? 86 : 0, bat >= 100 ? 78 : 0, bowl >= 5 ? 72 : 0);
  return (g.final && g.done ? 300 : g.semi && g.done ? 70 : 0) + Math.max(g.done ? 55 : 35, g.done && g.result.tie ? 96 : 0,
    g.done && /by [12] wickets?$/.test(g.result.margin) ? 90 : 0, bat >= 200 ? 84 : bat >= 150 ? 72 : bat >= 100 ? 56 : 0, bowl >= 7 ? 74 : 0);
}
function cricketHook(g, pick) {
  if (g.weight < 78) return null;
  const line = g.kind === 'bbl' ? bblLine(g, pick) : testLine(g, pick);
  if (g.champs || (g.final && g.done)) return ['We have a champion.'].concat(line);
  if (g.bats[0] && g.bats[0].r >= (g.kind === 'bbl' ? 100 : 200)) return [`We have to start with ${g.bats[0].p}.`].concat(line);
  return ['If you like them close, you picked the right day.'].concat(line);
}
function cricketSection(games, pick, lead) {
  const rest = games.filter(g => !(lead && lead.game === g)).sort((a, b) => b.weight - a.weight);
  const lines = [];
  const tests = rest.filter(g => g.kind === 'test'), bbl = rest.filter(g => g.kind === 'bbl');
  tests.forEach(g => testLine(g, pick).forEach(x => lines.push(x)));
  bbl.forEach((g, i) => bblLine(g, pick).forEach((x, k) => lines.push(i === 0 && k === 0 && (tests.length || (lead && lead.game.kind === 'test')) ? `In the Big Bash, ${/^The /.test(x) ? 't' + x.slice(1) : x.charAt(0).toLowerCase() + x.slice(1)}` : x)));
  return { sport: 'cricket', name: 'cricket', weight: Math.max(...games.map(g => g.weight)), lines };
}

// ============================================================
// TODAY: what's on before the next recap
// ============================================================
function leagueNext(sport, u, from) {
  if (u.pause) return null;
  const season = u.seasons[u.seasons.length - 1], list = [];
  season.rounds.forEach(round => round.forEach(g => { if (g.kickoff >= from && g.kickoff < from + DAY) list.push(g); }));
  matchupsAt(u, season, from).forEach(g => { if (g.kickoff >= from && g.kickoff < from + DAY) list.push(g); });
  if (!list.length) return null;
  list.sort((a, b) => a.kickoff - b.kickoff);
  return { n: list.length, first: `${say(sport, list[0].home)} against ${say(sport, list[0].away)}`, t: list[0].kickoff, gf: list.some(g => g.id === 'GF') };
}
function todayLines(next) {
  if (!next.length) return [];
  const norsk = x => (x.name === 'Norsk Rugby' ? 1 : 0);
  next.sort((a, b) => norsk(a) - norsk(b) || (b.gf ? 1 : 0) - (a.gf ? 1 : 0) || a.t - b.t);
  const f = next[0], more = next.slice(1);
  const out = [f.n === 1 ? `Coming up today in ${the(f.name)}, it’s ${f.first} at ${clock(f.t)}.`
    : `Coming up today, there are ${num(f.n)} ${f.name === 'Test cricket' ? 'Tests starting' : `games in ${the(f.name)}`}, ${f.name === 'Test cricket' ? 'the first' : 'starting with'} ${f.first} at ${clock(f.t)}.`];
  if (more.length) out.push(`There’s ${list(more.map(x => x.name))} on as well.`);
  return out;
}

// ============================================================
// THE WHOLE THING
// ============================================================
// leagues: [{ sport, name, u }]; cricket: { games, next } or null.
//   -> { from, to, paras: [{ sport, name, lines }], words, games }
function build(leagues, cricket, to) {
  const from = to - DAY;
  const pick = picker('recap|' + to);
  const days = leagues.map(l => Object.assign(leagueDay(l.sport, l.u, from, to), { name: l.name })).filter(d => d.games.length);
  const ck = (cricket && cricket.games) || [];
  ck.forEach(g => { g.weight = cricketWeight(g); });

  // The day's biggest story leads, and its sport goes first.
  const all = days.flatMap(d => d.games.map(g => ({ day: d, game: g, w: g.weight }))).concat(ck.map(g => ({ ck: true, game: g, w: g.weight })));
  // Norsk Rugby always comes last, and only leads when there's nothing else.
  const norsk = x => (x.day && x.day.sport === 'rugby' ? 1 : 0);
  all.sort((a, b) => norsk(a) - norsk(b) || b.w - a.w);
  const top = all[0] || null;
  let open = top && (top.ck ? cricketHook(top.game, pick) : hook(top.day.sport, top.game, pick, Math.floor(to / DAY)));
  const lead = open ? top : null;

  const secs = days.map(d => Object.assign(leagueSection(d, d.name, pick, lead && lead.day === d ? lead : null, days.length + (ck.length ? 1 : 0) > 4), { day: d }));
  secs.sort((a, b) => b.weight - a.weight);
  if (ck.length) secs.push(cricketSection(ck, pick, lead && lead.ck ? lead : null));
  secs.sort((a, b) => (a.sport === 'rugby' ? 1 : 0) - (b.sport === 'rugby' ? 1 : 0));
  if (top) {
    const i = secs.findIndex(s => (top.ck ? s.sport === 'cricket' : s.day === top.day));
    secs.unshift(secs.splice(i, 1)[0]);
  }
  const paras = [];
  const hello = pick('hi', ['Good morning!', `Good morning, it’s ${fmtDay.format(to)}.`, `Morning! Here’s your ${fmtDay.format(to)} recap.`]);
  const next = leagues.map(l => Object.assign({ name: l.name }, leagueNext(l.sport, l.u, to))).filter(x => x.n).concat((cricket && cricket.next) || []);
  if (!secs.length) paras.push({ sport: null, name: null, lines: [hello, 'It was a quiet one yesterday, with no games finished.'].concat(todayLines(next)) });
  else {
    paras.push({ sport: open ? secs[0].sport : null, name: null, lines: [hello].concat(open || (/recap/.test(hello) ? [] : [pick('plain', ['Here’s what you missed yesterday.', 'Let’s get you up to speed.'])])) });
    secs.forEach((s, i) => {
      if (!s.lines.length) return;
      const n = the(s.name), last = i === secs.length - 1 && i > 0;
      const intro = i === 0 ? (open ? `That was the big one in ${n}.` : `We’ll start with ${n}.`)
        : last ? pick('last', [`Finally, ${n}.`, `And last up, ${n}.`]) : pick('next', [`On to ${n}.`, `Now to ${n}.`, `Over to ${n}.`, `Next up, ${n}.`]);
      paras.push({ sport: s.sport, name: s.name, lines: [intro].concat(s.lines) });
    });
    const t = todayLines(next);
    if (t.length) paras.push({ sport: null, name: 'Today', lines: t });
  }
  paras.push({ sport: null, name: null, lines: [pick('bye', ['That’s your morning. Have a good one!', 'That’s the lot. Enjoy your day!', 'You’re all caught up. Have a great day!'])] });
  const words = paras.reduce((a, p) => a + p.lines.join(' ').split(/\s+/).length, 0);
  return { from, to, paras, words, games: all.length };
}

const pure = { build, readyAt, say, leagueDay, gameFacts, matchupsAt, READY_HOUR };
if (typeof document === 'undefined') return pure;

// ============================================================
// THE PLAYER
// ============================================================
// Reads the script with the device's own voice (speechSynthesis), a sentence
// at a time, so pausing, skipping and picking up again always work. A phone
// stops the voice when its screen locks, so the screen is kept on while it's
// playing, and it carries on from the same sentence if it was cut off.
let host = null, sheet = null, script = null, says = [], at = 0, playing = false, turn = 0, speaking = null, wake = null, mute = 0;
const PREF = 'lp_recap_device', ALERT_KEY = 'lp_recap';
const SPEEDS = [0.9, 1, 1.15, 1.3];
const synth = () => window.speechSynthesis || null;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5v14l-10-7zM5 5h3v14H5z"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14l10-7zM16 5h3v14h-3z"/></svg>',
};
function prefs() { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch (e) { return {}; } }
function setPref(k, v) { const p = prefs(); p[k] = v; try { localStorage.setItem(PREF, JSON.stringify(p)); } catch (e) { /* private window: just for now */ } }

// English voices, the most natural Australian ones first. Macs also list
// joke voices: those are left out.
const JOKES = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph|Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley)\b/;
function voices() {
  const s = synth();
  if (!s) return [];
  const score = v => (/en[-_]AU/i.test(v.lang) ? 4 : /en[-_](GB|NZ)/i.test(v.lang) ? 2 : /en[-_]US/i.test(v.lang) ? 1 : 0) + (/premium|natural|siri/i.test(v.name) ? 3 : /enhanced/i.test(v.name) ? 2.5 : /google/i.test(v.name) ? 0.5 : 0);
  return s.getVoices().filter(v => /^en/i.test(v.lang) && !JOKES.test(v.name)).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
function voice() { const all = voices(), p = prefs().voice; return all.find(v => v.voiceURI === p) || all[0] || null; }

async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock) {
      const w = await navigator.wakeLock.request('screen');
      if (!playing) { w.release(); return; }
      wake = w; w.addEventListener('release', () => { if (wake === w) wake = null; });
    } else if (!on && wake) { const w = wake; wake = null; await w.release(); }
  } catch (e) { /* not supported, or low battery */ }
}
function speak() {
  const s = synth();
  if (!s || !playing) return;
  if (at >= says.length) { stop(); at = 0; paint(); return; }
  const mine = ++turn;
  const u = new SpeechSynthesisUtterance(says[at]);
  const v = voice();
  if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-AU';
  u.rate = prefs().rate || 1;
  // Lines that end without ever starting mean no sound is coming out: say so
  // rather than race silently to the end.
  let began = false;
  u.onstart = () => { began = true; mute = 0; };
  u.onend = () => {
    if (mine !== turn || !playing) return;
    if (!began && ++mute >= 2) { at = Math.max(0, at - mute + 1); mute = 0; stop(); note('No sound came out. Try another voice, or check this device has one installed.'); return; }
    at++; speak();
  };
  u.onerror = e => {
    if (mine !== turn || !playing) return;
    if (e.error === 'interrupted' || e.error === 'canceled') return;   // cut off: see visibilitychange
    stop(); note('Your device couldn’t read that out. Try another voice.');
  };
  speaking = u;                        // held on to: Chrome drops it otherwise
  // Straight after a cancel some browsers lose the next line, so give it a beat.
  if (s.speaking || s.pending) { s.cancel(); setTimeout(() => { if (mine === turn && playing) s.speak(u); }, 80); }
  else s.speak(u);
  paint();
}
function play() { if (!synth()) { note('This browser can’t read aloud, but the full recap is below.'); return; } note(''); mute = 0; playing = true; keepAwake(true); speak(); }
function stop() { playing = false; turn++; speaking = null; const s = synth(); if (s) s.cancel(); keepAwake(false); paint(); }
function jump(i) { at = Math.max(0, Math.min(says.length - 1, i)); if (playing) speak(); else paint(); }

function note(t) { const el = sheet && sheet.querySelector('[data-rc-note]'); if (el) el.textContent = t; }
function paint() {
  if (!sheet || !script) return;
  const b = sheet.querySelector('[data-rc="play"]');
  b.innerHTML = playing ? ICON.pause : ICON.play;
  b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  const bar = sheet.querySelector('.rc-prog i');
  bar.style.width = (says.length ? 100 * at / says.length : 0) + '%';
  sheet.querySelectorAll('.rc-s').forEach((el, i) => {
    const on = i === at && (playing || at > 0);
    if (on && !el.classList.contains('on')) {
      const r = el.getBoundingClientRect(), box = sheet.querySelector('.rc-body').getBoundingClientRect();
      if (r.top < box.top + 20 || r.bottom > box.bottom - 60) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    el.classList.toggle('on', on);
  });
}

const alertsWanted = () => { try { return JSON.parse(host.get(ALERT_KEY) || '{}').alert !== false; } catch (e) { return true; } };
const alertsLive = () => !!(host.alerts && host.alerts.on) && alertsWanted();
// The 5am alerts, for the next fortnight: opening the app tops them up. They
// ride in one league's alert list (see uniSaveKickoffs), so only one is sent.
function alertItems(sport) {
  if (!host || !alertsWanted() || host.carrier() !== sport) return [];
  const first = readyAt(host.now()) + DAY, out = [];
  for (let i = 0; i < 14; i++) out.push({ t: first + i * DAY, title: 'Your morning recap is ready', body: 'Tap to listen to yesterday’s results and headlines.', tag: 'morning-recap' });
  return out;
}

function styles() {
  if (document.getElementById('rc-css')) return;
  const el = document.createElement('style');
  el.id = 'rc-css';
  el.textContent = `
.rc-bar { display:flex; align-items:center; gap:10px; width:100%; margin:0 0 14px; padding:9px 12px; border:1px solid #2a2a4a; border-radius:8px; background:#16213E; color:#fff; font:700 14px 'DIN Next LT Pro', sans-serif; text-align:left; cursor:pointer; }
.rc-bar:hover { background:#1b2950; }
.rc-bar svg { width:16px; height:16px; fill:#9be59b; flex:none; }
.rc-bar span { margin-left:auto; color:#a8a8c4; font-weight:400; font-size:13px; }
.rc-sheet { position:fixed; inset:0; z-index:10000; display:flex; justify-content:center; background:rgba(6,8,20,.72); }
.rc-card { display:flex; flex-direction:column; width:100%; max-width:560px; height:100%; background:#1A192E; color:#e6e6f4; font-family:'DIN Next LT Pro', sans-serif; }
@media (min-width:640px) { .rc-sheet { padding:32px 16px; box-sizing:border-box; } .rc-card { border:1px solid #2a2a4a; border-radius:12px; overflow:hidden; } }
.rc-head { display:flex; align-items:flex-start; gap:12px; padding:calc(16px + env(safe-area-inset-top)) 16px 12px; }
.rc-head h2 { margin:0; font:400 26px/1.1 'AFL Modern', 'DIN Next LT Pro', sans-serif; color:#fff; }
.rc-head p { margin:4px 0 0; color:#a8a8c4; font-size:13px; }
.rc-x { margin-left:auto; width:44px; height:44px; margin-top:-8px; margin-right:-8px; border:0; background:none; color:#c8c8dc; font-size:28px; line-height:1; cursor:pointer; }
.rc-body { flex:1; overflow-y:auto; padding:4px 16px 24px; -webkit-overflow-scrolling:touch; }
.rc-body h3 { margin:20px 0 4px; color:#9be59b; font-size:13px; font-weight:700; }
.rc-body p { margin:0 0 8px; font-size:17px; line-height:1.5; }
.rc-s { border-radius:4px; cursor:pointer; }
.rc-s.on { background:#28753b; color:#fff; box-shadow:0 0 0 3px #28753b; }
.rc-foot { border-top:1px solid #2a2a4a; background:#16213E; padding:0 16px calc(12px + env(safe-area-inset-bottom)); }
.rc-prog { height:3px; margin:0 -16px 10px; background:#2a2a4a; }
.rc-prog i { display:block; height:100%; width:0; background:#9be59b; }
.rc-btns { display:flex; justify-content:center; align-items:center; gap:22px; }
.rc-btns button { width:48px; height:48px; border:0; border-radius:50%; background:none; cursor:pointer; }
.rc-btns svg { width:24px; height:24px; fill:#e6e6f4; vertical-align:middle; }
.rc-btns [data-rc="play"] { width:60px; height:60px; background:#28753b; }
.rc-btns [data-rc="play"] svg { width:28px; height:28px; fill:#fff; }
.rc-opts { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
.rc-opts select, .rc-opts button { min-height:36px; padding:4px 10px; border:1px solid #2a2a4a; border-radius:6px; background:#1A192E; color:#e6e6f4; font:700 13px 'DIN Next LT Pro', sans-serif; }
.rc-opts select { flex:1 1 130px; min-width:0; }
.rc-opts .rc-speed { flex:0 0 auto; }
.rc-opts button { cursor:pointer; }
.rc-opts button[aria-pressed="true"] { border-color:#28753b; color:#c8f5c8; }
.rc-note { margin:8px 0 0; color:#a8a8c4; font-size:12px; line-height:1.4; }
.rc-note:empty { display:none; }
.rc-sheet button:focus-visible, .rc-sheet select:focus-visible, .rc-bar:focus-visible { outline:2px solid #9be59b; outline-offset:2px; }`;
  document.head.appendChild(el);
}
// The way in, under the sport tabs.
function barHTML() {
  if (!host || !host.has()) return '';
  styles();
  return `<button type="button" class="rc-bar" data-recap-open>${ICON.play}Morning recap<span>${fmtDay.format(readyAt(host.now()))}, 5am</span></button>`;
}
function fillVoices() {
  const el = sheet && sheet.querySelector('[data-rc="voice"]');
  if (!el) return;
  const all = voices(), v = voice();
  el.innerHTML = all.map(x => `<option value="${esc(x.voiceURI)}"${v && x.voiceURI === v.voiceURI ? ' selected' : ''}>${esc(x.name.replace(/\s*\(English.*\)$/, ''))}${/en[-_]AU/i.test(x.lang) ? ' · Australian' : ''}</option>`).join('');
  el.hidden = !all.length;
}
function fillAlert() {
  const el = sheet && sheet.querySelector('[data-rc="alert"]');
  if (!el) return;
  el.textContent = '5am alert: ' + (alertsLive() ? 'On' : 'Off');
  el.setAttribute('aria-pressed', String(alertsLive()));
}
function open() {
  if (!host) return;
  close();
  styles();
  const to = readyAt(host.now());
  try { script = build(host.leagues(), host.cricket(to - DAY, to), to); }
  catch (e) { console.warn('morning recap failed', e); script = { to, words: 0, games: 0, paras: [{ name: null, lines: ['Sorry, this morning’s recap couldn’t be put together.'] }] }; }
  says = script.paras.flatMap(p => p.lines); at = 0;
  let k = 0;
  const mins = Math.max(1, Math.round(script.words / 165 / (prefs().rate || 1)));
  sheet = document.createElement('div');
  sheet.className = 'rc-sheet';
  sheet.innerHTML = `<div class="rc-card" role="dialog" aria-modal="true" aria-label="Morning recap">
    <div class="rc-head"><div><h2>Morning recap</h2><p>${esc(new Intl.DateTimeFormat('en-AU', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' }).format(to))} · about ${mins} min</p></div>
      <button type="button" class="rc-x" data-rc="close" aria-label="Close">×</button></div>
    <div class="rc-body" tabindex="0">${script.paras.map(p => `${p.name ? `<h3>${esc(p.name === 'cricket' ? 'Cricket' : p.name)}</h3>` : ''}<p>${p.lines.map(l => `<span class="rc-s" data-rc-i="${k++}">${esc(l)}</span>`).join(' ')}</p>`).join('')}</div>
    <div class="rc-foot"><div class="rc-prog"><i></i></div>
      <div class="rc-btns"><button type="button" data-rc="back" aria-label="Back a sentence">${ICON.back}</button><button type="button" data-rc="play" aria-label="Play">${ICON.play}</button><button type="button" data-rc="next" aria-label="Skip a sentence">${ICON.next}</button></div>
      <div class="rc-opts"><select data-rc="voice" aria-label="Voice"></select>
        <select class="rc-speed" data-rc="rate" aria-label="Speed">${SPEEDS.map(r => `<option value="${r}"${r === (prefs().rate || 1) ? ' selected' : ''}>${r}× speed</option>`).join('')}</select>
        <button type="button" data-rc="alert" aria-pressed="false"></button></div>
      <p class="rc-note" data-rc-note></p></div>
  </div>`;
  document.body.appendChild(sheet);
  fillVoices(); fillAlert(); paint();
  if (host.alerts && host.alerts.on == null) Promise.resolve(host.alerts.check()).then(fillAlert);
  sheet.querySelector('[data-rc="play"]').focus();
  sheet.addEventListener('click', onClick);
  sheet.addEventListener('change', e => {
    const k2 = e.target.dataset.rc;
    if (k2 === 'voice') setPref('voice', e.target.value);
    else if (k2 === 'rate') setPref('rate', +e.target.value);
    else return;
    if (playing) speak();
  });
}
function close() { if (!sheet) return; stop(); sheet.remove(); sheet = null; script = null; }
async function toggleAlert() {
  const on = alertsLive();
  // Turning it on needs this device's alerts on too.
  if (!on && host.alerts && !host.alerts.on) { await host.alerts.toggle(); if (!host.alerts.on) { fillAlert(); return; } }
  host.set(ALERT_KEY, JSON.stringify({ alert: !on }));
  host.saveAlerts();
  fillAlert();
}
function onClick(e) {
  if (e.target === sheet) { close(); return; }
  const s = e.target.closest('.rc-s');
  if (s) { at = +s.dataset.rcI; play(); return; }
  const b = e.target.closest('button[data-rc]');
  if (!b) return;
  const a = b.dataset.rc;
  if (a === 'close') close();
  else if (a === 'play') { if (playing) stop(); else play(); }
  else if (a === 'back') jump(at - 1);
  else if (a === 'next') jump(at + 1);
  else if (a === 'alert') toggleAlert();
}
// From index.html, once the app is up:
//   { now, has, leagues, cricket, carrier, alerts, get, set, saveAlerts }
function start(h) {
  host = h;
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-recap-open]')) open(); });
  document.addEventListener('keydown', e => {
    if (!sheet) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const f = [...sheet.querySelectorAll('button, select:not([hidden])')], first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  // Back from a locked screen or another app: pick up the sentence it was on.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !playing) return;
    keepAwake(true);
    setTimeout(() => { const s = synth(); if (playing && s && !s.speaking) speak(); }, 300);
  });
  if (synth() && synth().addEventListener) synth().addEventListener('voiceschanged', fillVoices);
  // A tap on the 5am alert.
  const fromLink = () => { if (location.hash === '#recap') { history.replaceState(null, '', location.pathname + location.search); open(); } };
  window.addEventListener('hashchange', fromLink);
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'recap') open(); });
  fromLink();
  // Keep at least a week of 5am alerts on file, once the app has settled.
  setTimeout(() => {
    try {
      const sp = host.carrier();
      if (!sp || !alertsWanted()) return;
      const list = (JSON.parse(host.get('lp_kickoffs_' + sp) || '{}') || {}).items || [];
      if (!list.some(x => x.tag === 'morning-recap' && x.t > host.now() + 7 * DAY)) host.saveAlerts();
    } catch (e) { console.warn('recap alerts not topped up', e); }
  }, 4000);
}
return Object.assign(pure, { start, open, close, barHTML, alertItems });
}));
