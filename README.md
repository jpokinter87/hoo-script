# HOO Prep et HOO Composer

Deux scripts PixInsight (PJSR), à utiliser l'un après l'autre ou depuis le seul HOO Composer, pour les images prises avec un
capteur couleur derrière un filtre bibande Hα/OIII (par exemple un Seestar S50 avec un SVBony SV220) :

1. **HOO Prep** transforme un empilement en un master RGB linéaire propre.
2. **HOO Composer** compose l'image HOO à partir de ce master.

```
empilement (WBPP, AstroWizard, Seestar) → HOO Prep → <image>_master → HOO Composer → <image>_master_HOO
```

Chacun peut servir seul : HOO Composer accepte un master nettoyé à la main.

HOO Composer propose deux préréglages, tous deux avec des étoiles RGB naturelles :

- **Orange v3**, mis au point à la main sur IC 405, pour les cibles dominées par le Hα :
  Hα rouge-orangé, OIII bleu-gris, ciel neutre légèrement relevé.
- **Classique**, calibré sur un rendu AstroWizard de SH2-142, pour les cibles riches en OIII :
  bords rouge pâle, cœur bleu, ciel bleu nuit. La couleur est confiée à
  NarrowbandNormalization.

Il analyse l'image et conseille l'un ou l'autre.

Le concept et le détail de chaque opération, illustrés sur IC 405 et SH2-142, sont dans
[`docs/HOO_Composer.pdf`](docs/HOO_Composer.pdf), qui décrit aussi HOO Prep.

## Prérequis

| | HOO Prep | HOO Composer |
|---|---|---|
| PixInsight | 1.9.5 ou plus récent | 1.9.5 ou plus récent |
| StarXTerminator | non utilisé | **obligatoire** : sans lui, les étoiles deviendraient orange |
| NoiseXTerminator | recommandé ; absent, étape sautée | recommandé ; absent, débruitage sauté |
| BlurXTerminator | recommandé ; absent, étape sautée | non utilisé |
| Base Gaia DR3/SP | **obligatoire** (astrométrie et SPCC) | non utilisée, sauf par HOO Prep |

La base Gaia DR3/SP se télécharge depuis le site de PixInsight et se déclare dans le process *Gaia*.
Les autres process (GradientCorrection, SPCC, MultiscaleAdaptiveStretch, NarrowbandNormalization)
sont livrés avec PixInsight 1.9.x.

## Installation

Pas à pas, prérequis compris : [`docs/Guide_installation.pdf`](docs/Guide_installation.pdf). En bref :

1. Télécharger l'[archive ZIP](https://github.com/jpokinter87/hoo-script/archive/refs/heads/main.zip)
   et la décompresser dans un dossier durable.
2. *Script > Feature Scripts…*, bouton *Add*, choisir son dossier `src/`.
3. *Done*. Les scripts apparaissent dans *Script > Utilities > HOOPrep* et *HOOComposer*.

Après une mise à jour des fichiers, relancer simplement le script depuis le menu.

# HOO Prep

## Image d'entrée

Un **empilement RGB linéaire** en couleur, déjà fait (WBPP, AstroWizard ou Seestar), sous filtre
bibande. Il doit porter dans son en-tête la position (RA, DEC), la focale et la taille des pixels ;
sinon, le dialogue les demande. L'empilement n'est jamais modifié : tout se fait sur une copie.

Ne pas mélanger des poses bande étroite et large bande dans l'empilement : les couleurs ne seraient
plus justes. L'en-tête FILTER du Seestar n'est pas fiable, le script ne s'en sert pas.

## Utilisation

1. Ouvrir l'empilement, lancer *Script > Utilities > HOOPrep* : l'image active est choisie.
   On peut aussi l'ouvrir depuis HOO Composer, par **Préparer avec HOO Prep…**.
2. Vérifier le **filtre** et le **capteur** (par défaut SV220 et Sony IMX585).
3. **Exécuter** : la chaîne se déroule d'une traite, en une demi-minute à deux minutes selon la
   taille de l'image. Un bilan s'affiche à la fin, et reste dans la console.
4. La vue `<image>_master` est ouverte, linéaire, en 32 bits, avec sa solution astrométrique.
   L'enregistrer si besoin, puis lancer HOO Composer dessus.

Une image linéaire paraît noire : l'afficher avec un étirement d'écran (STF, Ctrl+A).

## Étapes et réglages

