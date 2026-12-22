# HOO Composer : script PixInsight de composition HOO (spécification)

Date : 2026-12-22. Statut : à valider par l'utilisateur.

## Contexte

Le traitement HOO d'IC 405 a été mis au point à la main, avec le connecteur MCP, les 21 et 22/12/2026. Données : Seestar S50 Pro, filtre bibande SVBony SV220 Hα/OIII 7 nm. La version « HOO orange v3 », dans l'esprit d'AstroWizard, a été jugée parfaite. Les recettes exactes sont dans `IC 405 (Flaming Star)/agentic/work/target-info.md`.

But : refaire ce traitement en quelques clics sur n'importe quelle image, avec un script PJSR qui expose tous les réglages.

## Choix validés par l'utilisateur

| Sujet | Choix |
|---|---|
| Entrée | Master RGB **linéaire** déjà nettoyé (gradient, SPCC, BXT, NXT faits avant) |
| Interface | Dialogue PixInsight avec curseurs, préréglages et **aperçu** |
| Étoiles | Séparation avec SXT. Recombinaison des étoiles RGB naturelles, en screen, **à pleine intensité** |
| Dépôt | `/home/jp/PythonProject/hoo-script`, dépôt git dédié |

## Périmètre

Dans le périmètre :
- extraction Hα et OIII depuis un capteur couleur sous filtre bibande ;
- soustraction de la fuite du Hα dans l'OIII ;
- étirement, séparation des étoiles et débruitage ;
- composition HOO paramétrable, avec deux préréglages ;
- contraste local ;
- recombinaison des étoiles ;
- aperçu, puis application en pleine résolution.

