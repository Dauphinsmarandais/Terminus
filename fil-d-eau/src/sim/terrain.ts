/**
 * Génération du relief et requêtes d'altitude.
 *
 * Le relief est la somme de :
 *  - un plan incliné (pente générale du site) ;
 *  - un bruit lissé sur plusieurs octaves (ondulations) ;
 *  - éventuellement une vallée (ou une crête si la profondeur est négative).
 * Tout est calculé à partir d'une graine : aucune image n'est stockée.
 */
import type { DefinitionTerrain } from '../config/terrains';
import { hacher } from './rng';

export interface Point {
  x: number;
  y: number;
}

export interface Terrain {
  def: DefinitionTerrain;
  graine: number;
  /** Ouvrages fixes placés à la génération. */
  step: Point;
  exutoiresEP: Point[];
  chateau: Point;
  /** Zones interdites (cercles). */
  zonesInterdites: { centre: Point; rayon: number }[];
}

/** Valeur pseudo-aléatoire fixe dans [-1, 1] pour un nœud du maillage. */
function valeurNoeud(graine: number, i: number, j: number): number {
  return (hacher(graine, i | 0, j | 0) / 4294967295) * 2 - 1;
}

/** Courbe de lissage (dérivée nulle aux bords : relief sans facettes). */
function lisser(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Bruit de valeur 2D lissé, résultat dans environ [-1, 1]. */
function bruit(graine: number, x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = lisser(x - i);
  const fy = lisser(y - j);
  const a = valeurNoeud(graine, i, j);
  const b = valeurNoeud(graine, i + 1, j);
  const c = valeurNoeud(graine, i, j + 1);
  const d = valeurNoeud(graine, i + 1, j + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Altitude du terrain naturel (TN) au point (x, y), en mètres. */
export function altitude(def: DefinitionTerrain, graine: number, x: number, y: number): number {
  const c = def.taille / 2;
  // Plan incliné : l'altitude baisse dans la direction de la pente.
  const dx = Math.cos(def.directionPente);
  const dy = Math.sin(def.directionPente);
  const plan = -def.penteGenerale * ((x - c) * dx + (y - c) * dy);

  // Ondulations sur trois octaves.
  let ondulations = 0;
  let amp = 1;
  let freq = 1 / def.echelleRelief;
  for (let o = 0; o < 3; o++) {
    ondulations += amp * bruit(graine + o * 101, x * freq, y * freq);
    amp *= 0.45;
    freq *= 2.1;
  }

  // Vallée orientée perpendiculairement à la pente générale (ou crête).
  let vallee = 0;
  if (def.profondeurVallee !== 0) {
    const dist = Math.abs((x - c) * -dy + (y - c) * dx);
    const largeur = def.taille * 0.18;
    vallee = -def.profondeurVallee * Math.exp(-(dist * dist) / (2 * largeur * largeur));
  }

  return def.altitudeBase + plan + def.amplitudeRelief * ondulations + vallee;
}

/** Échantillonne le pourtour de la carte et renvoie les points triés par altitude. */
function pourtourTrie(def: DefinitionTerrain, graine: number): { p: Point; z: number }[] {
  const pts: { p: Point; z: number }[] = [];
  const m = 20; // marge par rapport au bord
  const n = 60;
  const t = def.taille;
  for (let k = 0; k <= n; k++) {
    const s = m + ((t - 2 * m) * k) / n;
    for (const p of [
      { x: s, y: m },
      { x: s, y: t - m },
      { x: m, y: s },
      { x: t - m, y: s },
    ]) {
      pts.push({ p, z: altitude(def, graine, p.x, p.y) });
    }
  }
  return pts.sort((a, b) => a.z - b.z);
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function distancePointSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
  return distance(p, { x: a.x + dx * t, y: a.y + dy * t });
}

/** Crée le terrain : relief + placement des ouvrages fixes. */
export function creerTerrain(def: DefinitionTerrain, graine: number): Terrain {
  const bord = pourtourTrie(def, graine);

  // STEP au point bas du pourtour.
  const step = bord[0].p;

  // Exutoires EP : points bas, à distance de la STEP et entre eux.
  const exutoiresEP: Point[] = [];
  for (const { p } of bord) {
    if (exutoiresEP.length >= def.nbExutoiresEP) break;
    const loinStep = distance(p, step) > 60;
    const loinAutres = exutoiresEP.every((e) => distance(e, p) > def.taille * 0.4);
    if (loinStep && loinAutres) exutoiresEP.push(p);
  }

  // Château d'eau au point haut d'une grille intérieure.
  let chateau: Point = { x: def.taille / 2, y: def.taille / 2 };
  let zMax = -Infinity;
  const pas = def.taille / 12;
  for (let x = pas; x < def.taille; x += pas) {
    for (let y = pas; y < def.taille; y += pas) {
      const z = altitude(def, graine, x, y);
      if (z > zMax) {
        zMax = z;
        chateau = { x, y };
      }
    }
  }

  // Une à deux zones interdites (zone humide, bois classé) loin des ouvrages.
  const zonesInterdites: Terrain['zonesInterdites'] = [];
  const nbZones = 1 + (hacher(graine, 7) % 2);
  for (let k = 0; zonesInterdites.length < nbZones && k < 50; k++) {
    const h = hacher(graine, 1000 + k);
    const centre = {
      x: def.taille * (0.2 + 0.6 * ((h & 0xffff) / 0xffff)),
      y: def.taille * (0.2 + 0.6 * ((h >>> 16) / 0xffff)),
    };
    const rayon = def.taille * 0.06;
    // Les zones laissent libres les ouvrages et les couloirs entre les ouvrages et le centre
    // (là où passent les antennes existantes).
    const milieu = { x: def.taille / 2, y: def.taille / 2 };
    const libre = [step, chateau, ...exutoiresEP].every(
      (o) => distance(o, centre) > rayon + 50 && distancePointSegment(centre, o, milieu) > rayon + 30,
    );
    if (libre) zonesInterdites.push({ centre, rayon });
  }

  return { def, graine, step, exutoiresEP, chateau, zonesInterdites };
}

/** Altitude TN au point p du terrain. */
export function zTN(terrain: Terrain, p: Point): number {
  return altitude(terrain.def, terrain.graine, p.x, p.y);
}

/** Vrai si le point est dans une zone interdite. */
export function estInterdit(terrain: Terrain, p: Point): boolean {
  return terrain.zonesInterdites.some((z) => distance(z.centre, p) < z.rayon);
}

/** Vrai si le segment [a, b] traverse une zone interdite. */
export function segmentInterdit(terrain: Terrain, a: Point, b: Point): boolean {
  const L = distance(a, b);
  const n = Math.max(2, Math.ceil(L / 5));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    if (estInterdit(terrain, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) return true;
  }
  return false;
}
