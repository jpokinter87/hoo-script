// Analyse de la cible sur données réelles (fichiers lus seulement, fermés à la fin).
// Inclure : assert.js, HOOCore.js, fixtures.js, measure_hoo.js.
function run_analysis() {
   var cases = [ // fichier, conseil attendu, fond élevé attendu, ΣO/ΣHa de la sonde (spec), durée max (s)
      [IC405_LINEAR, "orangeV3", false, 0.163, 2],
      [SH2142_MASTER, "classic", false, 0.264, 1],
      [SH2142_DIR + "traités/SH2-142_wizardstack_365f.fits", "classic", true, 0.212, 2]
   ];
   var out = [];
   for (var i = 0; i < cases.length; i++) {
      var c = cases[i], w = ImageWindow.open(c[0])[0];
      try {
         var t0 = Date.now(), a = HOO.analyzeTarget(w.mainView), dt = (Date.now() - t0) / 1000;
         var name = c[0].split("/").pop();
         out.push(name + " (" + dt.toFixed(2) + " s, nébuleuse " + a.nebulaPct.toFixed(1) + " %, ΣO/ΣHa " +
            (a.oRatio === null ? "-" : a.oRatio.toFixed(3)) + ") : " + HOO.analysisText(a));
         console.writeln(out[out.length - 1]);
         assertTrue(a.suggestion === c[1] && a.confidence === "nette", name + " → " + a.suggestion + ", " + a.confidence);
         assertTrue((a.warnings.length === 1) === c[2], name + ", avertissements : " + a.warnings.join(" "));
         assertNear(a.oRatio, c[3], 0.002, name + ", ΣO/ΣHa comme la sonde");
         assertTrue(dt < c[4], name + ", durée " + dt + " s");
      } finally {
         w.forceClose();
      }
   }
   return pass("analyse sur données réelles") + "\n" + out.join("\n");
}
