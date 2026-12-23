// Test du dialogue de HOO Prep sans l'afficher : il travaille sur le bundle de HOOComposer.js, qui le contient
// (node tests/tools/bundle.js src/HOOComposer.js tests/build/HOOComposer.bundle.js).
// Inclure avant : assert.js, le bundle, fixtures.js, test_stats.js, test_prep.js, test_dialog.js (runAndClose).
// Les réglages vont sous un préfixe de test, effacé à la fin.

function clearPrepSettings() {
   PREP.settingsKeys().forEach(function (k) { Settings.remove("HOOPrepTest/" + k); });
}

function setHeader(w, list) {
   w.keywords = list.map(function (k) { return new FITSKeyword(k[0], k[1], ""); });
}

var PREP_HEADER = [["RA", "334.9375"], ["DEC", "-56.2825"], ["XPIXSZ", "1.45"], ["FOCALLEN", "260."]];

function test_prep_settings() {
   var s = PREP.loadSettings();
   PREP.settingsKeys().forEach(function (k) { assertTrue(s[k] === PREP.DEFAULTS[k], "défaut de " + k + " : " + s[k]); });
   assertTrue(!("coords" in s) && !("show" in s), "coordonnées non mémorisées");
   s.crop = false;
   s.stellar = 0.25;
   s.sensor = "Sony IMX571";
   PREP.saveSettings(s);
   assertTrue(JSON.stringify(PREP.loadSettings()) === JSON.stringify(s), "réglages relus");
   clearPrepSettings();
   return pass("prep : réglages mémorisés");
}

function test_prep_dialog_controls() {
   var d = new HOOPrepDialog();
   assertTrue(d.controls.crop.checked && d.controls.sensor.currentItem === d.sensors.indexOf("Sony IMX585"), "défauts affichés");
   assertNear(d.controls.ha.value, 656.3, 1e-6, "longueur d'onde affichée");
   d.controls.gradient.checked = false;
   d.controls.gradient.onCheck(false);
   d.controls.stellar.onValueUpdated(0.3);
   d.controls.oiiiWidth.onValueUpdated(3);
   d.controls.sensor.onItemSelected(0);
   runAndClose(d);

   d = new HOOPrepDialog();
   assertTrue(!d.controls.gradient.checked && d.controls.sensor.currentItem === 0, "réglages relus à l'ouverture");
   assertNear(d.controls.stellar.value, 0.3, 1e-6, "curseur relu");
   assertNear(d.controls.oiiiWidth.value, 3, 1e-6, "largeur relue");
   d.resetButton.onClick();
   assertTrue(d.controls.gradient.checked && d.state.sensor === "Sony IMX585", "réinitialisé");
   assertNear(d.controls.stellar.value, 0.4, 1e-6, "curseur réinitialisé");
   return pass("dialogue prep : contrôles et mémorisation");
}

function test_prep_dialog_view() {
   var a = prepWindow(64, 48, 0.03, 1e-4, null), b = prepWindow(64, 48, 0.03, 1e-4, null);
   try {
      var active = ImageWindow.activeWindow, other = !active.isNull && active.mainView.id === a.mainView.id ? b : a;
      var d = new HOOPrepDialog(other.mainView);
      assertTrue(d.targetView.id === other.mainView.id, "vue demandée choisie : " + d.targetView.id);
      assertTrue(d.viewList.currentView.id === other.mainView.id, "vue demandée dans la liste");
      d = new HOOPrepDialog();
      assertTrue(active.isNull ? d.targetView === null : d.targetView.id === active.mainView.id, "sans vue : image active");
   } finally {
      a.forceClose();
      b.forceClose();
   }
   return pass("dialogue prep : vue de départ");
}

function test_prep_dialog_coordinates() {
   var w = prepWindow(64, 48, 0.03, 1e-4, null), d = new HOOPrepDialog();
   try {
      setHeader(w, PREP_HEADER);
      d.setTarget(w.mainView);
      var c = d.coordinates();
      assertNear(c.ra, 334.9375, 1e-6, "RA de l'en-tête");
      assertNear(c.dec, -56.2825, 1e-6, "DEC de l'en-tête");
      assertNear(c.scale, 1.1503, 1e-3, "échelle de l'en-tête");
      assertTrue(!d.coordOpen, "groupe replié : rien ne manque");

      setHeader(w, PREP_HEADER.slice(0, 1));
      d.setTarget(w.mainView);
      assertTrue(d.coordOpen && d.coordEdits.dec.text === "", "groupe ouvert, DEC vide");
      d.show();
      assertTrue(d.coordSection.visible && d.coordBar.isExpanded(), "champs visibles");
      var h = d.height;
      setHeader(w, PREP_HEADER);
      d.setTarget(w.mainView);
      assertTrue(!d.coordSection.visible && d.height < h, "groupe replié, dialogue réduit : " + h + " → " + d.height);
      assertTrue(d.closeButton.position.y + d.closeButton.height <= d.height, "boutons dans le dialogue");
      d.hide();
      setHeader(w, PREP_HEADER.slice(0, 1));
      d.setTarget(w.mainView);
      d.coordEdits.dec.text = " -56,5 ";
      assertNear(d.coordinates().dec, -56.5, 1e-9, "virgule décimale acceptée");
      assertTrue(d.coordinates().scale === null, "champ vide : valeur absente");
      ["-56 30 00", "95"].forEach(function (t) {
         d.coordEdits.dec.text = t;
         var msg = prepError(function () { d.coordinates(); });
         assertTrue(msg.indexOf("déclinaison") >= 0, "valeur refusée « " + t + " » : " + msg);
      });
   } finally {
      w.forceClose();
   }
   return pass("dialogue prep : coordonnées");
}

