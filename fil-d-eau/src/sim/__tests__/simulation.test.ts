/**
 * Tests de la boucle de simulation : déterminisme, écoulement, pression,
 * orages, conseil municipal et fins de partie.
 */
import { EQUILIBRAGE } from '../../config/equilibrage';
import { TERRAINS } from '../../config/terrains';
import { creerIlot } from '../croissance';
import { debitEU } from '../hydraulique';
import { poserOuvrage, poserTrace } from '../reseau';
import { Aleatoire } from '../rng';
import { choisirSubvention, creerPartie, pas, simulerJours } from '../simulation';
import type { EtatJeu, Ilot } from '../types';
import { noeudDeType, partieTest } from './fabrique';

const JOUR = EQUILIBRAGE.temps.secondesParJour;

/** Ajoute un îlot à un endroit précis. */
function ilotEn(etat: EtatJeu, x: number, y: number, type: Ilot['type'] = 'collectif'): Ilot {
  const rng = new Aleatoire(1);
  const i = creerIlot(etat, rng, { x, y }, type);
  i.logements = i.logementsMax;
  return i;
}

/** Raccorde un îlot aux trois réseaux par des tracés directs. */
function raccorderTout(etat: EtatJeu, i: Ilot, dn = { EU: 0.2, EP: 0.4, AEP: 0.11 }) {
  const step = noeudDeType(etat, 'step');
  const exu = noeudDeType(etat, 'exutoire');
  const chateau = noeudDeType(etat, 'chateau');
  expect(poserTrace(etat, 'EU', [{ noeud: i.branchements.EU }, { noeud: step.id }], dn.EU).ok).toBe(true);
  expect(poserTrace(etat, 'EP', [{ noeud: i.branchements.EP }, { noeud: exu.id }], dn.EP).ok).toBe(true);
  expect(poserTrace(etat, 'AEP', [{ noeud: chateau.id }, { noeud: i.branchements.AEP }], dn.AEP).ok).toBe(true);
}

