# HOO Prep : de l'empilement au master propre (spécification)

Date : 2026-12-23. Statut : validée par l'utilisateur le 2026-12-23. **Fait** le 2026-12-23 (étapes 1 à 5 du plan).

## Contexte

HOO Composer attend un master RGB linéaire déjà nettoyé. Pour Sh2-132, ce nettoyage a été fait à la main, étape par étape. L'utilisateur : « A terme, il faudra probablement développer également un script qui prend en charge cette première partie du traitement. »

**Choix de l'utilisateur (2026-12-23)**, posés un à un :
1. **Point de départ** : un empilement déjà fait (WBPP, AstroWizard ou Seestar). Le tri des poses et l'empilement pourront faire l'objet d'un second script.
2. **Forme** : un script séparé, « HOO Prep », dans ce dépôt, avec son propre dialogue.
3. **Exécution** : d'une traite, avec un bilan à la fin ; case « Garder les étapes intermédiaires », décochée par défaut.
4. **Images** : bibande Hα/OIII seulement, valeurs modifiables ; par défaut SVBony SV220 (656,3 / 500,7 nm, 7 nm) et Sony IMX585.

## Mesures préalables (2026-12-23)

**En-têtes.** RA, DEC, FOCALLEN et XPIXSZ sont présents dans les empilements examinés (WBPP, AstroWizard, Seestar), et XPIXSZ tient compte du drizzle (1,45 µm en 2x). L'échelle de départ vaut 206,265 × XPIXSZ / FOCALLEN (1,150"/px, pour 1,124 résolu). FILTER n'est pas fiable : le script ne l'utilise pas.

**Bords.** Bruit d'une bande de 4 px parallèle au bord, divisé par le bruit du centre (canal V) :

| Empilement | Au bord (haut / bas / gauche / droite) | Largeur où le rapport dépasse 1,2 |
|---|---|---|
| Sh2-132, WBPP 2x, sans autocrop | 1,97 / 1,16 / 1,53 / 1,25 | ≈ 120 / 0 / 40 / 20 px |
| Sh2-132, WBPP 2x, autocrop | 1,05 / 1,07 / 1,07 / 1,05 | aucune |
| Sh2-132, AstroWizard 2x (481 poses) | 18 / 8 / vide / vide | ≈ 480 / > 480 / 400 / 320 px |
| SH2-142, AstroWizard (365 poses) | 1,61 / 1,28 / 2,50 / 1,04 | ≈ 40 / 40 / 80 / 0 px |

Sur l'empilement Seestar de SH2-142, le bruit est quantifié (16 bits) : le rapport n'y prend que quelques valeurs, avec les mêmes bords à moins de 40 px.

**Piédestal.** Les valeurs retirées à la main sur Sh2-132 reviennent à ramener le ciel de chaque canal à 0,002 après la correction du gradient.

**Durées** sur 4134 × 7438 : résolution 12 s, gradient 3 s, SPCC 32 s, BXT 37 s, NXT 22 s, soit environ 2 min en tout.

## Conception

### Chaîne
Tout se fait sur une copie ; l'empilement n'est jamais modifié.

| # | Étape | Réglages par défaut | Décochable |
|---|---|---|---|
| 1 | Recadrage : de chaque côté, retirer les bandes dont le bruit dépasse 1,3 × celui de la même zone plus en profondeur, ou qui contiennent des pixels vides (voir « Recadrage : méthode retenue ») | automatique | oui |
| 2 | Résolution astrométrique (`ImageSolver`, Gaia DR3/SP, recursive splines), seulement si la copie recadrée n'a pas de solution | RA, DEC, échelle lues dans l'en-tête | non |
| 3 | `GradientCorrection` | valeurs par défaut de PixInsight | oui |
| 4 | Piédestal : soustraire à chaque canal (ciel − 0,002) | — | non |
| 5 | SPCC, bandes étroites | Hα 656,3 / 7 nm (R), OIII 500,7 / 7 nm (V et B), Sony IMX585, référence blanche par défaut, neutralisation du fond | non |
| 6 | BlurXTerminator | stellar 0,4, nonstellar 0,5, halos 0 | oui |
| 7 | NoiseXTerminator | denoise 0,7, detail 0,15 | oui |
| 8 | Ciel neutre : décaler R et B pour égaler le ciel de V | — | non |

- **Ciel** (étapes 4 et 8) : médiane, par canal, des 16 tuiles de 240 px les plus sombres, à 80 px des bords ; méthode employée à la main pour l'étape 8.
- **Résultat** : une image 32 bits linéaire, laissée ouverte sous le nom `<source>_master`, avec sa solution astrométrique, prête à être choisie dans HOO Composer. L'enregistrement reste à l'utilisateur.
- **Étapes intermédiaires** (si la case est cochée) : une image par étape, `<source>_1_recadrage`, `<source>_3_gradient`, etc.

