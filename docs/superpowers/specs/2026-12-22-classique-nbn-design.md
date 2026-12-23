# Préréglage « Classique » refait avec NarrowbandNormalization (spécification)

Date : 2026-12-22. Statut : validée par l'utilisateur le 2026-12-22.

## Contexte

L'utilisateur a essayé HOO Composer sur une deuxième cible, SH2-142 (Wizard Nebula), et n'a rien obtenu d'utilisable. Il veut que le préréglage « Classique » s'inspire du résultat qu'il avait obtenu avec AstroWizard :
- `SH2-142 (Wizard Nebula)/traités/SH2-142_S50Pro_6H05_PI.jpg` et `.xisf` (avec étoiles) ;
- `traités/starless.xisf` et `traités/stars.xisf` (ses deux couches, 1692 × 1692).

Constats (2026-12-22) :
1. **Entrée.** L'essai partait de l'empilement brut `SH2-142_wizardstack_365f.fits`, sans GC, SPCC, BXT ni NXT. Le script attend un master nettoyé, et sur l'empilement brut aucun OIII ne sort, quel que soit le préréglage.
2. **Master propre.** Un master propre a été fait à la demande de l'utilisateur : `SH2-142 (Wizard Nebula)/output/sh2-142_crop_gc_spcc_bxt_nxt_linear.xisf`. Il a le recadrage exact de la référence : x 378 → 2070, y 858 → 2550 de l'empilement, vérifié par astrométrie à 0,1 px. Sa chaîne est celle d'IC 405 : GC, SPCC en bandes étroites à 7 nm, BXT 0,5/0,4, NXT 0,7, égalisation du ciel.
3. **Écarts sur ce master** avec les préréglages actuels :
   - le Hα diffus est étiré jusqu'au fond, ce qui laisse un voile sur tout le champ ;
   - l'OIII est réduit à un petit cœur blanc lavande, à cause de sa limitation aux zones où le Hα est présent (`min(1, 2h)`) et de seuils calibrés sur IC 405, où l'OIII est faible ;
   - l'ancien « Classique » (R = h, G = B = o) donne un rouge pur sans nuance.
4. **Historique de la référence**, lu dans `starless.xisf` :
   - AutoDBE, BackgroundNeutralization, ABE, DBE, BackgroundNeutralization ;
   - BXT en correction seule, puis BXT 0,9/0,25 ;
   - SXT linéaire ;
   - NXT 0,9 ;
   - étirement lié statistique (médiane cible 0,15, 20 % luminance) et normalisation au maximum ;
   - courbe K de contraste ;
   - **NarrowbandNormalization** : palette HOO, Blend_Mode1, haBlend 0,529, o3Boost 2, shadowpoint 1, highlightReduction 1,584, brightness 0,872 ;
   - DarkStructureEnhance ;
   - courbes G/B, puis saturation, R, teinte.
5. **Essai de reproduction.** Rejouée sur le master propre, cette chaîne donne, jusqu'à NBN inclus, la bonne forme et le grand cœur bleu (rendu encore terne). Les courbes finales, rejouées telles quelles, rendent au contraire le ciel rouge (médiane R 0,74). Elles dépendaient d'un état intermédiaire qu'on ne peut pas reproduire. Conclusion : on garde NBN, mais on remplace les courbes par des réglages calibrés sur des mesures.

**Choix de l'utilisateur (2026-12-22)** : le nouveau « Classique » s'appuie sur le process natif NarrowbandNormalization, comme AstroWizard. « Orange v3 » reste inchangé.

## Mesures cibles sur la référence

Mesurées sur `traités/starless.xisf`, image entière, un pixel sur deux.

| Mesure | Valeur | Tolérance proposée |
|---|---|---|
| Luminance du ciel (centile 30 de L) | 0,069 (médiane de L : 0,074) | ± 0,010 |
| Couleur du ciel (R, G, B) | 0,055 ; 0,066 ; 0,093 (bleu nuit) | B > G > R |
| Hα brillant (L > 0,3, teinte < 45° ou > 330°) : teinte, saturation, L | 11,6° ; 0,35 ; 0,44 | ± 4° ; ± 0,07 ; ± 0,06 |
| OIII brillant (L > 0,3, teinte 180–250°) : teinte, saturation, L | 213,5° ; 0,33 ; 0,52 | ± 6° ; ± 0,07 ; ± 0,06 |
| Répartition des pixels L > 0,3 : blanc (sat < 0,18) / rouge / bleu | 32 % / 31 % / 37 % | ± 8 points chacun |
| Écrêtage hors étoiles | — | < 0,1 % |

