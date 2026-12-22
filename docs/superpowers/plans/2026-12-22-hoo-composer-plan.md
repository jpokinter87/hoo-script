# HOO Composer : plan d'implémentation

Spécification : `docs/superpowers/specs/2026-12-22-hoo-composer-design.md`, validée le 2026-12-22.

## Faits vérifiés avant le plan (PI 1.9.5, `describe_process`, 2026-12-22)

| Process | Paramètres utiles |
|---|---|
| `MultiscaleAdaptiveStretch` | `targetBackground`, `aggressiveness`, `dynamicRangeCompression`, `contrastRecovery`, `contrastRecoveryIntensity`, `scaleSeparation`, `saturationEnabled`, `backgroundROIEnabled`, `backgroundROIX0/Y0/Width/Height` |
| `StarXTerminator` | `stars` (sortie des étoiles), `unscreen`, `overlap`, `ml_version` |
| `NoiseXTerminator` | `denoise`, `detail`, `iterations`, `ml_version` |
| `LocalHistogramEqualization` | `radius`, `slopeLimit`, `amount`, `histogramBins`, `circularKernel` |

## Écart à la spécification

Le code est réparti en deux fichiers au lieu d'un seul :
- `src/HOOCore.js` : les calculs, sans interface. Les tests le chargent par l'option `include` du connecteur.
- `src/HOOComposer.js` : `#feature-id`, `#include "HOOCore.js"`, le dialogue et `main()`.

L'utilisateur installe toujours un seul script.

## Méthode de test

PJSR n'a pas de cadre de test. On utilise donc `tests/assert.js`, qui fournit `assertNear` et `assertTrue`, lèvent une exception en cas d'échec et font afficher « PASS nom ».

On lance chaque fichier de test avec `run_pjsr` (`include` : assert.js, HOOCore.js, le fichier de test). Un test « échoue » quand l'exception remonte dans la sortie.

Les tests travaillent sur de petites images synthétiques, créées puis fermées par le test. Le test d'IC 405 travaille sur le vrai master.

Règle : ne jamais toucher aux 4 vues NGC 474 ouvertes dans PixInsight. Chaque test ferme ce qu'il ouvre.

## Étapes

### 1. Squelette et outillage de test
- `README.md` minimal, `src/HOOCore.js` vide avec l'objet `HOO = {}`, `tests/assert.js`.
- `tests/test_smoke.js` crée une image RGB de 64 × 64, appelle `HOO.version()`, puis ferme l'image.
- → **vérifier** : `run_pjsr` affiche « PASS smoke », et `list_open_images` montre seulement les 4 vues NGC 474.
- Commit.

### 2. Statistiques robustes et seuils automatiques
- `HOO.robustStats(image, canal)` renvoie `{m, s}`, avec m = médiane et s = 1,4826 × MAD (fonctions natives `Image.median()` et `Image.MAD()`). On ajoute `HOO.percentile(image, p)`.
- `HOO.thresholds(chans, params)` renvoie noirHα, blancHα, seuilO, porteO et largeurO, en appliquant les formules k·s de la spécification. Il existe un mode manuel par seuil.
- **Test d'abord** (`test_stats.js`) : sur une image de bruit gaussien connu (m = 0,1, σ = 0,01, générée avec PixelMath et un germe fixe), m doit valoir 0,1 ± 0,002 et s 0,01 ± 0,001. Le percentile 99,9 d'une rampe linéaire doit valoir 0,999 ± 0,002.
- → **vérifier** : PASS. Commit.

### 3. Étage A : canaux
`HOO.stageA(view, params, {scale})` renvoie un objet de vues cachées :
`{Ha, O, Ha_sl, O_sl, O_n, O_smooth, starsRGB}`.

La chaîne :
1. Extraction avec PixelMath, sur une copie de l'image.
2. Fuite : `fond_Hα` est la médiane du Hα linéaire.
3. MAS, avec la saturation désactivée et une région de fond optionnelle.
4. SXT : `stars = false` sur Hα et OIII. Sur le RGB étiré, `stars = true` pour récupérer la vue d'étoiles.
5. NXT, si le module est présent. Les débruitages pour `O_n` et pour `O_sl` sont distincts, comme dans la recette : 0,7 pour O_sl et 0,95 avec détail 0,1 pour O_n.
6. Convolutions gaussiennes de σ 12 et σ 2,5, avec `Convolution`, multipliées par `scale` pour l'aperçu.