function test_prep_dialog_missing_tools() {
   var bxt = PREP.hasBXT, nxt = HOO.hasNXT;
   try {
      PREP.hasBXT = HOO.hasNXT = function () { return false; };
      var d = new HOOPrepDialog();
      ["sharpen", "denoise"].forEach(function (k) {
         assertTrue(!d.controls[k].enabled && !d.controls[k].checked, "case grisée : " + k);
         assertTrue(d.controls[k].text.indexOf("absent") > 0, "explication : " + d.controls[k].text);
      });
      assertTrue(!d.controls.stellar.enabled && !d.controls.denoiseAmount.enabled, "réglages grisés");
      var p = d.processParams();
      assertTrue(p.sharpen === false && p.denoise === false, "étapes sautées");
      assertTrue(d.state.sharpen && d.state.denoise, "choix de l'utilisateur gardé");
   } finally {
      PREP.hasBXT = bxt;
      HOO.hasNXT = nxt;
   }
   return pass("dialogue prep : process absents");
}

function test_prep_dialog_run() {
   var process = PREP.process, w = prepWindow(64, 48, 0.03, 1e-4, null), d = new HOOPrepDialog();
   var errors = [], reports = [], got = null, masters = [];
   d.showError = function (e) { errors.push(e.message); };
   d.showReport = function (t) { reports.push(t); };
   try {
      d.setTarget(null);
      d.runProcess();
      assertTrue(errors.length === 1 && errors[0].indexOf("Choisissez") === 0, "aucune image : " + errors);

      // Vraie chaîne, sans coordonnées ni recadrage : erreur affichée, dialogue utilisable.
      d.state.crop = false;
      d.setTarget(w.mainView);
      d.runProcess();
      assertTrue(errors.length === 2 && errors[1].indexOf("Coordonnées absentes") === 0, "erreur affichée : " + errors);
      assertTrue(d.enabled && reports.length === 0, "dialogue rendu à l'utilisateur");
      assertTrue(d.resultView === null, "aucun master après une erreur");

      setHeader(w, PREP_HEADER);
      d.setTarget(w.mainView);
      PREP.process = function (view, p) {
         got = { id: view.id, p: p };
         masters.push(prepWindow(64, 48, 0.001, 1e-4, null));
         return { window: masters[masters.length - 1], report: {
            result: "X_master", width: 1, height: 1, margins: null, solution: { scale: 1, controlPoints: 9, reused: false },
            gradient: null, pedestal: [0, 0, 0], sky: [0, 0, 0], clipped: 0, times: []
         } };
      };
      d.runProcess();
      assertTrue(got.id === w.mainView.id && got.p.crop === false && got.p.sensor === "Sony IMX585", "réglages transmis");
      assertNear(got.p.coords.ra, 334.9375, 1e-6, "coordonnées transmises");
      assertTrue(reports.length === 1 && reports[0].indexOf("X_master") > 0, "bilan affiché : " + reports);
      assertTrue(PREP.loadSettings().crop === false, "réglages mémorisés à l'exécution");
      assertTrue(d.resultView.id === masters[0].mainView.id, "master produit : " + d.resultView);
      d.runProcess();
      assertTrue(masters.length === 2 && d.resultView.id === masters[1].mainView.id, "dernier master gardé");
      PREP.process = function () { throw new Error("échec"); };
      d.runProcess();
      assertTrue(errors.length === 3 && d.resultView.id === masters[1].mainView.id, "master gardé après un échec");
   } finally {
      PREP.process = process;
      w.forceClose();
      masters.forEach(function (m) { m.forceClose(); });
   }
   return pass("dialogue prep : exécution et erreurs");
}

function test_prep_dialog() {
   var saved = PREP.SETTINGS_PREFIX, out = [];
   PREP.SETTINGS_PREFIX = "HOOPrepTest/";
   try {
      [test_prep_settings, test_prep_dialog_controls, test_prep_dialog_view, test_prep_dialog_coordinates,
         test_prep_dialog_missing_tools, test_prep_dialog_run].forEach(function (t) {
         clearPrepSettings();
         out.push(t());
      });
   } finally {
      clearPrepSettings();
      PREP.SETTINGS_PREFIX = saved;
   }
   return out.join("\n");
}