Les mêmes mesures seront codées dans un module de test, pour être appliquées de la même façon au script et à la référence.

## Périmètre

Dans le périmètre :
- un nouveau mode de composition, « NBN », utilisé par le préréglage « Classique » ;
- la production, dans l'étage A, d'un RGB sans étoiles étiré pour ce mode ;
- les réglages de ce mode dans le dialogue (expert et simplifié) ;
- leur calibrage sur SH2-142 ;
- la mise à jour des tests, du README et du PDF.

Hors périmètre :
- le prétraitement (le master reste à faire avant, comme aujourd'hui) ;
- DarkStructureEnhance : c'est un script, non appelable depuis un script sans le recopier. Les passes LHE existantes jouent ce rôle de contraste. À revoir si la comparaison visuelle le réclame ;
- toute modification de « Orange v3 ».

## Conception

### Mode de composition

Chaque préréglage porte une clé `method` :
- `"formulas"` : « Orange v3 », formules PixelMath actuelles, inchangées ;
- `"nbn"` : nouveau « Classique ».

`HOO.stageB` choisit la branche selon `p.method`. L'ancien « Classique » (R = h, G = B = o) disparaît. Un utilisateur qui le voudrait encore peut le retrouver en « Personnalisé », à partir d'Orange v3.

### Étage A

L'étage A étire déjà une copie RGB du master (MAS avec saturation), puis la passe dans SXT pour en tirer les étoiles. **La partie sans étoiles de cette copie, aujourd'hui jetée, est gardée** sous le nom `RGB_sl`. Elle ne coûte aucun calcul de plus. NXT y est appliqué avec un réglage propre, `nxtRGB` : 0,7 par défaut, à calibrer (AstroWizard utilisait 0,9).

Les canaux `Ha_sl`, `O_n` et `O_smooth` restent produits dans les deux modes, puisque l'aperçu peut passer d'un préréglage à l'autre sans relancer l'étage A.

**Repli, si le calibrage l'exige.** Le fond de MAS (cible 0,12) n'est pas celui d'AstroWizard (étirement statistique lié, médiane 0,15, fait avant SXT). Si `RGB_sl` étiré par MAS ne permet pas d'atteindre les cibles, on ajoute un étirement statistique lié identique à celui d'AstroWizard (formules de l'historique, médiane cible réglable), appliqué à une copie linéaire passée dans SXT. Cela ajoute une passe SXT à l'étage A. Cette décision sera prise à l'étape de calibrage et notée dans ce document.

### Étage B, mode NBN

Sur une copie de `RGB_sl` :
1. **Point noir et contraste** : `(x − noirC)/(1 − noirC)`, avec `noirC = m_L + kNc·s_L` (statistiques robustes de la luminance, comme les autres seuils automatiques ; `noirC` peut être imposé), puis une courbe de contraste à un point (`contrastC`). Le but est de ramener le ciel vers 0,07 sans étouffer les extensions faibles.
2. **NarrowbandNormalization**, palette HOO. Réglages exposés, avec ceux de la référence comme valeurs de départ :
   - `nbnBlendMode` 1 ;
   - `nbnHaBlend` 0,529 ;
   - `nbnO3Boost` 2 ;
   - `nbnShadowpoint` 1 ;
   - `nbnHighlight` 1,584 ;
   - `nbnBrightness` 0,872 ;
   - `nbnScnr` 0.
   
   La luminosité de NBN reste sur Off.
3. **Couleur** : saturation globale (`satC`, par une courbe S ou par ColorSaturation) et rotation fine de la teinte du Hα (`hueHa`, par défaut 0). Ces deux réglages remplacent les courbes d'AstroWizard et sont calibrés sur la teinte et la saturation mesurées.
4. **Ciel** : léger piédestal bleu nuit, `skyC` (R, G, B), ajouté sous le signal. Il vaut 0 si le calibrage montre que NBN donne déjà le bon ciel.
5. **Contraste local** : les deux passes LHE existantes, avec leurs réglages actuels (quantités calibrées pour ce mode).

