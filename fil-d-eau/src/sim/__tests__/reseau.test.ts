/**
 * Tests du réseau : pose des tracés, regards automatiques, calage
 * altimétrique, postes de relevage et croisements.
 */
import { EQUILIBRAGE } from '../../config/equilibrage';
import { creerNoeud, poserOuvrage, poserTrace, sortants } from '../reseau';
import type { EtatJeu, Point } from '../types';
import { noeudDeType, partieTest } from './fabrique';

const DN_EU = 0.2;

/** Pose un tracé EU entre deux points libres et renvoie les tronçons triés de l'amont vers l'aval. */
function ligneEU(etat: EtatJeu, de: Point, a: Point, vers?: number) {
  const r = poserTrace(etat, 'EU', [{ p: de }, vers === undefined ? { p: a } : { noeud: vers }], DN_EU);
  expect(r.ok).toBe(true);
  return r.troncons.map((id) => etat.troncons[id]);
}

describe('Pose des tracés', () => {
  test('les regards sont posés automatiquement tous les 80 m au maximum', () => {
    const etat = partieTest();
    const troncons = ligneEU(etat, { x: 300, y: 300 }, { x: 300, y: 500 });
    expect(troncons).toHaveLength(3); // 200 m → 3 tronçons de 66,7 m
    for (const t of troncons) expect(t.longueur).toBeLessThanOrEqual(80);
  });

  test('un tracé dessiné depuis la STEP est réorienté vers elle', () => {
    const etat = partieTest();
    const step = noeudDeType(etat, 'step');
    const r = poserTrace(etat, 'EU', [{ noeud: step.id }, { p: { x: step.p.x + 60, y: step.p.y + 60 } }], DN_EU);
    expect(r.ok).toBe(true);
    const dernier = etat.troncons[r.troncons[r.troncons.length - 1]];
    expect(dernier.aval).toBe(step.id);
  });

  test('un nœud ne peut pas avoir deux sorties', () => {
    const etat = partieTest();
    const step = noeudDeType(etat, 'step');
    const t = ligneEU(etat, { x: 200, y: 200 }, step.p, step.id);
    const tete = t[0].amont;
    const r = poserTrace(etat, 'EU', [{ noeud: tete }, { noeud: step.id }], DN_EU);
    expect(r.ok).toBe(false);
  });

  test('le coût comprend le tuyau et les regards, et il est débité', () => {
    const etat = partieTest();
    const avant = etat.budgetMl;
    const r = poserTrace(etat, 'EU', [{ p: { x: 100, y: 300 } }, { p: { x: 100, y: 400 } }], DN_EU);
    // 100 m de tuyau + 2 extrémités libres + 1 regard intermédiaire = 3 regards.
    expect(r.cout).toBe(100 + 3 * EQUILIBRAGE.budget.coutRegardMl);
    expect(etat.budgetMl).toBe(avant - r.cout);
  });

  test('budget insuffisant : refus sans rien modifier', () => {
    const etat = partieTest();
    etat.budgetMl = 10;
    const r = poserTrace(etat, 'EU', [{ p: { x: 100, y: 100 } }, { p: { x: 100, y: 300 } }], DN_EU);
    expect(r.ok).toBe(false);
    expect(Object.keys(etat.troncons)).toHaveLength(0);
  });

  test('une zone protégée ne peut pas être traversée', () => {
    const etat = partieTest();
    etat.terrain.zonesInterdites.push({ centre: { x: 300, y: 300 }, rayon: 30 });
    const r = poserTrace(etat, 'EU', [{ p: { x: 200, y: 300 } }, { p: { x: 400, y: 300 } }], DN_EU);
    expect(r).toMatchObject({ ok: false, raison: 'Zone protégée traversée' });
  });

  test('un tracé ne peut pas croiser son propre réseau sans regard', () => {
    const etat = partieTest();
    ligneEU(etat, { x: 300, y: 200 }, { x: 300, y: 260 });
    const r = poserTrace(etat, 'EU', [{ p: { x: 270, y: 230 } }, { p: { x: 330, y: 230 } }], DN_EU);
    expect(r.ok).toBe(false);
  });

  test('se raccorder au milieu d’un tronçon le coupe avec un regard', () => {
    const etat = partieTest();
    const step = noeudDeType(etat, 'step');
    ligneEU(etat, { x: 300, y: 300 }, step.p, step.id);
    const avant = Object.keys(etat.troncons).length;
    const premier = Object.values(etat.troncons)[0];
    const milieu = {
      x: (etat.noeuds[premier.amont].p.x + etat.noeuds[premier.aval].p.x) / 2,
      y: (etat.noeuds[premier.amont].p.y + etat.noeuds[premier.aval].p.y) / 2,
    };
    const r = poserTrace(etat, 'EU', [{ p: { x: milieu.x + 40, y: milieu.y - 40 } }, { troncon: premier.id, p: milieu }], DN_EU);
    expect(r.ok).toBe(true);
    // +1 tronçon créé par la scission, +1 pour le nouveau tracé.
    expect(Object.keys(etat.troncons).length).toBe(avant + 2);
  });
});

