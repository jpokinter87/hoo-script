# Bouton « Préparer avec HOO Prep… » : plan d'implémentation

Spécification : `docs/superpowers/specs/2026-12-23-bouton-hoo-prep-design.md`, validée par l'utilisateur le 2026-12-23.

## Faits vérifiés avant le plan (2026-12-23, PixInsight 1.9.5)

- **`ViewList`** : `currentView = vue` fonctionne même pour une image créée après l'ouverture du dialogue, et ne déclenche pas `onViewSelected`.
- **Noms globaux** : `GROUPS`, `THRESHOLD_LABELS`, `HOODialog`, `HOO`, `PREP`… ne sont définis ni par `ImageSolver` ni par les fichiers qu'il inclut. `main` l'est, mais pas en mode bibliothèque.
- **`TITLE`** : HOO Composer la définit déjà, puis `ImageSolver.js` la redéfinit (ligne 32). Le préprocesseur pourrait le refuser : `#undef TITLE` avant l'inclusion. `ImageSolver.js` emploie lui-même `#undef` ; `bundle.js` ne le connaît pas encore.
- **`analyze()`** ajuste la taille du dialogue : à l'ouverture, l'appeler en toute fin de constructeur, quand tous les contrôles existent.
- **Cache de l'aperçu** : sa clé contient l'identifiant de l'image. Un nouveau master le renouvelle, rien à faire.
- **Tests** : `run_pjsr` ne gère pas `#include`. Les tests passent par les bundles et ne prouvent rien sur les vraies inclusions.

## Méthode

Test d'abord, suite rapide, un commit local par étape, mise à jour de `.claude/reprise.md`, accord de l'utilisateur entre deux étapes. Chaque test ferme ce qu'il ouvre.

## Étapes

### 1. Séparer le dialogue de HOO Prep, sans changement visible
- `src/HOOPrepDialog.js` : `PREP_TITLE`, `COORD_FIELDS` et `HOOPrepDialog`, déplacés tels quels ; en fin de fichier, `USE_SOLVER_LIBRARY`, `SETTINGS_MODULE` et l'inclusion d'`ImageSolver.js`.
- `src/HOOPrep.js` : en-tête, inclusions de `HOOCore.js`, `HOOPrepCore.js`, `HOOPrepDialog.js`, puis `main()`.
- **Tests d'abord**, `tests/test_prep_dialog.js` : une vue passée au constructeur est choisie, même si une autre est active ; `resultView` vaut `null` au départ et après une erreur, puis la vue du dernier master après deux exécutions. La version factice de `PREP.process` doit désormais rendre aussi `window`.
- Puis le code : `constructor(view)` facultatif et `resultView`, affecté dans `runProcess()`.
- → **vérifier** : `test_prep()` et `test_prep_dialog()` PASS. Commit.
- **Fait (2026-12-23)** : 21 PASS (`test_prep_dialog()` 6, dont « vue de départ » nouveau ; `test_prep()` 15), aucune vue oubliée. Un échec après un succès garde le master déjà produit. Vraies inclusions non essayées : étape 2.

### 2. Analyse automatique et bouton dans HOO Composer
- **Tests d'abord** :
  - `tests/test_analysis.js` : `rawStack` vrai à fond 0,03, faux à fond 0,001 et 0,002.
  - `tests/test_dialog.js`, `test_dialog_analysis` à réécrire : analyse faite à l'ouverture et au choix d'une image, sans aperçu ; ligne vidée si aucune image n'est choisie ; aperçu qui ne refait pas l'analyse ; image en niveaux de gris signalée dans la ligne, sans appel à `showError`. Les contrôles du bouton « Appliquer : … » sont gardés.
  - `tests/test_dialog.js`, nouveau `test_dialog_prepare` : bouton visible seulement si `rawStack` ; `HOOPrepDialog.prototype.run` et `PREP.process` remplacés le temps du test. Deux exécutions → dernier master choisi dans la liste et analysé, bouton masqué, réglages identiques, aucun aperçu. Annulation puis erreur → image, analyse et réglages inchangés.
