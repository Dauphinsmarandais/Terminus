/**
 * Script d'équilibrage : simule des parties sans affichage avec le joueur
 * automatique et affiche des statistiques par terrain.
 *
 * Utilisation :
 *   npm run simuler                 → 20 parties par terrain, 60 jours max
 *   npm run simuler -- 100 120      → 100 parties par terrain, 120 jours max
 */
import { TERRAINS } from '../src/config/terrains';
import { jouer } from '../src/sim/bot/joueurAuto';
import { choisirSubvention, creerPartie, pas } from '../src/sim/simulation';

const nbParties = Number(process.argv[2] ?? 20);
const joursMax = Number(process.argv[3] ?? 60);
const JOUR = 86_400;

interface Resultat {
  jours: number;
  cause: string;
  logements: number;
  ilots: number;
  score: number;
  ml: number;
}

function partie(terrainId: string, graine: number): Resultat {
  const etat = creerPartie(terrainId, graine);
  let derniereDecision = -Infinity;
  while (!etat.fin && etat.temps < joursMax * JOUR) {
    if (etat.conseil) choisirSubvention(etat, 0);
    // Le joueur automatique agit toutes les 2 heures de jeu.
    if (etat.temps - derniereDecision >= 7200) {
      jouer(etat);
      derniereDecision = etat.temps;
    }
    pas(etat);
  }
  const ilots = Object.values(etat.ilots);
  return {
    jours: etat.temps / JOUR,
    cause: etat.fin?.cause ?? 'survie',
    logements: Math.round(ilots.reduce((s, i) => s + i.logements, 0)),
    ilots: ilots.length,
    score: Math.round(etat.score.logementJours),
    ml: Math.round(etat.score.mlPoses),
  };
}

const mediane = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

console.log(`Simulation : ${nbParties} parties par terrain, ${joursMax} jours maximum\n`);
console.log('Terrain                     | jours méd. | survie | débord. | raccord. | logements méd. | ml méd.');
console.log('----------------------------|------------|--------|---------|----------|----------------|--------');
const debut = Date.now();
for (const t of TERRAINS) {
  const res: Resultat[] = [];
  for (let g = 1; g <= nbParties; g++) res.push(partie(t.id, g * 7919));
  const pct = (c: string) => `${Math.round((100 * res.filter((r) => r.cause === c).length) / res.length)} %`.padStart(6);
  console.log(
    `${t.nom.padEnd(28)}| ${mediane(res.map((r) => r.jours)).toFixed(1).padStart(10)} | ${pct('survie')} | ${pct('debordement').padStart(7)} | ${pct('raccordement').padStart(8)} | ${String(mediane(res.map((r) => r.logements))).padStart(14)} | ${String(mediane(res.map((r) => r.ml))).padStart(6)}`,
  );
}
console.log(`\nDurée : ${((Date.now() - debut) / 1000).toFixed(1)} s`);
