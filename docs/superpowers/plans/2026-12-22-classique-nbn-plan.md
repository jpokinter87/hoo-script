# Classique refait avec NarrowbandNormalization : plan d'implémentation

Spécification : `docs/superpowers/specs/2026-12-22-classique-nbn-design.md`, validée par l'utilisateur le 2026-12-22.

## Faits vérifiés avant le plan (2026-12-22)

- **Script NBN d'AstroWizard**, lu dans `starless.xisf` :
  ```
  var P = new NarrowbandNormalization;
  P.palette = NarrowbandNormalization.Palette_HOO;
  P.lightness = NarrowbandNormalization.Lightness_Off;
  P.blendMode = NarrowbandNormalization.Blend_Mode1;
  P.haBlend = 0.529; P.scnr = 0; P.o3Boost = 2; P.s2Boost = 1;
  P.shadowpoint = 1; P.highlightReduction = 1.584; P.brightness = 0.872;
  ```
  Énumérations (`describe_process`) : Palette_HOO = 0, Blend_Mode1 = 0, Lightness_Off = 0.
- **Étage A actuel** (`HOO.stageA`) : la copie RGB étirée par MAS est passée dans `HOO.removeStars(rgb, true)`. SXT laisse cette copie sans étoiles (unscreen), puis elle est fermée par le `finally` (`temps`). Pour garder `RGB_sl`, il suffit de la retirer de `temps` et de la mettre dans `out`. `HOO.disposeChannels` la fermera avec le reste.
- **Modèle des réglages** : `HOO.PARAMS` (curseurs et cases), `presetParams`, `matchPreset`, `toProcessParams`, `settingsKeys`, `settingType`, `loadSettings`. La clé `method` est une chaîne : `settingType` doit la traiter comme `preset` (UCString).
- **Tests qui citent l'ancien Classique** : `test_stageB.js` (`test_classic`), `test_settings.js` (lignes 12-13, 28, 66-73) et `test_dialog.js` (lignes 28-29, 38, 68).

## Méthode

Elle est la même que dans le plan initial : test d'abord, puis vérification par la suite rapide (voir `.claude/reprise.md`, « Vérification »), un commit par étape et la mise à jour du fichier de reprise. On attend « Oui, passe à l'étape N » entre deux étapes.

Règles :
- ne toucher à aucune vue de l'utilisateur (`SH2_142_master`, `ImageBlend`, `starless`, `stars`, et toute vue IC 405 ouverte) ;
- les fichiers de `traités/` ne sont ouverts qu'en lecture et ne sont jamais enregistrés ;
- chaque test ferme ce qu'il ouvre.

## Étapes

