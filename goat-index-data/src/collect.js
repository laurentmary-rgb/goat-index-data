// GOAT Index - collecteur tennis (circuits ATP et WTA)
// Source : Wikipédia anglophone (CC BY-SA 4.0), via l'API officielle action=parse.
// Sortie : des « événements » normalisés { year, event, level, result, player }
// et le total de semaines n°1 par joueur.

import { DOMParser } from 'linkedom';

const API = 'https://en.wikipedia.org/w/api.php';
const UA = 'GOATIndexBot/1.0 (https://github.com/laurentmary-rgb/goat-index-data)';

export const TOURS = {
  atp: {
    gs: "List of Grand Slam men's singles finals",
    fin: 'ATP Finals',
    m1000: 'ATP Masters 1000 tournaments',
    olyRow: /^Men's singles/i,
    rankings: 'ATP rankings',
    no1: 'List of ATP number 1 ranked singles tennis players',
  },
  wta: {
    gs: "List of Grand Slam women's singles finals",
    fin: 'WTA Finals',
    m1000: 'WTA 1000 tournaments',
    olyRow: /^Women's singles/i,
    rankings: 'WTA rankings',
    no1: 'List of WTA number 1 ranked singles tennis players',
  },
};

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function fetchDoc(page) {
  const url = `${API}?action=parse&format=json&formatversion=2&prop=text&redirects=1&page=${encodeURIComponent(page)}`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.ok) {
      const j = await res.json();
      if (j.error) throw new Error(`${page}: ${j.error.info}`);
      return new DOMParser().parseFromString(`<html><body>${j.parse.text}</body></html>`, 'text/html');
    }
    await sleep(2000 * attempt);
  }
  throw new Error(`${page}: Wikipédia ne répond pas`);
}

