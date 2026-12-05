/**
 * Générateur aléatoire à graine (algorithme mulberry32).
 *
 * Même graine => même suite de nombres, sur tous les téléphones.
 * C'est indispensable pour le défi du jour et pour rejouer une partie en test.
 * L'état tient dans un seul entier, ce qui le rend facile à sauvegarder.
 */
export class Aleatoire {
  private etat: number;

  constructor(graine: number) {
    this.etat = graine >>> 0;
  }

  /** Nombre réel dans [0, 1[. */
  suivant(): number {
    this.etat = (this.etat + 0x6d2b79f5) >>> 0;
    let t = this.etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Réel dans [min, max[. */
  entre(min: number, max: number): number {
    return min + (max - min) * this.suivant();
  }

  /** Entier dans [min, max] (bornes incluses). */
  entier(min: number, max: number): number {
    return Math.floor(this.entre(min, max + 1));
  }

  /** Vrai avec la probabilité p. */
  chance(p: number): boolean {
    return this.suivant() < p;
  }

  /** Élément au hasard d'un tableau non vide. */
  choisir<T>(liste: readonly T[]): T {
    return liste[Math.floor(this.suivant() * liste.length)];
  }

  /** État courant, pour la sauvegarde. */
  exporter(): number {
    return this.etat;
  }

  static depuisEtat(etat: number): Aleatoire {
    const a = new Aleatoire(0);
    a.etat = etat >>> 0;
    return a;
  }
}

/** Graine du défi du jour : la date sous la forme AAAAMMJJ. */
export function graineDuJour(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/** Mélange d'entiers (hachage) pour dériver des graines secondaires. */
export function hacher(...valeurs: number[]): number {
  let h = 2166136261;
  for (const v of valeurs) {
    h ^= v >>> 0;
    h = Math.imul(h, 16777619);
    h ^= h >>> 13;
  }
  return h >>> 0;
}
