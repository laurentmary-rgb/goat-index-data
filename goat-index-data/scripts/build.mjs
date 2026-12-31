// GOAT Index · Tennis V2. « node scripts/build.mjs » collecte et valide les deux circuits.
// --replay : contrôle des relevés locaux, sans réseau ni écriture. --test : tests de régression.
// --preview : export privé hors du dépôt depuis le dernier relevé techniquement valide.
// Pour valider une évolution des 20 premiers, relire la proposition et remplacer ensemble les
// deux CSV data/baseline/. Aucune modification du barème ou du programme n'est nécessaire.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { V2, FAMILLES, scoreV2, withScores } from '../src/scoring_v2.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const file = name => path.join(root, name);
const read = name => JSON.parse(fs.readFileSync(file(name), 'utf8'));
const circuits = ['atp', 'wta'];
const source = 'en.wikipedia.org, CC BY-SA 4.0';
const json = obj => JSON.stringify(obj, null, 1);
const [mode, ...rest] = process.argv.slice(2);
const online = !mode;
const checks = read('src/checks.json');
const refs = read('data/etalons_v2.json');
const base = read('src/aliases.json');
const fixed = {
  ...read('src/titres_ere_open.json'),
  // WTA, guide 2020 p. 186 et notices WTA Halard-Decugis et Richey (ère Open).
  'Barbara Jordan': 1, 'Julie Halard-Decugis': 12, 'Nancy Richey': 19,
};
const identity = {
  'Alexander Zverev Jr.': 'Alexander Zverev', 'Kerry Melville': 'Kerry Melville Reid',
  'Nancy Gunter': 'Nancy Richey', 'Helen Gourlay Cawley': 'Helen Gourlay',
  'Rosie Casals': 'Rosemary Casals', 'Rafael Jodar': 'Rafael Jódar',
  'Bjorn Borg': 'Björn Borg', 'John Alexander (Australian politician)': 'John Alexander',
};
const need = (condition, reason) => { if (!condition) throw new Error(reason); };
const key = s => s.normalize('NFKD').toLowerCase().replace(/[\p{M}\s.'’\-]/gu, '');
const nameOf = s => {
  need(typeof s === 'string', 'Identité absente');
  const n = s.normalize('NFC').trim().replace(/\s+/g,' ');
  if (Object.hasOwn(identity,n)) return identity[n];
  need(/^\p{L}[\p{L}\p{M} .’'‐–-]{1,89}$/u.test(n) && !Object.hasOwn(Object.prototype,n) &&
       !/^(?:not held|cancelled|tbd|withdrawn|vacant|suspended|bye|unknown)$/i.test(n), 'Identité invalide');
  return n;
};
const positive = n => Number.isSafeInteger(n) && n > 0;
const year = Math.max(2026, new Date().getUTCFullYear());
function superSeries(rows) {
  const finals = rows.map(r => ({ ...r, W:nameOf(r.W), F:nameOf(r.F) }));
  need(finals.length === 213 && new Set(finals.map(r => json(r))).size === finals.length &&
    finals.every(r => r.W !== r.F && Number.isInteger(r.year) && r.year>=1978 && r.year<=1989),
    'Super Series incomplètes ou incohérentes');
  return finals;
}

const major = label => label.replace(/ \((?:January|Jan|December|Dec|details)\)$/i, '');
function canonical(tour, raw) {
  const events = [], weeksNo1 = {};
  for (const [k,v] of Object.entries(raw.weeksNo1)) {
    const n = nameOf(k);
    need(positive(v) && v <= 1000 && (!weeksNo1[n] || weeksNo1[n]===v), 'Semaines n°1 incohérentes');
    weeksNo1[n] = v;
  }
  for (const record of raw.events) {
    const { level, year:y, result } = record;
    need(Number.isInteger(y) && y>=1968 && y<=year && typeof record.event==='string', 'Saison invalide');
    let event = record.event.trim().replace(/ \(details\)$/i, '');
    const player = nameOf(record.player);
    if (level==='GS') {
      event = event.replace(/ \(Jan\)$/,' (January)').replace(/ \(Dec\)$/,' (December)');
      const aus = y===1977 && major(event)==='Australian Open';
      need(aus ? /^Australian Open \((January|December)\)$/.test(event) :
        ['Australian Open','French Open','Wimbledon','US Open'].includes(event), 'Tournoi majeur non reconnu');
    }
    // Aucune édition WTA à Wuhan ou Pékin en 2022. Les cellules fusionnées n’étaient pas des résultats.
    if (tour==='wta' && level==='M1000' && y===2022 &&
        /^(Wuhan(?: Open)?|Beijing|China Open)$/.test(event)) continue;
    events.push({ year:y, event, level, result, player });
  }
  if (tour==='atp') {
    // Guide ATP 2026 p.135. Réparation strictement limitée à la finale identifiée.
    const mc = events.filter(r => r.year===1995 && r.level==='M1000' && /^Monte[ -]Carlo(?: Masters)?$/.test(r.event));
    if (mc.length===1 && mc[0].result==='F' && mc[0].player==='Boris Becker')
      events.push({ ...mc[0], result:'W', player:'Thomas Muster' });
  }
  const matches = new Map(), seasons = new Map();
  for (const e of events) {
    const id = json([e.level, e.year, e.event]);
    if (!matches.has(id)) matches.set(id,[]);
    matches.get(id).push(e);
    const k = [e.level,e.year].join('|');
    seasons.set(k, (seasons.get(k)||0)+1);
  }
  for (const rows of matches.values()) {
    const { level, year:y } = rows[0], results = rows.map(r=>r.result).sort().join('');
    need(new Set(rows.map(r=>r.player)).size===rows.length, 'Participant répété dans une épreuve');
    if (level==='YE') {
      need(rows.every(r=>/^(10|[1-9])$/.test(r.result)) && new Set(rows.map(r=>r.result)).size===10,
        'Classement annuel incomplet');
    } else if (level==='OLY') {
      need(y>=1988 && y%4===0 && /^B{0,2}GS$/.test(results), 'Podium incomplet');
    } else {
      need(['GS','FIN','M1000'].includes(level) && results==='FW' && rows[0].event.length>0, 'Finale incomplète');
    }
  }
  for (let y=1968;y<=2026;y++) {
    const count = y===1977 ? 5 : [1968,1986,2020].includes(y) ? 3 : 4;
    need(seasons.get('GS|'+y)===count*2, 'Série des majeurs incomplète');
  }
  const en = lvl => events.filter(r=>r.level===lvl).length;
  need(en('M1000')>= (tour==='atp'?650:636) && en('FIN')>=(tour==='atp'?114:110) &&
       en('YE')>=(tour==='atp'?540:522) && en('OLY')>=30 && Object.keys(weeksNo1).length>=30,
       'Couverture historique insuffisante');
  return {events,weeksNo1};
}

function profiles(input) {
  const players = {}, titles = new Set(), keys = new Set();
  for (const [k, item] of Object.entries(input)) {
    const n = nameOf(k);
    if (n!==k && Object.hasOwn(input,n)) {
      need(input[n].title===item.title, 'Deux fiches associées à des identités contradictoires');
      continue;
    }
    const p = { ...item };
    need(!p.error && typeof p.title==='string' && p.title.length>0, 'Fiche indisponible');
    if (Object.hasOwn(fixed,n)) p.titles = fixed[n] ?? 0;
    if (n==='Julie Halard-Decugis') p.best = 7;
    need(Number.isInteger(p.titles) && p.titles>=0 && p.titles<=250 &&
      ((n==='Andrés Gimeno' && p.best==null) || (positive(p.best) && p.best<=3000)),
      'Titres ou meilleur rang manquant');
    need(!titles.has(key(p.title)) && !keys.has(key(n)), 'Doublon non résolu');
    titles.add(key(p.title)); keys.add(key(n)); players[n]=p;
  }
  return players;
}

// V2 identifie l’adversaire par édition. Seuls les paliers utilisent le tournoi sans son suffixe.
// Recalculer ces deux composantes évite de confondre Melbourne janvier et décembre 1977.
function ranking(tour, raw, players, ss, official) {
  const wins = new Map(), X=V2.points;
  for (const e of raw.events) if (e.level==='GS' && e.result==='W') {
    if (!wins.has(e.player)) wins.set(e.player,[]);
    wins.get(e.player).push(e);
  }
  // Inclure les titulaires de fiches sans leur inventer d’épreuve (ex. Peng Shuai).
  const zeros = Object.fromEntries(Object.keys(players).map(n=>[n,0]));
  const rows = scoreV2({events:raw.events,weeksNo1:{ ...zeros, ...raw.weeksNo1 }},players,ss);
  for (const r of rows) {
    const gs = wins.get(r.name) || [];
    if (!gs.length) continue;
    const types = a => new Set(a.map(e=>major(e.event))).size;
    const n = types(gs), years = [...new Set(gs.map(e=>e.year))];
    r.stats.careerSlam = n===4;
    r.stats.calendarSlams = years.filter(y=>types(gs.filter(e=>e.year===y))===4).length;
    r.points['Jalons Grand Chelem'] = X.UN_GC + (n>=3 ? X.TROIS_GC_DIFFERENTS : 0) + (n===4 ? X.QUATRE_GC : 0);
    r.points['Grand Chelem calendaire'] = r.stats.calendarSlams*X.CALENDAIRE;
    r.total = Math.round(10*Object.values(r.points).reduce((a,b)=>a+b,0))/10;
  }
  const order = new Map(official.players.map(r=>[r.name,r.rank]));
  rows.sort((a,b)=>b.total-a.total || (order.get(a.name)??Infinity)-(order.get(b.name)??Infinity) || a.name.localeCompare(b.name,'fr'));
  const all = withScores(rows,refs[tour]);
  const by = new Map(all.map(r=>[r.name,r]));
  need(refs[tour]===(tour==='atp'?210250:186602) && all.every(r=>Number.isFinite(r.score) && r.score>=0), 'Indice invalide');
  // Les références de palmarès sont des planchers. Un 25e majeur de Djokovic reste admissible.
  for (const c of checks[tour]) {
    const value = c.weeksNo1 ? raw.weeksNo1[c.player] : c.stat ? by.get(c.player)?.stats[c.stat] :
      raw.events.filter(e=>e.level===c.level && e.result===c.result && e.player===c.player).length;
    const min = c.weeksNo1 ?? c.expect;
    need(Number.isFinite(value) && (c.stat==='bestRanking' ? value===min : value>=min), 'Régression sur les références');
  }
  for (const old of official.players.filter(r=>r.total>0))
    need(by.get(nameOf(old.name))?.total>0, 'Disparition d’une carrière classée');
  const positiveRows = all.filter(r=>r.total>0);
  need(positiveRows.length>=(tour==='atp'?200:159) && positiveRows.every(r=>players[r.name]!=null),
    'Couverture des fiches insuffisante');
  return positiveRows;
}

function previous(tour) {
  return {
    raw:canonical(tour,read('data/raw/'+tour+'.json')),
    players:profiles(read('data/raw/players_'+tour+'.json').players),
    official:read('data/scores/'+tour+'.json')
  };
}
function protect(old, raw, players) {
  const present = new Set(raw.events.map(json));
  for (const e of old.raw.events) need(present.has(json(e)), 'Un résultat historique a changé');
  for (const [k,v] of Object.entries(old.raw.weeksNo1))
    need(raw.weeksNo1[k]>=v, 'Recul des semaines de carrière');
  for (const [k,v] of Object.entries(old.players)) {
    const p = players[k];
    need(p && key(p.title)===key(v.title) && p.titles>=v.titles && (v.best==null || (p.best!=null && p.best<=v.best)),
      'Régression sur une fiche de carrière');
  }
}
function compare(csv, rows) {
  const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  need(lines.shift()==='Rang,Nom,Score' && lines.length===20, 'Référence Top 20 incomplète');
  return lines.filter((s,i)=>{
    const [rank,name,score] = s.split(',');
    return Number(rank)!==i+1 || name!==rows[i].name || Number(score)!==rows[i].score;
  }).length;
}

const csvHead='rank,name,score,total,gs,gsFinalsLost,gsWonVsTripleChampion,calendarSlams,finals,m1000,superSeries,olympicGold,yearEndNo1,weeksNo1,seasonsTop10,bestRanking,titles';
const scoreCSV = rows => [csvHead, ...rows.map(r=>csvHead.split(',').map(k=>JSON.stringify(r[k]??r.stats[k]??'')).join(','))].join('\n')+'\n';
const topCSV = rows => ['Rang,Nom,Score',...rows.slice(0,20).map(r=>[r.rank,r.name,r.score.toFixed(1)].join(','))].join('\n')+'\n';

async function collect(tour, ss, old) {
  const { TOURS, collectTour, applyAliases } = await import('../src/collect.js');
  const { collectPlayers } = await import('../src/collect_extra.js');
  const raw = canonical(tour,applyAliases(await collectTour(TOURS[tour]),base));
  const names = new Set([...Object.keys(old.players), ...Object.keys(raw.weeksNo1),
     ...raw.events.map(e=>e.player), ...ss.map(r=>r.W)]);
  const fresh=await collectPlayers([...names].sort());
  // Une fiche historique supplémentaire peut rester incomplète. Ne jamais retirer une carrière
  // déjà cotée, ni inventer de titres à un finaliste M1000 ou à un ancien vainqueur de Super Series.
  const optional=new Set([...ss.map(s=>s.W), ...raw.events.filter(e=>e.level==='M1000' && e.result==='F').map(e=>e.player)]);
  for (const e of raw.events) if (!(e.level==='M1000' && e.result==='F')) optional.delete(e.player);
  for (const n of optional) {
    const p=fresh[n];
    if (!old.players[n] && !raw.weeksNo1[n] && !p?.error && (p?.best==null || p.titles==null)) delete fresh[n];
  }
  return {raw,players:profiles(fresh)};
}
async function calculate() {
  const archived=superSeries(read('data/raw/superseries.json').finals);
  const ss=online ? superSeries(await (await import('../src/collect_extra.js')).collectSuperSeries()) : archived;
  const keys=new Set(ss.map(json));
  need(archived.every(r=>keys.has(json(r))), 'Historique des Super Series modifié');
  const batch={};
  for (const tour of circuits) {
    const old=previous(tour), finals=tour==='atp'?ss:[];
    const {raw,players}=online ? await collect(tour,finals,old) : old;
    protect(old,raw,players);
    const rows=ranking(tour,raw,players,finals,old.official);
    if (online) need(rows.length>=(tour==='atp'?201:163),'Volume inférieur au minimum WordPress');
    const changed=compare(fs.readFileSync(file('data/baseline/'+tour+'.csv'),'utf8'),rows);
    const missing=new Set([...raw.events.map(e=>e.player), ...finals.map(e=>e.W)].filter(n=>!players[n])).size;
    batch[tour]={raw,players,rows,changed,missing};
  }
  return {ss,batch};
}

// Un seul lot Git. Les quatre fichiers de scores sont préparés en mémoire avant toute écriture.
// Une erreur d’écriture reste fatale pour Actions, avant l’étape git add.
function outputs(result, stamp) {
  const {ss,batch}=result;
  const pending=circuits.some(t=>batch[t].changed>0);
  const rawFiles={'data/raw/superseries.json':json({source,finals:ss})}, scores={};
  const notes=['# GOAT Index · Tennis V2','',stamp,'',
    '| Circuit | Carrières notées | Fiches non renseignées | Écarts Top 20 |',
    '| --- | ---: | ---: | ---: |'];
  for (const t of circuits) {
    const {raw,players,rows,changed,missing}=batch[t];
    rawFiles['data/raw/'+t+'.json']=json({source,...raw});
    rawFiles['data/raw/players_'+t+'.json']=json({source,players});
    scores['data/scores/'+t+'.json']=json({method:'GOAT Index v2',points:V2.points,families:FAMILLES,
      etalon:refs[t],generatedAt:stamp,source,players:rows});
    scores['data/scores/'+t+'.csv']=scoreCSV(rows);
    notes.push('| '+[t.toUpperCase(),rows.length,missing,changed].join(' | ')+' |');
  }
  notes.push('',pending?'Contrôles réussis. Les deux classements publiés restent inchangés en attente de validation.':
    'Contrôles réussis. Les deux circuits concordent avec les références validées.');
  return {pending,rawFiles,scores,report:notes.join('\n')+'\n'};
}

function tests(result) {
  const {batch,ss}=result;
  const {raw,players,rows}=batch.atp;
  const atp=read('data/scores/atp.json');
  const get=(t,n)=>batch[t].rows.find(r=>r.name===n);
  assert(!rows.some(r=>r.name==='Alexander Zverev Jr.'));
  assert.equal(get('wta','Naomi Osaka').stats.careerSlam, false);
  assert.equal(get('wta','Evonne Goolagong Cawley').stats.careerSlam,false);
  assert.equal(get('wta','Evonne Goolagong Cawley').points['Jalons Grand Chelem'],V2.points.UN_GC+V2.points.TROIS_GC_DIFFERENTS);
  assert.equal(get('wta','Peng Shuai').stats.m1000,0);
  assert.equal(get('wta','Barbara Jordan').stats.titles,1);
  assert.equal(get('atp','Björn Borg').stats.superSeries,13);
  assert.equal(get('wta','Helen Gourlay').stats.gsFinalsLost,2);
  const larger=structuredClone(raw);
  larger.events.push({year:year+1,event:'Australian Open',level:'GS',result:'W',player:'Novak Djokovic'},
      {year:year+1,event:'Australian Open',level:'GS',result:'F',player:'Carlos Alcaraz'});
  const more=ranking('atp',larger,players,ss,atp).find(r=>r.name==='Novak Djokovic');
  assert.equal(more.stats.gs,get('atp','Novak Djokovic').stats.gs+1);
  const broken=structuredClone(raw);
  broken.events[0].player=broken.events[1].player;
  assert.throws(()=>canonical('atp',broken));
  assert.throws(()=>canonical('atp',{...raw,events:raw.events.slice(2)}));
  assert.throws(()=>protect(batch.atp,raw,{}));
  assert.throws(()=>profiles({...players,Duplicate:players['Novak Djokovic']}));
  assert.throws(()=>superSeries(ss.slice(1)));
  assert.equal(compare(topCSV(rows),rows),0);
  assert(compare(topCSV(rows),[more,...rows.slice(1)])>0);
  const local=structuredClone(result);
  local.batch.atp.changed=0; local.batch.wta.changed=1;
  assert(outputs(local,'test').pending);
  local.batch.wta.changed=0;
  assert(!outputs(local,'test').pending);
  console.log('Tests hors ligne réussis.');
}

need([undefined,'--test','--replay','--preview'].includes(mode) && rest.length===0,'Option non reconnue');
let result;
try {
  result=await calculate();
} catch (error) {
  if (!online) throw error;
  const message='# GOAT Index · Tennis V2\n\n'+new Date().toISOString()+
      '\n\nUn contrôle ou une collecte a échoué. Les deux classements précédents sont conservés.\n';
  fs.writeFileSync(file('reports/status'),'fail');
  fs.writeFileSync(file('reports/last_run.md'),message);
  console.error(error.message);
  // L’étape finale de collecte.yml signale l’échec après l’enregistrement du rapport.
}
if (result) {
  const out=outputs(result,new Date().toISOString());
  console.log(out.report);
  if (mode==='--test') tests(result);
  if (mode==='--preview') {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'goat-proposition-'));
    for (const [k,v] of Object.entries(out.scores)) fs.writeFileSync(path.join(dir,path.basename(k)),v);
    for (const t of circuits) fs.writeFileSync(path.join(dir,'reference-'+t+'.csv'),topCSV(result.batch[t].rows));
    console.log(dir);
  }
  if (online) {
    const write={...out.rawFiles,...(out.pending?{}:out.scores),'reports/last_run.md':out.report,'reports/status':'ok'};
    for (const [k,v] of Object.entries(write)) fs.writeFileSync(file(k),v);
  }
}
