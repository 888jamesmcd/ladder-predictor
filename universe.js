// universe.js — Universe mode: seasons that play themselves in real time.
//
// Pure logic, no DOM. Loaded as `window.LadderUniverse` in the browser and
// via require() in Node. It leans on sim.js (window.LadderSim) for ratings,
// results and match timelines, and adds the calendar on top: a fixture each
// season, a kick-off time for every game, and where every game is at any
// given moment.
//
// Nothing here runs in the background. Every game's state is a function of
// the clock: a game is upcoming, live (at a known point of its timeline) or
// final, and opening the app after a week away simply works out the week.
// Results are decided when a round (or finals day) first kicks off and are
// stored, so a later engine change can never rewrite a season already played.

(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports
    ? require('./sim.js')
    : root.LadderSim);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LadderUniverse = api;
}(typeof self !== 'undefined' ? self : this, function (LS) {
'use strict';

const DAY_MS = 86400000;
const MIN_MS = 60000;

// ============================================================
// UNIVERSE_CONFIG — the calendar, per sport
// ============================================================
const UNIVERSE_CONFIG = {
  // Brisbane: UTC+10, no daylight saving, so a day is always 24 hours and a
  // slot is always the same UTC time.
  utcOffsetMins: 600,
  // Clubs between seasons — see nextTalent(). Every season's clubs and
  // seeds are worked out once, when it is planned, and stored with it.
  talent: {
    // Each off-season a list drifts this far back toward the pack (0.96 keeps
    // 96% of its distance from average), then moves with its stage: `drift`
    // rating points a year on average, for `years` seasons before moving on.
    regression: 0.96,
    stages: {
      rebuilding: { drift: 2,   years: [2, 3] },
      emerging:   { drift: 7.5, years: [2, 3] },
      contending: { drift: 3,   years: [1, 3] },
      peak:       { drift: 0,   years: [1, 3] },
      ageing:     { drift: -8,  years: [2, 3] },
    },
    // Year-to-year wobble on top of the stage: shared by attack and defence,
    // and each on its own.
    noise: 2.5, own: 1.5,
    // A list this far above or below average jumps ahead in its cycle (a
    // rebuild that's come good early, an ageing list that's hit the bottom).
    stageJump: 10,
    // Draft help for the bottom of the ladder, wooden spoon first (overall
    // rating points, split across attack and defence).
    draft: [3, 2.2, 1.5, 1],
    // Coaches: quality is drawn with this spread (most between −1.3 and +1.3)
    // and adds quality × coachWeight to attack and defence; a new coach's
    // first season gets `honeymoon` on top.
    coachSpread: 1.3, coachWeight: 1, honeymoon: 1,
    // How busy the off-season is: 1 is about one move for every second club.
    moveRate: 1,
    // The 'Random' start: how widely sides are spread around the mean.
    randomSpread: 10,
    // The 'Real world' start: how much of last real season's gap to the pack
    // each club keeps going in (see realWorldTalent).
    realRegression: 0.75,
    // Consistency: how much a side's results wobble around what its ratings
    // say, from volatile to ruthless (multipliers in SIM_CONFIG.common
    // .consistency). Drawn for each side at the start, by these weights; each
    // off-season a side has consistencyShift chance of moving one step.
    consistencyWeights: { volatile: 1, streaky: 2, balanced: 4, steady: 2, ruthless: 1 },
    consistencyShift: 0.2,
    // Form inside a season (see formSeeds): every side starts on its seeded
    // strength, then drifts. `arc` is the spread of a season-long trend (a
    // side that builds into the year, or fades out of it), in rating points
    // by the last round; on top of that a round-to-round wobble of `step`
    // that keeps `keep` of itself each round (injuries, a hot patch). So the
    // ladder keeps moving as the year goes on instead of settling by Round 6.
    form: { arc: 10, step: 3, keep: 0.85 },
  },
  // How a game unfolds on the worm (see steadyTimeline). Momentum is tamed to
  // `flowScale` of the predictor's, and a game where the winner built a big
  // lead (`peak`) and then bled `drop` or more of it back is re-dealt, bar
  // `keep` of them: 30-0 turning into 30-18 is a once-in-a-while story, not
  // a weekly one. Only games kicking off from `from` on, so a game already
  // watched never plays out differently.
  flow: {
    from: Date.UTC(2026, 11, 13, 5, 0),
    afl:   { flowScale: 0.7, peak: 36, drop: 24, keep: 0.15 },
    nrl:   { flowScale: 0.7, peak: 18, drop: 12, keep: 0.15 },
    norsk: { flowScale: 0.7, peak: 18, drop: 12, keep: 0.15 },
    norskafl: { flowScale: 0.7, peak: 36, drop: 24, keep: 0.15 },
    nba:   { flowScale: 0.7, peak: 22, drop: 16, keep: 0.15 },
    // comeback: how far behind the eventual winner can fall. From `soft`
    // points down it's dealt again, bar `keep` of them, and never past `max`
    // (four converted tries), if the score allows it. Games from its own
    // `from` on, as above. Added after a side came back from 8-46 to win 49-46.
    super: { flowScale: 0.7, peak: 21, drop: 14, keep: 0.15,
      comeback: { from: Date.UTC(2026, 11, 18, 11, 30), soft: 18, max: 28, keep: 0.5 } },
  },
  afl: {
    rounds: 24,
    daysPerRound: 2,
    // Kick-off slots, Brisbane time, for each day of a round.
    slots: [
      ['12:00', '14:30', '16:00', '18:30'],
      ['12:00', '14:30', '16:00', '18:30', '20:00'],
    ],
    // Prime time, best first: [day, slot]. A game between two top-8 sides
    // takes the next of these; there can be at most four of them a round.
    primeSlots: [[0, 3], [1, 3], [0, 2], [1, 2]],
    maxMeetings: 2,       // nobody plays anybody three times
    rematchGap: 8,        // a rematch is at least 8 rounds after the first meeting
    byeRounds: [],        // 18 sides: everyone plays every round
    // Real minutes between periods: quarter time, half time, three-quarter time.
    breaks: [4, 10, 4],
    breakLabels: ['QT', 'HT', '3QT'],
    // Universe-only tweaks laid over SIM_CONFIG.afl (see simConfig). W is
    // how much a rating point is worth on the scoreboard: 0.62 against the
    // predictor's 0.55, so a strong side against a weak one shows it. 0.7 had
    // the best side winning by 30-40 a game; 0.62 keeps it near a real minor
    // premier's 25-30.
    // SWING is the roll that decides margins and upsets (see SIM_CONFIG.afl):
    // 11 against the predictor's 13.5 keeps games between closely rated sides
    // close, and lets the better side win more often (about 70% of games, 93%
    // of top-three v bottom-four) without the margins blowing out.
    // AVG 80 against the predictor's 85: a side averages about 84 a game (a
    // game about 168), a little under 2026's 89.
    // December 2026 retune (too many high-scoring, close games, e.g. two
    // sides both past 100 in a one-goal game): AVG 76, TEMPO 12 (fewer
    // shootouts), W 0.80 with SWING 10 (the better side shows it more). Over
    // eight Real world seasons: a side's average 84 -> 80, average margin
    // 26 -> 29, games within two goals 30% -> 26%, both sides 100+ 4.8% ->
    // 1.4%, the higher-rated side winning 75% -> 79%.
    // December 2026, again (top sides beating bottom ones by too little:
    // 4th v 17th by 20): W 0.95 with SWING 8.5. Top four v bottom three now
    // averages about 52 (was 42), and one in six of those games is inside
    // four goals (was one in four). A side's average score doesn't move.
    // Later in December 2026 (scores too hemmed in: big wins only came from a
    // very low losing score): TEMPO 17 and IND 9 on top of SIM_CONFIG.afl
    // .openUp. Over 40 seasons: winners past 120 11% -> about 21%, past 140
    // 1.5% -> about 7%; losers under 40 stay at about 10%.
    sim: { W: 0.95, SWING: 8.5, AVG: 75, TEMPO: 17, IND: 9 },
    maxGameMins: 4 * 35 + 18,  // the longest a game can run, breaks included
    // Four points a win, two a draw; level on points goes to percentage.
    ladder: { win: 4, draw: 2, bye: 0, sortBy: 'pct' },
    wildcard: true,
    // Finals: one finals round per day, straight after the home-and-away
    // season. The wildcard round (7v10, 8v9) comes first, then the top eight.
    finals: [
      { stage: 'WC', games: [['WC2', '16:00'], ['WC1', '18:30']] },
      { stage: 'W1', games: [['EF2', '12:00'], ['EF1', '14:30'], ['QF2', '16:00'], ['QF1', '18:30']] },
      { stage: 'SF', games: [['SF1', '16:00'], ['SF2', '18:30']] },
      { stage: 'PF', games: [['PF2', '16:00'], ['PF1', '18:30']] },
      { stage: 'GF', games: [['GF', '14:30']] },
    ],
    grandFinalVenue: 'MCG',
    offSeasonDays: 1,     // empty days between the grand final and Round 1
    // Staple games, in every season's fixture. Rounds count from 1: one
    // round is that round exactly; [first, last] is any round in between,
    // drawn each season. slot 'prime' takes the round's best prime-time slot,
    // 'last' the round's final game. Which side is at home stays a coin toss.
    staples: [
      { teams: ['Collingwood', 'Essendon'], rounds: [5], slot: 'prime' },        // Anzac Day
      { teams: ['Hawthorn', 'Geelong Cats'], rounds: [3], slot: 'last' },        // Easter Monday
      { teams: ['Essendon', 'Richmond'], rounds: [10, 14] },                     // Dreamtime
      { teams: ['Collingwood', 'Melbourne'], rounds: [10, 14] },                 // King's Birthday
    ],
    // Pairs that always meet twice a season.
    twice: [
      ['Fremantle', 'West Coast Eagles'], ['Brisbane Lions', 'Gold Coast Suns'],
      ['Port Adelaide', 'Adelaide'], ['Sydney', 'GWS Giants'],
      ['Collingwood', 'Carlton'], ['Richmond', 'Carlton'], ['Collingwood', 'Essendon'],
    ],
  },
  nrl: {
    // 17 sides, so someone has the bye every round. 27 rounds: 21 of eight
    // games with one bye, and six Origin-period rounds of six games with five
    // byes. That's 24 games and 3 byes for everybody, as in the real NRL.
    rounds: 27,
    daysPerRound: 2,
    slots: [
      ['13:15', '15:30', '18:00', '21:00'],
      ['12:45', '14:00', '16:30', '19:00'],
    ],
    primeSlots: [[0, 2], [1, 3], [1, 2], [0, 1]],
    maxMeetings: 2,
    rematchGap: 8,
    byeRounds: [11, 12, 14, 15, 17, 18],   // Rounds 12, 13, 15, 16, 18, 19
    bigByeCount: 5,
    // 18 sides (from 2027, with the Perth Bears): nine games a round and a
    // ninth kick-off on day two. Still 27 rounds, 24 games and 3 byes each,
    // the byes all in the middle of the year as in the real 2027 draw:
    // byeSizes[r] sides sit out round r (Rounds 9-23). A league keeps the
    // clubs it started with, so this only applies once a league is reset.
    even: {
      slots: [
        ['13:15', '15:30', '18:00', '21:00'],
        ['12:00', '14:00', '16:00', '18:00', '20:00'],
      ],
      primeSlots: [[0, 2], [1, 4], [1, 3], [0, 1]],
      byeSizes: [0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 8, 4, 4, 6, 4, 2, 8, 4, 4, 2, 2, 2],
    },
    // Half time is five minutes; golden point follows straight on.
    breaks: [5, 0],
    breakLabels: ['HT', 'GP'],
    // See afl.sim. W 0.32 (0.38 had the best side winning by 17+ a game,
    // against a real minor premier's 10-15) and SWING 5 against the
    // predictor's 6.5: closely rated sides average an 8-point game.
    // AVG 19.5 against the predictor's 21: about 21 a side, 42 a game.
    // December 2026 retune, as the AFL's: W 0.36 with SWING 4.5. Top four v
    // bottom three averages about 21 (was 16), one in eight inside a
    // converted try (was one in five).
    // Later in December 2026: TEMPO 8 and IND 3.5 with SIM_CONFIG.nrl.openUp.
    // Winners past 40: 9% -> about 20%; nils and other low scores stay as
    // common as they were.
    sim: { W: 0.36, SWING: 4.5, AVG: 19.5, TEMPO: 8, IND: 3.5 },
    maxGameMins: 40 + 5 + 40 + 10,
    // Two points a win, one a draw, two for the bye; then points differential.
    ladder: { win: 2, draw: 1, bye: 2, sortBy: 'diff' },
    wildcard: false,
    finals: [
      { stage: 'W1', games: [['EF2', '14:00'], ['EF1', '16:30'], ['QF2', '18:00'], ['QF1', '19:55']] },
      { stage: 'SF', games: [['SF1', '16:30'], ['SF2', '19:00']] },
      { stage: 'PF', games: [['PF2', '16:30'], ['PF1', '19:00']] },
      { stage: 'GF', games: [['GF', '19:30']] },
    ],
    grandFinalVenue: 'Accor Stadium',
    offSeasonDays: 1,
    staples: [
      { teams: ['Dragons', 'Roosters'], rounds: [8], slot: 'prime' },            // Anzac Day
    ],
    twice: [
      ['Dragons', 'Roosters'], ['Broncos', 'Cowboys'], ['Broncos', 'Dolphins'],
      ['Roosters', 'Rabbitohs'], ['Panthers', 'Eels'],
    ],
  },
  // Norsk NRL: a made-up Norwegian rugby league competition, played overnight
  // Brisbane time so it's all done by breakfast. Scored, laddered and decided
  // as the NRL is (code: see codeOf). 16 sides: everyone plays everyone once
  // over 15 rounds, then Round 16 is Derby Round: every side meets its rival a
  // second time. Until 28 December 2026 this was Norsk Rugby ('rugby'), a
  // 20-club rugby union league; its saves are left alone and no longer shown.
  norsk: {
    code: 'nrl',
    rounds: 16,
    daysPerRound: 3,
    slots: [
      ['03:00', '05:00', '07:00'],
      ['02:00', '04:00', '06:00'],
      ['03:30', '05:30'],
    ],
    // The last game of each morning. A derby that wants prime time and finds
    // these taken gets the next-latest game of a morning (see assignSlots).
    primeSlots: [[0, 2], [1, 2], [2, 1]],
    maxMeetings: 2,
    rematchGap: 8,
    byeRounds: [],        // 16 sides: everyone plays every round
    breaks: [5, 0],
    breakLabels: ['HT', 'GP'],
    maxGameMins: 40 + 5 + 40 + 10,
    ladder: { win: 2, draw: 1, bye: 2, sortBy: 'diff' },
    sim: { W: 0.36, SWING: 4.5, AVG: 19.5, TEMPO: 8, IND: 3.5 },   // the NRL's
    wildcard: false,
    // The NRL's top eight, a morning a week: the top four get a second chance.
    finals: [
      { stage: 'W1', games: [['EF2', '01:00'], ['EF1', '03:00'], ['QF2', '05:00'], ['QF1', '07:00']] },
      { stage: 'SF', games: [['SF1', '04:00'], ['SF2', '07:00']] },
      { stage: 'PF', games: [['PF2', '04:00'], ['PF1', '07:00']] },
      { stage: 'GF', games: [['GF', '07:00']] },
    ],
    grandFinalVenue: 'Nasjonalarenaen',
    offSeasonDays: 1,
    // Derby Round: the six headline rivalries take the best times, the two
    // smaller ones the rest of the round.
    staples: [
      { teams: ['Trondheim Raiders', 'Trondheim Trolls'], rounds: [16], slot: 'prime' },
      { teams: ['Oslo Thunder', 'Drammen Bears'], rounds: [16], slot: 'prime' },
      { teams: ['Trøndelag Bulls', 'Levanger Bucks'], rounds: [16], slot: 'prime' },
      { teams: ['Narvik Owls', 'Harstad Knights'], rounds: [16], slot: 'prime' },
      { teams: ['Tromsø Reindeer', 'Senja Orcas'], rounds: [16], slot: 'prime' },
      { teams: ['Skien Falcons', 'Porsgrunn Pirates'], rounds: [16], slot: 'prime' },
      { teams: ['Haugesund Vikings', 'Egersund Sharks'], rounds: [16] },
      { teams: ['Ålesund Puffins', 'Molde Moose'], rounds: [16] },
    ],
    // Rivals meet twice: once in the season, again in Derby Round.
    twice: [
      ['Trondheim Raiders', 'Trondheim Trolls'], ['Oslo Thunder', 'Drammen Bears'],
      ['Trøndelag Bulls', 'Levanger Bucks'], ['Narvik Owls', 'Harstad Knights'],
      ['Tromsø Reindeer', 'Senja Orcas'], ['Skien Falcons', 'Porsgrunn Pirates'],
      ['Haugesund Vikings', 'Egersund Sharks'], ['Ålesund Puffins', 'Molde Moose'],
    ],
    // The 16 clubs, for a new Norsk NRL universe.
    teams: [
      'Drammen Bears', 'Egersund Sharks', 'Harstad Knights', 'Haugesund Vikings',
      'Levanger Bucks', 'Molde Moose', 'Narvik Owls', 'Oslo Thunder',
      'Porsgrunn Pirates', 'Senja Orcas', 'Skien Falcons', 'Tromsø Reindeer',
      'Trondheim Raiders', 'Trondheim Trolls', 'Trøndelag Bulls', 'Ålesund Puffins',
    ],
  },
  // Norsk AFL: Norsk NRL's sister competition, 16 other Norwegian clubs on the
  // same mornings, starting half an hour off the NRL's games. Scored, laddered
  // and decided as the AFL is, wildcard round and all. 15 rounds of everyone
  // once, then Derby Round.
  norskafl: {
    code: 'afl',
    rounds: 16,
    daysPerRound: 3,
    slots: [
      ['02:30', '04:30', '06:30'],
      ['01:30', '03:30', '05:30'],
      ['03:00', '05:00'],
    ],
    // The last game of each morning (see norsk).
    primeSlots: [[0, 2], [1, 2], [2, 1]],
    maxMeetings: 2,
    rematchGap: 8,
    byeRounds: [],        // 16 sides: everyone plays every round
    breaks: [4, 10, 4],
    breakLabels: ['QT', 'HT', '3QT'],
    maxGameMins: 4 * 35 + 18,
    ladder: { win: 4, draw: 2, bye: 0, sortBy: 'pct' },
    sim: { W: 0.95, SWING: 8.5, AVG: 75, TEMPO: 17, IND: 9 },   // the AFL's
    wildcard: true,
    // The AFL's finals: the wildcard round (7v10, 8v9), then the top eight.
    finals: [
      { stage: 'WC', games: [['WC2', '03:30'], ['WC1', '06:00']] },
      { stage: 'W1', games: [['EF2', '00:30'], ['EF1', '02:30'], ['QF2', '04:30'], ['QF1', '06:30']] },
      { stage: 'SF', games: [['SF1', '03:30'], ['SF2', '06:00']] },
      { stage: 'PF', games: [['PF2', '03:30'], ['PF1', '06:00']] },
      { stage: 'GF', games: [['GF', '06:00']] },
    ],
    grandFinalVenue: 'Nasjonalarenaen',
    offSeasonDays: 1,
    // Derby Round.
    staples: [
      { teams: ['Bergen Krakens', 'Stavanger Gannets'], rounds: [16], slot: 'prime' },
      { teams: ['Oslo Foxes', 'Lillestrøm Hornets'], rounds: [16], slot: 'prime' },
      { teams: ['Hamar Lynx', 'Lillehammer Wolverines'], rounds: [16], slot: 'prime' },
      { teams: ['Fredrikstad Jotun', 'Moss Valkyries'], rounds: [16], slot: 'prime' },
      { teams: ['Bodø Wolves', 'Lofoten Fjords'], rounds: [16], slot: 'prime' },
      { teams: ['Alta Auroras', 'Hammerfest Huskies'], rounds: [16], slot: 'prime' },
      { teams: ['Sandefjord Sea Eagles', 'Kristiansand Frost'], rounds: [16] },
      { teams: ['Kongsberg Miners', 'Gjøvik Giants'], rounds: [16] },
    ],
    // Rivals meet twice: once in the season, again in Derby Round.
    twice: [
      ['Bergen Krakens', 'Stavanger Gannets'], ['Oslo Foxes', 'Lillestrøm Hornets'],
      ['Hamar Lynx', 'Lillehammer Wolverines'], ['Fredrikstad Jotun', 'Moss Valkyries'],
      ['Bodø Wolves', 'Lofoten Fjords'], ['Alta Auroras', 'Hammerfest Huskies'],
      ['Sandefjord Sea Eagles', 'Kristiansand Frost'], ['Kongsberg Miners', 'Gjøvik Giants'],
    ],
    // The 16 clubs, for a new Norsk AFL universe.
    teams: [
      'Alta Auroras', 'Bergen Krakens', 'Bodø Wolves', 'Fredrikstad Jotun',
      'Gjøvik Giants', 'Hamar Lynx', 'Hammerfest Huskies', 'Kongsberg Miners',
      'Kristiansand Frost', 'Lillehammer Wolverines', 'Lillestrøm Hornets', 'Lofoten Fjords',
      'Moss Valkyries', 'Oslo Foxes', 'Sandefjord Sea Eagles', 'Stavanger Gannets',
    ],
  },
  // The NBA: the 30 real clubs in their two conferences, on Brisbane
  // mornings (US evenings). A 41-game season: every side plays every round,
  // each round over two mornings. Then single-game playoffs: a play-in for
  // 7th to 10th in each conference, four knockout rounds, the NBA Finals.
  nba: {
    rounds: 41,
    daysPerRound: 2,
    slots: [
      ['09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30'],
      ['09:00', '09:30', '10:00', '10:30', '11:00', '12:00', '12:30'],
    ],
    // The last tip-offs of each morning.
    primeSlots: [[0, 7], [1, 6], [0, 6], [1, 5]],
    maxMeetings: 2,
    rematchGap: 8,
    byeRounds: [],        // 30 sides: everyone plays every round
    // Real minutes between periods: quarter time, half time, three-quarter
    // time, then before each overtime.
    breaks: [2, 15, 2, 2, 2, 2, 2, 2],
    breakLabels: ['QT', 'HT', '3QT', 'OT', '2OT', '3OT', '4OT', '5OT'],
    maxGameMins: 48 + 2 + 15 + 2 + 4 * (2 + 5),
    // One point a win, so the ladder's points are wins; level goes to points
    // difference.
    ladder: { win: 1, draw: 0, bye: 0, sortBy: 'diff' },
    wildcard: false,
    // finalsSystem 'nba': see nbaMatchup(). Each conference's 7th v 8th and
    // 9th v 10th, then the loser of 7v8 against the winner of 9v10 for the
    // 8th seed; then 1v8, 2v7, 3v6, 4v5 in each conference, the conference
    // semis and finals, and the NBA Finals ('GF'). One game each.
    finalsSystem: 'nba',
    conferences: {
      East: ['Atlanta Hawks', 'Boston Celtics', 'Brooklyn Nets', 'Charlotte Hornets', 'Chicago Bulls',
        'Cleveland Cavaliers', 'Detroit Pistons', 'Indiana Pacers', 'Miami Heat', 'Milwaukee Bucks',
        'New York Knicks', 'Orlando Magic', 'Philadelphia 76ers', 'Toronto Raptors', 'Washington Wizards'],
      West: ['Dallas Mavericks', 'Denver Nuggets', 'Golden State Warriors', 'Houston Rockets', 'LA Clippers',
        'Los Angeles Lakers', 'Memphis Grizzlies', 'Minnesota Timberwolves', 'New Orleans Pelicans',
        'Oklahoma City Thunder', 'Phoenix Suns', 'Portland Trail Blazers', 'Sacramento Kings',
        'San Antonio Spurs', 'Utah Jazz'],
    },
    finals: [
      { stage: 'PI', games: [['EPI2', '09:00'], ['WPI2', '10:00'], ['EPI1', '11:00'], ['WPI1', '12:00']] },
      { stage: 'PI2', games: [['EPI3', '10:00'], ['WPI3', '12:00']] },
      { stage: 'R1', games: [['ER4', '09:00'], ['WR4', '09:30'], ['ER3', '10:00'], ['WR3', '10:30'],
        ['ER2', '11:00'], ['WR2', '11:30'], ['ER1', '12:00'], ['WR1', '12:30']] },
      { stage: 'R2', games: [['ESF2', '09:30'], ['WSF2', '10:30'], ['ESF1', '11:30'], ['WSF1', '12:30']] },
      { stage: 'CF', games: [['ECF', '10:00'], ['WCF', '12:00']] },
      { stage: 'NF', games: [['GF', '11:00']] },
    ],
    // The other way to run it (season.finalsFormat 'league'): all 30 clubs on
    // one ladder with no conferences, and the top 16 into a straight knockout.
    // See knockout16Matchup() and setFinalsFormat().
    finalsFormats: {
      league: {
        conferences: null,
        finalsSystem: 'knockout16',
        finals: [
          { stage: 'R1', games: [['LR8', '09:00'], ['LR7', '09:30'], ['LR6', '10:00'], ['LR5', '10:30'],
            ['LR4', '11:00'], ['LR3', '11:30'], ['LR2', '12:00'], ['LR1', '12:30']] },
          { stage: 'QF', games: [['LQ4', '09:30'], ['LQ3', '10:30'], ['LQ2', '11:30'], ['LQ1', '12:30']] },
          { stage: 'SF', games: [['LS2', '10:00'], ['LS1', '12:00']] },
          { stage: 'NF', games: [['GF', '11:00']] },
        ],
        races: [{ n: 1, key: 'mp' }, { n: 8, key: 'top8' }, { n: 16, key: 'finals' }],
      },
    },
    grandFinalVenue: null,   // the Finals are at the better record's home court
    offSeasonDays: 1,
    staples: [],
    // Neighbours and old rivals meet twice.
    twice: [
      ['Los Angeles Lakers', 'LA Clippers'], ['New York Knicks', 'Brooklyn Nets'],
      ['Boston Celtics', 'Philadelphia 76ers'], ['Chicago Bulls', 'Detroit Pistons'],
      ['Golden State Warriors', 'Sacramento Kings'], ['Dallas Mavericks', 'San Antonio Spurs'],
      ['Houston Rockets', 'San Antonio Spurs'], ['Miami Heat', 'Orlando Magic'],
      ['Los Angeles Lakers', 'Boston Celtics'], ['Denver Nuggets', 'Utah Jazz'],
      ['Portland Trail Blazers', 'Oklahoma City Thunder'], ['Cleveland Cavaliers', 'Indiana Pacers'],
    ],
    teams: [
      'Atlanta Hawks', 'Boston Celtics', 'Brooklyn Nets', 'Charlotte Hornets', 'Chicago Bulls',
      'Cleveland Cavaliers', 'Dallas Mavericks', 'Denver Nuggets', 'Detroit Pistons', 'Golden State Warriors',
      'Houston Rockets', 'Indiana Pacers', 'LA Clippers', 'Los Angeles Lakers', 'Memphis Grizzlies',
      'Miami Heat', 'Milwaukee Bucks', 'Minnesota Timberwolves', 'New Orleans Pelicans', 'New York Knicks',
      'Oklahoma City Thunder', 'Orlando Magic', 'Philadelphia 76ers', 'Phoenix Suns', 'Portland Trail Blazers',
      'Sacramento Kings', 'San Antonio Spurs', 'Toronto Raptors', 'Utah Jazz', 'Washington Wizards',
    ],
  },
  // Super Rugby Pacific: the 11 clubs of the real 2026 season plus the
  // Melbourne Rebels, afternoons and evenings Brisbane time. Everyone plays
  // everyone once over 11 rounds, then Rounds 12 to 14 are Derby Rounds:
  // every side meets three of its neighbours again.
  super: {
    rounds: 14,
    daysPerRound: 2,
    slots: [
      ['15:05', '17:35', '20:05'],
      ['14:35', '17:05', '19:35'],
    ],
    primeSlots: [[1, 2], [0, 2], [1, 1], [0, 1]],
    maxMeetings: 2,
    rematchGap: 3,
    byeRounds: [],        // 12 sides: everyone plays every round
    breaks: [10, 0],
    breakLabels: ['HT', 'GP'],
    maxGameMins: 40 + 10 + 40 + 10 + 5,
    // Four points a win, two a draw, plus a bonus point for leading at half
    // time (win or lose; nobody gets it when it's level at the break).
    // Level on points goes to wins, then points difference.
    // Until 2026-12-18 it was the real competition's bonus points (see
    // SUPER_TRIES_LADDER): seasons finished by then keep them.
    ladder: { win: 4, draw: 2, bye: 0, sortBy: 'diff', winsFirst: true, bonus: { halfTimeLead: 1 } },
    // December 2026 retune (too many shootouts, big swings and upsets), from
    // W 0.40, SWING 7.5 and SIM_CONFIG.super's AVG 27 and TEMPO 9. Over 60
    // seasons: a game's total 59 -> 55, games of 80+ 13% -> 2%, a side rated
    // 9-13 points higher winning 70% -> about 75%.
    // Late December 2026, as the AFL's and NRL's: AVG 24 and TEMPO 7 with
    // SIM_CONFIG.super.openUp. Over 60 seasons: a winner past 40 26% -> 36%
    // and past 50 5% -> 15%; a loser under 10 (about 15%), both sides past 30
    // (10%) and how often the better side wins (74%) all stay put.
    sim: { W: 0.44, SWING: 6, AVG: 24, TEMPO: 7 },
    // Calmer form than talent.form, so the ratings on show mean more late in
    // the season.
    form: { arc: 8, step: 2.5, keep: 0.85 },
    wildcard: false,
    // The top six: 1v6, 2v5, 3v4; the three winners and the best-placed loser
    // go on to the semis, then the final. See luckyLoserMatchup().
    finalsSystem: 'luckyLoser6',
    finals: [
      { stage: 'QL', games: [['QF3', '14:35'], ['QF2', '17:05'], ['QF1', '19:35']] },
      { stage: 'SF', games: [['SF2', '17:05'], ['SF1', '19:35']] },
      { stage: 'GF', games: [['GF', '17:05']] },
    ],
    // The other finals a season can be set to (season.finalsFormat): each
    // replaces the settings above. See leagueOf() and setFinalsFormat().
    // 'top2', as the real competition from 2027: the top two go straight to
    // the semis, 3v6 and 4v5 play off for the other two spots, and 1st hosts
    // the lowest-placed winner. See topTwoMatchup().
    finalsFormats: {
      top2: {
        finalsSystem: 'topTwo6',
        finals: [
          { stage: 'QL', games: [['QF2', '17:05'], ['QF1', '19:35']] },
          { stage: 'SF', games: [['SF2', '17:05'], ['SF1', '19:35']] },
          { stage: 'GF', games: [['GF', '17:05']] },
        ],
        races: [{ n: 1, key: 'mp' }, { n: 2, key: 'top2' }, { n: 6, key: 'finals' }],
      },
    },
    grandFinalVenue: null,   // at the higher seed's home ground
    offSeasonDays: 1,
    // The Derby Rounds.
    staples: [
      { teams: ['Chiefs', 'Moana Pasifika'], rounds: [12] },
      { teams: ['Blues', 'Crusaders'], rounds: [12], slot: 'prime' },
      { teams: ['Hurricanes', 'Highlanders'], rounds: [12] },
      { teams: ['Reds', 'Brumbies'], rounds: [12], slot: 'prime' },
      { teams: ['Waratahs', 'Melbourne Rebels'], rounds: [12] },
      { teams: ['Fijian Drua', 'Western Force'], rounds: [12] },
      { teams: ['Blues', 'Moana Pasifika'], rounds: [13] },
      { teams: ['Chiefs', 'Hurricanes'], rounds: [13], slot: 'prime' },
      { teams: ['Crusaders', 'Highlanders'], rounds: [13] },
      { teams: ['Waratahs', 'Brumbies'], rounds: [13], slot: 'prime' },
      { teams: ['Reds', 'Fijian Drua'], rounds: [13] },
      { teams: ['Western Force', 'Melbourne Rebels'], rounds: [13] },
      { teams: ['Moana Pasifika', 'Highlanders'], rounds: [14] },
      { teams: ['Blues', 'Chiefs'], rounds: [14], slot: 'prime' },
      { teams: ['Crusaders', 'Hurricanes'], rounds: [14], slot: 'prime' },
      { teams: ['Brumbies', 'Western Force'], rounds: [14] },
      { teams: ['Melbourne Rebels', 'Fijian Drua'], rounds: [14] },
      { teams: ['Waratahs', 'Reds'], rounds: [14], slot: 'prime' },
    ],
    twice: [
      ['Chiefs', 'Moana Pasifika'], ['Blues', 'Crusaders'], ['Hurricanes', 'Highlanders'],
      ['Blues', 'Moana Pasifika'], ['Chiefs', 'Hurricanes'], ['Crusaders', 'Highlanders'],
      ['Moana Pasifika', 'Highlanders'], ['Blues', 'Chiefs'], ['Crusaders', 'Hurricanes'],
      ['Reds', 'Brumbies'], ['Waratahs', 'Melbourne Rebels'], ['Fijian Drua', 'Western Force'],
      ['Waratahs', 'Brumbies'], ['Reds', 'Fijian Drua'], ['Western Force', 'Melbourne Rebels'],
      ['Brumbies', 'Western Force'], ['Melbourne Rebels', 'Fijian Drua'], ['Waratahs', 'Reds'],
    ],
    teams: [
      'Blues', 'Brumbies', 'Chiefs', 'Crusaders', 'Fijian Drua', 'Highlanders',
      'Hurricanes', 'Melbourne Rebels', 'Moana Pasifika', 'Reds', 'Waratahs', 'Western Force',
    ],
  },
};

// ============================================================
// CLOCK — Brisbane days and slots as UTC milliseconds
// ============================================================
function brisbaneMidnight(ms, cfg) {
  const off = (cfg || UNIVERSE_CONFIG).utcOffsetMins * MIN_MS;
  return Math.floor((ms + off) / DAY_MS) * DAY_MS - off;
}
function slotMs(dayMs, hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return dayMs + (h * 60 + m) * MIN_MS;
}
// "Start season" kicks off at the next 12:00pm Brisbane: today if it hasn't
// passed yet, otherwise tomorrow.
function firstDay0(nowMs, sportCfg, cfg) {
  const today = brisbaneMidnight(nowMs, cfg);
  return nowMs < slotMs(today, sportCfg.slots[0][0]) ? today : today + DAY_MS;
}

// Test mode: every game in a round kicks off together, and the next round
// (or finals week, or season) follows as soon as the longest game could be
// over. A season that takes months normally plays out in a few days.
// These are the only places the calendar is worked out, so a season planned
// either way reads back the same.
function testGap(scfg) { return (scfg.maxGameMins + 5) * MIN_MS; }
// How far a pause pushed round idx back (finals stages count on from the last
// round). season.shifts: [{ from, ms }], one for each resume that moved games.
function shiftAt(season, idx) {
  return (season.shifts || []).reduce((a, x) => a + (idx >= x.from ? x.ms : 0), 0);
}
// When round r begins and ends (the end is when the next one may begin).
// season.roundDays: the day each round starts on (and, last, the finals),
// counted from day0. Only stored once a league has its own kick-off times
// (see reschedule); otherwise every round is daysPerRound long.
function roundStart(universe, season, r) {
  const scfg = universe.config[universe.sport];
  return (season.test ? season.day0 + r * testGap(scfg)
    : season.roundDays ? season.day0 + season.roundDays[r] * DAY_MS
    : season.day0 + r * scfg.daysPerRound * DAY_MS) + shiftAt(season, r);
}
function roundEnd(universe, season, r) {
  const scfg = universe.config[universe.sport];
  return season.test ? roundStart(universe, season, r) + testGap(scfg) : roundStart(universe, season, r + 1);
}
// Finals week si: when it begins, and when one of its games kicks off.
function finalsStageStart(universe, season, si) {
  const scfg = universe.config[universe.sport];
  return (season.test ? season.day0 + (scfg.rounds + si) * testGap(scfg)
    : season.day0 + finalDayOf(season, si) * DAY_MS) + shiftAt(season, season.rounds.length + si);
}
// The day (from day0) finals week si is played: the days straight after the
// last round, unless it has been moved (season.finalDays, set from the app).
function finalDayOf(season, si) {
  return season.finalDays && season.finalDays[si] != null ? season.finalDays[si] : season.finalsDay0 + si;
}
// Move finals weeks to other days. days: { si: any moment on the Brisbane day
// wanted } (null puts a week back on its usual day). Weeks stay in order (two
// may share a day: see finalsClash for their times), none before the day
// after the last round, and none that has started or would start in the past. The next season moves with the grand
// final. Returns an error message, or null.
function setFinalDays(universe, days, nowMs) {
  const season = universe.seasons[universe.seasons.length - 1];
  if (season.test) return 'Test mode has no finals days to move.';
  const fin = finalsOf(universe, season);
  const clock = clockOf(universe, nowMs);
  const cur = fin.map((_, si) => finalDayOf(season, si));
  const want = cur.slice();
  const started = si => fin[si].games.some(([id, t]) => (season.finals[id] && season.finals[id].score) || finalKickoff(universe, season, si, t) <= clock + MIN_MS);
  for (const [k, v] of Object.entries(days || {})) {
    const si = Number(k);
    if (!(si >= 0 && si < fin.length)) continue;
    const d = v == null ? season.finalsDay0 + si
      : Math.round((brisbaneMidnight(v, universe.config) - shiftAt(season, season.rounds.length + si) - season.day0) / DAY_MS);
    if (d === cur[si]) continue;
    if (started(si)) return 'That week of the finals has already started.';
    want[si] = d;
  }
  for (let si = 0; si < want.length; si++) {
    if (want[si] < season.finalsDay0) return 'Finals can\'t start before the last round is over.';
    if (si && want[si] < want[si - 1]) return 'Each week of the finals has to come on or after the day of the one before it.';
    if (want[si] > season.finalsDay0 + 90) return 'That\'s too far away: keep the finals within 90 days of the last round.';
    if (want[si] !== cur[si] && fin[si].games.some(([, t]) => slotMs(season.day0 + want[si] * DAY_MS, t) + shiftAt(season, season.rounds.length + si) <= clock + MIN_MS)) {
      return 'That day\'s kick-offs have already gone.';
    }
  }
  const usual = want.every((d, si) => d === season.finalsDay0 + si);
  const gfMove = want[want.length - 1] - cur[cur.length - 1];
  if (usual) delete season.finalDays; else season.finalDays = want;
  season.endDay += gfMove;
  season.nextDay0 += gfMove * DAY_MS;
  return null;
}
// A league's settings for one of its seasons (the latest, if none is given):
// the config's, with that season's finals format laid over them.
function leagueOf(universe, season) {
  const scfg = universe.config[universe.sport];
  const s = season || universe.seasons[universe.seasons.length - 1];
  const alt = s && s.finalsFormat && scfg.finalsFormats && scfg.finalsFormats[s.finalsFormat];
  return alt ? Object.assign({}, scfg, alt) : scfg;
}
// Change the finals format: a key of the config's finalsFormats, or anything
// else for the usual one. It counts from this season if no final has started,
// else from the next. Returns 'now' or 'next'.
function setFinalsFormat(universe, format, nowMs) {
  advance(universe, nowMs);
  const formats = universe.config[universe.sport].finalsFormats || {};
  const season = universe.seasons[universe.seasons.length - 1];
  if (formats[format]) universe.finalsFormat = format; else delete universe.finalsFormat;
  if (Object.keys(season.finals).length) return 'next';
  applyFinalsFormat(universe, season);
  return 'now';
}
// Lay the league's finals format over a season with no finals played. If that
// changes how many finals weeks there are, they go back to their usual days
// and the next season follows on from the new grand final.
function applyFinalsFormat(universe, season) {
  const scfg = universe.config[universe.sport];
  const was = leagueOf(universe, season).finals.length;
  const last = finalDayOf(season, was - 1);
  if (universe.finalsFormat) season.finalsFormat = universe.finalsFormat; else delete season.finalsFormat;
  const n = leagueOf(universe, season).finals.length;
  if (n === was) return;
  delete season.finalDays;
  const moved = finalDayOf(season, n - 1) - last;
  season.endDay += moved;
  season.nextDay0 += season.test ? (n - was) * testGap(scfg) : moved * DAY_MS;
}
// The finals, stage by stage, with the league's own kick-off times laid over
// the config's (universe.finalTimes = { id: 'HH:MM' }, set from the app),
// each stage's games in kick-off order.
// The current season's, or another's: a league can change its finals format
// between seasons.
function finalsOf(universe, season) {
  const own = universe.finalTimes || {};
  return leagueOf(universe, season).finals.map(stage => Object.assign({}, stage, {
    games: stage.games.map(([id, time]) => [id, own[id] || time]).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)),
  }));
}
// New kick-off times for the finals, { id: 'HH:MM' }: they apply to every
// final not yet played (this season's included) and every season after.
// A final already decided keeps its time. A new time that's already gone
// for one of this season's finals is refused. Returns what it refused, as a
// message, or null.
function setFinalTimes(universe, times, nowMs, names) {
  const scfg = leagueOf(universe);
  const season = universe.seasons[universe.seasons.length - 1];
  const clock = clockOf(universe, nowMs);
  const next = Object.assign({}, universe.finalTimes || {});
  for (const [id, t] of Object.entries(times || {})) {
    const si = scfg.finals.findIndex(st => st.games.some(g => g[0] === id));
    if (si < 0) continue;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return 'That isn\'t a time.';
    const f = season.finals[id];
    if (!season.test && !(f && f.score) && slotMs(finalsStageStart(universe, season, si), t) <= clock + MIN_MS) {
      return 'The ' + id + ' can\'t move to a time that has already gone.';
    }
    const usual = scfg.finals[si].games.find(g => g[0] === id)[1];
    if (t === usual) delete next[id]; else next[id] = t;
  }
  const was = universe.finalTimes;
  if (Object.keys(next).length) universe.finalTimes = next; else delete universe.finalTimes;
  const clash = finalsClash(universe, season, names);
  if (clash) {
    if (was) universe.finalTimes = was; else delete universe.finalTimes;
    return clash.text;
  }
  return null;
}
// Finals weeks on the same day (or late one night and early the next): every
// game of a week has to start once the week before is over, the longest a
// game can run after its last kick-off. Returns an error message, or null.
function finalsClash(universe, season, names) {
  if (season.test) return null;
  const scfg = leagueOf(universe, season), fin = finalsOf(universe, season);
  const ko = si => fin[si].games.map(([id, t]) => (season.finals[id] && season.finals[id].kickoff) || finalKickoff(universe, season, si, t));
  for (let si = 1; si < fin.length; si++) {
    if (fin[si].games.some(([id]) => season.finals[id] && season.finals[id].score)) continue;
    const over = Math.max(...ko(si - 1)) + scfg.maxGameMins * MIN_MS;
    if (Math.min(...ko(si)) < over) {
      const ok = Math.ceil(over / (5 * MIN_MS)) * 5 * MIN_MS;
      const hm = new Date(ok + universe.config.utcOffsetMins * MIN_MS).toISOString().slice(11, 16).split(':').map(Number);
      const when = `${hm[0] % 12 || 12}:${String(hm[1]).padStart(2, '0')}${hm[0] < 12 ? 'am' : 'pm'}`;
      const name = k => (names && names[k]) || 'finals week';
      return { at: si, ok, text: `The ${name(fin[si].stage)} would start before the ${name(fin[si - 1].stage)} ${fin[si - 1].games.length > 1 ? 'are' : 'is'} over: `
        + `a game can run ${Math.floor(scfg.maxGameMins / 60)}h${String(scfg.maxGameMins % 60).padStart(2, '0')}. Start it at ${when} or later.` };
    }
  }
  return null;
}
// When finals week si takes over the screen: its day, or once the week before
// is over if they share one.
function finalsStageFrom(universe, season, si) {
  const start = finalsStageStart(universe, season, si);
  if (!si || season.test) return start;
  const fin = finalsOf(universe, season);
  const last = Math.max(...fin[si - 1].games.map(([id, t]) => (season.finals[id] && season.finals[id].kickoff) || finalKickoff(universe, season, si - 1, t)));
  return Math.max(start, last + leagueOf(universe, season).maxGameMins * MIN_MS);
}
function finalKickoff(universe, season, si, time) {
  const start = finalsStageStart(universe, season, si);
  return season.test ? start : slotMs(start, time);
}
// The first bounce of a season that begins at day0.
// With the league's own kick-off times, that's the first time on its day 1.
function seasonFirstKickoff(universe, day0, test) {
  if (test) return day0;
  const day1 = universe.schedule ? scheduleOf(universe).slots[0] : null;
  return slotMs(day0, day1 && day1.length ? day1.slice().sort()[0] : universe.config[universe.sport].slots[0][0]);
}

