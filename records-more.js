// Records for the sports that live in their own files: the NBA, Super Rugby,
// the BBL and Tests. Same pages as the NRL and AFL's in index.html (General,
// Stat Records, Finals Records, Head to Head, and each season's ladder,
// progression, results and finals), drawn from whatever records() each sport
// hands over:
//
//   { title, tab, cut, groups, finalName, pastKey, team(t), now, wrap(past) }
//   a season: { rounds, teams, games, finals, champs, runner, order(upTo), ladder() }
//   a game:   { r, home, away, win: 'home'|'away'|'draw'|'nr', hs, as, m }
//
// Those tabs hold one season at a time. Pressing New season puts the old one
// away under pastKey (keep), in the same save slot, so records build up.
(function () {
'use strict';

const SPORTS = {
  nba: () => window.NBA.records(),
  super: () => window.SuperRugby.records(),
  bbl: () => window.Cricket.records('bbl'),
  tests: () => window.Cricket.records('tests'),
};
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = () => window.lpCloudStorage;

// ---------- past seasons ----------
function past(key) { try { return JSON.parse(store().getItem(key) || '[]') || []; } catch (e) { return []; } }
function keep(key, season) {
  const list = past(key);
  list.push(Object.assign({ n: list.length ? list[list.length - 1].n + 1 : 1 }, season));
  store().setItem(key, JSON.stringify(list));
}

// ---------- the sport on screen ----------
let L = null, seasons = [], picked = null;
function load(sport) {
  L = SPORTS[sport]();
  const old = past(L.pastKey);
  seasons = old.map(p => Object.assign(L.wrap(p), { n: p.n, past: true }));
  if (L.now) seasons.push(Object.assign(L.now, { n: old.length ? old[old.length - 1].n + 1 : 1 }));
  seasons.forEach(s => { s.name = 'Season ' + s.n; s.all = s.games.concat(s.finals); });
}
const teamsOf = () => [...new Set(seasons.flatMap(s => s.teams))].sort((a, b) => L.team(a).name.localeCompare(L.team(b).name));
const groupsOf = s => (L.groups ? L.groups.map(g => ({ name: g.name, teams: g.teams.filter(t => s.teams.includes(t)) })) : [{ name: '', teams: s.teams }]);
const placesOf = s => s.places || (s.places = placesIn(s, s.order()));
// { team: place }, within its conference if there are any.
function placesIn(s, order) {
  const out = {};
  groupsOf(s).forEach(g => order.filter(t => g.teams.includes(t)).forEach((t, i) => { out[t] = i + 1; }));
  return out;
}
const when = g => (g.r != null ? 'R' + (g.r + 1) : g.label);
const badge = (t, full) => `<span class="rx-badge">${L.team(t).img(20)}<b>${esc(full ? L.team(t).name : L.team(t).abbr)}</b></span>`;
const section = (title, body) => `<div class="rx-sec"><h3>${title}</h3>${body}</div>`;
const none = text => `<p class="rx-none">${text}</p>`;
const placeClass = (p, last) => (p === 1 ? 'top' : p <= L.cut ? 'in' : p === last ? 'last' : '');
function show(html) { styles(); const el = $('records-content'); el.innerHTML = `<div class="rx">${html}</div>`; el.scrollTop = 0; }
function head(title, tabs) { $('records-title').textContent = title; document.querySelector('.records-sub-tabs').style.display = tabs ? '' : 'none'; }

function open(sport) {
  load(sport);
  const list = $('records-season-list');
  list.innerHTML = '';
  seasons.slice().reverse().forEach(s => {
    const b = document.createElement('button');
    b.className = 'records-season-item';
    b.dataset.season = s.n;
    const top = s.champs.length ? s.champs.map(t => L.team(t).name).join(' & ') : s.past ? 'Not finished' : 'In progress';
    b.innerHTML = `<span class="season-year">${s.name}</span><span class="season-premiers">${esc(top)}</span>`;
    b.addEventListener('click', () => {
      list.querySelectorAll('.records-season-item').forEach(x => x.classList.toggle('active', x === b));
      document.querySelectorAll('.records-cat-btn').forEach(x => x.classList.remove('active'));
      document.querySelectorAll('.records-sub-btn').forEach(x => x.classList.toggle('active', x.dataset.tab === 'ladder'));
      picked = s;
      tab(sport, 'ladder');
    });
    list.appendChild(b);
  });
  picked = null;
  if (list.firstChild) list.firstChild.click();
  else empty();
}
function empty() {
  head(L.title, false);
  show(none(`No results yet. Put some scores in on the ${L.tab} tab and they’ll show up here.`));
}
function category(sport, cat) {
  document.querySelectorAll('.records-season-item').forEach(x => x.classList.remove('active'));
  if (!seasons.length) { empty(); return; }
  head(`${L.title} — ${cat === 'General' ? 'All Seasons' : cat}`, false);
  if (cat === 'General') general();
  else if (cat === 'Stat Records') stats();
  else if (cat === 'Finals Records') finalsRecords();
  else headToHead();
}
function tab(sport, name) {
  const s = picked;
  if (!s) return;
  head(`${L.title} ${s.name}`, true);
  if (name === 'progression') progression(s);
  else if (name === 'results') results(s);
  else if (name === 'finals') finals(s);
  else {
    show(s.ladder().replace(/ loading="lazy"/g, '') + (s.past ? '<button type="button" class="rx-del">Delete this season</button>' : ''));
    const del = document.querySelector('.rx-del');
    if (del) del.addEventListener('click', () => {
      if (!confirm(`Delete ${s.name} from Records? This can’t be undone.`)) return;
      store().setItem(L.pastKey, JSON.stringify(past(L.pastKey).filter(p => p.n !== s.n)));
      open(sport);
    });
  }
}

// ---------- a season ----------
function progression(s) {
  const last = s.games.reduce((m, g) => Math.max(m, g.r), -1);
  if (last < 0) { show(none('No results yet.')); return; }
  const played = [...new Set(s.games.map(g => g.r))].sort((a, b) => a - b);
  const at = {};
  played.forEach(r => { at[r] = placesIn(s, s.order(r)); });
  const end = s.order();
  show(groupsOf(s).map(g => {
    const teams = end.filter(t => g.teams.includes(t)), n = teams.length;
    const W = 900, H = Math.max(260, n * 24), x0 = 30, x1 = W - 46, y0 = 16, y1 = H - 28;
    const x = i => x0 + i * (x1 - x0) / Math.max(1, played.length - 1), y = p => y0 + (p - 1) * (y1 - y0) / (n - 1);
    const step = Math.ceil(played.length / 21);
    const lines = teams.map(t => {
      const c = lift(L.team(t).colour), pts = played.map((r, i) => [x(i), y(at[r][t])]);
      return `<g><title>${esc(L.team(t).name)}</title><path d="${pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('')}" stroke="${c}" stroke-width="2.5" fill="none" stroke-linejoin="round"/>${pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="${c}"/>`).join('')}</g>`;
    }).join('');
    const cut = L.cut < n ? `<line x1="${x0}" x2="${x1}" y1="${y(L.cut + 0.5)}" y2="${y(L.cut + 0.5)}" stroke="#666" stroke-dasharray="4 3"/>` : '';
    return section(g.name ? g.name + 'ern Conference' : 'Ladder position by round', `
      <div class="rx-scroll"><svg viewBox="0 0 ${W} ${H}" class="rx-chart" role="img" aria-label="Ladder position after each round">
        ${cut}${lines}${teams.map(t => `<text x="${x1 + 9}" y="${y(at[played[played.length - 1]][t]) + 4}" style="fill:${lift(L.team(t).colour)};font-weight:700">${L.team(t).abbr}</text>`).join('')}
        ${teams.map((t, i) => `<text x="${x0 - 8}" y="${y(i + 1) + 4}" text-anchor="end">${i + 1}</text>`).join('')}
        ${played.map((r, i) => (i % step ? '' : `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">R${r + 1}</text>`)).join('')}</svg></div>
      <div class="rx-scroll"><table class="rx-grid"><thead><tr><th>Team</th>${played.map(r => `<th>R${r + 1}</th>`).join('')}</tr></thead>
        <tbody>${teams.map(t => `<tr><td>${badge(t)}</td>${played.map(r => `<td class="rx-p ${placeClass(at[r][t], n)}">${at[r][t]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
  }).join(''));
}
// A club colour that shows up on the dark page.
function lift(hex) {
  const c = [1, 3, 5].map(i => parseInt(String(hex || '#888888').slice(i, i + 2), 16));
  const lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255, k = lum < 0.45 ? (0.45 - lum) / (1 - lum) : 0;
  return `rgb(${c.map(v => Math.round(v + (255 - v) * k)).join(',')})`;
}
function results(s) {
  const rounds = [...Array(s.rounds).keys()], by = {};
  s.games.forEach(g => {
    const cell = (t, opp, side) => { (by[t] = by[t] || {})[g.r] = { opp, k: g.win === side ? 'w' : g.win === 'draw' ? 'd' : g.win === 'nr' ? 'd' : 'l', m: g.win === side ? '+' + g.m : g.win === 'draw' || g.win === 'nr' ? (L.cricket ? g.m : '0') : '−' + g.m }; };
    cell(g.home, g.away, 'home'); cell(g.away, g.home, 'away');
  });
  const start = r => s.games.some(g => g.r === r);
  show(`<div class="rx-scroll"><table class="rx-grid"><thead><tr><th>Team</th>${rounds.map(r => `<th>R${r + 1}</th>`).join('')}</tr></thead>
    <tbody>${s.order().map(t => `<tr><td>${badge(t)}</td>${rounds.map(r => {
      const c = (by[t] || {})[r];
      return `<td>${c ? `<div class="rx-res ${c.k}"><span>${L.team(c.opp).abbr}</span><b>${c.m}</b></div>` : start(r) ? '<span class="rx-dash">·</span>' : ''}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div>
    ${L.cricket ? `<p class="rx-key">r: won or lost by that many runs. w: by that many wickets.${L.rate === 'avg' ? ' inns: by an innings and that many runs.' : ''}</p>` : ''}`);
}
function finals(s) {
  if (!s.finals.length) { show(none('No finals played yet.')); return; }
  const row = (g, side) => `<div class="rx-frow${g.win === side ? ' won' : ''}">${L.team(g[side]).img(26)}<span>${esc(L.team(g[side]).name)}</span><b>${esc(side === 'home' ? g.hs || '–' : g.as || '–')}</b></div>`;
  const f = s.finals[s.finals.length - 1], done = s.champs.length;
  const champ = done ? `<div class="rx-champ">${s.champs.map(t => L.team(t).img(52)).join('')}<div><small>${done > 1 ? 'Joint champions' : 'Champions'}</small><b>${s.champs.map(t => esc(L.team(t).name)).join(' &amp; ')}</b></div></div>` : '';
  show(`${champ}<div class="rx-finals">${s.finals.slice().reverse().map(g => `<div class="rx-final${done && g === f ? ' gf' : ''}"><small>${esc(g.label)}</small>${row(g, 'home')}${row(g, 'away')}
    <em>${g.win === 'nr' ? 'Washed out' : g.win === 'draw' ? g.m : `${L.team(g[g.win]).abbr} by ${margin(g)}`}</em></div>`).join('')}</div>`);
}
const margin = g => (L.cricket ? g.m.replace(/^inns & (\d+)r$/, 'an innings and $1 runs').replace(/^(\d+)r$/, '$1 runs').replace(/^(\d+)w$/, '$1 wickets').replace(/^1 (run|wicket)s$/, '1 $1').replace('SO', 'Super Over') : g.m + (g.ot ? ' · ' + g.ot : ''));

// ---------- all seasons ----------
function general() {
  const teams = teamsOf();
  const tables = (L.groups || [{ name: '', teams }]).map(g => {
    const list = teams.filter(t => g.teams.includes(t));
    return section(g.name ? g.name + 'ern Conference' : 'Ladder finish by season', `<div class="rx-scroll"><table class="rx-grid rx-gen"><thead><tr><th>Team</th>${seasons.map(s => `<th title="${s.name}">S${s.n}</th>`).join('')}</tr></thead>
      <tbody>${list.map(t => `<tr><td>${badge(t, true)}</td>${seasons.map(s => {
        const p = placesOf(s)[t];
        return `<td class="rx-p ${placeClass(p, g.teams.length)}${s.champs.includes(t) ? ' champ' : ''}${s.runner === t ? ' runner' : ''}">${p || '—'}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table></div>`);
  }).join('');
  show(`<div class="rx-legend"><span><u>Champions</u></span><span><i>Runners-up</i></span><span class="rx-p top">1st</span><span class="rx-p in">Made the finals</span><span class="rx-p last">Last</span></div>${tables}`);
}

const everyGame = () => seasons.flatMap(s => s.all.map(g => ({ s, g })));
const at = ({ s, g }) => `${s.name} · ${esc(when(g))}`;
const line = (i, main, meta) => `<div class="rx-line"><span>#${i + 1}</span>${main}<small>${meta}</small></div>`;
const loserOf = g => (g.win === 'home' ? 'away' : 'home');
const scoreOf = (g, side) => esc(side === 'home' ? g.hs : g.as);
const winLine = (e, i, meta) => { const w = e.g.win, l = loserOf(e.g); return line(i, `${badge(e.g[w])}<b>${scoreOf(e.g, w)} — ${scoreOf(e.g, l)}</b>${badge(e.g[l])}`, `${at(e)} · ${meta}`); };
const top = (list, value, n) => list.slice().sort((a, b) => value(b) - value(a)).slice(0, n || 5);

function streaks() {
  const form = {};
  seasons.forEach(s => s.games.slice().sort((a, b) => a.r - b.r).forEach(g => ['home', 'away'].forEach(k => {
    (form[g[k]] = form[g[k]] || []).push(g.win === k ? 'W' : g.win === 'draw' || g.win === 'nr' ? 'D' : 'L');
  })));
  const best = k => Object.entries(form).map(([t, f]) => { let m = 0, c = 0; f.forEach(x => { c = x === k ? c + 1 : 0; m = Math.max(m, c); }); return { t, m }; }).filter(x => x.m > 1).sort((a, b) => b.m - a.m).slice(0, 5);
  const html = k => best(k).map((x, i) => line(i, badge(x.t, true), `${x.m} in a row`)).join('') || none('None yet.');
  return section('Longest winning streaks', html('W')) + section('Longest losing streaks', html('L'));
}
function byTeam(cols, rows) {
  return section('By team', `<div class="rx-scroll"><table class="rx-teams"><thead><tr><th>Team</th>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(([t, cells]) =>
    `<tr><td>${badge(t)}</td>${cells.map(c => `<td>${c ? `<b>${c[0]}</b><small>${c[1]}</small><small>${c[2]}</small>` : '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
}
const best = (list, value) => list.reduce((b, x) => (!b || value(x) > value(b) ? x : b), null);

function stats() {
  if (L.cricket) { cricketStats(); return; }
  const all = everyGame(), won = all.filter(e => e.g.win !== 'draw');
  const total = e => e.g.hv + e.g.av;
  const both = (e, i) => line(i, `${badge(e.g.home)}<b>${e.g.hs} — ${e.g.as}</b>${badge(e.g.away)}`, `${at(e)} · ${total(e)} points${e.g.ot ? ' · ' + e.g.ot : ''}`);
  const draws = all.filter(e => e.g.win === 'draw');
  const rows = teamsOf().map(t => {
    const mine = all.filter(e => e.g.home === t || e.g.away === t).map(e => { const h = e.g.home === t; return { e, f: h ? e.g.hv : e.g.av, a: h ? e.g.av : e.g.hv, opp: h ? e.g.away : e.g.home }; });
    const c = x => x && [`${x.f}–${x.a}`, 'v ' + L.team(x.opp).abbr, at(x.e)];
    return [t, [c(best(mine.filter(x => x.f > x.a), x => x.f - x.a)), c(best(mine.filter(x => x.f < x.a), x => x.a - x.f)), c(best(mine, x => x.f)), c(best(mine, x => -x.f))]];
  });
  show(section('Biggest wins', top(won, e => +e.g.m).map((e, i) => winLine(e, i, `+${e.g.m}`)).join('')) +
    section('Highest scoring games', top(all, total).map(both).join('')) +
    section('Lowest scoring games', top(all, e => -total(e)).map(both).join('')) +
    streaks() + `<div class="rx-come">${section('Biggest comebacks', none('Working them out…'))}</div>` +
    byTeam(['Biggest win', 'Biggest loss', 'High score', 'Low score'], rows) +
    (L.draws ? section(`Draws (${draws.length})`, draws.map(both).join('') || none('None yet.')) : ''));
  const box = document.querySelector('.rx-come');
  setTimeout(() => { if (box.isConnected) box.innerHTML = comebacks(won); }, 30);
}
// How far behind each winner was at its worst, from the game's play-by-play.
const behind = new Map();
function comebacks(won) {
  const list = won.map(e => {
    const key = [L.pastKey, e.s.n, when(e.g), e.g.home, e.g.hv, e.g.av].join('|');
    if (!behind.has(key)) {
      const w = e.g.win, l = loserOf(e.g);
      behind.set(key, e.s.timeline(e.g).steps.reduce((m, st) => Math.max(m, st[l] - st[w]), 0));
    }
    return { e, d: behind.get(key) };
  }).filter(x => x.d > 0);
  return section('Biggest comebacks', top(list, x => x.d).map((x, i) => winLine(x.e, i, `trailed by ${x.d}`)).join('') || none('None yet.'));
}

const overs = b => Math.floor(b / 6) + (b % 6 ? '.' + (b % 6) : '');
function cricketStats() {
  const tests = L.rate === 'avg', all = everyGame(), won = all.filter(e => e.g.win === 'home' || e.g.win === 'away');
  const by = (re, f) => won.map(e => ({ e, v: (e.g.m.match(re) || [])[1] })).filter(x => x.v != null).sort((a, b) => b.v - a.v).slice(0, 5).map((x, i) => winLine(x.e, i, 'by ' + margin(x.e.g))).join('') || none('None yet.');
  // Every innings total: { e, t, opp, runs, wkts }
  const totals = all.filter(e => e.g.win !== 'nr').flatMap(e => [['home', 'away', 'h'], ['away', 'home', 'a']].flatMap(([k, o, x]) =>
    (tests ? e.g[x + 'i'] : [e.g[x]]).map(v => ({ e, t: e.g[k], opp: e.g[o], runs: v[0], wkts: v[1] }))));
  const score = x => (x.wkts >= 10 ? x.runs : x.wkts + '/' + x.runs);
  const totalLine = (x, i) => line(i, `${badge(x.t, true)}<b>${score(x)}</b>`, `v ${L.team(x.opp).abbr} · ${at(x.e)}`);
  const out = totals.filter(x => x.wkts >= 10);

  // Players, added up over every season.
  const sum = (k, f) => { const m = {}; seasons.forEach(s => s.stats[k].forEach(p => { const x = m[p.t + p.p] = m[p.t + p.p] || Object.assign({}, p, Object.fromEntries(f.map(y => [y, 0]))); f.forEach(y => { x[y] += p[y]; }); })); return Object.values(m); };
  const bat = sum('bat', ['i', 'no', 'r', 'b', 'f', 'h']), bowl = sum('bowl', ['b', 'r', 'w']);
  const who = (p, t) => `${L.team(t).img(20)}<strong>${esc(p)}</strong>`;
  const avg = p => (p.i > p.no ? (p.r / (p.i - p.no)).toFixed(1) : '–');
  const batLine = (p, i) => line(i, `${who(p.p, p.t)}<b>${p.r} runs</b>`, `${p.i} inns · average ${avg(p)}${tests ? '' : ` · strike rate ${(p.r * 100 / Math.max(1, p.b)).toFixed(0)}`}${p.h ? ` · ${p.h}×100` : ''}${p.f ? ` · ${p.f}×50` : ''}`);
  const bowlLine = (p, i) => line(i, `${who(p.p, p.t)}<b>${p.w} wickets</b>`, `average ${(p.r / p.w).toFixed(1)} · economy ${(p.r * 6 / Math.max(1, p.b)).toFixed(2)}`);
  const inns = seasons.flatMap(s => s.stats.inns.map(x => ({ s, x }))).sort((a, b) => b.x.r - a.x.r || a.x.b - b.x.b).slice(0, 5);
  const spells = seasons.flatMap(s => s.stats.spells.map(x => ({ s, x }))).sort((a, b) => b.x.w - a.x.w || a.x.r - b.x.r).slice(0, 5);

  const rows = teamsOf().map(t => {
    const mine = totals.filter(x => x.t === t), c = x => x && [score(x), 'v ' + L.team(x.opp).abbr, at(x.e)];
    const w = won.filter(e => e.g[e.g.win] === t).length, l = won.filter(e => e.g[loserOf(e.g)] === t).length, d = all.filter(e => e.g.win === 'draw' && (e.g.home === t || e.g.away === t)).length;
    const rb = best(bat.filter(p => p.t === t), p => p.r), wb = best(bowl.filter(p => p.t === t), p => p.w);
    return [t, [w + l + d ? [`${w}–${l}${tests ? '–' + d : ''}`, tests ? 'won, lost, drawn' : 'won, lost', ''] : null, c(best(mine, x => x.runs)), c(best(mine.filter(x => x.wkts >= 10), x => -x.runs)),
      rb && [`${rb.r} runs`, esc(rb.p), ''], wb && [`${wb.w} wickets`, esc(wb.p), '']]];
  });
  show(section('Most runs', top(bat, p => p.r).map(batLine).join('') || none('None yet.')) +
    section('Most wickets', bowl.sort((a, b) => b.w - a.w || a.r - b.r).slice(0, 5).map(bowlLine).join('') || none('None yet.')) +
    section('Highest scores', inns.map(({ s, x }, i) => line(i, `${who(x.p, x.t)}<b>${x.r}${x.no ? '*' : ''} (${x.b})</b>`, `v ${L.team(x.o).abbr} · ${s.name} · ${x.at}`)).join('') || none('None yet.')) +
    section('Best bowling', spells.map(({ s, x }, i) => line(i, `${who(x.p, x.t)}<b>${x.w}/${x.r} (${overs(x.b)} ov)</b>`, `v ${L.team(x.o).abbr} · ${s.name} · ${x.at}`)).join('') || none('None yet.')) +
    section('Highest totals', top(totals, x => x.runs).map(totalLine).join('') || none('None yet.')) +
    section('Lowest totals (all out)', top(out, x => -x.runs).map(totalLine).join('') || none('None yet.')) +
    (tests ? section('Innings wins', by(/^inns & (\d+)r$/)) : '') +
    section('Biggest wins by runs', by(/^(\d+)r$/)) + section('Biggest wins by wickets', by(/^(\d+)w$/)) +
    streaks() + byTeam(['Record', 'Highest total', 'Lowest total', 'Most runs', 'Most wickets'], rows));
}

function finalsRecords() {
  const rec = {}, get = t => rec[t] || (rec[t] = { t, c: 0, f: 0, w: 0, l: 0 });
  seasons.forEach(s => {
    s.finals.forEach(g => { const h = get(g.home), a = get(g.away); if (g.win === 'home') { h.w++; a.l++; } else if (g.win === 'away') { a.w++; h.l++; } });
    s.champs.forEach(t => { get(t).c++; get(t).f++; });
    if (s.runner) get(s.runner).f++;
  });
  const list = Object.values(rec).sort((a, b) => b.c - a.c || b.f - a.f || b.w - a.w || a.l - b.l);
  if (!list.length) { show(none('No finals played yet.')); return; }
  const won = seasons.filter(s => s.champs.length).reverse();
  show(section('Championships and finals record', `<div class="rx-scroll"><table class="rx-teams rx-mid"><thead><tr><th>Team</th><th>Titles</th><th>${L.finalName === 'NBA Finals' ? 'NBA Finals' : L.finalName + 's'}</th><th>Finals won</th><th>Finals lost</th><th>Win %</th></tr></thead>
      <tbody>${list.map(r => `<tr><td>${badge(r.t, true)}</td><td class="rx-gold">${r.c || '—'}</td><td>${r.f || '—'}</td><td>${r.w || '—'}</td><td>${r.l || '—'}</td><td>${r.w + r.l ? Math.round(r.w * 100 / (r.w + r.l)) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div>`) +
    section(L.finalName + ' history', won.map(s => {
      const g = s.finals[s.finals.length - 1];
      if (s.champs.length > 1 || g.win === 'nr') return `<div class="rx-line"><span class="rx-wide">${s.name}</span>${s.champs.map(t => badge(t)).join('')}<small>${g.win === 'nr' ? 'Washed out' : 'Drawn: joint champions'}</small></div>`;
      const w = g.win, l = loserOf(g);
      return `<div class="rx-line"><span class="rx-wide">${s.name}</span>${badge(g[w])}<b>${scoreOf(g, w)} — ${scoreOf(g, l)}</b>${badge(g[l])}<small>by ${margin(g)}</small></div>`;
    }).join('') || none('None finished yet.')));
}

let pair = {};
function headToHead() {
  const teams = teamsOf(), key = L.pastKey;
  const sel = k => `<label>Team ${k.toUpperCase()}<select data-rx="${k}"><option value="">Select a team...</option>${teams.map(t => `<option value="${esc(t)}"${(pair[key] || {})[k] === t ? ' selected' : ''}>${esc(L.team(t).name)}</option>`).join('')}</select></label>`;
  show(`<div class="rx-pick">${sel('a')}<span>VS</span>${sel('b')}</div><div class="rx-h2h"></div>`);
  const draw = () => {
    const [a, b] = ['a', 'b'].map(k => document.querySelector(`[data-rx="${k}"]`).value), box = document.querySelector('.rx-h2h');
    pair[key] = { a, b };
    if (!a || !b || a === b) { box.innerHTML = ''; return; }
    const met = everyGame().filter(({ g }) => (g.home === a && g.away === b) || (g.home === b && g.away === a)).reverse();
    const side = (g, t) => (g.home === t ? 'home' : 'away'), wins = t => met.filter(({ g }) => g.win === side(g, t)).length;
    const draws = met.filter(({ g }) => g.win === 'draw').length;
    box.innerHTML = `<div class="rx-vs"><div>${L.team(a).img(40)}<b>${esc(L.team(a).name)}</b></div><strong>${wins(a)} — ${wins(b)}${draws ? `<small>${draws} drawn</small>` : ''}</strong><div>${L.team(b).img(40)}<b>${esc(L.team(b).name)}</b></div></div>
      ${section('Ladder finish by season', `<table class="rx-teams rx-mid"><thead><tr><th>Season</th><th>${L.team(a).abbr}</th><th>${L.team(b).abbr}</th></tr></thead><tbody>${seasons.slice().reverse().map(s => `<tr><td>${s.name}</td><td>${placesOf(s)[a] || '—'}</td><td>${placesOf(s)[b] || '—'}</td></tr>`).join('')}</tbody></table>`)}
      ${section(`All meetings (${met.length})`, met.map(e => {
        const A = side(e.g, a), B = side(e.g, b);
        return `<div class="rx-line rx-met">${badge(a)}<b class="${e.g.win === A ? '' : 'dim'}">${scoreOf(e.g, A) || '–'}</b><b class="${e.g.win === B ? '' : 'dim'}">${scoreOf(e.g, B) || '–'}</b>${badge(b)}<small>${at(e)}${e.g.r == null ? ' 🏆' : ''}</small></div>`;
      }).join('') || none('They haven’t met yet.'))}`;
  };
  document.querySelectorAll('[data-rx]').forEach(s => s.addEventListener('change', draw));
  draw();
}

// ---------- styles ----------
let styled = false;
function styles() {
  if (styled) return;
  styled = true;
  const el = document.createElement('style');
  el.textContent = `
.rx { font-family:'DIN Next LT Pro', sans-serif; color:#fff; font-size:13px; }
.rx-none { color:#aaa; margin:8px 0; }
.rx-sec { margin-bottom:26px; }
.rx-sec h3 { margin:0 0 8px; font-size:15px; font-weight:700; color:#fff; }
.rx-scroll { overflow-x:auto; }
.rx-key { color:#8888aa; font-size:12px; margin:10px 4px 0; }
.rx-badge { display:inline-flex; align-items:center; gap:6px; white-space:nowrap; }
.rx-badge b { font-size:12px; }
.rx-line { display:flex; align-items:center; gap:10px; padding:9px 0; border-top:1px solid #2a2a3d; flex-wrap:wrap; }
.rx-line > span:first-child { color:#aaa; font-weight:700; min-width:22px; }
.rx-line > .rx-wide { min-width:72px !important; white-space:nowrap; }
.rx-line > b { font-size:15px; font-variant-numeric:tabular-nums; }
.rx-line > strong { font-size:14px; }
.rx-line small { color:#aaa; font-size:12px; }
.rx-met > span:first-child { color:#fff; min-width:64px; }
.rx-met .dim { color:#8888aa; }
.rx-met small { margin-left:auto; }
.rx-chart { display:block; width:100%; min-width:560px; }
.rx-chart text { fill:#aaa; font-size:11px; }
.rx-grid { border-collapse:separate; border-spacing:2px; font-size:12px; margin-top:10px; }
.rx-grid th { color:#aaa; font-size:11px; padding:5px 4px; min-width:30px; }
.rx-grid td { text-align:center; padding:0; }
.rx-grid th:first-child, .rx-grid td:first-child { position:sticky; left:0; background:#1e1e2f; z-index:1; text-align:left; padding:3px 10px 3px 4px; }
.rx .rx-p { padding:6px 7px; border-radius:4px; font-weight:700; font-variant-numeric:tabular-nums; }
.rx-p.in { background:#1a3a1a; color:#7ddb81; } .rx-p.top { background:#8f6a00; color:#fff; } .rx-p.last { background:#8B3A00; color:#fff; }
.rx-gen .rx-p { min-width:34px; font-size:13px; }
.rx-gen .champ { text-decoration:underline; text-underline-offset:3px; } .rx-gen .runner { font-style:italic; }
.rx-legend { display:flex; gap:12px; flex-wrap:wrap; align-items:center; margin-bottom:16px; font-size:12px; }
.rx-res { border-radius:4px; padding:3px 5px; min-width:40px; font-size:11px; line-height:1.3; white-space:nowrap; }
.rx-res span { display:block; color:#ddd; font-weight:700; }
.rx-res.w { background:#1a4a1a; } .rx-res.w b { color:#7ddb81; } .rx-res.l { background:#4a1a1a; } .rx-res.l b { color:#ff8f85; } .rx-res.d { background:#4a3a00; } .rx-res.d b { color:#ffbe4d; }
.rx-dash { color:#555; }
.rx-teams { border-collapse:collapse; width:100%; }
.rx-teams th { text-align:left; color:#aaa; font-size:11px; padding:7px 8px; white-space:nowrap; }
.rx-teams td { padding:7px 8px; border-top:1px solid #2a2a3d; white-space:nowrap; font-variant-numeric:tabular-nums; }
.rx-teams td > small { display:block; color:#9a9ab8; font-size:11px; }
.rx-mid th:not(:first-child), .rx-mid td:not(:first-child) { text-align:center; }
.rx-gold { color:#FFD700; font-weight:700; }
.rx-finals { display:grid; grid-template-columns:repeat(auto-fill, minmax(min(100%, 280px), 1fr)); gap:12px; }
.rx-final { background:#16213E; border:1px solid #2a2a4a; border-radius:8px; overflow:hidden; padding-bottom:7px; }
.rx-final > small { display:block; padding:6px 10px; color:#aaaacc; font-weight:700; font-size:11px; }
.rx-final > em { display:block; text-align:center; font-style:normal; color:#7ddb81; font-size:12px; font-weight:700; padding-top:5px; }
.rx-final.gf { border-color:#f0c040; } .rx-final.gf > small, .rx-final.gf > em { color:#f0c040; }
.rx-frow { display:flex; align-items:center; gap:9px; padding:6px 10px; border-top:1px solid #2a2a4a; color:#9a9ab8; }
.rx-frow span:not(.ck-tile):not(.ck-flag) { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:700; }
.rx-frow b { font-size:16px; white-space:nowrap; } .rx-frow.won { color:#fff; }
.rx-champ { display:flex; align-items:center; gap:14px; margin-bottom:16px; }
.rx-champ small { display:block; color:#f0c040; font-weight:700; font-size:12px; } .rx-champ b { font-size:22px; }
.rx-pick { display:flex; align-items:flex-end; gap:12px; margin-bottom:20px; }
.rx-pick label { flex:1; min-width:0; color:#aaa; font-size:12px; font-weight:700; } .rx-pick > span { color:#aaa; font-weight:700; padding-bottom:11px; }
.rx-pick select { display:block; width:100%; margin-top:6px; background:#2a2a3d; color:#fff; border:0; border-radius:6px; padding:10px 12px; font:inherit; font-size:14px; }
.rx-vs { display:flex; align-items:center; margin-bottom:22px; background:#2a2a3d; border-radius:8px; padding:14px 10px; text-align:center; }
.rx-vs > div { flex:1; min-width:0; display:flex; align-items:center; justify-content:center; gap:10px; flex-wrap:wrap; font-size:15px; }
.rx-vs > strong { font-size:26px; padding:0 14px; white-space:nowrap; } .rx-vs small { display:block; font-size:12px; color:#aaa; }
.rx-lt { max-width:720px; overflow-x:auto; } .rx-lt .ladder-title:not(:first-child) { margin-top:20px; } .rx-ck { max-width:720px; padding:0 !important; margin:0 !important; } .rx-ck .ck-ladder { position:static; }
.rx-del { margin-top:16px; background:none; border:1px solid #4a4a66; color:#aaa; border-radius:6px; padding:7px 12px; font:inherit; font-weight:700; cursor:pointer; }
.rx-del:hover { color:#fff; border-color:#aaa; }
@media (max-width:700px) { .records-header { flex-wrap:wrap; gap:8px 14px; } .records-content { padding:12px !important; }
  .rx-ck { overflow-x:auto; } .rx-ck .ck-ladder { border:0; background:none; padding:0; min-width:345px; } .rx-ck .ck-ladder.full { min-width:440px; }
  .rx-met small { margin-left:0; } .rx-vs > strong { font-size:21px; padding:0 8px; } }
`;
  document.head.appendChild(el);
}

window.MoreRecords = { has: s => !!SPORTS[s], open, category, tab, keep };
})();
