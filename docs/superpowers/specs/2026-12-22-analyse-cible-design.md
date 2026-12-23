# Analyse de la cible et préréglage conseillé (spécification)

Date : 2026-12-22. Statut : validée par l'utilisateur le 2026-12-22, avec l'ajout d'un bouton « Analyser ».

## Contexte

Après l'étape 7 du chantier « Classique NBN », le Classique, calibré sur SH2-142 (riche en OIII), rend IC 405 presque tout bleu, alors qu'Orange v3 lui convient. L'utilisateur : « Je pense que chaque cible a son réglage privilégié. Peut-être le script pourrait-il procéder à une analyse rapide permettant d'orienter l'utilisateur vers le réglage le plus approprié ? »

**Choix de l'utilisateur (2026-12-22)**, posés un à un :
1. **Suggérer** : le dialogue affiche le préréglage conseillé et un bouton pour l'appliquer ; les réglages ne changent jamais d'eux-mêmes.
2. **Avec l'aperçu** : l'analyse se lance au premier aperçu d'une image, sans action de plus. **Ajout de l'utilisateur** : « ajoute tout de même un bouton Analyse pour le cas où l'aperçu ne serait pas lancé ».
3. **Contrôle de l'entrée** : le dialogue avertit, sans rien bloquer, quand le fond est anormalement haut (empilement brut avec piédestal, gradient non retiré).

## Mesures préalables (sonde hors dépôt, 2026-12-22)

Sonde `.claude/sh2142/target_probe.js`, sur les données **linéaires**, un pixel sur 4 en x et en y :
- fond : médiane et σ robuste (1,4826 · MAD) de R, et de O = (G + B)/2 − 0,22 · (R − médiane R) (OIII corrigé de la fuite du Hα, comme l'étage A) ;
- **nébuleuse** : pixels où R − médiane > 5 σR, hors 0,5 % les plus brillants de R (étoiles) ;
- **ΣO/ΣHa** : somme des excès d'OIII positifs sur somme des excès de Hα, dans la nébuleuse ;
- **part OIII** : part des pixels de nébuleuse où l'excès d'OIII dépasse 3 σO.

Les canaux de l'étage A sont étirés séparément par MAS, ce qui aplatit le rapport OIII/Hα (piège appris à l'étape 5) : l'analyse se fait donc sur la source linéaire.

| Données | Médiane R | Nébuleuse | ΣO/ΣHa | Part OIII | Préréglage préféré |
|---|---|---|---|---|---|
| IC 405, master propre | 1,9e-3 | 3,8 % | **0,163** | 18 % | Orange v3 (validé) |
| IC 405, empilement Seestar | 3,5e-2 | 2,4 % | 0,133 | 26 % | — |
| IC 434, empilement | 5,0e-2 | 0,7 % | 0,121 | 16 % | — |
| NGC 281, empilement | 3,4e-2 | 7,1 % | 0,140 | 33 % | — |
| SH2-142, master propre | 5,9e-4 | 9,6 % | **0,264** | 52 % | Classique (validé) |
| Sh2-132, master propre (ajout du 2026-12-23) | 1,3e-3 | 5,7 % | **0,353** | 48 % | Classique (calibré dessus) |
| SH2-142, empilement wizard | 2,9e-2 | 3,8 % | 0,212 | 43 % | — |
| SH2-142, empilement Seestar | 4,0e-2 | 4,6 % | 0,227 | 45 % | — |
| M27, empilement | 3,7e-2 | 2,8 % | 0,317 | 55 % | — |
| IC 59, empilement | 3,5e-2 | 2,6 % | 0,333 | 71 % | — |
| IC 1396A, empilement mosaïque | 3,6e-2 | 0,5 % | 0,312 | 58 % | — |
| NGC 1893, empilement mosaïque | 3,9e-2 | 0,1 % | 0,330 | 42 % | — |
| NGC 6992, empilement | 4,3e-2 | 0,0 % | — | — | — |

Les empilements (filtre SV220, en-tête « LP ») sont bruts : ni gradient retiré ni SPCC. Leurs valeurs sont indicatives, mais elles rangent les cibles comme la physique le laisse attendre (IC 405, IC 434, NGC 281 dominées par le Hα ; M27, IC 59, SH2-142 riches en OIII). **ΣO/ΣHa sépare les deux groupes** : ≤ 0,163 d'un côté, ≥ 0,212 de l'autre. La part OIII se recoupe (NGC 281 à 33 %, NGC 1893 à 42 %) : elle n'est qu'affichée. Sur les mosaïques et sur NGC 6992 (gradient fort, σR 10 fois plus grand), la nébuleuse détectée est quasi nulle : pas de conseil.

