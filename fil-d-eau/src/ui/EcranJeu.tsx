/**
 * Écran de jeu : boucle de simulation, gestes, barre d'information,
 * plateau d'outils, profil en long, conseil municipal et fin de partie.
 *
 * Gestes :
 *  - 1 doigt : tracer une canalisation du réseau sélectionné ;
 *  - 1 doigt, toucher bref sur un tronçon : le sélectionner ;
 *  - 1 doigt, appui long sur un tronçon : profil en long ;
 *  - 2 doigts : déplacer et zoomer le plan.
 */
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GestureResponderEvent, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { DELIBERATIONS, SUBVENTIONS } from '../config/conseil';
import { EQUILIBRAGE, type TypeReseau } from '../config/equilibrage';
import { calculerContours } from '../rendu/contours';
import { accrocher, profilEnLong, simplifier, tronconProche, type Profil } from '../rendu/outils';
import { THEME_JOUR, THEME_NUIT } from '../rendu/theme';
import { distance } from '../sim/geometrie';
import { vigilance } from '../sim/meteo';
import { changerDiametre, curer, poserOuvrage, poserTrace, type Ancre, type TypeOuvrage } from '../sim/reseau';
import { choisirSubvention, entretienHebdo, pas } from '../sim/simulation';
import type { EtatJeu, Point } from '../sim/types';
import { Plan, type Camera } from './Plan';
import { ProfilEnLong } from './ProfilEnLong';
import { effacerPartie, sauverPartie, type Reglages } from './sauvegarde';

interface Props {
  etatInitial: EtatJeu;
  reglages: Reglages;
  onReglages: (r: Reglages) => void;
  onQuitter: () => void;
}

type Outil = 'tracer' | TypeOuvrage;

const VITESSES = [0, 1, 2, 4];
const JOUR = EQUILIBRAGE.temps.secondesParJour;
const DUREE_APPUI_LONG = 450; // ms

function vibrer(reglages: Reglages, type: 'leger' | 'succes' | 'erreur') {
  if (!reglages.vibrations || Platform.OS === 'web') return;
  if (type === 'leger') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  else Haptics.notificationAsync(type === 'succes' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => undefined);
}

