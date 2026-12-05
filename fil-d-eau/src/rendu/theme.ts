/**
 * Palette « plan de géomètre » (jour) et « plan de nuit ».
 */
import type { TypeReseau } from '../config/equilibrage';

export interface Theme {
  papier: string;
  courbe: string;
  courbeMaitresse: string;
  zoneInterdite: string;
  texte: string;
  texteDiscret: string;
  ilot: string;
  ilotContour: string;
  panneau: string;
  alerte: string;
  danger: string;
  reseau: Record<TypeReseau, string>;
  particule: Record<TypeReseau, string>;
}

export const THEME_JOUR: Theme = {
  papier: '#F4EFE3',
  courbe: '#D8CDB5',
  courbeMaitresse: '#BFAF8E',
  zoneInterdite: 'rgba(110, 150, 90, 0.18)',
  texte: '#2B2A26',
  texteDiscret: '#7D7566',
  ilot: '#FFFDF7',
  ilotContour: '#3A3833',
  panneau: 'rgba(250, 247, 239, 0.94)',
  alerte: '#E08A1E',
  danger: '#C0392B',
  reseau: { EU: '#9C3D2E', EP: '#3E7D4F', AEP: '#2D5F9A' },
  particule: { EU: '#E9B8A8', EP: '#BFE3C6', AEP: '#BFD6F2' },
};

export const THEME_NUIT: Theme = {
  papier: '#14202B',
  courbe: '#22313F',
  courbeMaitresse: '#2E4152',
  zoneInterdite: 'rgba(90, 140, 90, 0.16)',
  texte: '#E6EDF3',
  texteDiscret: '#8A9AAA',
  ilot: '#1E2C39',
  ilotContour: '#C9D6E2',
  panneau: 'rgba(20, 32, 43, 0.94)',
  alerte: '#F0A040',
  danger: '#FF6B5B',
  reseau: { EU: '#E07A5F', EP: '#6FBF84', AEP: '#6FA8E8' },
  particule: { EU: '#FFD2C4', EP: '#D8F5DD', AEP: '#D6E8FF' },
};
