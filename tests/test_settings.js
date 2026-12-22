// Tests du modèle de réglages du dialogue : préréglages, « Personnalisé »,
// seuils manuels et mémorisation avec Settings.

function test_presetParams() {
   var p = HOO.presetParams("orangeV3");
   assertTrue(p.preset === "orangeV3", "nom du préréglage");
   assertNear(p.kLeak, HOO.DEFAULTS_A.kLeak, 0, "réglage de l'étage A");
   assertNear(p.gH, HOO.PRESETS.orangeV3.gH, 0, "coefficient du préréglage");
   assertNear(p.starsF, 1, 0, "étoiles à pleine intensité");
   assertTrue(p.masROIAuto === true, "région de fond automatique");
   assertTrue(p.noirHa_on === false, "seuils automatiques");
   var c = HOO.presetParams("classic");
   assertTrue(c.method === "nbn" && p.method === "formulas", "mode de chaque préréglage");
   assertNear(c.nbnO3Boost, HOO.PRESETS.classic.nbnO3Boost, 0, "Classique : réglage NBN du préréglage");
   // Chaque réglage du dialogue a une valeur dans un préréglage, dans ses bornes.
   for (var i = 0; i < HOO.PARAMS.length; i++) {
      var d = HOO.PARAMS[i];
      var v = p[d.key];
      if (d.type === "bool")
         assertTrue(typeof v === "boolean", "booléen " + d.key);
      else
         assertTrue(typeof v === "number" && v >= d.min && v <= d.max, "bornes de " + d.key + " = " + v);
   }
   return pass("presetParams");
}

function test_matchPreset() {
   assertTrue(HOO.matchPreset(HOO.presetParams("orangeV3")) === "orangeV3", "Orange v3 reconnu");
   assertTrue(HOO.matchPreset(HOO.presetParams("classic")) === "classic", "Classique reconnu, et non pris pour Orange v3 (mêmes curseurs, autre mode)");
   var p = HOO.presetParams("orangeV3");
   p.gH = 0.5;
   assertTrue(HOO.matchPreset(p) === "custom", "curseur bougé → Personnalisé");
   p = HOO.presetParams("orangeV3");
   p.noirHa_on = true;
   assertTrue(HOO.matchPreset(p) === "custom", "seuil manuel → Personnalisé");
   p = HOO.presetParams("orangeV3");
   p.noirHa_val = 0.3;   // valeur d'un seuil automatique : sans effet
   p.keepStarless = true; // option de sortie : hors préréglage
   assertTrue(HOO.matchPreset(p) === "orangeV3", "valeurs ignorées");
   return pass("matchPreset");
}

function test_toProcessParams() {
   var s = HOO.presetParams("orangeV3");
   s.noirHa_val = 0.2;
   var p = HOO.toProcessParams(s);
   assertTrue(!("noirHa" in p), "seuil automatique absent");
   assertTrue(p.masROI === "auto", "région automatique");
   assertTrue(!("noirHa_on" in p) && !("masROIAuto" in p), "clés du dialogue retirées");
   s.noirHa_on = true;
   s.masROIAuto = false;
   p = HOO.toProcessParams(s);
   assertNear(p.noirHa, 0.2, 0, "seuil manuel transmis");
   assertTrue(p.masROI === null, "MAS seul");
   return pass("toProcessParams");
}

function clearTestSettings(prefix) {
   var keys = HOO.settingsKeys();
   for (var i = 0; i < keys.length; i++)
      Settings.remove(prefix + keys[i]);
}

function test_settingsRoundTrip() {
   var prefix = "HOOComposerTest/";
   try {
      var s = HOO.presetParams("classic");
      s.gH = 0.42;
      s.lhe2 = false;
      s.porteO_on = true;
      s.porteO_val = 0.1234;
      HOO.saveSettings(s, prefix);
      var r = HOO.loadSettings(prefix);
      assertTrue(r.preset === "classic", "préréglage relu");
      assertNear(r.gH, 0.42, 1e-12, "nombre relu");
      assertTrue(r.lhe2 === false, "booléen relu");
      assertTrue(r.porteO_on === true, "seuil manuel relu");
      assertNear(r.porteO_val, 0.1234, 1e-12, "valeur du seuil relue");
      // Sans réglages enregistrés : Orange v3.
      clearTestSettings(prefix);
      var d = HOO.loadSettings(prefix);
      assertTrue(HOO.matchPreset(d) === "orangeV3", "défaut Orange v3");
   } finally {
      clearTestSettings(prefix);
   }
   return pass("settings aller-retour");
}

// Niveau simplifié : 8 réglages numériques marqués simple, plus keepStarless.
function test_simpleLevel() {
   var expected = ["gammaHa", "gammaO", "kN", "b", "lhe1Amount", "lhe2Amount", "starsF", "starsSat"];
   var num = [], bools = [];
   for (var i = 0; i < HOO.PARAMS.length; i++) {
      var d = HOO.PARAMS[i];
      if (!d.simple) continue;
      (d.type === "bool" ? bools : num).push(d.key);
   }
   assertTrue(num.sort().join(",") === expected.sort().join(","), "réglages simplifiés : " + num.join(","));
   assertTrue(bools.join(",") === "keepStarless", "option simplifiée : " + bools.join(","));
   var p = HOO.presetParams("orangeV3");
   assertTrue(p.expert === false, "niveau simplifié par défaut");
   p.expert = true;
   assertTrue(HOO.matchPreset(p) === "orangeV3", "expert ignoré par matchPreset");
   assertTrue(!("expert" in HOO.toProcessParams(p)), "expert absent des paramètres du calcul");
   var prefix = "HOOComposerTest/";
   try {
      HOO.saveSettings(p, prefix);
      assertTrue(HOO.loadSettings(prefix).expert === true, "expert mémorisé");
   } finally {
      clearTestSettings(prefix);
   }
   return pass("niveau simplifié");
}

function test_settings() {
   return [test_presetParams(), test_matchPreset(), test_toProcessParams(),
      test_settingsRoundTrip(), test_simpleLevel()].join("\n");
}
