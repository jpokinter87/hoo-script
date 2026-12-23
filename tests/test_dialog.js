// Test du dialogue sans l'afficher : il travaille sur le bundle de HOOComposer.js
// (node tests/tools/bundle.js src/HOOComposer.js tests/build/HOOComposer.bundle.js).
// include : assert.js, le bundle, fixtures.js, measure_hoo.js, test_stats.js, test_settings.js, test_process.js,
// test_analysis.js, test_prep_dialog.js, ce fichier.
// Les réglages vont sous un préfixe de test, effacé à la fin.

// Ouvre le dialogue comme main() et le ferme par « Fermer » (cancel), comme l'utilisateur.
function runAndClose(d) {
   var t = new Timer(0.3, false);
   t.onTimeout = function () { d.cancel(); };
   t.start();
   d.run();
}

function test_dialog_controls(d) {
   assertTrue(d.presetCombo.currentItem === 0, "Orange v3 affiché à l'ouverture");
   assertNear(d.controls.gH.value, 0.56, 1e-9, "curseur rempli depuis les réglages");

   d.controls.gH.setValue(0.5);
   d.controls.gH.onValueUpdated(0.5);
   assertTrue(d.presetCombo.currentItem === 2, "curseur bougé → Personnalisé");

   d.defaultsButton.onClick();
   assertTrue(d.presetCombo.currentItem === 0, "Valeurs par défaut → Orange v3");
   assertNear(d.controls.gH.value, 0.56, 1e-9, "curseur remis");

   d.presetCombo.currentItem = 1;
   d.presetCombo.onItemSelected(1);
   assertTrue(d.state.method === "nbn" && d.state.preset === "classic", "Classique appliqué");

   assertTrue(d.presetCombo.currentItem === 1, "Classique affiché");
   assertNear(d.controls.nbnO3Boost.value, HOO.PRESETS.classic.nbnO3Boost, 1e-9, "curseur NBN rempli");
   // Grisage vérifié ici : après execute(), le dialogue fermé dit tous ses contrôles désactivés.
   assertTrue(!d.controls.nbnO3Boost.enabled, "renfort automatique : curseur grisé");
   d.controls.nbnO3Auto.checked = false;
   d.controls.nbnO3Auto.onCheck(false);
   assertTrue(d.controls.nbnO3Boost.enabled && d.presetCombo.currentItem === 2, "case décochée : curseur rendu");
   d.controls.nbnO3Auto.checked = true;
   d.controls.nbnO3Auto.onCheck(true);
   assertTrue(!d.controls.nbnO3Boost.enabled && d.presetCombo.currentItem === 1, "case recochée : Classique, curseur grisé");

   d.controls.noirC_on.checked = true;
   d.controls.noirC_on.onCheck(true);
   assertTrue(d.controls.noirC_val.enabled, "valeur du point noir activée");
   assertTrue(d.presetCombo.currentItem === 2 && d.state.method === "nbn", "point noir imposé → Personnalisé, mode gardé");

   runAndClose(d);
   var r = HOO.loadSettings();
   assertTrue(r.preset === "classic" && r.noirC_on === true, "réglages mémorisés à la fermeture");
   assertTrue(r.method === "nbn", "mode relu avec le préréglage");
   return pass("dialogue : contrôles et mémorisation");
}