Puis, comme dans l'autre mode, on ajoute les **étoiles** : étoiles RGB naturelles, à pleine intensité, saturation ×0,45, en screen. Les réglages d'étoiles sont communs aux deux modes.

### Dialogue

- Le sélecteur propose toujours « Orange v3 », « Classique » et « Personnalisé ».
- Les groupes de réglages dépendent du mode : en mode NBN, on masque les groupes propres aux formules (couleurs h/O, seuils OIII) et on affiche un groupe « NarrowbandNormalization » et un groupe « Couleur » (point noir, contraste, saturation, teinte Hα, ciel).
- **Niveau simplifié en mode NBN** : `nbnO3Boost`, `nbnHaBlend`, `nbnBrightness`, `kNc`, `satC`, les deux quantités LHE, `starsF` et `starsSat`, plus « Garder aussi la vue sans étoiles ».
- Passer d'un préréglage à l'autre change le mode. Toucher un réglage fait passer à « Personnalisé », en gardant le mode du préréglage d'origine.
- **Réglages mémorisés.** Les réglages enregistrés avant ce changement, avec l'ancien Classique, sont détectés par un numéro de version des réglages. Le dialogue repart alors du préréglage mémorisé avec ses nouvelles valeurs, sans erreur.

### Aperçu

Rien ne change : l'étage B en mode NBN (une copie, NBN, courbes, LHE) doit rester sous la seconde sur l'aperçu réduit.

## Critères de succès

1. **SH2-142, sans interface** : nouveau test `tests/run_sh2142.js`, sur le master propre en pleine résolution, préréglage Classique. On compare les mesures du tableau ci-dessus, prises sur la vue sans étoiles du script et sur `traités/starless.xisf`. Toutes doivent être dans leurs tolérances.
2. **Comparaison visuelle** : la vue avec étoiles, côte à côte avec `SH2-142_S50Pro_6H05_PI.jpg`, est jugée proche par l'utilisateur. C'est le critère décisif : les mesures servent à converger, pas à trancher.
3. **Non-régression d'IC 405** : `run_ic405` sur Orange v3 donne toujours « PASS IC 405 reproduit la v3 », avec les mêmes mesures.
4. **IC 405 en Classique** : le rendu est exploitable (Hα rouge, cœur OIII bleuté visible, ciel sombre), sans erreur. Contrôle visuel seulement.
5. **Suite rapide** : tous les tests passent. Les tests de l'ancien Classique sont remplacés par des tests du mode NBN : branche choisie, réglages, niveaux du dialogue, migration des réglages mémorisés.
6. **Aperçu** : l'étage B en mode NBN prend moins d'une seconde, et sa teinte est cohérente avec la pleine résolution (Hα à ± 3°).

## Risques

- **Comportement de NBN** : NBN dépend fortement du niveau du fond en entrée. Le fond de MAS diffère de celui d'AstroWizard. Parade : le repli décrit à l'étage A.
- **Paramètres PJSR de NBN** : ils sont lus avec `describe_process` (fait). Les énumérations valent Palette_HOO = 0, Blend_Mode1 = 0, Lightness_Off = 0.
- **Calibrage sur une seule cible** : le Classique risque d'être trop taillé pour le Wizard. On le contrôle par le critère 4 (IC 405).
- **Taille du dialogue** : des groupes qui changent selon le mode réutilisent `applyLevel()`. Il faut vérifier que la hauteur du dialogue suit.

## Questions ouvertes (non bloquantes)

- Les étoiles de la référence paraissent plus colorées que les nôtres (saturation ×0,45). On compare après calibrage, et on ne change le réglage par défaut des étoiles que si l'utilisateur le demande.
- DarkStructureEnhance : à recopier plus tard, si les passes LHE ne suffisent pas à creuser les structures sombres.

## Décisions (calibrage, 2026-12-22)

