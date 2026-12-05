/**
 * Boucle de simulation à pas fixe.
 *
 * Un appel à `pas(etat)` fait avancer la partie d'un pas (144 s de jeu par
 * défaut, soit 0,1 s réelle à vitesse ×1). L'affichage n'intervient jamais ici :
 * la même fonction sert au jeu, aux tests et au script d'équilibrage.
 */
import { DELIBERATIONS, SUBVENTIONS, type CarteConseil, type Effet } from '../config/conseil';
import { EQUILIBRAGE, type TypeReseau } from '../config/equilibrage';
import { terrainParId, type DefinitionTerrain } from '../config/terrains';
import { ordreAmontAval, profondeurMax, profondeurs } from './calage';
import { chercherEmplacement, creerIlot, pasCroissance } from './croissance';
import { distance, intersectionSegments, projeterSurSegment } from './geometrie';
import {
  debitEU,
  debitPleineSection,
  debitRationnel,
  demandeAEP,
  perteCharge,
  pressionBar,
  RAPPORT_Q_MAX,
  remplissagePartiel,
  reservoirLineaire,
  sectionPleine,
  vitessePleineSection,
} from './hydraulique';
import { creerEvenement, intensite, tirerMeteoDuJour } from './meteo';
import { alimenteParChateau, atteintExutoire, creerNoeud, poserOuvrage, poserTrace, recalculerReseau, sortants, type Ancre } from './reseau';
import { Aleatoire } from './rng';
import { creerTerrain, segmentInterdit } from './terrain';
import type { EtatJeu, Ilot, Modificateur, Noeud, Point, Troncon } from './types';

const JOUR = EQUILIBRAGE.temps.secondesParJour;
const SEMAINE = JOUR * EQUILIBRAGE.temps.joursParSemaine;
const PHASE = SEMAINE * EQUILIBRAGE.temps.semainesParPhase;

/** Profondeur du fil d'eau en tête des antennes existantes (m). */
const PROFONDEUR_ANTENNE = 2.2;

/** Durée de jeu (s) d'un pas de simulation. */
export const DT = (JOUR / EQUILIBRAGE.temps.joursEnSecondesReelles) * EQUILIBRAGE.temps.pasReel;

// ---------------------------------------------------------------------------
// Création d'une partie
// ---------------------------------------------------------------------------

export function creerPartie(terrainId: string, graine: number, mode: EtatJeu['mode'] = 'partie'): EtatJeu {
  return creerPartieDepuisDefinition(terrainParId(terrainId), graine, mode);
}

/** Variante utilisée par les tests : terrain décrit directement. */
export function creerPartieDepuisDefinition(
  def: DefinitionTerrain,
  graine: number,
  mode: EtatJeu['mode'] = 'partie',
): EtatJeu {
  const terrain = creerTerrain(def, graine);
  const etat: EtatJeu = {
    version: 1,
    mode,
    terrain,
    rng: graine ^ 0x9e3779b9,
    prochainId: 1,
    temps: 0,
    pas: 0,
    noeuds: {},
    troncons: {},
    ilots: {},
    croisements: [],
    budgetMl: EQUILIBRAGE.budget.mlInitiaux,
    stock: { poste: 1, bassin: 0, surpresseur: 0 },
    diametresDebloques: {
      EU: [...EQUILIBRAGE.diametresInitiaux.EU],
      EP: [...EQUILIBRAGE.diametresInitiaux.EP],
      AEP: [...EQUILIBRAGE.diametresInitiaux.AEP],
    },
    modificateurs: [],
    meteo: { evenement: null, intensite: 0 },
    conseil: null,
    score: { logementJours: 0, croisementsNonConformes: 0, mlPoses: 0 },
    fin: null,
  };

  // Ouvrages fixes.
  creerNoeud(etat, 'step', 'EU', terrain.step);
  for (const e of terrain.exutoiresEP) creerNoeud(etat, 'exutoire', 'EP', e);
  creerNoeud(etat, 'chateau', 'AEP', terrain.chateau);

  poserAntennesExistantes(etat);

  const rng = Aleatoire.depuisEtat(etat.rng);
  etat.meteo.evenement = tirerMeteoDuJour(etat, rng, 0);
  // Premier îlot dès le départ.
  const p = chercherEmplacement(etat, rng);
  if (p) creerIlot(etat, rng, p, 'pavillons');
  etat.rng = rng.exporter();
  recalculerReseau(etat);
  return etat;
}

