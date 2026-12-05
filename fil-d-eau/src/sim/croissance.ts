/**
 * Croissance du lotissement : apparition et densification des îlots.
 *
 * - Le rythme d'apparition suit une courbe en S (lent, accélération, plateau).
 * - Les îlots apparaissent dans la zone ouverte à l'urbanisation, qui
 *   s'agrandit à chaque phase (tranches successives).
 * - Chaque îlot démarre à mi-capacité puis se densifie lentement.
 */
import { EQUILIBRAGE } from '../config/equilibrage';
import { ILOTS, type DefinitionIlot } from '../config/ilots';
import { distance } from './geometrie';
import { creerNoeud } from './reseau';
import type { Aleatoire } from './rng';
import { estInterdit } from './terrain';
import type { EtatJeu, Ilot, Point, TypeIlot } from './types';

const JOUR = EQUILIBRAGE.temps.secondesParJour;

/** Nombre moyen d'îlots apparaissant par jour à un jour donné. */
export function rythmeApparition(jour: number): number {
  const { ilotsParJourDebut, ilotsParJourMax, jourInflexion } = EQUILIBRAGE.croissance;
  return ilotsParJourDebut + (ilotsParJourMax - ilotsParJourDebut) / (1 + Math.exp(-(jour - jourInflexion) / 5));
}

/** Rayon de la zone ouverte à l'urbanisation (m), autour du centre de la carte. */
export function rayonOuvert(etat: EtatJeu): number {
  const t = etat.terrain.def.taille;
  const phase = Math.floor(etat.temps / (JOUR * EQUILIBRAGE.temps.joursParSemaine * EQUILIBRAGE.temps.semainesParPhase));
  return Math.min(t * 0.75, t * (0.2 + 0.05 * phase));
}

/** Cherche un emplacement libre pour un nouvel îlot (null si aucun). */
export function chercherEmplacement(etat: EtatJeu, rng: Aleatoire): Point | null {
  const t = etat.terrain.def.taille;
  const r = rayonOuvert(etat);
  const c = { x: t / 2, y: t / 2 };
  const dMin = EQUILIBRAGE.croissance.distanceMinEntreIlots;
  const fixes = [etat.terrain.step, etat.terrain.chateau, ...etat.terrain.exutoiresEP];
  const ilots = Object.values(etat.ilots);
  // Le plus souvent, un nouvel îlot prolonge un quartier existant (comme le long d'une voie) ;
  // parfois, un nouveau quartier démarre ailleurs dans la zone ouverte.
  const prolonger = ilots.length > 0 && rng.chance(EQUILIBRAGE.croissance.probaProlongerQuartier);
  // Le tout premier îlot apparaît près de l'entrée du lotissement (têtes d'antennes).
  const premier = ilots.length === 0;
  for (let essai = 0; essai < 40; essai++) {
    let p: Point;
    if (prolonger && essai < 30) {
      const voisin = rng.choisir(ilots);
      const ang = rng.entre(0, Math.PI * 2);
      const rr = rng.entre(dMin, dMin * 1.8);
      p = { x: voisin.p.x + Math.cos(ang) * rr, y: voisin.p.y + Math.sin(ang) * rr };
      if (distance(p, c) > r) continue;
    } else {
      const ang = rng.entre(0, Math.PI * 2);
      const rr = premier ? rng.entre(dMin, dMin * 1.6) : r * Math.sqrt(rng.suivant());
      p = { x: c.x + Math.cos(ang) * rr, y: c.y + Math.sin(ang) * rr };
    }
    if (p.x < 30 || p.y < 30 || p.x > t - 30 || p.y > t - 30) continue;
    if (estInterdit(etat.terrain, p)) continue;
    if (fixes.some((f) => distance(f, p) < dMin)) continue;
    if (ilots.some((i) => distance(i.p, p) < dMin)) continue;
    // Pas trop près d'une canalisation existante (pour laisser de la place au tracé).
    if (Object.values(etat.noeuds).some((n) => n.type !== 'branchement' && distance(n.p, p) < 12)) continue;
    return p;
  }
  return null;
}

function tirerType(rng: Aleatoire, semaine: number): DefinitionIlot {
  const candidats = ILOTS.filter((d) => d.poids > 0 && d.semaineMin <= semaine);
  const total = candidats.reduce((s, d) => s + d.poids, 0);
  let x = rng.entre(0, total);
  for (const d of candidats) {
    x -= d.poids;
    if (x <= 0) return d;
  }
  return candidats[candidats.length - 1];
}

/** Rayon d'affichage d'un îlot (m), selon sa taille. */
export function rayonIlot(logementsMax: number): number {
  return 7 + Math.sqrt(logementsMax) * 1.8;
}

/** Direction des trois branchements autour de l'îlot, pour que les tracés ne se superposent pas. */
export const DECALAGE_BRANCHEMENT = { EU: { x: -1, y: 0.8 }, EP: { x: 1, y: 0.8 }, AEP: { x: 0, y: -1.2 } } as const;

/** Crée un îlot et ses trois branchements. */
export function creerIlot(etat: EtatJeu, rng: Aleatoire, p: Point, type?: TypeIlot): Ilot {
  const semaine = Math.floor(etat.temps / (JOUR * 7));
  const def = type ? (ILOTS.find((d) => d.type === type) as DefinitionIlot) : tirerType(rng, semaine);
  const logementsMax = rng.entier(def.logements[0], def.logements[1]);
  const id = etat.prochainId++;
  // Les branchements sont posés juste à l'extérieur de la forme de l'îlot.
  const ecart = rayonIlot(logementsMax) + 5;
  const branchement = (r: 'EU' | 'EP' | 'AEP') =>
    creerNoeud(etat, 'branchement', r, { x: p.x + DECALAGE_BRANCHEMENT[r].x * ecart, y: p.y + DECALAGE_BRANCHEMENT[r].y * ecart }, id).id;
  const ilot: Ilot = {
    id,
    type: def.type,
    p,
    logements: Math.max(1, Math.round(logementsMax / 2)),
    logementsMax,
    surfaceHa: rng.entre(def.surfaceHa[0], def.surfaceHa[1]),
    coefRuissellement: def.coefRuissellement,
    apparition: etat.temps,
    attente: 0,
    branchements: { EU: branchement('EU'), EP: branchement('EP'), AEP: branchement('AEP') },
    raccorde: { EU: false, EP: false, AEP: false },
    pressionOk: false,
    ruissellement: 0,
    logementsFactures: 0,
  };
  etat.ilots[id] = ilot;
  return ilot;
}

/** Un pas de croissance : apparition éventuelle et densification. */
export function pasCroissance(etat: EtatJeu, rng: Aleatoire, dt: number): Ilot | null {
  const jour = etat.temps / JOUR;
  // Densification : seulement pour les îlots entièrement raccordés.
  const gain = (EQUILIBRAGE.croissance.densificationParJour * dt) / JOUR;
  for (const i of Object.values(etat.ilots)) {
    if (i.raccorde.EU && i.raccorde.EP && i.raccorde.AEP && i.logements < i.logementsMax) {
      i.logements = Math.min(i.logementsMax, i.logements + i.logementsMax * gain);
    }
  }
  // Apparition (processus de Poisson).
  if (!rng.chance((rythmeApparition(jour) * dt) / JOUR)) return null;
  const p = chercherEmplacement(etat, rng);
  return p ? creerIlot(etat, rng, p) : null;
}
