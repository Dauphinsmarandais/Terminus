/**
 * Préparation avant le premier affichage (version web) :
 * chargement du moteur Skia (CanvasKit, fichier canvaskit.wasm à côté de la page).
 */
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';

export async function preparer(): Promise<void> {
  await LoadSkiaWeb({ locateFile: (fichier: string) => `./${fichier}` });
}