1. **Repli de l'étirement retenu.** Avec `RGB_sl` étirée par MAS, NBN rend toute la nébuleuse d'une seule teinte : 77 % des pixels L > 0,3 entre 210 et 240°, 0 % de rouge, quels que soient les réglages. MAS aplatit le rapport OIII/Hα d'une zone à l'autre. L'étirement statistique lié d'AstroWizard garde ce rapport : NBN sépare alors un bord rouge et un cœur bleu. `RGB_sl` n'est plus gardée. L'étage A garde une copie linéaire `RGB_lin`, et `HOO.nbnInput` en tire au premier besoin `RGB_st` (SXT en mode linéaire, réduction de l'aperçu, `HOO.stretchLinked` vers `nbnTarget` = 0,15, courbe K d'AstroWizard), puis `RGB_n` (NXT). La passe SXT n'est donc pas dans l'étage A : le mode formules ne la paie pas.
2. **Poids de `hueHa` rapporté à l'écart des canaux** : `w = min(1, 2·(R − max(G,B))/(max − min))`. L'ancien poids, `3·(R − max(G,B))/R`, valait environ 0,2 sur le Hα pâle qui sort de NBN, et une rotation de −20° ne déplaçait la teinte que de 3°.
3. **Saturation bornée au gamut.** `satC` est réduit pixel par pixel pour qu'aucun canal ne sorte de [0 ; 0,99]. Sans cette borne, `satC` ≥ 3 écrêtait les tons vifs (0,13 %) et, en coupant le bleu à 0, tirait l'orangé vers le jaune.
4. **`nbnHaBlend` gardé à 0,529.** Il lie les teintes du Hα et de l'OIII : à 0,3, le Hα passe à 17,5° mais l'OIII à 199°. La teinte du Hα est réglée par `hueHa` seul.
5. **`contrastC` gardé à 0.** À 0,3–0,5, la répartition bascule vers le rouge (47–54 % de rouge, 13–19 % de bleu). L'utilisateur juge d'ailleurs la référence un peu trop contrastée, au point de manger les volutes faibles.
6. **Valeurs retenues** : `kNc` −2,5, `nbnO3Boost` 1,5, `nbnBrightness` 0,92, `satC` 4, `hueHa` −15, ciel 0,005/0,015/0,045, `nxtRGB` 0,9 (comme AstroWizard ; sans effet sur les mesures, moins de marbrure). Les modes de mélange 2 et 3 de NBN donnent du magenta et du violet : écartés.
7. **Résultat en pleine résolution** (`run_sh2142`, 29 s) : ciel L 0,065 (RGB 0,043/0,057/0,091) ; Hα 13,9°, s 0,35, L 0,39 ; OIII 213,3°, s 0,33, L 0,49 ; 36/29/35 % ; écrêtage 0,086 %. Toutes les tolérances sont tenues.

## Correctif « volutes bleues » (2026-12-23)

**Défaut.** Sur SH2-132, le Classique couvre le fond d'un bleu saturé, là où AstroWizard donne un ciel sombre et neutre. Le même défaut, plus discret, se voyait autour de SH2-142.

**Base de comparaison.** Master refait depuis les poses : 397 poses en bande étroite (SV220), sans celles du 2026-09-16, qui sont en large bande malgré le même en-tête `FILTER = IRCUT`. L'empilement d'AstroWizard mélange les deux : il sert de repère de style, pas de mesure exacte.

**Causes.**
1. Après l'étirement lié, le fond n'est pas forcément neutre. Un point noir commun laisse du cyan, que NBN rend bleu.
2. `s_L` mesure la nébuleuse quand elle remplit le champ : le point noir tombait trop bas.
3. `satC` s'appliquait autant au fond qu'à la nébuleuse.
4. Les tons faibles étaient trop clairs. Par rapport à AstroWizard, le ciel et le cœur étaient proches, mais les volutes sortaient à 0,20 contre 0,13. Ni le point noir ni `contrastC` ne corrigent cela seuls : ils déplacent aussi le ciel ou le cœur.