| Étape | Ce qu'elle fait | Réglages |
|---|---|---|
| Recadrage automatique | Retire les bords bruités ou vides | décochable |
| Résolution astrométrique | Retrouve la position exacte (ImageSolver) ; gardée si l'image en a déjà une | groupe *Coordonnées* |
| Correction du gradient | GradientCorrection, réglages de PixInsight | décochable |
| Piédestal | Ramène le ciel de chaque canal à 0,002 | — |
| SPCC | Couleurs d'après les étoiles de Gaia, en bande étroite | filtre et capteur |
| Netteté | BlurXTerminator : étoiles 0,4, nébuleuse 0,5 | décochable, deux intensités |
| Réduction du bruit | NoiseXTerminator : intensité 0,7, détail 0,15 | décochable, deux intensités |
| Ciel neutre | Même niveau de ciel dans les trois canaux | — |

- **Coordonnées** (replié) : RA, DEC et échelle lues dans l'en-tête. Le groupe s'ouvre si une valeur
  manque.
- **Garder les étapes intermédiaires** : une vue de plus par étape (`<image>_1_recadrage`,
  `_3_gradient`, `_4_piedestal`, `_5_spcc`, `_6_bxt`, `_7_nxt`). Gourmand en mémoire.
- **Réinitialiser** remet les réglages d'origine. Les réglages sont mémorisés d'une fois à l'autre,
  sauf les coordonnées.

## Lire le bilan

| Ligne | À vérifier |
|---|---|
| Recadrage | Pixels retirés de chaque côté ; beaucoup de pixels = bords d'empilement très abîmés |
| Solution astrométrique | Échelle proche de celle attendue, points de contrôle nombreux |
| Gradient retiré | Quelques % à 20 % de la nébuleuse d'ordinaire ; au-delà de 50 %, le bilan avertit |
| Ciel final | Trois valeurs presque égales, bien en dessous de 0,01 |
| Pixels écrêtés à 0 | Proche de 0 % |

Si le bilan avertit d'un **gradient élevé** : poses large bande mêlées, ciel très inégal, ou nébuleuse
prise pour un gradient. Comparer avec un essai sans cette étape.

## En cas d'erreur

Le script s'arrête, ferme sa copie de travail et dit pourquoi. Les cas courants :

- **Coordonnées ou échelle absentes** : les saisir dans le groupe *Coordonnées*.
- **Résolution en échec** : vérifier RA, DEC et l'échelle, et la base Gaia DR3/SP.
- **Bord abîmé sur plus de 15 % d'un côté** : recadrer l'empilement à la main, puis décocher le
  recadrage.

## Limites de HOO Prep

- Ni tri des poses ni empilement ; mosaïques non testées ; images bibande seulement.
- Une nébuleuse qui remplit tout le champ peut être prise pour un gradient, et le ciel y est mal
  mesuré.

# HOO Composer

## Image d'entrée

Un master RGB **linéaire** (non étiré), déjà nettoyé : gradient retiré, calibration des
couleurs (SPCC), BlurXTerminator et NoiseXTerminator linéaires faits avant. C'est ce que produit
HOO Prep. Une image en
niveaux de gris est refusée. L'image source n'est jamais modifiée.

Un **empilement brut ne convient pas** : son fond trop haut fausse les couleurs. Le passer d'abord
dans HOO Prep. Quand la médiane d'un canal dépasse 0,01, le dialogue le signale et montre le bouton
**Préparer avec HOO Prep…**, dont le cadre orange clignote 10 secondes puis reste allumé. Rien n'est
bloqué. Une image déjà étirée déclenche aussi ce signal, mais HOO Prep ne lui convient pas.

## Utilisation

1. Ouvrir le master ou l'empilement, lancer *Script > Utilities > HOOComposer* : l'image active est
   choisie et analysée. L'analyse se refait à chaque choix d'image (moins d'une seconde d'ordinaire).
   - Sur un empilement brut, cliquer sur **Préparer avec HOO Prep…**, puis *Exécuter*, lire le bilan
     et *Fermer* : le dernier master produit est choisi et analysé. Les réglages de HOO Composer ne
     changent pas. Penser à enregistrer aussi ce master.
2. Choisir un **préréglage** : « Orange v3 » (défaut) ou « Classique ». L'analyse en conseille un ;
   si ce n'est pas celui choisi, un bouton « Appliquer : … » permet de l'adopter.
