/**
 * Menu principal : continuer, nouvelle partie (choix du terrain), défi du jour, mode libre.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { TERRAINS } from '../config/terrains';
import type { Theme } from '../rendu/theme';
import { graineDuJour, hacher } from '../sim/rng';
import type { EtatJeu } from '../sim/types';

interface Props {
  theme: Theme;
  partieSauvee: boolean;
  onContinuer: () => void;
  onNouvelle: (terrainId: string, graine: number, mode: EtatJeu['mode']) => void;
}

export function Menu({ theme, partieSauvee, onContinuer, onNouvelle }: Props) {
  const [choixTerrain, setChoixTerrain] = useState<null | 'partie' | 'libre'>(null);
  const graineJour = graineDuJour(new Date());
  const terrainJour = TERRAINS[hacher(graineJour) % TERRAINS.length];

  return (
    <ScrollView style={{ backgroundColor: theme.papier }} contentContainerStyle={styles.page}>
      <Text style={[styles.titre, { color: theme.texte }]}>Fil d’eau</Text>
      <Text style={[styles.sousTitre, { color: theme.texteDiscret }]}>Réseaux EU · EP · AEP — prototype</Text>

      {!choixTerrain ? (
        <View style={styles.liste}>
          {partieSauvee && <Entree theme={theme} titre="Continuer la partie" onPress={onContinuer} />}
          <Entree theme={theme} titre="Nouvelle partie" detail="Choisir un terrain" onPress={() => setChoixTerrain('partie')} />
          <Entree
            theme={theme}
            titre="Défi du jour"
            detail={`${terrainJour.nom} · graine ${graineJour}`}
            onPress={() => onNouvelle(terrainJour.id, graineJour, 'defi')}
          />
          <Entree theme={theme} titre="Mode libre" detail="Sans échec, budget illimité" onPress={() => setChoixTerrain('libre')} />
          <Text style={[styles.aide, { color: theme.texteDiscret }]}>
            Un doigt : tracer depuis un îlot vers le réseau.{'\n'}
            Deux doigts : déplacer et zoomer.{'\n'}
            Appui long sur un tuyau : profil en long.
          </Text>
        </View>
      ) : (
        <View style={styles.liste}>
          {TERRAINS.map((t) => (
            <Entree
              key={t.id}
              theme={theme}
              titre={t.nom}
              detail={t.inspiration}
              onPress={() => onNouvelle(t.id, Math.floor(Math.random() * 1e9), choixTerrain)}
            />
          ))}
          <Entree theme={theme} titre="← Retour" onPress={() => setChoixTerrain(null)} />
        </View>
      )}
    </ScrollView>
  );
}

function Entree({ theme, titre, detail, onPress }: { theme: Theme; titre: string; detail?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.entree, { borderColor: theme.courbeMaitresse, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={[styles.entreeTitre, { color: theme.texte }]}>{titre}</Text>
      {detail && <Text style={{ color: theme.texteDiscret, fontSize: 13 }}>{detail}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, paddingTop: 80, minHeight: '100%' },
  titre: { fontSize: 40, fontWeight: '300', letterSpacing: 2, fontFamily: 'monospace' },
  sousTitre: { fontSize: 13, marginBottom: 30, letterSpacing: 1 },
  liste: { gap: 10 },
  entree: { borderWidth: 1, borderRadius: 12, padding: 16 },
  entreeTitre: { fontSize: 17, fontWeight: '600' },
  aide: { marginTop: 20, fontSize: 13, lineHeight: 20 },
});
