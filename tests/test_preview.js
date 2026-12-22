// Aperçu (étape 8) : copie réduite, étage A en cache, étage B rapide.
// include : assert.js, HOOCore.js (ou le bundle), fixtures.js, ce fichier.

function test_preview_cache() {
   var before = openWindowIds();
   var crop = openIC405Crop("hoo_test_prev");
   var cache = {};
   var w = null;
   try {
      // Réduction par 2 (600 px → 300 px) : scale = 0,5.
      var r1 = HOO.previewUpdate(cache, crop.mainView, {}, 300);
      w = r1.window;
      assertNear(r1.scale, 0.5, 1e-9, "facteur de réduction");
      assertTrue(w.mainView.image.width === 300 && w.mainView.image.isColor, "aperçu RGB de 300 px");
      assertTrue(r1.timeA > 0, "étage A calculé au premier aperçu");
      assertTrue(r1.timeB < 3, "étage B en moins de 3 s (" + r1.timeB.toFixed(2) + " s)");
      w.forceClose();

      // Un réglage de l'étage B seul : le cache de l'étage A est réutilisé.
      var chId = cache.ch.Ha_sl.mainView.id;
      var r2 = HOO.previewUpdate(cache, crop.mainView, { gH: 0.4 }, 300);
      w = r2.window;
      assertTrue(r2.timeA === 0 && cache.ch.Ha_sl.mainView.id === chId, "cache réutilisé");
      w.forceClose();

      // Un réglage de l'étage A : le cache est refait.
      var r3 = HOO.previewUpdate(cache, crop.mainView, { kLeak: 0.3 }, 300);
      w = r3.window;
      assertTrue(r3.timeA > 0 && cache.ch.Ha_sl.mainView.id !== chId, "cache refait (étage A changé)");
      w.forceClose();
      w = null;

      HOO.disposePreview(cache);
      var ids = openWindowIds().filter(function (id) { return before.indexOf(id) < 0 && id !== crop.mainView.id; });
      assertTrue(ids.length === 0, "aucune vue du script après libération : " + ids.join(","));
   } finally {
      if (w && !w.isNull) w.forceClose();
      HOO.disposePreview(cache);
      crop.forceClose();
   }
   return pass("aperçu : cache de l'étage A et libération");
}

// LHE refuse un rayon sous 16 px : un petit rayon (aperçu très réduit, curseur au minimum)
// doit être ramené à 16 px au lieu de faire échouer la composition.
function test_lhe_small_radius() {
   var w = new ImageWindow(64, 64, 3, 32, true, true, "hoo_test_lhe");
   try {
      w.mainView.beginProcess();
      w.mainView.image.fill(0.3);
      w.mainView.endProcess();
      HOO.lhe(w.mainView, 5.7, 1.4, 0.25);
   } finally {
      w.forceClose();
   }
   var d = HOO.PARAMS.filter(function (q) { return q.key === "lhe2Radius"; })[0];
   assertTrue(d.min >= 16, "curseur du rayon LHE à 16 px au moins");
   return pass("LHE : petit rayon ramené à 16 px");
}

function test_preview() {
   return [test_lhe_small_radius(), test_preview_cache()].join("\n");
}