// Niveaux de réglages. La visibilité n'a de sens que dialogue affiché : on l'affiche
// sans le rendre modal, le temps du test.
function test_dialog_levels(d) {
   d.resetTo("orangeV3");
   d.controls.gH.setValue(0.5);
   d.controls.gH.onValueUpdated(0.5);           // Personnalisé, valeur masquée en simplifié
   var before = JSON.stringify(d.state), item = d.presetCombo.currentItem;
   try {
      d.show();
      assertTrue(d.expertCheck.checked === false && d.state.expert === false, "simplifié à l'ouverture");
      assertTrue(d.controls.gammaHa.visible && d.controls.starsF.visible, "réglages simplifiés visibles");
      assertTrue(d.controls.keepStarless.visible, "option de sortie visible");
      assertTrue(!d.controls.gH.visible && !d.controls.skyR.visible, "réglages experts masqués");
      assertTrue(!d.groupBars.A.visible, "groupe Canaux masqué");
      assertTrue(d.groupBars.T.visible && d.groupBars.C.visible, "groupes Seuils et Contraste visibles");
      assertTrue(!d.thresholdBlock.visible, "seuils imposés masqués");

      d.expertCheck.checked = true;
      d.expertCheck.onCheck(true);
      assertTrue(d.state.expert === true, "expert dans l'état");
      assertTrue(d.controls.gH.visible && d.groupBars.A.visible, "tout visible en expert");
      assertTrue(d.presetCombo.currentItem === item, "préréglage affiché inchangé");
      var s = JSON.parse(JSON.stringify(d.state));
      s.expert = false;
      assertTrue(JSON.stringify(s) === before, "bascule sans effet sur les réglages");

      // Classique, expert : groupes du mode NBN, canaux Hα/OIII et formules masqués.
      // Les groupes Canaux et Seuils, repliés par défaut, sont ouverts le temps du test.
      d.groupExpanded.A = d.groupExpanded.T = true;
      d.resetTo("classic");
      assertTrue(d.state.expert === true && d.expertCheck.checked, "préréglage : niveau gardé");
      assertTrue(d.groupBars.N.visible && d.groupBars.K.visible, "NBN : groupes NBN et Couleur visibles");
      assertTrue(!d.groupBars.B.visible && !d.controls.gH.visible, "NBN : couleurs des formules masquées");
      assertTrue(d.groupBars.T.visible && d.controls.kNc.visible && !d.controls.kN.visible, "NBN : seuils, kNc seul");
      assertTrue(d.thresholdBlock.visible && d.thresholdRows.noirC.visible && !d.thresholdRows.noirHa.visible,
         "NBN : point noir imposable, seuils des formules masqués");
      assertTrue(d.controls.masTarget.visible && !d.controls.kLeak.visible && d.controls.nxtRGB.visible,
         "NBN : MAS (étoiles) et NXT de l'entrée visibles, fuite masquée");

      d.expertCheck.checked = false;
      d.expertCheck.onCheck(false);
      assertTrue(!d.controls.gH.visible && d.presetCombo.currentItem === 1, "retour au simplifié");
      assertTrue(d.controls.nbnO3Boost.visible && d.controls.satC.visible && d.controls.kNc.visible,
         "NBN simplifié : réglages principaux visibles");
      assertTrue(!d.controls.gammaHa.visible && !d.controls.nbnScnr.visible && !d.thresholdBlock.visible,
         "NBN simplifié : le reste masqué");

      // Repasser à Orange v3 rend les groupes des formules.
      d.resetTo("orangeV3");
      assertTrue(d.controls.gammaHa.visible && !d.groupBars.N.visible && !d.groupBars.K.visible,
         "formules : groupes NBN masqués");
   } finally {
      d.groupExpanded.A = d.groupExpanded.T = false;
      d.hide();
   }
   return pass("dialogue : niveaux de réglages");
}

// La hauteur du dialogue suit les lignes visibles, dans les deux sens (groupes par défaut).
function test_dialog_height(d) {
   try {
      d.show();
      d.state.expert = false;
      d.resetTo("orangeV3");
      var hS = d.height;
      d.state.expert = true;
      d.resetTo("orangeV3");
      var hF = d.height;
      d.resetTo("classic");
      var hN = d.height, inside = d.applyButton.position.y + d.applyButton.height <= d.height;
      d.state.expert = false;
      d.resetTo("orangeV3");
      var hS2 = d.height;
      assertTrue(inside, "boutons dans le dialogue");
      assertTrue(hF !== hN && hN > hS && hS2 === hS,
         "hauteur : simplifié " + hS + ", formules " + hF + ", NBN " + hN + ", retour " + hS2);
   } finally {
      d.state.expert = false;
      d.resetTo("orangeV3");
      d.hide();
   }
   return pass("dialogue : hauteur selon le mode");
}