Exigences :
- `processEvents()` avant chaque process lent.
- Vérifier `console.abortRequested`.
- Un `try`/`finally` ferme toutes les vues temporaires si le calcul échoue ou est annulé.

`HOO.disposeChannels(ch)` ferme les vues du cache.

**Test** (`test_stageA.js`), sur un recadrage de 600 × 600 px du master IC 405 autour d'AE Aurigae :
- toutes les vues existent ;
- elles ont la bonne taille ;
- le fond médian de Hα est à 0,12 ± 0,02 ;
- Hα_sl est plus sombre que Hα sur les étoiles (moins de flux dans les 0,1 % les plus brillants) ;
- après `disposeChannels`, aucune vue supplémentaire n'est ouverte.

→ **vérifier** : PASS, et le temps mesuré est noté. Commit.

### 4. Étage B : composition
`HOO.stageB(ch, params)` construit la vue HOO sans étoiles :
- PixelMath, avec les expressions de la spécification, générées à partir des paramètres ;
- les seuils viennent de l'étape 2 ;
- puis les passes de LHE, dont le rayon est multiplié par `scale`.

`HOO.PRESETS` contient `orangeV3` et `classic`.

**Tests d'abord** (`test_stageB.js`), avec des canaux synthétiques uniformes injectés à la place de l'étage A :
- *classic*, avec h = 0,5 et O_g = 0 : on doit obtenir R > 0 et G = B = 0 (± 1e-4) ;
- *orangeV3*, avec O_g = 0 : B/R = 0,07 ± 0,01 et G/R = 0,56 ± 0,02 hors piédestal ;
- *orangeV3*, avec un O_g fort et h fort : le bleu est atténué de 40 % ;
- les expressions générées ne contiennent ni `NaN` ni de division par zéro (largeurO > 0 est forcé).

→ **vérifier** : PASS. Commit.

### 5. Étoiles et assemblage
- `HOO.addStars(hooView, starsView, {sat, f})` : désaturation autour de la moyenne, puis recombinaison en screen.
- `HOO.process(view, params)` enchaîne A → B → étoiles et nomme les vues `<id>_HOO`, plus `<id>_HOO_starless` en option. La source n'est jamais modifiée : son MD5 est comparé avant et après dans le test.
- Refus propre si l'image est en niveaux de gris, ou si SXT est absent.
- **Test** (`test_process.js`), sur le recadrage de 600 px :
  - les vues de sortie existent ;
  - la source n'a pas changé ;
  - une image en niveaux de gris lève l'erreur attendue ;
  - aucune vue temporaire ne reste ouverte.
- → **vérifier** : PASS. Commit.

### 6. Calibrage sur IC 405 (critère de succès 1)
- `tests/run_ic405.js` lance `HOO.process` en pleine résolution avec *orangeV3*, à partir de `output/ic405_gc_spcc_bxt_nxt_linear.xisf`. Il mesure la teinte médiane du Hα brillant, la luminance médiane du ciel, la teinte du cœur OIII et la part de pixels écrêtés hors étoiles.
- Les mêmes mesures sont prises sur `ic405_HOO_orange_v3.xisf`, pour obtenir la cible.
- On ajuste les valeurs par défaut de kN, kO, kG, wG et du percentile du point blanc jusqu'à respecter les tolérances de la spécification. Les valeurs retenues sont notées dans un commentaire de `PRESETS`.
- **Point d'attention** : la v3 avait été faite après une correction « sky offset » du rouge. Le fichier linéaire l'inclut-il ? À vérifier dans `target-info.md` (Processing log) avant de comparer. Sinon, l'écart de fond sera dû à l'entrée et non au script.
- → **vérifier** : les tolérances sont respectées, avec les chiffres cités. On produit un JPEG côte à côte (`save_preview`) et on le **soumet à l'utilisateur**. Commit.

### 7. Dialogue (sans aperçu)
`HOOComposer.js` :
- `#feature-id Utilities > HOOComposer` ;
- choix de la vue cible ;
- sélecteur de préréglage ;
- groupes repliables : Canaux (A), Seuils, Couleurs (B), Contraste, Étoiles, Sortie ;
- curseurs `NumericControl`. Tout changement fait passer le préréglage à « Personnalisé » ;
- boutons « Valeurs par défaut », « Appliquer » et « Fermer » ;
- les réglages sont mémorisés avec `Settings`, sous la clé `HOOComposer/`.

