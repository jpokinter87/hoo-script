# HOO Composer

Script PixInsight (PJSR) qui compose une image HOO à partir d'un master RGB linéaire
pris avec un capteur couleur derrière un filtre bibande Hα/OIII.

Statut : en développement. Voir `docs/superpowers/specs/` (spécification) et `docs/superpowers/plans/` (plan).

## Tests

Les tests se lancent dans PixInsight via le connecteur MCP (`run_pjsr`), en incluant
`tests/assert.js`, `src/HOOCore.js` puis le fichier de test ; chaque test affiche `PASS <nom>`.
