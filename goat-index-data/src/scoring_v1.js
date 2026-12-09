// GOAT Index — barème v1 (proposition, 9 déc. 2026)
// Changements par rapport à v0 :
// - courbe concave (puissance 0,6) : le classement est moins « exponentiel »
// - Grand Chelem renforcé face aux finales et aux Masters 1000
// - classement de fin d'année gradué (n°2, n°3… comptent aussi)
// - bonus « grande finale » : un Grand Chelem gagné contre un joueur qui en compte au moins 3
// - pic = moyenne des 2 meilleures saisons (moins sensible à une saison isolée)
export const V1 = {
  weights: { palmares: 0.45, domination: 0.25, pic: 0.15, longevite: 0.15 },
  points: { GS: { W: 100, F: 30 }, FIN: { W: 45, F: 20 }, M1000: { W: 20, F: 8 }, OLY: { G: 40, S: 20, B: 12 } },
  bonus: { careerSlam: 40, calendarSlam: 100, goldenSlam: 20, bigFinalWin: 15 },
  ye: { 1: 40, 2: 20, 3: 10, 4: 5, 5: 3 },
  perWeekNo1: 1,
  longevite: { top10: 1, bigSeason: 0.5 },
  curve: 0.6,
  picSeasons: 2,
};

export function scoreV1(data, cfg = V1) {
  const SL = ['Australian Open', 'French Open', 'Wimbledon', 'US Open'];
  const P = {};
  const get = n => (P[n] = P[n] || { name: n, raw: { palmares: 0, domination: 0, pic: 0, longevite: 0 }, s: { gs: 0, gsF: 0, fin: 0, m: 0, olyG: 0, w1: 0, ye1: 0, ye2: 0, top10: 0, bigFinalWins: 0 }, seasons: {}, won: new Set(), sy: {} });
  const gsCount = {};
  data.events.filter(e => e.level === 'GS' && e.result === 'W').forEach(e => gsCount[e.player] = (gsCount[e.player] || 0) + 1);
  const finals = {};
  data.events.filter(e => e.level === 'GS').forEach(e => { const k = e.year + e.event; (finals[k] = finals[k] || {})[e.result] = e.player; });
  for (const e of data.events) {
    const p = get(e.player);
    const pts = cfg.points[e.level]?.[e.result];
    if (pts) { p.raw.palmares += pts; p.seasons[e.year] = (p.seasons[e.year] || 0) + pts; }
    if (e.level === 'GS' && e.result === 'W') {
      p.s.gs++; p.won.add(e.event); (p.sy[e.year] = p.sy[e.year] || new Set()).add(e.event);
      const opp = finals[e.year + e.event]?.F;
      if (opp && (gsCount[opp] || 0) >= 3) { p.raw.palmares += cfg.bonus.bigFinalWin; p.s.bigFinalWins++; }
    }
    if (e.level === 'GS' && e.result === 'F') p.s.gsF++;
    if (e.level === 'FIN' && e.result === 'W') p.s.fin++;
    if (e.level === 'M1000' && e.result === 'W') p.s.m++;
    if (e.level === 'OLY' && e.result === 'G') p.s.olyG++;
    if (e.level === 'YE') {
      p.s.top10++;
      const yp = cfg.ye[e.result] || 0;
      p.raw.domination += yp; p.seasons[e.year] = (p.seasons[e.year] || 0) + yp;
      if (e.result === '1') p.s.ye1++; if (e.result === '2') p.s.ye2++;
    }
  }
  for (const [n, w] of Object.entries(data.weeksNo1)) { const p = get(n); p.s.w1 = w; p.raw.domination += w * cfg.perWeekNo1; }
  for (const p of Object.values(P)) {
    const career = SL.every(s => p.won.has(s));
    const cal = Object.values(p.sy).some(s => s.size === 4);
    p.s.careerSlam = career;
    if (career) p.raw.palmares += cfg.bonus.careerSlam;
    if (cal) p.raw.palmares += cfg.bonus.calendarSlam;
    if (career && p.s.olyG) p.raw.palmares += cfg.bonus.goldenSlam;
    const best = Object.values(p.seasons).sort((a, b) => b - a);
    p.raw.pic = best.slice(0, cfg.picSeasons).reduce((a, b) => a + b, 0) / cfg.picSeasons;
    p.raw.longevite = p.s.top10 * cfg.longevite.top10 + Object.keys(p.seasons).length * cfg.longevite.bigSeason;
  }
  const L = Object.values(P);
  const mx = {};
  for (const k of ['palmares', 'domination', 'pic', 'longevite']) mx[k] = Math.max(...L.map(p => p.raw[k])) || 1;
  for (const p of L) {
    p.pl = {};
    for (const k in mx) p.pl[k] = Math.round(1000 * Math.pow(p.raw[k] / mx[k], cfg.curve)) / 10;
    p.score = Math.round(10 * Object.entries(cfg.weights).reduce((a, [k, w]) => a + w * p.pl[k], 0)) / 10;
  }
  return L.sort((a, b) => b.score - a.score).map((p, i) => ({ rank: i + 1, name: p.name, score: p.score, ...p.pl, ...p.s }));
}
