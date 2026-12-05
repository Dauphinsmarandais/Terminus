/**
 * Formules hydrauliques pures (aucun état, aucune dépendance à l'affichage).
 *
 *  - Manning-Strickler pour les écoulements gravitaires (EU, EP) ;
 *  - géométrie exacte d'une conduite circulaire partiellement remplie ;
 *  - débits EU avec coefficient de pointe ;
 *  - méthode rationnelle pour les EP ;
 *  - Darcy-Weisbach + Colebrook-White pour l'AEP.
 */
import { EQUILIBRAGE } from '../config/equilibrage';

const G = 9.81;

// ---------------------------------------------------------------------------
// Gravitaire : Manning-Strickler
// ---------------------------------------------------------------------------

/** Section pleine (m²) d'une conduite de diamètre D (m). */
export function sectionPleine(D: number): number {
  return (Math.PI * D * D) / 4;
}

/**
 * Débit à pleine section (m³/s) : Q = K · S · Rh^(2/3) · √I, avec Rh = D/4.
 * Une pente nulle ou négative donne un débit nul.
 */
export function debitPleineSection(K: number, D: number, I: number): number {
  if (I <= 0) return 0;
  return K * sectionPleine(D) * Math.pow(D / 4, 2 / 3) * Math.sqrt(I);
}

/** Vitesse à pleine section (m/s). */
export function vitessePleineSection(K: number, D: number, I: number): number {
  if (I <= 0) return 0;
  return K * Math.pow(D / 4, 2 / 3) * Math.sqrt(I);
}

/**
 * Table de remplissage partiel, construite une fois.
 * Pour un angle mouillé θ (0 → 2π) :
 *   A/Aps = (θ − sin θ) / 2π
 *   Rh/Rhps = (θ − sin θ) / θ
 *   h/D = (1 − cos(θ/2)) / 2
 */
interface LigneTable {
  rapportQ: number; // Q / Qps
  rapportV: number; // V / Vps
  hSurD: number;
}

const TABLE: LigneTable[] = (() => {
  const lignes: LigneTable[] = [];
  const n = 400;
  for (let k = 1; k <= n; k++) {
    const theta = (2 * Math.PI * k) / n;
    const rA = (theta - Math.sin(theta)) / (2 * Math.PI);
    const rRh = (theta - Math.sin(theta)) / theta;
    const rV = Math.pow(rRh, 2 / 3);
    lignes.push({ rapportQ: rA * rV, rapportV: rV, hSurD: (1 - Math.cos(theta / 2)) / 2 });
  }
  return lignes;
})();

/** Débit maximal atteignable en surface libre (≈ 1,076 Qps vers h/D = 0,94). */
export const RAPPORT_Q_MAX = Math.max(...TABLE.map((l) => l.rapportQ));
const INDEX_Q_MAX = TABLE.findIndex((l) => l.rapportQ === RAPPORT_Q_MAX);

export interface Remplissage {
  /** Hauteur d'eau relative h/D (1 = en charge). */
  hSurD: number;
  /** Vitesse réelle / vitesse à pleine section. */
  rapportVitesse: number;
  /** Vrai si le débit dépasse la capacité en surface libre. */
  enCharge: boolean;
}

/** Hauteur et vitesse relatives pour un rapport de débit Q/Qps donné. */
export function remplissagePartiel(rapportQ: number): Remplissage {
  if (rapportQ <= 0) return { hSurD: 0, rapportVitesse: 0, enCharge: false };
  if (rapportQ >= RAPPORT_Q_MAX) return { hSurD: 1, rapportVitesse: 1, enCharge: true };
  // Recherche dichotomique sur la branche montante de la courbe.
  let bas = 0;
  let haut = INDEX_Q_MAX;
  while (haut - bas > 1) {
    const m = (bas + haut) >> 1;
    if (TABLE[m].rapportQ < rapportQ) bas = m;
    else haut = m;
  }
  const a = TABLE[bas];
  const b = TABLE[haut];
  const t = b.rapportQ === a.rapportQ ? 0 : (rapportQ - a.rapportQ) / (b.rapportQ - a.rapportQ);
  return {
    hSurD: a.hSurD + (b.hSurD - a.hSurD) * t,
    rapportVitesse: a.rapportV + (b.rapportV - a.rapportV) * t,
    enCharge: false,
  };
}

// ---------------------------------------------------------------------------
// Eaux usées
// ---------------------------------------------------------------------------

/** Débit moyen journalier EU (m³/s) pour un nombre de logements. */
export function debitMoyenEU(logements: number): number {
  const { habitantsParLogement, litresParHabitantJour } = EQUILIBRAGE.eu;
  return (logements * habitantsParLogement * litresParHabitantJour) / 1000 / 86_400;
}