3. **Aperçu** : calcule une copie réduite (1200 px au plus). Le premier aperçu prend du temps
   (étirement, SXT et NXT en pleine résolution, puis réduction) ; tant que les réglages des
   canaux ne changent pas, les suivants ne refont que la composition (moins d'une seconde).
   Le premier passage au Classique ajoute quelques secondes.
   - Zoom : liste *Ajusté*, 1:4 à 4:1, ou molette sur le point visé ; bouton gauche maintenu
     pour déplacer l'image. Au-delà de 1:1, les pixels de la copie réduite sont agrandis.
4. **Appliquer** : calcul complet en pleine résolution (plusieurs minutes sur une grande
   image). Produit la vue `<image>_HOO`, et `<image>_HOO_starless` si l'option est cochée.
   Les seuils calculés s'affichent dans le groupe *Seuils*, prêts à être imposés.
5. Enregistrer la vue produite. Les réglages sont mémorisés à la fermeture du dialogue.

Toucher un réglage fait passer le préréglage à « Personnalisé » ; *Valeurs par défaut* remet
le préréglage courant.

## Analyse de la cible

Le conseil repose sur le rapport entre l'OIII et le Hα dans la nébuleuse, mesuré sur le master
linéaire : 0,17 ou moins, Orange v3 ; 0,20 ou plus, Classique ; entre les deux, le plus proche,
et les deux peuvent convenir. Mesures : IC 405 0,163, SH2-142 0,264,
NGC 281 0,297, Sh2-132 0,353, NGC 2264 0,425, NGC 6992 0,494.

Ces seuils sont **provisoires** : ils reposent sur très peu de cibles. Sans nébuleuse nettement
détachée du fond (cible faible, gradient, mosaïque, ou recadrage que la nébuleuse remplit),
le script ne conseille rien.

## Réglages

La case **Mode expert** montre tous les réglages. Décochée (niveau simplifié), seuls les
principaux restent visibles ; les autres gardent leur valeur, le rendu ne change donc pas. Les
réglages affichés dépendent du préréglage.

| Orange v3 (niveau simplifié) | Effet |
|---|---|
| Courbe du Hα (γ) | Plus petit : Hα plus lumineux, faibles signaux remontés |
| Courbe de l'OIII (γ) | Idem pour l'OIII |
| Point noir Hα (kN) | Plus grand : fond plus sombre, voiles faibles coupés |
| Piédestal du ciel (b) | Luminosité du fond de ciel |

| Classique (niveau simplifié) | Effet |
|---|---|
| Point noir (kNc) | Plus grand : fond plus sombre |
| Mélange du Hα | Part du Hα mêlée à l'OIII ; déplace les deux teintes à la fois |
| Renfort de l'OIII automatique | Cochée (défaut) : le script cherche le renfort qui équilibre le bleu et le rouge sur cette cible, et l'affiche dans le curseur |
| Renfort de l'OIII | Plus grand : plus de bleu, moins de rouge ; décocher la case précédente pour le régler |
| Luminosité | Luminosité d'ensemble |
| Saturation de la nébuleuse / du fond | Couleur des zones brillantes / des zones faibles |
| Assombrissement du fond | Plus grand : volutes faibles plus discrètes ; 0 = aucun |
| Hα faible conservé | Plus grand : le Hα étendu échappe à l'assombrissement ; 0 = assombri comme le reste |
| Saturation maximale | Plafond, contre les aplats de couleur |

| Commun aux deux (niveau simplifié) | Effet |
|---|---|
| LHE 1 / LHE 2 : quantité | Contraste local à grande (128 px) et moyenne (40 px) échelle |
| Intensité des étoiles | 1 = pleine intensité (défaut) |
| Saturation des étoiles | 1 = couleurs d'origine ; 0,45 par défaut |
| Garder aussi la vue sans étoiles | Produit en plus `<image>_HOO_starless` |

**Adapter le Classique à la cible.** Le renfort automatique donne un point de départ équilibré. Pour
plus ou moins de bleu, décocher la case : le curseur garde la valeur trouvée, qu'il suffit de déplacer.
Si le bord des nuages faibles paraît trop net, baisser « Hα faible conservé » vers 0,8.

En mode expert s'ajoutent :

- **Canaux (étage A)**, en Orange v3 : fuite du Hα dans l'OIII, réglages de MultiscaleAdaptiveStretch,
  région de fond (automatique ou MAS seul), forces de NXT, flous de l'OIII lissé et fin.
  Changer l'un d'eux refait le calcul lent de l'aperçu. En Classique, seuls restent
  MultiscaleAdaptiveStretch et la région de fond, qui ne servent qu'aux étoiles.
- **Seuils** : en Orange v3, coefficients des seuils automatiques (kN, pW, fW, kO, kA, kG, wG) et, pour
  chaque seuil, une case pour imposer sa valeur ; en Classique, le point noir imposé.
- **NarrowbandNormalization** (Classique) : médiane visée et NXT de l'entrée, mode de mélange,
  point d'ombre, réduction des hautes lumières, SCNR.
- **Couleur** (Classique) : contraste, limites entre fond et nébuleuse, teinte du Hα, ciel. Pour
  un Hα plus orangé (essayé sur Sh2-132) : « Teinte du Hα » −5.
- **Couleurs (étage B)** (Orange v3) : tous les coefficients de la composition (aR, gH, gA, gO, bH, bO,
  aB) et la teinte du ciel.
- **Contraste local** : activation, rayon et pente de chaque passe LHE.

## Limites de HOO Composer

- Entrée couleur seulement (pas de Hα et OIII mono séparés).
- Les seuils automatiques mesurent le fond de ciel de l'image entière : sur un champ rempli
  de nébulosité, la médiane n'est plus le ciel. Imposer alors les seuils à la main.
- Le Classique est calibré sur deux cibles (SH2-142 et Sh2-132) et essayé sur trois autres (NGC 281,
  NGC 2264, NGC 6992).
- Le renfort automatique de l'OIII vise un équilibre moyen entre 1 et 1,7 : sur une cible presque sans
  OIII, il monte à sa limite. Orange v3 y convient mieux.
- L'aperçu est une copie réduite : il donne les couleurs et l'équilibre, pas le détail fin.
- SXT et NXT ne sont pas strictement reproductibles : deux calculs identiques diffèrent très
  légèrement (moins de 0,01).

# Développement

- `src/HOOCore.js` : tous les calculs, sans interface (objet global `HOO`).
- `src/HOOComposer.js` : le dialogue (runtime V8).
- `src/HOOPrepCore.js` et `src/HOOPrepDialog.js` : de même pour HOO Prep (objet global `PREP`).
  HOO Composer les inclut aussi ; `src/HOOPrep.js` ne fait que lancer ce dialogue depuis le menu.
- `docs/superpowers/` : spécification et plan ; `docs/HOO_Composer.pdf` : documentation.

Les tests tournent dans PixInsight via le connecteur MCP (`run_pjsr`, qui ne gère pas
`#include`) :

1. `node tests/tools/bundle.js src/HOOComposer.js tests/build/HOOComposer.bundle.js` : ce bundle
   contient aussi HOO Prep.
2. `run_pjsr` avec, en `include`, `tests/assert.js`, le bundle, `tests/fixtures.js`,
   `tests/calib_ic405.js`, `tests/measure_hoo.js`, puis les fichiers `tests/test_*.js` ; appeler `test_smoke()`,
   `test_stats()`, `test_stageA()`, `test_stageB()`, `test_process()`, `test_settings()`,
   `test_dialog()`, `test_preview()`, `test_zoom()`, `test_analysis()`, `test_prep()`,
   `test_prep_dialog()`. Chaque test affiche `PASS <nom>`.
3. Pleine résolution sur IC 405 (lent, en tâche de fond) : `calibPrepare({})`, puis
   `run_ic405()` (inclure `tests/run_ic405.js`), puis `calibCleanup()`.
4. Pleine résolution sur SH2-142 : `run_sh2142()` (`tests/run_sh2142.js`). Analyse sur données
   réelles : `run_analysis()` (`tests/run_analysis.js`). HOO Prep : `run_prep_sh2132()` et
   `run_prep_sh2142(fichier)` (`tests/run_prep.js`).

Les figures du PDF sont produites par `tests/tools/figures_ic405.js` (canaux de calibrage
ouverts), `tests/tools/figures_sh2142.js` et `tests/tools/figures_ngc_prep.js`, le PDF par `tests/tools/make_pdf.py`.
Le guide d'installation est produit par `tests/tools/make_install_pdf.py`.

## Versions

Chaque script a sa version, affichée dans la barre de titre de son dialogue : `HOO.VERSION` (`src/HOOCore.js`) pour
HOO Composer, `PREP.VERSION` (`src/HOOPrepCore.js`) pour HOO Prep. L'historique est dans [`CHANGELOG.md`](CHANGELOG.md).
Ne pas les modifier à la main : sur `main`, le hook `.githooks/post-commit` les augmente dans un commit
`chore(release): …` ajouté après le vôtre.

Les fichiers modifiés disent quel script change : `src/HOOPrep*.js` pour HOO Prep, les autres fichiers de `src/` pour
HOO Composer (`HOOCore.js` compris, même si HOO Prep s'en sert). Hors de `src/`, aucune version ne bouge. Le début du
message dit de combien :

| Message de commit | Exemple depuis 0.20.0 |
|---|---|
| `feat: …` | 0.21.0 |
| `fix: …`, `perf: …`, `refactor: …` | 0.20.1 |
| `feat!: …`, ou `BREAKING CHANGE: …` dans le corps | 1.0.0 |
| `docs: …`, `test: …`, `chore: …` | inchangée |

- Activer le hook, une fois par clone : `git config core.hooksPath .githooks`.
- Commiter sans changer de version : `HOO_SKIP_BUMP=1 git commit …`.
- Choisir soi-même : `python3 scripts/bump_version.py --script composer --level major --summary "…"`, puis commiter.
- Au push, `.github/workflows/release.yml` crée le tag (`composer-vX.Y.Z` ou `prep-vX.Y.Z`) et la Release GitHub de la
  dernière version de chaque script.
- Tests : `uv run --with pytest python3 -m pytest tests/test_bump_version.py`.

# Licence

[MIT](LICENSE).
