// GOAT Index - barème tennis v2 (figé le 10 décembre 2026)
// Base : fichier GOAT LIST.xlsx de Laurent, puis décisions du 10 décembre 2026 :
// - le coefficient d'époque est remplacé par une mesure de l'adversité (+1 000 par Grand Chelem
//   gagné en finale contre un joueur qui en compte au moins 3) ;
// - bonus Grand Chelem calendaire (+5 000) ;
// - ère Open uniquement, titres en carrière compris ;
// - avant 1990, les grands tournois (Grand Prix Super Series 1978-1989) comptent comme des Masters 1000,
//   avec 9 tournois par saison au total (un titre vaut 500 × 9 / nombre de tournois de l'année) ;
// - score affiché = 100 × racine(total / étalon), étalon figé (data/etalons_v2.json).
export const V2 = {
  points: {
    GC: 5000, FINALE_GC: 1000, MASTERS: 1000, M1000: 500, JO_OR: 1000, JO_ARGENT: 200,
    FIN_ANNEE_N1: 500, SEMAINE_N1: 10, SEMAINE_N2: 3, SEMAINE_N3: 1, SEMAINE_TOP10: 0.1, TITRE: 100,
    A_ETE_N1: 3000, A_ETE_N2: 1000, UN_OR_OLYMPIQUE: 2000, UN_GC: 3000, TROIS_GC_DIFFERENTS: 2000, QUATRE_GC: 5000,
    ADVERSITE: 1000, CALENDAIRE: 5000,
  },
  superSeriesPerSeason: 9,
};

// Familles de critères (pour le configurateur du site)
export const FAMILLES = {
  'Grands Chelems': ['Grands Chelems', 'Finales de Grand Chelem perdues', 'Adversité en finale', 'Jalons Grand Chelem', 'Grand Chelem calendaire'],
  'Autres grands titres': ['Masters de fin d\'année', 'Masters 1000 et équivalents', 'Jeux olympiques'],
  'Classement': ['Saisons finies n°1', 'Semaines n°1', 'Semaines n°2 et n°3 (estimées)', 'Semaines top 10 (estimées)', 'A été n°1 ou n°2'],
  'Titres en carrière': ['Titres en carrière'],
};

export function scoreV2({ events, weeksNo1 }, players, superSeries = [], cfg = V2) {
  const X = cfg.points;
  const SL = ['Australian Open', 'French Open', 'Wimbledon', 'US Open'];
  const gsc = {}, finals = {};
  for (const e of events) if (e.level === 'GS') {
    (finals[e.year + '|' + e.event] = finals[e.year + '|' + e.event] || {})[e.result] = e.player;
    if (e.result === 'W') gsc[e.player] = (gsc[e.player] || 0) + 1;
  }
  const P = {};
  const get = n => (P[n] = P[n] || { GC: 0, F: 0, FIN: 0, M: 0, G: 0, S: 0, YE1: 0, YE2: 0, YE3: 0, TOP10: 0, W1: 0, ADV: 0, won: new Set(), sy: {} });
  for (const e of events) {
    const c = get(e.player);
    if (e.level === 'GS' && e.result === 'W') {
      c.GC++; c.won.add(e.event); (c.sy[e.year] = c.sy[e.year] || new Set()).add(e.event);
      const opp = finals[e.year + '|' + e.event]?.F;
      if (opp && (gsc[opp] || 0) >= 3) c.ADV++;
    }
    if (e.level === 'GS' && e.result === 'F') c.F++;
    if (e.level === 'FIN' && e.result === 'W') c.FIN++;
    if (e.level === 'M1000' && e.result === 'W') c.M++;
    if (e.level === 'OLY' && e.result === 'G') c.G++;
    if (e.level === 'OLY' && e.result === 'S') c.S++;
    if (e.level === 'YE') {
      const k = +e.result;
      if (k === 1) c.YE1++; if (k === 2) c.YE2++; if (k === 3) c.YE3++;
      c.TOP10++;
    }
  }
  for (const [n, w] of Object.entries(weeksNo1)) get(n).W1 = w;
  const perYear = {};
  for (const s of superSeries) perYear[s.year] = (perYear[s.year] || 0) + 1;
  const ss = {}, ssN = {};
  for (const s of superSeries) {
    ss[s.W] = (ss[s.W] || 0) + X.M1000 * Math.min(1, cfg.superSeriesPerSeason / perYear[s.year]);
    ssN[s.W] = (ssN[s.W] || 0) + 1;
  }
  const rows = Object.entries(P).map(([name, c]) => {
    const info = players[name] || {};
    let best = info.best ?? null;
    if (c.W1 > 0) best = 1;
    if (best == null && c.YE2 > 0) best = 2;
    const titres = info.titles || 0;
    const cal = Object.values(c.sy).filter(s => s.size === 4).length;
    const pts = {
      'Grands Chelems': X.GC * c.GC,
      'Finales de Grand Chelem perdues': X.FINALE_GC * c.F,
      'Adversité en finale': X.ADVERSITE * c.ADV,
      'Jalons Grand Chelem': (c.GC >= 1 ? X.UN_GC : 0) + (c.won.size >= 3 ? X.TROIS_GC_DIFFERENTS : 0) + (c.won.size === 4 ? X.QUATRE_GC : 0),
      'Grand Chelem calendaire': X.CALENDAIRE * cal,
      'Masters de fin d\'année': X.MASTERS * c.FIN,
      'Masters 1000 et équivalents': X.M1000 * c.M + (ss[name] || 0),
      'Jeux olympiques': X.JO_OR * c.G + X.JO_ARGENT * c.S + (c.G >= 1 ? X.UN_OR_OLYMPIQUE : 0),
      'Saisons finies n°1': X.FIN_ANNEE_N1 * c.YE1,
      'Semaines n°1': X.SEMAINE_N1 * c.W1,
      'Semaines n°2 et n°3 (estimées)': X.SEMAINE_N2 * 52 * c.YE2 + X.SEMAINE_N3 * 52 * c.YE3,
      'Semaines top 10 (estimées)': X.SEMAINE_TOP10 * 52 * c.TOP10,
      'A été n°1 ou n°2': (best === 1 ? X.A_ETE_N1 : 0) + (best != null && best <= 2 ? X.A_ETE_N2 : 0),
      'Titres en carrière': X.TITRE * titres,
    };
    const total = Object.values(pts).reduce((a, b) => a + b, 0);
    return {
      name, total: Math.round(10 * total) / 10, points: pts,
      stats: { gs: c.GC, gsFinalsLost: c.F, gsWonVsTripleChampion: c.ADV, calendarSlams: cal, careerSlam: c.won.size === 4,
        finals: c.FIN, m1000: c.M, superSeries: ssN[name] || 0, olympicGold: c.G, olympicSilver: c.S,
        yearEndNo1: c.YE1, weeksNo1: c.W1, seasonsTop10: c.TOP10, bestRanking: best, titles: titres },
    };
  });
  return rows.sort((a, b) => b.total - a.total);
}

// Score sur 100 en racine carrée, étalon figé : un joueur retraité ne bouge plus ; un record battu dépasse 100.
export function withScores(rows, etalon) {
  return rows.map((r, i) => ({ rank: i + 1, ...r, score: Math.round(1000 * Math.sqrt(r.total / etalon)) / 10 }));
}
