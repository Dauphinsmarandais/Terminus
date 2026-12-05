/**
 * Calage altimétrique automatique des réseaux gravitaires (EU, EP).
 *
 * Le jeu cale les fils d'eau comme un projeteur, de l'amont vers l'aval :
 *   fil d'eau aval = min(TN aval − couverture − DN ; fil d'eau amont − i_min × L)
 *   limité par la profondeur maximale (on ne peut pas creuser plus bas).
 * Quand la profondeur maximale est atteinte, la pente diminue, voire
 * s'inverse : c'est ce qui crée le besoin de postes de relevage.
 */
import { EQUILIBRAGE } from '../config/equilibrage';
import type { EtatJeu, Noeud, Troncon, TypeReseau } from './types';

/** Profondeur sous le TN du fond d'un exutoire EP (lit du cours d'eau). */
export const PROFONDEUR_EXUTOIRE_EP = 1.5;
/** Profondeur sous le TN de l'arrivée en STEP (poste de tête profond). */
export const PROFONDEUR_STEP = 6;

export function tronconsDuReseau(etat: EtatJeu, reseau: TypeReseau): Troncon[] {
  return Object.values(etat.troncons).filter((t) => t.reseau === reseau);
}

/**
 * Ordre topologique des nœuds d'un réseau, de l'amont vers l'aval
 * (algorithme de Kahn). Les nœuds isolés sont inclus.
 */
export function ordreAmontAval(etat: EtatJeu, reseau: TypeReseau): Noeud[] {
  const troncons = tronconsDuReseau(etat, reseau);
  const noeuds = Object.values(etat.noeuds).filter((n) => n.reseau === reseau);
  const degreEntrant = new Map<number, number>();
  const sortants = new Map<number, number[]>();
  for (const n of noeuds) degreEntrant.set(n.id, 0);
  for (const t of troncons) {
    degreEntrant.set(t.aval, (degreEntrant.get(t.aval) ?? 0) + 1);
    const l = sortants.get(t.amont) ?? [];
    l.push(t.aval);
    sortants.set(t.amont, l);
  }
  const file = noeuds.filter((n) => degreEntrant.get(n.id) === 0).map((n) => n.id);
  const ordre: Noeud[] = [];
  while (file.length > 0) {
    const id = file.shift() as number;
    ordre.push(etat.noeuds[id]);
    for (const s of sortants.get(id) ?? []) {
      const d = (degreEntrant.get(s) ?? 0) - 1;
      degreEntrant.set(s, d);
      if (d === 0) file.push(s);
    }
  }
  return ordre;
}

/** Profondeur maximale du fil d'eau, en tenant compte d'une nappe haute. */
export function profondeurMax(etat: EtatJeu, reseau: 'EU' | 'EP'): number {
  const p = EQUILIBRAGE.gravitaire[reseau].profondeurMax;
  const nappe = etat.terrain.def.profondeurMaxNappe;
  return nappe === null ? p : Math.min(p, nappe);
}

/** Recalcule fils d'eau et pentes de tous les tronçons d'un réseau gravitaire. */
export function calerReseau(etat: EtatJeu, reseau: 'EU' | 'EP'): void {
  const regles = EQUILIBRAGE.gravitaire[reseau];
  const pMax = profondeurMax(etat, reseau);
  const ordre = ordreAmontAval(etat, reseau);

  const entrants = new Map<number, Troncon[]>();
  const sortant = new Map<number, Troncon>();
  for (const t of tronconsDuReseau(etat, reseau)) {
    const l = entrants.get(t.aval) ?? [];
    l.push(t);
    entrants.set(t.aval, l);
    sortant.set(t.amont, t);
  }

  for (const n of ordre) {
    const tSortant = sortant.get(n.id);
    const dnSortant = tSortant ? tSortant.dn : 0;
    // Fil d'eau le plus haut possible en ce nœud (couverture minimale).
    let filEauHaut = n.zTN - regles.couvertureMin - dnSortant;
    if (n.profondeurMin !== undefined) filEauHaut = Math.min(filEauHaut, n.zTN - n.profondeurMin);

    // Arrivées gravitaires (les refoulements arrivent en tête, sans contrainte).
    const arrivees = (entrants.get(n.id) ?? []).filter((t) => !t.refoulement);
    let filEau = filEauHaut;
    for (const t of arrivees) filEau = Math.min(filEau, t.filEauAval);
    // On ne descend jamais sous la profondeur maximale.
    filEau = Math.max(filEau, n.zTN - pMax);
    n.filEau = filEau;

    if (!tSortant) continue;
    const aval = etat.noeuds[tSortant.aval];
    tSortant.filEauAmont = filEau;

    if (tSortant.refoulement) {
      // Conduite sous pression : l'arrivée se fait à faible profondeur.
      tSortant.filEauAval = aval.zTN - regles.couvertureMin - tSortant.dn;
      tSortant.pente = 0;
      continue;
    }

    let candidat = Math.min(
      aval.zTN - regles.couvertureMin - tSortant.dn,
      filEau - regles.penteMin * tSortant.longueur,
    );
    candidat = Math.max(candidat, aval.zTN - pMax);
    // Un exutoire impose une cote minimale d'arrivée (on ne rejette pas sous le lit).
    if (aval.type === 'exutoire') candidat = Math.max(candidat, aval.zTN - PROFONDEUR_EXUTOIRE_EP);
    if (aval.type === 'step') candidat = Math.max(candidat, aval.zTN - PROFONDEUR_STEP);

    tSortant.filEauAval = candidat;
    tSortant.pente = (filEau - candidat) / tSortant.longueur;
  }
}

/** Profondeur du fil d'eau sous le TN à une extrémité d'un tronçon. */
export function profondeurs(etat: EtatJeu, t: Troncon): { amont: number; aval: number } {
  return {
    amont: etat.noeuds[t.amont].zTN - t.filEauAmont,
    aval: etat.noeuds[t.aval].zTN - t.filEauAval,
  };
}
