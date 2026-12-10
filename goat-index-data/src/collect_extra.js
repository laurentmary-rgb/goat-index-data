// GOAT Index - collectes complémentaires pour le barème v2
// 1. Fiche Wikipédia de chaque joueur : titres en carrière (ère Open) et meilleur classement.
// 2. Grand Prix Super Series 1978-1989 : grands tournois d'avant les Masters 1000.
// Source : Wikipédia anglophone (CC BY-SA 4.0), pages brutes (index.php?action=raw).

const UA = 'GOATIndexBot/1.0 (https://github.com/laurentmary-rgb/goat-index-data)';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function rawPage(title) {
  const url = `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(title)}&action=raw`;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 404) return null;
    if (res.ok) return res.text();
    await sleep(5000 * attempt);
  }
  throw new Error(`${title}: Wikipédia ne répond pas`);
}

const field = (txt, re) => { const m = txt.match(new RegExp('^\\s*\\|\\s*' + re + '\\s*=\\s*(.*)$', 'm')); return m ? m[1] : null; };
const unlink = s => s.replace(/\[\[[^\]|]*\|/g, '');
const noRefs = s => s.replace(/<ref[\s\S]*?(<\/ref>|\/>)/g, '');

// Lit la fiche d'un joueur : suit les redirections, essaie « (tennis) » pour les homonymes.
export async function playerInfo(name) {
  let title = name, txt = null;
  for (let hop = 0; hop < 4; hop++) {
    txt = await rawPage(title);
    if (txt == null) break;
    const m = txt.match(/^\s*#REDIRECT\s*\[\[([^\]|#]+)/i);
    if (m) { title = m[1]; continue; }
    if (!/singles_?titles/.test(txt) && hop === 0 && !/\(tennis/.test(title)) { title = `${name} (tennis)`; continue; }
    break;
  }
  if (!txt) return { title };
  const st = noRefs(unlink(field(txt, 'singles_?titles') || ''));
  // « 68 (41 Open Era titles listed by ATP) », « 129 (67 during Open Era) » : on garde le chiffre de l'ère Open
  const oe = st.match(/(\d+)\s+Open[ -]Era\s+titles/i) || st.match(/(\d+)\s+(?:titles\s+)?during\s+(?:the\s+)?Open[ -]Era/i);
  const all = st.match(/(\d+)/);
  const hr = unlink(field(txt, 'highest_?singles_?ranking') || '');
  const best = hr.match(/No\.?\s*'*\s*(\d+)/);
  return { title, titles: oe ? +oe[1] : all ? +all[1] : null, titlesOpenEraStated: !!oe, best: best ? +best[1] : null };
}

export async function collectPlayers(names, log = () => {}) {
  const out = {};
  for (const n of names) {
    try { out[n] = await playerInfo(n); } catch (e) { out[n] = { error: e.message }; }
    await sleep(800);
  }
  log(`Fiches joueurs : ${Object.values(out).filter(v => v.titles != null).length} / ${names.length} avec un nombre de titres`);
  return out;
}

// Grand Prix Super Series (1978-1989) : un tableau par saison, vainqueur et finaliste.
export async function collectSuperSeries(log = () => {}) {
  let s = await rawPage('Grand Prix Super Series');
  s = s.slice(0, s.indexOf('==Records=='));
  const parts = s.split(/===(\d{4}) Grand Prix – Super Series===/);
  const out = [];
  for (let i = 1; i < parts.length; i += 2) {
    const year = +parts[i];
    for (const r of parts[i + 1].split('\n|-')) {
      const m = r.match(/!\s*scope="row"[^|]*\|(.*)/);
      if (!m) continue;
      const lines = r.split('\n').filter(l => l.startsWith('|') && !l.startsWith('|-'));
      if (lines.length < 2) continue;
      const name = l => {
        const ls = [...l.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)].map(x => x[1]).filter(x => !/^(File|Image):/.test(x));
        return ls.length ? ls[0].replace(' (tennis)', '') : null;
      };
      const W = name(lines[0]), F = name(lines[1]);
      if (W) out.push({ year, event: m[1].replace(/\[\[[^|\]]*\|([^\]]*)\]\]/g, '$1').trim(), W, F });
    }
  }
  log(`Grand Prix Super Series : ${out.length} finales (1978-1989)`);
  return out;
}