Hors périmètre : prétraitement, gradient, SPCC, BXT linéaire, entrée mono (Hα et OIII séparés : voir plus loin), SHO, export de fichiers (l'utilisateur enregistre la vue produite).

## Environnement cible

PixInsight 1.9.5 (build 1706). BlurXTerminator, NoiseXTerminator et StarXTerminator sont installés. Le script détecte NXT et SXT au démarrage :
- sans NXT, l'étape de débruitage est sautée et le dialogue le signale ;
- sans SXT, le script refuse de lancer la composition, car les étoiles deviendraient orange.

## Fichiers

```
hoo-script/
  src/HOOComposer.js     script unique, #feature-id Utilities > HOOComposer
  tests/run_ic405.js     validation sans interface sur IC 405 (lancée par le connecteur)
  docs/superpowers/...
  README.md              installation (Script > Feature Scripts) et usage
```

Le cœur du calcul est écrit en fonctions pures, de la forme `process(viewIn, params) -> vues`, appelables sans dialogue. Le dialogue n'est qu'une couche par-dessus, ce qui permet de valider sans interface graphique.

## Chaîne de traitement

On distingue deux étages, pour que l'aperçu reste rapide.

### Étage A (lent, mis en cache) : canaux

1. **Extraction** : Hα = R ; OIII = (G+B)/2.
2. **Fuite du Hα** : `OIII_c = max(0, OIII − k_fuite·(Hα − fond_Hα))`.
   - `k_fuite` vaut 0,22 par défaut, réglable de 0 à 0,5.
   - `fond_Hα` est la médiane du fond, mesurée automatiquement.
3. **Étirement** de Hα et de OIII_c, séparément, avec MultiscaleAdaptiveStretch : fond cible 0,12, saturation désactivée. Le fond cible est réglable.
4. **Étoiles** : SXT (unscreen) sur Hα et OIII_c étirés, qui donne les versions sans étoiles. SXT sur le master RGB étiré, qui donne la couche d'étoiles naturelles.
5. **Débruitage** : NXT, 0,5 sur Hα et 0,95 sur OIII (détail 0,1). Les deux valeurs sont réglables.
6. **OIII lissé** : `O_smooth` = OIII_c convolué avec une gaussienne de σ 12 px. **OIII fin** : `O_n` = OIII débruité, convolué avec σ 2,5 px.

Ce résultat est recalculé seulement si un réglage de l'étage A change. Un bouton « Recalculer les canaux » le déclenche, avec un message d'attente.

### Étage B (rapide, PixelMath) : composition

**Seuils automatiques.** Sur IC 405, les seuils ont été pris à la main (0,11 ; 0,63 ; 0,130 ; 0,127…). Le script les remplace par des statistiques robustes du fond de chaque canal étiré, mesurées sur l'image entière :
- `m` = médiane ;
- `s` = 1,4826 × MAD.

| Grandeur v3 (IC 405) | Forme automatique | Réglage |
|---|---|---|
| point noir Hα 0,11 | `m_Hα + kN·s_Hα` | `kN` |
| amplitude Hα 0,63 | point blanc = percentile 99,9 du Hα sans étoiles | percentile |
| seuil OIII 0,130 / 0,131 | `m_O + kO·s_O` | `kO` |
| largeur de rampe OIII 0,05 | `kA·s_O` (ajout du 2026-12-22, étape 2) | `kA` |
| porte OIII lissé 0,127 / largeur 0,012 | `m_Os + kG·s_Os`, largeur `wG·s_Os` | `kG`, `wG` |

Les valeurs par défaut de `kN`, `kO`, `kG` et `wG` seront calibrées pour retrouver les seuils d'IC 405.

**Formules** (préréglage « Orange v3 ») :
```
h   = mtf(γ_Hα, clamp((Hα − noirHα)/(blancHα − noirHα)))                        γ_Hα = 0.3
O_g = mtf(γ_O, clamp((O_n − seuilO)/ampO)) · clamp((O_smooth − porteO)/largeurO) · min(1, 2h)
R = b + 0.95(1−b)·h·(1 − aR·O_g)                                                 aR = 0.15
G = 0.97b + 0.95(1−b)·(gH·h·(1 − 0.1·O_g) + gO·O_g)                              gH = 0.56, gO = 0.26
B = 0.9b + 0.95(1−b)·(bH·h + bO·O_g·(1 − aB·h))                                  bH = 0.07, bO = 1, aB = 0.4
b = 0.095 (piédestal du ciel)
```

Le préréglage **« Classique »** donne R = h, G = B = o, sans piédestal. Ce sont les mêmes formules avec gH = bH = aR = aB = 0, gO = bO = 1 et b = 0.

Tous les coefficients sont des curseurs : γ_Hα, γ_O, aR, gH, gO, bH, bO, aB, b. Le 0,1 de la formule du vert est devenu un réglage, `gA` (0 dans « Classique »), le 2026-12-22 à l'étape 4. Un sélecteur de préréglage les remplit. Toucher un curseur fait passer le préréglage à « Personnalisé ».

**Contraste local.** Deux passes de LHE, chacune activable :
- passe 1 : rayon 128, pente 1,5, quantité 0,35 ;
- passe 2 : rayon 40, pente 1,4, quantité 0,25.

Tous ces paramètres sont réglables.

**Étoiles.** On désature les étoiles autour de leur moyenne (×0,45, réglable), puis on les recombine en screen : `1 − (1 − HOO)·(1 − f·étoiles)`.
- `f` vaut 1 par défaut, réglable de 0,5 à 1.
- Le défaut reste 1, l'utilisateur ayant jugé 0,6 trop pâle.

**Sortie** : une nouvelle vue `<image>_HOO`, en 32 bits, plus, en option, la vue `<image>_HOO_starless`. L'image source n'est jamais modifiée.

## Aperçu

- L'aperçu travaille sur une copie réduite, de 1200 px de large au plus. On y applique l'étage A une fois (SXT et NXT compris), puis l'étage B à chaque clic sur « Aperçu ».
- Il n'y a pas de recalcul en continu sur les curseurs : SXT et NXT sont trop lents, et même l'étage B prend environ une seconde.
- Le dialogue affiche l'image résultante (un contrôle de défilement), avec un zoom 1:1 et un ajustement à la fenêtre.
- Sur une image réduite, les rayons (σ, LHE) sont mis à l'échelle du facteur de réduction, pour que l'aperçu ressemble au résultat final.
- Le bouton « Appliquer » relance A puis B en pleine résolution.

## Persistance

Les derniers réglages sont conservés avec `Settings` de PixInsight et rechargés à l'ouverture. Un bouton « Valeurs par défaut » remet le préréglage courant.

## Critères de succès (vérification)

1. **Reproduction de la v3.** On part de `output/ic405_gc_spcc_bxt_nxt_linear.xisf` et on applique le préréglage « Orange v3 » sans interface (`tests/run_ic405.js` lancé par le connecteur). Comparé à `ic405_HOO_orange_v3.xisf`, on attend :
   - une teinte médiane du Hα brillant de 31 à 34° ;
   - une luminance médiane du ciel de 0,128 ± 0,015 ;
   - une teinte médiane du cœur OIII (AE Aurigae) dans le bleu-gris, de 190 à 230° ;
   - aucune zone écrêtée en dehors des étoiles ;
   - une comparaison visuelle côte à côte jugée équivalente par l'utilisateur.
2. **Préréglage « Classique »** : le Hα est rouge et l'OIII cyan, sans erreur.
3. **Aperçu** : il s'affiche en moins de 3 s pour l'étage B, et son rendu est cohérent avec l'image complète (même teinte, à ± 3°).
4. **Robustesse** : une image en niveaux de gris est refusée proprement. La présence ou l'absence de NXT est signalée. Si l'utilisateur annule pendant SXT, aucune vue temporaire ne reste ouverte.
5. **Deuxième cible**, si l'utilisateur en fournit une : le résultat doit être exploitable avec les réglages automatiques, sans toucher aux seuils.

## Risques

- **MultiscaleAdaptiveStretch** : vérifier son nom de process et ses paramètres dans PI 1.9.5, avec `describe_process`. À défaut, se rabattre sur un étirement de type STF et HistogramTransformation.
- **Paramètres PJSR de SXT et NXT** : leurs noms varient selon les versions. Les lire avec `describe_process` avant d'écrire le code.
- **Seuils automatiques** : ils peuvent mal se comporter sur un champ rempli de nébulosité, où la médiane n'est plus le ciel. En secours, prévoir un mode « seuil manuel » par seuil.
- **Contrôle d'aperçu** : un aperçu dans un dialogue PJSR (ScrollBox et Bitmap) demande pas mal de code. Si c'est trop lourd, l'aperçu s'affichera plutôt dans une vue PixInsight réutilisée.

## Questions ouvertes (non bloquantes)

- Entrée mono (Hα et OIII déjà séparés) : facile à ajouter plus tard en sautant les étapes 1 et 2. Non prévu dans cette version.
- Estimer `k_fuite` automatiquement (régression de l'OIII sur le Hα dans les filaments) : à voir après la v1.

## Décisions issues du calibrage (étape 6, 2026-12-22)

- **Cause racine de l'écart initial** : l'estimation du fond par MAS. Avec la région de fond de la v3 (1000, 6300, 400 × 400) et ses seuils absolus, le script reproduit la v3 à l'identique, sur toutes les mesures.
- **Région de fond automatique** (`masROI: "auto"`, par défaut) : c'est la tuile de 400 px dont la médiane est la plus basse, bords ignorés. On peut aussi imposer une région, ou laisser MAS seul (`null`).
- **Point blanc du Hα** : il vaut `noir + fW·(centile pW − noir)`, avec pW = 99,99 et fW = 1,24. Le blanc de la v3 (0,74) dépasse le maximum des données, donc aucun centile seul ne peut l'atteindre.
- **Valeurs calibrées** : kN = −0,5 ; kO = 1,3 ; kA = 7,3 ; kG = 0,3 ; wG = 1,75.
- **Critère 1 révisé** : on mesure sur les mêmes pixels, les versions sans étoiles, contre la v3. Les tolérances sont : teinte du Hα ± 1,5°, ciel ± 0,005, teinte du cœur ± 6°, luminosités ± 0,02, écrêtage < 0,01 %. Les chiffres absolus de la section « Critères de succès » étaient des estimations : mesurée ainsi, la v3 a un cœur à 243,5° et un ciel de 0,0898.
- **Résultat** (`tests/run_ic405.js`, 184 s) :

  | Mesure | Script | v3 |
  |---|---|---|
  | Teinte du Hα | 31,7° | 31,7° |
  | Ciel | 0,0898 | 0,0898 |
  | Cœur OIII | 243,1° | 243,5° |
  | Luminosité du Hα | 0,350 | 0,346 |
  | Luminosité du cœur | 0,648 | 0,641 |
- **Écart visuel restant** : les étoiles sont un peu moins brillantes et moins nombreuses que dans la v3. La v3 tirait ses étoiles du RGB final (courbes, région de fond manuelle), alors que le script part d'un RGB étiré par MAS seul.
- **Validation de l'utilisateur** (2026-12-22) : la comparaison avec la v3 est jugée « parfaite ». Les étoiles restent telles quelles, sans réglage d'éclat supplémentaire.

## Améliorations demandées après l'étape 8 (2026-12-22, choix validés par l'utilisateur)

### Zoom de l'aperçu
- Le zoom porte sur la **copie réduite** déjà calculée : il est instantané et ne relance aucun calcul. Au-delà de 1:1, il agrandit les pixels de la copie, sans détail supplémentaire. Un calcul en pleine résolution d'une zone a été écarté.
- Niveaux : Ajusté, 1:4, 1:2, 1:1, 2:1, 4:1. Une liste déroulante remplace la case « Ajuster à la fenêtre ».
- Molette : niveau suivant ou précédent, centré sur le point sous la souris. Bouton gauche maintenu : déplacement de l'image.
- Le niveau et la position sont gardés quand on relance l'aperçu.

### Deux niveaux de réglages
- Une case « Mode expert », à côté du préréglage, bascule entre les deux niveaux. Son état est mémorisé, mais il ne compte pas pour reconnaître un préréglage.
- **Niveau simplifié** : il montre 8 réglages existants, inchangés : courbe du Hα (`gammaHa`), courbe de l'OIII (`gammaO`), point noir Hα (`kN`), piédestal du ciel (`b`), quantités des deux passes LHE (`lhe1Amount`, `lhe2Amount`), intensité et saturation des étoiles (`starsF`, `starsSat`). S'y ajoute l'option de sortie « Garder aussi la vue sans étoiles ».
- Les groupes restent les mêmes. En simplifié, une ligne non marquée est masquée, et un groupe sans ligne visible aussi (« Canaux » disparaît). Les seuils imposés ne sont visibles qu'en expert.
- Les réglages masqués **gardent leur valeur**, celle du préréglage ou la dernière choisie en expert : le passage d'un niveau à l'autre ne change jamais le rendu. Le préréglage affiché, « Valeurs par défaut », « Aperçu » et « Appliquer » se comportent de la même façon dans les deux niveaux.
- Dans `HOO.PARAMS`, les réglages simplifiés portent `simple: true`.