// Appliquer en Classique : point noir calculé affiché, image = HOO.process (tolérance).
function test_dialog_apply_classic(d) {
   var crop = openIC405Crop("hoo_test_dlgc");
   var ref = null;
   try {
      d.resetTo("classic");
      d.targetView = crop.mainView;
      d.apply();
      assertTrue(HOO.viewExists("hoo_test_dlgc_HOO"), "vue produite par Appliquer (Classique)");
      var o3 = d.controls.nbnO3Boost, found = d.state.nbnO3Boost;
      assertTrue(found >= HOO.NBN_AUTO.min && found <= HOO.NBN_AUTO.max && Math.abs(o3.value - found) < 1e-3,
         "renfort automatique affiché (" + found + ")");
      assertTrue(d.presetCombo.currentItem === 1, "renfort automatique : toujours Classique");
      d.controls.nbnO3Auto.checked = false;
      d.controls.nbnO3Auto.onCheck(false);
      assertTrue(d.state.nbnO3Boost === found && d.presetCombo.currentItem === 2,
         "case décochée : valeur gardée");
      d.controls.nbnO3Auto.checked = true;
      d.controls.nbnO3Auto.onCheck(true);
      assertTrue(d.state.noirC_val > 0 && !d.state.noirC_on, "point noir calculé affiché, non imposé");
      ref = HOO.process(crop.mainView, { preset: "classic", show: false });
      assertNear(d.state.noirC_val, ref.thresholds.noirC, 1e-3, "noirC = HOO.process");
      var dm = meanAbsDiff(ref.hoo.mainView.image, ImageWindow.windowById("hoo_test_dlgc_HOO").mainView.image);
      assertTrue(dm.mean < 2e-3 && dm.max < 0.05, "Appliquer (Classique) = HOO.process (écart moyen " +
         dm.mean.toExponential(2) + ", max " + dm.max.toFixed(4) + ")");
   } finally {
      if (ref) ref.hoo.forceClose();
      if (HOO.viewExists("hoo_test_dlgc_HOO")) ImageWindow.windowById("hoo_test_dlgc_HOO").forceClose();
      crop.forceClose();
   }
   return pass("dialogue : Appliquer (Classique)");
}

function meanAbsDiff(ia, ib) {
   var a = allSamples(ia), b = allSamples(ib);
   var sum = 0, max = 0, count = 0;
   for (var c = 0; c < a.length; c++)
      for (var j = 0; j < a[c].length; j++) {
         var dv = Math.abs(a[c][j] - b[c][j]);
         sum += dv;
         if (dv > max) max = dv;
         count++;
      }
   return { mean: sum / count, max: max };
}

function test_dialog_apply(d) {
   var crop = openIC405Crop("hoo_test_dlg");
   var ref = null;
   try {
      d.resetTo("orangeV3");
      d.targetView = crop.mainView;
      d.apply();
      assertTrue(HOO.viewExists("hoo_test_dlg_HOO"), "vue produite par Appliquer");
      assertTrue(d.state.noirHa_val > 0 && !d.state.noirHa_on, "seuil calculé affiché, non imposé");

      // SXT et NXT ne sont pas strictement reproductibles d'un passage à l'autre
      // (mesuré : écart max 0,008, seuils au 1e-6) : on compare avec tolérance.
      ref = HOO.process(crop.mainView, { show: false });
      var names = HOO.thresholdNames("formulas");
      for (var i = 0; i < names.length; i++) {
         var t = names[i];
         assertNear(d.state[t + "_val"], ref.thresholds[t], 1e-4, "seuil " + t + " = HOO.process");
      }
      var a = allSamples(ref.hoo.mainView.image);
      var b = allSamples(ImageWindow.windowById("hoo_test_dlg_HOO").mainView.image);
      var sum = 0, max = 0, count = 0;
      for (var c = 0; c < a.length; c++)
         for (var j = 0; j < a[c].length; j++) {
            var dv = Math.abs(a[c][j] - b[c][j]);
            sum += dv;
            if (dv > max) max = dv;
            count++;
         }
      assertTrue(sum / count < 1e-3 && max < 0.03, "Appliquer = HOO.process (écart moyen " +
         (sum / count).toExponential(2) + ", max " + max.toFixed(4) + ")");
   } finally {
      if (ref) ref.hoo.forceClose();
      if (HOO.viewExists("hoo_test_dlg_HOO")) ImageWindow.windowById("hoo_test_dlg_HOO").forceClose();
      crop.forceClose();
   }
   return pass("dialogue : Appliquer");
}

