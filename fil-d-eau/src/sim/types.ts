/**
 * Types de données de la simulation.
 *
 * L'état complet d'une partie (EtatJeu) est un objet JSON simple :
 * on peut le sauvegarder tel quel dans AsyncStorage et le recharger.
 */
import type { TypeReseau } from '../config/equilibrage';
import type { Point, Terrain } from './terrain';

export type { TypeReseau, Point };

export type TypeNoeud =
  | 'regard' // EU / EP : changement de direction, jonction, espacement
  | 'branchement' // point de raccordement d'un îlot
  | 'step' // station d'épuration (exutoire EU)
  | 'exutoire' // cours d'eau ou fossé (exutoire EP)
  | 'chateau' // château d'eau (source AEP)
  | 'jonction' // AEP : té ou coude
  | 'poste' // poste de relevage (EU ou EP)
  | 'bassin' // bassin de rétention (EP)
  | 'surpresseur'; // AEP

export interface Noeud {
  id: number;
  type: TypeNoeud;
  reseau: TypeReseau;
  p: Point;
  /** Altitude du terrain naturel (m), calculée à la création. */
  zTN: number;
  /** Îlot desservi (pour un branchement). */
  ilotId?: number;
  /** Profondeur minimale imposée du fil d'eau (antenne posée en attente, en profondeur). */
  profondeurMin?: number;

  // --- Valeurs calculées ---
  /** Fil d'eau (m) pour les réseaux gravitaires. */
  filEau: number;
  /** Charge hydraulique (m) pour l'AEP. */
  charge: number;
  /** Pression (bar) pour l'AEP. */
  pression: number;
  /** Volume stocké (m³) : bâche de poste ou bassin. */
  stock: number;
  /** Durée de débordement en cours (s de jeu). */
  debordement: number;
  /** Débit entrant au dernier pas (m³/s). */
  debitEntrant: number;
}

export interface Troncon {
  id: number;
  reseau: TypeReseau;
  /** Nœud amont (pour l'AEP : côté château d'eau). */
  amont: number;
  /** Nœud aval. */
  aval: number;
  /** Diamètre nominal intérieur (m). */
  dn: number;
  longueur: number;
  /** Conduite de refoulement (sortie de poste de relevage). */
  refoulement: boolean;

  // --- Calage (gravitaire) ---
  filEauAmont: number;
  filEauAval: number;
  /** Pente réelle (m/m), peut être négative. */
  pente: number;

  // --- État hydraulique ---
  /** Débit transité au dernier pas (m³/s). */
  debit: number;
  /** Capacité effective (m³/s). */
  capacite: number;
  /** Hauteur relative h/D (1 = en charge). */
  hSurD: number;
  /** Vitesse (m/s). */
  vitesse: number;
  /** Volume en attente (mise en charge) (m³). */
  stockCharge: number;
  /** Encrassement 0..1 (EU). */
  encrassement: number;
  /** Perte de charge (m) pour l'AEP. */
  perteCharge: number;
}

export type TypeIlot = 'pavillons' | 'groupees' | 'collectif' | 'equipement' | 'activite';

export interface Ilot {
  id: number;
  type: TypeIlot;
  p: Point;
  logements: number;
  logementsMax: number;
  surfaceHa: number;
  coefRuissellement: number;
  /** Instant d'apparition (s de jeu). */
  apparition: number;
  /** Temps passé sans raccordement complet (s de jeu). */
  attente: number;
  /** Nœuds de branchement par réseau. */
  branchements: Record<TypeReseau, number>;
  /** Raccordement effectif par réseau (calculé). */
  raccorde: Record<TypeReseau, boolean>;
  /** Pression suffisante (calculée). */
  pressionOk: boolean;
  /** Débit de ruissellement courant (m³/s). */
  ruissellement: number;
  /** Logements déjà facturés au titre de la PFAC. */
  logementsFactures: number;
}

export type TypeEvenementMeteo = 'pluie' | 'averse' | 'orage' | 'orageCentennal';

export interface EvenementMeteo {
  type: TypeEvenementMeteo;
  /** Début (s de jeu absolues). */
  debut: number;
  duree: number;
  /** Intensité au pic (mm/h). */
  pic: number;
}

export interface Croisement {
  p: Point;
  tronconA: number;
  tronconB: number;
  /** Distance verticale libre (m), négative si les conduites se chevauchent. */
  ecart: number;
  conforme: boolean;
}

export type CauseFin = 'debordement' | 'raccordement' | null;

export interface Modificateur {
  code: 'demandeAEP' | 'coutTranchee' | 'budgetHebdo' | 'delaiRaccordement' | 'orage';
  valeur: number;
  /** Fin de validité (s de jeu). */
  jusqua: number;
}

export interface Stock {
  poste: number;
  bassin: number;
  surpresseur: number;
}

export interface EtatJeu {
  version: 1;
  mode: 'partie' | 'defi' | 'libre';
  terrain: Terrain;
  /** État du générateur aléatoire. */
  rng: number;
  prochainId: number;
  /** Temps de jeu écoulé (s). */
  temps: number;
  /** Nombre de pas effectués. */
  pas: number;

  noeuds: Record<number, Noeud>;
  troncons: Record<number, Troncon>;
  ilots: Record<number, Ilot>;
  croisements: Croisement[];

  budgetMl: number;
  stock: Stock;
  diametresDebloques: Record<TypeReseau, number[]>;
  modificateurs: Modificateur[];

  meteo: { evenement: EvenementMeteo | null; intensite: number };

  /** Séance du conseil municipal en attente de décision. */
  conseil: { deliberation: string; subventions: [string, string] } | null;

  score: {
    logementJours: number;
    croisementsNonConformes: number;
    mlPoses: number;
  };

  fin: { cause: CauseFin; noeudOuIlot: number | null } | null;
}
