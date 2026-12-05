/**
 * Météo : tirage des pluies et orages, hyétogramme (intensité dans le temps).
 *
 * Chaque jour à minuit, on tire au sort l'éventuel événement de la journée.
 * Un orage est annoncé à l'avance (préavis) pour laisser le joueur réagir.
 */
import { EQUILIBRAGE } from '../config/equilibrage';
import type { Aleatoire } from './rng';
import type { EtatJeu, EvenementMeteo, TypeEvenementMeteo } from './types';

const JOUR = EQUILIBRAGE.temps.secondesParJour;

/** Paramètres de chaque type d'événement : intensité au pic (mm/h) et durée (s). */
export const TYPES_METEO: Record<TypeEvenementMeteo, { pic: [number, number]; duree: [number, number] }> = {
  pluie: { pic: [5, 10], duree: [2 * 3600, 6 * 3600] },
  averse: { pic: [20, 40], duree: [30 * 60, 90 * 60] },
  orage: { pic: [60, 90], duree: [20 * 60, 60 * 60] },
  orageCentennal: { pic: [100, 140], duree: [15 * 60, 40 * 60] },
};

/** Multiplicateur d'orage (terrain × modificateurs actifs du conseil). */
function facteurOrage(etat: EtatJeu): number {
  let f = etat.terrain.def.facteurOrage;
  for (const m of etat.modificateurs) if (m.code === 'orage' && m.jusqua > etat.temps) f *= m.valeur;
  return f;
}

/** Tire l'événement du jour qui commence à l'instant `debutJour`. */
export function tirerMeteoDuJour(etat: EtatJeu, rng: Aleatoire, debutJour: number): EvenementMeteo | null {
  const { probaPluieFaible, probaAverse, probaOrage, hausseOrageParSemaine } = EQUILIBRAGE.meteo;
  const semaine = Math.floor(debutJour / (JOUR * EQUILIBRAGE.temps.joursParSemaine));
  const f = facteurOrage(etat);
  const pOrage = (probaOrage + hausseOrageParSemaine * semaine) * f;
  const pAverse = probaAverse * Math.sqrt(f);

  const tirage = rng.suivant();
  let type: TypeEvenementMeteo | null = null;
  if (tirage < pOrage) type = 'orage';
  else if (tirage < pOrage + pAverse) type = 'averse';
  else if (tirage < pOrage + pAverse + probaPluieFaible) type = 'pluie';
  if (!type) return null;
  return creerEvenement(type, rng, debutJour + rng.entre(0.1, 0.8) * JOUR);
}

export function creerEvenement(type: TypeEvenementMeteo, rng: Aleatoire, debut: number): EvenementMeteo {
  const p = TYPES_METEO[type];
  return { type, debut, duree: rng.entre(p.duree[0], p.duree[1]), pic: rng.entre(p.pic[0], p.pic[1]) };
}

/**
 * Intensité de pluie (mm/h) à l'instant t pour un événement.
 * Montée rapide jusqu'au pic (30 % de la durée) puis décrue progressive.
 */
export function intensite(ev: EvenementMeteo | null, t: number): number {
  if (!ev) return 0;
  const s = (t - ev.debut) / ev.duree;
  if (s <= 0 || s >= 1) return 0;
  const montee = 0.3;
  const forme = s < montee ? s / montee : Math.pow((1 - s) / (1 - montee), 1.5);
  return ev.pic * forme;
}

/** Vrai si un orage est annoncé (dans la fenêtre de préavis) ou en cours. */
export function vigilance(etat: EtatJeu): 'aucune' | 'annonce' | 'enCours' {
  const ev = etat.meteo.evenement;
  if (!ev || (ev.type !== 'orage' && ev.type !== 'orageCentennal')) return 'aucune';
  if (etat.temps >= ev.debut && etat.temps < ev.debut + ev.duree) return 'enCours';
  if (etat.temps >= ev.debut - EQUILIBRAGE.meteo.preavisOrage && etat.temps < ev.debut) return 'annonce';
  return 'aucune';
}
