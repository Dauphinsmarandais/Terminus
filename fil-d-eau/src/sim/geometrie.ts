/**
 * Petits outils de géométrie plane.
 */
import type { Point } from './terrain';

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function interpoler(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Intersection stricte de deux segments [a1,a2] et [b1,b2].
 * Renvoie les paramètres (t sur A, u sur B) et le point, ou null.
 * Les contacts aux extrémités (t ou u proches de 0 ou 1) sont ignorés.
 */
export function intersectionSegments(
  a1: Point,
  a2: Point,
  b1: Point,
  b2: Point,
  marge = 1e-3,
): { t: number; u: number; p: Point } | null {
  const rx = a2.x - a1.x;
  const ry = a2.y - a1.y;
  const sx = b2.x - b1.x;
  const sy = b2.y - b1.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null; // parallèles
  const qx = b1.x - a1.x;
  const qy = b1.y - a1.y;
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * ry - qy * rx) / den;
  if (t <= marge || t >= 1 - marge || u <= marge || u >= 1 - marge) return null;
  return { t, u, p: { x: a1.x + rx * t, y: a1.y + ry * t } };
}

/** Projection d'un point sur un segment : paramètre t ∈ [0,1] et distance. */
export function projeterSurSegment(p: Point, a: Point, b: Point): { t: number; distance: number; p: Point } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  let t = L2 === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2;
  t = Math.max(0, Math.min(1, t));
  const proj = { x: a.x + dx * t, y: a.y + dy * t };
  return { t, distance: distance(p, proj), p: proj };
}

/** Angle de déviation (radians, 0 = tout droit) au sommet b du chemin a → b → c. */
export function deviation(a: Point, b: Point, c: Point): number {
  const a1 = Math.atan2(b.y - a.y, b.x - a.x);
  const a2 = Math.atan2(c.y - b.y, c.x - b.x);
  let d = Math.abs(a2 - a1);
  if (d > Math.PI) d = 2 * Math.PI - d;
  return d;
}
