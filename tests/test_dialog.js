// Test du dialogue sans l'afficher : il travaille sur le bundle de HOOComposer.js
// (node tests/tools/bundle.js src/HOOComposer.js tests/build/HOOComposer.bundle.js).
// include : assert.js, le bundle, fixtures.js, test_settings.js, test_process.js, ce fichier.
// Les réglages vont sous un préfixe de test, effacé à la fin.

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
   assertNear(d.state.gO, 1, 0, "Classique appliqué");
   assertNear(d.controls.gO.value, 1, 1e-9, "curseur de Classique");

   d.controls.noirHa_on.checked = true;
   d.controls.noirHa_on.onCheck(true);
   assertTrue(d.controls.noirHa_val.enabled, "valeur du seuil activée");
   assertTrue(d.presetCombo.currentItem === 2, "seuil imposé → Personnalisé");

   d.onClose();
   var r = HOO.loadSettings();
   assertTrue(r.preset === "classic" && r.noirHa_on === true, "réglages mémorisés à la fermeture");
   return pass("dialogue : contrôles et mémorisation");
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
      for (var i = 0; i < HOO.MANUAL_THRESHOLDS.length; i++) {
         var t = HOO.MANUAL_THRESHOLDS[i];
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

function test_dialog() {
   var savedPrefix = HOO.SETTINGS_PREFIX;
   HOO.SETTINGS_PREFIX = "HOOComposerTest/";
   clearTestSettings(HOO.SETTINGS_PREFIX);
   var d = null;
   try {
      d = new HOODialog();
      return [test_dialog_controls(d), test_dialog_apply(d)].join("\n");
   } finally {
      clearTestSettings(HOO.SETTINGS_PREFIX);
      HOO.SETTINGS_PREFIX = savedPrefix;
   }
}