Faits appris en réalisant l'étape (2026-12-22) :
- PixInsight 1.9.5 exécute `run_pjsr` sur le **runtime V8**. Le dialogue est donc écrit pour V8 : `#engine v8`, `class HOODialog extends Dialog`, aucun `#include <pjsr/*.jsh>`, et des constantes `TextAlignment.*`, `StdIcon.*`, `DataType.*`. `NumericControl` et `SectionBar` y sont natifs. L'ancien patron `__base__` échoue (« class constructor cannot be invoked without 'new' »). Voir la documentation `/opt/PixInsight/doc/docs/PJSR/PJSR.html`, section 9.
- Le contrôle `ImageView`, décrit dans cette documentation, **n'existe pas** dans la 1.9.5. C'est à prendre en compte pour l'aperçu (étape 8).
- Le modèle des réglages (`HOO.PARAMS`, `presetParams`, `matchPreset`, `toProcessParams`, `saveSettings`, `loadSettings`) est dans `HOOCore.js`, testé par `tests/test_settings.js`.
- Le dialogue se teste sans être affiché. `node tests/tools/bundle.js src/HOOComposer.js tests/build/HOOComposer.bundle.js` résout `#define` et `#include` et retire `main();`. `tests/test_dialog.js` construit ensuite le dialogue, simule les actions et compare « Appliquer » à `HOO.process`.
- `HOO.process` n'est pas strictement reproductible, à cause de SXT et NXT. Mesuré sur le recadrage : écart maximal de 0,008, seuils identiques à 1e-6 près. Les comparaisons se font donc avec une tolérance.

→ **vérifier** : l'utilisateur lance le script depuis le menu après l'avoir installé (*Feature Scripts > Add* sur `src/`). Le résultat « Appliquer » sur IC 405 est identique à celui de l'étape 6 (même mesure). Les réglages sont relus après fermeture puis réouverture. Commit.