/**
 * Réseaux existants de la commune : une antenne par réseau, posée sous la
 * route d'accès, qui amène EU, EP et AEP depuis les ouvrages jusqu'à l'entrée
 * du lotissement. Gratuite. Si le relief ne permet pas l'écoulement gravitaire,
 * un poste de relevage existant est ajouté (son entretien est dû).
 */
function poserAntennesExistantes(etat: EtatJeu): void {
  const budget = etat.budgetMl;
  const stock = { ...etat.stock };
  etat.budgetMl = 1e9;
  const t = etat.terrain.def.taille;
  const centre = { x: t / 2, y: t / 2 };
  const DN: Record<TypeReseau, number> = { EU: 0.25, EP: 0.4, AEP: 0.11 };

  const ouvrages: [TypeReseau, Noeud][] = [];
  for (const n of Object.values(etat.noeuds)) {
    if (n.type === 'step' || n.type === 'chateau') ouvrages.push([n.reseau, n]);
  }
  const premierExutoire = Object.values(etat.noeuds).find((n) => n.type === 'exutoire');
  if (premierExutoire) ouvrages.push(['EP', premierExutoire]);

  // Extrémité de chaque antenne : près du centre, un peu décalée vers son ouvrage,
  // en contournant les zones protégées si besoin.
  const bouts = new Map<TypeReseau, Point>();
  for (const [reseau, ouvrage] of ouvrages) {
    const dir = Math.atan2(ouvrage.p.y - centre.y, ouvrage.p.x - centre.x);
    for (let essai = 0; essai < 12; essai++) {
      const ang = essai * 0.9;
      const rayon = essai === 0 ? 0 : 25 + 10 * essai;
      const bout = {
        x: centre.x + Math.cos(ang) * rayon + Math.cos(dir) * 18,
        y: centre.y + Math.sin(ang) * rayon + Math.sin(dir) * 18,
      };
      if (!segmentInterdit(etat.terrain, bout, ouvrage.p)) {
        bouts.set(reseau, bout);
        break;
      }
    }
  }
  // EU et EP ne doivent pas se croiser : si leurs tracés se coupent, on échange les extrémités.
  const oEU = ouvrages.find(([r]) => r === 'EU')?.[1];
  const oEP = ouvrages.find(([r]) => r === 'EP')?.[1];
  const bEU = bouts.get('EU');
  const bEP = bouts.get('EP');
  if (
    oEU && oEP && bEU && bEP &&
    intersectionSegments(bEU, oEU.p, bEP, oEP.p) &&
    !segmentInterdit(etat.terrain, bEP, oEU.p) &&
    !segmentInterdit(etat.terrain, bEU, oEP.p)
  ) {
    bouts.set('EU', bEP);
    bouts.set('EP', bEU);
  }

  for (const [reseau, ouvrage] of ouvrages) {
    const bout = bouts.get(reseau);
    if (!bout) continue;
    let res = poserTrace(etat, reseau, ancresAntenne(reseau, ouvrage, bout), DN[reseau]);
    // En cas d'échec (croisement, zone), on essaie des extrémités voisines.
    for (let essai = 1; !res.ok && essai < 16; essai++) {
      const ang = essai * 0.7;
      const autre = { x: bout.x + Math.cos(ang) * 12 * essai, y: bout.y + Math.sin(ang) * 12 * essai };
      res = poserTrace(etat, reseau, ancresAntenne(reseau, ouvrage, autre), DN[reseau]);
    }
    if (!res.ok || reseau === 'AEP') continue;
    // Tête d'antenne posée en profondeur pour accueillir les futurs raccordements.
    const tete = etat.noeuds[etat.troncons[res.troncons[0]].amont];
    tete.profondeurMin = Math.min(PROFONDEUR_ANTENNE, profondeurMax(etat, reseau) - 0.4);
    recalculerReseau(etat);
    ajouterPostesSiNecessaire(etat, reseau, res.troncons);
  }
  etat.budgetMl = budget;
  etat.stock = stock;
  etat.score.mlPoses = 0;
}

