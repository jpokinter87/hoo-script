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
   assertTrue(c.noirC_on === false && p.noirC_on === false, "seuil du mode NBN automatique");
   // Chaque réglage du dialogue a une valeur dans chaque préréglage, dans ses bornes.
   [p, c].forEach(function (q) {
      for (var i = 0; i < HOO.PARAMS.length; i++) {
         var d = HOO.PARAMS[i];
         var v = q[d.key];
         if (d.type === "bool")
            assertTrue(typeof v === "boolean", q.preset + " : booléen " + d.key);
         else
            assertTrue(typeof v === "number" && v >= d.min && v <= d.max,
               q.preset + " : bornes de " + d.key + " = " + v);
      }
   });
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
   var c = HOO.presetParams("classic");
   c.nbnO3Auto = false;
   c.nbnO3Boost = 1.2;
   assertTrue(HOO.matchPreset(c) === "custom" && c.method === "nbn", "réglage NBN bougé → Personnalisé, mode gardé");
   c = HOO.presetParams("classic");
   c.noirC_on = true;
   assertTrue(HOO.matchPreset(c) === "custom", "point noir imposé → Personnalisé");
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
   var c = HOO.presetParams("classic");
   c.noirC_on = true;
   c.noirC_val = 0.05;
   p = HOO.toProcessParams(c);
   assertNear(p.noirC, 0.05, 0, "point noir du mode NBN transmis");
   assertTrue(p.method === "nbn" && p.preset === "classic", "mode transmis");
   return pass("toProcessParams");
}

