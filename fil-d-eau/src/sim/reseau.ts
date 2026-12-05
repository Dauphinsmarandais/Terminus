/**
 * Construction du réseau : poser un tracé, scinder un tronçon, poser un
 * ouvrage, changer un diamètre.
 *
 * Règles de structure (version 1) :
 *  - EU / EP : arbre, chaque nœud a AU PLUS UN tronçon sortant (vers l'aval) ;
 *  - AEP : arbre depuis le château d'eau, chaque nœud a AU PLUS UN tronçon entrant ;
 *  - pas de boucle, pas de croisement d'un même réseau sans regard.
 */
import { EQUILIBRAGE } from '../config/equilibrage';
import { calerReseau } from './calage';
import { detecterCroisements } from './croisements';
import { distance, intersectionSegments, interpoler, projeterSurSegment } from './geometrie';
import { segmentInterdit, zTN } from './terrain';
import type { EtatJeu, Noeud, Point, Troncon, TypeNoeud, TypeReseau } from './types';

// ---------------------------------------------------------------------------
// Création élémentaire
// ---------------------------------------------------------------------------

export function creerNoeud(
  etat: EtatJeu,
  type: TypeNoeud,
  reseau: TypeReseau,
  p: Point,
  ilotId?: number,
): Noeud {
  const n: Noeud = {
    id: etat.prochainId++,
    type,
    reseau,
    p: { x: p.x, y: p.y },
    zTN: zTN(etat.terrain, p),
    ilotId,
    filEau: 0,
    charge: 0,
    pression: 0,
    stock: 0,
    debordement: 0,
    debitEntrant: 0,
  };
  etat.noeuds[n.id] = n;
  return n;
}

export function creerTroncon(
  etat: EtatJeu,
  reseau: TypeReseau,
  amont: number,
  aval: number,
  dn: number,
  refoulement = false,
): Troncon {
  const t: Troncon = {
    id: etat.prochainId++,
    reseau,
    amont,
    aval,
    dn,
    longueur: Math.max(1, distance(etat.noeuds[amont].p, etat.noeuds[aval].p)),
    refoulement,
    filEauAmont: 0,
    filEauAval: 0,
    pente: 0,
    debit: 0,
    capacite: 0,
    hSurD: 0,
    vitesse: 0,
    stockCharge: 0,
    encrassement: 0,
    perteCharge: 0,
  };
  etat.troncons[t.id] = t;
  return t;
}

export function sortants(etat: EtatJeu, noeudId: number): Troncon[] {
  return Object.values(etat.troncons).filter((t) => t.amont === noeudId);
}

export function entrants(etat: EtatJeu, noeudId: number): Troncon[] {
  return Object.values(etat.troncons).filter((t) => t.aval === noeudId);
}

export const estGravitaire = (r: TypeReseau): r is 'EU' | 'EP' => r !== 'AEP';

// ---------------------------------------------------------------------------
// Connexité
// ---------------------------------------------------------------------------

/** EU / EP : vrai si l'eau partant de ce nœud atteint un exutoire. */
export function atteintExutoire(etat: EtatJeu, noeudId: number): boolean {
  const vus = new Set<number>();
  let id: number | undefined = noeudId;
  while (id !== undefined && !vus.has(id)) {
    vus.add(id);
    const n: Noeud = etat.noeuds[id];
    if (n.type === 'step' || n.type === 'exutoire') return true;
    id = sortants(etat, id)[0]?.aval;
  }
  return false;
}

/** AEP : vrai si ce nœud est alimenté depuis un château d'eau. */
export function alimenteParChateau(etat: EtatJeu, noeudId: number): boolean {
  const vus = new Set<number>();
  let id: number | undefined = noeudId;
  while (id !== undefined && !vus.has(id)) {
    vus.add(id);
    if (etat.noeuds[id].type === 'chateau') return true;
    id = entrants(etat, id)[0]?.amont;
  }
  return false;
}

/** Ensemble des nœuds reliés (sans tenir compte du sens). */
function composante(etat: EtatJeu, depart: number): Set<number> {
  const vus = new Set<number>([depart]);
  const pile = [depart];
  const liste = Object.values(etat.troncons);
  while (pile.length) {
    const id = pile.pop() as number;
    for (const t of liste) {
      const autre = t.amont === id ? t.aval : t.aval === id ? t.amont : null;
      if (autre !== null && !vus.has(autre)) {
        vus.add(autre);
        pile.push(autre);
      }
    }
  }
  return vus;
}

