/**
 * Sauvegarde locale de la partie (AsyncStorage). Aucune donnée ne quitte le téléphone.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EtatJeu } from '../sim/types';

const CLE_PARTIE = 'fil-d-eau/partie-en-cours';
const CLE_REGLAGES = 'fil-d-eau/reglages';

export async function sauverPartie(etat: EtatJeu): Promise<void> {
  try {
    await AsyncStorage.setItem(CLE_PARTIE, JSON.stringify(etat));
  } catch {
    // Stockage plein ou indisponible : on ignore, la partie continue.
  }
}

export async function chargerPartie(): Promise<EtatJeu | null> {
  try {
    const brut = await AsyncStorage.getItem(CLE_PARTIE);
    if (!brut) return null;
    const etat = JSON.parse(brut) as EtatJeu;
    return etat.version === 1 && !etat.fin ? etat : null;
  } catch {
    return null;
  }
}

export async function effacerPartie(): Promise<void> {
  await AsyncStorage.removeItem(CLE_PARTIE).catch(() => undefined);
}

export interface Reglages {
  nuit: boolean;
  vibrations: boolean;
  debug: boolean;
}

export const REGLAGES_DEFAUT: Reglages = { nuit: false, vibrations: true, debug: false };

export async function chargerReglages(): Promise<Reglages> {
  try {
    const brut = await AsyncStorage.getItem(CLE_REGLAGES);
    return brut ? { ...REGLAGES_DEFAUT, ...JSON.parse(brut) } : REGLAGES_DEFAUT;
  } catch {
    return REGLAGES_DEFAUT;
  }
}

export async function sauverReglages(r: Reglages): Promise<void> {
  await AsyncStorage.setItem(CLE_REGLAGES, JSON.stringify(r)).catch(() => undefined);
}