function test_dialog_preview(d) {
   var before = openWindowIds();
   var crop = openIC405Crop("hoo_test_dlgp");
   try {
      d.resetTo("orangeV3");
      d.targetView = crop.mainView;
      d.show();   // tailles de la vue de l'aperçu : dialogue affiché
      d.preview();
      assertTrue(d.previewBitmap !== null && d.previewBitmap.width === 600, "bitmap de l'aperçu (600 px)");
      assertTrue(d.previewCache.ch !== null, "étage A gardé en cache");

      // Zoom par la liste : centré.
      var box = d.previewBox, vp = box.viewport;
      assertTrue(d.zoomCombo.numberOfItems === 6 && d.zoomCombo.currentItem === 0, "liste des niveaux, Ajusté");
      var fitK = HOO.zoomFactor(0, 600, 600, vp.width, vp.height);
      d.zoomCombo.currentItem = 5;
      d.zoomCombo.onItemSelected(5);
      assertTrue(d.zoomLevel === 5, "niveau 4:1");
      assertTrue(box.scrollPosition.x === HOO.zoomAt(0, vp.width / 2, fitK, 4, 600, vp.width) &&
         box.scrollPosition.y === HOO.zoomAt(0, vp.height / 2, fitK, 4, 600, vp.height),
         "4:1 centré : " + box.scrollPosition.x + "," + box.scrollPosition.y);

      // Molette vers soi : niveau précédent, point sous la souris fixe.
      var p0 = box.scrollPosition;
      vp.onMouseWheel(40, 30, -120, 0, 0);
      assertTrue(d.zoomLevel === 4 && d.zoomCombo.currentItem === 4, "molette → 2:1");
      assertTrue(box.scrollPosition.x === HOO.zoomAt(p0.x, 40, 4, 2, 600, vp.width), "molette : point fixe");

      // Glisser au bouton gauche.
      p0 = box.scrollPosition;
      vp.onMousePress(100, 100, MouseButton.Left, MouseButton.Left, 0);
      vp.onMouseMove(80, 90, MouseButton.Left, 0);
      vp.onMouseRelease(80, 90, MouseButton.Left, 0, 0);
      assertTrue(box.scrollPosition.x === HOO.clampScroll(p0.x + 20, 1200, vp.width) &&
         box.scrollPosition.y === HOO.clampScroll(p0.y + 10, 1200, vp.height), "glisser");

      // Nouvel aperçu : niveau et position gardés.
      p0 = box.scrollPosition;
      d.preview();
      assertTrue(d.zoomLevel === 4 && box.scrollPosition.x === p0.x && box.scrollPosition.y === p0.y,
         "niveau et position gardés");
      d.hide();
      runAndClose(d);
      var ids = openWindowIds().filter(function (id) { return before.indexOf(id) < 0 && id !== crop.mainView.id; });
      assertTrue(ids.length === 0, "cache libéré à la fermeture : " + ids.join(","));
   } finally {
      HOO.disposePreview(d.previewCache);
      crop.forceClose();
   }
   return pass("dialogue : Aperçu");
}

