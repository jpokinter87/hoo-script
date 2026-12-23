# Bouton « Préparer avec HOO Prep… » dans HOO Composer (spécification)

Date : 2026-12-23. Statut : **fait** (validée, réalisée et essayée par l'utilisateur le 2026-12-23). Plan : `docs/superpowers/plans/2026-12-23-bouton-hoo-prep-plan.md`.

## Contexte

Quand l'image choisie ressemble à un empilement brut, HOO Composer affiche seulement un avertissement. Il faut fermer le dialogue, lancer HOO Prep depuis le menu, relancer HOO Composer et choisir le master. L'utilisateur : « ne serait-il pas plus simple d'afficher un bouton permettant de lancer cette opération directement depuis le dialogue de HOO Composer ? »

**Choix de l'utilisateur (2026-12-23)** : dialogue de HOO Prep intégré à HOO Composer (et non lancé comme un script à part) ; analyse faite dès le choix de l'image.

## Comportement

1. **Analyse automatique** : elle se fait à l'ouverture du dialogue, si une image est active, puis à chaque choix d'image. Aujourd'hui, elle attend « Analyser » ou le premier aperçu. Durée : environ une seconde.
   - Une image refusée (niveaux de gris) affiche la raison dans la ligne d'analyse, sans fenêtre d'erreur.
   - Le bouton « Analyser » est retiré : il ne ferait que répéter l'analyse, car l'image ne peut pas changer tant que le dialogue est ouvert.
2. **Bouton « Préparer avec HOO Prep… »** : placé sous « Appliquer : … », visible seulement si l'analyse signale un fond élevé (médiane d'un canal au-dessus de 0,01, critère inchangé). Rien n'est bloqué : aperçu et exécution restent possibles.
   - Ajout du 2026-12-23, demandé après l'essai : cadre orange autour du bouton, qui clignote 10 s à chaque analyse d'une image brute, puis reste allumé.
3. **Clic** : le dialogue de HOO Prep s'ouvre, avec l'image de HOO Composer déjà choisie et les réglages mémorisés de HOO Prep. Rien n'est lancé sans « Exécuter ».
4. **Après l'exécution** : le bilan s'affiche et le dialogue de HOO Prep reste ouvert, comme depuis le menu. On peut donc recommencer avec d'autres réglages si le bilan avertit d'un gradient élevé.
5. **À la fermeture de HOO Prep** :
   - au moins un master produit : HOO Composer choisit le **dernier** et l'analyse. L'avertissement et le bouton disparaissent. Les réglages de HOO Composer ne changent pas et aucun aperçu n'est lancé ;
   - aucun master (annulation, erreur) : rien ne change.

HOO Prep reste disponible seul dans le menu, sans changement.

## Conception

### Fichiers
- `src/HOOPrepDialog.js` (nouveau) : `PREP_TITLE`, `COORD_FIELDS` et la classe `HOOPrepDialog`, déplacés tels quels depuis `HOOPrep.js`, puis, **en fin de fichier**, l'inclusion d'`ImageSolver.js` et ses deux macros.
- `src/HOOPrep.js` : en-tête, inclusions et `main()`.
- `src/HOOComposer.js` : inclut `HOOPrepCore.js` en tête, et `HOOPrepDialog.js` **juste avant `main()`**.
- `src/HOOCore.js` : `analyzeTarget` rend en plus `rawStack` (vrai si le fond est élevé), pour que le dialogue ne dépende pas du texte de l'avertissement.

**Pourquoi inclure en fin de fichier** : `ImageSolver.js` définit les macros `TITLE` et `VERSION`, qui remplacent ces mots dans tout le texte qui suit. HOO Composer emploie les deux (`TITLE`, `HOO.VERSION`). Placée après la classe `HOODialog`, l'inclusion ne les touche pas, sans rien renommer. Seul `main` porte un nom commun aux deux ; ImageSolver ne définit pas le sien en mode bibliothèque.

### Dialogues
- `HOOPrepDialog` accepte une vue facultative ; sans elle, l'image active est choisie, comme aujourd'hui. Il garde dans `resultView` la vue du dernier master produit (`null` au départ).
- `HOODialog` : une méthode `setTarget(view)` choisit l'image et lance l'analyse. Elle sert à l'ouverture, au choix dans la liste et au retour de HOO Prep.
- Vérifié dans PixInsight 1.9.5 : `ViewList` accepte une image créée après l'ouverture du dialogue, et une sélection faite par le code ne déclenche pas `onViewSelected`. `setTarget` doit donc être appelée explicitement.

### Version minimale
HOO Composer passe de PixInsight 1.9.4 à **1.9.5**, imposé par `ImageSolver`. BlurXTerminator et la base Gaia ne deviennent pas nécessaires à HOO Composer : HOO Prep les vérifie au moment de s'en servir.

### Tests et documentation
- `tests/tools/bundle.js` : le bundle de HOO Composer contiendra aussi HOO Prep. Charger les deux déclarerait deux fois `HOOPrepDialog`, ce qui est une erreur : les tests n'utiliseront plus que celui de HOO Composer.
- README et PDF : utilisation, version minimale, liste des fichiers, lancement des tests, une figure du bouton.

## Hors périmètre
- **Meilleure détection.** Une image déjà étirée déclenche aussi l'avertissement, alors que HOO Prep ne lui convient pas ; un brut à fond très sombre passe inaperçu. Le texte garde donc sa forme interrogative (« empilement brut ? »).
- Enchaînement automatique préparation puis composition ; enregistrement du master sur disque.

## Critères de succès
1. **Analyse** : `rawStack` vrai sur une image synthétique à fond 0,03, faux à fond 0,002.
2. **Dialogue** : analyse présente dès l'ouverture et après chaque choix ; image en niveaux de gris signalée sans fenêtre ; bouton visible seulement si `rawStack`.
3. **Retour** (avec `PREP.process` remplacé par une version factice) : après deux exécutions, le dernier master est choisi et analysé ; après une annulation ou une erreur, image, analyse et réglages sont inchangés ; aucune vue oubliée.
4. Suite rapide entière PASS (72 aujourd'hui, plus les nouveaux tests).
5. **Dans le vrai PixInsight, par l'utilisateur** : les deux scripts se lancent depuis le menu, et un empilement brut va jusqu'à l'image HOO sans quitter HOO Composer. Ce contrôle est indispensable : les tests ne passent pas par les vraies directives `#include`.

## Risques
| Risque | Parade |
|---|---|
| Ouverture de HOO Composer ralentie par le chargement d'`ImageSolver` | À apprécier au critère 5 ; si c'est gênant, revoir le choix de l'intégration. |
| Un futur `ImageSolver` incompatible empêcherait aussi HOO Composer de s'ouvrir | Dépendance acceptée avec l'intégration ; elle tient à une seule inclusion, facile à retirer. |
| Une seconde d'attente à chaque image parcourue dans la liste | Mesurer sur un grand master (4134 × 7438). |