function ancresAntenne(reseau: TypeReseau, ouvrage: Noeud, bout: Point): Ancre[] {
  return reseau === 'AEP' ? [{ noeud: ouvrage.id }, { p: bout }] : [{ p: bout }, { noeud: ouvrage.id }];
}

/** Ajoute des postes de relevage là où l'antenne ne peut plus garder la pente minimale. */
function ajouterPostesSiNecessaire(etat: EtatJeu, reseau: 'EU' | 'EP', troncons: number[]): void {
  const penteMin = EQUILIBRAGE.gravitaire[reseau].penteMin;
  for (let k = 0; k < 4; k++) {
    const fautif = troncons.map((id) => etat.troncons[id]).find((tr) => !tr.refoulement && tr.pente < penteMin * 0.999);
    if (!fautif) return;
    // On remonte d'un tronçon pour que le poste se trouve sur un regard intermédiaire.
    const amont = etat.noeuds[fautif.amont];
    etat.stock.poste = 1;
    if (!poserOuvrage(etat, 'poste', amont.id).ok) return;
  }
}

// ---------------------------------------------------------------------------
// Modificateurs
// ---------------------------------------------------------------------------

export function multiplicateur(etat: EtatJeu, code: Modificateur['code']): number {
  let f = 1;
  for (const m of etat.modificateurs) if (m.code === code && m.jusqua > etat.temps) f *= m.valeur;
  return f;
}

export function entretienHebdo(etat: EtatJeu): number {
  const o = EQUILIBRAGE.ouvrages;
  let total = 0;
  for (const n of Object.values(etat.noeuds)) {
    if (n.type === 'poste') total += o.posteRelevage.entretienMlSemaine;
    if (n.type === 'surpresseur') total += o.surpresseur.entretienMlSemaine;
  }
  return total;
}

// ---------------------------------------------------------------------------
// Pas de simulation
// ---------------------------------------------------------------------------

export function pas(etat: EtatJeu, dt: number = DT): void {
  if (etat.fin || etat.conseil) return;
  const rng = Aleatoire.depuisEtat(etat.rng);

  const jourAvant = Math.floor(etat.temps / JOUR);
  etat.temps += dt;
  etat.pas++;
  const jourApres = Math.floor(etat.temps / JOUR);
  if (jourApres > jourAvant) nouveauJour(etat, rng, jourApres);

  // Météo.
  etat.meteo.intensite = intensite(etat.meteo.evenement, etat.temps);

  // Croissance.
  pasCroissance(etat, rng, dt);

  // Raccordements (connexité), puis hydraulique.
  majRaccordements(etat);
  majRuissellement(etat, dt);
  hydrauliqueGravitaire(etat, 'EU', dt);
  hydrauliqueGravitaire(etat, 'EP', dt);
  hydrauliqueAEP(etat);

  // Pression connue : îlots et score.
  majIlots(etat, dt);
  controlerFin(etat);

  etat.rng = rng.exporter();
}

/** Avance de plusieurs jours de jeu (tests, script d'équilibrage). */
export function simulerJours(etat: EtatJeu, jours: number, surConseil?: (e: EtatJeu) => 0 | 1): void {
  const fin = etat.temps + jours * JOUR;
  while (etat.temps < fin && !etat.fin) {
    if (etat.conseil) {
      if (!surConseil) return;
      choisirSubvention(etat, surConseil(etat));
    }
    pas(etat);
  }
}

// ---------------------------------------------------------------------------
// Événements quotidiens, hebdomadaires et de phase
// ---------------------------------------------------------------------------

