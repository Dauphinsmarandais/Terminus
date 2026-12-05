/**
 * Types d'îlots : taille, imperméabilisation, semaine d'apparition, poids de tirage.
 * Une forme à l'écran représente un îlot de plusieurs logements (voir CONCEPTION.md §3.2).
 */
import type { TypeIlot } from '../sim/types';

export interface DefinitionIlot {
  type: TypeIlot;
  logements: [number, number];
  surfaceHa: [number, number];
  coefRuissellement: number;
  /** Semaine à partir de laquelle le type peut apparaître. */
  semaineMin: number;
  /** Poids relatif dans le tirage. */
  poids: number;
}

export const ILOTS: DefinitionIlot[] = [
  { type: 'pavillons', logements: [4, 10], surfaceHa: [0.3, 0.6], coefRuissellement: 0.45, semaineMin: 0, poids: 10 },
  { type: 'groupees', logements: [10, 20], surfaceHa: [0.4, 0.8], coefRuissellement: 0.55, semaineMin: 2, poids: 6 },
  { type: 'collectif', logements: [20, 40], surfaceHa: [0.3, 0.6], coefRuissellement: 0.65, semaineMin: 4, poids: 3 },
  { type: 'activite', logements: [20, 60], surfaceHa: [1.0, 2.0], coefRuissellement: 0.85, semaineMin: 8, poids: 1.5 },
  // Les équipements (école, EHPAD) sont imposés par le conseil municipal : poids 0.
  { type: 'equipement', logements: [24, 80], surfaceHa: [0.5, 1.0], coefRuissellement: 0.6, semaineMin: 0, poids: 0 },
];
