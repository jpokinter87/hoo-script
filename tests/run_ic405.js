// Critère de succès 1 : HOO.process avec les réglages par défaut (« Orange v3 ») sur le
// master linéaire d'IC 405 reproduit la v3 faite à la main.
// Nécessite les canaux de calibrage ouverts (calibPrepare) pour les masques de mesure.
// Lent (≈ 4 min) : à lancer en tâche de fond. Inclure : assert.js, HOOCore.js, fixtures.js, calib_ic405.js.

function run_ic405(jpegPath) {
   var masks = calibMasks(calibChannels());
   var src = ImageWindow.open(IC405_LINEAR)[0];
   var res = null;
   try {
      var t0 = Date.now();
      res = HOO.process(src.mainView, { keepStarless: true, show: false });
      var dt = (Date.now() - t0) / 1000;
      var ours = measure(res.starless.mainView, masks);
      var target = measure(ImageWindow.windowById(CAL_TARGET).mainView, masks);
      if (jpegPath)
         res.hoo.saveAs(jpegPath, false, false, false, false);

      var report = "process pleine résolution : " + dt.toFixed(0) + " s\nNOUS  " + fmtMeasure(ours) +
         "\nCIBLE " + fmtMeasure(target);
      assertNear(ours.hueHa, target.hueHa, 1.5, "teinte du Hα\n" + report);
      assertNear(ours.skyL, target.skyL, 0.005, "fond de ciel\n" + report);
      assertNear(ours.hueCore, target.hueCore, 6, "teinte du cœur OIII\n" + report);
      assertNear(ours.brightL, target.brightL, 0.02, "luminosité du Hα\n" + report);
      assertNear(ours.coreL, target.coreL, 0.02, "luminosité du cœur\n" + report);
      assertTrue(ours.clipPct < 0.01, "écrêtage hors étoiles\n" + report);
      return pass("IC 405 reproduit la v3") + "\n" + report;
   } finally {
      if (res) { res.hoo.forceClose(); if (res.starless) res.starless.forceClose(); }
      src.forceClose();
   }
}
