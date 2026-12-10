// GOAT Index - chaîne complète (barème v2) : collecte -> contrôles -> scores -> rapport.
// Les scores ne sont publiés que si tous les contrôles bloquants passent.
// Le rapport (reports/last_run.md) est toujours écrit, même en cas d'échec.

import fs from 'node:fs';
import path from 'node:path';
import { TOURS, collectTour, applyAliases } from '../src/collect.js';
import { collectPlayers, collectSuperSeries } from '../src/collect_extra.js';
import { V2, FAMILLES, scoreV2, withScores } from '../src/scoring_v2.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };

const aliases = read('src/aliases.json');
const checks = read('src/checks.json');
const openEraTitles = read('src/titres_ere_open.json');
const etalons = read('data/etalons_v2.json');
const report = [`# Rapport de collecte GOAT Index (barème v2)`, ``, `Date : ${new Date().toISOString()}`, ``];
let blocking = 0;

function baseline(tour) {
  const f = path.join(root, `data/baseline/${tour}.csv`);
  if (!fs.existsSync(f)) return {};
  const [, ...lines] = fs.readFileSync(f, 'utf8').trim().split('\n');
  return Object.fromEntries(lines.map(l => { const c = l.split(','); return [c[1], +c[2]]; }));
}

let superSeries = [];
try {
  superSeries = await collectSuperSeries(m => report.push(`- ${m}`));
  write('data/raw/superseries.json', JSON.stringify({ source: 'en.wikipedia.org, CC BY-SA 4.0', finals: superSeries }, null, 1));
} catch (err) { report.push(`- ÉCHEC Super Series : ${err.message}`); blocking++; }
report.push('');

const CSV_HEAD = ['rank', 'name', 'score', 'total', 'gs', 'gsFinalsLost', 'gsWonVsTripleChampion', 'calendarSlams', 'finals', 'm1000', 'superSeries', 'olympicGold', 'yearEndNo1', 'weeksNo1', 'seasonsTop10', 'bestRanking', 'titles'];

for (const [tour, cfg] of Object.entries(TOURS)) {
  report.push(`## ${tour.toUpperCase()}`, '');
  let data;
  try {
    data = applyAliases(await collectTour(cfg, m => report.push(`- ${m}`)), aliases);
  } catch (err) {
    report.push(`- ÉCHEC de la collecte : ${err.message}`, ''); blocking++; continue;
  }
  write(`data/raw/${tour}.json`, JSON.stringify({ source: 'en.wikipedia.org, CC BY-SA 4.0', ...data }, null, 1));

  // Fiches joueurs : titres en carrière et meilleur classement
  const names = [...new Set(data.events.filter(e => ['GS', 'FIN', 'YE', 'OLY'].includes(e.level) || (e.level === 'M1000' && e.result === 'W')).map(e => e.player).concat(Object.keys(data.weeksNo1)))].sort();
  const players = await collectPlayers(names, m => report.push(`- ${m}`));
  for (const [n, v] of Object.entries(openEraTitles)) if (!n.startsWith('_') && players[n]) players[n].titles = v || 0;
  write(`data/raw/players_${tour}.json`, JSON.stringify({ source: 'en.wikipedia.org, CC BY-SA 4.0', players }, null, 1));

  const rows = withScores(scoreV2(data, players, tour === 'atp' ? superSeries : [], V2), etalons[tour]);
  const by = Object.fromEntries(rows.map(r => [r.name, r]));

  // Contrôles bloquants : totaux connus.
  report.push('', '### Contrôles', '', '| Contrôle | Attendu | Trouvé | Résultat |', '| --- | --- | --- | --- |');
  let fails = 0;
  const line = (label, expect, found, ok = found === expect) => { if (!ok) fails++; report.push(`| ${label} | ${expect} | ${found} | ${ok ? 'OK' : 'ÉCHEC'} |`); };
  for (const c of checks[tour]) {
    if (c.weeksNo1) { line(`${c.player}, semaines n°1`, c.weeksNo1, data.weeksNo1[c.player] || 0); continue; }
    if (c.stat) { line(`${c.player}, ${c.stat}`, c.expect, by[c.player]?.stats?.[c.stat] ?? 'absent'); continue; }
    line(`${c.player}, ${c.level} ${c.result}`, c.expect, data.events.filter(e => e.player === c.player && e.level === c.level && e.result === c.result).length);
  }
  const years = new Set(data.events.filter(e => e.level === 'YE').map(e => e.year));
  const top50 = rows.slice(0, 50);
  const withTitles = top50.filter(r => players[r.name]?.titles != null).length;
  line('Finales de Grand Chelem', 'au moins 400', data.events.filter(e => e.level === 'GS').length, data.events.filter(e => e.level === 'GS').length >= 400);
  line('Lignes Masters 1000 / WTA 1000', 'au moins 400', data.events.filter(e => e.level === 'M1000').length, data.events.filter(e => e.level === 'M1000').length >= 400);
  line('Saisons de top 10', 'au moins 45', years.size, years.size >= 45);
  line('Top 50 avec un nombre de titres', 50, withTitles);
  if (tour === 'atp') line('Finales Super Series 1978-1989', 'au moins 200', superSeries.length, superSeries.length >= 200);
  blocking += fails;

  // Contrôle non bloquant : écarts avec la version de référence.
  const base = baseline(tour);
  report.push('', '### Top 20 et écart avec la référence', '', '| Rang | Nom | Score | Référence | Écart |', '| --- | --- | --- | --- | --- |');
  let alerts = 0;
  for (const r of rows.slice(0, 20)) {
    const b = base[r.name]; const d = b == null ? null : Math.round(10 * (r.score - b)) / 10;
    if (d != null && Math.abs(d) > 2) alerts++;
    report.push(`| ${r.rank} | ${r.name} | ${r.score} | ${b ?? 'nouveau'} | ${d == null ? '-' : (d > 0 ? '+' : '') + d}${d != null && Math.abs(d) > 2 ? ' (alerte)' : ''} |`);
  }
  if (alerts) report.push('', `${alerts} joueur(s) ont bougé de plus de 2 points : à vérifier avant publication.`);
  report.push('');

  if (!fails) {
    write(`data/scores/${tour}.json`, JSON.stringify({ method: 'GOAT Index v2', points: V2.points, families: FAMILLES, etalon: etalons[tour], generatedAt: new Date().toISOString(), source: 'en.wikipedia.org, CC BY-SA 4.0', players: rows }, null, 1));
    write(`data/scores/${tour}.csv`, [CSV_HEAD.join(','), ...rows.map(r => CSV_HEAD.map(k => JSON.stringify(r[k] ?? r.stats[k] ?? '')).join(','))].join('\n') + '\n');
    report.push(`Scores ${tour.toUpperCase()} publiés dans data/scores/${tour}.json.`, '');
  } else {
    report.push(`${fails} contrôle(s) en échec : scores ${tour.toUpperCase()} NON publiés, la version précédente reste en ligne.`, '');
  }
}

report.push('---', blocking ? `Résultat : ${blocking} contrôle(s) bloquant(s) en échec.` : 'Résultat : tous les contrôles bloquants sont passés.');
write('reports/last_run.md', report.join('\n') + '\n');
console.log(report.join('\n'));
write('reports/status', blocking ? 'fail' : 'ok');
