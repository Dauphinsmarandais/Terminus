/**
 * Joueur automatique simple, utilisé par le script d'équilibrage.
 *
 * Stratégie volontairement naïve (« joueur moyen ») :
 *  - chaque îlot non raccordé est relié, réseau par réseau, au point existant
 *    le plus proche qui est déjà relié à l'exutoire (ou au château d'eau) ;
 *  - si un tronçon EU/EP déborde, il passe au diamètre supérieur ;
 *  - au conseil municipal, il choisit la première subvention.
 * Il sert à mesurer la difficulté, pas à bien jouer.
 */
import { EQUILIBRAGE, type TypeReseau } from '../../config/equilibrage';
import { PROFONDEUR_EXUTOIRE_EP } from '../calage';
import { distance, projeterSurSegment } from '../geometrie';
import { alimenteParChateau, atteintExutoire, changerDiametre, poserOuvrage, poserTrace, sortants, type Ancre } from '../reseau';
import type { EtatJeu, Ilot, Point } from '../types';

const RESEAUX: TypeReseau[] = ['EU', 'EP', 'AEP'];

interface Cible {
  ancre: Ancre;
  p: Point;
  /** Cote minimale d'arrivée pour un réseau gravitaire (m). */
  cote: number;
}

/** Points de raccordement possibles : nœuds reliés et projections sur les tronçons reliés. */
function cibles(etat: EtatJeu, reseau: TypeReseau, depart: Point): Cible[] {
  const relie = (id: number) =>
    reseau === 'AEP' ? alimenteParChateau(etat, id) : atteintExutoire(etat, id);
  const liste: Cible[] = [];
  for (const n of Object.values(etat.noeuds)) {
    if (n.reseau !== reseau || n.type === 'branchement') continue;
    const ok = n.type === 'chateau' || n.type === 'step' || n.type === 'exutoire' || relie(n.id);
    if (!ok) continue;
    const cote = n.type === 'exutoire' ? n.zTN - PROFONDEUR_EXUTOIRE_EP : n.type === 'step' ? -Infinity : n.filEau;
    liste.push({ ancre: { noeud: n.id }, p: n.p, cote });
  }
  for (const t of Object.values(etat.troncons)) {
    if (t.reseau !== reseau || t.refoulement || !relie(t.aval)) continue;
    const a = etat.noeuds[t.amont].p;
    const b = etat.noeuds[t.aval].p;
    const proj = projeterSurSegment(depart, a, b);
    if (proj.t < 0.05 || proj.t > 0.95) continue;
    liste.push({ ancre: { troncon: t.id, p: proj.p }, p: proj.p, cote: t.filEauAmont + (t.filEauAval - t.filEauAmont) * proj.t });
  }
  return liste.sort((x, y) => distance(x.p, depart) - distance(y.p, depart));
}

function raccorder(etat: EtatJeu, ilot: Ilot, reseau: TypeReseau): boolean {
  const depart = etat.noeuds[ilot.branchements[reseau]];
  const dn = etat.diametresDebloques[reseau][0];
  // En gravitaire, on écarte les cibles qu'on ne peut pas atteindre avec la pente minimale.
  const atteignable = (c: Cible): boolean => {
    if (reseau === 'AEP') return true;
    const r = EQUILIBRAGE.gravitaire[reseau];
    const filEauDepart = depart.zTN - r.couvertureMin - dn;
    return c.cote <= filEauDepart - r.penteMin * distance(c.p, depart.p);
  };
  const toutes = cibles(etat, reseau, depart.p);
  const faciles = toutes.filter(atteignable);
  // Sans cible atteignable, on se raccorde quand même et on pose un poste si possible.
  const candidats = faciles.length > 0 ? faciles : toutes;
  for (const c of candidats.slice(0, 8)) {
    // Tracé direct, puis contournements par la gauche et par la droite.
    const dx = c.p.x - depart.p.x;
    const dy = c.p.y - depart.p.y;
    const L = Math.hypot(dx, dy) || 1;
    const essais: Point[][] = [[]];
    for (const decalage of [0.4, -0.4, 0.8, -0.8]) {
      essais.push([{ x: depart.p.x + dx / 2 - dy * decalage, y: depart.p.y + dy / 2 + dx * decalage }]);
    }
    for (const sommets of essais) {
      const ancres: Ancre[] = [{ noeud: depart.id }, ...sommets.map((p) => ({ p })), c.ancre];
      // Simulation d'abord, pour ne pas se ruiner sur un contournement trop long.
      const test = poserTrace(etat, reseau, ancres, dn, true);
      if (!test.ok || test.longueur > L * 1.6) continue;
      const pose = poserTrace(etat, reseau, ancres, dn);
      if (pose.ok) {
        if (faciles.length === 0 && reseau !== 'AEP') poserPosteSiBesoin(etat, reseau, pose.troncons);
        return true;
      }
    }
  }
  return false;
}

function poserPosteSiBesoin(etat: EtatJeu, reseau: 'EU' | 'EP', troncons: number[]): void {
  if (etat.stock.poste <= 0) return;
  const penteMin = EQUILIBRAGE.gravitaire[reseau].penteMin;
  const fautif = troncons.map((id) => etat.troncons[id]).find((t) => t.pente < penteMin * 0.999);
  if (fautif && etat.noeuds[fautif.amont].type === 'regard') poserOuvrage(etat, 'poste', fautif.amont);
}

/** Une décision du joueur automatique ; à appeler régulièrement (par ex. toutes les heures de jeu). */
export function jouer(etat: EtatJeu): void {
  for (const ilot of Object.values(etat.ilots)) {
    for (const r of RESEAUX) {
      const branche = r === 'AEP' ? alimenteParChateau(etat, ilot.branchements.AEP) : sortants(etat, ilot.branchements[r]).length > 0;
      if (!branche) raccorder(etat, ilot, r);
    }
  }
  // Agrandir les tronçons saturés.
  for (const t of Object.values(etat.troncons)) {
    if (t.reseau === 'AEP' || t.refoulement || t.stockCharge <= 0) continue;
    const dns = etat.diametresDebloques[t.reseau];
    const suivant = dns.find((d) => d > t.dn);
    if (suivant !== undefined) changerDiametre(etat, t.id, suivant);
  }
}
