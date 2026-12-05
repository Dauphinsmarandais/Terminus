/**
 * Détection et contrôle des croisements entre réseaux.
 *
 * Règles :
 *  - l'AEP doit passer AU-DESSUS des EU, avec une distance verticale minimale ;
 *  - EU et EP doivent garder une distance verticale minimale entre elles ;
 *  - AEP / EP : on vérifie seulement qu'elles ne se chevauchent pas.
 */
import { EQUILIBRAGE } from '../config/equilibrage';
import { zTN } from './terrain';
import { intersectionSegments } from './geometrie';
import type { Croisement, EtatJeu, Point, Troncon } from './types';

/** Cotes (bas, haut) de la conduite au point de paramètre t du tronçon. */
export function cotesConduite(etat: EtatJeu, t: Troncon, s: number, p: Point): { bas: number; haut: number } {
  if (t.reseau === 'AEP') {
    // L'AEP suit le terrain à couverture constante.
    const haut = zTN(etat.terrain, p) - EQUILIBRAGE.aep.couverture;
    return { bas: haut - t.dn, haut };
  }
  const bas = t.filEauAmont + (t.filEauAval - t.filEauAmont) * s;
  return { bas, haut: bas + t.dn };
}

/** Recalcule la liste de tous les croisements entre réseaux différents. */
export function detecterCroisements(etat: EtatJeu): Croisement[] {
  const liste = Object.values(etat.troncons);
  const resultat: Croisement[] = [];
  for (let i = 0; i < liste.length; i++) {
    for (let j = i + 1; j < liste.length; j++) {
      const A = liste[i];
      const B = liste[j];
      if (A.reseau === B.reseau) continue;
      const a1 = etat.noeuds[A.amont].p;
      const a2 = etat.noeuds[A.aval].p;
      const b1 = etat.noeuds[B.amont].p;
      const b2 = etat.noeuds[B.aval].p;
      const inter = intersectionSegments(a1, a2, b1, b2);
      if (!inter) continue;
      const cA = cotesConduite(etat, A, inter.t, inter.p);
      const cB = cotesConduite(etat, B, inter.u, inter.p);
      resultat.push({ p: inter.p, tronconA: A.id, tronconB: B.id, ...evaluer(A, cA, B, cB) });
    }
  }
  return resultat;
}

function evaluer(
  A: Troncon,
  cA: { bas: number; haut: number },
  B: Troncon,
  cB: { bas: number; haut: number },
): { ecart: number; conforme: boolean } {
  const { distanceAepEu, distanceEuEp } = EQUILIBRAGE.croisement;
  const paire = [A.reseau, B.reseau].sort().join('-');
  if (paire === 'AEP-EU') {
    const aep = A.reseau === 'AEP' ? cA : cB;
    const eu = A.reseau === 'EU' ? cA : cB;
    // L'AEP doit être au-dessus : écart = bas AEP − haut EU.
    const ecart = aep.bas - eu.haut;
    return { ecart, conforme: ecart >= distanceAepEu };
  }
  // Autres paires : écart vertical libre, quel que soit l'ordre.
  const ecart = Math.max(cA.bas - cB.haut, cB.bas - cA.haut);
  const mini = paire === 'EP-EU' ? distanceEuEp : 0;
  return { ecart, conforme: ecart >= mini };
}