### 1. Clé `method` et branche de `stageB`
- `HOO.PRESETS.orangeV3.method = "formulas"`. Le préréglage `classic` est remplacé par un préréglage NBN, avec `method: "nbn"` et les valeurs de départ de la spécification (réglages NBN d'AstroWizard, `kNc`, `contrastC`, `satC` 1, `hueHa` 0, `skyC` 0, `nxtRGB` 0,7).
- `HOO.stageB` délègue à `HOO.stageBFormulas` (le code actuel, inchangé) ou à `HOO.stageBNbn` (pour l'instant, une erreur explicite « mode NBN non encore disponible »). Une méthode inconnue lève une erreur.
- `settingType("method")` rend UCString. `matchPreset` exige le même `method`.
- **Tests d'abord** :
  - `test_stageB` : `test_classic` est retiré. On ajoute `test_method` : Orange v3 donne toujours les mêmes rapports B/R et G/R, et une méthode inconnue lève l'erreur ;
  - `test_settings` : `presetParams("classic").method === "nbn"`, et Orange v3 n'est pas reconnu si on change seulement `method`.
- → **vérifier** : suite rapide PASS (hors dialogue, adapté à l'étape 6), et Orange v3 inchangé. Commit.

**Résultat (2026-12-22).** La suite rapide passe : 28 PASS (« classic » remplacé par « mode de composition »). Seules les 4 vues de l'utilisateur restent ouvertes. Le code des formules a seulement été déplacé dans `HOO.stageBFormulas`, sans modification, et les tests Orange v3 passent. `run_ic405` est relancé à l'étape 7.

Écarts avec le plan :
- `nxtRGB` passe à l'étape 2, qui l'utilise : c'est un réglage de l'étage A (`DEFAULTS_A`).
- `method` n'est pas mémorisé dans les réglages, car il découle toujours du préréglage d'origine (`state.preset`, gardé aussi en « Personnalisé »). `settingType` ne change donc pas.
- Les deux lignes de `test_dialog` liées à l'ancien Classique (gO = 1) sont adaptées dès maintenant, pour garder la suite au vert.
- L'assertion « Orange v3 avec method = nbn → Personnalisé » a été retirée, car elle était mal posée. Tant que les réglages NBN ne sont pas dans `HOO.PARAMS` (étape 6), ce jeu est identique à Classique. Le cas réel, Classique non confondu avec Orange v3, est couvert par « Classique reconnu ».
- `HOO.stageBNbn` lève « mode NBN non encore disponible » jusqu'à l'étape 3. D'ici là, l'aperçu et « Appliquer » en Classique affichent cette erreur.

### 2. `RGB_sl` dans l'étage A et `nxtRGB`
- On garde la copie RGB sans étoiles (`out.RGB_sl`), puis on y applique NXT avec `p.nxtRGB` (détail 0,15), **uniquement en mode NBN**. Le mode formules ne paie ainsi aucun NXT de plus.
- Le cache de l'aperçu garde `RGB_sl`. L'étage A est relancé si `method` ou `nxtRGB` changent.
- **Tests d'abord** (`test_stageA`) :
  - `RGB_sl` existe, en couleur, à la taille du Hα ;
  - il a moins de flux que la copie avec étoiles dans les 0,1 % les plus brillants ;
  - après `disposeChannels`, aucune vue ne reste ouverte.
- → **vérifier** : PASS, avec le temps de l'étage A noté dans les deux modes. Commit.

**Résultat (2026-12-22).** La suite rapide passe : 28 PASS, et seules les 4 vues de l'utilisateur restent ouvertes. Recadrage IC 405 : centile 99,9 de `RGB_sl` à 0,149, contre 0,689 une fois les étoiles remises en screen ; rugosité 3,18e-3, puis 1,13e-3 après NXT. Master SH2-142 en pleine résolution (1692²) : étage A 19,8 s, NXT de l'entrée NBN 2,9 s, deuxième appel en cache 0 s.

Écart avec le plan : le NXT de `RGB_sl` ne se fait pas dans l'étage A. Il se fait dans `HOO.nbnInput(ch, p)`, une copie débruitée calculée au premier besoin et gardée dans `ch.RGB_n`. Elle n'est recalculée que si `nxtRGB` change. Ainsi, l'étage A ne dépend pas du mode, et l'aperçu passe d'un préréglage à l'autre sans relancer l'étage A, comme le demande la spécification. Orange v3 ne paie aucun NXT de plus. `nxtRGB` (0,7) est rangé dans `DEFAULTS_A`, mais pas dans `STAGE_A_KEYS`. Le tableau `temps` de l'étage A, devenu inutile, a été retiré.

### 3. Étage B en mode NBN
`HOO.stageBNbn(ch, p)`, sur une copie de `RGB_sl` :
1. Point noir `noirC = m_L + kNc·s_L` (on peut l'imposer avec `noirC_on`/`noirC_val`, ajouté à `MANUAL_THRESHOLDS`), puis courbe de contraste `contrastC` (MTF ou CurvesTransformation à un point).
2. NarrowbandNormalization avec les réglages `nbn*`.
3. Saturation `satC` et rotation de teinte `hueHa` (CurvesTransformation, canaux S et H).
4. Ciel : piédestal `skyC` (R, G, B) par PixelMath, s'il n'est pas nul.
5. Passes LHE existantes (`HOO.lhe`, rayons à l'échelle).

Le résultat a la même forme qu'en mode formules : `{window, thresholds}`, avec `thresholds.noirC`. `HOO.addStars` ne change pas.

Avant le code, on relit `describe_process` pour `NarrowbandNormalization`, `CurvesTransformation` et `ColorSaturation` (noms exacts, plages) et on reporte les résultats ici.

- **Tests d'abord** (`test_stageB`, sur un RGB synthétique injecté comme `RGB_sl`) :
  - une zone « Hα » (R fort, G = B faibles) reste rouge, avec une teinte inférieure à 45° ou supérieure à 330° ;
  - une zone « OIII » (G = B forts) sort bleutée (teinte entre 180° et 250°) ;
  - un fond uniforme au niveau m_L + kNc·s_L sort à skyC près ;
  - `hueHa` = +5 déplace la teinte de la zone Hα d'environ +5° ;
  - aucune vue temporaire ne reste ouverte.
- → **vérifier** : PASS, avec la durée de l'étage B sur l'aperçu de SH2-142 (< 1 s). Commit.

**`describe_process` (2026-12-22).**
- `NarrowbandNormalization` : `palette`, `lightness`, `blendMode`, `haBlend` (0,6 par défaut), `o3Boost`, `s2Boost`, `shadowpoint`, `highlightReduction`, `brightness`, `scnr`. Constantes : Palette_HOO 0, SHO 1, HSO 2, HOS 3 ; Lightness_Off 0, Preserve 1, Ha 2, OIII 3, SII 4 ; Blend_Mode1 0, Mode2 1, Mode3 2.
- `CurvesTransformation` : courbes `R G B K A L a b c H S`, chacune avec son type d'interpolation `<x>t` (CubicSpline 0, Linear 1, AkimaSubsplines 2).
- `ColorSaturation` : `HS` (courbe saturation selon la teinte), `HSt`, `hueShift` (décalage de l'axe des teintes de la courbe, pas de l'image).

**Résultat (2026-12-22).** La suite rapide passe : 31 PASS (les 28 d'avant, plus « NBN : couleurs », « NBN : ciel et point noir » et « NBN : teinte et saturation »). Seules les 4 vues de l'utilisateur restent ouvertes. Sur le RGB synthétique, le Hα sort à 31,7° et l'OIII à 214,2°, et `hueHa` +5 donne +4,56°. Aperçu de SH2-142 (846 px), préréglage Classique : étage B 0,29 s avec l'entrée NBN en cache. Le premier appel prend 1,48 s, car il inclut le NXT de l'entrée, fait une seule fois. Le rendu, non calibré, montre la forme et le grand cœur bleu, mais presque pas de Hα rouge : c'est l'objet de l'étape 5.

Écarts avec le plan :
- `noirC` **n'est pas encore ajouté à `MANUAL_THRESHOLDS`**. Le dialogue (`apply()`) lit `t[name]` pour chaque seuil de cette liste, et les deux modes ne rendent pas les mêmes seuils : l'ajout ferait planter « Appliquer » dans les deux modes. Il se fera à l'étape 6, avec des seuils propres à chaque mode. D'ici là, `p.noirC` numérique impose le point noir, avec la même convention que `HOO.thresholds`.
- **Contraste** : pas de CurvesTransformation, mais un terme dans le PixelMath du point noir, `x + contrastC·x(1 − x)(2x − 1)`. Il est monotone pour |contrastC| ≤ 1 et fixe 0, ½ et 1 : contrastC > 0 assombrit le bas (ciel) et éclaircit le haut. Une seule passe, sans courbe à construire.
- **Saturation, teinte et ciel** : un seul PixelMath (`HOO.nbnColorExprs`), sans CurvesTransformation. La courbe H de CurvesTransformation ne peut pas faire tourner les teintes du Hα, qui sont à cheval sur 0°/360°. La teinte tourne autour de l'axe des gris d'un angle `hueHa`, avec un poids w = min(1, 3·(R − max(G, B))/R) : plein sur le Hα, nul sur l'OIII et les gris (vérifié : l'OIII bouge de moins de 1°). La saturation `satC` agit autour de la moyenne des canaux, comme pour les étoiles. Le ciel vaut `skyC + (1 − skyC)·x`. Ce PixelMath est sauté quand ces réglages sont neutres.
- Luminance des statistiques : Rec. 709 (`HOO.LUMA`), comme l'étirement d'AstroWizard.

### 4. Mesures de la référence et test `run_sh2142.js`
- `tests/measure_hoo.js` contient la fonction `hooMeasures(view, step)`, qui reprend le code des mesures de la spécification : luminance Rec.709, HSV, ciel au centile 30 de L, Hα et OIII brillants, répartition blanc/rouge/bleu, écrêtage hors étoiles.
- **Test d'abord** : sur `traités/starless.xisf`, ouvert en lecture seule puis fermé, `hooMeasures` doit redonner les valeurs du tableau de la spécification (0,069 ; 11,6° ; 213,5° ; 32/31/37 %). Cela valide le code de mesure.
- `tests/run_sh2142.js` : `HOO.process` en pleine résolution sur `output/sh2-142_crop_gc_spcc_bxt_nxt_linear.xisf`, préréglage Classique, `keepStarless`. On compare les mesures aux tolérances, puis on produit une planche côte à côte avec `SH2-142_S50Pro_6H05_PI.jpg`. Les vues créées sont ensuite fermées.
- → **vérifier** : la mesure de la référence est reproduite. On note le premier écart du script, qui n'est pas encore calibré. Commit.
- **Résultat (2026-12-22)** :
  - `test_measure_ref` PASS : ciel L 0,069 (médiane 0,074), RGB 0,055/0,066/0,093 ; Hα 11,6°, s 0,35, L 0,44 ; OIII 213,5°, s 0,33, L 0,52 ; 32/31/37 %. **Précision de la définition** : un pixel L > 0,3 de saturation < 0,18 est « blanc » et sort des statistiques Hα/OIII ; la teinte Hα est une médiane ramenée autour de 0°. Sans cette exclusion : Hα 14,5°, s 0,28.
  - `run_sh2142` (33 s), premier écart, échec attendu : ciel L 0,049, RGB 0,041/0,042/0,043 (gris, pas bleu nuit) ; **aucun pixel rouge** (Hα NaN, 21/0/79 %) ; OIII 213,2°, s 0,24, L 0,38 ; écrêtage 0 %. Planche `pixinsight/agentic/scratch/sh2142_classic_step4_board.jpg` : forme et voile bleu présents, ni orange ni rouge, nébuleuse terne.

### 5. Calibrage sur SH2-142
- On ajuste les valeurs par défaut de Classique (`kNc`, `contrastC`, `satC`, `hueHa`, `skyC`, `nxtRGB`, quantités LHE, réglages NBN si nécessaire) jusqu'à respecter toutes les tolérances. Le calibrage se fait sur l'aperçu pour itérer vite, puis la validation en pleine résolution.
- **Décision du repli** : si MAS ne permet pas d'atteindre le ciel visé et la répartition blanc/rouge/bleu, on code l'étirement statistique lié d'AstroWizard (formule de l'historique, médiane cible réglable, sur une copie linéaire passée dans SXT). La décision et sa raison sont notées dans la section « Décisions » de la spécification.
- Les valeurs retenues sont notées en commentaire du préréglage.
- → **vérifier** : `run_sh2142` PASS, avec les chiffres cités. On **soumet la planche côte à côte à l'utilisateur** (critère décisif). Commit après son avis.
- **Résultat (2026-12-22)** : repli de l'étirement retenu, poids de `hueHa` corrigé, saturation bornée (spécification, section « Décisions »). Suite rapide 33 PASS. `run_sh2142` PASS en 29 s : ciel 0,065 ; Hα 13,9° s 0,35 L 0,39 ; OIII 213,3° s 0,33 L 0,49 ; 36/29/35 % ; écrêtage 0,086 %. Planche `pixinsight/agentic/scratch/sh2142_classic_step5_board.jpg`. Outils de calibrage (hors dépôt) : `pixinsight/.claude/sh2142/calib_nbn.js`.

### 6. Dialogue
- Les groupes dépendent du mode. Chaque entrée de `HOO.PARAMS` reçoit un champ `modes` (par défaut les deux). Groupes ajoutés : « NarrowbandNormalization » et « Couleur ». En mode NBN, on masque les groupes « Seuils » (sauf `kNc` et le seuil manuel `noirC`) et « Couleurs (B) ».
- `applyLevel()` tient compte du mode et du niveau. Le niveau simplifié en mode NBN reprend la liste de la spécification.
- Changer de préréglage change le mode. Toucher un réglage passe à « Personnalisé » en gardant le mode.
- **Version des réglages** : la clé `settingsVersion` vaut 2. `loadSettings` voit une version absente ou inférieure et un préréglage mémorisé `classic`, et repart alors de `presetParams("classic")`, avec le niveau `expert` mémorisé.
- **Tests d'abord** :
  - `test_settings` : migration d'un jeu v1 (ancien Classique) vers les nouvelles valeurs, sans erreur ; aller-retour v2 de `method` ;
  - `test_dialog` : les lignes Classique sont réécrites. En mode NBN, les groupes formules sont masqués et les groupes NBN visibles, dans les deux niveaux. « Appliquer » en Classique est comparé à `HOO.process` avec une tolérance. La hauteur du dialogue suit.
- → **vérifier** : suite rapide PASS. Puis l'utilisateur essaie depuis le menu sur SH2-142 : bascule des préréglages, aperçu, Appliquer. Commit.
- **Fait (2026-12-22)** :
  - `HOO.DEFAULTS_NBN` porte les réglages du Classique ; les deux préréglages en héritent (inutilisés en mode formules), pour que chaque curseur ait une valeur. Classique = Orange v3 + `method: "nbn"`.
  - `HOO.PARAMS` : champ `modes`, `HOO.paramInMode(d, method)`. Groupes N (NarrowbandNormalization : `nbnTarget`, `nxtRGB`, `nbn*`) et K (Couleur : `contrastC`, `satC`, `hueHa`, `skyC*`), `kNc` dans T. Plages NBN relevées dans PixInsight : haBlend 0–1, o3Boost 0,5–2, shadowpoint 0–1, highlightReduction 0,5–2, brightness 0,5–2, scnr 0–1.
  - **Écart** : en mode NBN, on masque aussi les réglages de l'étage A sans effet dans ce mode (`kLeak`, `nxtHa`, `nxtO`, `nxtOn`, `nxtOnDetail`, `sigma*`). Les réglages MAS et la région de fond restent : ils étirent les étoiles.
  - Seuils par mode : `HOO.MANUAL_THRESHOLDS_BY_MODE`, `HOO.thresholdNames(method)` ; `noirC` imposable en NBN ; une ligne de seuil par mode dans le dialogue (`thresholdRows`).
  - `HOO.SETTINGS_VERSION` = 2 (clé `settingsVersion`). Version absente ou < 2 avec le Classique mémorisé : `presetParams("classic")` + niveau expert mémorisé.
  - **Bug trouvé** : `adjustToContents()` fixe la taille minimale à la taille atteinte, donc le dialogue ne rétrécissait jamais. Corrigé par `fitToContents()` (`setVariableSize()` puis `adjustToContents()`), testé par « dialogue : hauteur selon le mode ». Constat non corrigé : en expert, tous groupes ouverts, le dialogue (≈ 970 px) dépasse un écran de 917 px.
  - Suite rapide : **38 PASS** en 56 s.

### 7. Non-régression
- `run_ic405` sur Orange v3 : « PASS IC 405 reproduit la v3 », avec les mesures des étapes 6 à 9 du plan initial.
- IC 405 en Classique : planche JPEG soumise à l'utilisateur (Hα rouge, cœur OIII bleuté visible, ciel sombre). Contrôle visuel seulement.
- Fidélité de l'aperçu en mode NBN sur SH2-142 : teinte du Hα à ± 3° de la pleine résolution réduite.
- → **vérifier** : chiffres cités. Commit.
- **Fait (2026-12-22)** :
  - `run_ic405` (Orange v3) : PASS en 184 s, chiffres identiques à l'étape 9 du plan initial (teinte Hα 31,7/31,7 ; ciel 0,0898/0,0898 ; cœur 243,1/243,5 ; L Hα 0,350/0,346 ; L cœur 0,648/0,641 ; écrêté 0 %).
  - IC 405 en Classique (244 s) : Hα 13,4°, ciel L 0,056, cœur 213,2°, L Hα 0,330, L cœur 0,540, écrêté 0,002 %, noirC 0,145. **Écart** : nébuleuse surtout bleue, Hα rouge sombre en bordure, ciel bleu nuit : le Classique, calibré sur SH2-142 (riche en OIII), exagère l'OIII d'IC 405. Accepté par l'utilisateur : « chaque cible a son réglage privilégié ».
  - Fidélité de l'aperçu NBN sur SH2-142 (1/2, 846 px) : teinte Hα 14,1° contre 13,8° (écart 0,3°) ; étage B 5,2 s au premier appel (entrée NBN comprise).
  - **Bug du harnais** : `calibPrepare` laissait ouverte la vue `RGB_lin` de l'étage A (ajoutée à l'étape 5). Corrigé dans `tests/calib_ic405.js` ; vérifié : aucune vue ne reste après `calibCleanup`.

### 8. README et PDF
- README : les deux modes, les nouveaux réglages, le contrat d'entrée (master nettoyé, pas un empilement brut).
- PDF : une section « Classique (NBN) » illustrée sur SH2-142 (`tests/tools/make_pdf.py`, figures réelles). Les figures d'IC 405 restent inchangées.
- On relance toute la suite, puis `run_ic405` et `run_sh2142`.
- → **vérifier** : toute la suite PASS, avec la sortie citée. Commit final.
- **Fait (2026-12-23)** : README et PDF (11 pages) décrivent les deux préréglages et l'analyse de la cible. Figures de SH2-142 : `tests/tools/figures_sh2142.js`. L'ancienne figure 13 (ancien Classique sur IC 405) est retirée ; les autres figures d'IC 405 sont inchangées (régénérées et comparées : écart moyen ≤ 0,04 niveau sur 255). Suite non relancée après la documentation, `src/` étant identique à celui vérifié à l'étape 3 de l'analyse : 49 PASS, `run_ic405` et `run_sh2142` PASS.

## Risques et parades

| Risque | Parade |
|---|---|
| NBN sensible au fond d'entrée (MAS ≠ AstroWizard) | Repli de l'étirement statistique, décidé à l'étape 5 |
| Classique trop taillé pour le Wizard | Contrôle sur IC 405 à l'étape 7 |
| Étage A plus long en mode NBN (NXT sur RGB) | Temps mesuré à l'étape 2, NXT seulement en mode NBN |
| Réglages mémorisés de l'ancien Classique | Version des réglages et migration (étape 6) |
| Dialogue trop haut ou mal redimensionné | `applyLevel()` et contrôle de la hauteur dans `test_dialog` |
| Mesures non reproductibles (SXT, NXT) | Tolérances, jamais d'égalité exacte |
