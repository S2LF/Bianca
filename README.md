# Bianca

Un carnet d'idées musicales pour le bureau : **je joue, je garde, je retrouve, j'envoie dans FL Studio.**

Pensé pour l'Arturia MiniLab 3, mais jouable à la souris, au clavier du PC ou avec un autre clavier MIDI.

## Démarrer

Il faut [Node.js](https://nodejs.org) 22.12 ou plus.

```
npm install
npm run dev
```

Ferme FL Studio et Analog Lab avant : sous Windows, un seul logiciel à la fois peut parfois utiliser le clavier.

## Ce que fait l'app

- Piano avec les notes en français et en anglais, 10 gammes, accords de la gamme et reconnaissance d'accords
- Batterie sur 16 pas, avec des grilles de départ, et métronome synchronisé
- Capture permanente de ce que tu joues, puis bibliothèque d'idées (recherche, ambiance, favoris)
- Mise en boucle de plusieurs idées ensemble, batterie et accords par exemple, calées sur la même mesure
- Export `.mid`, à glisser dans FL Studio, seul ou à plusieurs pistes

À venir : Projets, Mastering, Apprendre.

## MiniLab 3

| Contrôle | Action |
|---|---|
| Pads 1 à 6 | Batterie |
| Pad 7 | Lancer ou arrêter la boucle |
| Pad 8 | Garder l'idée |
| Potard 1 | Tempo |
| Faders 1, 2 et 3 | Volume du piano, de la batterie, du métronome |

La bande de pitch est coupée par défaut (menu Son pour l'activer).

La carte des contrôles est dans `src/renderer/src/minilab.ts`.

## Lien avec FL Studio

« Remplir le pattern FL » coche les pas d'une batterie dans le pattern en cours, sur les canaux reconnus à leur nom. Il n'écrit jamais sur une batterie existante. « Envoyer au Piano roll » prépare les accords et mélodies : FL ouvre le Piano roll du canal choisi, et Ctrl+Alt+Y pose les notes. Le bouton « Relier FL Studio » guide la mise en place : un petit script dans les réglages de FL, et un port virtuel [loopMIDI](https://www.tobias-erichsen.de/software/loopmidi.html) nommé `Bianca`.

## Où sont mes idées ?

Dans `%APPDATA%\carnet-musical\ideas.json`, avec la version précédente dans `ideas.bak.json`. Elles ne sont pas dans ce dossier, donc jamais envoyées sur GitHub.

## Le code

- `src/main` : la fenêtre, les fichiers
- `src/preload` : le pont entre les deux
- `src/renderer` : l'interface et le son
- `src/shared` : ce qui sert aux deux, dont l'écriture des fichiers MIDI

## Crédits

Sons de piano : [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3) d'Alexander Holm, licence [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Échantillons raccourcis ici.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | Lance l'app en développement |
| `npm test` | Tests unitaires : théorie, capture, fichiers MIDI, sauvegarde (moins d'une seconde) |
| `npm run test:e2e` | Tests d'intégration : l'app s'ouvre pour de vrai, avec un faux MiniLab et des données à part |
| `npm run check` | Types et tous les tests, à lancer avant un commit |
| `npm run build` | Vérifie les types et compile |

En cas d'échec, une capture d'écran est gardée dans `dist/tests`. Pour les lancer à chaque push sur GitHub, place `tests.yml` dans `.github/workflows/`.

Pour renommer l'app : `src/shared/app.ts`, `package.json` et `src/renderer/index.html`.
