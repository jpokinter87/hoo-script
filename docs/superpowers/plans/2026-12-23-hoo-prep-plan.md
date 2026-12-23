# HOO Prep : plan d'implémentation

Spécification : `docs/superpowers/specs/2026-12-23-hoo-prep-design.md`, validée par l'utilisateur le 2026-12-23.

## Faits vérifiés avant le plan (2026-12-23, PixInsight 1.9.5)

- **Copie de travail** : `new ImageWindow(…)`, `image.assign`, puis `keywords = source.keywords` et `copyAstrometricSolution(source)` : en-têtes et solution conservés. `HOO.newImage` (PixelMath) ne convient pas : elle ne garde ni les uns ni l'autre et tronque à [0, 1].
- **`Crop` efface la solution astrométrique** (avertissement de la console), sans décaler les pixels. Après un recadrage effectif, il faut donc toujours résoudre à nouveau. Réglages : `mode = 1` (pixels absolus), marges négatives pour retirer, `noGUIMessages = true`. Les constantes `Crop.prototype.*` n'existent pas en V8.
- **Capteurs** : `library/filters.xspd` (dossier `CoreApplication.libraryDirPath`) contient 16 courbes `channel="Q"`, dont `Sony IMX585`. Lecture par expression régulière.
- **`ImageSolver`** est déjà chargé par le connecteur : les tests n'ont rien à inclure. Appel de référence : `initialize(w, false)`, sorties annexes désactivées, `observationTime` toujours affecté en dernier, catalogue `GaiaDR3SP_XPSD` en mode `LocalXPSDServer`, essais successifs aux échelles ×1, ×0,5, ×2, ×1/3, ×3 (journal `$T/agentic/logs/20261223-112810-2413627.jsonl`).
- **SPCC** : réglages exacts du passage manuel relevés dans le même journal (PSF type 4, 5 couches, S/B minimal 10, 4096 étoiles, tolérance 2, neutralisation du fond).
- **BXT** : les paramètres se nomment `sharpen_stars`, `sharpen_nonstellar`, `adjust_star_halos`.
- `HOO.saveSettings` et `HOO.loadSettings` sont liés aux réglages de HOO Composer : HOO Prep aura les siens, avec un autre préfixe.

`$T` = `/media/data_nvme/Seestar/S50_Pro/SH2-132 (Nébuleuse du Lion)`.

## Méthode

Celle des chantiers précédents : test d'abord, suite rapide, un commit par étape, mise à jour de `.claude/reprise.md`, accord de l'utilisateur entre deux étapes. Fichiers de l'utilisateur en lecture seule ; chaque test ferme ce qu'il ouvre.

## Étapes

### 1. Mesures et recadrage
- `src/HOOPrepCore.js`, objet `PREP` : `PREP.DEFAULTS`, `PREP.workCopy(srcWindow)`, `PREP.edgeMargins(image)`, `PREP.crop(window, margins)`, `PREP.skyLevels(image)` (16 tuiles de 240 px les plus sombres, à 80 px des bords).
- `edgeMargins` : bandes de 8 px, bruit par différences entre pixels voisins sur les 60 % centraux du côté, comparé au bruit du centre. On retire jusqu'à la dernière bande au-dessus de 1,2 (ou contenant des pixels vides), en exigeant plusieurs bandes calmes de suite avant de s'arrêter. Plafond : 25 % par côté, au-delà erreur.
- **Tests d'abord**, `tests/test_prep.js`, images synthétiques à germe fixe : bords bruités et bords vides retrouvés à 8 px près ; image saine non recadrée ; bruit quantifié sans faux recadrage ; ciel retrouvé malgré une nébuleuse centrale ; copie avec en-têtes, source intacte.
- → **vérifier** : suite rapide PASS (49 + nouveaux). Sur données réelles : marges des quatre empilements de la spec, cohérentes avec sa table, et 0 sur l'autocrop de Sh2-132. Commit.
- **Fait (2026-12-23)** : suite rapide 57 PASS (49 + 8). Méthode de recadrage changée après essai (référence locale, seuil 1,3, plafond 15 %) : voir la spec, avec les marges des cinq empilements. Ciel du master manuel de Sh2-132 : 1,2436e-3 dans les trois canaux. L'empilement Seestar s'ouvre avec sa propre solution astrométrique.

