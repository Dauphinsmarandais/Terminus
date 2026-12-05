/**
 * Courbes de niveau par l'algorithme des « marching squares ».
 *
 * Calculées une seule fois par terrain, sous forme de chaînes de chemin SVG
 * (que Skia sait convertir en Path). Logique pure, testable sans affichage.
 */
import { altitude } from '../sim/terrain';
import type { Terrain } from '../sim/terrain';

export interface Contours {
  /** Équidistance choisie (m). */
  equidistance: number;
  /** Chemin SVG des courbes ordinaires. */
  ordinaires: string;
  /** Chemin SVG des courbes maîtresses (une sur cinq). */
  maitresses: string;
  /** Altitudes minimale et maximale du terrain. */
  zMin: number;
  zMax: number;
}

const EQUIDISTANCES = [0.25, 0.5, 1, 2, 5, 10];

/** Choisit une équidistance « ronde » donnant environ 25 courbes sur le terrain. */
export function choisirEquidistance(zMin: number, zMax: number, nbVise = 25): number {
  const brut = (zMax - zMin) / nbVise;
  return EQUIDISTANCES.find((e) => e >= brut) ?? EQUIDISTANCES[EQUIDISTANCES.length - 1];
}

/** Calcule les courbes de niveau du terrain avec une maille de `pas` mètres. */
export function calculerContours(terrain: Terrain, pas = 8): Contours {
  const { def, graine } = terrain;
  const n = Math.ceil(def.taille / pas);
  const z: number[][] = [];
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let j = 0; j <= n; j++) {
    const ligne: number[] = [];
    for (let i = 0; i <= n; i++) {
      const v = altitude(def, graine, i * pas, j * pas);
      ligne.push(v);
      zMin = Math.min(zMin, v);
      zMax = Math.max(zMax, v);
    }
    z.push(ligne);
  }

  const eq = choisirEquidistance(zMin, zMax);
  const ordinaires: string[] = [];
  const maitresses: string[] = [];
  const f = (v: number) => v.toFixed(1);

  for (let niveau = Math.ceil(zMin / eq) * eq; niveau <= zMax; niveau += eq) {
    const cible = Math.round(niveau / eq) % 5 === 0 ? maitresses : ordinaires;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = z[j][i];
        const b = z[j][i + 1];
        const c = z[j + 1][i + 1];
        const d = z[j + 1][i];
        // Points de passage sur les 4 côtés de la cellule.
        const pts: [number, number][] = [];
        const bord = (z1: number, z2: number, x1: number, y1: number, x2: number, y2: number) => {
          if ((z1 < niveau) !== (z2 < niveau)) {
            const t = (niveau - z1) / (z2 - z1);
            pts.push([(x1 + (x2 - x1) * t) * pas, (y1 + (y2 - y1) * t) * pas]);
          }
        };
        bord(a, b, i, j, i + 1, j);
        bord(b, c, i + 1, j, i + 1, j + 1);
        bord(c, d, i + 1, j + 1, i, j + 1);
        bord(d, a, i, j + 1, i, j);
        for (let k = 0; k + 1 < pts.length; k += 2) {
          cible.push(`M${f(pts[k][0])} ${f(pts[k][1])}L${f(pts[k + 1][0])} ${f(pts[k + 1][1])}`);
        }
      }
    }
  }
  return { equidistance: eq, ordinaires: ordinaires.join(''), maitresses: maitresses.join(''), zMin, zMax };
}
