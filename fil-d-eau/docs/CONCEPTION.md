# Fil d'eau — Document de conception (étape 1)

> Puzzle de stratégie en temps réel sur les réseaux d'un lotissement.
> Mobile iOS / Android, achat unique 3,99 €, 100 % hors ligne.
> Version du document : 0.1 — décembre 2026.

---

## 1. Pitch

Un lotissement grandit sur un terrain vu de dessus, avec ses courbes de niveau.
Chaque nouvel îlot doit être raccordé à trois réseaux : **eaux usées (EU)**, **eaux
pluviales (EP)** et **eau potable (AEP)**. L'eau suit les vraies lois de
l'hydraulique : la gravité pour les EU et les EP, la pression pour l'AEP. Le
joueur trace les canalisations au doigt et doit anticiper la croissance, les orages
et les décisions du conseil municipal.

**La signature du jeu, c'est le profil en long.** Un appui long sur un tronçon ouvre
sa coupe verticale : terrain naturel, fil d'eau, pente, profondeur et remplissage
animé. Un professionnel y reconnaît son métier. Un débutant y comprend en
un coup d'œil pourquoi l'eau ne s'écoule pas.

**Public visé :**
- les joueurs de puzzles stratégiques calmes, qui n'ont aucune connaissance en VRD ;
- les professionnels (conducteurs de travaux, BE VRD, techniciens de collectivité),
  qui doivent trouver le jeu crédible.

**Format choisi :** une grande partie évolutive qui se joue sur plusieurs jours,
avec sauvegarde automatique, et un défi quotidien court à côté.

---

## 2. Boucle de jeu

```
         ┌──────────── Temps réel (pause / ×1 / ×2 / ×4) ────────────┐
         │                                                              │
  Un îlot apparaît ─► Le joueur trace EU / EP / AEP ─► L'eau circule (particules)
         ▲                                                    │
         │                                         Saturation ? Pression ?
         │                                                    ▼
  Conseil municipal ◄── Fin de phase (2 semaines) ◄── Budget hebdo (mètres)
  (1 contrainte + 2 subventions au choix)
```

1. **Observer** : les îlots apparaissent et le terrain dicte où l'eau peut couler.
2. **Tracer** : le joueur glisse le doigt depuis un îlot vers le réseau existant ou un
   exutoire. Le tracé se dessine avec élasticité. Les regards se posent tout seuls.
3. **Surveiller** : les particules montrent les débits. Elles ralentissent,
   s'accumulent et virent à l'orange avant qu'un problème n'arrive.
4. **Corriger** : augmenter un DN, ajouter un poste de relevage, un bassin, un surpresseur.
5. **Décider** : à chaque fin de phase, le conseil municipal impose une contrainte et
   propose deux subventions, chacune avec une contrepartie.

---

## 3. Le monde

### 3.1 Terrain
- Carte de 600 m × 600 m en coordonnées réelles (mètres). Zoom et déplacement à deux doigts.
- Le relief est un champ d'altitude généré à partir d'une **graine**, avec les
  paramètres du type de site. Les courbes de niveau sont tracées tous les 1 m
  (maîtresses tous les 5 m).
- Le terrain contient des **zones interdites** (zone humide, bâti existant, bois
  classé) et des **zones coûteuses** (voirie existante, rocher, nappe haute).

### 3.2 Îlots
**Simplification assumée :** une forme géométrique représente un îlot de plusieurs
logements, et non une seule maison. Avec de vraies maisons isolées, les débits EU
seraient si faibles qu'un DN 200 suffirait toujours, et il n'y aurait plus de jeu.

| Type | Forme | Logements | Apparition |
|---|---|---|---|
| Pavillons | Carré | 4 à 10 | Dès le début |
| Maisons groupées | Rectangle | 10 à 20 | Semaine 2 |
| Petit collectif | Triangle | 20 à 40 | Semaine 4 |
| Équipement (école, EHPAD) | Cercle | 60 à 200 EH | Imposé par le conseil |
| Zone d'activité | Hexagone | 50 à 150 EH, forte imperméabilisation | Semaine 8 |

Un îlot se **densifie** avec le temps : son nombre de logements augmente lentement
jusqu'à son maximum. Un réseau qui suffisait la semaine 3 peut donc saturer
la semaine 10.