### Recadrage : méthode retenue (étape 1, 2026-12-23)
La règle prévue au départ (1,2 × le bruit du centre) a été écartée après essai sur sept empilements : sur SH2-142, le bruit plus fort du bas de l'image passait pour un bord abîmé (jusqu'à 912 px perdus). Méthode retenue :
- référence **locale** : bruit de la même zone entre 15 et 25 % de profondeur ; seuil 1,3 ; médiane des rapports des trois canaux (un bord abîmé l'est dans tous) ;
- deux passages : les 60 % centraux de chaque côté, puis le rectangle restant en 5 segments, pour attraper les coins ;
- arrêt après 5 bandes saines de suite ; erreur claire si le bord est abîmé sur plus de 15 % du côté.

| Empilement | Retiré (haut / bas / gauche / droite) | Durée |
|---|---|---|
| Sh2-132, WBPP 2x, sans autocrop | 104 / 40 / 40 / 24 px | 2,2 s |
| Sh2-132, WBPP 2x, autocrop | 0 / 0 / 0 / 0 | 1,9 s |
| Sh2-132, AstroWizard 2x (481 poses) | 496 / 720 / 344 / 336 px | 4,2 s |
| SH2-142, AstroWizard (365 poses) | 32 / 56 / 72 / 0 px | 1,1 s |
| SH2-142, Seestar (453 poses) | 16 / 112 / 16 / 80 px | 1,0 s |

### Dialogue
- Liste des images ouvertes ; champs du filtre (deux longueurs d'onde, deux largeurs de bande) ; liste des capteurs lue dans `library/filters.xspd` (courbes de canal Q).
- Une case par étape décochable, avec ses réglages. BXT ou NXT absent : case grisée, avec l'explication.
- Groupe « Coordonnées », replié : RA, DEC, échelle, remplis depuis l'en-tête. Il s'ouvre si une valeur manque.
- Boutons « Exécuter », « Réinitialiser », « Fermer ». Réglages mémorisés d'une fois à l'autre, sauf les coordonnées.

### Bilan
Affiché dans une fenêtre et dans la console :
- pixels retirés de chaque côté et dimensions finales ;
- échelle résolue et nombre d'étoiles de contrôle ;
- amplitude du gradient retiré, comparée à celle de la nébuleuse (canal R), avec un avertissement si elle paraît excessive ;
- piédestal retiré, ciel final par canal, part de pixels écrêtés à 0 ;
- durée de chaque étape.

Seuil de l'avertissement de gradient : **0,5**, sur le rapport dans le rouge entre l'amplitude retirée (écart entre tuiles de 240 px) et celle de la nébuleuse (tuile la plus claire moins le ciel). Mesuré le 2026-12-23, après recadrage :

| Empilement | R | V | B |
|---|---|---|---|
| Sh2-132, WBPP 2x, autocrop | 0,18 | 0,41 | 0,68 |
| IC 405, WBPP 2x, autocrop | 0,09 | 0,15 | 0,05 |
| IC 405, Seestar | 0,08 | 0,21 | 0,06 |
| SH2-142, AstroWizard | 0,16 | 0,29 | 0,64 |
| SH2-142, Seestar | 0,15 | 0,27 | 0,65 |
| Sh2-132, AstroWizard (poses large bande mêlées) | 1,57 | 3,36 | 2,05 |

Le 0,31 du passage manuel de Sh2-132 était calculé autrement et ne se compare pas à ces valeurs.

### Erreurs
Le script s'arrête, ferme la copie de travail et explique la cause dans ces cas : image non RVB ; coordonnées ou échelle absentes ; résolution en échec ; base Gaia DR3/SP absente ; échec d'un process ; annulation par l'utilisateur. Les étapes intermédiaires déjà produites restent ouvertes si la case est cochée.

### Fichiers
- `src/HOOPrepCore.js` : calculs, sans interface. Réutilise les utilitaires de `HOOCore.js` (`uid`, `freeId`, `newImage`, `checkAbort`, `hasNXT`…).
- `src/HOOPrep.js` : dialogue. Inclut `ImageSolver.js` de PixInsight en mode bibliothèque (`USE_SOLVER_LIBRARY`), ce qui demande **PixInsight 1.9.5** (HOO Composer reste en 1.9.4).
- `tests/tools/bundle.js` : à adapter à cet include absolu (le connecteur fournit déjà `ImageSolver` pendant les tests).

### Hors périmètre
- Tri des poses et empilement ; mosaïques (non testées) ; images large bande.
- MultiscaleGradientCorrection : les fichiers MARS ne sont pas installés.
- Aperçu dans le dialogue et choix automatique des réglages.

## Critères de succès
1. **Tests synthétiques** : bords bruités ou vides de largeur connue retrouvés à 8 px près ; image sans bord abîmé non recadrée ; ciel ramené à 0,002 ; décalages de ciel connus retrouvés ; coordonnées absentes → erreur claire, source intacte et aucune vue oubliée.
2. **Sh2-132, même entrée que la chaîne manuelle** (`…_drizzle_2x_autocrop.xisf`) : aucun recadrage ; par rapport au master existant, ciel par canal à 2 % près, écart-type de la différence inférieur au bruit du ciel, ΣO/ΣHa = 0,353 ± 0,01, donc même préréglage conseillé.
3. **Autres provenances** : l'empilement AstroWizard de SH2-142 et l'empilement Seestar de SH2-142 vont au bout, et `HOO.analyzeTarget` y conseille le Classique, sans avertissement de fond.
4. **Dialogue** : exécution lancée depuis le dialogue, réglages mémorisés, case grisée si un process manque.
5. Suite rapide existante toujours PASS ; durées mesurées et citées.
6. **Validation visuelle par l'utilisateur** du master de SH2-142.

## Risques
| Risque | Parade |
|---|---|
| Nébuleuse remplissant le champ, prise pour un gradient | Avertissement du bilan ; étape décochable. |
| Nébuleuse remplissant le champ : les tuiles sombres ne sont pas du ciel | Ciel affiché dans le bilan ; même limite que la méthode manuelle. |
| Le recadrage efface la solution astrométrique existante (vérifié le 2026-12-23) | Nouvelle résolution après tout recadrage effectif. |
| Bruit quantifié des empilements Seestar 16 bits | Mesurer le bruit sur de larges bandes ; critère 3. |
| Changement d'API d'`ImageSolver` | Version minimale imposée ; appel isolé dans une seule fonction. |
| Réglages enregistrés d'`ImageSolver` qui ouvrent des fenêtres ou écrivent des fichiers | Ces options sont désactivées à chaque appel, comme le fait le connecteur. |