// Analyse de la cible : à l'ouverture, à chaque choix d'image, jamais par l'aperçu ; bouton du conseil.
// Master entier de SH2-142 : dans le recadrage d'IC 405, la nébuleuse remplit le champ (pas de conseil).
function test_dialog_analysis(d) {
   var before = openWindowIds(), errors = [];
   var src = ImageWindow.open(SH2142_MASTER)[0];
   var gray = new ImageWindow(16, 16, 1, 32, true, false, HOO.uid("test_dialog_gray"));
   d.showError = function (e) { errors.push(e.message); };
   try {
      // Ouverture sur l'image active.
      src.show();
      assertTrue(ImageWindow.activeWindow.mainView.id === src.mainView.id, "image de test active");
      var opened = new HOODialog();
      assertTrue(opened.targetView.id === src.mainView.id && opened.viewList.currentView.id === src.mainView.id,
         "image active choisie à l'ouverture");
      assertTrue(opened.analysis !== null && opened.analysisLabel.text === HOO.analysisText(opened.analysis),
         "analyse à l'ouverture : " + opened.analysisLabel.text);
      src.hide();

      // Choix d'une image, en Classique : ligne remplie, sans aperçu ni bouton de conseil.
      d.show();
      d.previewBitmap = null;
      d.resetTo("classic");
      d.viewList.onViewSelected(src.mainView);
      assertTrue(d.analysis.suggestion === "classic", "SH2-142 → " + d.analysisLabel.text);
      assertTrue(d.analysisLabel.text === HOO.analysisText(d.analysis), "ligne remplie");
      assertTrue(d.previewBitmap === null, "l'analyse ne lance pas l'aperçu");
      assertTrue(!d.suggestButton.visible, "conseil déjà choisi : bouton masqué");
      assertTrue(d.applyButton.position.y + d.applyButton.height <= d.height, "boutons dans le dialogue");

      // En Orange v3, le bouton apparaît ; un clic applique le conseil, sans aperçu à relancer.
      d.resetTo("orangeV3");
      assertTrue(d.suggestButton.visible && d.suggestButton.text === "Appliquer : Classique",
         "bouton du conseil : " + d.suggestButton.text);
      d.suggestButton.onClick();
      assertTrue(d.state.preset === "classic" && d.presetCombo.currentItem === 1, "conseil appliqué");
      assertTrue(!d.suggestButton.visible && d.previewBitmap === null, "bouton masqué, pas d'aperçu lancé");

      // Niveaux de gris : raison dans la ligne, sans fenêtre d'erreur.
      d.resetTo("orangeV3");
      d.viewList.onViewSelected(gray.mainView);
      assertTrue(d.analysis === null && d.analysisLabel.text.indexOf("RGB") > 0, "gris signalé : " + d.analysisLabel.text);
      assertTrue(errors.length === 0 && !d.suggestButton.visible, "ni erreur ni conseil : " + errors);

      // Aucune image : ligne vide.
      d.viewList.onViewSelected({ isNull: true });
      assertTrue(d.targetView === null && d.analysis === null && d.analysisLabel.text === "", "ligne vidée");

      // L'aperçu garde l'analyse ; appliquer le conseil relance l'aperçu affiché.
      d.viewList.onViewSelected(src.mainView);
      var first = d.analysis;
      d.preview();
      assertTrue(errors.length === 0 && d.analysis === first, "aperçu : analyse gardée " + errors);
      var bmp = d.previewBitmap;
      d.suggestButton.onClick();
      assertTrue(d.state.preset === "classic" && d.previewBitmap !== bmp, "aperçu relancé");
   } finally {
      delete d.showError;
      d.hide();
      HOO.disposePreview(d.previewCache);
      d.previewBitmap = null;
      src.forceClose();
      gray.forceClose();
   }
   var ids = openWindowIds().filter(function (id) { return before.indexOf(id) < 0; });
   assertTrue(ids.length === 0, "rien laissé ouvert : " + ids.join(","));
   return pass("dialogue : analyse de la cible");
}