### 3.3 Ouvrages fixes
- **STEP** (station d'épuration) : exutoire EU, en point bas, au bord de la carte.
- **Exutoire EP** : cours d'eau ou fossé. Il y en a un ou plusieurs selon le terrain.
- **Château d'eau / réservoir** : source AEP, sur un point haut, avec la cote de son plan d'eau.

---

## 4. Règles hydrauliques (version « quasi-métier »)

Toutes les valeurs ci-dessous sont dans `src/config/equilibrage.ts` et peuvent être
modifiées sans toucher au code.

### 4.1 Calage altimétrique automatique (EU / EP)
Le joueur ne saisit pas de cotes. Le jeu cale le réseau comme le ferait un
projeteur, de l'amont vers l'aval :

```
Fil d'eau aval candidat = min( TN_aval − couverture_min − DN ,
                               fil_d'eau_amont − i_min × L )
Si TN_aval − fil_d'eau_aval > profondeur_max :
    fil_d'eau_aval = TN_aval − profondeur_max    (on ne peut pas creuser plus)
    → la pente réelle devient < i_min, voire négative (contre-pente)
Pente réelle  I = (fil_d'eau_amont − fil_d'eau_aval) / L
```

- Un regard qui reçoit plusieurs tronçons prend le fil d'eau le plus bas (chute
  dans le regard).
- Sur terrain plat, le réseau s'enfonce jusqu'à la profondeur maximale, puis perd
  sa pente. C'est le cœur du puzzle : **il faut un poste de relevage**, qui remonte
  le fil d'eau à la couverture minimale.

| Paramètre | EU | EP |
|---|---|---|
| Pente minimale `i_min` | 0,5 % | 0,3 % |
| Couverture minimale | 1,00 m | 0,80 m |
| Profondeur max du fil d'eau | 4,50 m (2,50 m en nappe haute) | 4,00 m |
| Vitesse d'autocurage min | 0,30 m/s au débit moyen | 0,30 m/s |
| Vitesse max (abrasion) | 4 m/s | 4 m/s |
| Espacement max des regards | 80 m | 80 m |

### 4.2 Capacité des tuyaux — Manning-Strickler
Débit à pleine section :

```
Q_ps = K × S × Rh^(2/3) × √I        S = π D² / 4,  Rh = D / 4
```

`K` est le coefficient de Strickler du matériau : PVC 90, PEHD 95, béton 70,
fonte 80. Pour une section partiellement remplie, on calcule la hauteur
d'eau h/D et la vitesse réelle avec la géométrie exacte du cercle (angle mouillé),
tabulée une fois pour toutes au démarrage. Le profil en long affiche directement
ces valeurs.

**Taux de remplissage** = Q / Q_ps (en débit) ; h/D est affiché en hauteur.

### 4.3 Débits eaux usées
```
Débit moyen      Qm = logements × 2,5 hab × 150 L/hab/j / 86 400
Coef. de pointe  Cp = min(4 ; 1,5 + 2,5 / √Qm[L/s])      (formule classique)
Débit instantané Q(t) = Qm × [0,3 + (Cp − 0,3) × g(t)]
```
`g(t)` est une courbe journalière à deux pointes (7 h 30 et 20 h). Le réseau
« respire » au rythme de la journée et on voit les pointes arriver.
*Simplification signalée :* les eaux claires parasites ne sont pas modélisées
dans la version 1.

### 4.4 Débits eaux pluviales — méthode rationnelle
```
Q = C × i × A / 360         (Q en m³/s, i en mm/h, A en ha)
```
- `C` : coefficient de ruissellement de l'îlot (pavillons 0,45, collectif 0,65,
  ZA 0,85, plus la voirie).
- `i` : intensité de la pluie en cours. Elle vient de la météo du jeu.
- **Temps de réponse :** chaque îlot ruisselle à travers un réservoir linéaire
  (constante de temps de 10 à 20 min de jeu). Les pointes s'étalent et un grand
  bassin versant réagit plus lentement. *Simplification signalée :* on n'utilise
  ni Caquot ni de vraies courbes IDF Montana. Les orages sont des hyétogrammes
  simples (montée, pic, décrue) et l'intensité du pic dépend d'une période de
  retour tirée au sort.

| Événement | Intensité au pic | Durée | Probabilité / jour (base) |
|---|---|---|---|
| Pluie faible | 5 – 10 mm/h | 2 – 6 h | 25 % |
| Averse | 20 – 40 mm/h | 30 – 90 min | 8 % |
| Orage décennal | 60 – 90 mm/h | 20 – 60 min | 2 % (augmente avec les semaines) |
| Orage centennal | 100 – 140 mm/h | 15 – 40 min | Rare, annoncé par le conseil |