// ---------------------------------------------------------------------------
// Pose d'un tracé
// ---------------------------------------------------------------------------

/** Point d'accroche d'un tracé. */
export type Ancre =
  | { noeud: number }
  | { troncon: number; p: Point }
  | { p: Point };

export interface ResultatTrace {
  ok: boolean;
  raison?: string;
  /** Coût en mètres de budget (tuyau + regards). */
  cout: number;
  longueur: number;
  /** Identifiants des tronçons créés (vide pour une simulation). */
  troncons: number[];
}

const MIN_SEGMENT = 4;

function pointAncre(etat: EtatJeu, a: Ancre): Point {
  if ('noeud' in a) return etat.noeuds[a.noeud].p;
  if ('troncon' in a) {
    const t = etat.troncons[a.troncon];
    return projeterSurSegment(a.p, etat.noeuds[t.amont].p, etat.noeuds[t.aval].p).p;
  }
  return a.p;
}

function reseauAncre(etat: EtatJeu, a: Ancre): TypeReseau | null {
  if ('noeud' in a) return etat.noeuds[a.noeud].reseau;
  if ('troncon' in a) return etat.troncons[a.troncon].reseau;
  return null;
}

/** Une extrémité est-elle déjà « au bon bout » (exutoire en gravitaire, château en AEP) ? */
function extremiteReliee(etat: EtatJeu, reseau: TypeReseau, a: Ancre): boolean {
  if ('p' in a && !('troncon' in a)) return false;
  if (estGravitaire(reseau)) {
    if ('noeud' in a) return atteintExutoire(etat, a.noeud);
    return atteintExutoire(etat, etat.troncons[a.troncon].aval);
  }
  if ('noeud' in a) return alimenteParChateau(etat, a.noeud);
  return alimenteParChateau(etat, etat.troncons[a.troncon].amont);
}

/** Facteur de coût de tranchée (rocher, modificateurs du conseil). */
export function facteurTranchee(etat: EtatJeu): number {
  let f = etat.terrain.def.facteurTranchee;
  for (const m of etat.modificateurs) if (m.code === 'coutTranchee' && m.jusqua > etat.temps) f *= m.valeur;
  return f;
}

/** Insère des points intermédiaires pour respecter l'espacement maximal des regards. */
function densifier(points: Point[], espacement: number): { points: Point[]; ajoutes: number } {
  const out: Point[] = [points[0]];
  let ajoutes = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const n = Math.ceil(distance(a, b) / espacement);
    for (let k = 1; k < n; k++) {
      out.push(interpoler(a, b, k / n));
      ajoutes++;
    }
    out.push(b);
  }
  return { points: out, ajoutes };
}

/**
 * Pose (ou simule si `simuler` est vrai) un tracé de canalisation.
 * `ancres` : la première et la dernière sont les extrémités, celles du milieu
 * doivent être des points libres (sommets du tracé).
 */