function clearTestSettings(prefix) {
   var keys = HOO.settingsKeys();
   for (var i = 0; i < keys.length; i++)
      Settings.remove(prefix + keys[i]);
   Settings.remove(prefix + "settingsVersion");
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

// Réglages visibles au niveau simplifié, dans un mode.
function simpleKeys(method) {
   var num = [], bools = [];
   for (var i = 0; i < HOO.PARAMS.length; i++) {
      var d = HOO.PARAMS[i];
      if (!d.simple || !HOO.paramInMode(d, method)) continue;
      (d.type === "bool" ? bools : num).push(d.key);
   }
   return { num: num.sort().join(","), bools: bools.join(",") };
}

// Niveau simplifié : 8 réglages numériques (formules) ou 13 (NBN), plus keepStarless.
function test_simpleLevel() {
   var f = simpleKeys("formulas"), n = simpleKeys("nbn");
   var expF = ["gammaHa", "gammaO", "kN", "b", "lhe1Amount", "lhe2Amount", "starsF", "starsSat"];
   var expN = ["nbnO3Boost", "nbnHaBlend", "nbnBrightness", "kNc", "satC", "satFaint", "dimFaint", "keepHa", "satMax", "lhe1Amount", "lhe2Amount",
      "starsF", "starsSat"];
   assertTrue(f.num === expF.sort().join(","), "simplifié, formules : " + f.num);
   assertTrue(n.num === expN.sort().join(","), "simplifié, NBN : " + n.num);
   assertTrue(f.bools === "keepStarless" && n.bools === "nbnO3Auto,keepStarless", "option simplifiée : " + f.bools + " / " + n.bools);
   var p = HOO.presetParams("orangeV3");
   assertTrue(p.expert === false, "niveau simplifié par défaut");
   var a = HOO.presetParams("classic");
   a.nbnO3Boost = 1.13;                           // valeur trouvée par le renfort automatique
   assertTrue(HOO.matchPreset(a) === "classic", "renfort automatique : toujours Classique");
   a.nbnO3Auto = false;
   assertTrue(HOO.matchPreset(a) === "custom", "renfort imposé : Personnalisé");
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

// Réglages et seuils selon le mode : en NBN, ni seuils des formules (sauf kNc), ni couleurs
// des formules, ni canaux Hα/OIII ; les groupes NBN (N) et Couleur (K) n'existent qu'en NBN.
function test_paramModes() {
   var byKey = {};
   for (var i = 0; i < HOO.PARAMS.length; i++) {
      var d = HOO.PARAMS[i], inF = HOO.paramInMode(d, "formulas"), inN = HOO.paramInMode(d, "nbn");
      byKey[d.key] = d;
      assertTrue(inF || inN, "réglage sans mode : " + d.key);
      if (d.group === "N" || d.group === "K") assertTrue(inN && !inF, "groupe NBN : " + d.key);
      if (d.group === "B") assertTrue(inF && !inN, "couleurs des formules : " + d.key);
      if (d.group === "T") assertTrue(inN === (d.key === "kNc") && inF === (d.key !== "kNc"), "seuils : " + d.key);
      if (d.group === "C" || d.group === "S" || d.group === "O") assertTrue(inF && inN, "commun : " + d.key);
   }
   ["masTarget", "masAggressiveness", "masDRC", "masContrastRecovery", "masROIAuto", "roiSize"].forEach(function (k) {
      assertTrue(HOO.paramInMode(byKey[k], "nbn"), "MAS (étoiles) en NBN : " + k);
   });
   ["kLeak", "nxtHa", "nxtO", "nxtOn", "nxtOnDetail", "sigmaSmooth", "sigmaFine"].forEach(function (k) {
      assertTrue(!HOO.paramInMode(byKey[k], "nbn"), "canal Hα/OIII masqué en NBN : " + k);
   });
   ["nbnTarget", "nxtRGB", "nbnBlendMode", "nbnHaBlend", "nbnO3Auto", "nbnO3Boost", "nbnShadowpoint", "nbnHighlight",
      "nbnBrightness", "nbnScnr", "contrastC", "satC", "satFaint", "dimFaint", "keepHa", "satLo", "satHi", "satMax", "hueHa", "skyCR", "skyCG", "skyCB", "kNc"].forEach(function (k) {
      assertTrue(byKey[k] !== undefined, "réglage NBN dans le dialogue : " + k);
   });
   assertTrue(HOO.thresholdNames("nbn").join(",") === "noirC", "seuil du mode NBN");
   assertTrue(HOO.thresholdNames("formulas").join(",") === "noirHa,blancHa,seuilO,ampO,porteO,largeurO",
      "seuils des formules");
   return pass("réglages selon le mode");
}

// Réglages enregistrés avant la version 2 (ancien Classique) : on repart du nouveau Classique,
// niveau expert gardé ; Orange v3 se relit tel quel ; la version 2 garde un Classique modifié.
function test_settingsMigration() {
   var prefix = "HOOComposerTest/";
   try {
      var old = HOO.presetParams("classic");
      old.gH = 0.42;           // valeurs quelconques de l'ancien Classique
      old.lhe1Amount = 0.9;
      old.nbnO3Boost = 0.7;
      old.expert = true;
      HOO.saveSettings(old, prefix);
      Settings.remove(prefix + "settingsVersion");   // réglages v1 : pas de numéro
      var r = HOO.loadSettings(prefix);
      var ref = HOO.presetParams("classic");
      ref.expert = true;
      assertTrue(JSON.stringify(r) === JSON.stringify(ref), "v1 Classique → nouveau Classique, expert gardé");
      assertTrue(HOO.matchPreset(r) === "classic" && r.method === "nbn", "Classique reconnu après migration");

      var o = HOO.presetParams("orangeV3");
      o.gH = 0.42;
      HOO.saveSettings(o, prefix);
      Settings.remove(prefix + "settingsVersion");
      r = HOO.loadSettings(prefix);
      assertNear(r.gH, 0.42, 1e-12, "v1 Orange v3 relu tel quel");
      assertNear(r.nbnO3Boost, HOO.PRESETS.orangeV3.nbnO3Boost, 0, "réglage absent en v1 : valeur du préréglage");

      var c = HOO.presetParams("classic");
      c.nbnO3Boost = 1.2;
      c.noirC_on = true;
      c.noirC_val = 0.07;
      HOO.saveSettings(c, prefix);
      assertTrue(Settings.read(prefix + "settingsVersion", DataType.Int32) === HOO.SETTINGS_VERSION &&
         HOO.SETTINGS_VERSION === 2, "version 2 écrite");
      r = HOO.loadSettings(prefix);
      assertTrue(r.method === "nbn" && r.preset === "classic", "v2 : mode relu");
      assertNear(r.nbnO3Boost, 1.2, 1e-12, "v2 : réglage NBN relu");
      assertTrue(r.nbnO3Auto === true, "v2 : renfort automatique relu");
      Settings.remove(prefix + "nbnO3Auto");         // réglages d'avant le renfort automatique
      assertTrue(HOO.loadSettings(prefix).nbnO3Auto === false, "renfort choisi à la main gardé");
      HOO.saveSettings(HOO.presetParams("classic"), prefix);
      Settings.remove(prefix + "nbnO3Auto");
      assertTrue(HOO.loadSettings(prefix).nbnO3Auto === true, "renfort du préréglage → automatique");
      assertTrue(r.noirC_on === true && Math.abs(r.noirC_val - 0.07) < 1e-12, "v2 : point noir imposé relu");
   } finally {
      clearTestSettings(prefix);
   }
   return pass("migration des réglages");
}

function test_settings() {
   return [test_presetParams(), test_matchPreset(), test_toProcessParams(),
      test_settingsRoundTrip(), test_simpleLevel(), test_paramModes(), test_settingsMigration()].join("\n");
}