/** Coefficient de pointe Cp = min(Cpmax ; 1,5 + 2,5/√Qm), Qm en L/s. */
export function coefficientPointe(qMoyen: number): number {
  const qLs = qMoyen * 1000;
  if (qLs <= 0) return EQUILIBRAGE.eu.cpMax;
  return Math.min(EQUILIBRAGE.eu.cpMax, 1.5 + 2.5 / Math.sqrt(qLs));
}

/**
 * Courbe journalière normalisée g(heure) dans [0, 1] : deux pointes
 * (matin, soir) en cloches gaussiennes.
 */
export function profilJournalier(heure: number): number {
  const { heuresPointe, largeurPointe } = EQUILIBRAGE.eu;
  let g = 0;
  for (const hp of heuresPointe) {
    // Distance circulaire sur 24 h.
    let d = Math.abs(heure - hp);
    d = Math.min(d, 24 - d);
    g = Math.max(g, Math.exp(-(d * d) / (2 * largeurPointe * largeurPointe)));
  }
  return g;
}

/** Débit EU instantané (m³/s) d'un ensemble de logements à une heure donnée. */
export function debitEU(logements: number, heure: number): number {
  const qm = debitMoyenEU(logements);
  const cp = coefficientPointe(qm);
  const f = EQUILIBRAGE.eu.fractionNuit;
  return qm * (f + (cp - f) * profilJournalier(heure));
}

// ---------------------------------------------------------------------------
// Eaux pluviales
// ---------------------------------------------------------------------------

/** Méthode rationnelle : Q (m³/s) = C · i(mm/h) · A(ha) / 360. */
export function debitRationnel(C: number, intensiteMmH: number, surfaceHa: number): number {
  return (C * intensiteMmH * surfaceHa) / 360;
}

/**
 * Réservoir linéaire : le débit de sortie tend vers le débit d'entrée avec
 * une constante de temps tau. Renvoie le nouveau débit après dt.
 */
export function reservoirLineaire(qSortie: number, qEntree: number, tau: number, dt: number): number {
  const a = 1 - Math.exp(-dt / tau);
  return qSortie + (qEntree - qSortie) * a;
}

// ---------------------------------------------------------------------------
// Eau potable : Darcy-Weisbach + Colebrook-White
// ---------------------------------------------------------------------------

/** Nombre de Reynolds. */
export function reynolds(V: number, D: number): number {
  return (Math.abs(V) * D) / EQUILIBRAGE.aep.viscositeCinematique;
}

/**
 * Coefficient de perte de charge λ par Colebrook-White, résolu par
 * itérations depuis l'approximation explicite de Swamee-Jain.
 * En régime laminaire (Re < 2000), λ = 64 / Re.
 */
export function lambdaColebrook(Re: number, k: number, D: number): number {
  if (Re <= 0) return 0;
  if (Re < 2000) return 64 / Re;
  const rel = k / (3.7 * D);
  // Estimation initiale (Swamee-Jain).
  let lambda = 0.25 / Math.pow(Math.log10(rel + 5.74 / Math.pow(Re, 0.9)), 2);
  for (let it = 0; it < 6; it++) {
    const inv = -2 * Math.log10(rel + 2.51 / (Re * Math.sqrt(lambda)));
    lambda = 1 / (inv * inv);
  }
  return lambda;
}

/** Perte de charge (m) pour un débit Q (m³/s) dans une conduite D, L, rugosité k. */
export function perteCharge(Q: number, D: number, L: number, k: number): number {
  if (Q <= 0) return 0;
  const V = Q / sectionPleine(D);
  const lambda = lambdaColebrook(reynolds(V, D), k, D);
  return (lambda * (L / D) * V * V) / (2 * G);
}

/**
 * Demande AEP instantanée (m³/s). Elle suit la même courbe journalière que
 * les EU, avec un coefficient de pointe global (jour × heure).
 * `facteur` permet d'appliquer un arrêté sécheresse, par exemple.
 */
export function demandeAEP(logements: number, heure: number, facteur = 1): number {
  const qm = debitMoyenEU(logements);
  const f = EQUILIBRAGE.eu.fractionNuit;
  const cp = EQUILIBRAGE.aep.coefPointe;
  return qm * (f + (cp - f) * profilJournalier(heure)) * facteur;
}

/** Pression (bar) à partir de la charge (m) et de l'altitude du point. */
export function pressionBar(charge: number, z: number): number {
  return (charge - z) / EQUILIBRAGE.aep.metresParBar;
}