function nouveauJour(etat: EtatJeu, rng: Aleatoire, jour: number): void {
  const debutJour = jour * JOUR;
  etat.modificateurs = etat.modificateurs.filter((m) => m.jusqua > etat.temps);

  // Météo du jour, sauf si un événement est encore à venir ou en cours.
  const ev = etat.meteo.evenement;
  if (!ev || ev.debut + ev.duree < etat.temps) etat.meteo.evenement = tirerMeteoDuJour(etat, rng, debutJour);

  // Crédit hebdomadaire.
  if (jour % EQUILIBRAGE.temps.joursParSemaine === 0) {
    const credit = EQUILIBRAGE.budget.mlParSemaine * multiplicateur(etat, 'budgetHebdo') - entretienHebdo(etat);
    etat.budgetMl += Math.max(0, Math.round(credit));
  }

  // Conseil municipal en fin de phase.
  if (debutJour % PHASE === 0 && etat.mode !== 'libre') ouvrirConseil(etat, rng, debutJour / PHASE);
}

function ouvrirConseil(etat: EtatJeu, rng: Aleatoire, phase: number): void {
  const delibs = DELIBERATIONS.filter((c) => c.phaseMin <= phase);
  const subs = SUBVENTIONS.filter((c) => c.phaseMin <= phase && subventionUtile(etat, c));
  if (delibs.length === 0 || subs.length < 2) return;
  const deliberation = rng.choisir(delibs);
  const s1 = rng.choisir(subs);
  const s2 = rng.choisir(subs.filter((s) => s.id !== s1.id));
  appliquerEffets(etat, rng, deliberation.effets);
  etat.conseil = { deliberation: deliberation.id, subventions: [s1.id, s2.id] };
}

/** Une subvention qui débloque un DN déjà au maximum n'est pas proposée. */
function subventionUtile(etat: EtatJeu, c: CarteConseil): boolean {
  return c.effets.every((e) => e.type !== 'debloquerDN' || prochainDN(etat, e.reseau) !== null);
}

/** Applique la subvention choisie (0 ou 1) et reprend la partie. */
export function choisirSubvention(etat: EtatJeu, index: 0 | 1): void {
  if (!etat.conseil) return;
  const carte = SUBVENTIONS.find((s) => s.id === etat.conseil?.subventions[index]);
  const rng = Aleatoire.depuisEtat(etat.rng);
  if (carte) appliquerEffets(etat, rng, carte.effets);
  etat.rng = rng.exporter();
  etat.conseil = null;
}

function prochainDN(etat: EtatJeu, reseau: TypeReseau): number | null {
  return EQUILIBRAGE.diametres[reseau].find((d) => !etat.diametresDebloques[reseau].includes(d)) ?? null;
}

function appliquerEffets(etat: EtatJeu, rng: Aleatoire, effets: Effet[]): void {
  for (const e of effets) {
    switch (e.type) {
      case 'ml':
        etat.budgetMl += e.valeur;
        break;
      case 'stock':
        etat.stock[e.ouvrage] += e.valeur;
        break;
      case 'debloquerDN': {
        const dn = prochainDN(etat, e.reseau);
        if (dn !== null) etat.diametresDebloques[e.reseau].push(dn);
        break;
      }
      case 'modificateur':
        etat.modificateurs.push({ code: e.code, valeur: e.valeur, jusqua: etat.temps + e.dureeJours * JOUR });
        break;
      case 'equipement': {
        const p = chercherEmplacement(etat, rng);
        if (p) creerIlot(etat, rng, p, 'equipement');
        break;
      }
      case 'orageCentennal':
        etat.meteo.evenement = creerEvenement('orageCentennal', rng, etat.temps + rng.entre(2, 8) * JOUR);
        break;
      case 'zoneInterdite':
        ajouterZoneInterdite(etat, rng);
        break;
    }
  }
}

