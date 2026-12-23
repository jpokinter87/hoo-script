# HOO Composer

Script PixInsight (PJSR) qui compose une image **HOO** à partir d'un master RGB **linéaire**
pris avec un capteur couleur derrière un filtre bibande Hα/OIII (par exemple un Seestar S50
avec un SVBony SV220). Deux préréglages, tous deux avec des étoiles RGB naturelles :

- **Orange v3**, mis au point à la main sur IC 405, pour les cibles dominées par le Hα :
  Hα rouge-orangé, OIII bleu-gris, ciel neutre légèrement relevé.
- **Classique**, calibré sur un rendu AstroWizard de SH2-142, pour les cibles riches en OIII :
  bords rouge pâle, cœur bleu, ciel bleu nuit. La couleur est confiée à
  NarrowbandNormalization.

Le script analyse l'image et conseille l'un ou l'autre.

Le concept et le détail de chaque opération, illustrés sur IC 405 et SH2-142, sont dans
[`docs/HOO_Composer.pdf`](docs/HOO_Composer.pdf).

## Prérequis

- PixInsight 1.9.4 ou plus récent (testé sous 1.9.5).
- **StarXTerminator** : obligatoire. Sans lui, le script refuse de composer (les étoiles
  deviendraient orange).
- **NoiseXTerminator** : recommandé. Absent, le débruitage est sauté et le dialogue le signale.
- MultiscaleAdaptiveStretch et NarrowbandNormalization (livrés avec PixInsight 1.9.x).

## Installation

1. *Script > Feature Scripts…*, bouton *Add*, choisir le dossier `src/` de ce dépôt.
2. *Done*. Le script apparaît dans *Script > Utilities > HOOComposer*.

Après une mise à jour des fichiers, relancer simplement le script depuis le menu.

## Image d'entrée

Un master RGB **linéaire** (non étiré), déjà nettoyé : gradient retiré, calibration des
couleurs (SPCC), BlurXTerminator et NoiseXTerminator linéaires faits avant. Une image en
niveaux de gris est refusée. L'image source n'est jamais modifiée.

Un **empilement brut ne convient pas** : son fond trop haut fausse les couleurs. Le dialogue le
signale, sans rien bloquer, quand la médiane d'un canal dépasse 0,01.

## Utilisation

1. Ouvrir le master, lancer *Script > Utilities > HOOComposer* : l'image active est choisie.
2. Choisir un **préréglage** : « Orange v3 » (défaut) ou « Classique ». **Analyser** mesure
   l'image (une seconde environ) et en conseille un ; si ce n'est pas celui choisi, un bouton
   « Appliquer : … » permet de l'adopter. L'analyse se fait aussi au premier aperçu.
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
et les deux peuvent convenir. Mesures : IC 405 0,163, SH2-142 0,264, Sh2-132 0,353.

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

## Limites

- Entrée couleur seulement (pas de Hα et OIII mono séparés).
- Les seuils automatiques mesurent le fond de ciel de l'image entière : sur un champ rempli
  de nébulosité, la médiane n'est plus le ciel. Imposer alors les seuils à la main.
- Le Classique est calibré sur deux cibles seulement (SH2-142 et Sh2-132).
- L'aperçu est une copie réduite : il donne les couleurs et l'équilibre, pas le détail fin.
- SXT et NXT ne sont pas strictement reproductibles : deux calculs identiques diffèrent très
  légèrement (moins de 0,01).

## Développement

- `src/HOOCore.js` : tous les calculs, sans interface (objet global `HOO`).
- `src/HOOComposer.js` : le dialogue (runtime V8).
- `docs/superpowers/` : spécification et plan ; `docs/HOO_Composer.pdf` : documentation.

Les tests tournent dans PixInsight via le connecteur MCP (`run_pjsr`, qui ne gère pas
`#include`) :

1. `node tests/tools/bundle.js src/HOOComposer.js tests/build/HOOComposer.bundle.js`
2. `run_pjsr` avec, en `include`, `tests/assert.js`, le bundle, `tests/fixtures.js`,
   `tests/calib_ic405.js`, `tests/measure_hoo.js`, puis les fichiers `tests/test_*.js` ; appeler `test_smoke()`,
   `test_stats()`, `test_stageA()`, `test_stageB()`, `test_process()`, `test_settings()`,
   `test_dialog()`, `test_preview()`, `test_zoom()`, `test_analysis()`. Chaque test affiche `PASS <nom>`.
3. Pleine résolution sur IC 405 (lent, en tâche de fond) : `calibPrepare({})`, puis
   `run_ic405()` (inclure `tests/run_ic405.js`), puis `calibCleanup()`.
4. Pleine résolution sur SH2-142 : `run_sh2142()` (`tests/run_sh2142.js`). Analyse sur données
   réelles : `run_analysis()` (`tests/run_analysis.js`).

Les figures du PDF sont produites par `tests/tools/figures_ic405.js` (canaux de calibrage
ouverts) et `tests/tools/figures_sh2142.js`, le PDF par `tests/tools/make_pdf.py`.
