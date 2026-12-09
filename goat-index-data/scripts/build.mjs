// GOAT Index - chaîne complète : collecte -> contrôles -> scores -> rapport.
// Les scores ne sont publiés que si tous les contrôles bloquants passent.
// Le rapport (reports/last_run.md) est toujours écrit, même en cas d'échec.

import fs from 'node:fs';
import path from 'node:path';
import { TOURS, collectTour, applyAliases } from '../src/collect.js';
import { V1, scoreV1 } from '../src/scoring_v1.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const read = f => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };

const aliases = read('src/aliases.json');
const checks = read('src/checks.json');
const report = [`# Rapport de collecte GOAT Index`, ``, `Date : ${new Date().toISOString()}`, ``];
let blocking = 0;

// Probabilité GOAT : part des pondérations tirées au hasard (loi uniforme sur les 4 piliers)
// où chaque joueur termine n°1. Générateur pseudo-aléatoire fixe pour un résultat reproductible.
function probability(rows, draws = 5000) {
  let s = 42; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
  const K = ['palmares', 'domination', 'pic', 'longevite'];
  const top = rows.slice(0, 30); const wins = {};
  for (let i = 0; i < draws; i++) {
    const e = K.map(() => -Math.log(1 - rnd())); const t = e.reduce((a, b) => a + b, 0);
    let best = null, bs = -1;
    for (const p of top) { const sc = K.reduce((a, k, j) => a + (e[j] / t) * p[k], 0); if (sc > bs) { bs = sc; best = p.name; } }
    wins[best] = (wins[best] || 0) + 1;
  }
  return Object.fromEntries(Object.entries(wins).map(([n, w]) => [n, Math.round(1000 * w / draws) / 10]).sort((a, b) => b[1] - a[1]));
}

function baseline(tour) {
  const f = path.join(root, `data/baseline/${tour}.csv`);
  if (!fs.existsSync(f)) return {};
  const [, ...lines] = fs.readFileSync(f, 'utf8').trim().split('\n');
  return Object.fromEntries(lines.map(l => { const c = l.split(','); return [c[1], +c[2]]; }));
}

const CSV_HEAD = 'rank,name,score,palmares,domination,pic,longevite,gs,gsF,fin,m,olyG,w1,ye1,ye2,top10,bigFinalWins,careerSlam';

for (const [tour, cfg] of Object.entries(TOURS)) {
  report.push(`## ${tour.toUpperCase()}`, '');
  let data;
  try {
    data = applyAliases(await collectTour(cfg, m => report.push(`- ${m}`)), aliases);
  } catch (err) {
    report.push(`- ÉCHEC de la collecte : ${err.message}`, '');
    blocking++;
    continue;
  }
  write(`data/raw/${tour}.json`, JSON.stringify({ source: 'en.wikipedia.org, CC BY-SA 4.0', ...data }, null, 1));

  // Contrôles bloquants : totaux connus.
  report.push('', '### Contrôles', '', '| Contrôle | Attendu | Trouvé | Résultat |', '| --- | --- | --- | --- |');
  let fails = 0;
  for (const c of checks[tour]) {
    const label = c.weeksNo1 ? `${c.player}, semaines n°1` : `${c.player}, ${c.level} ${c.result}`;
    const expect = c.weeksNo1 ?? c.expect;
    const found = c.weeksNo1 ? (data.weeksNo1[c.player] || 0)
      : data.events.filter(e => e.player === c.player && e.level === c.level && e.result === c.result).length;
    const ok = found === expect; if (!ok) fails++;
    report.push(`| ${label} | ${expect} | ${found} | ${ok ? 'OK' : 'ÉCHEC'} |`);
  }
  const years = new Set(data.events.filter(e => e.level === 'YE').map(e => e.year));
  const minYear = Math.min(...years), lastYear = Math.max(...years);
  const volume = [
    ['Finales de Grand Chelem', data.events.filter(e => e.level === 'GS').length, 400],
    ['Lignes Masters 1000 / WTA 1000', data.events.filter(e => e.level === 'M1000').length, 400],
    [`Saisons de top 10 (${minYear}-${lastYear})`, years.size, 45],
  ];
  for (const [label, n, min] of volume) { const ok = n >= min; if (!ok) fails++; report.push(`| ${label} | au moins ${min} | ${n} | ${ok ? 'OK' : 'ÉCHEC'} |`); }
  blocking += fails;

  const rows = scoreV1(data, V1);
  const prob = probability(rows);
  const base = baseline(tour);

  // Contrôle non bloquant : écarts avec la version précédente.
  report.push('', '### Top 15 et écart avec la version précédente', '', '| Rang | Nom | Score | Précédent | Écart |', '| --- | --- | --- | --- | --- |');
  let alerts = 0;
  for (const r of rows.slice(0, 15)) {
    const b = base[r.name]; const d = b == null ? null : Math.round(10 * (r.score - b)) / 10;
    if (d != null && Math.abs(d) > 5) alerts++;
    report.push(`| ${r.rank} | ${r.name} | ${r.score} | ${b ?? 'nouveau'} | ${d == null ? '-' : (d > 0 ? '+' : '') + d}${d != null && Math.abs(d) > 5 ? ' (alerte)' : ''} |`);
  }
  report.push('', `Probabilité GOAT (5 000 pondérations tirées au hasard) : ${Object.entries(prob).map(([n, p]) => `${n} ${p} %`).join(', ')}`, '');
  if (alerts) report.push(`${alerts} joueur(s) ont bougé de plus de 5 points : à vérifier avant publication.`, '');

  if (!fails) {
    write(`data/scores/${tour}.json`, JSON.stringify({ method: 'GOAT Index v1', weights: V1.weights, generatedAt: new Date().toISOString(), source: 'en.wikipedia.org, CC BY-SA 4.0', probability: prob, players: rows }, null, 1));
    write(`data/scores/${tour}.csv`, [CSV_HEAD, ...rows.map(r => CSV_HEAD.split(',').map(k => JSON.stringify(r[k] ?? '')).join(','))].join('\n') + '\n');
    report.push(`Scores ${tour.toUpperCase()} publiés dans data/scores/${tour}.json.`, '');
  } else {
    report.push(`${fails} contrôle(s) en échec : scores ${tour.toUpperCase()} NON publiés, la version précédente reste en ligne.`, '');
  }
}

report.push('---', blocking ? `Résultat : ${blocking} contrôle(s) bloquant(s) en échec.` : 'Résultat : tous les contrôles bloquants sont passés.');
write('reports/last_run.md', report.join('\n') + '\n');
console.log(report.join('\n'));
write('reports/status', blocking ? 'fail' : 'ok');
