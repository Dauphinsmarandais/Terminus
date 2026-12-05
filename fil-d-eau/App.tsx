/**
 * Racine de l'application : bascule entre le menu et l'écran de jeu.
 */
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { THEME_JOUR, THEME_NUIT } from './src/rendu/theme';
import { creerPartie } from './src/sim/simulation';
import type { EtatJeu } from './src/sim/types';
import { EcranJeu } from './src/ui/EcranJeu';
import { Menu } from './src/ui/Menu';
import { chargerPartie, chargerReglages, REGLAGES_DEFAUT, sauverReglages, type Reglages } from './src/ui/sauvegarde';

export default function App() {
  const [reglages, setReglages] = useState<Reglages>(REGLAGES_DEFAUT);
  const [partie, setPartie] = useState<EtatJeu | null>(null);
  const [sauvee, setSauvee] = useState<EtatJeu | null>(null);

  useEffect(() => {
    chargerReglages().then(setReglages);
    chargerPartie().then(setSauvee);
  }, [partie]);

  const changerReglages = (r: Reglages) => {
    setReglages(r);
    sauverReglages(r);
  };
  const theme = reglages.nuit ? THEME_NUIT : THEME_JOUR;

  return (
    <View style={{ flex: 1, backgroundColor: theme.papier }}>
      <StatusBar style={reglages.nuit ? 'light' : 'dark'} />
      {partie ? (
        <EcranJeu key={partie.terrain.graine} etatInitial={partie} reglages={reglages} onReglages={changerReglages} onQuitter={() => setPartie(null)} />
      ) : (
        <Menu
          theme={theme}
          partieSauvee={sauvee !== null}
          onContinuer={() => sauvee && setPartie(sauvee)}
          onNouvelle={(terrainId, graine, mode) => setPartie(creerPartie(terrainId, graine, mode))}
        />
      )}
    </View>
  );
}