// ============================================================
// SCHEDULE — a league's own kick-off times
// ============================================================
// universe.schedule = { slots: [['12:00', '18:30'], ['16:00', ...], ...] }:
// one list of Brisbane kick-off times per day of a round, set from the app.
// It replaces the config's slots, so a round lasts as many days as it has
// lists. Prime time is the last game of each day, then the one before it.
// A sport's settings for a league of n sides: an even number of sides takes
// the sport's `even` overrides, if it has any (the NRL's 18-side layout).
function leagueCfg(scfg, n) {
  return n % 2 === 0 && scfg.even ? Object.assign({}, scfg, scfg.even) : scfg;
}
// The clubs in a given season. A club that joined later (universe.joined:
// { team: the season it first played }) isn't in the seasons before it.
function teamsIn(universe, season) {
  const j = universe.joined;
  if (!j || !season) return universe.teams;
  return universe.teams.filter(t => !(j[t] > season.n));
}
function baseScheduleOf(universe) {
  return leagueCfg(universe.config[universe.sport], universe.teams.length);
}
function withSchedule(scfg, schedule) {
  if (!schedule || !schedule.slots) return scfg;
  const slots = schedule.slots.map(d => d.slice().sort());
  const want = scfg.primeSlots.length, prime = [];
  const most = Math.max(...slots.map(d => d.length));
  for (let k = 0; k < most && prime.length < want; k++) {
    slots.forEach((d, i) => { if (prime.length < want && d.length - 1 - k >= 0) prime.push([i, d.length - 1 - k]); });
  }
  return Object.assign({}, scfg, { slots, daysPerRound: slots.length, primeSlots: prime });
}
function scheduleOf(universe) {
  return withSchedule(baseScheduleOf(universe), universe.schedule);
}
// The most games any round of this league can have.
function gamesPerRound(universe) {
  return Math.floor(universe.teams.length / 2);
}
// What's wrong with a set of kick-off times, or null if they'll do.
function scheduleProblem(universe, slots) {
  if (!Array.isArray(slots) || !slots.length) return 'Add at least one day.';
  if (slots.length > 7) return 'A round can run over seven days at most.';
  for (let d = 0; d < slots.length; d++) {
    const day = slots[d];
    if (!Array.isArray(day) || !day.length) return 'Day ' + (d + 1) + ' has no games. Add a time or remove the day.';
    if (day.some(t => !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return 'Day ' + (d + 1) + ' has a time that isn\'t a time.';
    if (new Set(day).size !== day.length) return 'Day ' + (d + 1) + ' has the same time twice.';
  }
  const total = slots.reduce((a, d) => a + d.length, 0), need = gamesPerRound(universe);
  if (total < need) return 'A round has ' + need + ' games, so it needs ' + need + ' kick-off times. You have ' + total + '.';
  return null;
}
// The staple slot ('prime' or 'last') game g in round r was given, if any.
function stapleSlot(scfg, g, r) {
  const st = (scfg.staples || []).find(x => x.slot && x.teams.includes(g.home) && x.teams.includes(g.away)
    && (x.rounds.length === 1 ? x.rounds[0] === r + 1 : r + 1 >= x.rounds[0] && r + 1 <= x.rounds[1]));
  return st ? st.slot : null;
}
// New kick-off times from the next round that hasn't started. Rounds under
// way keep theirs; the rounds after are re-slotted (same games, same home
// sides), one after another on the new number of days, and the finals and
// next season move with them. Later seasons use the new times too.
// Returns { from: round index | null, kickoff } (from is null when the
// season has no round left to move: then it starts with the next season).
function reschedule(universe, slots, nowMs) {
  const problem = scheduleProblem(universe, slots);
  if (problem) throw new Error(problem);
  const base = baseScheduleOf(universe);
  const clean = slots.map(d => d.slice().sort());
  if (JSON.stringify(clean) === JSON.stringify(base.slots)) delete universe.schedule;
  else universe.schedule = { slots: clean };
  const season = universe.seasons[universe.seasons.length - 1];
  if (universe.test || season.test) return { from: null };
  const scfg = scheduleOf(universe);
  const clock = clockOf(universe, nowMs);
  const n = season.rounds.length;
  const r0 = season.rounds.findIndex((round, r) => !LS.hasScore(season.scores, r, 0) && round[0].kickoff > clock + MIN_MS);
  if (r0 < 0) return { from: null };
  const dayOf = r => season.roundDays ? season.roundDays[r] : r * base.daysPerRound;
  const roundDays = [];
  for (let r = 0; r < r0; r++) roundDays.push(dayOf(r));
  // The new times' first game must still be ahead.
  let start = dayOf(r0);
  while (slotMs(season.day0 + start * DAY_MS, scfg.slots[0][0]) + shiftAt(season, r0) <= nowMs + MIN_MS) start++;
  for (let r = r0; r <= n; r++) roundDays.push(start + (r - r0) * scfg.daysPerRound);
  const rng = LS.makeRng(LS.hashKey(universe.seed + '|season' + season.n + '|schedule|' + r0 + '|' + JSON.stringify(clean)));
  for (let r = r0; r < n; r++) {
    const games = season.rounds[r].map(g => {
      const x = { home: g.home, away: g.away };
      if (g.staple) {
        x.staple = true;
        const fixed = stapleSlot(base, g, r);
        if (fixed) x.fixedSlot = fixed;
      }
      return x;
    });
    season.rounds[r] = assignSlots(games, season.ranking, rng, scfg).map(g => {
      const dayIdx = roundDays[r] + g.day;
      return Object.assign(g, { dayIdx, kickoff: slotMs(season.day0 + dayIdx * DAY_MS, g.time) + shiftAt(season, r) });
    });
  }
  const moved = roundDays[n] - season.finalsDay0;
  season.roundDays = roundDays;
  season.finalsDay0 = roundDays[n];
  if (season.finalDays) season.finalDays = season.finalDays.map(d => d + moved);
  season.endDay += moved;
  season.nextDay0 += moved * DAY_MS;
  return { from: r0, kickoff: season.rounds[r0][0].kickoff };
}

// ============================================================
// FIXTURE — a fresh draw each season
// ============================================================
// Every pair meets at least once and at most maxMeetings times; a rematch
// comes at least rematchGap rounds after the first meeting. Pairs in
// scfg.twice meet exactly twice, and staple games (`fixed`, from
// resolveStaples) are placed in their round before anything else. Each round
// is a perfect matching found by a randomised backtracking search; a dead end
// restarts the whole draw with the same rng running on, so a seed always
// produces the same fixture.
// `byes` is one array of team names per round (empty when nobody has one).
function generatePairings(teams, rounds, rng, scfg, byes, fixed) {
  const n = teams.length;
  const pairKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const onBye = (byes || []).map(list => new Set((list || []).map(t => teams.indexOf(t))));
  // Staples: which pairs are placed in which rounds.
  const forcedAt = Array.from({ length: rounds }, () => []);
  const forcedRounds = {};                     // pairKey -> [round, ...]
  (fixed || []).forEach(f => {
    const i = teams.indexOf(f.a), j = teams.indexOf(f.b);
    forcedAt[f.r].push([i, j]);
    (forcedRounds[pairKey(i, j)] = forcedRounds[pairKey(i, j)] || []).push(f.r);
  });
  const forcedAfter = (k, r) => (forcedRounds[k] || []).filter(R => R > r).length;
  const twice = new Set(pairsPresent(teams, scfg.twice).map(([a, b]) => pairKey(teams.indexOf(a), teams.indexOf(b))));
  const need = k => (twice.has(k) ? 2 : 1);
  // Games a side still has to play from round r on, round r included.
  const playsFrom = [];
  for (let r = rounds; r >= 0; r--) {
    playsFrom[r] = teams.map((_, i) => r === rounds ? 0
      : playsFrom[r + 1][i] + ((onBye[r] && onBye[r].has(i)) ? 0 : 1));
  }

  for (let attempt = 0; attempt < 2000; attempt++) {
    const meetings = {};                       // pairKey -> [round, ...]
    const out = [];
    let failed = false;

    for (let r = 0; r < rounds && !failed; r++) {
      const left = i => playsFrom[r][i];       // games left, this one included
      // Meetings a pair still owes beyond the staples already placed for it
      // later on: one for a pair yet to meet, two for an unmet `twice` pair.
      const owes = (i, j) => {
        const k = pairKey(i, j);
        return Math.max(0, need(k) - (meetings[k] || []).length - forcedAfter(k, r));
      };
      const owed = teams.map((_, i) => {
        let c = 0;
        for (let j = 0; j < n; j++) if (j !== i) c += owes(i, j);
        return c;
      });
      // Staples still to come take games too.
      const booked = teams.map((_, i) => {
        let c = 0;
        for (let R = r + 1; R < rounds; R++) forcedAt[R].forEach(([a, b]) => { if (a === i || b === i) c++; });
        return c;
      });
      const allowed = (i, j) => {
        const k = pairKey(i, j);
        const m = meetings[k] || [];
        if (m.length + forcedAfter(k, r) >= scfg.maxMeetings) return false;
        if (m.length && r - m[m.length - 1] < scfg.rematchGap) return false;
        if ((forcedRounds[k] || []).some(R => R > r && R - r < scfg.rematchGap)) return false;
        // Meeting now and still owing one more needs room for the rematch.
        if (owes(i, j) > 1 && r + scfg.rematchGap > rounds - 1) return false;
        // A side with as many owed games as games left must play one now.
        if (owed[i] + booked[i] >= left(i) && !owes(i, j)) return false;
        if (owed[j] + booked[j] >= left(j) && !owes(i, j)) return false;
        return true;
      };

      // Most constrained side first; partners in a random order that leans
      // toward unmet opponents, harder the fewer rounds are left.
      let budget = 4000;
      // Sides on the bye sit this round out; staples are placed first.
      const used = teams.map((_, i) => !!(onBye[r] && onBye[r].has(i)));
      const pairs = [];
      for (const [i, j] of forcedAt[r]) {
        if (used[i] || used[j]) { failed = true; break; }
        used[i] = used[j] = true;
        pairs.push([i, j]);
      }
      if (failed) break;
      const solve = () => {
        if (--budget < 0) return false;
        let pick = -1, best = Infinity;
        for (let i = 0; i < n; i++) {
          if (used[i]) continue;
          let c = 0;
          for (let j = 0; j < n; j++) if (j !== i && !used[j] && allowed(i, j)) c++;
          if (c < best) { best = c; pick = i; }
        }
        if (pick < 0) return true;
        if (best === 0) return false;
        const cands = [];
        for (let j = 0; j < n; j++) {
          if (j === pick || used[j] || !allowed(pick, j)) continue;
          const lean = owes(pick, j) ? (owed[pick] + booked[pick]) / left(pick) : 0;
          cands.push({ j, key: rng() + lean * 1.5 });
        }
        cands.sort((a, b) => b.key - a.key);
        used[pick] = true;
        for (const { j } of cands) {
          used[j] = true;
          pairs.push([pick, j]);
          if (solve()) return true;
          pairs.pop();
          used[j] = false;
        }
        used[pick] = false;
        return false;
      };

      if (!solve()) { failed = true; break; }
      pairs.forEach(([i, j]) => {
        (meetings[pairKey(i, j)] = meetings[pairKey(i, j)] || []).push(r);
      });
      out.push(pairs.map(([i, j]) => [teams[i], teams[j]]));
    }
    if (failed) continue;
    let complete = true;
    for (let i = 0; i < n && complete; i++) {
      for (let j = i + 1; j < n; j++) {
        const k = pairKey(i, j);
        const m = (meetings[k] || []).length;
        if (m < need(k) || (twice.has(k) && m !== 2)) { complete = false; break; }
      }
    }
    if (complete) return out;
  }
  throw new Error('Could not draw a fixture under the rules');
}

// Config pairs whose sides are both in this universe (a test universe with
// made-up names simply has no staples).
function pairsPresent(teams, list) {
  return (list || []).filter(p => teams.includes(p[0]) && teams.includes(p[1]));
}

// This season's staple games, each pinned to a round: a window is drawn
// within. No side gets two staples in one round.
//   [{ a, b, r (0-based), slot }]
function resolveStaples(teams, rng, scfg) {
  const list = (scfg.staples || []).filter(st => teams.includes(st.teams[0]) && teams.includes(st.teams[1]));
  for (let attempt = 0; attempt < 100; attempt++) {
    const out = list.map(st => {
      const lo = st.rounds[0], hi = st.rounds[st.rounds.length - 1];
      const round = lo + Math.floor(rng() * (hi - lo + 1));
      return { a: st.teams[0], b: st.teams[1], r: Math.min(scfg.rounds, Math.max(1, round)) - 1, slot: st.slot || null };
    });
    const clash = out.some((f, i) => out.some((g, j) => j > i && f.r === g.r &&
      [f.a, f.b].some(t => t === g.a || t === g.b)));
    if (!clash) return out;
  }
  throw new Error('Staple games clash');
}

// Who has the bye each round. Every side gets the same number of byes: one
// round in each normal round, bigByeCount in each of byeRounds. Byes are
// dealt so nobody sits out two rounds running.
// A side with a staple game in a round can't have the bye that round.
function scheduleByes(teams, rounds, rng, scfg, fixed) {
  const busy = Array.from({ length: rounds }, () => new Set());
  (fixed || []).forEach(f => { busy[f.r].add(f.a); busy[f.r].add(f.b); });
  const out = Array.from({ length: rounds }, () => []);
  const sizes = teams.length % 2 === 0
    ? out.map((_, r) => (scfg.byeSizes && scfg.byeSizes[r]) || 0)
    : out.map((_, r) => scfg.byeRounds.includes(r) ? scfg.bigByeCount : 1);
  if (!sizes.some(Boolean)) return out;
  const total = sizes.reduce((a, b) => a + b, 0);
  const each = total / teams.length;
  for (let attempt = 0; attempt < 200; attempt++) {
    const left = {};
    teams.forEach(t => { left[t] = each; });
    const res = out.map(() => []);
    let ok = true;
    // Fill the big rounds first: they're the hardest to satisfy.
    const order = sizes.map((n, r) => r).sort((a, b) => sizes[b] - sizes[a] || a - b);
    for (const r of order) {
      const pool = teams.filter(t => left[t] > 0 && !busy[r].has(t) &&
        !(res[r - 1] || []).includes(t) && !(res[r + 1] || []).includes(t));
      if (pool.length < sizes[r]) { ok = false; break; }
      // Sides with the most byes still to take go first, ties at random.
      pool.sort((a, b) => left[b] - left[a] || rng() - 0.5);
      res[r] = pool.slice(0, sizes[r]);
      res[r].forEach(t => left[t]--);
    }
    if (ok && teams.every(t => left[t] === 0)) return res;
  }
  throw new Error('Could not schedule byes');
}

// Home ground, so every side gets exactly half its games at home.
//   - A pair that meets twice has one home game each: the first is a coin
//     toss, the rematch swaps it.
//   - Pairs that meet once form a graph where every side has the same, even
//     number of edges (10 for the AFL). Walking it in closed loops and making
//     each edge's home side the one the walk leaves from gives every side
//     exactly half of them at home — every visit to a side enters once and
//     leaves once.
function assignHomeAway(pairings, teams, rng) {
  const pairKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const count = {};
  pairings.forEach(round => round.forEach(([a, b]) => {
    count[pairKey(a, b)] = (count[pairKey(a, b)] || 0) + 1;
  }));

  const homeOf = {};                       // single meetings: pairKey -> home side
  const adj = {};
  teams.forEach(t => { adj[t] = []; });
  Object.keys(count).forEach(k => {
    if (count[k] !== 1) return;
    const [a, b] = k.split('|');
    adj[a].push(b);
    adj[b].push(a);
  });
  const used = new Set();
  teams.forEach(start => {
    for (;;) {
      const open = adj[start].filter(o => !used.has(pairKey(start, o)));
      if (!open.length) break;
      // One closed walk from `start`, picking unused edges at random.
      let at = start;
      for (;;) {
        const next = adj[at].filter(o => !used.has(pairKey(at, o)));
        if (!next.length) break;
        const to = next[Math.floor(rng() * next.length)];
        used.add(pairKey(at, to));
        homeOf[pairKey(at, to)] = at;
        at = to;
      }
    }
  });

  const firstHome = {};
  return pairings.map(round => round.map(([a, b]) => {
    const k = pairKey(a, b);
    let home;
    if (count[k] === 1) home = homeOf[k];
    else if (firstHome[k]) home = firstHome[k] === a ? b : a;
    else home = firstHome[k] = rng() < 0.5 ? a : b;
    return { home, away: home === a ? b : a };
  }));
}

// Slots. Games between two top-8 sides (by the ranking the season started
// with) take the prime slots in order, best match-up first. Prime slots left
// over go to the best remaining games; everything else is drawn at random.
function assignSlots(round, ranking, rng, scfg) {
  const rank = {};
  ranking.forEach((t, i) => { rank[t] = i; });
  const top8 = g => rank[g.home] < 8 && rank[g.away] < 8;
  const quality = g => rank[g.home] + rank[g.away];

  const all = [];
  scfg.slots.forEach((daySlots, d) => daySlots.forEach((time, s) => all.push({ day: d, slot: s, time })));
  const isPrime = x => scfg.primeSlots.some(([d, s]) => d === x.day && s === x.slot);
  const prime = scfg.primeSlots.map(([d, s]) => all.find(x => x.day === d && x.slot === s));
  const rest = all.filter(x => !isPrime(x));

  const games = round.map(g => Object.assign({}, g));
  // Staples with a slot of their own go first: 'prime' takes the best prime
  // slot, 'last' the round's final game.
  const taken = [];
  // Closest to the end of its morning first: the second-last game of each day.
  const latestFree = () => all.filter(x => !taken.includes(x) && !isPrime(x))
    .sort((a, b) => (scfg.slots[a.day].length - a.slot) - (scfg.slots[b.day].length - b.slot) || a.day - b.day)[0];
  games.forEach(g => {
    if (!g.fixedSlot) return;
    const x = g.fixedSlot === 'prime' ? (prime.find(p => !taken.includes(p)) || latestFree()) : all[all.length - 1];
    Object.assign(g, x, { prime: g.fixedSlot === 'prime' });
    taken.push(x);
    delete g.fixedSlot;
  });
  const open = games.filter(g => g.day == null);
  const primeFree = prime.filter(x => !taken.includes(x));

  const byQuality = open.slice().sort((a, b) => quality(a) - quality(b));
  const primeGames = byQuality.filter(top8).concat(byQuality.filter(g => !top8(g)))
    .slice(0, primeFree.length);
  primeGames.forEach((g, i) => Object.assign(g, primeFree[i], { prime: top8(g) }));

  const others = open.filter(g => !primeGames.includes(g));
  const pool = rest.filter(x => !taken.includes(x));
  others.forEach(g => {
    const k = Math.floor(rng() * pool.length);
    Object.assign(g, pool.splice(k, 1)[0], { prime: false });
  });
  // Fixture order within a round: by day, then time.
  return games.sort((a, b) => a.day - b.day || a.slot - b.slot);
}

// A whole season's plan: fixture, slots, kick-offs. Stored once it's made.
//   { n, day0, ranking, rounds: [[{ home, away, day, slot, time, prime, kickoff }]],
//     byes: [[team, ...] per round], finalsDay0, endDay, scores: {}, finals: {} }
function planSeason(opts) {
  const { sport, teams, n, day0, seed } = opts;
  const cfg = opts.config || UNIVERSE_CONFIG;
  const scfg = withSchedule(leagueCfg(cfg[sport], teams.length), opts.schedule);
  const rng = LS.makeRng(LS.hashKey(seed + '|season' + n + '|fixture'));
  // Season 1 has no ladder to rank by yet, so its prime-time ranking comes
  // from the starting talent, or is drawn when everyone starts level.
  const shuffled = teams.slice().sort(() => rng() - 0.5);
  const overall = t => opts.seeds && opts.seeds[t] ? opts.seeds[t].att + opts.seeds[t].def : 0;
  const ranking = opts.ranking || shuffled.sort((a, b) => overall(b) - overall(a));

  const staples = resolveStaples(teams, rng, scfg);
  const byes = scheduleByes(teams, scfg.rounds, rng, scfg, staples);
  const pairings = generatePairings(teams, scfg.rounds, rng, scfg, byes, staples);
  const home = assignHomeAway(pairings, teams, rng);
  // Tag the staples so the slots can find them.
  staples.forEach(f => {
    const g = home[f.r].find(x => (x.home === f.a && x.away === f.b) || (x.home === f.b && x.away === f.a));
    g.staple = true;
    if (f.slot) g.fixedSlot = f.slot;
  });
  const test = !!opts.test;
  const gap = testGap(scfg);
  const rounds = home.map((round, r) =>
    assignSlots(round, ranking, rng, scfg).map(g => {
      const dayIdx = r * scfg.daysPerRound + g.day;
      // Test mode: the whole round bounces together.
      const kickoff = test ? day0 + r * gap : slotMs(day0 + dayIdx * DAY_MS, g.time);
      return Object.assign(g, { dayIdx, kickoff });
    }));

  const finalsDay0 = scfg.rounds * scfg.daysPerRound;
  const endDay = finalsDay0 + scfg.finals.length;            // first day after the grand final
  const season = {
    n, day0, ranking, rounds, byes, finalsDay0, endDay,
    nextDay0: test ? day0 + (scfg.rounds + scfg.finals.length) * gap + 5 * MIN_MS
      : day0 + (endDay + scfg.offSeasonDays) * DAY_MS,
    scores: {}, finals: {},
  };
  if (!test) season.offDays = scfg.offSeasonDays;
  if (test) season.test = true;
  // Own kick-off times: rounds may not be the config's length (see roundStart).
  if (opts.schedule && !test) season.roundDays = rounds.map((_, r) => r * scfg.daysPerRound).concat([finalsDay0]);
  if (opts.seeds) season.seeds = opts.seeds;
  if (opts.clubs) season.clubs = opts.clubs;
  if (opts.consistency) season.consistency = opts.consistency;
  if (opts.offseason) season.offseason = opts.offseason;
  return season;
}

// ============================================================
// TALENT — clubs, their lists and their coaches, season to season
// ============================================================
// Each season stores every club's state:
//
//   season.clubs[team] = { base: {att, def}, stage, stageLeft, coach, carry }
//   season.seeds[team] = {att, def}      its TRUE strength for the season
//   season.offseason   = [event, ...]    what happened to get here
//
// `base` is the list: what the players are worth. The seed adds the coach and
// anything that only lasts a season (an injury, a new coach's honeymoon). The
// seed is what every game is simulated from, and it holds for the whole
// season — a lucky month doesn't make a club better (see simConfig: K is 0).
//
// Between seasons a club's list moves with its stage (a rebuild comes good,
// a peak list ages out), the bottom sides get draft help, coaches get sacked
// or re-signed, and a few moves — trades, free agents, retirements, injuries —
// are drawn from each club's situation. All of it comes from the universe's
// seed, so the same universe always tells the same story.
const STAGES = ['rebuilding', 'emerging', 'contending', 'peak', 'ageing'];
const STAGE_NAMES = { rebuilding: 'Rebuilding', emerging: 'Emerging', contending: 'Contending', peak: 'Peak', ageing: 'Ageing' };

function clampTalent(v) {
  const c = LS.SIM_CONFIG.common;
  return Math.max(c.RATING_FLOOR, Math.min(c.RATING_CEIL, v));
}
function roundTalent(v) { return Math.round(clampTalent(v) * 10) / 10; }
function round1(v) { return Math.round(v * 10) / 10; }
function between(rng, lo, hi) { return lo + rng() * (hi - lo); }
function pickOf(rng, list) { return list[Math.min(list.length - 1, Math.floor(rng() * list.length))]; }
function talentCfg(cfg) { return (cfg || UNIVERSE_CONFIG).talent; }
function possessive(name) { return /s$/i.test(name) ? name + "'" : name + "'s"; }

// Consistency levels, most volatile first.
function consistencyLevels() { return Object.keys(LS.SIM_CONFIG.common.consistency); }
function drawConsistency(rng, tc) {
  const w = tc.consistencyWeights;
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let x = rng() * total;
  for (const k of consistencyLevels()) { x -= w[k] || 0; if (x < 0) return k; }
  return LS.SIM_CONFIG.common.DEFAULT_CONSISTENCY;
}
function startingConsistency(teams, seed, cfg) {
  const tc = talentCfg(cfg);
  const rng = LS.makeRng(LS.hashKey(seed + '|consistency'));
  const out = {};
  teams.forEach(t => { out[t] = drawConsistency(rng, tc); });
  return out;
}
// The sim's per-side noise multipliers for a season. A season from before
// consistency existed has none, so everyone plays balanced.
function volatilityOf(season) {
  const table = LS.SIM_CONFIG.common.consistency;
  const out = {};
  Object.keys(season.consistency || {}).forEach(t => {
    const m = table[season.consistency[t]];
    if (m != null) out[t] = m;
  });
  return out;
}

// Season 1's strength for one of the built-in starts. 'level' puts everyone
// on the mean; 'random' spreads them out. (A real-world start comes from the
// predictor's own ratings, so the screen passes those in itself.)
function startingTalent(teams, preset, seed, cfg) {
  const tc = talentCfg(cfg);
  const mean = LS.SIM_CONFIG.common.MEAN;
  const rng = LS.makeRng(LS.hashKey(seed + '|start'));
  const out = {};
  teams.forEach(t => {
    if (preset === 'random') {
      // Mostly how good the list is, a little of how it's split.
      const base = LS.gaussian(rng, 0, tc.randomSpread * 0.85);
      out[t] = {
        att: roundTalent(mean + base + LS.gaussian(rng, 0, tc.randomSpread * 0.5)),
        def: roundTalent(mean + base + LS.gaussian(rng, 0, tc.randomSpread * 0.5)),
      };
    } else {
      out[t] = { att: mean, def: mean };
    }
  });
  return out;
}

// ---------- the real world ----------
// The 2026 final home-and-away ladders (Wikipedia, 2026 AFL season and 2026
// NRL season pages, read October 2026): games, points for, points against.
// realWorldTalent() turns them into a 'Real world' start.
const REAL_WORLD = {
  afl: {
    season: 2026, premiers: 'Brisbane Lions',
    ladder: [
      ['Fremantle', 23, 2286, 1666], ['Sydney', 23, 2543, 1869], ['Brisbane Lions', 23, 2499, 2054],
      ['Hawthorn', 23, 2260, 1881], ['Geelong Cats', 23, 2355, 1925], ['Adelaide', 23, 2169, 1849],
      ['Melbourne', 23, 2301, 2099], ['Western Bulldogs', 23, 1901, 1992], ['Collingwood', 23, 2021, 1974],
      ['Carlton', 23, 2007, 1978], ['St Kilda', 23, 2030, 1974], ['GWS Giants', 23, 2073, 2095],
      ['Gold Coast Suns', 23, 2011, 2128], ['North Melbourne', 23, 1932, 2175], ['Port Adelaide', 23, 1804, 2048],
      ['West Coast Eagles', 23, 1615, 2333], ['Richmond', 23, 1483, 2373], ['Essendon', 23, 1601, 2478],
    ],
  },
  nrl: {
    season: 2026, premiers: 'Roosters',
    ladder: [
      ['Panthers', 24, 683, 347], ['Warriors', 24, 728, 418], ['Dolphins', 24, 662, 506],
      ['Roosters', 24, 619, 501], ['Sharks', 24, 672, 523], ['Rabbitohs', 24, 694, 581],
      ['Knights', 24, 633, 591], ['Cowboys', 24, 568, 652], ['Sea Eagles', 24, 623, 524],
      ['Storm', 24, 594, 576], ['Raiders', 24, 581, 626], ['Bulldogs', 24, 476, 536],
      ['Eels', 24, 497, 678], ['Broncos', 24, 471, 677], ['Wests Tigers', 24, 445, 699],
      ['Titans', 24, 477, 663], ['Dragons', 24, 392, 717],
      // The Perth Bears had no 2026 season (they join in 2027). A made-up
      // line for a new side, near the bottom: 20 a game for, 26.5 against.
      ['Bears', 24, 480, 636],
    ],
  },
  // The final 2026 table (Wikipedia, 2026 Super Rugby Pacific season, read
  // December 2026).
  super: {
    season: 2026, premiers: 'Hurricanes',
    note: 'The Rebels are rated on 2024, their last season.',
    ladder: [
      ['Hurricanes', 14, 562, 298], ['Chiefs', 14, 515, 325], ['Crusaders', 14, 488, 388],
      ['Blues', 14, 456, 412], ['Reds', 14, 364, 386], ['Brumbies', 14, 402, 373],
      ['Western Force', 14, 358, 383], ['Waratahs', 14, 353, 402], ['Highlanders', 14, 327, 424],
      ['Fijian Drua', 14, 330, 473], ['Moana Pasifika', 14, 276, 567],
      // The Rebels folded after 2024: their line from that season.
      ['Melbourne Rebels', 14, 341, 488],
    ],
  },
};
// Attack from points scored a game, defence from points conceded, each
// against the league average and turned into rating points at the scoreboard
// rate Universe plays at (so a club rated this way would score and concede
// what it really did), then pulled part of the way back to the pack, as a
// new season does. Clubs missing from the table start on the mean.
//   -> { team: { att, def } } or null if there's no table for the sport
function realWorldTalent(sport, teams, cfg) {
  const rw = REAL_WORLD[sport];
  if (!rw) return null;
  const c = cfg || UNIVERSE_CONFIG;
  const W = (c[sport].sim && c[sport].sim.W) || LS.SIM_CONFIG[sport].W;
  const keep = talentCfg(c).realRegression;
  const mean = LS.SIM_CONFIG.common.MEAN;
  const rows = rw.ladder.map(([team, p, pf, pa]) => ({ team, f: pf / p, a: pa / p }));
  const avg = rows.reduce((x, r) => x + r.f, 0) / rows.length;
  const out = {};
  teams.forEach(t => {
    const r = rows.find(x => x.team === t);
    out[t] = r ? {
      att: roundTalent(mean + keep * (r.f - avg) / W),
      def: roundTalent(mean + keep * (avg - r.a) / W),
    } : { att: mean, def: mean };
  });
  return out;
}

// ---------- coaches ----------
const COACH_FIRST = ['Adam', 'Ben', 'Brett', 'Chris', 'Craig', 'Damien', 'Dean', 'Gary', 'Glenn', 'Grant',
  'Jason', 'Jeff', 'John', 'Justin', 'Kane', 'Leon', 'Luke', 'Mark', 'Matt', 'Michael', 'Nathan', 'Neil',
  'Paul', 'Peter', 'Rhys', 'Ross', 'Scott', 'Shane', 'Simon', 'Steve', 'Todd', 'Trent', 'Wayne'];
const COACH_LAST = ['Barker', 'Bourke', 'Calder', 'Carey', 'Dalton', 'Doyle', 'Ellis', 'Fenwick', 'Gale',
  'Hadley', 'Harding', 'Hogan', 'Keogh', 'Lander', 'Maddox', 'Marsh', 'McAlister', 'Nolan', 'Oakes',
  'Pearce', 'Quinlan', 'Rafferty', 'Rowe', 'Sheedy', 'Thorne', 'Toohey', 'Vance', 'Walsh', 'Whitford', 'Yates'];
// `taken` is the names already in jobs, so no two clubs share a coach.
function newCoach(rng, tc, taken) {
  let name;
  do { name = pickOf(rng, COACH_FIRST) + ' ' + pickOf(rng, COACH_LAST); } while (taken && taken.has(name));
  if (taken) taken.add(name);
  return {
    name,
    q: round1(Math.max(-3, Math.min(3, LS.gaussian(rng, 0, tc.coachSpread)))),
    years: 1, contract: 2 + Math.floor(rng() * 3), finishes: [],
  };
}
// A coach's word, from quality.
function coachGrade(q) {
  return q >= 1.6 ? 'Elite' : q >= 0.6 ? 'Good' : q > -0.6 ? 'Average' : q > -1.6 ? 'Poor' : 'Out of his depth';
}
// What the coach adds on top of the list this season.
function coachEffect(coach, tc) {
  return coach.q * tc.coachWeight + (coach.years === 1 ? tc.honeymoon : 0);
}

// ---------- season 1 ----------
// Stage from where a club sits: the best are at their peak or contending, the
// worst rebuilding or ageing, the middle either side of it. A stage the screen
// hands in (Edit clubs) wins.
function stageForRank(rng, p) {
  const opts = p < 0.2 ? ['peak', 'contending'] : p < 0.45 ? ['contending', 'emerging', 'peak']
    : p < 0.7 ? ['emerging', 'ageing', 'contending'] : ['rebuilding', 'ageing', 'emerging'];
  return pickOf(rng, opts);
}
function stageYears(rng, tc, stage) {
  const [lo, hi] = tc.stages[stage].years;
  return lo + Math.floor(rng() * (hi - lo + 1));
}
// Clubs for season 1, built so each club's seed is exactly the strength it
// was started on: the list is the seed less the coach.
//   given: { team: { stage } } from the start screen, optional
function startingClubs(teams, seeds, seed, cfg, given) {
  const tc = talentCfg(cfg);
  const rng = LS.makeRng(LS.hashKey(seed + '|clubs'));
  const order = teams.slice().sort((a, b) => (seeds[b].att + seeds[b].def) - (seeds[a].att + seeds[a].def));
  const clubs = {};
  const taken = new Set();
  order.forEach((t, i) => {
    const want = given && given[t] && given[t].stage;
    const stage = STAGES.indexOf(want) >= 0 ? want : stageForRank(rng, i / Math.max(1, teams.length - 1));
    const coach = newCoach(rng, tc, taken);
    // A coach already in the job: somewhere into his tenure, no honeymoon.
    coach.years = 2 + Math.floor(rng() * 4);
    coach.contract = 1 + Math.floor(rng() * 3);
    const ce = coachEffect(coach, tc);
    clubs[t] = {
      base: { att: round1(seeds[t].att - ce), def: round1(seeds[t].def - ce) },
      stage, stageLeft: stageYears(rng, tc, stage), coach, carry: { att: 0, def: 0 },
    };
  });
  return clubs;
}
// A season from before clubs existed: work them out from its seeds.
function clubsFromSeeds(universe, season) {
  const seeds = {};
  teamsIn(universe, season).forEach(t => { seeds[t] = LS.normRating(season.seeds && season.seeds[t], LS.SIM_CONFIG.common); });
  return startingClubs(teamsIn(universe, season), seeds, seasonKeyOf(universe, season.n), universe.config);
}

// ---------- the off-season ----------
// Words for the part of the ground a move touches.
const POSITIONS = {
  afl: { att: ['key forward', 'small forward', 'midfielder', 'ruckman'], def: ['key defender', 'half-back', 'tagger', 'inside midfielder'] },
  nrl: { att: ['halfback', 'five-eighth', 'fullback', 'centre'], def: ['prop', 'lock', 'back-rower', 'hooker'] },
  super: { att: ['fly-half', 'halfback', 'winger', 'fullback'], def: ['openside flanker', 'lock', 'prop', 'number eight'] },
  nba: { att: ['point guard', 'shooting guard', 'scoring wing', 'sixth man'], def: ['centre', 'power forward', 'defensive wing', 'rim protector'] },
};

// The next season's clubs, seeds, consistency and off-season story, from the
// season just finished.
function nextTalent(universe, prev) {
  const tc = talentCfg(universe.config);
  const mean = LS.SIM_CONFIG.common.MEAN;
  const rng = LS.makeRng(LS.hashKey(seasonKeyOf(universe, prev.n + 1) + '|talent'));
  const teams = teamsIn(universe, prev);
  const ladder = prev.finalLadder || ladderAt(universe, prev, Infinity).map(x => x.team);
  const pos = t => ladder.indexOf(t);            // 0 = minor premier
  const was = prev.clubs || clubsFromSeeds(universe, prev);
  const pp = POSITIONS[codeOf(universe)] || POSITIONS.afl;
  const events = [];
  const clubs = {};
  const once = {};                               // this season only
  teams.forEach(t => {
    const c = was[t];
    clubs[t] = {
      base: { att: c.base.att, def: c.base.def }, stage: c.stage, stageLeft: c.stageLeft,
      coach: Object.assign({}, c.coach, { finishes: (c.coach.finishes || []).slice() }),
      carry: { att: 0, def: 0 },
    };
    once[t] = { att: 0, def: 0 };
  });
  const add = (obj, side, v) => { obj[side] += v; };
  const sideOf = () => (rng() < 0.5 ? 'att' : 'def');
  const word = side => pickOf(rng, pp[side]);

  teams.forEach(t => {
    const c = clubs[t], prior = was[t];
    // Last year's deferred moves land: picks mature, old recruits fade.
    add(c.base, 'att', prior.carry ? prior.carry.att : 0);
    add(c.base, 'def', prior.carry ? prior.carry.def : 0);
    // The list drifts back toward the pack a little, then moves with its stage.
    const st = tc.stages[c.stage];
    const shared = st.drift + LS.gaussian(rng, 0, tc.noise);
    ['att', 'def'].forEach(k => {
      c.base[k] = mean + tc.regression * (c.base[k] - mean) + shared + LS.gaussian(rng, 0, tc.own);
    });
  });

  // Draft help for the bottom of the ladder.
  ladder.slice(-tc.draft.length).reverse().forEach((t, i) => {
    const v = tc.draft[i];
    const split = between(rng, 0.3, 0.7);
    clubs[t].base.att += v * 2 * split;
    clubs[t].base.def += v * 2 * (1 - split);
    if (i === 0) events.push({ team: t, kind: 'draft', text: `${t} hold the number one draft pick` });
  });

  // Stages move on. A club whose list has clearly outgrown (or fallen below)
  // its stage jumps ahead rather than waiting it out.
  teams.forEach(t => {
    const c = clubs[t];
    const ov = (c.base.att + c.base.def) / 2;
    const from = c.stage;
    c.stageLeft--;
    if (c.stage === 'ageing' && ov < mean - tc.stageJump) c.stageLeft = 0;
    if ((c.stage === 'rebuilding' || c.stage === 'emerging') && ov > mean + tc.stageJump) c.stageLeft = 0;
    if (c.stageLeft <= 0) {
      let next = STAGES[(STAGES.indexOf(c.stage) + 1) % STAGES.length];
      // A rebuild that's come good fast skips straight to contending; a
      // contender that's fallen away goes back to the start.
      if (c.stage === 'rebuilding' && ov > mean + tc.stageJump) next = 'contending';
      if (c.stage === 'contending' && ov < mean - tc.stageJump) next = 'rebuilding';
      c.stage = next;
      c.stageLeft = stageYears(rng, tc, next);
    }
    if (c.stage !== from && (c.stage === 'peak' || c.stage === 'rebuilding')) {
      const say = { peak: `${t} enter their premiership window`, rebuilding: `${t} begin a rebuild` };
      events.push({ team: t, kind: 'stage', text: say[c.stage] });
    }
  });

  // Coaches: the season's finish goes on the record, then the board decides.
  const taken = new Set(teams.map(t => clubs[t].coach.name));
  teams.forEach(t => {
    const c = clubs[t];
    const co = c.coach;
    co.finishes = co.finishes.concat([pos(t)]).slice(-3);
    const bottom = p => p >= teams.length - 6;
    const poorRun = co.finishes.filter(bottom).length >= 2;
    let leaves = null;
    if (co.years >= 2 && (pos(t) >= teams.length - 3 || poorRun) && rng() < 0.75) leaves = 'sacked';
    else if (co.contract <= 1) {
      // Out of contract: a winner or a good coach is kept, most others go.
      const keep = pos(t) < teams.length / 2 || co.q > 0.5 ? 0.85 : 0.3;
      if (rng() > keep) leaves = 'not renewed';
    } else if (co.years >= 8 && rng() < 0.15) leaves = 'retires';
    if (leaves) {
      taken.delete(co.name);
      const fresh = newCoach(rng, tc, taken);
      const tenure = `${co.years} season${co.years === 1 ? '' : 's'}`;
      const text = leaves === 'sacked' ? `${t} sack ${co.name} after ${tenure}; ${fresh.name} takes over`
        : leaves === 'retires' ? `${co.name} retires after ${tenure} at ${t}; ${fresh.name} takes over`
        : `${t} let ${co.name} go after ${tenure}; ${fresh.name} takes over`;
      events.push({ team: t, kind: 'coach', text });
      c.coach = fresh;
    } else {
      co.years++;
      co.contract = co.contract <= 1 ? 2 + Math.floor(rng() * 2) : co.contract - 1;
    }
  });

  // Moves, drawn from each club's situation. At most two per club.
  const moves = {};
  teams.forEach(t => { moves[t] = 0; });
  const can = t => moves[t] < 2;
  const r = tc.moveRate;
  const sellers = () => teams.filter(t => can(t) && (clubs[t].stage === 'rebuilding' || clubs[t].stage === 'ageing'));
  teams.slice().sort(() => rng() - 0.5).forEach(t => {
    const c = clubs[t];
    if (!can(t)) return;
    const s = c.stage;
    // Contenders buy experience from clubs heading the other way: better now,
    // worse once he's past it. The seller gets picks that mature next year.
    if ((s === 'contending' || s === 'peak') && rng() < 0.45 * r) {
      const from = sellers().filter(x => x !== t);
      if (from.length) {
        const o = pickOf(rng, from), side = sideOf(), v = between(rng, 1.5, 3);
        add(c.base, side, v); add(c.carry, side, -v * 0.6);
        add(clubs[o].base, side, -v * 0.6); add(clubs[o].carry, side, v * 0.8);
        moves[t]++; moves[o]++;
        events.push({ team: t, other: o, kind: 'trade', side, v, text: `${t} trade for ${possessive(o)} experienced ${word(side)}; ${o} take picks` });
        return;
      }
    }
    if ((s === 'ageing' || s === 'peak') && rng() < (s === 'ageing' ? 0.5 : 0.2) * r) {
      const side = sideOf(), v = between(rng, 1.5, 3.5);
      add(c.base, side, -v); moves[t]++;
      events.push({ team: t, kind: 'retire', side, v: -v, text: `${t} lose a champion ${word(side)} to retirement` });
    }
    if (can(t) && (s === 'rebuilding' || s === 'emerging') && rng() < 0.3 * r) {
      const side = sideOf(), v = between(rng, 1, 2.5);
      add(c.base, side, v); moves[t]++;
      events.push({ team: t, kind: 'breakout', side, v, text: `A young ${word(side)} is ready to break out at ${t}` });
    }
    if (can(t) && s !== 'rebuilding' && rng() < 0.12 * r) {
      // Free agency: a player walks out of a club for one with a better shot.
      const from = teams.filter(x => x !== t && can(x) && pos(x) > pos(t));
      if (from.length) {
        const o = pickOf(rng, from), side = sideOf(), v = between(rng, 1, 2.5);
        add(c.base, side, v); add(clubs[o].base, side, -v * 0.8);
        moves[t]++; moves[o]++;
        events.push({ team: t, other: o, kind: 'free-agent', side, v, text: `${possessive(o)} ${word(side)} walks out to join ${t} as a free agent` });
      }
    }
    if (can(t) && rng() < 0.1 * r) {
      const side = sideOf(), v = between(rng, 1.5, 3);
      add(once[t], side, -v); moves[t]++;
      events.push({ team: t, kind: 'injury', side, v: -v, text: `${t} lose their star ${word(side)} to a knee injury for the season` });
    }
  });

  // The salary cap, in effect: the league as a whole stays centred on the
  // mean, so the cycle moves clubs against each other rather than lifting or
  // sinking everyone.
  ['att', 'def'].forEach(k => {
    const shift = mean - teams.reduce((a, t) => a + clubs[t].base[k], 0) / teams.length;
    teams.forEach(t => { clubs[t].base[k] += shift; });
  });

  // The seeds: list + coach + this season only.
  const seeds = {};
  teams.forEach(t => {
    const c = clubs[t];
    c.base = { att: round1(clampTalent(c.base.att)), def: round1(clampTalent(c.base.def)) };
    c.carry = { att: round1(c.carry.att), def: round1(c.carry.def) };
    const ce = coachEffect(c.coach, tc);
    seeds[t] = { att: roundTalent(c.base.att + ce + once[t].att), def: roundTalent(c.base.def + ce + once[t].def) };
  });

  // Consistency mostly holds; now and then a side steadies or loses its way.
  // Drawn from its own stream so it never disturbs anything above.
  const levels = consistencyLevels();
  const crng = LS.makeRng(LS.hashKey(seasonKeyOf(universe, prev.n + 1) + '|consistency'));
  const consistency = {};
  teams.forEach(t => {
    let i = levels.indexOf((prev.consistency && prev.consistency[t]) || LS.SIM_CONFIG.common.DEFAULT_CONSISTENCY);
    // A shift leans back toward the middle two times in three, so the
    // extremes stay rare instead of collecting the sides that wander there.
    if (crng() < tc.consistencyShift) {
      const mid = (levels.length - 1) / 2;
      const toMid = i < mid ? 1 : i > mid ? -1 : (crng() < 0.5 ? -1 : 1);
      i += crng() < (i === mid ? 1 : 2 / 3) ? toMid : -toMid;
    }
    consistency[t] = levels[Math.max(0, Math.min(levels.length - 1, i))];
  });

  // Coaching news first, then the big moves, then the rest.
  const order = { coach: 0, draft: 1, trade: 2, 'free-agent': 3, retire: 4, injury: 5, breakout: 6, stage: 7 };
  events.sort((a, b) => order[a.kind] - order[b.kind]);
  return { seeds, clubs, consistency, offseason: events };
}

// ---------- new clubs ----------
// Real clubs that came into a competition after a league began. A league of
// the real clubs (one with the Broncos in it, not renamed sides) takes each in
// at its next season: a new coach, an emerging list, rated about a quarter of
// the way up the league, as a new side usually is.
const EXPANSION = { nrl: ['Bears'] };
function joinNewClubs(universe, n, talent) {
  const add = (EXPANSION[universe.sport] || []).filter(t => !universe.teams.includes(t));
  if (!add.length || !universe.teams.includes('Broncos')) return [];
  const tc = talentCfg(universe.config);
  const rng = LS.makeRng(LS.hashKey(seasonKeyOf(universe, n) + '|expansion'));
  const taken = new Set(Object.values(talent.clubs).map(c => c.coach.name));
  const byOverall = universe.teams.map(t => talent.seeds[t]).sort((a, b) => (a.att + a.def) - (b.att + b.def));
  const low = byOverall[Math.floor(byOverall.length / 4)];
  add.forEach(t => {
    const coach = newCoach(rng, tc, taken);
    const ce = coachEffect(coach, tc);
    const seed = { att: roundTalent(low.att), def: roundTalent(low.def) };
    talent.seeds[t] = seed;
    talent.clubs[t] = {
      base: { att: round1(seed.att - ce), def: round1(seed.def - ce) },
      stage: 'emerging', stageLeft: stageYears(rng, tc, 'emerging'), coach, carry: { att: 0, def: 0 },
    };
    talent.consistency[t] = drawConsistency(rng, tc);
    talent.offseason.unshift({ team: t, kind: 'coach', text: `${t} join the competition, with ${coach.name} as their first coach` });
    universe.teams.push(t);
    (universe.joined = universe.joined || {})[t] = n;
  });
  // Kick-off times set for the old number of clubs may be a game short.
  if (universe.schedule && scheduleProblem(universe, universe.schedule.slots)) delete universe.schedule;
  return add;
}

// Form: every side's strength moved by its results, as the predictor would
// rate it. It never feeds back into the games — it's the "how they're going"
// line on the Teams tab. Only games over by nowMs count (a result is decided
// at the round's first kick-off, well before it's shown).
function seasonEndRatings(universe, season, nowMs) {
  const eng = asEngineSeason(universe, season);
  const rounds = eng.rounds.slice();
  const over = g => nowMs == null || g.kickoff + universe.config[universe.sport].maxGameMins * MIN_MS <= nowMs;
  const scores = {};
  season.rounds.forEach((round, r) => round.forEach((g, i) => {
    const k = LS.scoreKey(r, i);
    if (eng.scores[k] && over(g)) scores[k] = eng.scores[k];
  }));
  const finals = Object.values(season.finals || {}).filter(f => f.score && over(f));
  if (finals.length) {
    const r = rounds.length;
    rounds.push(finals.map(f => ({ home: f.home, away: f.away })));
    finals.forEach((f, i) => { scores[LS.scoreKey(r, i)] = f.score; });
  }
  return LS.computeRatings({
    teams: teamsIn(universe, season), rounds, scores, seeds: season.seeds || {},
    config: formConfig(universe), sport: codeOf(universe),
  }).current;
}

// How far each side's results have strayed from what its strength said, game
// by game: the spread of (actual margin − expected margin). A small number is
// a side that does what it should week to week; a big one is all over the
// place. Only games over by nowMs count. { team: { games, swing } }
function consistencyStats(universe, season, nowMs) {
  const config = simConfig(universe);
  const common = config.common;
  const cfg = config[codeOf(universe)];
  const eng = asEngineSeason(universe, season);
  const maxMs = universe.config[universe.sport].maxGameMins * MIN_MS;
  const rate = t => LS.normRating(season.seeds && season.seeds[t], common);
  const miss = {};
  teamsIn(universe, season).forEach(t => { miss[t] = []; });
  season.rounds.forEach((round, r) => round.forEach((g, i) => {
    const sc = eng.scores[LS.scoreKey(r, i)];
    if (!sc || (nowMs != null && g.kickoff + maxMs > nowMs)) return;
    const H = rate(g.home), A = rate(g.away);
    const exp = LS.expectedScore(cfg, common, H, A, true) - LS.expectedScore(cfg, common, A, H, false);
    const d = (sc.home - sc.away) - exp;
    miss[g.home].push(d);
    miss[g.away].push(-d);
  }));
  const out = {};
  teamsIn(universe, season).forEach(t => {
    const xs = miss[t];
    out[t] = { games: xs.length, swing: xs.length ? Math.sqrt(xs.reduce((a, x) => a + x * x, 0) / xs.length) : null };
  });
  return out;
}

// Each club at a glance, for the Teams tab.
//   { team: { att, def, overall, form, formAtt, formDef, formOverall, startRank,
//             stage, stageName, coach, coachGrade, consistency, swing, games, events } }
// att/def/overall are its true strength this season; formAtt/formDef/
// formOverall are that strength moved by its results (the predictor's way of
// rating it), and form is how far above (+) or below (−) the strength that is.
// startRank is where its strength ranked it before Round 1.
function talentView(universe, season, nowMs) {
  const common = LS.SIM_CONFIG.common;
  const tc = talentCfg(universe.config);
  const now = seasonEndRatings(universe, season, nowMs);
  const stats = consistencyStats(universe, season, nowMs);
  const clubs = season.clubs || clubsFromSeeds(universe, season);
  const seedOf = t => LS.normRating(season.seeds && season.seeds[t], common);
  const startOrder = teamsIn(universe, season).slice().sort((a, b) =>
    (seedOf(b).att + seedOf(b).def) - (seedOf(a).att + seedOf(a).def));
  const out = {};
  teamsIn(universe, season).forEach(t => {
    const s = seedOf(t);
    const r = now[t] || s;
    const overall = (s.att + s.def) / 2;
    const c = clubs[t];
    out[t] = {
      att: s.att, def: s.def, overall, form: (r.att + r.def) / 2 - overall,
      formAtt: r.att, formDef: r.def, formOverall: (r.att + r.def) / 2,
      startRank: startOrder.indexOf(t) + 1,
      stage: c.stage, stageName: STAGE_NAMES[c.stage],
      coach: c.coach, coachGrade: coachGrade(c.coach.q), coachEffect: coachEffect(c.coach, tc),
      list: (c.base.att + c.base.def) / 2,
      consistency: (season.consistency && season.consistency[t]) || common.DEFAULT_CONSISTENCY,
      swing: stats[t].swing, games: stats[t].games,
      events: (season.offseason || []).filter(e => e.team === t || e.other === t),
    };
  });
  return out;
}

// ============================================================
// GAME CLOCK — where a game is at a given moment
// ============================================================
// The timeline's periods run back to back in real time with the breaks
// between them: an AFL game is four quarters of 28-35 minutes plus 2/5/2
// minutes of breaks, a little over two hours all up.
function realDurationMs(tl, scfg) {
  let ms = 0;
  tl.periods.forEach((p, i) => {
    ms += p.len * 1000;
    if (i < tl.periods.length - 1) ms += (scfg.breaks[i] || 0) * MIN_MS;
  });
  return ms;
}
// Upper bound on any game's length, for skipping timelines on games that
// are long finished: four 35-minute quarters plus the breaks.
function maxDurationMs(scfg) {
  return scfg.maxGameMins * MIN_MS;
}

//   { status: 'upcoming', startsInMs }
//   { status: 'live', t, period, clock }        clock = seconds into the period
//   { status: 'break', t, label }               label from breakLabels: 'QT', 'HT'...
//   { status: 'final', t: 1 }
function gameStatusAt(tl, kickoff, nowMs, scfg) {
  if (nowMs < kickoff) return { status: 'upcoming', startsInMs: kickoff - nowMs };
  let at = kickoff;
  const labels = scfg.breakLabels || [];
  for (let i = 0; i < tl.periods.length; i++) {
    const p = tl.periods[i];
    const end = at + p.len * 1000;
    if (nowMs < end) {
      const clock = Math.floor((nowMs - at) / 1000);
      return { status: 'live', period: p, clock, t: p.start + (clock / p.len) * (p.end - p.start) };
    }
    at = end;
    if (i < tl.periods.length - 1) {
      const brk = (scfg.breaks[i] || 0) * MIN_MS;
      if (brk && nowMs < at + brk) return { status: 'break', label: labels[i] || 'Break', t: p.end };
      at += brk;
    }
  }
  return { status: 'final', t: 1 };
}

// ============================================================
// RESULTS — decided at kick-off, revealed by the clock
// ============================================================
// The code a league is played under, as sim.js knows it: its own key, bar the
// made-up leagues, which borrow a real one's: Norsk NRL is scored as the NRL,
// Norsk AFL as the AFL.
function codeOf(universe) { return universe.config[universe.sport].code || universe.sport; }
function seasonKeyOf(universe, n) { return universe.id + ':s' + n; }

// The engine config Universe games are simulated with: SIM_CONFIG with the
// sport's `sim` tweaks laid over it, and K at 0 — a club's strength is set
// for the season and results don't move it (they're dice rolls from it).
function simConfig(universe) {
  const base = formConfig(universe);
  return Object.assign({}, base, { common: Object.assign({}, base.common, { K: 0 }) });
}
// The same, with results moving ratings as in the predictor: the Teams tab's
// form line.
function formConfig(universe) {
  const over = universe.config[universe.sport].sim;
  if (!over) return LS.SIM_CONFIG;
  return Object.assign({}, LS.SIM_CONFIG, {
    [codeOf(universe)]: Object.assign({}, LS.SIM_CONFIG[codeOf(universe)], over),
  });
}

// The season in the shape sim.js expects: { teams, rounds, scores }.
function asEngineSeason(universe, season) {
  return {
    teams: teamsIn(universe, season),
    rounds: season.rounds.map(r => r.map(g => ({ home: g.home, away: g.away }))),
    scores: season.scores,
  };
}

// The config a game's worm is dealt with: the predictor's, with momentum
// toned down (see UNIVERSE_CONFIG.flow). Cached per sport.
const flowConfigs = {};
function flowConfig(universe) {
  const fc = universe.config.flow && universe.config.flow[universe.sport];
  if (!fc) return LS.SIM_CONFIG;
  if (!flowConfigs[universe.sport]) {
    const code = codeOf(universe), base = LS.SIM_CONFIG.progression[code];
    flowConfigs[universe.sport] = Object.assign({}, LS.SIM_CONFIG, {
      progression: Object.assign({}, LS.SIM_CONFIG.progression, {
        [code]: Object.assign({}, base, { flowSD: base.flowSD * fc.flowScale, phaseSD: base.phaseSD * fc.flowScale }),
      }),
    });
  }
  return flowConfigs[universe.sport];
}
// How much of a big lead the winner gave back: their biggest lead less the
// final margin (for a draw, the biggest lead either side had).
function leadFade(tl) {
  const last = tl.steps[tl.steps.length - 1];
  const fm = last ? last.home - last.away : 0;
  let hi = 0, lo = 0;
  tl.steps.forEach(st => { const m = st.home - st.away; if (m > hi) hi = m; if (m < lo) lo = m; });
  if (fm > 0) return { peak: hi, drop: hi - fm };
  if (fm < 0) return { peak: -lo, drop: fm - lo };
  return { peak: Math.max(hi, -lo), drop: Math.max(hi, -lo) };
}
// Build a game's worm. Games from UNIVERSE_CONFIG.flow.from on are dealt with
// calmer momentum, and a big lead thrown away is dealt again (a few tries,
// keeping the calmest) unless the game's own roll lets it stand. Older games
// keep the worm they were first shown with.
function steadyTimeline(universe, opts, kickoff) {
  const tl = fadeCheckedTimeline(universe, opts, kickoff);
  const fc = universe.config.flow && universe.config.flow[universe.sport];
  const cb = fc && fc.comeback;
  if (!cb || !(kickoff >= cb.from)) return tl;
  // A comeback too big to believe is dealt again, keeping the smallest if
  // none of the deals is calm enough (see UNIVERSE_CONFIG.flow.super).
  const first = winnerDeficit(tl);
  const key = opts.seasonKey + LS.scoreKey(opts.roundIdx, opts.gameIdx);
  const keep = LS.makeRng(LS.hashKey(key + '|comeback'))() < cb.keep;
  if (first < cb.soft || (keep && first <= cb.max)) return tl;
  let best = tl, least = first;
  for (let k = 0; k < 30 && least >= cb.soft; k++) {
    const next = LS.buildMatchTimeline(Object.assign({}, opts, { config: flowConfig(universe), seasonKey: opts.seasonKey + '~c' + k }));
    const f = leadFade(next), d = winnerDeficit(next);
    if (d < least && !(f.peak >= fc.peak && f.drop >= fc.drop)) { best = next; least = d; }
  }
  return best;
}
// The furthest behind the winner was (for a draw, the furthest either side was).
function winnerDeficit(tl) {
  const last = tl.steps[tl.steps.length - 1];
  const fm = last ? last.home - last.away : 0;
  return tl.steps.reduce((most, st) => {
    const m = st.home - st.away;
    return Math.max(most, fm > 0 ? -m : fm < 0 ? m : Math.abs(m));
  }, 0);
}
function fadeCheckedTimeline(universe, opts, kickoff) {
  const flow = universe.config.flow;
  const fc = flow && flow[universe.sport];
  if (!fc || !(kickoff >= flow.from)) return LS.buildMatchTimeline(Object.assign({ config: LS.SIM_CONFIG }, opts));
  const config = flowConfig(universe);
  const key = opts.seasonKey + LS.scoreKey(opts.roundIdx, opts.gameIdx);
  if (LS.makeRng(LS.hashKey(key + '|fade'))() < fc.keep) return LS.buildMatchTimeline(Object.assign({}, opts, { config }));
  let best = null, bestDrop = Infinity;
  for (let k = 0; k < 8; k++) {
    const tl = LS.buildMatchTimeline(Object.assign({}, opts, { config, seasonKey: opts.seasonKey + (k ? '~' + k : '') }));
    const f = leadFade(tl);
    if (!(f.peak >= fc.peak && f.drop >= fc.drop)) return tl;
    if (f.drop < bestDrop) { best = tl; bestDrop = f.drop; }
  }
  return best;
}

function timelineFor(universe, season, roundIdx, gameIdx) {
  const g = season.rounds[roundIdx][gameIdx];
  const s = season.scores[LS.scoreKey(roundIdx, gameIdx)];
  if (!s) return null;
  return steadyTimeline(universe, {
    sport: codeOf(universe), seasonKey: seasonKeyOf(universe, season.n),
    roundIdx, gameIdx, game: g, score: s,
  }, g.kickoff);
}
function finalTimeline(universe, season, id) {
  const f = season.finals[id];
  if (!f || !f.score) return null;
  // Finals sit after the last round in the score keyspace so their seeds
  // never collide with a home-and-away game's.
  const idx = leagueOf(universe, season).finals.flatMap(s => s.games.map(g => g[0])).indexOf(id);
  return steadyTimeline(universe, {
    sport: codeOf(universe), seasonKey: seasonKeyOf(universe, season.n) + ':F',
    roundIdx: 900, gameIdx: idx, game: f, score: f.score,
  }, f.kickoff);
}

// Simulate any home-and-away round that has reached its first kick-off and
// hasn't been decided yet. Returns true if anything was written.
function decideRounds(universe, season, nowMs) {
  let changed = false;
  for (let r = 0; r < season.rounds.length; r++) {
    const round = season.rounds[r];
    if (nowMs < round[0].kickoff) break;
    if (LS.hasScore(season.scores, r, 0)) continue;
    Object.assign(season.scores, roundResults(universe, season, r));
    changed = true;
  }
  return changed;
}
// Each side's form at round r: how far it has drifted from its seeded
// strength (see UNIVERSE_CONFIG.talent.form), in rating points. Its own rng
// stream, keyed on the season and the club, so it comes out the same however
// often it's worked out.
function formAt(universe, season, team, r) {
  const fc = universe.config[universe.sport].form || talentCfg(universe.config).form;
  if (!fc) return 0;
  const rng = LS.makeRng(LS.hashKey(seasonKeyOf(universe, season.n) + '|form|' + team));
  const arc = LS.gaussian(rng, 0, fc.arc);
  const len = Math.max(1, season.rounds.length - 1);
  let walk = 0;
  for (let i = 1; i <= r; i++) walk = fc.keep * walk + LS.gaussian(rng, 0, fc.step);
  return arc * Math.min(1, r / len) + walk;
}
// The season's seeds with every side's form at round r laid on top. Round r
// past the last round is finals form.
function formSeeds(universe, season, r) {
  const out = {};
  const seeds = season.seeds || {};
  teamsIn(universe, season).forEach(t => {
    const base = LS.normRating(seeds[t], LS.SIM_CONFIG.common);
    const f = formAt(universe, season, t, r);
    out[t] = { att: clampTalent(base.att + f), def: clampTalent(base.def + f) };
  });
  return out;
}
// One round's results. A club's strength is set for the season and its own
// rng stream is keyed on the round, so these come out the same whenever
// they're worked out: at the round's kick-off (decideRounds) or ahead of it
// (predictedSeason).
function roundResults(universe, season, r) {
  const eng = asEngineSeason(universe, season);
  return LS.simulateRound({
    sport: codeOf(universe), teams: eng.teams, rounds: eng.rounds, scores: eng.scores,
    seeds: formSeeds(universe, season, r), config: simConfig(universe), roundIdx: r, volatility: volatilityOf(season),
    rng: LS.makeRng(LS.hashKey(seasonKeyOf(universe, season.n) + '|round' + r)),
  });
}
// The season with every home-and-away round filled in: what's been decided,
// plus what the rest will be. Never stored. It lets the round recaps be
// written ahead of time and sent the moment each round ends (a club edit or
// an engine change before then just rewrites them at the next save).
function predictedSeason(universe, season) {
  const copy = Object.assign({}, season, { scores: Object.assign({}, season.scores) });
  copy.rounds.forEach((round, r) => {
    if (!LS.hasScore(copy.scores, r, 0)) Object.assign(copy.scores, roundResults(universe, copy, r));
  });
  return copy;
}
// The same, with the finals played too (they're decided from the ladder and
// their own seeds, so they also come out the same as when they're played).
function predictedFinals(universe, season) {
  const copy = predictedSeason(universe, season);
  copy.finals = Object.assign({}, season.finals);
  decideFinals(universe, copy, Infinity);
  return copy;
}

// ============================================================
// ROUND RECAP — the wrap at the end of each round
// ============================================================
// When round r is over: the moment its last game's siren goes (needs the
// round's scores, for the timelines).
function roundEndMs(universe, season, r) {
  const scfg = universe.config[universe.sport];
  return Math.max(...season.rounds[r].map((g, i) => {
    const tl = timelineFor(universe, season, r, i);
    return g.kickoff + (tl ? realDurationMs(tl, scfg) : scfg.maxGameMins * MIN_MS);
  }));
}
// The story of round r, from the season's scores:
//   { round, leader: {team, pts, gap, changed}, second, movers: [{team, from, to}],
//     win: {team, n}, loss: {team, n}, biggest: {w, l, ws, ls}, high: {team, opp, pts} }
// Movers are clubs that moved two or more places, biggest first; streaks are
// the longest current run of wins (and of losses) after the round, three or more.
function roundRecap(universe, season, r) {
  const end = rr => roundEndMs(universe, season, rr);
  const after = ladderAt(universe, season, end(r));
  const before = r > 0 ? ladderAt(universe, season, end(r - 1)) : null;
  const posBefore = {};
  if (before) before.forEach((x, i) => { posBefore[x.team] = i + 1; });
  const movers = before ? after.map((x, i) => ({ team: x.team, from: posBefore[x.team], to: i + 1 }))
    .filter(m => Math.abs(m.from - m.to) >= 2)
    .sort((a, b) => Math.abs(b.from - b.to) - Math.abs(a.from - a.to)) : [];
  // Runs of results through this round, in order.
  const run = {};
  teamsIn(universe, season).forEach(t => { run[t] = { res: null, n: 0 }; });
  for (let k = 0; k <= r; k++) season.rounds[k].forEach((g, i) => {
    const sc = season.scores[LS.scoreKey(k, i)];
    if (!sc) return;
    [[g.home, sc.home - sc.away], [g.away, sc.away - sc.home]].forEach(([t, m]) => {
      const res = m > 0 ? 'W' : m < 0 ? 'L' : 'D';
      run[t] = run[t].res === res ? { res, n: run[t].n + 1 } : { res, n: 1 };
    });
  });
  const longest = res => teamsIn(universe, season).map(t => ({ team: t, n: run[t].res === res ? run[t].n : 0 }))
    .sort((a, b) => b.n - a.n)[0];
  const win = longest('W'), loss = longest('L');
  let biggest = null, high = null;
  season.rounds[r].forEach((g, i) => {
    const sc = season.scores[LS.scoreKey(r, i)];
    if (!sc) return;
    const m = Math.abs(sc.home - sc.away);
    if (sc.home !== sc.away && (!biggest || m > biggest.ws - biggest.ls)) {
      biggest = sc.home > sc.away ? { w: g.home, l: g.away, ws: sc.home, ls: sc.away } : { w: g.away, l: g.home, ws: sc.away, ls: sc.home };
    }
    [[g.home, g.away, sc.home], [g.away, g.home, sc.away]].forEach(([t, o, p]) => { if (!high || p > high.pts) high = { team: t, opp: o, pts: p }; });
  });
  return {
    round: r + 1,
    leader: { team: after[0].team, pts: after[0].pts, gap: after[0].pts - after[1].pts, changed: !!before && before[0].team !== after[0].team },
    second: after[1].team,
    movers,
    win: win.n >= 3 ? win : null,
    loss: loss.n >= 3 ? loss : null,
    biggest, high,
    ladderBefore: before ? before.map(x => x.team) : null,
    ladderAfter: after.map(x => x.team),
  };
}

// ============================================================
// LADDER — as of a moment
// ============================================================
// Super Rugby's ladder before the half-time bonus point: one for scoring
// three or more tries than the other side, one for losing by seven or less.
const SUPER_TRIES_LADDER = { win: 4, draw: 2, bye: 0, sortBy: 'diff', winsFirst: true, bonus: { tryMargin: 3, losingMargin: 7 } };
// A season's ladder points: its own, if it kept an older rule, else the sport's.
function ladderRuleOf(universe, season) {
  return (season && season.ladderRule) || universe.config[universe.sport].ladder;
}
// Super Rugby went to the half-time bonus point on 2026-12-18. Seasons whose
// home-and-away was over by then keep the old one (their finals were drawn
// from it); the one under way and every one after use the new. Done once.
function keepOldLadderRules(universe) {
  if (universe.sport !== 'super' || universe.htBonus) return false;
  universe.seasons.forEach(s => { if (s.finalLadder && !s.ladderRule) s.ladderRule = SUPER_TRIES_LADDER; });
  universe.htBonus = true;
  return true;
}
// Finished games always count. With { live: true }, games in progress count
// too, as they stand: the side in front holds the four points until the
// siren says otherwise, and those rows are flagged `live`.
function ladderAt(universe, season, nowMs, opts) {
  const live = !!(opts && opts.live);
  const scfg = universe.config[universe.sport];
  const pts = ladderRuleOf(universe, season);
  const rows = {};
  teamsIn(universe, season).forEach(t => {
    rows[t] = { team: t, p: 0, w: 0, l: 0, d: 0, b: 0, f: 0, a: 0, pts: 0 };
    if (pts.bonus) rows[t].bp = 0;
  });
  const maxMs = maxDurationMs(scfg);
  // Rugby union bonus points need the half-time score: from the timeline,
  // worked out once per game (see gameHalfTime), or for a game in play.
  const liveHalfTime = {};
  // ...and Super Rugby's need the tries, found the same way (see gameTries).
  const liveTries = {};
  season.rounds.forEach((round, r) => {
    let roundDone = true;
    round.forEach((g, i) => {
      let s = season.scores[LS.scoreKey(r, i)];
      if (!s || nowMs < g.kickoff) { roundDone = false; return; }
      let inPlay = false;
      if (nowMs < g.kickoff + maxMs) {
        const tl = timelineFor(universe, season, r, i);
        const st = gameStatusAt(tl, g.kickoff, nowMs, scfg);
        if (st.status !== 'final') {
          roundDone = false;
          if (!live) return;
          let at = null;
          for (const step of tl.steps) { if (step.t <= st.t) at = step; else break; }
          s = { home: at ? at.home : 0, away: at ? at.away : 0 };
          inPlay = true;
          if (pts.bonus && pts.bonus.tryMargin) {
            liveTries[LS.scoreKey(r, i)] = { home: at ? at.homeTries : 0, away: at ? at.awayTries : 0 };
          } else if (pts.bonus) {
            const p1 = tl.periods[0];
            liveHalfTime[LS.scoreKey(r, i)] = st.t >= p1.end ? { home: p1.score.home.points, away: p1.score.away.points } : null;
          }
        }
      }
      const H = rows[g.home], A = rows[g.away];
      if (inPlay) { H.live = true; A.live = true; }
      H.p++; A.p++;
      H.f += s.home; H.a += s.away; A.f += s.away; A.a += s.home;
      if (s.home > s.away) { H.w++; A.l++; H.pts += pts.win; }
      else if (s.away > s.home) { A.w++; H.l++; A.pts += pts.win; }
      else { H.d++; A.d++; H.pts += pts.draw; A.pts += pts.draw; }
      if (pts.bonus && pts.bonus.tryMargin) {
        const tr = inPlay ? liveTries[LS.scoreKey(r, i)] : gameTries(universe, season, r, i);
        const bp = bonusPoints(pts, s, tr);
        H.bp += bp.home; H.pts += bp.home; A.bp += bp.away; A.pts += bp.away;
      } else if (pts.bonus) {
        // A game in play only counts its half-time score once half time is here.
        const ht = inPlay ? liveHalfTime[LS.scoreKey(r, i)] : gameHalfTime(universe, season, r, i);
        if (ht && ht.home !== ht.away) {
          const leader = ht.home > ht.away ? H : A;
          leader.bp += pts.bonus.halfTimeLead; leader.pts += pts.bonus.halfTimeLead;
        }
      }
    });
    // The bye counts once the rest of the round has been played.
    if (roundDone) ((season.byes || [])[r] || []).forEach(t => { rows[t].b++; rows[t].pts += pts.bye; });
  });
  const tiebreak = pts.sortBy === 'diff' ? (x => x.f - x.a) : (x => x.pct);
  return Object.values(rows)
    .map(x => Object.assign(x, { pct: x.a ? (x.f / x.a) * 100 : (x.f ? Infinity : 0), diff: x.f - x.a }))
    .sort((a, b) => b.pts - a.pts || (pts.winsFirst ? b.w - a.w : 0) || tiebreak(b) - tiebreak(a) || a.team.localeCompare(b.team));
}

// Super Rugby's bonus points for a game: one for scoring tryMargin or more
// tries than the other side, one for losing by losingMargin or less.
// `tries` may be null (not known), which leaves only the losing one.
function bonusPoints(pts, score, tries) {
  const b = pts.bonus, m = score.home - score.away;
  const t = tries ? tries.home - tries.away : 0;
  return {
    home: (t >= b.tryMargin ? 1 : 0) + (m < 0 && -m <= b.losingMargin ? 1 : 0),
    away: (-t >= b.tryMargin ? 1 : 0) + (m > 0 && m <= b.losingMargin ? 1 : 0),
  };
}
// Each side's tries in a finished home-and-away game, from its timeline,
// cached like the half-time scores below.
const triesCache = new Map();
function gameTries(universe, season, r, i) {
  const s = season.scores[LS.scoreKey(r, i)];
  const g = season.rounds[r][i];
  const key = seasonKeyOf(universe, season.n) + '|' + r + '|' + i + '|' + g.home + '|' + g.away + '|' + s.home + ':' + s.away + (s.gp ? 'gp' : '');
  let v = triesCache.get(key);
  if (!v) {
    const ps = timelineFor(universe, season, r, i).periods, ft = ps[ps.length - 1].score;
    v = { home: ft.home.tries, away: ft.away.tries };
    if (triesCache.size > 20000) triesCache.clear();
    triesCache.set(key, v);
  }
  return v;
}

// The half-time score of a finished home-and-away game, from its timeline.
// Timelines are deterministic, so this is cached on the game and its score.
const halfTimeCache = new Map();
function gameHalfTime(universe, season, r, i) {
  const s = season.scores[LS.scoreKey(r, i)];
  const g = season.rounds[r][i];
  const key = seasonKeyOf(universe, season.n) + '|' + r + '|' + i + '|' + g.home + '|' + g.away + '|' + s.home + ':' + s.away + (s.gp ? 'gp' : '');
  let v = halfTimeCache.get(key);
  if (!v) {
    const ht = timelineFor(universe, season, r, i).periods[0].score;
    v = { home: ht.home.points, away: ht.away.points };
    if (halfTimeCache.size > 20000) halfTimeCache.clear();
    halfTimeCache.set(key, v);
  }
  return v;
}

// ============================================================
// THE RACES — minor premiership, top four, finals spots
// ============================================================
// The spots worth racing for in each league, best first. AFL finals reach
// tenth through the wildcard round, and the top six skip it.
const RACES = {
  afl:   [{ n: 1, key: 'mp' }, { n: 4, key: 'top4' }, { n: 6, key: 'top6' }, { n: 10, key: 'finals' }],
  nrl:   [{ n: 1, key: 'mp' }, { n: 4, key: 'top4' }, { n: 8, key: 'finals' }],
  // Super Rugby: the top three host a qualifying final, the top six make it.
  super: [{ n: 1, key: 'mp' }, { n: 3, key: 'top3' }, { n: 6, key: 'finals' }],
  // The NBA's races are run inside each conference (bar the best record):
  // top six skip the play-in, top ten reach it.
  nba:   [{ n: 1, key: 'mp' }, { n: 6, key: 'top6' }, { n: 10, key: 'finals' }],
};
function racesOf(universe, season) { return leagueOf(universe, season).races || RACES[codeOf(universe)] || RACES.nrl; }
// After round r: each side's points, the most it can still finish on, and
// for every race whether it's in for sure ('in'), can't make it ('out') or
// still alive (null). Safe both ways: level on points counts as still able
// to pass, since percentage or points difference could go either way.
function raceStatus(universe, season, r) {
  const scfg = leagueOf(universe, season);
  const pts = ladderRuleOf(universe, season);
  // The most a side can take from a game: a win and one bonus point.
  const perGame = pts.win + (pts.bonus ? pts.bonus.halfTimeLead || 1 : 0);
  const ladder = ladderAt(universe, season, roundEnd(universe, season, r));
  const left = {};
  ladder.forEach(x => { left[x.team] = 0; });
  for (let k = r + 1; k < season.rounds.length; k++) {
    season.rounds[k].forEach(g => { left[g.home] += perGame; left[g.away] += perGame; });
    ((season.byes || [])[k] || []).forEach(t => { left[t] += pts.bye; });
  }
  const rows = ladder.map((x, i) => ({ team: x.team, pos: i + 1, pts: x.pts, max: x.pts + left[x.team] }));
  const over = r >= season.rounds.length - 1;
  rows.forEach(t => {
    t.race = {};
    racesOf(universe, season).forEach(rc => {
      // The last round done: the ladder is the ladder.
      if (over) {
        const conf = rc.key !== 'mp' && conferenceOf(scfg, t.team);
        const pos = conf ? rows.filter(o => conferenceOf(scfg, o.team) === conf).indexOf(t) + 1 : t.pos;
        t.race[rc.key] = pos <= rc.n ? 'in' : 'out'; return;
      }
      // Conference races (the NBA): only the clubs in the same conference.
      const conf = rc.key !== 'mp' && conferenceOf(scfg, t.team);
      const field = conf ? rows.filter(o => conferenceOf(scfg, o.team) === conf) : rows;
      const canPass = field.filter(o => o !== t && o.max >= t.pts).length;
      const ahead = field.filter(o => o !== t && o.pts > t.max).length;
      t.race[rc.key] = canPass < rc.n ? 'in' : ahead >= rc.n ? 'out' : null;
    });
  });
  return { rows, roundsLeft: season.rounds.length - r - 1 };
}
// Who won season n's grand final, or null.
function championOf(universe, n) {
  const ss = universe.seasons.find(x => x.n === n);
  const f = ss && ss.finals && ss.finals.GF;
  if (!f || !f.score || f.score.home === f.score.away) return null;
  return f.score.home > f.score.away ? f.home : f.away;
}
// Everything sim.js's buildHeadlines needs for round r: the worms as this
// Universe deals them, the ladder either side of the result, and the races.
// With a game index, it's that game's headline as things stood at its final
// siren, so games still to be played give nothing away.
function headlineOpts(universe, season, r, i) {
  const scfg = leagueOf(universe, season);
  const eng = asEngineSeason(universe, season);
  const one = i != null;
  const endOf = (k, j) => season.rounds[k][j].kickoff + realDurationMs(timelineFor(universe, season, k, j), scfg);
  const maxMs = maxDurationMs(scfg);
  // The ladder at a moment, and which games it counts.
  const at = ms => {
    const done = new Set();
    season.rounds.forEach((round, k) => round.forEach((g, j) => {
      if (ms < g.kickoff || !season.scores[LS.scoreKey(k, j)]) return;
      if (ms >= g.kickoff + maxMs || ms >= endOf(k, j)) done.add(LS.scoreKey(k, j));
    }));
    return { rows: ladderAt(universe, season, ms), done: (k, j) => done.has(LS.scoreKey(k, j)) };
  };
  let before = null, after = null, settled = null;
  if (one && season.scores[LS.scoreKey(r, i)]) { const end = endOf(r, i); after = at(end); before = at(end - 1); settled = at(roundEndMs(universe, season, r)); }
  else if (!one) { after = at(roundEndMs(universe, season, r)); if (r > 0) before = at(roundEndMs(universe, season, r - 1)); }
  return {
    sport: codeOf(universe), seasonKey: seasonKeyOf(universe, season.n),
    teams: eng.teams, rounds: eng.rounds, scores: season.scores, seeds: season.seeds || {},
    config: simConfig(universe), roundIdx: r, onlyGame: one ? i : null,
    timeline: (k, j) => timelineFor(universe, season, k, j),
    ladderBefore: !one && before ? before.rows.map(x => x.team) : null,
    ladderAfter: !one && after ? after.rows.map(x => x.team) : null,
    context: {
      before, after, settled, points: ladderRuleOf(universe, season), races: racesOf(universe, season),
      groupOf: t => conferenceOf(scfg, t), champion: championOf(universe, season.n - 1),
    },
  };
}
// What changed in the races in round r, as headlines: { kind, weight, text,
// teams }, biggest first. Teams that lock something in or drop out of it,
// a race down to its last few, and a crowded run home.
function raceNews(universe, season, r) {
  if (r < 0 || r >= season.rounds.length) return [];
  const now = raceStatus(universe, season, r);
  const was = r > 0 ? raceStatus(universe, season, r - 1) : null;
  const before = t => was && was.rows.find(x => x.team === t);
  const left = now.roundsLeft;
  const list = (teams) => teams.length === 1 ? teams[0]
    : teams.slice(0, -1).join(', ') + ' and ' + teams[teams.length - 1];
  const races = racesOf(universe, season);
  const finalsN = races[races.length - 1].n;
  const out = [];
  const add = (kind, weight, text, teams) => out.push({ kind, weight, text, teams: teams || [] });
  const newly = (key, status) => now.rows.filter(t => t.race[key] === status && !(before(t.team) && before(t.team).race[key] === status)).map(t => t.team);

  // A side that locks in a better spot this round is news for that one only
  // (top four, not top six and a finals spot too); out of the finals, not out
  // of the top four and six as well.
  const told = { in: new Set(), out: new Set() };
  const fresh = (key, status) => {
    const list = newly(key, status).filter(t => !told[status].has(t));
    list.forEach(t => told[status].add(t));
    return list;
  };
  const insOf = {}, outsOf = {};
  races.forEach(rc => { insOf[rc.key] = fresh(rc.key, 'in'); });
  races.slice().reverse().forEach(rc => { outsOf[rc.key] = fresh(rc.key, 'out'); });
  const scfgR = leagueOf(universe, season);
  const nba = universe.sport === 'nba', oneLeague = scfgR.finalsSystem === 'knockout16';
  races.forEach(rc => {
    // Conference races (the NBA) are told one conference at a time.
    const groups = rc.key !== 'mp' && scfgR.conferences ? Object.keys(scfgR.conferences) : [null];
    groups.forEach(conf => {
    const inG = t => !conf || conferenceOf(scfgR, t) === conf;
    const ins = insOf[rc.key].filter(inG);
    const outs = outsOf[rc.key].filter(inG);
    const field = now.rows.filter(t => inG(t.team));
    const alive = field.filter(t => t.race[rc.key] === null);
    const spots = rc.n - field.filter(t => t.race[rc.key] === 'in').length;
    if (rc.key === 'mp') {
      const prize = nba ? 'the best record in the league' : 'the minor premiership';
      if (ins.length) add('mpClinch', left === 0 ? 125 : 118, left === 0
        ? `${ins[0]} claim ${prize}`
        : `${ins[0]} clinch ${prize} with ${left === 1 ? 'a round' : left + ' rounds'} to spare`, ins);
      else if (left > 0 && alive.length >= 2 && alive.length <= 3 && was && was.rows.filter(t => t.race.mp === null).length > alive.length) {
        add('mpRace', 78, alive.length === 2
          ? `${nba ? 'Best record' : 'Minor premiership'} down to two: ${alive[0].team} and ${alive[1].team}`
          : `Three left in the race for ${nba ? 'the best record' : 'the minor premiership'}`, alive.map(t => t.team));
      }
      return;
    }
    const inConf = conf ? ` in the ${conf}` : '';
    const what = oneLeague ? { top8: 'a top-eight finish', finals: 'a playoff spot' }[rc.key]
      : nba ? { top6: `a top-six spot${inConf}`, finals: 'at least a play-in spot' }[rc.key]
      : { top2: 'a top-two finish', top3: 'a top-three finish', top4: 'a top-four finish', top6: 'a top-six spot', finals: 'a finals spot' }[rc.key];
    const whats = oneLeague ? { top8: 'top-eight finishes', finals: 'playoff spots' }[rc.key]
      : nba ? { top6: `top-six spots${inConf}`, finals: 'at least a play-in spot' }[rc.key]
      : { top2: 'top-two finishes', top3: 'top-three finishes', top4: 'top-four finishes', top6: 'top-six spots', finals: 'finals spots' }[rc.key];
    const extra = rc.key === 'top8' ? ' and home court in the first round' : rc.key === 'top2' ? ', straight into the semi-finals' : rc.key === 'top3' ? ' and a home qualifying final' : rc.key === 'top4' ? ' and the double chance'
      : rc.key === 'top6' ? (nba ? ', skipping the play-in' : ', skipping the wildcard round') : '';
    const base = { top2: 90, top3: 90, top4: 90, top6: 74, top8: 74, finals: 96 }[rc.key];
    if (ins.length) add(rc.key + 'In', base + Math.min(10, ins.length * 2) + (left <= 3 ? 8 : 0),
      ins.length === 1 ? `${ins[0]} lock in ${what}${extra}` : `${list(ins)} lock in ${whats}${extra}`, ins);
    // Dropping out of the finals altogether is news; out of the top four or
    // six only once it's late.
    if (outs.length && (rc.key === 'finals' ? r >= 6 : left <= 3)) {
      const fin = nba ? 'playoffs' : 'finals';
      const lines = { finals: outs.length === 1 ? `Season over for ${outs[0]}: no ${fin} this year` : `No ${fin} for ${list(outs)}`,
        top2: `${list(outs)} can no longer finish top two`,
        top3: `${list(outs)} can no longer finish top three`,
        top4: `${list(outs)} can no longer finish top four`,
        top8: `${list(outs)} can no longer finish top eight`,
        top6: `${list(outs)} now headed for the ${nba ? 'play-in' : 'wildcard round'} at best` };
      add(rc.key + 'Out', rc.key === 'finals' ? 72 : 58, lines[rc.key], outs);
    }
    // A crowded run home: more sides than spots, a few rounds out.
    if (left > 0 && left <= 4 && spots > 0 && alive.length > spots && alive.length <= spots + 4) {
      const label = (rc.key === 'finals' ? `the top ${finalsN}` : rc.key === 'top2' ? 'the top two' : rc.key === 'top3' ? 'the top three' : rc.key === 'top4' ? 'the top four' : rc.key === 'top8' ? 'the top eight' : 'the top six') + inConf;
      add(rc.key + 'Race', (rc.key === 'finals' ? 70 : 64) + (5 - left) * 4,
        `${alive.length} clubs, ${spots} spot${spots === 1 ? '' : 's'}: the race for ${label} with ${left === 1 ? 'one round' : left + ' rounds'} to go`,
        alive.map(t => t.team));
    }
    });
  });
  return out.sort((a, b) => b.weight - a.weight);
}

// Every finals spot's description before it's known: '1st', 'Winner QF1',
// 'Loser SF2', 'Higher WC winner'. For the bracket.
function finalSlots(scfg, id) {
  const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  const W = f => 'Winner ' + f, L = f => 'Loser ' + f;
  if (scfg.finalsSystem === 'nba') {
    if (id === 'GF') return ['East champion', 'West champion'];
    const c = id[0] === 'E' ? 'East' : 'West', k = id.slice(1);
    const at = n => c + ' ' + ord(n);
    return { PI1: [at(7), at(8)], PI2: [at(9), at(10)],
      PI3: ['Loser of 7 v 8', 'Winner of 9 v 10'], R1: [at(1), c + ' 8 seed (play-in)'], R2: [at(2), c + ' 7 seed (play-in)'],
      R3: [at(3), at(6)], R4: [at(4), at(5)],
      SF1: ['Winner of 1 v 8', 'Winner of 4 v 5'], SF2: ['Winner of 2 v 7', 'Winner of 3 v 6'],
      CF: [c + ' semi winner', c + ' semi winner'] }[k] || ['TBD', 'TBD'];
  }
  if (scfg.finalsSystem === 'knockout16') {
    if (id[0] === 'L' && id[1] === 'R') return [ord(+id[2]), ord(17 - id[2])];
    return { LQ1: ['Winner of 1 v 16', 'Winner of 8 v 9'], LQ2: ['Winner of 2 v 15', 'Winner of 7 v 10'],
      LQ3: ['Winner of 3 v 14', 'Winner of 6 v 11'], LQ4: ['Winner of 4 v 13', 'Winner of 5 v 12'],
      LS1: ['Quarter-final winner', 'Quarter-final winner'], LS2: ['Quarter-final winner', 'Quarter-final winner'],
      GF: ['Semi-final winner', 'Semi-final winner'] }[id] || ['TBD', 'TBD'];
  }
  if (scfg.finalsSystem === 'luckyLoser6') {
    return { QF1: [ord(1), ord(6)], QF2: [ord(2), ord(5)], QF3: [ord(3), ord(4)],
      SF1: ['Best-placed winner', 'Lucky loser'], SF2: ['2nd-best winner', '3rd-best winner'],
      GF: [W('SF1'), W('SF2')] }[id] || ['TBD', 'TBD'];
  }
  if (scfg.finalsSystem === 'topTwo6') {
    return { QF1: [ord(3), ord(6)], QF2: [ord(4), ord(5)],
      SF1: [ord(1), 'Lowest-placed winner'], SF2: [ord(2), 'Best-placed winner'],
      GF: [W('SF1'), W('SF2')] }[id] || ['TBD', 'TBD'];
  }
  const wc = scfg.wildcard !== false;
  return { WC1: [ord(7), ord(10)], WC2: [ord(8), ord(9)], QF1: [ord(1), ord(4)], QF2: [ord(2), ord(3)],
    EF1: [ord(5), wc ? 'Lower WC winner' : ord(8)], EF2: [ord(6), wc ? 'Higher WC winner' : ord(7)],
    SF1: [L('QF1'), W('EF1')], SF2: [L('QF2'), W('EF2')], PF1: [W('QF1'), W('SF2')], PF2: [W('QF2'), W('SF1')],
    GF: [W('PF1'), W('PF2')] }[id] || ['TBD', 'TBD'];
}

// ============================================================
// FINALS — the top-8 system, after a wildcard round in the AFL
// ============================================================
// Who plays in each final, from the final home-and-away ladder and the
// results of earlier finals. Returns null for a final whose feeders haven't
// been decided yet.
function finalsMatchup(id, ladder, results, wildcard) {
  if (wildcard === undefined) wildcard = true;
  const pos = i => ladder[i - 1];
  const winner = f => results[f] && results[f].winner;
  const loser = f => results[f] && results[f].loser;
  // Wildcard winners rank by where they finished: the higher one is the 7th
  // seed and meets 6th; the lower one is the 8th seed and meets 5th.
  const wcSeeds = () => {
    const a = winner('WC1'), b = winner('WC2');
    if (!a || !b) return null;
    const rank = t => ladder.indexOf(t);
    return rank(a) < rank(b) ? [a, b] : [b, a];
  };
  const pair = (h, a) => (h && a ? { home: h, away: a } : null);
  switch (id) {
    case 'WC1': return pair(pos(7), pos(10));
    case 'WC2': return pair(pos(8), pos(9));
    case 'QF1': return pair(pos(1), pos(4));
    case 'QF2': return pair(pos(2), pos(3));
    // Without a wildcard round, 7th and 8th go straight in: 5v8, 6v7.
    case 'EF1': { if (!wildcard) return pair(pos(5), pos(8)); const s = wcSeeds(); return s && pair(pos(5), s[1]); }
    case 'EF2': { if (!wildcard) return pair(pos(6), pos(7)); const s = wcSeeds(); return s && pair(pos(6), s[0]); }
    case 'SF1': return pair(loser('QF1'), winner('EF1'));
    case 'SF2': return pair(loser('QF2'), winner('EF2'));
    case 'PF1': return pair(winner('QF1'), winner('SF2'));
    case 'PF2': return pair(winner('QF2'), winner('SF1'));
    case 'GF': {
      // The higher-ranked preliminary final winner is the home side.
      const a = winner('PF1'), b = winner('PF2');
      if (!a || !b) return null;
      return ladder.indexOf(a) < ladder.indexOf(b) ? pair(a, b) : pair(b, a);
    }
    default: return null;
  }
}

// Super Rugby's top six (finalsSystem 'luckyLoser6'), as the real 2026 finals:
// 1v6, 2v5, 3v4, then semis between the three winners and the lucky loser, the
// best-placed of the three beaten sides. The winners are seeded 1 to 3 by
// where they finished and the lucky loser is always the 4th seed: SF1 is 1v4,
// SF2 is 2v3, and the higher seed is at home, in the final too.
function luckyLoserMatchup(id, ladder, results) {
  const pos = i => ladder[i - 1];
  const won = f => results[f] && results[f].winner;
  const pair = (h, a) => (h && a ? { home: h, away: a } : null);
  if (id === 'QF1') return pair(pos(1), pos(6));
  if (id === 'QF2') return pair(pos(2), pos(5));
  if (id === 'QF3') return pair(pos(3), pos(4));
  const qf = ['QF1', 'QF2', 'QF3'].map(f => results[f]);
  if (!qf.every(Boolean)) return null;
  const byPlace = (a, b) => ladder.indexOf(a) - ladder.indexOf(b);
  const seeds = qf.map(x => x.winner).sort(byPlace).concat(qf.map(x => x.loser).sort(byPlace)[0]);
  if (id === 'SF1') return pair(seeds[0], seeds[3]);
  if (id === 'SF2') return pair(seeds[1], seeds[2]);
  if (id === 'GF') {
    const a = won('SF1'), b = won('SF2');
    return a && b ? (seeds.indexOf(a) < seeds.indexOf(b) ? pair(a, b) : pair(b, a)) : null;
  }
  return null;
}
// Super Rugby's other top six (finalsSystem 'topTwo6'), as the real finals
// from 2027: 3v6 and 4v5 while the top two wait in the semis, then 1st hosts
// the lowest-placed winner and 2nd the other. No second chances, and the
// better-placed side is always at home.
function topTwoMatchup(id, ladder, results) {
  const won = f => results[f] && results[f].winner;
  const byPlace = (a, b) => ladder.indexOf(a) - ladder.indexOf(b);
  const pair = (a, b) => { if (!a || !b) return null; const [h, v] = [a, b].sort(byPlace); return { home: h, away: v }; };
  if (id === 'QF1') return pair(ladder[2], ladder[5]);
  if (id === 'QF2') return pair(ladder[3], ladder[4]);
  if (id === 'GF') return pair(won('SF1'), won('SF2'));
  if (!won('QF1') || !won('QF2')) return null;
  const [best, lowest] = [won('QF1'), won('QF2')].sort(byPlace);
  return id === 'SF1' ? pair(ladder[0], lowest) : id === 'SF2' ? pair(ladder[1], best) : null;
}
// The NBA's playoffs (finalsSystem 'nba'), one game a round. Seeds are each
// conference's own ladder; the better record is at home.
//   xPI1: 7th v 8th, the winner is the 7 seed.   xPI2: 9th v 10th.
//   xPI3: loser of xPI1 v winner of xPI2, the winner is the 8 seed.
//   xR1: 1v8   xR2: 2v7   xR3: 3v6   xR4: 4v5
//   xSF1: W-xR1 v W-xR4   xSF2: W-xR2 v W-xR3   xCF: the two semi winners
//   GF: the NBA Finals, East champion v West champion.
function nbaMatchup(id, ladder, results, scfg) {
  const winner = f => results[f] && results[f].winner;
  const loser = f => results[f] && results[f].loser;
  const seeded = (a, b) => (a && b ? (ladder.indexOf(a) < ladder.indexOf(b) ? { home: a, away: b } : { home: b, away: a }) : null);
  if (id === 'GF') return seeded(winner('ECF'), winner('WCF'));
  const c = id[0], conf = c === 'E' ? 'East' : 'West';
  const members = (scfg.conferences || {})[conf];
  if (!members) return null;
  const seed = i => ladder.filter(t => members.includes(t))[i - 1];
  switch (id.slice(1)) {
    case 'PI1': return seeded(seed(7), seed(8));
    case 'PI2': return seeded(seed(9), seed(10));
    case 'PI3': return seeded(loser(c + 'PI1'), winner(c + 'PI2'));
    case 'R1': return seeded(seed(1), winner(c + 'PI3'));
    case 'R2': return seeded(seed(2), winner(c + 'PI1'));
    case 'R3': return seeded(seed(3), seed(6));
    case 'R4': return seeded(seed(4), seed(5));
    case 'SF1': return seeded(winner(c + 'R1'), winner(c + 'R4'));
    case 'SF2': return seeded(winner(c + 'R2'), winner(c + 'R3'));
    case 'CF': return seeded(winner(c + 'SF1'), winner(c + 'SF2'));
    default: return null;
  }
}
// The NBA as one league (finalsSystem 'knockout16'): the top 16, one game a
// round, the better record at home. LR1 is 1v16, LR2 2v15 ... LR8 8v9; the
// bracket is fixed, so 1st and 2nd can only meet in the NBA Finals.
function knockout16Matchup(id, ladder, results) {
  const won = f => results[f] && results[f].winner;
  const seeded = (a, b) => (a && b ? (ladder.indexOf(a) < ladder.indexOf(b) ? { home: a, away: b } : { home: b, away: a }) : null);
  if (/^LR[1-8]$/.test(id)) return seeded(ladder[id[2] - 1], ladder[16 - id[2]]);
  const from = { LQ1: ['LR1', 'LR8'], LQ2: ['LR2', 'LR7'], LQ3: ['LR3', 'LR6'], LQ4: ['LR4', 'LR5'],
    LS1: ['LQ1', 'LQ4'], LS2: ['LQ2', 'LQ3'], GF: ['LS1', 'LS2'] }[id];
  return from ? seeded(won(from[0]), won(from[1])) : null;
}
// The conference a club plays in, or null.
function conferenceOf(scfg, team) {
  const cs = scfg.conferences;
  if (!cs) return null;
  return Object.keys(cs).find(k => cs[k].includes(team)) || null;
}
// Who plays in a final under this league's system.
function finalMatchupFor(scfg, id, ladder, results) {
  return scfg.finalsSystem === 'nba' ? nbaMatchup(id, ladder, results, scfg)
    : scfg.finalsSystem === 'knockout16' ? knockout16Matchup(id, ladder, results)
    : scfg.finalsSystem === 'luckyLoser6' ? luckyLoserMatchup(id, ladder, results)
    : scfg.finalsSystem === 'topTwo6' ? topTwoMatchup(id, ladder, results)
    : finalsMatchup(id, ladder, results, scfg.wildcard);
}

// Decide each finals day once its first game kicks off. A final can't be
// drawn: a level result is replayed with a fresh roll — extra time in all but
// name, until the timeline grows an extra-time period of its own.
function decideFinals(universe, season, nowMs) {
  const scfg = leagueOf(universe, season);
  if (!season.rounds.every((round, r) => round.every((_, i) => LS.hasScore(season.scores, r, i)))) return false;
  let changed = false;

  // The ladder the finals are drawn from: every home-and-away game counted.
  const ladder = ladderAt(universe, season, Infinity).map(x => x.team);
  if (!season.finalLadder) { season.finalLadder = ladder; changed = true; }
  const ratings = LS.computeRatings({
    teams: teamsIn(universe, season), rounds: asEngineSeason(universe, season).rounds,
    scores: season.scores, seeds: formSeeds(universe, season, season.rounds.length), config: simConfig(universe), sport: codeOf(universe),
  }).current;

  finalsOf(universe, season).forEach((stage, si) => {
    stage.games.forEach(([id, time]) => {
      if (season.finals[id] && season.finals[id].score) return;
      const kickoff = finalKickoff(universe, season, si, time);
      if (nowMs < kickoff && nowMs < finalKickoff(universe, season, si, stage.games[0][1])) return;
      const results = {};
      Object.keys(season.finals).forEach(k => {
        const f = season.finals[k];
        if (f.score) results[k] = f.score.home > f.score.away
          ? { winner: f.home, loser: f.away } : { winner: f.away, loser: f.home };
      });
      const m = finalMatchupFor(scfg, id, season.finalLadder, results);
      if (!m) return;
      let res, salt = 0;
      do {
        res = LS.simulateGame({
          home: m.home, away: m.away, ratings, volatility: volatilityOf(season), config: simConfig(universe),
          sport: codeOf(universe),
          rng: LS.makeRng(LS.hashKey(seasonKeyOf(universe, season.n) + '|' + id + '|' + salt++)),
        });
      } while (res.home === res.away && salt < 50);
      if (res.home === res.away) res.home++;
      season.finals[id] = {
        home: m.home, away: m.away, stage: stage.stage, kickoff,
        venue: id === 'GF' ? scfg.grandFinalVenue : null,
        score: res.goldenPoint && universe.sport === 'super'
          ? { home: res.home, away: res.away, gp: true }
          : res.ot ? { home: res.home, away: res.away, ot: res.ot } : { home: res.home, away: res.away },
      };
      changed = true;
    });
  });
  return changed;
}

// ============================================================
// THE UNIVERSE — create, then catch up to now
// ============================================================
//   { v, id, sport, seed, teams, createdAt, seasons: [season] }
function createUniverse(opts) {
  const cfg = opts.config || UNIVERSE_CONFIG;
  const seed = opts.seed != null ? String(opts.seed) : String(Math.floor(Math.random() * 1e9));
  const universe = {
    v: 1, id: 'u' + LS.hashKey(seed).toString(36), sport: opts.sport, seed,
    teams: opts.teams.slice(), createdAt: opts.nowMs, seasons: [],
    start: opts.start || 'level',
  };
  // Test mode: whole rounds at once, back to back (see testGap).
  if (opts.test) universe.test = true;
  Object.defineProperty(universe, 'config', { value: cfg, enumerable: false, writable: true });
  // Season 1's talent: seeds handed in (a real-world or hand-edited start),
  // else one of the built-in starts.
  const seeds = {};
  const given = opts.seeds || startingTalent(universe.teams, universe.start, seed, cfg);
  universe.teams.forEach(t => {
    const r = LS.normRating(given[t], LS.SIM_CONFIG.common);
    seeds[t] = { att: roundTalent(r.att), def: roundTalent(r.def) };
  });
  const drawn = startingConsistency(universe.teams, seed, cfg);
  const consistency = {};
  universe.teams.forEach(t => {
    const c = opts.consistency && opts.consistency[t];
    consistency[t] = consistencyLevels().indexOf(c) >= 0 ? c : drawn[t];
  });
  const clubs = startingClubs(universe.teams, seeds, seed, cfg, opts.clubs);
  universe.seasons.push(planSeason({
    sport: opts.sport, teams: universe.teams, n: 1, seed, seeds, consistency, clubs,
    day0: opts.test ? opts.nowMs + MIN_MS
      : opts.startNow ? brisbaneMidnight(opts.nowMs, cfg) : firstDay0(opts.nowMs, cfg[opts.sport], cfg),
    config: cfg, test: !!opts.test,
  }));
  if (opts.finalsFormat) setFinalsFormat(universe, opts.finalsFormat, opts.nowMs);
  if (opts.startNow && !opts.test) delayMissedKickoffs(universe.seasons[0], opts.nowMs);
  return universe;
}

// "Start now": the season is on the real calendar from today, and any of
// today's games whose kick-off has already gone are played late instead: the
// first a minute from now, the rest after it with the same gaps between them.
// Today's games still to come keep their times, and from tomorrow it's all on
// schedule.
function delayMissedKickoffs(season, nowMs) {
  const missed = season.rounds[0].filter(g => g.kickoff < nowMs + MIN_MS);
  if (!missed.length) return;
  const base = Math.min(...missed.map(g => g.kickoff));
  missed.forEach(g => {
    g.kickoff = nowMs + MIN_MS + (g.kickoff - base);
    g.delayed = true;
  });
}

// A stored universe comes back as plain JSON; give it its config again.
function attach(universe, cfg) {
  Object.defineProperty(universe, 'config', { value: cfg || UNIVERSE_CONFIG, enumerable: false, writable: true });
  return universe;
}

// Bring the universe up to nowMs: decide rounds and finals that have kicked
// off, and start the next season once the off-season is over. Returns true
// if anything changed (so the caller knows to save).
// opts.delayFrom: the next season starts today, with any of today's games
// already gone played late from then (see delayMissedKickoffs).
function advance(universe, nowMs, opts) {
  nowMs = clockOf(universe, nowMs);
  let changed = shortenOffSeason(universe, nowMs);
  if (keepOldLadderRules(universe)) changed = true;
  for (;;) {
    const season = universe.seasons[universe.seasons.length - 1];
    if (decideRounds(universe, season, nowMs)) changed = true;
    if (decideFinals(universe, season, nowMs)) changed = true;
    if (nowMs < season.nextDay0 || !season.finals.GF) break;
    planNextSeason(universe, season);
    if (opts && opts.delayFrom != null) delayMissedKickoffs(universe.seasons[universe.seasons.length - 1], opts.delayFrom);
    changed = true;
  }
  return changed;
}
// The season after `season`, on its calendar from season.nextDay0: prime time
// goes to last season's top eight, and every side's talent moves on from where
// it finished (with the off-season plan laid over it).
function planNextSeason(universe, season) {
  const talent = applyPlan(universe, season, nextTalent(universe, season));
  // New clubs come in here, last in the prime-time pecking order.
  const joined = joinNewClubs(universe, season.n + 1, talent);
  const ranking = season.finalLadder && joined.length ? season.finalLadder.concat(joined) : season.finalLadder;
  universe.seasons.push(planSeason({
    sport: universe.sport, teams: universe.teams, n: season.n + 1, seed: universe.seed,
    day0: season.nextDay0, ranking, config: universe.config,
    seeds: talent.seeds, clubs: talent.clubs, consistency: talent.consistency, offseason: talent.offseason,
    test: !!universe.test, schedule: universe.schedule,
  }));
  applyFinalsFormat(universe, universe.seasons[universe.seasons.length - 1]);
  return joined;
}
// "Season N ready": plan the next season now, in the off-season, so its draw
// and ratings can be looked at before it starts. It's exactly the season the
// off-season would have turned into on its own (same seed, same plan, same
// start day). Changing your mind (unreadySeason) is fine until its first
// kick-off, as long as no new club joined with it.
function readySeason(universe, nowMs) {
  nowMs = clockOf(universe, nowMs);
  if (!offseasonOpen(universe, nowMs)) return false;
  const season = universe.seasons[universe.seasons.length - 1];
  const joined = planNextSeason(universe, season);
  const next = universe.seasons[universe.seasons.length - 1];
  next.ready = true;
  if (joined.length) next.joinedNow = true;
  return true;
}
function canUnready(universe, nowMs) {
  const s = universe.seasons[universe.seasons.length - 1];
  if (!s || !s.ready || s.joinedNow || universe.pause || universe.seasons.length < 2) return false;
  return clockOf(universe, nowMs) < Math.min(...s.rounds[0].map(g => g.kickoff)) - MIN_MS;
}
function unreadySeason(universe, nowMs) {
  if (!canUnready(universe, nowMs)) return false;
  universe.seasons.pop();
  return true;
}

// A season planned before the off-season went from two days to one: bring
// its next season forward a day, unless that day has already come.
function shortenOffSeason(universe, nowMs) {
  const season = universe.seasons[universe.seasons.length - 1];
  if (season.test || season.offDays != null) return false;
  const off = universe.config[universe.sport].offSeasonDays;
  const early = season.nextDay0 - (2 - off) * DAY_MS;
  if (off < 2 && early > nowMs) season.nextDay0 = early;
  season.offDays = off;
  return true;
}

// The grand final's siren has gone (on the clock, not just decided).
function seasonOver(universe, season, nowMs) {
  const gf = season.finals && season.finals.GF;
  if (!gf || !gf.score) return false;
  const tl = finalTimeline(universe, season, 'GF');
  return gameStatusAt(tl, gf.kickoff, nowMs, universe.config[universe.sport]).status === 'final';
}

// Skip the rest of the off-season: the next season starts today, the same way
// "Start now" does (today's games already gone are played late, from a minute
// from now). Only once the grand final is over. Returns true if it started one.
function startNextSeason(universe, nowMs) {
  if (universe.pause) return false;
  const season = universe.seasons[universe.seasons.length - 1];
  if (!seasonOver(universe, season, nowMs) || nowMs >= season.nextDay0) return false;
  if (universe.test) {
    season.nextDay0 = Math.min(season.nextDay0, nowMs + MIN_MS);
    advance(universe, nowMs);
  } else {
    season.nextDay0 = Math.min(season.nextDay0, brisbaneMidnight(nowMs, universe.config));
    advance(universe, nowMs, { delayFrom: nowMs });
  }
  return universe.seasons[universe.seasons.length - 1] !== season;
}

// ============================================================
// PAUSE — a league stops, then carries on later
// ============================================================
// A paused universe's clock runs on until its live games have finished
// (universe.pause.until), then stands still, so nothing else kicks off.
function clockOf(universe, nowMs) {
  return universe.pause ? Math.min(nowMs, universe.pause.until) : nowMs;
}
function pauseSeason(universe, nowMs) {
  if (universe.pause) return false;
  advance(universe, nowMs);
  const season = universe.seasons[universe.seasons.length - 1];
  const scfg = universe.config[universe.sport];
  let until = nowMs;
  const playing = (kickoff, tl) => {
    if (tl && kickoff <= nowMs) until = Math.max(until, kickoff + realDurationMs(tl, scfg));
  };
  season.rounds.forEach((round, r) => round.forEach((g, i) => {
    if (g.kickoff <= nowMs && nowMs < g.kickoff + maxDurationMs(scfg)) playing(g.kickoff, timelineFor(universe, season, r, i));
  }));
  Object.keys(season.finals).forEach(id => {
    const f = season.finals[id];
    if (f.kickoff <= nowMs && nowMs < f.kickoff + maxDurationMs(scfg)) playing(f.kickoff, finalTimeline(universe, season, id));
  });
  universe.pause = { until };
  return true;
}
// Everything still to come moves back by whole days, so every game keeps its
// kick-off time and the next one is the first of them after now. Test mode has
// no times of day: the next round just follows in a minute.
function resumeSeason(universe, nowMs) {
  if (!universe.pause) return false;
  const stopped = universe.pause.until;
  delete universe.pause;
  const season = universe.seasons[universe.seasons.length - 1];
  const scfg = universe.config[universe.sport];
  const rounds = season.rounds.length;
  const times = [];
  season.rounds.forEach(round => round.forEach(g => { if (g.kickoff > stopped) times.push(g.kickoff); }));
  let from = season.rounds.findIndex(round => round[0].kickoff > stopped);
  finalsOf(universe, season).forEach((stage, si) => {
    const first = stage.games.map(([id, time]) => (season.finals[id] ? season.finals[id].kickoff : finalKickoff(universe, season, si, time)));
    first.forEach(t => { if (t > stopped) times.push(t); });
    if (from < 0 && Math.min(...first) > stopped) from = rounds + si;
  });
  if (from < 0) from = rounds + scfg.finals.length;
  if (season.nextDay0 > stopped) times.push(season.nextDay0);
  if (!times.length) return true;
  const late = nowMs + MIN_MS - Math.min(...times);
  if (late <= 0) return true;
  const ms = season.test ? late : Math.ceil(late / DAY_MS) * DAY_MS;
  season.rounds.forEach(round => round.forEach(g => { if (g.kickoff > stopped) g.kickoff += ms; }));
  Object.keys(season.finals).forEach(id => { if (season.finals[id].kickoff > stopped) season.finals[id].kickoff += ms; });
  season.nextDay0 += ms;
  season.shifts = (season.shifts || []).concat([{ from, ms }]);
  return true;
}

// Round by round through a season so far: each club's form rating, its rank
// on that rating, and its ladder place, after every round whose games have
// all finished by nowMs. Point 0 is before Round 1 (its strength, and the
// rankings it started on).
//   { rounds, teams: { team: [{ round, att, def, overall, rank, ladder }] } }
function seasonTrack(universe, season, nowMs) {
  const common = LS.SIM_CONFIG.common;
  const maxMs = universe.config[universe.sport].maxGameMins * MIN_MS;
  const roundOver = round => round.every(g => g.kickoff + maxMs <= nowMs);
  let done = 0;
  while (done < season.rounds.length && roundOver(season.rounds[done])) done++;
  const eng = asEngineSeason(universe, season);
  const hist = LS.computeRatings({
    teams: teamsIn(universe, season), rounds: eng.rounds, scores: eng.scores, seeds: season.seeds || {},
    config: formConfig(universe), sport: codeOf(universe), upToRound: done,
  }).history;
  const out = {};
  teamsIn(universe, season).forEach(t => { out[t] = []; });
  const push = (round, ratings, ladder) => {
    const ov = t => { const r = LS.normRating(ratings[t], common); return (r.att + r.def) / 2; };
    const order = teamsIn(universe, season).slice().sort((a, b) => ov(b) - ov(a));
    teamsIn(universe, season).forEach(t => {
      const r = LS.normRating(ratings[t], common);
      out[t].push({ round, att: r.att, def: r.def, overall: (r.att + r.def) / 2,
        rank: order.indexOf(t) + 1, ladder: ladder ? ladder.indexOf(t) + 1 : null });
    });
  };
  push(0, season.seeds || {}, null);
  for (let r = 0; r < done; r++) {
    const end = Math.max(...season.rounds[r].map(g => g.kickoff)) + maxMs;
    push(r + 1, hist[r].ratings, ladderAt(universe, season, end).map(x => x.team));
  }
  return { rounds: done, teams: out };
}

// A hand edit to a club, mid-season: its strength (attack/defence), stage or
// consistency. Strength and consistency change this season's seeds, so they
// apply from the next round that hasn't been decided (games already played
// stay as they were); the list moves with them, so the change carries into
// next season too. A new stage starts fresh in it.
function editClub(universe, season, team, patch) {
  const common = LS.SIM_CONFIG.common;
  if (!season.clubs) season.clubs = clubsFromSeeds(universe, season);
  const club = season.clubs[team];
  if (!club) return false;
  const seed = LS.normRating(season.seeds && season.seeds[team], common);
  if (!season.seeds) season.seeds = {};
  const next = { att: seed.att, def: seed.def };
  ['att', 'def'].forEach(k => {
    if (patch[k] == null || !Number.isFinite(Number(patch[k]))) return;
    next[k] = roundTalent(Number(patch[k]));
    club.base[k] = round1(clampTalent(club.base[k] + (next[k] - seed[k])));
  });
  season.seeds[team] = next;
  if (patch.stage && STAGES.indexOf(patch.stage) >= 0 && patch.stage !== club.stage) {
    club.stage = patch.stage;
    const rng = LS.makeRng(LS.hashKey(seasonKeyOf(universe, season.n) + '|edit|' + team + '|' + patch.stage));
    club.stageLeft = stageYears(rng, talentCfg(universe.config), patch.stage);
  }
  if (patch.consistency && consistencyLevels().indexOf(patch.consistency) >= 0) {
    season.consistency = Object.assign({}, season.consistency, { [team]: patch.consistency });
  }
  return true;
}

// ============================================================
// OFF-SEASON PLANNER — between the grand final and Round 1
// ============================================================
// Once the grand final's siren has gone, the next season's clubs can be seen
// before it starts (nextTalent is worked out from the universe's seed, so the
// preview is exactly what will happen) and changed: a club can hire a coach
// of your choosing or keep the one the board let go, be put in another stage
// of its cycle (its "era"), and the season can start on a date you pick.
// The changes live on the finished season, as season.plan:
//   { coaches: { team: { name, q, keep } }, stages: { team: stage } }
// and are laid over nextTalent's result when the next season is planned.
function offseasonOpen(universe, nowMs) {
  const season = universe.seasons[universe.seasons.length - 1];
  return !universe.pause && seasonOver(universe, season, nowMs) && nowMs < season.nextDay0;
}
// An era change moves this season's strength by this much of the gap between
// the two stages' yearly drift (ageing → peak: half of 8, so +4), and sets the
// cycle from there.
const ERA_NOW = 0.5;
function applyPlan(universe, prev, talent) {
  const plan = prev.plan;
  if (!plan) return talent;
  const tc = talentCfg(universe.config);
  const was = prev.clubs || clubsFromSeeds(universe, prev);
  const shift = (t, d) => {
    if (!d || !talent.seeds[t]) return;
    talent.seeds[t] = { att: roundTalent(talent.seeds[t].att + d), def: roundTalent(talent.seeds[t].def + d) };
  };
  Object.keys(plan.coaches || {}).forEach(t => {
    const c = talent.clubs[t], want = plan.coaches[t];
    if (!c || !want || !want.name) return;
    const old = was[t] && was[t].coach;
    const before = coachEffect(c.coach, tc);
    c.coach = want.keep && old
      ? Object.assign({}, old, { years: old.years + 1, contract: 2, finishes: (old.finishes || []).concat([(prev.finalLadder || []).indexOf(t)]).slice(-3) })
      : { name: want.name, q: round1(Math.max(-3, Math.min(3, Number(want.q) || 0))), years: 1, contract: 3, finishes: [] };
    shift(t, coachEffect(c.coach, tc) - before);
    talent.offseason = talent.offseason.filter(e => !(e.team === t && e.kind === 'coach'));
    if (!want.keep || (old && old.name !== c.coach.name)) {
      talent.offseason.unshift({ team: t, kind: 'coach', text: old
        ? `${t} part ways with ${old.name}; ${c.coach.name} takes over` : `${t} appoint ${c.coach.name}` });
    }
  });
  Object.keys(plan.stages || {}).forEach(t => {
    const c = talent.clubs[t], want = plan.stages[t];
    if (!c || STAGES.indexOf(want) < 0 || want === c.stage) return;
    shift(t, ERA_NOW * (tc.stages[want].drift - tc.stages[c.stage].drift));
    c.stage = want;
    const rng = LS.makeRng(LS.hashKey(seasonKeyOf(universe, prev.n + 1) + '|era|' + t + '|' + want));
    c.stageLeft = stageYears(rng, tc, want);
    talent.offseason = talent.offseason.filter(e => !(e.team === t && e.kind === 'stage'));
    talent.offseason.push({ team: t, kind: 'stage', text: `${t} begin a${/^[ae]/i.test(STAGE_NAMES[want]) ? 'n' : ''} ${STAGE_NAMES[want].toLowerCase()} era` });
  });
  return talent;
}
// Three coaches a club could hire, the same three every time you look.
function coachCandidates(universe, team) {
  const season = universe.seasons[universe.seasons.length - 1];
  const tc = talentCfg(universe.config);
  const rng = LS.makeRng(LS.hashKey(seasonKeyOf(universe, season.n + 1) + '|candidates|' + team));
  const taken = new Set(Object.values(season.clubs || {}).map(c => c.coach.name));
  const out = [];
  for (let i = 0; i < 3; i++) out.push(newCoach(rng, tc, taken));
  // One of them is always worth a look.
  if (!out.some(c => c.q >= 0.6)) out[0].q = round1(0.8 + rng() * 1.4);
  return out.sort((a, b) => b.q - a.q).map(c => ({ name: c.name, q: c.q, grade: coachGrade(c.q) }));
}
// The next season's clubs as they stand with the plan, against how each
// finished. Outlook: 'up' if its strength ranks it three or more places above
// where it finished, 'down' three or more below, else 'same'.
function offseasonPreview(universe) {
  const prev = universe.seasons[universe.seasons.length - 1];
  const common = LS.SIM_CONFIG.common;
  const talent = applyPlan(universe, prev, nextTalent(universe, prev));
  const teams = teamsIn(universe, prev);
  const ladder = prev.finalLadder || ladderAt(universe, prev, Infinity).map(x => x.team);
  const was = prev.clubs || clubsFromSeeds(universe, prev);
  const ovr = s => (s.att + s.def) / 2;
  const order = teams.slice().sort((a, b) => ovr(talent.seeds[b]) - ovr(talent.seeds[a]));
  const lastOrder = teams.slice().sort((a, b) => ovr(LS.normRating(prev.seeds && prev.seeds[b], common)) - ovr(LS.normRating(prev.seeds && prev.seeds[a], common)));
  const tc = talentCfg(universe.config);
  const plan = prev.plan || {};
  return order.map((t, i) => {
    const s = talent.seeds[t], c = talent.clubs[t];
    const last = LS.normRating(prev.seeds && prev.seeds[t], common);
    const finish = ladder.indexOf(t) + 1, rank = i + 1;
    const d = finish - rank;
    return {
      team: t, rank, finish, lastRank: lastOrder.indexOf(t) + 1,
      att: s.att, def: s.def, overall: ovr(s), lastAtt: last.att, lastDef: last.def, lastOverall: ovr(last),
      change: ovr(s) - ovr(last), outlook: d >= 3 ? 'up' : d <= -3 ? 'down' : 'same',
      stage: c.stage, stageName: STAGE_NAMES[c.stage], autoStage: !(plan.stages && plan.stages[t]),
      coach: c.coach, coachGrade: coachGrade(c.coach.q), coachEffect: coachEffect(c.coach, tc),
      oldCoach: was[t] && was[t].coach, planCoach: plan.coaches && plan.coaches[t],
      consistency: talent.consistency[t],
      events: talent.offseason.filter(e => e.team === t || e.other === t),
    };
  });
}
// The stage nextTalent gives a club, before any plan.
function autoStageOf(universe, team) {
  const prev = universe.seasons[universe.seasons.length - 1];
  const c = nextTalent(universe, prev).clubs[team];
  return c && c.stage;
}
// Change the plan. coach: { name, q } or { keep: true }, or null to leave it
// to the board. stage: a stage, or null for wherever the cycle takes it.
function planCoach(universe, team, coach) {
  const season = universe.seasons[universe.seasons.length - 1];
  const plan = season.plan = season.plan || {};
  plan.coaches = plan.coaches || {};
  if (!coach) delete plan.coaches[team];
  else if (coach.keep) {
    const old = (season.clubs || clubsFromSeeds(universe, season))[team].coach;
    plan.coaches[team] = { name: old.name, q: old.q, keep: true };
  } else {
    const name = String(coach.name || '').trim().slice(0, 40);
    if (!name) return false;
    plan.coaches[team] = { name, q: round1(Math.max(-3, Math.min(3, Number(coach.q) || 0))) };
  }
  return true;
}
function planStage(universe, team, stage) {
  const season = universe.seasons[universe.seasons.length - 1];
  const plan = season.plan = season.plan || {};
  plan.stages = plan.stages || {};
  if (!stage || STAGES.indexOf(stage) < 0 || stage === autoStageOf(universe, team)) delete plan.stages[team];
  else plan.stages[team] = stage;
  return true;
}
// Round 1 on another day: dayMs is any moment on that Brisbane day, from
// tomorrow up to 120 days on. (Today is "Start now": startNextSeason.)
function setNextStart(universe, dayMs, nowMs) {
  const season = universe.seasons[universe.seasons.length - 1];
  if (!offseasonOpen(universe, nowMs) || universe.test) return false;
  const day = brisbaneMidnight(dayMs, universe.config);
  const today = brisbaneMidnight(nowMs, universe.config);
  if (day <= today || day > today + 120 * DAY_MS) return false;
  season.nextDay0 = day;
  return true;
}

// ============================================================
// VIEWS — everything the screen needs about a moment
// ============================================================
// The round to show: the one being played now, else the next one coming up,
// else (in finals) the last one.
function currentRoundIdx(universe, season, nowMs) {
  for (let r = 0; r < season.rounds.length; r++) {
    if (nowMs < roundEnd(universe, season, r)) return r;
  }
  return season.rounds.length - 1;
}

// Every game in a round with its timeline and status at nowMs.
function roundView(universe, season, roundIdx, nowMs) {
  const scfg = universe.config[universe.sport];
  return season.rounds[roundIdx].map((g, i) => {
    const tl = timelineFor(universe, season, roundIdx, i);
    const st = tl ? gameStatusAt(tl, g.kickoff, nowMs, scfg)
      : { status: 'upcoming', startsInMs: Math.max(0, g.kickoff - nowMs) };
    return Object.assign({ gameIdx: i, tl }, g, st);
  });
}

return {
  UNIVERSE_CONFIG, DAY_MS,
  roundStart, roundEnd, finalsStageStart, finalKickoff, seasonFirstKickoff, finalDayOf, setFinalDays, finalsClash, finalsStageFrom,
  brisbaneMidnight, slotMs, firstDay0,
  generatePairings, assignHomeAway, assignSlots, planSeason,
  realDurationMs, gameStatusAt,
  finalsOf, leagueOf, setFinalsFormat, setFinalTimes, raceStatus, raceNews, RACES, headlineOpts, finalSlots, seasonKeyOf, timelineFor, finalTimeline, decideRounds, decideFinals, finalsMatchup, codeOf, luckyLoserMatchup, nbaMatchup, bonusPoints, gameTries, conferenceOf, finalMatchupFor, gameHalfTime,
  predictedSeason, predictedFinals, roundEndMs, roundRecap,
  withSchedule, scheduleOf, scheduleProblem, reschedule, gamesPerRound,
  ladderAt, createUniverse, attach, advance, seasonOver, startNextSeason, currentRoundIdx, roundView,
  clockOf, pauseSeason, resumeSeason,
  startingTalent, startingConsistency, consistencyLevels, volatilityOf,
  baseScheduleOf, teamsIn, STAGES, STAGE_NAMES, startingClubs, coachGrade, simConfig, formConfig, REAL_WORLD, realWorldTalent,
  ladderRuleOf, SUPER_TRIES_LADDER, seasonEndRatings, nextTalent, consistencyStats, talentView, seasonTrack, editClub,
  readySeason, canUnready, unreadySeason, offseasonOpen, offseasonPreview, coachCandidates, planCoach, planStage, setNextStart, autoStageOf,
};
}));