/** Ajoute une zone protégée là où aucun réseau ni îlot n'existe encore. */
function ajouterZoneInterdite(etat: EtatJeu, rng: Aleatoire): void {
  const t = etat.terrain.def.taille;
  const rayon = t * 0.05;
  const troncons = Object.values(etat.troncons);
  for (let essai = 0; essai < 40; essai++) {
    const c = { x: rng.entre(rayon, t - rayon), y: rng.entre(rayon, t - rayon) };
    const libreNoeuds = Object.values(etat.noeuds).every((n) => distance(n.p, c) > rayon + 15);
    const libreIlots = Object.values(etat.ilots).every((i) => distance(i.p, c) > rayon + 30);
    const libreTroncons = troncons.every(
      (tr) => projeterSurSegment(c, etat.noeuds[tr.amont].p, etat.noeuds[tr.aval].p).distance > rayon + 5,
    );
    if (libreNoeuds && libreIlots && libreTroncons) {
      etat.terrain.zonesInterdites.push({ centre: c, rayon });
      return;
    }
  }
}

// ---------------------------------------------------------------------------
// Raccordements et îlots
// ---------------------------------------------------------------------------

function majRaccordements(etat: EtatJeu): void {
  for (const i of Object.values(etat.ilots)) {
    const eu = i.branchements.EU;
    const ep = i.branchements.EP;
    i.raccorde.EU = sortants(etat, eu).length > 0 && atteintExutoire(etat, eu);
    i.raccorde.EP = sortants(etat, ep).length > 0 && atteintExutoire(etat, ep);
    i.raccorde.AEP = alimenteParChateau(etat, i.branchements.AEP);
  }
}

function majRuissellement(etat: EtatJeu, dt: number): void {
  const tau = EQUILIBRAGE.ep.constanteTempsRuissellement;
  for (const i of Object.values(etat.ilots)) {
    const cible = debitRationnel(i.coefRuissellement, etat.meteo.intensite, i.surfaceHa);
    i.ruissellement = reservoirLineaire(i.ruissellement, cible, tau, dt);
  }
}

function majIlots(etat: EtatJeu, dt: number): void {
  const { pressionMinBar, pressionCritiqueBar } = EQUILIBRAGE.aep;
  const delai = EQUILIBRAGE.croissance.delaiRaccordement * multiplicateur(etat, 'delaiRaccordement');
  let logementsServis = 0;
  for (const i of Object.values(etat.ilots)) {
    const p = etat.noeuds[i.branchements.AEP].pression;
    if (i.raccorde.AEP && p < pressionCritiqueBar) i.raccorde.AEP = false;
    i.pressionOk = i.raccorde.AEP && p >= pressionMinBar;
    const raccordeTout = i.raccorde.EU && i.raccorde.EP && i.raccorde.AEP;
    if (raccordeTout && i.pressionOk) {
      i.attente = Math.max(0, i.attente - 2 * dt);
      logementsServis += i.logements;
      // PFAC : les nouveaux logements raccordés alimentent le budget.
      const nouveaux = Math.floor(i.logements) - i.logementsFactures;
      if (nouveaux > 0) {
        etat.budgetMl += nouveaux * EQUILIBRAGE.budget.pfacMlParLogement;
        i.logementsFactures += nouveaux;
      }
    } else {
      // Pression faible : la jauge se remplit deux fois moins vite.
      i.attente += raccordeTout ? dt * 0.5 : dt;
      if (i.attente > delai && etat.mode !== 'libre' && !etat.fin) {
        etat.fin = { cause: 'raccordement', noeudOuIlot: i.id };
      }
    }
  }
  etat.score.logementJours += (logementsServis * dt) / JOUR;
}

function controlerFin(etat: EtatJeu): void {
  if (etat.fin || etat.mode === 'libre') return;
  for (const n of Object.values(etat.noeuds)) {
    if (n.debordement > EQUILIBRAGE.gravitaire.dureeDebordementFatale) {
      etat.fin = { cause: 'debordement', noeudOuIlot: n.id };
      return;
    }
  }
}

/** Délai de raccordement restant (s de jeu) pour un îlot. */
export function delaiRestant(etat: EtatJeu, i: Ilot): number {
  return EQUILIBRAGE.croissance.delaiRaccordement * multiplicateur(etat, 'delaiRaccordement') - i.attente;
}

// ---------------------------------------------------------------------------
// Hydraulique gravitaire (EU / EP)
// ---------------------------------------------------------------------------