### 2. Résolution astrométrique et étalonnage
- `PREP.readCoordinates(window)` : RA, DEC, échelle, date ; indique ce qui manque.
- `PREP.solve(window, coords)` : seul endroit qui appelle `ImageSolver`. Rend l'échelle et le nombre de points de contrôle.
- `PREP.sensorNames()`, `PREP.sensorCurve(name)`, `PREP.gradient(window)` (rend l'amplitude retirée et celle de la nébuleuse), `PREP.pedestal(window)`, `PREP.spcc(window, filtre, capteur)`.
- **Tests d'abord** : coordonnées lues ou absentes (en-têtes synthétiques) ; courbe `Sony IMX585` identique à celle du journal ; capteur inconnu → erreur ; ciel ramené à 0,002 par canal, sans pixel écrêté.
- → **vérifier** : suite rapide PASS. Sur l'autocrop de Sh2-132 : échelle résolue 1,124"/px ± 0,002, piédestaux à 1 % de ceux du passage manuel (0,028093 / 0,028275 / 0,026725). Commit.

- **Fait (2026-12-23)** : suite rapide 61 PASS (57 + 4). Autocrop de Sh2-132 : échelle 1,1235"/px, 3863 points de contrôle ; piédestaux 0,028052 / 0,028252 / 0,026699 (écart maximal avec le passage manuel : 0,15 %), aucun échantillon écrêté ; courbe du capteur identique à celle du journal ; environ 9 s en tout. Rapport gradient / nébuleuse mesuré par tuiles : 0,18 / 0,41 / 0,68 (R / V / B). Il n'est pas comparable au 0,31 de la spec, calculé autrement : le seuil de l'étape 3 se fixera sur la nouvelle mesure. `ImageSolver` à inclure à l'étape 4 : `src/scripts/ImageSolver/ImageSolver.js` (celui de `AdP/` est déprécié, et son interface diffère).

### 3. Chaîne complète
- `PREP.sharpen` (BXT), réduction du bruit par `HOO.denoise`, `PREP.neutralSky`, puis `PREP.process(srcView, params)` : enchaîne, chronomètre, contrôle l'annulation entre deux étapes, garde les intermédiaires si demandé, ferme tout en cas d'erreur. Rend `{ window, report }`.
- `PREP.reportText(report)` : texte du bilan, séparé du dialogue pour être testé.
- **Tests d'abord** : décalages de ciel connus retrouvés ; image en niveaux de gris et coordonnées absentes → erreur claire, aucune vue oubliée ; texte du bilan, avec et sans avertissement.
- `tests/run_prep.js` : `run_prep_sh2132()` (critère 2 : ciel à 2 %, écart-type de la différence inférieur au bruit du ciel, ΣO/ΣHa = 0,353 ± 0,01) et `run_prep_sh2142()` (critère 3, empilements AstroWizard et Seestar : Classique conseillé, sans avertissement de fond).
- **Seuil d'avertissement du gradient** : mesurer le rapport sur Sh2-132, SH2-142 et IC 405, fixer le seuil, noter les chiffres dans la spec.
- → **vérifier** : suite rapide et `run_prep` PASS, chiffres et durées cités. Commit.

- **Fait (2026-12-23)** : suite rapide 64 PASS (61 + 3), `run_prep` PASS sur les trois empilements.
  - Sh2-132 (64 s) : ciel identique au master manuel (1,2436e-3 dans les trois canaux) ; écart-type de la différence 2,4e-6 / 2,4e-6 / 4,2e-6 pour un bruit robuste de 5,3e-5 / 4,2e-5 / 8,1e-5 ; ΣO/ΣHa 0,3527.
  - SH2-142 AstroWizard (80 s) et Seestar (23 s) : Classique conseillé, sans avertissement ; ΣO/ΣHa 0,370 et 0,387 en plein champ. L'écart avec le master manuel (0,264) vient du cadrage : sur la même zone, 0,263.
  - La solution déjà présente dans l'empilement Seestar n'a pas servi : le recadrage l'efface. Le cas « solution conservée » n'est donc pas couvert sur données réelles.

### 4. Dialogue
- `src/HOOPrep.js` : menu `Utilities > HOOPrep`, version minimale 1.9.5, inclusion d'`ImageSolver.js` en mode bibliothèque (`SETTINGS_MODULE` propre au script, `USE_SOLVER_LIBRARY`). Contrôles et bilan décrits dans la spec ; nettoyage dans `run()` (`cancel()` n'appelle pas `onClose`).
- `PREP.saveSettings`, `PREP.loadSettings`, préfixe propre.
- `tests/tools/bundle.js` : ignorer l'include absolu d'`ImageSolver.js` et les `#define` sans valeur.
- **Tests d'abord**, `tests/test_prep_dialog.js` : réglages mémorisés et réinitialisés ; coordonnées remplies depuis l'en-tête, groupe ouvert si une valeur manque ; case grisée si BXT ou NXT est absent ; erreur affichée sans bloquer le dialogue.
- → **vérifier** : suite rapide PASS, les deux bundles se construisent. Puis **l'utilisateur essaie depuis le menu** : c'est le seul contrôle de l'inclusion réelle d'`ImageSolver.js`, que le connecteur masque. Commit.

