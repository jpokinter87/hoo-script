# HOO Composer

Script PixInsight (PJSR) qui compose une image **HOO** à partir d'un master RGB **linéaire**
pris avec un capteur couleur derrière un filtre bibande Hα/OIII (par exemple un Seestar S50
avec un SVBony SV220). Il reproduit en quelques clics le traitement « HOO orange » mis au point
à la main sur IC 405 : Hα rouge-orangé, OIII bleu-gris, ciel neutre légèrement relevé, étoiles
RGB naturelles.

Le concept et le détail de chaque opération, illustrés sur IC 405, sont dans
[`docs/HOO_Composer.pdf`](docs/HOO_Composer.pdf).

## Prérequis

- PixInsight 1.9.4 ou plus récent (testé sous 1.9.5).
- **StarXTerminator** : obligatoire. Sans lui, le script refuse de composer (les étoiles
  deviendraient orange).
- **NoiseXTerminator** : recommandé. Absent, le débruitage est sauté et le dialogue le signale.
- MultiscaleAdaptiveStretch (livré avec PixInsight 1.9.x).

## Installation

1. *Script > Feature Scripts…*, bouton *Add*, choisir le dossier `src/` de ce dépôt.
2. *Done*. Le script apparaît dans *Script > Utilities > HOOComposer*.

Après une mise à jour des fichiers, relancer simplement le script depuis le menu.

## Image d'entrée

Un master RGB **linéaire** (non étiré), déjà nettoyé : gradient retiré, calibration des
couleurs (SPCC), BlurXTerminator et NoiseXTerminator linéaires faits avant. Une image en
niveaux de gris est refusée. L'image source n'est jamais modifiée.

## Utilisation

1. Ouvrir le master, lancer *Script > Utilities > HOOComposer* : l'image active est choisie.
2. Choisir un **préréglage** : « Orange v3 » (défaut) ou « Classique » (Hα rouge, OIII cyan).
3. **Aperçu** : calcule une copie réduite (1200 px au plus). Le premier aperçu prend du temps
   (étirement, SXT et NXT en pleine résolution, puis réduction) ; tant que les réglages des
   canaux ne changent pas, les suivants ne refont que la composition (moins d'une seconde).
   - Zoom : liste *Ajusté*, 1:4 à 4:1, ou molette sur le point visé ; bouton gauche maintenu
     pour déplacer l'image. Au-delà de 1:1, les pixels de la copie réduite sont agrandis.
4. **Appliquer** : calcul complet en pleine résolution (plusieurs minutes sur une grande
   image). Produit la vue `<image>_HOO`, et `<image>_HOO_starless` si l'option est cochée.
   Les seuils calculés s'affichent dans le groupe *Seuils*, prêts à être imposés.
5. Enregistrer la vue produite. Les réglages sont mémorisés à la fermeture du dialogue.

Toucher un réglage fait passer le préréglage à « Personnalisé » ; *Valeurs par défaut* remet
le préréglage courant.

## Réglages

La case **Mode expert** montre tous les réglages. Décochée (niveau simplifié), seuls les
principaux restent visibles ; les autres gardent leur valeur, le rendu ne change donc pas.

| Réglage (niveau simplifié) | Effet |
|---|---|
| Courbe du Hα (γ) | Plus petit : Hα plus lumineux, faibles signaux remontés |
| Courbe de l'OIII (γ) | Idem pour l'OIII |
| Point noir Hα (kN) | Plus grand : fond plus sombre, voiles faibles coupés |
| Piédestal du ciel (b) | Luminosité du fond de ciel |
| LHE 1 / LHE 2 : quantité | Contraste local à grande (128 px) et moyenne (40 px) échelle |
| Intensité des étoiles | 1 = pleine intensité (défaut) |
| Saturation des étoiles | 1 = couleurs d'origine ; 0,45 par défaut |
| Garder aussi la vue sans étoiles | Produit en plus `<image>_HOO_starless` |

En mode expert s'ajoutent :

- **Canaux (étage A)** : fuite du Hα dans l'OIII, réglages de MultiscaleAdaptiveStretch,
  région de fond (automatique ou MAS seul), forces de NXT, flous de l'OIII lissé et fin.
  Changer l'un d'eux refait le calcul lent de l'aperçu.
- **Seuils** : coefficients des seuils automatiques (kN, pW, fW, kO, kA, kG, wG) et, pour
  chaque seuil, une case pour imposer sa valeur.
- **Couleurs (étage B)** : tous les coefficients de la composition (aR, gH, gA, gO, bH, bO,
  aB) et la teinte du ciel.
- **Contraste local** : activation, rayon et pente de chaque passe LHE.

## Limites

- Entrée couleur seulement (pas de Hα et OIII mono séparés).
- Les seuils automatiques mesurent le fond de ciel de l'image entière : sur un champ rempli
  de nébulosité, la médiane n'est plus le ciel. Imposer alors les seuils à la main.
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
   `tests/calib_ic405.js`, puis les fichiers `tests/test_*.js` ; appeler `test_smoke()`,
   `test_stats()`, `test_stageA()`, `test_stageB()`, `test_process()`, `test_settings()`,
   `test_dialog()`, `test_preview()`, `test_zoom()`. Chaque test affiche `PASS <nom>`.
3. Pleine résolution sur IC 405 (lent, en tâche de fond) : `calibPrepare({})`, puis
   `run_ic405()` (inclure `tests/run_ic405.js`), puis `calibCleanup()`.

Les figures du PDF sont produites par `tests/tools/figures_ic405.js` (canaux de calibrage
ouverts), le PDF par `tests/tools/make_pdf.py`.
