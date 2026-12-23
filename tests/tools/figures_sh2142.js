// Figures du mode NBN (docs/HOO_Composer.pdf) : la chaîne du Classique sur SH2-142 (1692 px),
// réduite de moitié et enregistrée en JPEG. Fichiers lus seulement.
// Inclure : assert.js, HOOCore.js, fixtures.js, measure_hoo.js, figures_ic405.js, ce fichier.
// Appel : figuresSh2142("/chemin/docs/images").

function figuresSh2142(dir) {
   var temps = [], made = [], ch = null;
   function fig(w, name) {
      temps.push(w);
      made.push(saveFigure(w, dir, name, 2));
   }
   var src = ImageWindow.open(SH2142_MASTER)[0];
   try {
      var full = HOO.withDefaults(HOO.DEFAULTS_OUT, HOO.withDefaults(HOO.PRESETS.classic, HOO.DEFAULTS_A));
      ch = HOO.stageA(src.mainView, full);

      var lin = HOO.newImage(src.mainView, "$T", "f", 0);
      temps.push(lin);
      displayStretch(lin);
      made.push(saveFigure(lin, dir, "15_sh2142_lineaire", 2));
      fig(HOO.newImage(HOO.nbnInput(ch, full).mainView, "$T", "f", 0), "16_sh2142_entree_nbn");

      // NBN seul : couleur, ciel et LHE neutralisés.
      var raw = HOO.stageB(ch, HOO.withDefaults({
         satC: 1, satFaint: 1, satMax: 1, hueHa: 0, dimFaint: 0, skyCR: 0, skyCG: 0, skyCB: 0,
         lhe1: false, lhe2: false
      }, full));
      fig(raw.window, "17_sh2142_nbn_seul");

      var b = HOO.stageB(ch, full);
      temps.push(b.window);
      fig(HOO.newImage(b.window.mainView, "$T", "f", 0), "18_sh2142_sans_etoiles");
      HOO.addStars(b.window.mainView, ch.starsRGB.mainView, full);
      made.push(saveFigure(b.window, dir, "19_sh2142_classique", 2));

      var o = HOO.stageB(ch, HOO.withDefaults(HOO.PRESETS.orangeV3, full));
      temps.push(o.window);
      HOO.addStars(o.window.mainView, ch.starsRGB.mainView, full);
      made.push(saveFigure(o.window, dir, "21_sh2142_orange_v3", 2));

      new Bitmap(SH2142_REF_JPEG).scaledTo(846, 846).save(dir + "/20_sh2142_astrowizard.jpg");
      made.push("20_sh2142_astrowizard");
      return made.join(", ") + "\nnoirC " + b.thresholds.noirC.toFixed(4);
   } finally {
      for (var i = 0; i < temps.length; i++) if (!temps[i].isNull) temps[i].forceClose();
      HOO.disposeChannels(ch);
      src.forceClose();
   }
}