export function EcranJeu({ etatInitial, reglages, onReglages, onQuitter }: Props) {
  const { width: largeur, height: hauteur } = useWindowDimensions();
  const theme = reglages.nuit ? THEME_NUIT : THEME_JOUR;

  // L'état de la simulation vit dans une référence : il est modifié en place
  // à chaque pas, et l'affichage est rafraîchi par un compteur d'images.
  const etatRef = useRef<EtatJeu>(etatInitial);
  const etat = etatRef.current;
  const [, setImage] = useState(0);
  const [vitesse, setVitesse] = useState(1);
  const [reseau, setReseau] = useState<TypeReseau>('EU');
  const [dnIndex, setDnIndex] = useState<Record<TypeReseau, number>>({ EU: 0, EP: 0, AEP: 0 });
  const [outil, setOutil] = useState<Outil>('tracer');
  const [selection, setSelection] = useState<number | null>(null);
  const [profil, setProfil] = useState<Profil | null>(null);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean; t: number } | null>(null);
  const [versionReseau, setVersionReseau] = useState(0);
  const tReel = useRef(0);

  const contours = useMemo(() => calculerContours(etat.terrain), [etat.terrain]);

  // Caméra : on cadre tout le terrain au démarrage.
  const taille = etat.terrain.def.taille;
  const [camera, setCamera] = useState<Camera>(() => ({
    x: taille / 2,
    y: taille / 2,
    echelle: Math.min(largeur, hauteur) / (taille * 1.05),
  }));

  // Sur le web, l'état est exposé pour les tests automatiques du navigateur.
  if (Platform.OS === 'web') (globalThis as { __filDeau?: unknown }).__filDeau = { etat, camera, largeur, hauteur };

  const informer = useCallback((texte: string, erreur = false) => setMessage({ texte, erreur, t: Date.now() }), []);

  // ---------------------------------------------------------------------------
  // Boucle de jeu : pas fixe de simulation, affichage à chaque image.
  // ---------------------------------------------------------------------------
  const vitesseRef = useRef(vitesse);
  vitesseRef.current = vitesse;
  useEffect(() => {
    let dernier = performance.now();
    let cumul = 0;
    let jourSauve = Math.floor(etatRef.current.temps / JOUR);
    let id = 0;
    const boucle = (maintenant: number) => {
      const dt = Math.min(0.25, (maintenant - dernier) / 1000);
      dernier = maintenant;
      tReel.current += dt;
      const e = etatRef.current;
      cumul += dt * vitesseRef.current;
      let pasFaits = 0;
      while (cumul >= EQUILIBRAGE.temps.pasReel && pasFaits < 20) {
        pas(e);
        cumul -= EQUILIBRAGE.temps.pasReel;
        pasFaits++;
      }
      // Sauvegarde automatique à chaque nouveau jour de jeu.
      const jour = Math.floor(e.temps / JOUR);
      if (jour !== jourSauve) {
        jourSauve = jour;
        sauverPartie(e);
      }
      setImage((n) => (n + 1) % 1_000_000);
      id = requestAnimationFrame(boucle);
    };
    id = requestAnimationFrame(boucle);
    return () => cancelAnimationFrame(id);
  }, []);

  // Fin de partie : on efface la sauvegarde.
  useEffect(() => {
    if (etat.fin) {
      effacerPartie();
      vibrer(reglages, 'erreur');
    }
  }, [etat.fin, reglages]);

  // ---------------------------------------------------------------------------
  // Conversions écran ↔ monde
  // ---------------------------------------------------------------------------
  const versMonde = useCallback(
    (sx: number, sy: number): Point => ({
      x: camera.x + (sx - largeur / 2) / camera.echelle,
      y: camera.y + (sy - hauteur / 2) / camera.echelle,
    }),
    [camera, largeur, hauteur],
  );
  const versEcran = (p: Point) => ({ x: (p.x - camera.x) * camera.echelle + largeur / 2, y: (p.y - camera.y) * camera.echelle + hauteur / 2 });

  // ---------------------------------------------------------------------------
  // Gestes (système de « responder » de React Native : fonctionne aussi sur le web)
  // ---------------------------------------------------------------------------
  const geste = useRef<{
    mode: 'aucun' | 'tracer' | 'camera' | 'toucher';
    points: Point[];
    debut: { x: number; y: number; t: number };
    cameraDebut: Camera;
    ecart0: number;
    milieu0: { x: number; y: number };
    minuterie: ReturnType<typeof setTimeout> | null;
  }>({ mode: 'aucun', points: [], debut: { x: 0, y: 0, t: 0 }, cameraDebut: camera, ecart0: 1, milieu0: { x: 0, y: 0 }, minuterie: null });
  const [traceEnCours, setTraceEnCours] = useState<{ reseau: TypeReseau; points: Point[]; valide: boolean } | null>(null);

  const rayonAccroche = 22 / camera.echelle;

  const annulerMinuterie = () => {
    if (geste.current.minuterie) clearTimeout(geste.current.minuterie);
    geste.current.minuterie = null;
  };

  const debutGeste = (ev: GestureResponderEvent) => {
    const touches = ev.nativeEvent.touches;
    const g = geste.current;
    if (touches.length >= 2) {
      annulerMinuterie();
      setTraceEnCours(null);
      g.mode = 'camera';
      g.cameraDebut = camera;
      const [a, b] = [touches[0], touches[1]];
      g.ecart0 = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
      g.milieu0 = { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
      return;
    }
    const { pageX, pageY } = ev.nativeEvent;
    g.debut = { x: pageX, y: pageY, t: Date.now() };
    g.points = [versMonde(pageX, pageY)];
    g.mode = 'toucher';
    // Appui long sur un tronçon : profil en long.
    annulerMinuterie();
    g.minuterie = setTimeout(() => {
      if (g.mode !== 'toucher') return;
      const t = tronconProche(etatRef.current, g.points[0], rayonAccroche);
      if (t) {
        setSelection(t.id);
        setProfil(profilEnLong(etatRef.current, t.id));
        vibrer(reglages, 'leger');
        g.mode = 'aucun';
      }
    }, DUREE_APPUI_LONG);
  };

  const mouvementGeste = (ev: GestureResponderEvent) => {
    const touches = ev.nativeEvent.touches;
    const g = geste.current;
    if (touches.length >= 2) {
      if (g.mode !== 'camera') debutGeste(ev);
      const [a, b] = [touches[0], touches[1]];
      const ecart = Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) || 1;
      const milieu = { x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
      const c0 = g.cameraDebut;
      const echelle = Math.max(0.3, Math.min(12, c0.echelle * (ecart / g.ecart0)));
      // Le point du monde sous le milieu initial reste sous les doigts.
      const monde = { x: c0.x + (g.milieu0.x - largeur / 2) / c0.echelle, y: c0.y + (g.milieu0.y - hauteur / 2) / c0.echelle };
      setCamera({ echelle, x: monde.x - (milieu.x - largeur / 2) / echelle, y: monde.y - (milieu.y - hauteur / 2) / echelle });
      return;
    }
    if (g.mode === 'camera' || g.mode === 'aucun') return;
    const { pageX, pageY } = ev.nativeEvent;
    if (g.mode === 'toucher' && Math.hypot(pageX - g.debut.x, pageY - g.debut.y) > 10) {
      annulerMinuterie();
      if (outil !== 'tracer') {
        g.mode = 'aucun';
        return;
      }
      g.mode = 'tracer';
      // Le départ s'accroche au réseau le plus proche.
      g.points = [accrocher(etatRef.current, reseau, g.points[0], rayonAccroche).p];
    }
    if (g.mode === 'tracer') {
      const p = versMonde(pageX, pageY);
      if (distance(p, g.points[g.points.length - 1]) > 2 / camera.echelle) g.points.push(p);
      setTraceEnCours({ reseau, points: [...g.points], valide: true });
    }
  };

  const finGeste = () => {
    const g = geste.current;
    annulerMinuterie();
    const e = etatRef.current;
    if (g.mode === 'toucher') {
      const p = g.points[0];
      if (outil !== 'tracer') {
        // Pose d'un ouvrage sur le nœud le plus proche du réseau adapté.
        const n = Object.values(e.noeuds)
          .filter((x) => distance(x.p, p) < rayonAccroche * 1.5)
          .sort((a, b) => distance(a.p, p) - distance(b.p, p))[0];
        const r = n ? poserOuvrage(e, outil, n.id) : { ok: false, raison: 'Touchez un regard' };
        informer(r.ok ? 'Ouvrage posé' : r.raison ?? 'Impossible', !r.ok);
        vibrer(reglages, r.ok ? 'succes' : 'erreur');
        if (r.ok) setVersionReseau((v) => v + 1);
        setOutil('tracer');
      } else {
        const t = tronconProche(e, p, rayonAccroche);
        setSelection(t ? t.id : null);
        if (!t) setProfil(null);
      }
    } else if (g.mode === 'tracer' && g.points.length > 1) {
      const brut = g.points;
      const sommets = simplifier(brut, 8);
      const debut = accrocher(e, reseau, sommets[0], rayonAccroche);
      const fin = accrocher(e, reseau, sommets[sommets.length - 1], rayonAccroche);
      const ancres: Ancre[] = [debut.ancre, ...sommets.slice(1, -1).map((p) => ({ p })), fin.ancre];
      const dn = e.diametresDebloques[reseau][Math.min(dnIndex[reseau], e.diametresDebloques[reseau].length - 1)];
      const r = poserTrace(e, reseau, ancres, dn);
      if (r.ok) {
        informer(`${reseau} posé : ${Math.round(r.longueur)} m, coût ${r.cout} m`);
        vibrer(reglages, 'succes');
        setVersionReseau((v) => v + 1);
      } else {
        informer(r.raison ?? 'Tracé impossible', true);
        vibrer(reglages, 'erreur');
      }
    }
    g.mode = 'aucun';
    setTraceEnCours(null);
  };

  // ---------------------------------------------------------------------------
  // Actions sur le tronçon sélectionné
  // ---------------------------------------------------------------------------
  const tSel = selection !== null ? etat.troncons[selection] : undefined;
  const agrandir = () => {
    if (!tSel) return;
    const suivant = etat.diametresDebloques[tSel.reseau].find((d) => d > tSel.dn);
    if (suivant === undefined) return informer('Aucun diamètre supérieur débloqué', true);
    const r = changerDiametre(etat, tSel.id, suivant);
    informer(r.ok ? `DN ${Math.round(suivant * 1000)} posé (coût ${r.cout} m)` : r.raison ?? '', !r.ok);
  };
  const nettoyer = () => {
    if (!tSel) return;
    const r = curer(etat, tSel.id);
    informer(r.ok ? `Curage effectué (coût ${r.cout} m)` : 'Budget insuffisant', !r.ok);
  };

  // ---------------------------------------------------------------------------
  // Affichage
  // ---------------------------------------------------------------------------
  const jour = Math.floor(etat.temps / JOUR);
  const heure = (etat.temps % JOUR) / 3600;
  const semaine = Math.floor(jour / 7) + 1;
  const hh = String(Math.floor(heure)).padStart(2, '0');
  const mm = String(Math.floor((heure % 1) * 60 / 10) * 10).padStart(2, '0');
  const alerteMeteo = vigilance(etat);
  const dnCourant = etat.diametresDebloques[reseau][Math.min(dnIndex[reseau], etat.diametresDebloques[reseau].length - 1)];
  const messageVisible = message && Date.now() - message.t < 2600;

  return (
    <View
      style={[styles.racine, { backgroundColor: theme.papier }]}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={debutGeste}
      onResponderMove={mouvementGeste}
      onResponderRelease={finGeste}
      onResponderTerminate={finGeste}
    >
      <Plan
        etat={etat}
        theme={theme}
        camera={camera}
        largeur={largeur}
        hauteur={hauteur}
        contours={contours}
        tReel={tReel.current}
        traceEnCours={traceEnCours}
        selection={selection}
        versionReseau={versionReseau}
      />

      {reglages.debug && <CoucheDebug etat={etat} versEcran={versEcran} couleur={theme.texte} />}

      {/* Barre du haut */}
      <View style={[styles.hud, { backgroundColor: theme.panneau }]} pointerEvents="box-none">
        <View style={styles.ligne}>
          <Text style={[styles.mono, { color: theme.texte }]}>
            S{semaine} · J{(jour % 7) + 1} · {hh}:{mm}
          </Text>
          <View style={styles.ligne}>
            {VITESSES.map((v) => (
              <Bouton key={v} theme={theme} actif={vitesse === v} onPress={() => setVitesse(v)} texte={v === 0 ? 'II' : `×${v}`} />
            ))}
          </View>
        </View>
        <View style={styles.ligne}>
          <Text style={[styles.mono, { color: theme.texte }]}>
            {etat.mode === 'libre' ? '∞' : Math.round(etat.budgetMl)} m
            {entretienHebdo(etat) > 0 && <Text style={{ color: theme.texteDiscret }}> −{entretienHebdo(etat)}/sem</Text>}
          </Text>
          {/* Stock d'ouvrages : PR poste de relevage, BR bassin de rétention, SP surpresseur */}
          <Text style={[styles.mono, { color: theme.texteDiscret, fontSize: 12 }]}>
            PR {etat.stock.poste} · BR {etat.stock.bassin} · SP {etat.stock.surpresseur}
          </Text>
        </View>
        {alerteMeteo !== 'aucune' && (
          <Text style={[styles.alerte, { color: theme.alerte }]}>
            {alerteMeteo === 'annonce' ? 'Vigilance orange : orage annoncé' : `Orage en cours · ${Math.round(etat.meteo.intensite)} mm/h`}
          </Text>
        )}
      </View>

      {/* Message bref */}
      {messageVisible && (
        <View style={[styles.message, { backgroundColor: theme.panneau }]} pointerEvents="none">
          <Text style={{ color: message.erreur ? theme.danger : theme.texte, fontSize: 13 }}>{message.texte}</Text>
        </View>
      )}

      {/* Plateau d'outils */}
      {!profil && (
        <View style={[styles.outils, { backgroundColor: theme.panneau }]}>
          {tSel && (
            <View style={[styles.ligne, { marginBottom: 8 }]}>
              <Text style={[styles.mono, { color: theme.reseau[tSel.reseau], flex: 1 }]}>
                {tSel.reseau} DN{Math.round(tSel.dn * 1000)} · {Math.round(tSel.longueur)} m
                {tSel.reseau !== 'AEP' && ` · ${(tSel.pente * 100).toFixed(2)} %`}
              </Text>
              <Bouton theme={theme} texte="DN +" onPress={agrandir} />
              {tSel.reseau === 'EU' && <Bouton theme={theme} texte="Curer" onPress={nettoyer} />}
              <Bouton theme={theme} texte="Profil" onPress={() => setProfil(profilEnLong(etat, tSel.id))} />
            </View>
          )}
          <View style={styles.ligne}>
            {(['EU', 'EP', 'AEP'] as TypeReseau[]).map((r) => (
              <Pressable key={r} onPress={() => { setReseau(r); setOutil('tracer'); }} style={[styles.reseau, { borderColor: theme.reseau[r], backgroundColor: reseau === r && outil === 'tracer' ? theme.reseau[r] : 'transparent' }]}>
                <Text style={{ color: reseau === r && outil === 'tracer' ? theme.papier : theme.reseau[r], fontWeight: '700' }}>{r}</Text>
              </Pressable>
            ))}
            <Bouton
              theme={theme}
              texte={`DN ${Math.round(dnCourant * 1000)}`}
              onPress={() => setDnIndex((d) => ({ ...d, [reseau]: (d[reseau] + 1) % etat.diametresDebloques[reseau].length }))}
            />
          </View>
          <View style={[styles.ligne, { marginTop: 8 }]}>
            <Bouton theme={theme} actif={outil === 'poste'} texte="Poste" onPress={() => setOutil(outil === 'poste' ? 'tracer' : 'poste')} />
            <Bouton theme={theme} actif={outil === 'bassin'} texte="Bassin" onPress={() => setOutil(outil === 'bassin' ? 'tracer' : 'bassin')} />
            <Bouton theme={theme} actif={outil === 'surpresseur'} texte="Surp." onPress={() => setOutil(outil === 'surpresseur' ? 'tracer' : 'surpresseur')} />
            <Bouton theme={theme} actif={reglages.nuit} texte="Nuit" onPress={() => onReglages({ ...reglages, nuit: !reglages.nuit })} />
            <Bouton theme={theme} actif={reglages.debug} texte="Debug" onPress={() => onReglages({ ...reglages, debug: !reglages.debug })} />
            <Bouton theme={theme} texte="Menu" onPress={() => { sauverPartie(etat); onQuitter(); }} />
          </View>
        </View>
      )}

      {profil && (
        <ProfilEnLong
          etat={etat}
          profil={selection !== null && etat.troncons[selection] ? profilEnLong(etat, selection) : profil}
          theme={theme}
          largeur={largeur}
          tReel={tReel.current}
          onFermer={() => setProfil(null)}
        />
      )}

      {/* Conseil municipal */}
      {etat.conseil && <Conseil etat={etat} theme={theme} onChoix={(i) => { choisirSubvention(etat, i); vibrer(reglages, 'succes'); }} />}

      {/* Fin de partie */}
      {etat.fin && (
        <View style={[styles.carte, { backgroundColor: theme.panneau }]}>
          <Text style={[styles.titre, { color: theme.danger }]}>
            {etat.fin.cause === 'debordement' ? 'Débordement sur la chaussée' : 'Des habitants ne peuvent pas emménager'}
          </Text>
          <Text style={[styles.mono, { color: theme.texte, marginVertical: 12 }]}>
            Semaine {semaine}, jour {(jour % 7) + 1}{'\n'}
            Logements raccordés : {Math.round(Object.values(etat.ilots).filter((i) => i.raccorde.EU && i.raccorde.EP && i.raccorde.AEP).reduce((s, i) => s + i.logements, 0))}{'\n'}
            Score : {Math.round(etat.score.logementJours)} logements·jours{'\n'}
            Réseau posé : {Math.round(etat.score.mlPoses)} m{'\n'}
            Croisements non conformes : {etat.score.croisementsNonConformes}
          </Text>
          <Bouton theme={theme} texte="Retour au menu" onPress={onQuitter} />
        </View>
      )}
    </View>
  );
}