/** Coefficient de Strickler selon le réseau et le diamètre. */
export function strickler(t: Troncon): number {
  const K = EQUILIBRAGE.strickler;
  return t.dn <= 0.4 ? K.PVC : K.beton;
}

function hydrauliqueGravitaire(etat: EtatJeu, reseau: 'EU' | 'EP', dt: number): void {
  const heure = ((etat.temps % JOUR) / JOUR) * 24;
  const ordre = ordreAmontAval(etat, reseau);

  const sortant = new Map<number, Troncon>();
  const entrantsDe = new Map<number, Troncon[]>();
  for (const t of Object.values(etat.troncons)) {
    if (t.reseau !== reseau) continue;
    sortant.set(t.amont, t);
    const l = entrantsDe.get(t.aval) ?? [];
    l.push(t);
    entrantsDe.set(t.aval, l);
  }

  // Apports locaux des îlots raccordés, et surface active amont (pour les bassins).
  const apport = new Map<number, number>();
  const surface = new Map<number, number>();
  for (const i of Object.values(etat.ilots)) {
    if (!i.raccorde[reseau]) continue;
    const b = i.branchements[reseau];
    apport.set(b, reseau === 'EU' ? debitEU(i.logements, heure) : i.ruissellement);
    surface.set(b, i.surfaceHa);
  }

  for (const n of ordre) {
    let q = apport.get(n.id) ?? 0;
    let s = surface.get(n.id) ?? 0;
    for (const t of entrantsDe.get(n.id) ?? []) {
      q += t.debit;
      s += surface.get(t.amont) ?? 0;
    }
    surface.set(n.id, s);
    n.debitEntrant = q;
    let deborde = false;

    // Ouvrages de stockage.
    if (n.type === 'poste') {
      const o = EQUILIBRAGE.ouvrages.posteRelevage;
      n.stock += q * dt;
      q = Math.min(n.stock / dt, o.debitPompe);
      n.stock -= q * dt;
      if (n.stock > o.volumeBache) {
        n.stock = o.volumeBache;
        deborde = true;
      }
    } else if (n.type === 'bassin') {
      const V = EQUILIBRAGE.ouvrages.bassin.volume;
      const fuite = Math.max(0.005, EQUILIBRAGE.ep.debitFuiteParHa * s);
      n.stock += q * dt;
      q = Math.min(n.stock / dt, fuite);
      n.stock -= q * dt;
      if (n.stock > V) {
        q += (n.stock - V) / dt; // surverse
        n.stock = V;
      }
    }

    const t = sortant.get(n.id);
    if (t) deborde = ecoulerTroncon(etat, t, q, dt, reseau) || deborde;

    if (deborde) n.debordement += dt;
    else n.debordement = Math.max(0, n.debordement - dt * 0.5);
  }
}

