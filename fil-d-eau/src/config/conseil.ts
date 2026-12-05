/**
 * Conseil municipal : délibérations imposées et subventions au choix.
 *
 * Toutes les 2 semaines, une délibération (contrainte) s'applique et le joueur
 * choisit une subvention parmi deux, chacune avec sa contrepartie.
 * Les textes et les effets sont des données : on peut en ajouter sans code.
 */
import type { TypeReseau } from './equilibrage';
import type { Modificateur } from '../sim/types';

export type Effet =
  | { type: 'ml'; valeur: number }
  | { type: 'stock'; ouvrage: 'poste' | 'bassin' | 'surpresseur'; valeur: number }
  | { type: 'debloquerDN'; reseau: TypeReseau }
  | { type: 'modificateur'; code: Modificateur['code']; valeur: number; dureeJours: number }
  | { type: 'equipement' }
  | { type: 'orageCentennal' }
  | { type: 'zoneInterdite' };

export interface CarteConseil {
  id: string;
  titre: string;
  titreEn: string;
  texte: string;
  texteEn: string;
  effets: Effet[];
  /** Phase minimale d'apparition. */
  phaseMin: number;
}

export const DELIBERATIONS: CarteConseil[] = [
  {
    id: 'ecole', phaseMin: 1,
    titre: 'Construction d’une école', titreEn: 'New school',
    texte: 'Un groupe scolaire est programmé. Il doit être raccordé dans les délais.',
    texteEn: 'A school is planned. It must be connected in time.',
    effets: [{ type: 'equipement' }],
  },
  {
    id: 'zone-humide', phaseMin: 2,
    titre: 'Zone humide classée', titreEn: 'Protected wetland',
    texte: 'Une nouvelle zone est protégée : aucun réseau ne peut la traverser.',
    texteEn: 'A new area is protected: no pipe may cross it.',
    effets: [{ type: 'zoneInterdite' }],
  },
  {
    id: 'rd', phaseMin: 1,
    titre: 'Réfection de la route départementale', titreEn: 'Main road resurfacing',
    texte: 'Les tranchées coûtent deux fois plus cher pendant 2 semaines.',
    texteEn: 'Trenches cost twice as much for 2 weeks.',
    effets: [{ type: 'modificateur', code: 'coutTranchee', valeur: 2, dureeJours: 14 }],
  },
  {
    id: 'secheresse', phaseMin: 2,
    titre: 'Arrêté sécheresse', titreEn: 'Drought order',
    texte: 'La consommation d’eau potable augmente de 20 % pendant 2 semaines.',
    texteEn: 'Drinking water demand rises by 20% for 2 weeks.',
    effets: [{ type: 'modificateur', code: 'demandeAEP', valeur: 1.2, dureeJours: 14 }],
  },
  {
    id: 'vigilance', phaseMin: 3,
    titre: 'Vigilance orages', titreEn: 'Storm warning',
    texte: 'Météo-France annonce une période orageuse : un orage centennal est attendu.',
    texteEn: 'A stormy period is forecast: a 100-year storm is expected.',
    effets: [{ type: 'orageCentennal' }, { type: 'modificateur', code: 'orage', valeur: 1.5, dureeJours: 14 }],
  },
];

export const SUBVENTIONS: CarteConseil[] = [
  {
    id: 'agence-bassin', phaseMin: 1,
    titre: 'Agence de l’eau : bassin', titreEn: 'Water agency: basin',
    texte: 'Un bassin de rétention offert, mais −10 % de budget pendant 2 semaines.',
    texteEn: 'A free retention basin, but −10% budget for 2 weeks.',
    effets: [
      { type: 'stock', ouvrage: 'bassin', valeur: 1 },
      { type: 'modificateur', code: 'budgetHebdo', valeur: 0.9, dureeJours: 14 },
    ],
  },
  {
    id: 'departement-dn-eu', phaseMin: 1,
    titre: 'Département : gros collecteur EU', titreEn: 'County: larger sewer',
    texte: 'Le diamètre EU suivant est débloqué, mais −15 % de budget pendant 2 semaines.',
    texteEn: 'Next sewer diameter unlocked, but −15% budget for 2 weeks.',
    effets: [
      { type: 'debloquerDN', reseau: 'EU' },
      { type: 'modificateur', code: 'budgetHebdo', valeur: 0.85, dureeJours: 14 },
    ],
  },
  {
    id: 'departement-dn-ep', phaseMin: 1,
    titre: 'Département : gros collecteur EP', titreEn: 'County: larger storm drain',
    texte: 'Le diamètre EP suivant est débloqué, mais les tranchées coûtent 20 % de plus pendant 2 semaines.',
    texteEn: 'Next storm drain diameter unlocked, but trenches cost 20% more for 2 weeks.',
    effets: [
      { type: 'debloquerDN', reseau: 'EP' },
      { type: 'modificateur', code: 'coutTranchee', valeur: 1.2, dureeJours: 14 },
    ],
  },
  {
    id: 'syndicat-aep', phaseMin: 1,
    titre: 'Syndicat d’eau : surpresseur', titreEn: 'Water board: booster',
    texte: 'Un surpresseur et le diamètre AEP suivant, mais le prochain délai de raccordement passe à 2 jours.',
    texteEn: 'A booster and the next water main diameter, but the next connection deadline drops to 2 days.',
    effets: [
      { type: 'stock', ouvrage: 'surpresseur', valeur: 1 },
      { type: 'debloquerDN', reseau: 'AEP' },
      { type: 'modificateur', code: 'delaiRaccordement', valeur: 2 / 3, dureeJours: 14 },
    ],
  },
  {
    id: 'poste', phaseMin: 0,
    titre: 'Intercommunalité : poste de relevage', titreEn: 'Inter-municipality: pumping station',
    texte: 'Un poste de relevage offert. Son entretien pèsera sur le budget chaque semaine.',
    texteEn: 'A free pumping station. Its upkeep will weigh on the weekly budget.',
    effets: [{ type: 'stock', ouvrage: 'poste', valeur: 1 }],
  },
  {
    id: 'detr', phaseMin: 0,
    titre: 'État (DETR) : enveloppe travaux', titreEn: 'State grant: works budget',
    texte: '+300 m immédiats, mais le prochain délai de raccordement passe à 2 jours.',
    texteEn: '+300 m now, but the next connection deadline drops to 2 days.',
    effets: [
      { type: 'ml', valeur: 300 },
      { type: 'modificateur', code: 'delaiRaccordement', valeur: 2 / 3, dureeJours: 14 },
    ],
  },
];