// Joueurs d'une cellule. Wikipédia ne met un lien que sur la première mention d'un joueur :
// on prend le titre du lien quand il existe, sinon le texte nettoyé de la cellule.
const NOT_PERSON = /^(File|Help|Wikipedia|Template|Category):| at the | Olympics$|pandemic|^List of|Open Era|tennis$|Championships$/i;
function linkedPlayers(cell) {
  return [...cell.querySelectorAll('a[title]')]
    .filter(a => !a.closest('.flagicon, sup, .reference') && !NOT_PERSON.test(a.getAttribute('title')))
    .map(a => a.getAttribute('title').replace(/ \((tennis|tennis player)\)$/, ''));
}
function cleanName(s) {
  return s.replace(/\[[^\]]*\]/g, '').replace(/\([^)]*\)/g, '').replace(/[☆‡†*★§#^+]/g, '').replace(/\s+/g, ' ').trim();
}
function playersIn(cell, { many = false } = {}) {
  if (!cell) return [];
  const linked = linkedPlayers(cell);
  if (many) return linked;
  if (linked.length) return linked.slice(0, 1);
  const t = cleanName(cell.textContent || '');
  return t && !/^(—|–|-|N\/A|Not held|Cancelled)$/i.test(t) && !/not held|cancel|no competition/i.test(t) ? [t] : [];
}

// Table HTML -> grille, en dépliant rowspan / colspan.
function grid(table) {
  const out = [];
  [...table.querySelectorAll('tr')].forEach((tr, r) => {
    out[r] = out[r] || [];
    let c = 0;
    for (const cell of tr.querySelectorAll('th,td')) {
      while (out[r][c]) c++;
      const rs = +cell.getAttribute('rowspan') || 1, cs = +cell.getAttribute('colspan') || 1;
      for (let i = 0; i < rs; i++) for (let k = 0; k < cs; k++) {
        out[r + i] = out[r + i] || [];
        out[r + i][c + k] = cell;
      }
      c += cs;
    }
  });
  return out;
}
const txt = c => (c?.textContent || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
const yearOf = s => { const m = String(s).match(/(19|20)\d\d/); return m ? +m[0] : null; };
function heading(t) {
  let e = t;
  for (let k = 0; k < 15 && e; k++) {
    e = e.previousElementSibling;
    if (!e) break;
    if (/^H[2-4]$/.test(e.tagName) || e.classList?.contains('mw-heading')) return txt(e);
  }
  return txt(t.querySelector('caption'));
}
const tables = d => [...d.querySelectorAll('table.wikitable')];
const headerRow = t => [...(t.querySelector('tr')?.querySelectorAll('th,td') || [])].map(txt);
const col = (hdr, re, fallback) => { const i = hdr.findIndex(h => re.test(h)); return i >= 0 ? i : fallback; };

export async function collectTour(cfg, log = () => {}) {
  const ev = [];
  const push = (year, event, level, result, players) => players.forEach(player => ev.push({ year, event, level, result, player }));

  // 1. Finales de Grand Chelem, ère Open
  {
    const d = await fetchDoc(cfg.gs);
    const t = tables(d).find(t => /Open Era/i.test(heading(t))) || tables(d).find(t => /Champion/i.test(headerRow(t).join(' ')));
    const h = headerRow(t);
    const cE = col(h, /Championship|Tournament|Event/i, 1), cW = col(h, /^(Champions?|Winners?)$/i, 2), cF = col(h, /Runner/i, 3);
    for (const row of grid(t).slice(1)) {
      const y = yearOf(txt(row[0])); if (!y || y < 1968) continue;
      const e = txt(row[cE]);
      push(y, e, 'GS', 'W', playersIn(row[cW]));
      push(y, e, 'GS', 'F', playersIn(row[cF]));
    }
    log(`Grands Chelems : ${ev.length} lignes`);
  }
  // 2. Masters de fin d'année. L'année 1986 a eu deux éditions côté WTA (mars et novembre) :
  // l'édition est identifiée par le texte de la cellule année, pas seulement l'année.
  {
    const n0 = ev.length;
    const d = await fetchDoc(cfg.fin);
    const t = tables(d).find(t => /Singles/i.test(heading(t)) && /Champion/i.test(headerRow(t).join(' ')))
      || tables(d).find(t => /Champion/i.test(headerRow(t).join(' ')) && /Runner/i.test(headerRow(t).join(' ')));
    const h = headerRow(t);
    const cW = col(h, /Champion|Winner/i, 1), cF = col(h, /Runner/i, 2);
    for (const row of grid(t).slice(1)) {
      const yt = txt(row[0]); const y = yearOf(yt); if (!y) continue;
      const edition = /Nov/i.test(yt) ? `${cfg.fin} (Nov)` : cfg.fin;
      push(y, edition, 'FIN', 'W', playersIn(row[cW]));
      push(y, edition, 'FIN', 'F', playersIn(row[cF]));
    }
    log(`Masters de fin d'année : ${ev.length - n0} lignes`);
  }
  // 3. Masters 1000 / WTA 1000 : un tableau par saison
  {
    const n0 = ev.length;
    const d = await fetchDoc(cfg.m1000);
    for (const t of tables(d)) {
      const y = yearOf(heading(t));
      const h = headerRow(t);
      if (!y || !/champion/i.test(h.join(' '))) continue;
      const cW = col(h, /champion|winner/i, 1), cF = col(h, /runner|finalist/i, 2);
      for (const row of grid(t).slice(1)) {
        const name = txt(row[0]).replace(/Singles.*$/i, '').trim();
        if (!name || /^(Tournament|Event)$/i.test(name)) continue;
        push(y, name, 'M1000', 'W', playersIn(row[cW]));
        push(y, name, 'M1000', 'F', playersIn(row[cF]));
      }
    }
    log(`Masters 1000 / WTA 1000 : ${ev.length - n0} lignes`);
  }
  // 4. Jeux olympiques (ère Open : depuis 1988)
  {
    const n0 = ev.length;
    const d = await fetchDoc('List of Olympic medalists in tennis');
    for (const t of tables(d)) {
      const y = yearOf(heading(t));
      if (!y || y < 1988) continue;
      const row = grid(t).find(r => cfg.olyRow.test(txt(r[0])));
      if (!row) continue;
      push(y, 'Olympics', 'OLY', 'G', playersIn(row[1]));
      push(y, 'Olympics', 'OLY', 'S', playersIn(row[2]));
      push(y, 'Olympics', 'OLY', 'B', playersIn(row[3], { many: true }));
    }
    log(`Jeux olympiques : ${ev.length - n0} lignes`);
  }
  // 5. Top 10 de fin d'année. Une cellule peut contenir deux joueuses à égalité
  // (WTA 1995 et 1996) : on garde tous les noms liés de la cellule.
  {
    const n0 = ev.length;
    const d = await fetchDoc(cfg.rankings);
    const t = tables(d).find(t => /Year-end top 10/i.test(heading(t)));
    for (const row of grid(t).slice(1)) {
      const y = yearOf(txt(row[0])); if (!y) continue;
      for (let k = 1; k <= 10; k++) {
        const many = playersIn(row[k], { many: true });
        push(y, 'Year-end ranking', 'YE', String(k), many.length > 1 ? many : playersIn(row[k]));
      }
    }
    log(`Top 10 de fin d'année : ${ev.length - n0} lignes`);
  }
  // 6. Semaines n°1 (total carrière)
  const weeksNo1 = {};
  {
    const d = await fetchDoc(cfg.no1);
    const t = tables(d).find(t => /Total/i.test(heading(t)) && /Weeks/i.test(headerRow(t).join(' ')))
      || tables(d).find(t => /Total/i.test(heading(t)));
    const h = headerRow(t);
    const cP = col(h, /Player/i, 1), cW = col(h, /Weeks/i, 2);
    for (const row of grid(t).slice(1)) {
      const p = playersIn(row[cP])[0]; const w = +txt(row[cW]).replace(/\D/g, '');
      if (p && w) weeksNo1[p] = w;
    }
    log(`Semaines n°1 : ${Object.keys(weeksNo1).length} joueurs`);
  }
  // Le top 10 de fin d'année abrège parfois les prénoms (« J. Connors ») :
  // on les résout avec les noms complets vus ailleurs.
  const full = new Set(ev.filter(e => e.level !== 'YE').map(e => e.player).concat(Object.keys(weeksNo1)));
  const key = n => { const p = n.split(' '); return (p[0][0] + ' ' + p.slice(1).join(' ')).toLowerCase(); };
  const byKey = {}; for (const n of full) (byKey[key(n)] = byKey[key(n)] || []).push(n);
  for (const e of ev) if (e.level === 'YE' && /^[A-Z]\. /.test(e.player)) {
    const m = byKey[e.player.replace('. ', ' ').toLowerCase()];
    if (m && m.length === 1) e.player = m[0];
  }
  // Dédoublonnage : certaines lignes sont dépliées deux fois (rowspan).
  const seen = new Set();
  const events = ev.filter(e => { const k = [e.year, e.event, e.level, e.result, e.player].join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
  return { events, weeksNo1 };
}

// Noms à harmoniser (noms d'épouse, graphies Wikipédia différentes selon les pages).
export function applyAliases(data, aliases) {
  // Un alias peut renvoyer une liste : cellule à égalité (« S. Graf M. Seles ») -> deux joueuses.
  const out = [];
  for (const e of data.events) {
    const a = aliases[e.player];
    if (Array.isArray(a)) a.forEach(p => out.push({ ...e, player: p }));
    else if (a === '') continue; // lien Wikipédia erroné : ligne ignorée
    else out.push({ ...e, player: a || e.player });
  }
  data.events = out;
  const fix = n => (typeof aliases[n] === 'string' ? aliases[n] : n);
  const w = {};
  for (const [n, v] of Object.entries(data.weeksNo1)) w[fix(n)] = Math.max(w[fix(n)] || 0, v);
  data.weeksNo1 = w;
  return data;
}