Seuls IC 405 et SH2-142 ont un préréglage validé par l'utilisateur : les seuils ci-dessous sont **provisoires** et le message le dit.

## Conception

### Calcul : `HOO.analyzeTarget(srcView, step)`
- Sur la vue source linéaire (jamais modifiée), un pixel sur `step` (4 par défaut) en x et en y, lu ligne par ligne.
- Rend `{ background: [mR, mG, mB], nebulaPct, oRatio, oShare, suggestion, confidence, warnings }`.
- `suggestion` : `"orangeV3"`, `"classic"` ou `null` ; `confidence` : `"nette"` ou `"faible"`.
- Règle (constantes dans `HOO.ANALYSIS`) :
  - `nebulaPct < 0,3 %` → `suggestion: null`, avertissement « trop peu de nébuleuse détectée (gradient, mosaïque ou cible faible) : choisissez à l'œil » ;
  - `oRatio ≤ 0,17` → Orange v3, nette ;
  - `oRatio ≥ 0,20` → Classique, nette ;
  - entre les deux → le plus proche, confiance faible (« les deux peuvent convenir »).
- Contrôle de l'entrée : médiane d'un canal > 0,01 → avertissement « Fond élevé (médiane 0,035) : empilement brut ? Le script attend un master nettoyé (gradient, SPCC, BXT, NXT). » Les masters propres mesurés sont ≤ 1,9e-3, les empilements ≥ 2,9e-2. Le conseil reste donné.
- Durée visée : < 1 s sur 1692² et < 2 s sur IC 405 (4318 × 7678).

### Dialogue
- Au premier aperçu d'une image, `preview()` appelle `HOO.analyzeTarget` et garde le résultat (`this.analysis`, avec l'id de la vue). Changer d'image l'efface ; les aperçus suivants ne relancent pas l'analyse.
- Sous la ligne « Préréglage », une ligne d'analyse (Label riche + bouton) :
  - texte, par exemple : « Analyse : OIII ≈ 0,26 × Hα (52 % de la nébuleuse) → **Classique** conseillé (seuils provisoires) » ; les avertissements suivent, en orange ;
  - bouton « Appliquer : Classique », visible seulement si le conseil diffère du préréglage choisi ; il passe par le même chemin que le choix dans la liste des préréglages, puis relance l'aperçu.
- Un bouton **« Analyser »** sur cette ligne lance l'analyse seule, sans aperçu (pour qui applique directement). Il relance aussi l'analyse si elle est déjà faite pour cette image (résultat identique, sans gêne).
- Avant toute analyse, la ligne dit « Analyse au premier aperçu, ou bouton Analyser ».
- Rien n'est mémorisé dans les réglages.

### Hors périmètre
- Réglage automatique des curseurs selon la cible (option « Ajuster les réglages » écartée par l'utilisateur).
- Un troisième préréglage : la zone grise est signalée, pas comblée.
- Le choix automatique du préréglage.

## Critères de succès
1. Tests synthétiques (`tests/test_analysis.js`) : Hα seul → Orange v3 ; OIII fort → Classique ; rapport 0,185 → confiance faible ; image plate → `null` + avertissement ; piédestal 0,03 → avertissement de fond, conseil inchangé.
2. Données réelles : master IC 405 → Orange v3 ; master SH2-142 → Classique ; empilement `SH2-142_wizardstack_365f.fits` → Classique + avertissement de fond. Chiffres cités.
3. Dialogue (`test_dialog`) : après un aperçu, ou après un clic sur « Analyser » sans aperçu, la ligne d'analyse est remplie ; le bouton apparaît si le conseil diffère du préréglage ; un clic applique le préréglage.
4. Suite rapide entière PASS ; `run_ic405` et `run_sh2142` inchangés.
5. Durées mesurées et citées.

## Risques
| Risque | Parade |
|---|---|
| Seuils fixés sur deux verdicts seulement | Message « seuils provisoires », zone grise ; table de mesures gardée dans la spec pour recalibrer quand l'utilisateur validera d'autres cibles. |
| Gradient résiduel pris pour de la nébuleuse | Seuil de 5 σ et contrôle du fond ; pas de conseil sous 0,3 % de nébuleuse. |
| Grande image lente à lire | Échantillonnage d'un pixel sur 4 ; durée mesurée sur IC 405. |
| Étoiles brillantes comptées | Exclusion des 0,5 % les plus brillants de R. |

## Place dans le chantier
À faire avant l'étape 8 du plan Classique NBN (README et PDF), qui décrira aussi l'analyse.