**Correctif.**
1. Point noir décalé par canal de `m_c − m_L`.
2. `s_L` borné à `HOO.NBN_SKY_S_MAX` = 0,03 (sans effet sur SH2-142).
3. Saturation montant de `satFaint` (1) à `satC` (5) entre les luminances `satLo` (0,12) et `satHi` (0,5), et plafonnée à `satMax` (0,5).
4. `dimFaint` (0,6) : les tons faibles sont multipliés par `1 − dimFaint`, avec la même transition. La nébuleuse brillante est intacte.
5. Réglages repris en conséquence : piédestal du ciel 0,03/0,043/0,072, `nbnO3Boost` 1,45, `nbnHighlight` 1,25 (marge contre l'écrêtage).

**Résultat.** `run_sh2142` reste dans toutes ses tolérances : ciel 0,062, Hα 14,4° s 0,34 L 0,46, OIII 212,3° s 0,35 L 0,57, blanc/rouge/bleu 35/28/37 %, écrêté 0,092 %. Sur SH2-132 (essais à l'échelle de l'aperçu, réglages voisins), la corrélation de luminance avec AstroWizard passe de 0,91 à environ 0,95. Les filaments bleus en bas à droite sont de vrais signaux, visibles aussi chez AstroWizard : ils sont gardés.

**Teinte propre à la cible.** AstroWizard rend le Hα de SH2-132 plus orangé (24°) que celui de SH2-142 (12°). Le préréglage garde `hueHa` −15 ; pour SH2-132, `hueHa` −5 et `nbnO3Boost` 1,35 s'en approchent davantage.

**Référence des tests.** `traités/starless.xisf` porte un historique ABE que PixInsight 1.9.5 refuse (trois alertes bloquantes à l'ouverture). Les tests lisent une copie aux pixels identiques, sans historique : `output/sh2-142_reference_starless_sans_historique.xisf`.

## Correctif « Hα faible » (2026-12-23)

**Défaut.** `dimFaint` et `satFaint` éteignaient aussi le Hα étendu : NGC 2264 presque noir, franges rouges de NGC 281 et de NGC 6992 perdues.

**Correctif.** Réglage `keepHa` (0 à 1, 1 par défaut). Une carte `HOO.nbnKeepExpr` mesure l'excès du rouge sur le vert et le bleu, sur l'image au point noir, **avant** NBN : nulle à 0,01, pleine à 0,10. Là où elle vaut 1, `dimFaint` ne s'applique plus, et la saturation des tons rouges part de 3 (`HOO.NBN_SAT_HA`, sans dépasser `satC`) au lieu de `satFaint`.

**Écarté.** La même carte tirée de la teinte à la sortie de NBN : cette teinte bascule d'un pixel à l'autre dans les tons faibles, d'où des bords déchiquetés.

**Résultat.** `run_sh2142` dans ses tolérances : Hα L 0,42 (0,46 avant, référence 0,44), OIII L 0,53 (0,57 avant, référence 0,52), blanc/rouge/bleu 35/32/33 %, écrêté 0,090 %. Prototype (sans LHE) sur SH2-132 : part du champ nettement bleue (B − R > 0,08) 9,0 → 10,1 % ; les volutes restent éteintes.

## Renfort automatique de l'OIII (2026-12-23)

**Défaut.** `nbnO3Boost` 1,45 convient à SH2-142, mais donne trop de bleu sur NGC 6992 et NGC 2264, pas assez sur NGC 281.

**Choix de l'utilisateur.** Automatique, avec une case (`nbnO3Auto`, cochée par défaut). Il avait écarté le réglage automatique des curseurs lors de l'analyse de la cible : cela reste vrai pour les autres curseurs.

**Écarté.** Déduire le renfort de ΣO/ΣHa (NGC 281, 0,297, veut plus de bleu que SH2-142, 0,264) ou d'une mesure de l'entrée de NBN : aucune ne le prédit.

**Méthode.** `HOO.nbnAutoBoost` cherche par dichotomie, sur une copie réduite de l'entrée (480 px, sans LHE), le renfort où la moyenne de B − R sur L > 0,15 vaut 0,012, valeur de SH2-142 à 1,45. Bornes 1 et 1,7. Les couleurs sont celles du préréglage : le résultat ne dépend que de la cible, et les curseurs gardent leur effet. Sans pixel assez lumineux, 1,45. Gardé en cache avec l'entrée ; environ 1 s. Des réglages mémorisés avant ce changement avec un renfort choisi à la main le gardent, case décochée.

**Résultat.**

| Cible | Renfort trouvé | Estimé d'après les repères (AstroWizard, rendus de l'utilisateur, calibrages) |
|---|---|---|
| SH2-142 | 1,44 | 1,45 |
| NGC 281 | 1,55 | 1,68 |
| SH2-132 | 1,31 | 1,35 |
| NGC 6992 | 1,28 | 1,13 |
| NGC 2264 | 1,13 | 1,27 |

Le sens est bon partout ; l'écart restant (0,15 au plus) relève du goût. `run_sh2142` reste dans ses tolérances (blanc/rouge/bleu 34/33/32 %). Le recadrage d'IC 405, presque sans OIII, bute sur la borne haute (1,69) : l'analyse y conseille Orange v3.