- `src/HOOCore.js` : `rawStack` dans le résultat d'`analyzeTarget`.
- `src/HOOComposer.js` :
  - version minimale 1.9.5 ; `#include "HOOPrepCore.js"` en tête ; `#undef TITLE` puis `#include "HOOPrepDialog.js"` juste avant `main()` ;
  - `setTarget(view)` : image, sélection dans la liste, analyse. Appelée en fin de constructeur, par `onViewSelected` et au retour de HOO Prep ;
  - `analyze()` : une erreur va dans la ligne d'analyse, sans fenêtre ;
  - bouton « Analyser » et analyse au premier aperçu retirés ;
  - `prepareButton` et `prepare()` : ouvre `new HOOPrepDialog(this.targetView)`, puis `setTarget(resultView)` si un master a été produit.
- `tests/tools/bundle.js` : gérer `#undef`. Les tests ne chargent plus que le bundle de HOO Composer.
- → **vérifier** :
  - suite rapide entière PASS (72 et les nouveaux), aucune vue oubliée ;
  - durée de l'analyse sur un master de 4134 × 7438 ;
  - vraies inclusions : essayer de lancer dans PixInsight une copie temporaire de `src/`, où `main()` construit le dialogue sans l'afficher et écrit un fichier témoin ; y mesurer aussi la durée de chargement. Si PixInsight ne permet pas ce lancement, le dire et s'en remettre à l'étape 3.
- Commit.
- **Fait (2026-12-23)** : suite rapide 74 PASS, aucune vue oubliée. Analyse : 0,5 s sur une image unie de 7438 × 4134, 0,1 s sur le master SH2-142 (1692 × 1692). Vraies inclusions : copie temporaire de `src/` lancée dans une instance séparée (`-n=9 --automation-mode`), les deux dialogues se construisent, `ImageSolver` est défini, titres corrects ; HOO Composer chargé en 0,2 s environ. Reste à voir à l'étape 3 : le menu et l'affichage.

### 3. Essai par l'utilisateur
- Lancer HOOPrep puis HOOComposer depuis le menu : les deux s'ouvrent, sans lenteur gênante.
- Dans HOO Composer, ouvrir un empilement brut, cliquer sur « Préparer avec HOO Prep… », exécuter, fermer, puis composer.
- → **vérifier** : accord de l'utilisateur ; corriger avant de documenter.
- **Fait (2026-12-23)** : « L'enchainement fonctionne parfaitement ». Ajout demandé : attirer l'attention sur la préparation. Cadre orange autour du bouton (`prepareFrame`, `blinkTimer`), qui clignote 10 s puis reste allumé ; validé en direct dans PixInsight (« C'est parfait »). 38 PASS sur les tests des dialogues, de l'analyse et de HOO Prep.

### 4. Documentation
- README : utilisation des deux scripts, version minimale 1.9.5, liste des fichiers, lancement des tests avec un seul bundle.
- PDF (`tests/tools/make_pdf.py`) : passage sur « Analyser », section du bouton, une figure du dialogue avec l'avertissement et le bouton.
- Spec et plan notés « Fait », avec les mesures.
- → **vérifier** : PDF relu en image ; `grep` sans mention restante du bouton « Analyser » ni de la version 1.9.4 dans `src/`, le README et `make_pdf.py`. Commit.
- **Fait (2026-12-23)** : README et PDF à jour (15 pages, relues en image), figure 30 ; `grep` sans mention restante.

## Points d'attention
| Point | Parade |
|---|---|
| Vraies inclusions non couvertes par la suite rapide | Lancement réel à l'étape 2, essai de l'utilisateur à l'étape 3, avant la documentation. |
| `HOOPrepDialog` déclarée deux fois si les deux bundles sont chargés | Un seul bundle dans les tests ; README corrigé. |
| Réglages réels de HOO Prep touchés par `test_dialog_prepare` | Préfixe de test `HOOPrepTest/`, effacé à la fin, comme dans `test_prep_dialog`. |
| Retour en arrière | Une étape, un commit ; l'étape 1 est utile même sans la suite. |