describe('Calage altimétrique', () => {
  test('terrain plat : la pente minimale est respectée et la conduite s’enfonce', () => {
    const etat = partieTest();
    const troncons = ligneEU(etat, { x: 300, y: 100 }, { x: 300, y: 340 });
    const regles = EQUILIBRAGE.gravitaire.EU;
    for (const t of troncons) expect(t.pente).toBeCloseTo(regles.penteMin, 6);
    const tete = etat.noeuds[troncons[0].amont];
    expect(tete.zTN - tete.filEau).toBeCloseTo(regles.couvertureMin + DN_EU, 6);
    const fin = troncons[troncons.length - 1];
    // 240 m à 0,5 % : 1,20 m de plus.
    expect(etat.noeuds[fin.aval].zTN - fin.filEauAval).toBeCloseTo(1.2 + 1.2, 6);
  });

  test('nappe haute : au-delà de la profondeur maximale, la pente s’effondre', () => {
    const etat = partieTest({ profondeurMaxNappe: 2.5 });
    const troncons = ligneEU(etat, { x: 300, y: 20 }, { x: 300, y: 580 });
    const dernier = troncons[troncons.length - 1];
    expect(etat.noeuds[dernier.aval].zTN - dernier.filEauAval).toBeCloseTo(2.5, 6);
    expect(dernier.pente).toBeLessThan(EQUILIBRAGE.gravitaire.EU.penteMin);
  });

  test('terrain en pente : la conduite suit le terrain à couverture minimale', () => {
    // Pente générale de 3 % vers les y croissants.
    const etat = partieTest({ penteGenerale: 0.03, directionPente: Math.PI / 2 });
    const troncons = ligneEU(etat, { x: 300, y: 100 }, { x: 300, y: 300 });
    for (const t of troncons) expect(t.pente).toBeCloseTo(0.03, 3);
  });

  test('remonter la pente produit une contre-pente au-delà de la profondeur max', () => {
    const etat = partieTest({ penteGenerale: 0.03, directionPente: Math.PI / 2 });
    const troncons = ligneEU(etat, { x: 300, y: 500 }, { x: 300, y: 100 });
    expect(troncons[troncons.length - 1].pente).toBeLessThan(0);
  });

  test('un poste de relevage remonte le fil d’eau à la couverture minimale', () => {
    const etat = partieTest({ profondeurMaxNappe: 2.5 });
    const troncons = ligneEU(etat, { x: 300, y: 20 }, { x: 300, y: 580 });
    // Poste sur un regard situé vers les deux tiers.
    const regard = etat.noeuds[troncons[5].amont];
    expect(poserOuvrage(etat, 'poste', regard.id).ok).toBe(true);
    const refoulement = sortants(etat, regard.id)[0];
    expect(refoulement.refoulement).toBe(true);
    const suivant = sortants(etat, refoulement.aval)[0];
    expect(etat.noeuds[suivant.amont].zTN - suivant.filEauAmont).toBeCloseTo(1.2, 6);
    expect(suivant.pente).toBeCloseTo(EQUILIBRAGE.gravitaire.EU.penteMin, 6);
  });
});

describe('Croisements', () => {
  test('AEP au-dessus d’un collecteur EU profond : conforme', () => {
    const etat = partieTest();
    ligneEU(etat, { x: 300, y: 100 }, { x: 300, y: 400 });
    const r = poserTrace(etat, 'AEP', [{ p: { x: 250, y: 350 } }, { p: { x: 350, y: 350 } }], 0.11);
    expect(r.ok).toBe(true);
    expect(etat.croisements).toHaveLength(1);
    expect(etat.croisements[0].conforme).toBe(true);
  });

  test('AEP qui croise une tête de réseau EU trop haute : pénalité', () => {
    const etat = partieTest();
    ligneEU(etat, { x: 300, y: 100 }, { x: 300, y: 400 });
    const budget = etat.budgetMl;
    const r = poserTrace(etat, 'AEP', [{ p: { x: 250, y: 102 } }, { p: { x: 350, y: 102 } }], 0.11);
    expect(r.ok).toBe(true);
    expect(etat.croisements[0].conforme).toBe(false);
    expect(etat.score.croisementsNonConformes).toBe(1);
    expect(etat.budgetMl).toBe(budget - r.cout - EQUILIBRAGE.croisement.penaliteMl);
  });

  test('les branchements d’îlot ne peuvent pas recevoir un autre réseau', () => {
    const etat = partieTest();
    const b = creerNoeud(etat, 'branchement', 'EP', { x: 100, y: 100 }, 999);
    const r = poserTrace(etat, 'EU', [{ noeud: b.id }, { p: { x: 200, y: 100 } }], DN_EU);
    expect(r).toMatchObject({ ok: false, raison: 'Extrémité sur un autre réseau' });
  });
});