Un orage est **annoncé 1 h de jeu à l'avance** : ciel qui s'assombrit, bandeau
« Vigilance orange ». Le joueur a le temps d'agir.

### 4.5 Eau potable — Darcy-Weisbach + Colebrook-White
Le réseau AEP est **ramifié** (arborescent) dans la version 1. Le maillage est
prévu pour une mise à jour.

```
Demande      q = logements × 2,5 × 150 L/j × coef. de pointe (jour × heure ≈ 3)
Perte de charge  ΔH = λ × (L / D) × V² / (2g)
Colebrook     1/√λ = −2 log10( k/(3,7 D) + 2,51 / (Re √λ) )
              résolu par itérations depuis l'approximation de Swamee-Jain
Pression      P[bar] = (Z_plan d'eau − Z_terrain − ΣΔH) / 10,2
```
- Rugosité `k` : PEHD 0,01 mm, fonte 0,1 mm.
- **Pression minimale au branchement : 2 bars.** En dessous, l'îlot est « mal
  desservi » : son jauge de raccordement se vide lentement. En dessous de 1 bar,
  il est considéré comme non raccordé.
- **Surpresseur** : ouvrage qui ajoute 20 à 40 m de charge en aval.
- **Défense incendie** (contrainte du conseil, phase 3 et suivantes) : un poteau
  incendie doit délivrer 60 m³/h sous 1 bar à moins de 200 m de chaque îlot, sur
  une conduite de DN 100 minimum. C'est un détail que tout professionnel
  reconnaîtra.

### 4.6 Saturation, encrassement, débordement
Le calcul s'exécute à chaque pas de simulation, de l'amont vers l'aval.

- **Mise en charge :** si Q > capacité, l'excédent est stocké dans le volume du
  tuyau et des regards en amont (« la ligne d'eau monte »). Il se vide quand le
  débit redescend.
- **Débordement :** si ce volume stocké dépasse le volume disponible, l'eau sort
  sur la chaussée. Une jauge de débordement se remplit sur le regard. **La partie
  se termine si un débordement dure plus de 3 h de jeu** (valeur configurable). Le
  joueur a donc le temps de réagir, mais pas de laisser traîner.
- **Encrassement (EU) :** si la vitesse au débit moyen est inférieure à 0,3 m/s, des
  dépôts s'accumulent jour après jour et réduisent la capacité (jusqu'à −70 %). Une
  pente insuffisante produit ainsi un **engorgement progressif**. Un curage
  (action payante en mètres de budget) remet le tronçon à neuf.
- **Vitesse excessive (> 4 m/s) :** usure accélérée. Le tronçon perd de sa
  capacité avec le temps, sauf si l'on pose des regards à chute. Ce cas
  concerne les terrains de coteau.

### 4.7 Croisements
- Deux tronçons de réseaux différents peuvent se croiser. Le jeu calcule la cote
  de chacun au point de croisement.
- **L'AEP doit passer au-dessus des EU** avec au moins 0,20 m de distance verticale.
  Sinon, une **pénalité** s'applique (coût en mètres et point de conformité perdu)
  et une icône d'alerte s'affiche.
- EU / EP : il faut 0,10 m de distance verticale, sinon c'est un conflit (pénalité).
- Deux tronçons du même réseau ne peuvent pas se croiser sans regard de jonction.

### 4.8 Regards, postes, bassins
- **Regard** : posé automatiquement à chaque changement de direction, à chaque
  jonction et tous les 80 m maximum. Chaque regard coûte l'équivalent de 6 m
  de budget.
- **Poste de relevage** : il reçoit les effluents dans une bâche (volume fixe) et les
  refoule par une conduite sous pression jusqu'à un regard plus haut, où le calage
  gravitaire reprend à la couverture minimale. Pompe de 5 à 40 L/s selon le
  niveau. **Entretien : il retire chaque semaine des mètres du budget.** Si la bâche
  déborde, c'est un débordement.
- **Bassin de rétention (EP)** : volume de 200 à 2 000 m³, débit de fuite régulé
  (3 L/s/ha raccordé par défaut). Quand il est plein, sa surverse envoie tout le
  débit à l'aval.

