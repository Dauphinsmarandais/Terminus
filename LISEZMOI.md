# Terminus : mise en ligne

Terminus est une appli web qu'on installe sur l'écran d'accueil de l'iPhone. Elle a deux modes :

- **Un seul téléphone** : marche tout de suite, même sans internet.
- **Un téléphone chacun** : l'hôte crée une partie avec un code à 4 lettres, les autres la rejoignent. Il faut un projet Firebase (gratuit).

Tout est gratuit. Compte 15 à 20 minutes la première fois.

---

## Étape 1 : créer la base Firebase (synchronisation des téléphones)

1. Va sur **console.firebase.google.com** et connecte-toi avec un compte Google.
2. **Créer un projet** → nom : `terminus` → désactive Google Analytics → Créer.
3. Menu de gauche **Créer › Authentication** → **Commencer** → onglet **Mode de connexion** → **Anonyme** → Activer → Enregistrer.
4. Menu de gauche **Créer › Realtime Database** → **Créer une base de données** → emplacement **Belgique (europe-west1)** → **Démarrer en mode verrouillé** → Activer.
5. Dans la base, onglet **Règles** : efface tout, colle le contenu du fichier `database.rules.json`, puis **Publier**.
6. Roue dentée en haut à gauche → **Paramètres du projet** → en bas, **Vos applications** → icône **Web `</>`** → nom : `terminus` (ne coche pas Hosting) → Enregistrer.
7. Firebase affiche un bloc `firebaseConfig`. Recopie les valeurs dans `firebase-config.js` (apiKey, authDomain, databaseURL, projectId, appId).
   Si `databaseURL` n'apparaît pas, prends l'adresse affichée en haut de la page Realtime Database (elle se termine par `firebasedatabase.app`).

Ces valeurs ne sont pas secrètes : elles disent juste à l'appli quel projet utiliser. Ce sont les règles de l'étape 5 qui protègent les parties.

## Étape 2 : mettre l'appli en ligne avec GitHub Pages

1. Crée un compte gratuit sur **github.com**.
2. **New repository** → nom : `terminus` → **Public** → Create repository.
3. Clique sur **uploading an existing file**, glisse **tous les fichiers** de ce dossier, puis **Commit changes**.
4. **Settings › Pages** → Source : **Deploy from a branch** → Branch : **main** / **(root)** → Save.
5. Au bout d'une minute environ, l'appli est en ligne sur `https://TON-PSEUDO.github.io/terminus/`.
6. Retourne dans Firebase → **Authentication › Paramètres › Domaines autorisés** → **Ajouter un domaine** → `TON-PSEUDO.github.io`.

## Étape 3 : installer sur les iPhone

1. Ouvre le lien dans **Safari** (pas dans Chrome ni dans Instagram).
2. Bouton **Partager** → **Sur l'écran d'accueil** → Ajouter.
3. L'icône du bus apparaît, et l'appli s'ouvre en plein écran comme une vraie appli.

## Jouer à plusieurs

- **L'hôte** met son prénom, puis **Créer une partie**. Un code à 4 lettres s'affiche, et le bouton **Copier le lien** permet de l'envoyer sur le groupe.
- **Les autres** mettent leur prénom et le code, puis **Rejoindre**. Avec le lien, le code est déjà rempli.
- L'hôte règle les niveaux et choisit le chauffeur. Seul le chauffeur choisit la ligne et peut passer une carte.
- Tout le monde voit la même carte en direct. Chacun peut cocher les prénoms, composter, tourner la roue, répondre au Bus…
- Le Duel et le Composteur se jouent sur le téléphone de l'hôte, parce qu'il faut tous toucher le même écran.
- Si un téléphone se verrouille ou que l'appli se ferme, il suffit de la rouvrir : la partie reprend toute seule.
- **Terminer la partie** (sur l'écran Départ de l'hôte) ferme la partie.

## Modifier l'appli plus tard

Change le fichier sur GitHub (ouvre-le, crayon ✎, Commit). La mise en ligne se refait toute seule en une minute. Sur les téléphones, ferme et rouvre l'appli deux fois pour récupérer la nouvelle version.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | L'appli complète (jeux, cartes, multijoueur) |
| `firebase-config.js` | Les identifiants de ton projet Firebase, à remplir |
| `database.rules.json` | Les règles de sécurité à coller dans Firebase |
| `manifest.webmanifest`, `sw.js`, icônes | L'installation sur l'écran d'accueil et le mode hors ligne |
| `morphdom.min.js` | Une petite bibliothèque libre (licence MIT) qui rend l'affichage fluide chez les invités |
