# Analyse de la cible et préréglage conseillé : plan d'implémentation

Spécification : `docs/superpowers/specs/2026-12-22-analyse-cible-design.md`, validée par l'utilisateur le 2026-12-22, avec l'ajout d'un bouton « Analyser ».

## Faits vérifiés avant le plan (2026-12-22)

- **Sonde** `.claude/sh2142/target_probe.js` (hors dépôt) : lit l'image ligne par ligne (`getSamples` sur `Rect(0, y, W, y + 1)`), un pixel sur 4, et calcule les indicateurs de la spec. ≈ 1 s par image, ouverture du fichier comprise. Résultats dans la spec.
- **Dialogue** (`src/HOOComposer.js`) : la vue choisie est `this.targetView`, changée par `viewList.onViewSelected`. Le préréglage se change par `presetCombo.onItemSelected` → `this.resetTo(nom)`. L'aperçu est `preview()` (cache `previewCache`). Les boutons existants sont des `PushButton` avec `onClick`.
- **Tests du dialogue** (`tests/test_dialog.js`) : `runAndClose(d)`, `openIC405Crop(id)` (recadrage 600 px), `d.show()` / `d.hide()` pour les tests de visibilité.

## Méthode

Celle du chantier : test d'abord, suite rapide, un commit par étape, mise à jour de `.claude/reprise.md`, et « Oui, passe à l'étape N » entre deux étapes. Ne toucher à aucune vue de l'utilisateur ; chaque test ferme ce qu'il ouvre.

## Étapes

### 1. `HOO.analyzeTarget` et tests synthétiques
- `HOO.ANALYSIS` : `step` 4, `nebulaSigma` 5, `starPct` 99,5, `oSigma` 3, `kLeak` 0,22, `minNebulaPct` 0,3, `orangeMax` 0,17, `classicMin` 0,20, `maxBackground` 0,01.
- `HOO.analyzeTarget(srcView, step)` rend `{ background, nebulaPct, oRatio, oShare, suggestion, confidence, warnings }` (voir la spec). Une image en niveaux de gris est refusée, comme `HOO.process`.
- `HOO.analysisText(a)` : le texte riche de la ligne du dialogue (conseil, chiffres, « seuils provisoires », avertissements en orange). Séparé du dialogue pour être testé.
- **Tests d'abord**, `tests/test_analysis.js` (images 256 px faites par PixelMath, bruit gaussien de fond) : Hα seul → Orange v3 nette ; OIII fort → Classique nette ; rapport ≈ 0,185 → confiance faible ; image plate → `null` + avertissement ; piédestal 0,03 → avertissement de fond, conseil inchangé ; texte de `analysisText` pour chaque cas.
- → **vérifier** : suite rapide PASS (avec `test_analysis()`). Commit.
- **Fait (2026-12-23)** : images de test écrites par `setSamples` (bruit gaussien à germe fixe) plutôt que par PixelMath, pour être reproductibles ; cas ajoutés : σ nul (image constante), 0,175 et 0,195 dans la zone grise. Suite rapide : 48 PASS (43 + 5).

### 2. Données réelles
- `tests/run_analysis.js`, `run_analysis()` : master IC 405 → Orange v3 ; master SH2-142 → Classique ; `traités/SH2-142_wizardstack_365f.fits` (lecture seule) → Classique + avertissement de fond. Durée de chaque analyse, vue déjà ouverte (hors lecture du fichier).
- → **vérifier** : PASS, chiffres et durées cités (< 1 s sur 1692², < 2 s sur IC 405). Commit.
- **Fait (2026-12-23)** : PASS, mêmes ΣO/ΣHa que la sonde. IC 405 → Orange v3 (0,163 ; 1,25 s) ; SH2-142 → Classique (0,264 ; 0,09 s) ; empilement SH2-142 → Classique (0,212 ; 0,30 s) avec l'avertissement « Fond élevé (médiane 0,029) ». Hors test : master Sh2-132 → Classique (0,353 ; 1,17 s), sans avertissement.

### 3. Dialogue
- Ligne d'analyse sous « Préréglage » : `analysisLabel` (Label riche, retour à la ligne), bouton `analyzeButton` « Analyser », bouton `suggestButton` « Appliquer : <préréglage> ».
- `analyze()` : calcule `this.analysis = { viewId, result }` et met la ligne à jour. Appelé par le bouton et par `preview()` quand l'analyse manque pour la vue courante.
- `viewList.onViewSelected` efface l'analyse (texte « Analyse au premier aperçu, ou bouton Analyser »).
- `suggestButton` visible seulement si le conseil existe et diffère de `state.preset` ; un clic fait comme la liste des préréglages (`resetTo`, mise à jour de `presetCombo`), puis relance l'aperçu s'il y en avait un.
- **Tests d'abord**, dans `test_dialog.js` : « dialogue : Analyser sans aperçu » (recadrage IC 405 → ligne remplie, conseil Orange v3, bouton masqué en Orange v3 et visible en Classique) ; « dialogue : analyse à l'aperçu » (ligne remplie par `preview()`, effacée au changement de vue) ; « dialogue : appliquer le conseil » (Classique choisi, conseil Orange v3, clic → `state.preset` = orangeV3 et liste à jour). Le recadrage d'IC 405 doit garder le conseil Orange v3 : à vérifier au premier essai, sinon tester sur le master entier.
- → **vérifier** : suite rapide PASS. Puis l'utilisateur essaie depuis le menu : Analyser sur SH2-142 et sur IC 405, puis aperçu et bouton de conseil. Commit.
- **Fait (2026-12-23)** : un seul test de dialogue, « dialogue : analyse de la cible », couvre les trois cas prévus. Il utilise le master entier de SH2-142 : dans le recadrage d'IC 405, la nébuleuse remplit le champ et l'analyse ne conseille rien (« champ rempli » ajouté à l'avertissement). Les deux boutons sont empilés à droite du texte ; le dialogue grandit au besoin. Suite rapide : 49 PASS ; `run_sh2142` et `run_ic405` PASS, chiffres inchangés.

### 4. Suite du chantier Classique NBN
L'étape 8 de `2026-12-22-classique-nbn-plan.md` (README et PDF) décrit aussi l'analyse : principe, seuils provisoires, table des mesures, avertissement sur l'entrée.
- **Fait (2026-12-23)** : README, section « Analyse de la cible » ; PDF, § 7.

## Risques et parades

| Risque | Parade |
|---|---|
| Recadrage de test (600 px) trop nébuleux : médiane = nébuleuse, détection faussée | Vérifier au premier essai ; sinon tester le dialogue sur le master entier. |
| Bruit synthétique trop régulier (MAD nul, comme à l'étape 3 du chantier NBN) | Bruit gaussien explicite dans les images de test. |
| Lecture lente des grandes images | Échantillonnage ligne par ligne ; durée mesurée à l'étape 2. |