function Conseil({ etat, theme, onChoix }: { etat: EtatJeu; theme: typeof THEME_JOUR; onChoix: (i: 0 | 1) => void }) {
  const c = etat.conseil;
  if (!c) return null;
  const delib = DELIBERATIONS.find((d) => d.id === c.deliberation);
  const subs = c.subventions.map((id) => SUBVENTIONS.find((s) => s.id === id));
  return (
    <View style={[styles.carte, { backgroundColor: theme.panneau }]}>
      <Text style={[styles.surtitre, { color: theme.texteDiscret }]}>Conseil municipal</Text>
      <Text style={[styles.titre, { color: theme.texte }]}>{delib?.titre}</Text>
      <Text style={{ color: theme.texte, marginBottom: 14 }}>{delib?.texte}</Text>
      <Text style={[styles.surtitre, { color: theme.texteDiscret }]}>Choisissez une subvention</Text>
      {subs.map((s, i) => (
        <Pressable key={s?.id ?? i} onPress={() => onChoix(i as 0 | 1)} style={[styles.choix, { borderColor: theme.texteDiscret }]}>
          <Text style={{ color: theme.texte, fontWeight: '700' }}>{s?.titre}</Text>
          <Text style={{ color: theme.texteDiscret, fontSize: 13 }}>{s?.texte}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Mode debug : débit, pente, remplissage et pression sur chaque tronçon. */
function CoucheDebug({ etat, versEcran, couleur }: { etat: EtatJeu; versEcran: (p: Point) => { x: number; y: number }; couleur: string }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Object.values(etat.troncons).map((t) => {
        const a = etat.noeuds[t.amont].p;
        const b = etat.noeuds[t.aval].p;
        const m = versEcran({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const texte =
          t.reseau === 'AEP'
            ? `${(t.debit * 1000).toFixed(2)}L/s ${etat.noeuds[t.aval].pression.toFixed(1)}b`
            : `${(t.debit * 1000).toFixed(1)}L/s ${(t.pente * 100).toFixed(2)}% ${Math.round(t.hSurD * 100)}%`;
        return (
          <Text key={t.id} style={[styles.debug, { left: m.x - 40, top: m.y - 7, color: couleur }]}>
            {texte}
          </Text>
        );
      })}
    </View>
  );
}

function Bouton({ texte, onPress, theme, actif }: { texte: string; onPress: () => void; theme: typeof THEME_JOUR; actif?: boolean }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} style={[styles.bouton, { borderColor: theme.texteDiscret, backgroundColor: actif ? theme.texte : 'transparent' }]}>
      <Text style={{ color: actif ? theme.papier : theme.texte, fontSize: 12, fontWeight: '600' }}>{texte}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  racine: { flex: 1, overflow: 'hidden' },
  hud: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 44, paddingHorizontal: 12, paddingBottom: 6 },
  ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  mono: { fontFamily: 'monospace', fontSize: 13 },
  alerte: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  message: { position: 'absolute', top: 120, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 },
  outils: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 26 },
  reseau: { borderWidth: 2, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 14 },
  bouton: { borderWidth: 1, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 9 },
  carte: { position: 'absolute', left: 16, right: 16, bottom: 40, padding: 18, borderRadius: 14 },
  surtitre: { fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 },
  titre: { fontSize: 18, fontWeight: '700', marginBottom: 6 },
  choix: { borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 8 },
  debug: { position: 'absolute', width: 80, textAlign: 'center', fontSize: 8, fontFamily: 'monospace' },
});
