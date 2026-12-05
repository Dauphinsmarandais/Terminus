/**
 * Rendu du plan avec React Native Skia.
 *
 * Tout est dessiné en coordonnées « monde » (mètres) dans un groupe transformé
 * par la caméra. Les épaisseurs de trait sont divisées par l'échelle pour
 * garder une taille constante à l'écran quel que soit le zoom.
 * Ce composant ne modifie jamais l'état du jeu : il ne fait que le lire.
 */
import { Canvas, Circle, DashPathEffect, Fill, Group, Path, Points, Rect, Skia, vec } from '@shopify/react-native-skia';
import React, { useMemo } from 'react';
import { EQUILIBRAGE, type TypeReseau } from '../config/equilibrage';
import type { Contours } from '../rendu/contours';
import { particulesTroncon } from '../rendu/outils';
import type { Theme } from '../rendu/theme';
import { rayonIlot, rayonOuvert } from '../sim/croissance';
import { delaiRestant } from '../sim/simulation';
import type { EtatJeu, Ilot, Noeud, Point, Troncon } from '../sim/types';

export interface Camera {
  /** Point du monde au centre de l'écran. */
  x: number;
  y: number;
  /** Pixels par mètre. */
  echelle: number;
}

interface Props {
  etat: EtatJeu;
  theme: Theme;
  camera: Camera;
  largeur: number;
  hauteur: number;
  contours: Contours;
  /** Temps réel (s) pour les animations. */
  tReel: number;
  traceEnCours: { reseau: TypeReseau; points: Point[]; valide: boolean } | null;
  selection: number | null;
  /** Compteur de version du réseau (pour recalculer les chemins mis en cache). */
  versionReseau: number;
}

const RESEAUX: TypeReseau[] = ['EU', 'EP', 'AEP'];

function cheminPolyligne(points: Point[]) {
  const p = Skia.PathBuilder.Make();
  if (points.length === 0) return p.build();
  p.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) p.lineTo(points[i].x, points[i].y);
  return p.build();
}

/** Forme géométrique d'un îlot selon son type. */
function cheminIlot(i: Ilot) {
  const r = rayonIlot(i.logementsMax);
  const { x, y } = i.p;
  const p = Skia.PathBuilder.Make();
  switch (i.type) {
    case 'pavillons':
      p.addRect(Skia.XYWHRect(x - r, y - r, 2 * r, 2 * r));
      break;
    case 'groupees':
      p.addRect(Skia.XYWHRect(x - r * 1.4, y - r * 0.75, 2.8 * r, 1.5 * r));
      break;
    case 'collectif':
      p.moveTo(x, y - r * 1.2);
      p.lineTo(x + r * 1.1, y + r * 0.8);
      p.lineTo(x - r * 1.1, y + r * 0.8);
      p.close();
      break;
    case 'equipement':
      p.addCircle(x, y, r * 1.1);
      break;
    case 'activite':
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 3) * k;
        const px = x + Math.cos(a) * r * 1.2;
        const py = y + Math.sin(a) * r * 1.2;
        if (k === 0) p.moveTo(px, py);
        else p.lineTo(px, py);
      }
      p.close();
      break;
  }
  return p.build();
}

/** Arc de jauge (fraction 0..1) autour d'un point. */
function cheminJauge(c: Point, rayon: number, fraction: number) {
  const p = Skia.PathBuilder.Make();
  p.addArc(Skia.XYWHRect(c.x - rayon, c.y - rayon, 2 * rayon, 2 * rayon), -90, 360 * Math.min(1, fraction));
  return p.build();
}