**Résultat (2026-12-22, validé par l'utilisateur).** L'utilisateur a installé le script et l'a lancé depuis le menu. Il a appliqué « Orange v3 » au master IC 405 en 182,6 s, et les réglages ont bien été relus à la réouverture. Mesures de `LP_HOO_starless` contre la v3 : teinte du Hα 31,7° / 31,7° ; ciel 0,0898 / 0,0898 ; cœur 243,1° / 243,5° ; L Hα 0,350 / 0,346 ; L cœur 0,648 / 0,641 ; écrêtage 0 %. Les 6 contrôles passent, avec des valeurs identiques à celles de l'étape 6.

Ce que l'essai a appris : le dialogue est **modal**. Tant qu'il est ouvert, PixInsight est inaccessible, car selon la documentation PJSR, les dialogues modaux sont aujourd'hui la seule interface possible pour un script. Pour régler, on fait donc soit « Appliquer », « Fermer » puis réouverture, soit l'aperçu de l'étape 8.

### 8. Aperçu
- Sur une copie réduite à 1200 px au plus (`IntegerResample` ou `Resample`), on lance `stageA` avec `scale = 1200 / largeur`. Le résultat est gardé en cache, et marqué invalide si un réglage de l'étage A change.
- Le bouton « Aperçu » lance `stageB` et `addStars` sur ce cache, puis convertit le résultat en `Bitmap` pour l'afficher dans un `ScrollBox`, avec deux modes : ajusté à la fenêtre ou 1:1.
- Repli prévu par la spécification : si le `ScrollBox` pose problème, l'aperçu s'affiche dans une vue `HOO_preview` réutilisée.
- À la fermeture du dialogue, le cache est libéré.
- → **vérifier** :
  - l'étage B prend moins de 3 s (temps affiché dans la console) ;
  - la teinte du Hα de l'aperçu est à ± 3° de celle de l'image complète ;
  - aucune vue ne reste ouverte après fermeture.
- Commit.

**Résultat (2026-12-22, validé par l'utilisateur : « l'aperçu marche »).** Améliorations demandées à l'essai : un zoom dans l'aperçu, et deux niveaux de réglages (simplifié / expert). À spécifier avant l'étape 9.
- Écart avec le plan : la copie réduite **n'est pas** faite avant l'étage A. MAS s'adapte au bruit du fond, que la réduction diminue : sur une copie réduite d'abord, il étirait bien plus fort (médiane du Hα 0,232 contre 0,163), et le cœur OIII disparaissait. L'étage A étire donc en pleine résolution (MAS : 0,8 s par canal), puis réduit d'un facteur entier (`p.bin`, `HOO.binWindow`) avant SXT et NXT. Les rayons des flous suivent la réduction.
- Piste écartée : mettre à l'échelle le `scaleSeparation` de MAS ne changeait rien.
- Défaut trouvé et corrigé : `HOO.lhe` ramenait le rayon à 8 px, alors que LHE refuse moins de 16 px (erreur à l'échelle 1/7, et en pleine résolution avec le curseur au minimum). Plancher à 16 px, curseurs LHE à 16 px au moins.
- API : `HOO.previewUpdate(cache, srcView, params, maxSize)` rend `{window, thresholds, scale, timeA, timeB}` ; `HOO.disposePreview(cache)`. Dialogue : bouton « Aperçu », case « Ajuster à la fenêtre » (sinon 1:1 avec défilement), `ScrollBox` + `Bitmap` (`Image.render()`), cache libéré à la fermeture.
- Mesures (`tests/run_preview_ic405.js`, aperçu 616 × 1096, 1/7, face à la pleine résolution réduite de 7) : étage A 12 s, étage B 0,26 s ; teinte du Hα 31,7° / 31,7° ; ciel 0,0902 / 0,0915 ; L Hα 0,340 / 0,348. Cœur OIII un peu plus chaud dans l'aperçu : B − R −0,097 / −0,036, pixels bleutés 19 % / 36 % (OIII du cœur plus bas d'environ 0,004 après SXT et NXT sur l'image réduite). À l'œil, cœur bleu-gris présent, un peu plus chaud.
- La teinte médiane du cœur n'est pas un bon critère : le cœur est presque neutre et la médiane d'un angle bascule (24,9° pour l'aperçu, alors que l'image montre bien le bleu-gris).
- Suite rapide : 24 PASS. Pleine résolution inchangée : `run_ic405` PASS, mêmes mesures qu'aux étapes 6 et 7.

### 8 bis. Zoom de l'aperçu et niveaux de réglages
Voir la section « Améliorations demandées après l'étape 8 » de la spécification.
1. **Niveaux de réglages.** Test d'abord, dans `test_settings` et `test_dialog` :
   - exactement 8 réglages numériques marqués `simple`, plus `keepStarless` ;
   - en simplifié, les contrôles non marqués sont masqués, ainsi que le groupe « Canaux » ;
   - la bascule ne change ni l'état ni le préréglage reconnu ;
   - `expert` est mémorisé, et `matchPreset` l'ignore.

   Code : drapeau `simple` dans `HOO.PARAMS`, case « Mode expert », méthode `applyLevel()`, clé `expert` dans les réglages mémorisés.
2. **Zoom.** Le calcul des niveaux et de la position de défilement va dans des fonctions pures, testées : `zoomAt(niveau, point)` garde fixe le point sous la souris, et le défilement est borné. Ensuite : liste déroulante des niveaux, molette (`onMouseWheel`), glisser (`onMousePress`, `onMouseMove`, `onMouseRelease`), dessin à l'échelle du niveau.
3. → **vérifier** : suite rapide PASS. Puis l'utilisateur essaie depuis le menu : bascule simplifié / expert, zoom aux différents niveaux, molette et glisser. Commit.

### 9. Finitions
- README : installation, description des réglages, limites (entrée linéaire couleur seulement).
- Ajout demandé par l'utilisateur au lancement de l'étape (2026-12-22) : un PDF, `docs/HOO_Composer.pdf`, qui explique le concept et détaille les opérations, illustré par les images intermédiaires réelles sur IC 405 (`tests/tools/figures_ic405.js`, puis `tests/tools/make_pdf.py`).
- On relance tous les tests, puis le test d'IC 405.
- → **vérifier** : toute la suite PASS, avec la sortie citée. Commit final.

## Risques et parades

| Risque | Parade |
|---|---|
| Seuils automatiques faussés par un champ plein de nébulosité | Mode manuel par seuil (étape 2). Mesure de `m` en option sur une région de fond |
| SXT ou NXT lents en pleine résolution (minutes) | Message de progression. Annulation possible via `console.abortRequested` |
| Écart entre aperçu et image complète (rayons) | Mise à l'échelle des σ et des rayons LHE, contrôlée à l'étape 8 |
| Écart de l'entrée IC 405 (sky offset) | Point d'attention de l'étape 6 |
| PixInsight bloqué pendant un `run_pjsr` long | Utiliser `async: true` et `job_status` pour les étapes 3, 5 et 6 |
