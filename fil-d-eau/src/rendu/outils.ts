/**
 * Outils purs pour l'affichage et les gestes :
 *  - simplification d'un tracé au doigt (Ramer-Douglas-Peucker) ;
 *  - recherche du point d'accroche le plus proche ;
 *  - position des particules d'écoulement ;
 *  - profil en long d'une branche du réseau.
 */
import { EQUILIBRAGE, type TypeReseau } from '../config/equilibrage';
import { distance, projeterSurSegment } from '../sim/geometrie';
import { entrants, sortants, type Ancre } from '../sim/reseau';
import { altitude } from '../sim/terrain';
import type { EtatJeu, Point, Troncon } from '../sim/types';

// ---------------------------------------------------------------------------
// Simplification d'un tracé
// ---------------------------------------------------------------------------

/** Ramer-Douglas-Peucker : ne garde que les sommets significatifs (tolérance en m). */
export function simplifier(points: Point[], tolerance: number): Point[] {
  if (points.length <= 2) return points;
  let iMax = 0;
  let dMax = 0;
  const a = points[0];
  const b = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = projeterSurSegment(points[i], a, b).distance;
    if (d > dMax) {
      dMax = d;
      iMax = i;
    }
  }
  if (dMax <= tolerance) return [a, b];
  const gauche = simplifier(points.slice(0, iMax + 1), tolerance);
  const droite = simplifier(points.slice(iMax), tolerance);
  return [...gauche.slice(0, -1), ...droite];
}

// ---------------------------------------------------------------------------
// Accroche
// ---------------------------------------------------------------------------

/**
 * Point d'accroche le plus proche de p sur un réseau : un nœud (priorité),
 * sinon un tronçon, sinon un point libre. `rayon` en mètres.
 */
export function accrocher(etat: EtatJeu, reseau: TypeReseau, p: Point, rayon: number): { ancre: Ancre; p: Point } {
  let meilleur: { ancre: Ancre; p: Point; d: number } | null = null;
  for (const n of Object.values(etat.noeuds)) {
    if (n.reseau !== reseau) continue;
    const d = distance(n.p, p);
    if (d < rayon && (!meilleur || d < meilleur.d)) meilleur = { ancre: { noeud: n.id }, p: n.p, d };
  }
  if (meilleur) return meilleur;
  for (const t of Object.values(etat.troncons)) {
    if (t.reseau !== reseau) continue;
    const proj = projeterSurSegment(p, etat.noeuds[t.amont].p, etat.noeuds[t.aval].p);
    const d = proj.distance;
    if (d < rayon * 0.7 && (!meilleur || d < meilleur.d)) meilleur = { ancre: { troncon: t.id, p: proj.p }, p: proj.p, d };
  }
  return meilleur ?? { ancre: { p }, p };
}

/** Tronçon le plus proche de p (tous réseaux), ou null au-delà de `rayon`. */
export function tronconProche(etat: EtatJeu, p: Point, rayon: number): Troncon | null {
  let meilleur: Troncon | null = null;
  let dMin = rayon;
  for (const t of Object.values(etat.troncons)) {
    const d = projeterSurSegment(p, etat.noeuds[t.amont].p, etat.noeuds[t.aval].p).distance;
    if (d < dMin) {
      dMin = d;
      meilleur = t;
    }
  }
  return meilleur;
}

// ---------------------------------------------------------------------------
// Particules
// ---------------------------------------------------------------------------

/**
 * Positions des particules sur un tronçon à l'instant `tReel` (s réelles).
 * L'espacement est fixe ; la vitesse d'affichage suit la vitesse réelle de
 * l'eau, si bien que les particules ralentissent et se serrent en saturation.
 */
export function particulesTroncon(etat: EtatJeu, t: Troncon, tReel: number, espacement = 9): Point[] {
  if (t.debit <= 1e-7) return [];
  const a = etat.noeuds[t.amont].p;
  const b = etat.noeuds[t.aval].p;
  const L = distance(a, b);
  if (L < 1) return [];
  // Saturation : particules plus serrées.
  const serrage = t.hSurD >= 1 ? 0.5 : 1;
  const esp = espacement * serrage;
  // Vitesse visuelle (m/s réelles sur le plan), bornée pour rester lisible.
  const v = Math.min(40, Math.max(2, t.vitesse * 12)) * (t.hSurD >= 1 ? 0.35 : 1);
  const decalage = (tReel * v) % esp;
  const pts: Point[] = [];
  for (let s = decalage; s < L; s += esp) {
    const u = s / L;
    pts.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Profil en long
// ---------------------------------------------------------------------------

export interface PointProfil {
  /** Abscisse curviligne depuis l'amont (m). */
  s: number;
  zTN: number;
}

export interface TronconProfil {
  id: number;
  s0: number;
  s1: number;
  filEau0: number;
  filEau1: number;
  dn: number;
  hSurD: number;
  pente: number;
  refoulement: boolean;
}

export interface Profil {
  reseau: TypeReseau;
  terrain: PointProfil[];
  troncons: TronconProfil[];
  /** Index du tronçon sélectionné. */
  selection: number;
  longueur: number;
  zMin: number;
  zMax: number;
}

/**
 * Profil en long de la branche contenant le tronçon : on remonte par le plus
 * gros affluent jusqu'à une tête, puis on descend jusqu'à l'exutoire.
 */
export function profilEnLong(etat: EtatJeu, tronconId: number): Profil {
  const depart = etat.troncons[tronconId];
  const chaine: Troncon[] = [depart];
  // Vers l'amont.
  for (let n = depart.amont, garde = 0; garde < 200; garde++) {
    const amonts = entrants(etat, n);
    if (amonts.length === 0) break;
    const t = amonts.reduce((x, y) => (y.debit > x.debit ? y : x));
    chaine.unshift(t);
    n = t.amont;
  }
  // Vers l'aval.
  for (let n = depart.aval, garde = 0; garde < 200; garde++) {
    const t = sortants(etat, n)[0];
    if (!t) break;
    chaine.push(t);
    n = t.aval;
  }

  const terrain: PointProfil[] = [];
  const troncons: TronconProfil[] = [];
  let s = 0;
  let zMin = Infinity;
  let zMax = -Infinity;
  for (const t of chaine) {
    const a = etat.noeuds[t.amont].p;
    const b = etat.noeuds[t.aval].p;
    const L = distance(a, b);
    const nEch = Math.max(2, Math.ceil(L / 5));
    for (let k = 0; k <= nEch; k++) {
      const u = k / nEch;
      const z = altitude(etat.terrain.def, etat.terrain.graine, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u);
      terrain.push({ s: s + L * u, zTN: z });
      zMax = Math.max(zMax, z);
      zMin = Math.min(zMin, z);
    }
    const f0 = t.reseau === 'AEP' ? etat.noeuds[t.amont].zTN - EQUILIBRAGE.aep.couverture - t.dn : t.filEauAmont;
    const f1 = t.reseau === 'AEP' ? etat.noeuds[t.aval].zTN - EQUILIBRAGE.aep.couverture - t.dn : t.filEauAval;
    zMin = Math.min(zMin, f0, f1);
    troncons.push({ id: t.id, s0: s, s1: s + L, filEau0: f0, filEau1: f1, dn: t.dn, hSurD: t.hSurD, pente: t.pente, refoulement: t.refoulement });
    s += L;
  }
  return {
    reseau: depart.reseau,
    terrain,
    troncons,
    selection: chaine.indexOf(depart),
    longueur: s,
    zMin,
    zMax,
  };
}