export function Plan(props: Props) {
  const { etat, theme, camera, largeur, hauteur, contours, tReel, traceEnCours, selection } = props;
  const e = camera.echelle;
  const px = (pixels: number) => pixels / e; // conversion pixels écran → mètres

  // Courbes de niveau : converties une seule fois par terrain.
  const cheminsCourbes = useMemo(
    () => ({
      ordinaires: Skia.Path.MakeFromSVGString(contours.ordinaires) ?? Skia.Path.Make(),
      maitresses: Skia.Path.MakeFromSVGString(contours.maitresses) ?? Skia.Path.Make(),
    }),
    [contours],
  );

  const transform = [
    { translateX: largeur / 2 - camera.x * e },
    { translateY: hauteur / 2 - camera.y * e },
    { scale: e },
  ];

  const troncons = Object.values(etat.troncons);
  const noeuds = Object.values(etat.noeuds);
  const pulsation = 0.5 + 0.5 * Math.sin(tReel * 6);

  // Particules regroupées par réseau (un seul appel de dessin par réseau).
  const particules: Record<TypeReseau, ReturnType<typeof vec>[]> = { EU: [], EP: [], AEP: [] };
  for (const t of troncons) {
    for (const p of particulesTroncon(etat, t, tReel)) particules[t.reseau].push(vec(p.x, p.y));
  }

  const largeurTroncon = (t: Troncon) => px(2.5 + t.dn * 9);
  const sature = (t: Troncon) => t.reseau !== 'AEP' && (t.stockCharge > 0 || t.hSurD > 0.85);
  const penteFaible = (t: Troncon) =>
    t.reseau !== 'AEP' && !t.refoulement && t.pente < EQUILIBRAGE.gravitaire[t.reseau as 'EU' | 'EP'].penteMin * 0.999;

  return (
    <Canvas style={{ width: largeur, height: hauteur }}>
      <Fill color={theme.papier} />
      <Group transform={transform}>
        {/* Limite du terrain */}
        <Rect x={0} y={0} width={etat.terrain.def.taille} height={etat.terrain.def.taille} color={theme.courbeMaitresse} style="stroke" strokeWidth={px(1)} />

        {/* Courbes de niveau */}
        <Path path={cheminsCourbes.ordinaires} color={theme.courbe} style="stroke" strokeWidth={px(0.8)} />
        <Path path={cheminsCourbes.maitresses} color={theme.courbeMaitresse} style="stroke" strokeWidth={px(1.4)} />

        {/* Zones protégées */}
        {etat.terrain.zonesInterdites.map((z, k) => (
          <Circle key={`z${k}`} cx={z.centre.x} cy={z.centre.y} r={z.rayon} color={theme.zoneInterdite} />
        ))}

        {/* Zone ouverte à l'urbanisation (tranche en cours) */}
        <Circle
          cx={etat.terrain.def.taille / 2}
          cy={etat.terrain.def.taille / 2}
          r={rayonOuvert(etat)}
          color={theme.texteDiscret}
          style="stroke"
          strokeWidth={px(1)}
          opacity={0.5}
        >
          <DashPathEffect intervals={[px(6), px(6)]} />
        </Circle>

        {/* Tronçons */}
        {RESEAUX.map((r) =>
          troncons
            .filter((t) => t.reseau === r)
            .map((t) => {
              const a = etat.noeuds[t.amont].p;
              const b = etat.noeuds[t.aval].p;
              const chemin = cheminPolyligne([a, b]);
              const enAlerte = sature(t);
              const couleur = enAlerte ? theme.danger : penteFaible(t) ? theme.alerte : theme.reseau[r];
              const w = largeurTroncon(t) * (enAlerte ? 1 + 0.35 * pulsation : 1);
              return (
                <Group key={t.id}>
                  {selection === t.id && (
                    <Path path={chemin} color={theme.reseau[r]} opacity={0.25} style="stroke" strokeWidth={w + px(8)} strokeCap="round" />
                  )}
                  <Path path={chemin} color={couleur} style="stroke" strokeWidth={w} strokeCap="round">
                    {t.refoulement && <DashPathEffect intervals={[px(5), px(4)]} />}
                  </Path>
                </Group>
              );
            }),
        )}

        {/* Particules d'écoulement */}
        {RESEAUX.map((r) => (
          <Points key={`p${r}`} points={particules[r]} mode="points" color={theme.particule[r]} style="stroke" strokeWidth={px(3)} strokeCap="round" />
        ))}

        {/* Croisements non conformes */}
        {etat.croisements
          .filter((c) => !c.conforme)
          .map((c, k) => (
            <Circle key={`c${k}`} cx={c.p.x} cy={c.p.y} r={px(6)} color={theme.danger} style="stroke" strokeWidth={px(2)} />
          ))}

        {/* Nœuds et ouvrages (les branchements sont dessinés après les îlots) */}
        {noeuds
          .filter((n) => n.type !== 'branchement')
          .map((n) => (
            <SymboleNoeud key={n.id} n={n} theme={theme} px={px} pulsation={pulsation} />
          ))}

        {/* Îlots */}
        {Object.values(etat.ilots).map((i) => {
          const complet = i.raccorde.EU && i.raccorde.EP && i.raccorde.AEP && i.pressionOk;
          const delai = delaiRestant(etat, i);
          const total = EQUILIBRAGE.croissance.delaiRaccordement;
          const r = rayonIlot(i.logementsMax);
          return (
            <Group key={`i${i.id}`}>
              <Path path={cheminIlot(i)} color={theme.ilot} />
              <Path path={cheminIlot(i)} color={theme.ilotContour} style="stroke" strokeWidth={px(1.6)} />
              {!complet && (
                <Path
                  path={cheminJauge(i.p, r + 9, 1 - delai / total)}
                  color={delai < total * 0.3 ? theme.danger : theme.alerte}
                  style="stroke"
                  strokeWidth={px(3)}
                  strokeCap="round"
                />
              )}
            </Group>
          );
        })}

        {/* Branchements : pastille pleine si raccordé, pulsante sinon */}
        {Object.values(etat.ilots).map((i) =>
          RESEAUX.map((r) => {
            const n = etat.noeuds[i.branchements[r]];
            const ok = i.raccorde[r];
            return (
              <Group key={`b${n.id}`}>
                <Circle cx={n.p.x} cy={n.p.y} r={px(ok ? 4 : 4.5 + 1.5 * pulsation)} color={theme.papier} />
                <Circle cx={n.p.x} cy={n.p.y} r={px(ok ? 4 : 4.5 + 1.5 * pulsation)} color={theme.reseau[r]} style={ok ? 'fill' : 'stroke'} strokeWidth={px(2)} />
              </Group>
            );
          }),
        )}

        {/* Tracé en cours */}
        {traceEnCours && traceEnCours.points.length > 1 && (
          <Path
            path={cheminPolyligne(traceEnCours.points)}
            color={traceEnCours.valide ? theme.reseau[traceEnCours.reseau] : theme.danger}
            opacity={0.75}
            style="stroke"
            strokeWidth={px(5)}
            strokeCap="round"
            strokeJoin="round"
          />
        )}
      </Group>
    </Canvas>
  );
}

