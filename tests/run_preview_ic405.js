// Fidélité de l'aperçu (étape 8) : aperçu réduit d'IC 405 face au rendu pleine résolution
// réduit du même facteur (mêmes pixels, mêmes masques).
// Nécessite les canaux de calibrage ouverts (calibPrepare). ≈ 30 s : en tâche de fond.
// Inclure : assert.js, HOOCore.js, fixtures.js, calib_ic405.js, ce fichier.
//
// La teinte médiane du cœur OIII n'est pas comparée : le cœur est presque neutre, et la
// médiane d'un angle bascule entre bleu et orange. On rapporte B − R et la part de pixels
// bleutés du cœur, à titre d'information.

function run_preview_ic405() {
   var src = ImageWindow.open(IC405_LINEAR)[0];
   var cache = {}, prev = null, full = null;
   try {
      var r = HOO.previewUpdate(cache, src.mainView, {});
      r.window.forceClose();
      var f = Math.round(src.mainView.image.width / cache.ch.Ha_sl.mainView.image.width);
      var masks = calibMasks(cache.ch);

      // Rendus sans étoiles, comme pour la mesure pleine résolution.
      prev = HOO.stageB(cache.ch, HOO.withDefaults({ scale: cache.scale }, HOO.PRESETS.orangeV3)).window;
      full = HOO.stageB(calibChannels(), HOO.PRESETS.orangeV3).window;
      HOO.binWindow(full, f);

      function core(w) {
         var img = w.mainView.image, R = sampledChannel(img, 0), B = sampledChannel(img, 2);
         var d = masks.core.map(function (i) { return B[i] - R[i]; });
         var blue = d.filter(function (v) { return v > 0; }).length;
         return "B−R " + quantile(d, 0.5).toFixed(3) + ", bleutés " + (100 * blue / d.length).toFixed(0) + " %";
      }
      var mp = measure(prev.mainView, masks), mf = measure(full.mainView, masks);
      var report = "aperçu " + prev.mainView.image.width + "×" + prev.mainView.image.height +
         " (1/" + f + ") : étage A " + r.timeA.toFixed(0) + " s, étage B " + r.timeB.toFixed(2) + " s" +
         "\nAPERÇU    teinte Hα " + mp.hueHa.toFixed(1) + "° ; ciel L " + mp.skyL.toFixed(4) +
         " ; L Hα " + mp.brightL.toFixed(3) + " ; cœur : " + core(prev) +
         "\nPLEINE /" + f + " teinte Hα " + mf.hueHa.toFixed(1) + "° ; ciel L " + mf.skyL.toFixed(4) +
         " ; L Hα " + mf.brightL.toFixed(3) + " ; cœur : " + core(full);
      assertTrue(r.timeB < 3, "étage B en moins de 3 s\n" + report);
      assertNear(mp.hueHa, mf.hueHa, 3, "teinte du Hα de l'aperçu\n" + report);
      return pass("aperçu fidèle à la pleine résolution (Hα, temps)") + "\n" + report;
   } finally {
      if (prev && !prev.isNull) prev.forceClose();
      if (full && !full.isNull) full.forceClose();
      HOO.disposePreview(cache);
      src.forceClose();
   }
}
