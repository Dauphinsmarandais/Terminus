# Fil d'eau

Puzzle de stratégie sur les réseaux d'un lotissement (EU, EP, AEP).
Expo (React Native) + TypeScript.

## Où en est-on ?

| Étape | État |
|---|---|
| 1. Document de conception | ✅ `docs/CONCEPTION.md` |
| 2. Simulation hydraulique et tests | ✅ `src/sim/` (47 tests) |
| 3. Prototype jouable | ✅ version web + code Expo (`App.tsx`, `src/ui/`, `src/rendu/`) |
| 4 à 8 | — |

## Organisation du code

```
src/config/   valeurs d'équilibrage, terrains, îlots, conseil municipal (modifiables sans code)
src/sim/      simulation pure (aucun affichage) : relief, hydraulique, réseau, météo, croissance
src/sim/bot/  joueur automatique pour l'équilibrage
scripts/      script de simulation de parties en masse
docs/         document de conception
```

## Commandes utiles

```bash
npm install            # installer les dépendances (une seule fois)
npm test               # lancer tous les tests
npm run typecheck      # vérifier les types TypeScript
npm run simuler        # simuler 20 parties par terrain (équilibrage)
npm run simuler -- 100 120   # 100 parties par terrain, 120 jours max
npm run web:exporter   # construire la version web dans dist/
```

## Comment jouer (prototype)

- **Un doigt** : tracer une canalisation depuis un îlot (pastilles colorées) vers le réseau existant.
- **Deux doigts** : déplacer et zoomer le plan.
- **Toucher un tuyau** : le sélectionner (DN +, curage, profil).
- **Appui long sur un tuyau** : profil en long.
- Boutons **Poste / Bassin / Surp.** puis toucher un regard pour poser l'ouvrage.