function SymboleNoeud({ n, theme, px, pulsation }: { n: Noeud; theme: Theme; px: (v: number) => number; pulsation: number }) {
  const c = theme.reseau[n.reseau];
  const { x, y } = n.p;
  const debordement = n.debordement > 0 && (
    <Circle cx={x} cy={y} r={px(10 + 8 * pulsation)} color={theme.danger} opacity={0.35} />
  );
  switch (n.type) {
    case 'regard':
    case 'jonction':
      return (
        <Group>
          {debordement}
          <Circle cx={x} cy={y} r={px(3.2)} color={theme.papier} />
          <Circle cx={x} cy={y} r={px(3.2)} color={c} style="stroke" strokeWidth={px(1.4)} />
        </Group>
      );
    case 'branchement':
      return null;
    case 'poste':
      return (
        <Group>
          {debordement}
          <Rect x={x - px(6)} y={y - px(6)} width={px(12)} height={px(12)} color={theme.papier} />
          <Rect x={x - px(6)} y={y - px(6)} width={px(12)} height={px(12)} color={c} style="stroke" strokeWidth={px(2)} />
          <Circle cx={x} cy={y} r={px(2.5)} color={c} />
        </Group>
      );
    case 'bassin':
      return (
        <Group>
          <Rect x={x - px(12)} y={y - px(8)} width={px(24)} height={px(16)} color={theme.particule.EP} />
          <Rect x={x - px(12)} y={y - px(8)} width={px(24)} height={px(16)} color={c} style="stroke" strokeWidth={px(2)} />
        </Group>
      );
    case 'surpresseur':
      return <Circle cx={x} cy={y} r={px(6)} color={c} style="stroke" strokeWidth={px(3)} />;
    case 'step':
      return (
        <Group>
          {debordement}
          <Circle cx={x} cy={y} r={px(14)} color={theme.papier} />
          <Circle cx={x} cy={y} r={px(14)} color={c} style="stroke" strokeWidth={px(3)} />
          <Circle cx={x} cy={y} r={px(6)} color={c} />
        </Group>
      );
    case 'exutoire': {
      const p = Skia.PathBuilder.Make();
      p.moveTo(x - px(12), y - px(8));
      p.lineTo(x, y + px(8));
      p.lineTo(x + px(12), y - px(8));
      return <Path path={p.build()} color={c} style="stroke" strokeWidth={px(3.5)} strokeCap="round" strokeJoin="round" />;
    }
    case 'chateau':
      return (
        <Group>
          <Circle cx={x} cy={y} r={px(13)} color={theme.papier} />
          <Circle cx={x} cy={y} r={px(13)} color={c} style="stroke" strokeWidth={px(3)} />
          <Circle cx={x} cy={y} r={px(7)} color={c} style="stroke" strokeWidth={px(2)} />
        </Group>
      );
  }
}
