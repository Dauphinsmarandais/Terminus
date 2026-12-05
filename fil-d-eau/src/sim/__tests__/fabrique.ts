/**
 * Outils communs aux tests : terrains synthétiques maîtrisés.
 */
import type { DefinitionTerrain } from '../../config/terrains';
import { creerPartieDepuisDefinition } from '../simulation';
import type { EtatJeu } from '../types';

/** Terrain parfaitement plat (sans ondulations), avec pente générale optionnelle. */
export function terrainPlat(options: Partial<DefinitionTerrain> = {}): DefinitionTerrain {
  return {
    id: 'test', nom: 'Test', nomEn: 'Test', inspiration: 'test',
    taille: 600, altitudeBase: 50, penteGenerale: 0, directionPente: 0,
    amplitudeRelief: 0, echelleRelief: 200, profondeurVallee: 0,
    profondeurMaxNappe: null, facteurOrage: 0, facteurTranchee: 1, hauteurChateau: 30, nbExutoiresEP: 1,
    ...options,
  };
}

/** Partie de test : sans zone interdite, sans îlot, budget confortable. */
export function partieTest(options: Partial<DefinitionTerrain> = {}, mode: EtatJeu['mode'] = 'partie'): EtatJeu {
  const etat = creerPartieDepuisDefinition(terrainPlat(options), 42, mode);
  etat.terrain.zonesInterdites = [];
  // On retire l'îlot créé automatiquement et les antennes existantes :
  // il ne reste que les ouvrages fixes (STEP, exutoires, château d'eau).
  etat.ilots = {};
  etat.troncons = {};
  for (const n of Object.values(etat.noeuds)) {
    if (!['step', 'exutoire', 'chateau'].includes(n.type)) delete etat.noeuds[n.id];
  }
  etat.croisements = [];
  etat.budgetMl = 100_000;
  etat.meteo.evenement = null;
  return etat;
}

export function noeudDeType(etat: EtatJeu, type: string) {
  const n = Object.values(etat.noeuds).find((x) => x.type === type);
  if (!n) throw new Error(`Aucun nœud ${type}`);
  return n;
}
