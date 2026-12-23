// Figures du PDF : Hα faible et renfort automatique du Classique (NGC 2264, NGC 6992), étapes de
// HOO Prep (empilement de SH2-142). Fichiers lus seulement.
// Inclure : assert.js, HOOCore.js, HOOPrepCore.js, fixtures.js, measure_hoo.js, figures_ic405.js, ce fichier.
// Appels : figuresNgc("/chemin/docs/images"), figuresPrep("/chemin/docs/images").

var NGC2264_MASTER = "/media/data_nvme/Seestar/S30_Pro/NGC2264 (Christmas Tree)/traités/Image01_master.xisf";
var NGC6992_MASTER = "/media/data_nvme/Seestar/S50_Pro/NGC6992 (Dentelles du Cygne Est)/traités/Image01_master.xisf";

// Rend le Classique de path pour chaque [nom de figure, réglages], à la taille d'un petit aperçu.
function classicFigures(dir, path, variants) {
   var opened = ImageWindow.open(path), cache = {};
   try {
      return variants.map(function (v) {
         var p = HOO.withDefaults(v[1], HOO.toProcessParams(HOO.presetParams("classic")));
         var r = HOO.previewUpdate(cache, opened[0].mainView, p, 950);
         try {
            return saveFigure(r.window, dir, v[0], 1) + " (renfort " + r.o3Boost.toFixed(2) + ")";
         } finally {
            r.window.forceClose();
         }
      }).join("\n");
   } finally {
      HOO.disposePreview(cache);
      opened.forEach(function (w) { w.forceClose(); });
   }
}

function figuresNgc(dir) {
   return classicFigures(dir, NGC2264_MASTER, [["22_ngc2264_sans_ha_faible", { keepHa: 0 }], ["23_ngc2264_ha_faible", {}]]) + "\n" +
      classicFigures(dir, NGC6992_MASTER, [["24_ngc6992_renfort_fixe", { nbnO3Auto: false }], ["25_ngc6992_renfort_auto", {}]]);
}

function figuresPrep(dir) {
   var opened = ImageWindow.open(SH2142_DIR + "traités/SH2-142_wizardstack_365f.fits"), id = opened[0].mainView.id;
   var steps = ["_3_gradient", "_5_spcc"], r = null;
   function fig(win, name) {
      var w = HOO.newImage(win.mainView, "$T", "f", 0);
      try {
         displayStretch(w);
         return saveFigure(w, dir, name, Math.ceil(w.mainView.image.width / 700));
      } finally {
         w.forceClose();
      }
   }
   try {
      r = PREP.process(opened[0].mainView, { show: false, keepSteps: true });
      return [fig(opened[0], "26_prep_empilement"), fig(ImageWindow.windowById(id + steps[0]), "27_prep_gradient"),
         fig(ImageWindow.windowById(id + steps[1]), "28_prep_spcc"), fig(r.window, "29_prep_master")].join(", ") +
         "\n" + PREP.reportText(r.report);
   } finally {
      if (r) r.window.forceClose();
      ["_1_recadrage", "_3_gradient", "_4_piedestal", "_5_spcc", "_6_bxt", "_7_nxt"].forEach(function (s) {
         var w = ImageWindow.windowById(id + s);
         if (!w.isNull) w.forceClose();
      });
      opened.forEach(function (w) { w.forceClose(); });
   }
}
