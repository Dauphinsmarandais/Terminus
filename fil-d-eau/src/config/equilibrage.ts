/**
 * Valeurs d'équilibrage de Fil d'eau.
 *
 * Toutes les constantes métier et de rythme de jeu sont ici : on peut les
 * modifier sans toucher à la logique de simulation.
 * Unités : mètres, secondes, m³/s, sauf mention contraire dans le nom.
 */

export type TypeReseau = 'EU' | 'EP' | 'AEP';

export const EQUILIBRAGE = {
  temps: {
    /** Durée réelle d'un pas de simulation (s). */
    pasReel: 0.1,
    /** Secondes de jeu écoulées pendant un jour de jeu (24 h). */
    secondesParJour: 86_400,
    /** Secondes réelles pour un jour de jeu à vitesse ×1. */
    joursEnSecondesReelles: 60,
    joursParSemaine: 7,
    semainesParPhase: 2,
  },

  gravitaire: {
    EU: {
      penteMin: 0.005,
      couvertureMin: 1.0,
      profondeurMax: 4.5,
      vitesseAutocurage: 0.3,
      vitesseMax: 4.0,
      espacementRegardsMax: 80,
    },
    EP: {
      penteMin: 0.003,
      couvertureMin: 0.8,
      profondeurMax: 4.0,
      vitesseAutocurage: 0.3,
      vitesseMax: 4.0,
      espacementRegardsMax: 80,
    },
    /** Pente plancher utilisée pour une contre-pente (l'eau passe en charge, très mal). */
    pentePlancher: 0.0002,
    /** Volume d'un regard disponible pour la mise en charge (m³). */
    volumeRegard: 1.5,
    /** Encrassement : gain par jour quand la vitesse est sous l'autocurage (0..1). */
    encrassementParJour: 0.08,
    /** Perte de capacité maximale due à l'encrassement. */
    perteCapaciteMaxEncrassement: 0.7,
    /** Durée de débordement (s de jeu) qui met fin à la partie. */
    dureeDebordementFatale: 3 * 3600,
  },

  /** Coefficients de Strickler K (m^(1/3)/s). */
  strickler: { PVC: 90, PEHD: 95, beton: 70, fonte: 80 },
  /** Rugosité absolue k (m) pour Colebrook. */
  rugosite: { PEHD: 0.00001, fonte: 0.0001 },

  eu: {
    habitantsParLogement: 2.5,
    litresParHabitantJour: 150,
    cpMax: 4,
    /** Débit plancher de la nuit, en fraction du débit moyen. */
    fractionNuit: 0.3,
    /** Heures des pointes journalières. */
    heuresPointe: [7.5, 20],
    /** Largeur des pointes (h). */
    largeurPointe: 1.8,
  },

  ep: {
    /** Constante de temps du ruissellement d'un îlot (s de jeu). */
    constanteTempsRuissellement: 15 * 60,
    /** Débit de fuite des bassins (m³/s par ha raccordé). */
    debitFuiteParHa: 0.003,
  },

  aep: {
    /** Coefficient de pointe global (jour × heure). */
    coefPointe: 3,
    pressionMinBar: 2,
    pressionCritiqueBar: 1,
    /** Couverture au-dessus de la génératrice supérieure de la conduite AEP (m). */
    couverture: 0.8,
    metresParBar: 10.2,
    viscositeCinematique: 1.0e-6,
  },

  croisement: {
    /** Distance verticale minimale AEP au-dessus des EU (m). */
    distanceAepEu: 0.2,
    /** Distance verticale minimale entre EU et EP (m). */
    distanceEuEp: 0.1,
    penaliteMl: 30,
  },

  diametres: {
    EU: [0.2, 0.25, 0.3, 0.4, 0.5],
    EP: [0.3, 0.4, 0.5, 0.6, 0.8, 1.0],
    AEP: [0.063, 0.09, 0.11, 0.16, 0.2, 0.25],
  } as Record<TypeReseau, number[]>,

  diametresInitiaux: {
    EU: [0.2, 0.25],
    EP: [0.3, 0.4],
    AEP: [0.063, 0.09, 0.11],
  } as Record<TypeReseau, number[]>,

  ouvrages: {
    posteRelevage: { debitPompe: 0.01, volumeBache: 15, entretienMlSemaine: 40 },
    bassin: { volume: 800 },
    surpresseur: { gainCharge: 30, entretienMlSemaine: 25 },
  },

  budget: {
    mlInitiaux: 1000,
    mlParSemaine: 500,
    /**
     * PFAC (participation pour le financement de l'assainissement collectif) :
     * chaque logement raccordé aux 3 réseaux rapporte ce nombre de mètres, une fois.
     */
    pfacMlParLogement: 12,
    coutRegardMl: 6,
    facteurChangementDN: 1.5,
    coutCurageMlParMetre: 0.3,
  },

  croissance: {
    /** Délai pour raccorder un îlot aux 3 réseaux (s de jeu). */
    delaiRaccordement: 3 * 86_400,
    /** Îlots apparus par jour : départ, plafond, et jour du point d'inflexion. */
    ilotsParJourDebut: 0.4,
    ilotsParJourMax: 2.2,
    jourInflexion: 20,
    /** Gain de logements par jour lors de la densification (fraction du maximum). */
    densificationParJour: 0.02,
    distanceMinEntreIlots: 45,
    /** Probabilité qu'un nouvel îlot prolonge un quartier existant. */
    probaProlongerQuartier: 0.8,
  },

  meteo: {
    /** Probabilités par jour (avant multiplicateur du terrain). */
    probaPluieFaible: 0.25,
    probaAverse: 0.08,
    probaOrage: 0.02,
    /** Augmentation de la probabilité d'orage par semaine écoulée. */
    hausseOrageParSemaine: 0.004,
    /** Préavis d'un orage (s de jeu). */
    preavisOrage: 3600,
  },
} as const;

export type Equilibrage = typeof EQUILIBRAGE;