- **Fait (2026-12-23)** : suite rapide 69 PASS (64 + 5) ; `tests/test_prep_dialog.js` (5 tests).
  - Inclusion : `#include <../src/scripts/ImageSolver/ImageSolver.js>`, placé après `HOOCore.js`, car ses macros `VERSION` et `TITLE` remplaceraient ces mots dans la suite du code.
  - Contrôlée hors du connecteur, dans une instance PixInsight séparée (`-n=9`) : dialogue construit et exécuté sur l'empilement Seestar de SH2-142, 34 s, 2,245"/px, 4006 points de contrôle, solution présente sur le master. Une instance neuve n'a pas les bases Gaia configurées : il faut lui donner les réglages de l'instance habituelle.
  - `tests/tools/bundle.js` ignore l'include d'`ImageSolver.js`. Aucun `#define` sans valeur n'a été nécessaire.

### 5. Validation visuelle et documentation
- Master de SH2-142 produit par le script, puis HOO Composer en Classique : **jugé par l'utilisateur**.
- README : installation, usage, réglages, bilan, limites. PDF : une section courte sur la préparation du master.
- → **vérifier** : pages du PDF relues en image, suite rapide PASS. Statuts « Fait » dans la spec et le plan. Commit.

- **Fait (2026-12-23)** : README en deux parties (HOO Prep, HOO Composer) ; PDF, section 10 sur HOO Prep, section 5 du Classique complétée (Hα faible, renfort automatique) ; figures par `tests/tools/figures_ngc_prep.js`. L'utilisateur a lancé HOO Prep puis HOO Composer depuis le menu sur trois cibles (NGC 6992, NGC 281, NGC 2264) : ses remarques ont porté sur le Classique seul, corrigé et validé ensuite.

## Risques et parades

| Risque | Parade |
|---|---|
| Une bande du bord traverse une nébuleuse ou des étoiles : bruit surestimé | Estimateur robuste (MAD) et bandes longues ; contrôle sur les quatre empilements réels à l'étape 1. |
| L'empilement Seestar a déjà une solution, calculée par le Seestar | Conservée s'il n'y a pas de recadrage ; si SPCC échoue avec elle, résoudre toujours à nouveau. |
| BXT et NXT pas exactement reproductibles d'un passage à l'autre | Critère fondé sur le bruit du ciel, pas sur l'égalité des pixels. |
| Tests réels longs (≈ 2 min par image) | Hors de la suite rapide ; lancés en tâche asynchrone. |
| Mémoire : intermédiaires de 370 Mo chacun | Case décochée par défaut ; copies de mesure fermées dès que possible. |