### 4.9 Diamètres
| Réseau | DN disponibles | Au départ |
|---|---|---|
| EU | 200, 250, 300, 400, 500 | 200, 250 |
| EP | 300, 400, 500, 600, 800, 1000 | 300, 400 |
| AEP (PEHD / fonte) | 63, 90, 110, 160, 200, 250 | 63, 90, 110 |

Augmenter le DN d'un tronçon existant coûte 1,5 × sa longueur (dépose et repose).
Les DN supérieurs se débloquent via le conseil municipal.

---

## 5. Budget et progression

### 5.1 Ressources
- **Mètres linéaires (ml)** : crédités chaque lundi de jeu. Ils servent à poser des
  tuyaux. Les regards, les curages et les augmentations de DN coûtent aussi des ml.
- **Ouvrages** : postes de relevage, bassins, surpresseurs, poteaux incendie. On les
  obtient uniquement par le conseil municipal ou par une récompense de phase.
- **Entretien** : chaque poste de relevage (−40 ml/semaine) et chaque surpresseur
  (−25 ml/semaine) réduit le crédit hebdomadaire.

### 5.2 Temps
- 1 jour de jeu = 60 secondes réelles à vitesse ×1.
- 1 semaine = 7 jours. 1 phase = 2 semaines.
- Une partie normale vise **20 à 40 phases**, soit plusieurs heures réparties sur
  plusieurs jours. La sauvegarde est automatique à chaque fin de journée de jeu et
  à chaque sortie de l'application.