export function poserTrace(
  etat: EtatJeu,
  reseau: TypeReseau,
  ancresInitiales: Ancre[],
  dn: number,
  simuler = false,
): ResultatTrace {
  const echec = (raison: string): ResultatTrace => ({ ok: false, raison, cout: 0, longueur: 0, troncons: [] });
  if (ancresInitiales.length < 2) return echec('Tracé trop court');
  if (!etat.diametresDebloques[reseau].includes(dn)) return echec('Diamètre non débloqué');

  let ancres = [...ancresInitiales];
  for (const a of [ancres[0], ancres[ancres.length - 1]]) {
    const r = reseauAncre(etat, a);
    if (r !== null && r !== reseau) return echec('Extrémité sur un autre réseau');
  }

  // Orientation : l'extrémité « reliée » doit être en aval (gravitaire) ou en amont (AEP).
  const reliee0 = extremiteReliee(etat, reseau, ancres[0]);
  const relieeN = extremiteReliee(etat, reseau, ancres[ancres.length - 1]);
  if (reliee0 && relieeN) {
    return echec(estGravitaire(reseau) ? 'Les deux extrémités ont déjà une sortie' : 'Maillage non disponible');
  }
  const doitInverser = estGravitaire(reseau) ? reliee0 && !relieeN : relieeN && !reliee0;
  if (doitInverser) ancres = ancres.reverse();
  const debut = ancres[0];
  const fin = ancres[ancres.length - 1];

  // Contraintes de structure sur les nœuds existants.
  if ('noeud' in debut) {
    const n = etat.noeuds[debut.noeud];
    if (estGravitaire(reseau)) {
      if (sortants(etat, n.id).length > 0) return echec('Ce point a déjà une sortie');
      if (n.type === 'step' || n.type === 'exutoire') return echec('Un exutoire ne peut pas être en amont');
    } else if (n.type === 'branchement') {
      return echec('Un branchement ne peut pas alimenter un autre');
    }
  }
  if ('noeud' in fin) {
    const n = etat.noeuds[fin.noeud];
    if (estGravitaire(reseau)) {
      if (n.type === 'branchement') return echec('Impossible de se rejeter dans un branchement');
    } else {
      if (entrants(etat, n.id).length > 0) return echec('Ce point est déjà alimenté');
      if (n.type === 'chateau') return echec('Le château d’eau ne peut pas être en aval');
    }
  }
  const representant = (a: Ancre): number | null =>
    'noeud' in a ? a.noeud : 'troncon' in a ? etat.troncons[a.troncon].amont : null;
  const r0 = representant(debut);
  const rN = representant(fin);
  if (r0 !== null && rN !== null && composante(etat, r0).has(rN)) {
    return echec('Ce tracé fermerait une boucle');
  }

  // Géométrie du tracé.
  let points = ancres.map((a) => pointAncre(etat, a));
  points = points.filter((p, i) => i === 0 || i === points.length - 1 || distance(p, points[i - 1]) >= MIN_SEGMENT);
  if (points.length < 2 || distance(points[0], points[points.length - 1]) < MIN_SEGMENT) {
    return echec('Tracé trop court');
  }
  const nbSommets = points.length - 2;
  let ajoutes = 0;
  if (estGravitaire(reseau)) {
    const d = densifier(points, EQUILIBRAGE.gravitaire[reseau].espacementRegardsMax);
    points = d.points;
    ajoutes = d.ajoutes;
  }

  let longueur = 0;
  for (let i = 1; i < points.length; i++) {
    if (segmentInterdit(etat.terrain, points[i - 1], points[i])) return echec('Zone protégée traversée');
    longueur += distance(points[i - 1], points[i]);
  }

  // Interdiction de croiser son propre réseau sans regard.
  const memeReseau = Object.values(etat.troncons).filter((t) => t.reseau === reseau);
  for (let i = 1; i < points.length; i++) {
    for (const t of memeReseau) {
      if (intersectionSegments(points[i - 1], points[i], etat.noeuds[t.amont].p, etat.noeuds[t.aval].p)) {
        return echec('Croisement du même réseau sans regard');
      }
    }
  }

  // Coût : tuyau + regards créés (sommets, extrémités libres, scissions, espacement).
  let nbRegards = 0;
  if (estGravitaire(reseau)) {
    nbRegards = nbSommets + ajoutes;
    for (const a of [debut, fin]) if (!('noeud' in a)) nbRegards++;
  }
  const cout = Math.round(longueur * facteurTranchee(etat) + nbRegards * EQUILIBRAGE.budget.coutRegardMl);
  if (etat.mode !== 'libre' && cout > etat.budgetMl) {
    return { ok: false, raison: 'Budget insuffisant', cout, longueur, troncons: [] };
  }
  if (simuler) return { ok: true, cout, longueur, troncons: [] };

  // --- Application ---
  const typeIntermediaire: TypeNoeud = estGravitaire(reseau) ? 'regard' : 'jonction';
  const idNoeud = (a: Ancre, p: Point): number => {
    if ('noeud' in a) return a.noeud;
    if ('troncon' in a) return scinderTroncon(etat, a.troncon, p).id;
    return creerNoeud(etat, typeIntermediaire, reseau, p).id;
  };
  const ids: number[] = [idNoeud(debut, points[0])];
  for (let i = 1; i < points.length - 1; i++) ids.push(creerNoeud(etat, typeIntermediaire, reseau, points[i]).id);
  ids.push(idNoeud(fin, points[points.length - 1]));

  const crees: number[] = [];
  for (let i = 1; i < ids.length; i++) crees.push(creerTroncon(etat, reseau, ids[i - 1], ids[i], dn).id);

  if (etat.mode !== 'libre') etat.budgetMl -= cout;
  etat.score.mlPoses += longueur;

  const avant = new Set(etat.croisements.filter((c) => !c.conforme).map((c) => `${c.tronconA}-${c.tronconB}`));
  recalculerReseau(etat);
  appliquerPenalitesCroisement(etat, avant);

  return { ok: true, cout, longueur, troncons: crees };
}