/** Fait transiter le débit q dans le tronçon t. Renvoie vrai en cas de débordement. */
function ecoulerTroncon(etat: EtatJeu, t: Troncon, q: number, dt: number, reseau: 'EU' | 'EP'): boolean {
  const regles = EQUILIBRAGE.gravitaire;
  const S = sectionPleine(t.dn);

  if (t.refoulement) {
    // Conduite sous pression : tout le débit pompé passe.
    t.debit = q;
    t.capacite = EQUILIBRAGE.ouvrages.posteRelevage.debitPompe;
    t.hSurD = q > 0 ? 1 : 0;
    t.vitesse = q / S;
    t.stockCharge = 0;
    return false;
  }

  const K = strickler(t);
  const I = Math.max(t.pente, regles.pentePlancher);
  const qps = debitPleineSection(K, t.dn, I);
  const vps = vitessePleineSection(K, t.dn, I);
  const reduction = 1 - regles.perteCapaciteMaxEncrassement * t.encrassement;
  // Contre-pente : l'eau stagne, rien ne passe tant que la ligne d'eau ne déborde pas.
  const contrePente = t.pente < -1e-6;
  const capacite = contrePente ? 0 : RAPPORT_Q_MAX * qps * reduction;
  t.capacite = capacite;

  // Mise en charge : l'excédent s'accumule en amont.
  const disponible = q + t.stockCharge / dt;
  const debit = Math.min(disponible, capacite);
  t.stockCharge = (disponible - debit) * dt;

  let deborde = false;
  const volumeMax = regles.volumeRegard * Math.max(1, profondeurs(etat, t).amont) + 0.1 * S * t.longueur;
  if (t.stockCharge > volumeMax) {
    t.stockCharge = volumeMax;
    deborde = true;
  }

  t.debit = debit;
  const qpsReduit = qps * reduction;
  const r = remplissagePartiel(qpsReduit > 0 ? debit / qpsReduit : 0);
  t.hSurD = t.stockCharge > 1e-6 ? 1 : r.hSurD;
  t.vitesse = r.enCharge || t.stockCharge > 1e-6 ? debit / S : r.rapportVitesse * vps;

  // Encrassement des EU : dépôts si la vitesse est trop faible, chasse si elle est forte.
  if (reseau === 'EU' && debit > 0) {
    const vMin = regles.EU.vitesseAutocurage;
    const taux = (regles.encrassementParJour * dt) / JOUR;
    if (t.vitesse < vMin) t.encrassement = Math.min(1, t.encrassement + taux * (1 - t.vitesse / vMin));
    else if (t.vitesse > 2 * vMin) t.encrassement = Math.max(0, t.encrassement - taux * 0.5);
  }
  return deborde;
}

// ---------------------------------------------------------------------------
// Hydraulique AEP
// ---------------------------------------------------------------------------

function hydrauliqueAEP(etat: EtatJeu): void {
  const heure = ((etat.temps % JOUR) / JOUR) * 24;
  const facteur = multiplicateur(etat, 'demandeAEP');
  const ordre = ordreAmontAval(etat, 'AEP');

  const sortantsDe = new Map<number, Troncon[]>();
  for (const t of Object.values(etat.troncons)) {
    if (t.reseau !== 'AEP') continue;
    const l = sortantsDe.get(t.amont) ?? [];
    l.push(t);
    sortantsDe.set(t.amont, l);
  }

  // Demandes locales des îlots alimentés.
  const demande = new Map<number, number>();
  for (const i of Object.values(etat.ilots)) {
    if (i.raccorde.AEP) demande.set(i.branchements.AEP, demandeAEP(i.logements, heure, facteur));
  }

  // Remontée des débits de l'aval vers l'amont.
  const sousArbre = new Map<number, number>();
  for (let k = ordre.length - 1; k >= 0; k--) {
    const n = ordre[k];
    let q = demande.get(n.id) ?? 0;
    for (const t of sortantsDe.get(n.id) ?? []) {
      t.debit = sousArbre.get(t.aval) ?? 0;
      q += t.debit;
    }
    sousArbre.set(n.id, q);
    n.debitEntrant = q;
  }

  // Descente des charges depuis le château d'eau (les nœuds non alimentés restent à 0 bar).
  const k = EQUILIBRAGE.rugosite;
  const gain = EQUILIBRAGE.ouvrages.surpresseur.gainCharge;
  const alimente = new Set<number>();
  for (const n of ordre) {
    if (n.type === 'chateau') {
      n.charge = n.zTN + etat.terrain.def.hauteurChateau;
      alimente.add(n.id);
    } else if (!alimente.has(n.id)) {
      n.charge = n.zTN;
    }
    n.pression = Math.max(0, pressionBar(n.charge, n.zTN));
    const depart = n.charge + (n.type === 'surpresseur' && alimente.has(n.id) ? gain : 0);
    for (const t of sortantsDe.get(n.id) ?? []) {
      const rug = t.dn <= 0.16 ? k.PEHD : k.fonte;
      t.perteCharge = perteCharge(t.debit, t.dn, t.longueur, rug);
      t.vitesse = t.debit / sectionPleine(t.dn);
      t.hSurD = t.debit > 0 ? 1 : 0;
      t.capacite = t.debit;
      if (alimente.has(n.id)) {
        etat.noeuds[t.aval].charge = depart - t.perteCharge;
        alimente.add(t.aval);
      }
    }
  }
}