// Bouton « Préparer avec HOO Prep… » : HOO Prep est remplacé par deux exécutions factices.
// Inclure aussi : test_analysis.js (analysisWindow), test_prep_dialog.js (clearPrepSettings).
function test_dialog_prepare(d) {
   var before = openWindowIds(), masters = [], given = null;
   var process = PREP.process, run = HOOPrepDialog.prototype.run, prefix = PREP.SETTINGS_PREFIX;
   var raw = analysisWindow(0.03, 2e-5, 0.004, 0.30);
   PREP.SETTINGS_PREFIX = "HOOPrepTest/";
   clearPrepSettings();
   function prepare(action) {
      HOOPrepDialog.prototype.run = function () {
         given = this.targetView.id;
         this.showReport = this.showError = function () {};
         action(this);
      };
      d.prepareButton.onClick();
   }
   try {
      d.show();
      d.resetTo("orangeV3");
      d.previewBitmap = null;
      d.viewList.onViewSelected(raw.mainView);
      assertTrue(d.analysis.rawStack && d.prepareButton.visible, "empilement brut : bouton visible");
      assertTrue(d.applyButton.position.y + d.applyButton.height <= d.height, "boutons dans le dialogue");
      var settings = JSON.stringify(d.state), first = d.analysis;

      // Cadre : clignote, puis reste allumé ; changer de préréglage ne le relance pas.
      var size = d.prepareFrame.width + "x" + d.prepareFrame.height;
      assertTrue(d.blinkTimer.isRunning && d.prepareLit, "cadre allumé, clignotement lancé");
      d.blinkTimer.onTimeout();
      assertTrue(!d.prepareLit && d.prepareFrame.width + "x" + d.prepareFrame.height === size, "cadre éteint, même taille");
      for (var i = 1; i < BLINK_COUNT; i++) d.blinkTimer.onTimeout();
      assertTrue(d.prepareLit && !d.blinkTimer.isRunning, "fin : cadre allumé, fixe");
      d.resetTo("orangeV3");
      assertTrue(!d.blinkTimer.isRunning && d.prepareLit, "préréglage : pas de nouveau clignotement");
      d.viewList.onViewSelected(raw.mainView);
      assertTrue(d.blinkTimer.isRunning, "nouveau choix : clignotement relancé");
      first = d.analysis;

      // Annulation, puis erreur : rien ne change.
      PREP.process = function () { throw new Error("échec"); };
      [function () {}, function (p) { p.runProcess(); }].forEach(function (action) {
         prepare(action);
         assertTrue(given === raw.mainView.id, "image transmise à HOO Prep : " + given);
         assertTrue(!d.blinkTimer.isRunning && d.prepareLit, "clic : cadre fixe");
         assertTrue(d.targetView.id === raw.mainView.id && d.analysis === first && d.prepareButton.visible,
            "sans master : image et analyse gardées");
         assertTrue(JSON.stringify(d.state) === settings, "sans master : réglages gardés");
      });

      // Deux masters : le dernier est choisi et analysé.
      PREP.process = function () {
         masters.push(analysisWindow(0.001, 2e-5, 0.004, 0.30));
         return { window: masters[masters.length - 1], report: {
            result: "X_master", width: 1, height: 1, margins: null, solution: { scale: 1, controlPoints: 9, reused: false },
            gradient: null, pedestal: [0, 0, 0], sky: [0, 0, 0], clipped: 0, times: []
         } };
      };
      prepare(function (p) { p.runProcess(); p.runProcess(); });
      var id = masters[1].mainView.id;
      assertTrue(masters.length === 2 && d.targetView.id === id && d.viewList.currentView.id === id, "dernier master choisi");
      assertTrue(d.analysis !== first && !d.analysis.rawStack && !d.prepareButton.visible, "master analysé, bouton masqué");
      assertTrue(!d.blinkTimer.isRunning && !d.prepareFrame.visible, "master : cadre masqué");
      d.viewList.onViewSelected(raw.mainView);
      d.hide();
      runAndClose(d);
      assertTrue(!d.blinkTimer.isRunning, "minuterie arrêtée à la fermeture");
      assertTrue(JSON.stringify(d.state) === settings && d.previewBitmap === null, "réglages gardés, aucun aperçu");
   } finally {
      PREP.process = process;
      HOOPrepDialog.prototype.run = run;
      clearPrepSettings();
      PREP.SETTINGS_PREFIX = prefix;
      d.hide();
      raw.forceClose();
      masters.forEach(function (m) { m.forceClose(); });
   }
   var ids = openWindowIds().filter(function (id) { return before.indexOf(id) < 0; });
   assertTrue(ids.length === 0, "rien laissé ouvert : " + ids.join(","));
   return pass("dialogue : bouton HOO Prep");
}

function test_dialog() {
   var savedPrefix = HOO.SETTINGS_PREFIX;
   HOO.SETTINGS_PREFIX = "HOOComposerTest/";
   clearTestSettings(HOO.SETTINGS_PREFIX);
   var d = null;
   try {
      d = new HOODialog();
      return [test_dialog_controls(d), test_dialog_levels(d), test_dialog_height(d), test_dialog_apply(d),
         test_dialog_apply_classic(d), test_dialog_preview(d), test_dialog_analysis(d),
         test_dialog_prepare(d)].join("\n");
   } finally {
      clearTestSettings(HOO.SETTINGS_PREFIX);
      HOO.SETTINGS_PREFIX = savedPrefix;
   }
}