describe('Déterminisme', () => {
  test('même terrain et même graine : parties strictement identiques', () => {
    const a = creerPartie('coteau-cognac', 1234);
    const b = creerPartie('coteau-cognac', 1234);
    simulerJours(a, 2);
    simulerJours(b, 2);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  test('graines différentes : parties différentes', () => {
    const a = creerPartie('coteau-cognac', 1);
    const b = creerPartie('coteau-cognac', 2);
    expect(JSON.stringify(a.terrain)).not.toBe(JSON.stringify(b.terrain));
  });

  test('les 10 terrains se créent et tournent 1 jour sans erreur', () => {
    expect(TERRAINS).toHaveLength(10);
    for (const t of TERRAINS) {
      const etat = creerPartie(t.id, 7);
      simulerJours(etat, 1);
      expect(etat.terrain.exutoiresEP.length).toBe(t.nbExutoiresEP);
      // Le château d'eau est plus haut que la STEP.
      expect(noeudDeType(etat, 'chateau').zTN).toBeGreaterThan(noeudDeType(etat, 'step').zTN);
    }
  });
});

describe('Écoulement', () => {
  test('les eaux usées d’un îlot raccordé arrivent à la STEP', () => {
    const etat = partieTest({ penteGenerale: 0.01, directionPente: Math.PI * 1.25 });
    const i = ilotEn(etat, 300, 300);
    raccorderTout(etat, i);
    // On se place à 7 h 30 (pointe) et on laisse l'écoulement s'établir.
    etat.temps = 7.5 * 3600 - 10 * 144;
    for (let k = 0; k < 10; k++) pas(etat);
    expect(i.raccorde).toEqual({ EU: true, EP: true, AEP: true });
    const attendu = debitEU(i.logements, (etat.temps / 3600) % 24);
    expect(noeudDeType(etat, 'step').debitEntrant).toBeCloseTo(attendu, 6);
  });

  test('la pression baisse avec la distance au château d’eau', () => {
    const etat = partieTest();
    const proche = ilotEn(etat, 120, 120);
    const loin = ilotEn(etat, 520, 520);
    raccorderTout(etat, proche);
    raccorderTout(etat, loin, { EU: 0.2, EP: 0.4, AEP: 0.063 });
    etat.temps = 7.5 * 3600;
    pas(etat);
    const pProche = etat.noeuds[proche.branchements.AEP].pression;
    const pLoin = etat.noeuds[loin.branchements.AEP].pression;
    expect(pProche).toBeGreaterThan(pLoin);
    // Pression statique max : hauteur du château / 10,2.
    expect(pProche).toBeLessThanOrEqual(30 / 10.2 + 1e-9);
  });

  test('un orage décennal sature un petit collecteur EP, un bassin l’absorbe', () => {
    const lancer = (avecBassin: boolean) => {
      const etat = partieTest({ penteGenerale: 0.003, directionPente: Math.PI * 1.25 });
      const i = ilotEn(etat, 300, 300, 'activite');
      i.surfaceHa = 2;
      // Tout le réseau EP en DN 300 : trop petit pour cet orage.
      raccorderTout(etat, i, { EU: 0.2, EP: 0.3, AEP: 0.11 });
      if (avecBassin) {
        etat.stock.bassin = 1;
        const tete = Object.values(etat.troncons).find((t) => t.reseau === 'EP' && t.amont === i.branchements.EP);
        expect(tete).toBeDefined();
        expect(poserOuvrage(etat, 'bassin', tete!.aval).ok).toBe(true);
      }
      etat.meteo.evenement = { type: 'orage', debut: etat.temps + 60, duree: 3600, pic: 80 };
      // On observe le collecteur à l'aval du premier tronçon (là où serait le bassin).
      const aval = Object.values(etat.troncons).filter((t) => t.reseau === 'EP' && t.amont !== i.branchements.EP);
      let chargeMax = 0;
      for (let k = 0; k < 40; k++) {
        pas(etat);
        for (const t of aval) chargeMax = Math.max(chargeMax, t.stockCharge);
      }
      return chargeMax;
    };
    expect(lancer(false)).toBeGreaterThan(0);
    expect(lancer(true)).toBe(0);
  });

  test('une contre-pente provoque une mise en charge puis un débordement', () => {
    const etat = partieTest({ penteGenerale: 0.03, directionPente: Math.PI / 2 });
    // Îlot en bas de pente, STEP déplacée en haut : le réseau remonte.
    const step = noeudDeType(etat, 'step');
    step.p = { x: 300, y: 40 };
    step.zTN = 50 + 0.03 * (300 - 40);
    const i = ilotEn(etat, 300, 560, 'collectif');
    i.logements = 40;
    expect(poserTrace(etat, 'EU', [{ noeud: i.branchements.EU }, { noeud: step.id }], 0.2).ok).toBe(true);
    simulerJours(etat, 1);
    const deborde = Object.values(etat.noeuds).some((n) => n.debordement > 0);
    expect(deborde).toBe(true);
  });
});

describe('Fins de partie', () => {
  test('un îlot jamais raccordé fait perdre après le délai', () => {
    const etat = partieTest();
    ilotEn(etat, 300, 300);
    simulerJours(etat, 4, () => 0);
    expect(etat.fin?.cause).toBe('raccordement');
    expect(etat.temps).toBeLessThan(3.1 * JOUR);
  });

  test('en mode libre, on ne perd jamais', () => {
    const etat = partieTest({}, 'libre');
    ilotEn(etat, 300, 300);
    simulerJours(etat, 5);
    expect(etat.fin).toBeNull();
  });

  test('un îlot correctement raccordé marque des points', () => {
    const etat = partieTest({ penteGenerale: 0.01, directionPente: Math.PI * 1.25 });
    const i = ilotEn(etat, 300, 300);
    raccorderTout(etat, i);
    // On empêche l'apparition d'autres îlots pour isoler le test.
    etat.terrain.zonesInterdites = [{ centre: { x: 300, y: 300 }, rayon: 2000 }];
    simulerJours(etat, 3, () => 0);
    expect(etat.fin).toBeNull();
    expect(etat.score.logementJours).toBeGreaterThan(i.logements * 2.5);
  });
});

describe('Budget et conseil municipal', () => {
  test('le budget est crédité chaque semaine, moins l’entretien des postes', () => {
    const etat = partieTest({}, 'partie');
    etat.budgetMl = 0;
    etat.terrain.zonesInterdites = [{ centre: { x: 300, y: 300 }, rayon: 2000 }];
    simulerJours(etat, 7.01, () => 0);
    expect(etat.budgetMl).toBe(EQUILIBRAGE.budget.mlParSemaine);
  });

  test('le conseil s’ouvre en fin de phase, met en pause, puis reprend', () => {
    const etat = partieTest();
    etat.terrain.zonesInterdites = [{ centre: { x: 300, y: 300 }, rayon: 2000 }];
    simulerJours(etat, 14.5);
    expect(etat.conseil).not.toBeNull();
    const t = etat.temps;
    pas(etat);
    expect(etat.temps).toBe(t); // pause
    choisirSubvention(etat, 0);
    expect(etat.conseil).toBeNull();
    pas(etat);
    expect(etat.temps).toBeGreaterThan(t);
  });
});