/** Coupe un tronçon en deux au point le plus proche de p et renvoie le nouveau nœud. */
export function scinderTroncon(etat: EtatJeu, tronconId: number, p: Point): Noeud {
  const t = etat.troncons[tronconId];
  const a = etat.noeuds[t.amont];
  const b = etat.noeuds[t.aval];
  const proj = projeterSurSegment(p, a.p, b.p).p;
  const n = creerNoeud(etat, estGravitaire(t.reseau) ? 'regard' : 'jonction', t.reseau, proj);
  const t2 = creerTroncon(etat, t.reseau, n.id, t.aval, t.dn, false);
  t2.encrassement = t.encrassement;
  t.aval = n.id;
  t.longueur = Math.max(1, distance(a.p, proj));
  return n;
}

/** Recalcule calage, croisements : à appeler après toute modification du réseau. */
export function recalculerReseau(etat: EtatJeu): void {
  calerReseau(etat, 'EU');
  calerReseau(etat, 'EP');
  etat.croisements = detecterCroisements(etat);
}

/** Facture les nouveaux croisements non conformes (une seule fois chacun). */
function appliquerPenalitesCroisement(etat: EtatJeu, dejaNonConformes: Set<string>): void {
  for (const c of etat.croisements) {
    if (c.conforme || dejaNonConformes.has(`${c.tronconA}-${c.tronconB}`)) continue;
    etat.score.croisementsNonConformes++;
    if (etat.mode !== 'libre') etat.budgetMl = Math.max(0, etat.budgetMl - EQUILIBRAGE.croisement.penaliteMl);
  }
}

// ---------------------------------------------------------------------------
// Ouvrages et diamètres
// ---------------------------------------------------------------------------

export type TypeOuvrage = 'poste' | 'bassin' | 'surpresseur';

/** Transforme un regard (ou une jonction) existant en ouvrage. */
export function poserOuvrage(etat: EtatJeu, type: TypeOuvrage, noeudId: number): { ok: boolean; raison?: string } {
  const n = etat.noeuds[noeudId];
  if (!n) return { ok: false, raison: 'Point introuvable' };
  if (etat.mode !== 'libre' && etat.stock[type] <= 0) return { ok: false, raison: 'Aucun ouvrage en stock' };
  if (type === 'poste' && !(estGravitaire(n.reseau) && n.type === 'regard')) {
    return { ok: false, raison: 'Un poste se pose sur un regard EU ou EP' };
  }
  if (type === 'bassin' && !(n.reseau === 'EP' && n.type === 'regard')) {
    return { ok: false, raison: 'Un bassin se pose sur un regard EP' };
  }
  if (type === 'surpresseur' && !(n.reseau === 'AEP' && n.type === 'jonction')) {
    return { ok: false, raison: 'Un surpresseur se pose sur une conduite AEP' };
  }
  n.type = type;
  if (type === 'poste') for (const t of sortants(etat, n.id)) t.refoulement = true;
  if (etat.mode !== 'libre') etat.stock[type]--;
  recalculerReseau(etat);
  return { ok: true };
}

/** Change le diamètre d'un tronçon (dépose et repose). */
export function changerDiametre(etat: EtatJeu, tronconId: number, dn: number): { ok: boolean; raison?: string; cout: number } {
  const t = etat.troncons[tronconId];
  if (!etat.diametresDebloques[t.reseau].includes(dn)) return { ok: false, raison: 'Diamètre non débloqué', cout: 0 };
  const cout = Math.round(t.longueur * EQUILIBRAGE.budget.facteurChangementDN * facteurTranchee(etat));
  if (etat.mode !== 'libre' && cout > etat.budgetMl) return { ok: false, raison: 'Budget insuffisant', cout };
  if (etat.mode !== 'libre') etat.budgetMl -= cout;
  t.dn = dn;
  t.encrassement = 0;
  recalculerReseau(etat);
  return { ok: true, cout };
}

/** Curage d'un tronçon EU encrassé. */
export function curer(etat: EtatJeu, tronconId: number): { ok: boolean; cout: number } {
  const t = etat.troncons[tronconId];
  const cout = Math.ceil(t.longueur * EQUILIBRAGE.budget.coutCurageMlParMetre);
  if (etat.mode !== 'libre' && cout > etat.budgetMl) return { ok: false, cout };
  if (etat.mode !== 'libre') etat.budgetMl -= cout;
  t.encrassement = 0;
  return { ok: true, cout };
}