### 5.3 Croissance
- Le terrain est découpé en **tranches** (permis d'aménager) qui s'ouvrent les unes
  après les autres. Le joueur voit la prochaine tranche en pointillés, ce qui lui
  permet d'anticiper.
- Le rythme d'apparition des îlots suit une courbe configurable : lent pendant
  2 semaines, puis accélération en S, puis plateau qui monte par paliers à chaque
  ouverture de tranche.
- **Délai de raccordement :** un nouvel îlot doit être raccordé aux 3 réseaux en
  moins de **3 jours de jeu**. Un anneau autour de l'îlot se remplit pour le
  signaler. Au-delà, la partie est perdue (« les habitants ne peuvent pas
  emménager »).

### 5.4 Le conseil municipal (remplace le « 1 parmi 3 »)
Toutes les 2 semaines, une séance du conseil s'ouvre en surimpression légère, sans
masquer le plan :

1. **Une délibération imposée** (contrainte), tirée selon la phase et le terrain.
   Exemples :
   - « Zone humide classée » : une zone devient interdite au passage ;
   - « Réfection de la RD » : traverser la route coûte ×3 pendant 2 semaines ;
   - « Construction d'une école » : un équipement de 150 EH apparaît ;
   - « Schéma de défense incendie » : poteaux incendie obligatoires ;
   - « Arrêté sécheresse » : la demande AEP augmente de 20 % ;
   - « Vigilance orage » : un orage centennal est annoncé dans la phase.
2. **Deux subventions au choix**, chacune avec sa contrepartie. Exemples :
   - Agence de l'eau : bassin de 1 000 m³ offert, mais le débit de fuite est imposé à 1 L/s/ha ;
   - Département : DN 400 EU débloqué, mais −15 % de ml pendant 2 semaines ;
   - Syndicat d'eau : surpresseur offert, entretien ×2 ;
   - État (DETR) : +300 ml immédiats, mais le prochain délai de raccordement passe à 2 jours.

Ce système reste spécifique à l'aménagement : il impose des compromis réels.
Il est éloigné du choix générique d'améliorations de Mini Metro.

### 5.5 Score
- Points principaux : **logements raccordés × jours de service**.
- Bonus de conformité : aucun croisement non conforme, aucune pente sous le minimum.
- Bonus d'efficience : peu de ml par logement.
- Fin de partie : écran de synthèse et **plan de récolement** final (style plan de
  géomètre, cartouche avec le nom du terrain, la date, la graine et le score), à
  partager en image.

---

## 6. Modes

| Mode | Description |
|---|---|
| **Grande partie** | Un terrain choisi parmi les débloqués, une partie longue avec sauvegarde. |
| **Défi du jour** | Graine = date (AAAAMMJJ). Même terrain et mêmes événements pour tous, 4 semaines de jeu (≈ 15 min). Score comparé à ses propres records. *Pas de classement mondial, car le jeu est hors ligne et ne collecte aucune donnée ; on partage son plan en image.* |
| **Mode libre** | Aucun échec possible, budget illimité. Pour construire tranquillement (priorité basse). |
| **Tutoriel** | Joué sur un petit terrain, en 6 courtes situations. Il s'efface dès que la règle est appliquée correctement. |

### Tutoriel (6 situations)
1. Raccorder un îlot à la STEP en descendant la pente : on voit les particules couler.
2. Tracer contre la pente : le tronçon s'engorge et le profil en long explique pourquoi.
3. Poser un poste de relevage.
4. Raccorder l'AEP depuis le château d'eau, voir la pression baisser au bout.
5. Croiser AEP et EU : on voit l'AEP passer au-dessus.
6. Encaisser un orage avec un bassin de rétention.

---

## 7. Les 10 terrains

| # | Terrain | Inspiration | Difficulté propre |
|---|---|---|---|
| 1 | **Plaine de Luçon** | Plaine littorale vendéenne | Très plat, nappe haute (profondeur max 2,50 m) : postes de relevage indispensables |
| 2 | **Coteau de Cognac** | Coteau calcaire charentais | Fortes pentes, vitesses excessives, rocher |
| 3 | **Val de Loire** | Vallée alluviale | Fond inondable interdit, exutoire unique en bas |
| 4 | **Bourg de Mortagne** | Centre bourg ancien | Bâti existant, voirie étroite, croisements nombreux |
| 5 | **Marais de Coulon** | Zone de marais | Plat, zones humides classées, exutoire lointain |
| 6 | **Plateau de Beauce** | Plateau agricole | Plat et sec, château d'eau éloigné (pression) |
| 7 | **Piémont de Lourdes** | Piémont pyrénéen | Orages violents et fréquents |
| 8 | **Bocage de Vire** | Bocage normand | Vallonné doux, pluies fréquentes, haies à préserver |
| 9 | **Col de Saverne** | Ligne de partage des eaux | Deux bassins versants, deux exutoires, choix stratégique |
| 10 | **Presqu'île de Crozon** | Littoral breton granitique | Tranchée en rocher (coût ×2), littoral protégé |

Les noms de lieux sont des inspirations libres : aucune donnée géographique réelle
n'est utilisée. Le relief est généré à partir d'une graine et de paramètres.
Les terrains se débloquent l'un après l'autre en atteignant un palier de logements
raccordés sur le terrain précédent.

---

## 8. Maquettes d'écran (description)

### 8.1 Écran de jeu (portrait)
```
┌────────────────────────────────┐
│ S3 · J4 · 14:20   ▮▮ ▶ ▶▶      │  ← barre fine, semi-transparente
│ 420 ml   ⚙1  ◫0  ▲0            │  ← budget, ouvrages en stock
│                                │
│     ~~~ courbes de niveau ~~~  │
│   ■ îlot   ──EU (brun)──       │
│        ●regard  ══EP (vert)══  │
│   ▲ château d'eau  ─AEP (bleu)─│
│                                │
│                     ◉ STEP     │
│                                │
│ ┌──┐┌──┐┌──┐   DN 200 ▾  ⊕ ⚙ ◫ │  ← plateau d'outils rétractable
│ │EU││EP││AEP│                   │
└────────────────────────────────┘
```
- La barre du haut et le plateau du bas occupent moins de 12 % de la hauteur
  et se rétractent automatiquement pendant le tracé.
- Les alertes s'affichent sur le plan (anneau, pulsation), pas dans des
  fenêtres.

### 8.2 Profil en long (appui long sur un tronçon)
Panneau inférieur sur 35 % de la hauteur, le plan reste visible au-dessus et
le tronçon concerné est surligné.
```
TN ‾‾‾‾‾‾‾\_____/‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾‾   (terrain naturel, trait fin)
   R1      R2        R3        R4    (regards : traits verticaux)
   ══════════════════════════════   (tuyau, épaisseur ∝ DN)
   ▒▒▒▒▒▒▒▒▒▒▒▒░░░░                 (remplissage animé, couleur du réseau)
I = 0,42 % ⚠   Prof. 1,20 → 3,80 m   DN 200   h/D 64 %   V 0,41 m/s
```
Le glisser horizontal parcourt le tronçon. Un toucher sur un regard affiche ses
cotes (TN, fil d'eau, profondeur).

### 8.3 Conseil municipal
Carte en bas d'écran avec le blason stylisé de la commune. La délibération est en
haut, les deux subventions sont en dessous, côte à côte. Pause automatique.

### 8.4 Fin de partie
Le plan dézoome lentement sur tout le réseau, puis le cartouche apparaît avec
le score, les logements raccordés, les ml posés et la conformité. Boutons :
**Partager le plan**, **Rejouer**, **Menu**.

### 8.5 Menu principal
Fond de plan animé (un réseau qui se trace tout seul), titre « Fil d'eau » en
typographie technique, entrées : Grande partie · Défi du jour · Mode libre ·
Terrains · Réglages (son, vibrations, mode nuit, daltonisme, langue).

---

## 9. Direction artistique (rappel)
- Papier crème `#F4EFE3`, courbes de niveau `#C9BFA8` (maîtresses plus foncées).
- EU brun-rouge `#9C3D2E`, EP vert `#3E7D4F`, AEP bleu `#2D5F9A`, en traits épais
  à extrémités arrondies.
- Mode nuit : fond `#14202B`, traits clairs, courbes à peine visibles.
- Option daltonisme : motifs de trait (EU plein, EP tirets, AEP double trait).
- Typographie : une police technique libre (par exemple IBM Plex Mono ou
  Space Grotesk, licence SIL OFL).

## 10. Son (rappel)
- Musique générative de nappes douces. Le nombre de couches suit la « tension »
  (taux de remplissage max, pression min, temps restant des jauges).
- Sons courts : pose de tuyau, regard, raccordement, alerte douce, orage.
- Sources libres de droits commerciaux uniquement, consignées dans `CREDITS.md`.

---

## 11. Architecture technique

```
fil-d-eau/
  src/
    config/        ← équilibrage, terrains (données, sans logique)
    sim/           ← simulation PURE : aucun import React / Skia
      rng.ts           tirage aléatoire à graine (mulberry32)
      terrain.ts       génération du relief, altitude en tout point
      hydraulique.ts   formules (Strickler, Colebrook, rationnelle, Cp…)
      calage.ts        calage altimétrique automatique des réseaux gravitaires
      reseau.ts        graphe : nœuds, tronçons, ajout/suppression, regards auto
      croisements.ts   détection et contrôle des croisements
      meteo.ts         orages
      croissance.ts    apparition et densification des îlots
      simulation.ts    état global + tick fixe
    rendu/         ← Skia (étape 3)
    ui/            ← écrans React Native (étape 3)
  scripts/
    simuler.ts     ← parties sans affichage (équilibrage, étape 6)
  __tests__/       ← tests Jest
```

- **Tick fixe** de 100 ms réelles. Le rendu interpole entre deux ticks, ce qui
  rend la simulation identique quelle que soit la fréquence de l'écran.
- **Déterminisme** : même graine et mêmes actions donnent la même partie. C'est
  indispensable pour le défi du jour et pour les tests.
- **Mode debug** : il affiche sur chaque tronçon le débit, la pente, le remplissage
  et la pression.

---

## 12. Risques de ressemblance avec des jeux existants
| Élément | Risque | Décision |
|---|---|---|
| Choix d'1 amélioration parmi 3 | Élevé (Mini Metro) | Remplacé par le conseil municipal |
| Tracer des lignes entre des formes | Moyen | Les formes sont des îlots sur un vrai relief, le tracé est contraint par l'altimétrie ; pas de lignes colorées en boucle |
| Style minimaliste en traits épais | Moyen | Identité de **plan de géomètre** : papier, courbes de niveau, cartouche, cotes, symboles VRD normalisés |
| Fin de partie par saturation | Faible (mécanique générique) | Conservé, avec jauge visible et temps de réaction |

---

## 13. Ce qui manque pour atteindre une qualité premium (honnêtement)
1. **Tests sur un vrai téléphone ancien** : le budget de 60 i/s avec des centaines
   de particules doit être vérifié tôt (étape 3).
2. **Relecture métier** : toi, et idéalement un collègue de BE, sur les valeurs
   du tableau 4.1 et la logique du profil en long.
3. **Musique générative** : la faire soi-même est faisable, mais la qualité
   « apaisante » demande du temps de réglage. Un sound designer pour 300 à 800 €
   ferait gagner beaucoup.
4. **Typographie et icône** : à soigner. Une icône réalisée par un graphiste
   coûte 150 à 400 €.
5. **Équilibrage** : la longue durée de partie impose une courbe de difficulté
   fine, ajustable seulement avec le script de simulation et de vraies
   parties jouées.
6. **Maillage AEP** : absent de la version 1, alors que les pros le remarqueront.
   Prévu en mise à jour.
