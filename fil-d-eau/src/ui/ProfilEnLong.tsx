/**
 * Profil en long : la signature du jeu.
 *
 * Coupe verticale de la branche sélectionnée : terrain naturel, conduite
 * (fil d'eau et génératrice supérieure), remplissage animé, regards.
 * L'échelle verticale est exagérée, comme sur un vrai profil en long.
 */
import { Canvas, Group, Line, Path, Rect, Skia, vec } from '@shopify/react-native-skia';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EQUILIBRAGE } from '../config/equilibrage';
import type { Profil } from '../rendu/outils';
import type { Theme } from '../rendu/theme';
import type { EtatJeu } from '../sim/types';

interface Props {
  etat: EtatJeu;
  profil: Profil;
  theme: Theme;
  largeur: number;
  tReel: number;
  onFermer: () => void;
}

const HAUTEUR = 170;
const MARGE = 14;

export function ProfilEnLong({ etat, profil, theme, largeur, tReel, onFermer }: Props) {
  const w = largeur - 2 * MARGE;
  const zHaut = profil.zMax + 0.5;
  const zBas = profil.zMin - 0.5;
  const X = (s: number) => MARGE + (s / Math.max(1, profil.longueur)) * w;
  const Y = (z: number) => 10 + ((zHaut - z) / Math.max(0.5, zHaut - zBas)) * (HAUTEUR - 20);
  const couleur = theme.reseau[profil.reseau];

  // Terrain naturel.
  const tn = Skia.PathBuilder.Make();
  profil.terrain.forEach((p, k) => (k === 0 ? tn.moveTo(X(p.s), Y(p.zTN)) : tn.lineTo(X(p.s), Y(p.zTN))));

  const sel = profil.troncons[profil.selection];
  const t = etat.troncons[sel.id];
  const profAmont = t ? etat.noeuds[t.amont].zTN - sel.filEau0 : 0;
  const profAval = t ? etat.noeuds[t.aval].zTN - sel.filEau1 : 0;
  const gravitaire = profil.reseau !== 'AEP';
  const penteMin = gravitaire ? EQUILIBRAGE.gravitaire[profil.reseau as 'EU' | 'EP'].penteMin : 0;

  return (
    <View style={[styles.panneau, { backgroundColor: theme.panneau }]}>
      <View style={styles.entete}>
        <Text style={[styles.titre, { color: couleur }]}>Profil en long · {profil.reseau}</Text>
        <Pressable onPress={onFermer} hitSlop={12}>
          <Text style={[styles.fermer, { color: theme.texteDiscret }]}>Fermer</Text>
        </Pressable>
      </View>
      <Canvas style={{ width: largeur, height: HAUTEUR }}>
        <Path path={tn.build()} color={theme.texteDiscret} style="stroke" strokeWidth={1.2} />
        {profil.troncons.map((tr, k) => {
          const x0 = X(tr.s0);
          const x1 = X(tr.s1);
          // Conduite : bande entre fil d'eau et génératrice supérieure (épaisseur mini 3 px).
          const bas0 = Y(tr.filEau0);
          const bas1 = Y(tr.filEau1);
          const ep = Math.max(3, Y(tr.filEau0) - Y(tr.filEau0 + tr.dn));
          const tuyau = Skia.PathBuilder.Make();
          tuyau.moveTo(x0, bas0);
          tuyau.lineTo(x1, bas1);
          tuyau.lineTo(x1, bas1 - ep);
          tuyau.lineTo(x0, bas0 - ep);
          tuyau.close();
          // Remplissage, avec une légère ondulation animée.
          const h = Math.min(1, tr.hSurD) * ep * (0.96 + 0.04 * Math.sin(tReel * 4 + k));
          const eau = Skia.PathBuilder.Make();
          eau.moveTo(x0, bas0);
          eau.lineTo(x1, bas1);
          eau.lineTo(x1, bas1 - h);
          eau.lineTo(x0, bas0 - h);
          eau.close();
          const mauvais = gravitaire && !tr.refoulement && tr.pente < penteMin * 0.999;
          return (
            <Group key={tr.id} opacity={k === profil.selection ? 1 : 0.6}>
              <Path path={eau.build()} color={theme.particule[profil.reseau]} />
              <Path path={tuyau.build()} color={mauvais ? theme.alerte : couleur} style="stroke" strokeWidth={k === profil.selection ? 2 : 1.2} />
              {/* Regard : trait vertical du terrain naturel au fil d'eau */}
              {gravitaire && <Line p1={vec(x0, Y(zTNen(profil, tr.s0)))} p2={vec(x0, bas0)} color={theme.texteDiscret} strokeWidth={0.8} />}
            </Group>
          );
        })}
        <Rect x={X(sel.s0)} y={4} width={Math.max(2, X(sel.s1) - X(sel.s0))} height={HAUTEUR - 8} color={couleur} opacity={0.06} />
      </Canvas>
      <View style={styles.infos}>
        {gravitaire ? (
          <>
            <Info theme={theme} label="Pente" valeur={`${(sel.pente * 100).toFixed(2)} %`} alerte={sel.pente < penteMin * 0.999 && !sel.refoulement} />
            <Info theme={theme} label="Prof." valeur={`${profAmont.toFixed(2)} → ${profAval.toFixed(2)} m`} />
          </>
        ) : (
          <Info theme={theme} label="Pression aval" valeur={`${(t ? etat.noeuds[t.aval].pression : 0).toFixed(2)} bar`} alerte={(t ? etat.noeuds[t.aval].pression : 9) < EQUILIBRAGE.aep.pressionMinBar} />
        )}
        <Info theme={theme} label="DN" valeur={`${Math.round(sel.dn * 1000)}`} />
        <Info theme={theme} label={gravitaire ? 'h/D' : 'Q'} valeur={gravitaire ? `${Math.round(sel.hSurD * 100)} %` : `${((t?.debit ?? 0) * 1000).toFixed(2)} L/s`} alerte={gravitaire && sel.hSurD >= 0.85} />
        <Info theme={theme} label="V" valeur={`${(t?.vitesse ?? 0).toFixed(2)} m/s`} />
      </View>
    </View>
  );
}

/** Altitude du terrain naturel à l'abscisse s du profil. */
function zTNen(profil: Profil, s: number): number {
  let meilleur = profil.terrain[0];
  for (const p of profil.terrain) if (Math.abs(p.s - s) < Math.abs(meilleur.s - s)) meilleur = p;
  return meilleur.zTN;
}

function Info({ theme, label, valeur, alerte }: { theme: Theme; label: string; valeur: string; alerte?: boolean }) {
  return (
    <View style={styles.info}>
      <Text style={[styles.label, { color: theme.texteDiscret }]}>{label}</Text>
      <Text style={[styles.valeur, { color: alerte ? theme.danger : theme.texte }]}>{valeur}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panneau: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: 24, borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  entete: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12 },
  titre: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5, fontFamily: 'monospace' },
  fermer: { fontSize: 13 },
  infos: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, gap: 14 },
  info: { minWidth: 60 },
  label: { fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6 },
  valeur: { fontSize: 13, fontFamily: 'monospace', fontWeight: '600' },
});
