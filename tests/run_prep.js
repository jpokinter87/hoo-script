// HOO Prep sur données réelles (sources lues seulement ; tout est fermé à la fin).
// Inclure : assert.js, HOOCore.js, HOOPrepCore.js, fixtures.js, measure_hoo.js.
var SH2132_DIR = "/media/data_nvme/Seestar/S50_Pro/SH2-132 (Nébuleuse du Lion)/output/";
var SH2132_STACK = SH2132_DIR + "wbpp_complet/master/masterLight_BIN-1_2160x3840_EXPOSURE-60.00s_FILTER-IRCUT_RGB_drizzle_2x_autocrop.xisf";
var SH2132_MANUAL = SH2132_DIR + "sh2-132_bibande397_gc_spcc_bxt_nxt_linear.xisf";

// Ouvre path, lance PREP.process, passe { window, report } à check, puis ferme tout.
function withPrep(path, check) {
   var before = openWindowIds().sort().join(), opened = ImageWindow.open(path), r = null;   // peut contenir un masque de recadrage
   try {
      r = PREP.process(opened[0].mainView, { show: false });
      return check(r) + "\n" + PREP.reportText(r.report);
   } finally {
      if (r) r.window.forceClose();
      opened.forEach(function (w) { w.forceClose(); });
      assertTrue(openWindowIds().sort().join() === before, "vue oubliée : " + openWindowIds());
   }
}

// Écart-type de la différence de deux images et bruit de b dans les tuiles de ciel, par canal.
// Le bruit est robuste (MAD) : un écart-type serait dominé par les étoiles.
function skyDifference(a, b) {
   var S = PREP.SKY, tiles = [], buf = new Float32Array(S.tile * S.tile), ref = new Float32Array(S.tile * S.tile);
   for (var y = S.margin; y + S.tile <= b.height - S.margin; y += S.tile)
      for (var x = S.margin; x + S.tile <= b.width - S.margin; x += S.tile) {
         var r = new Rect(x, y, x + S.tile, y + S.tile);
         tiles.push({ r: r, m: b.median(r, 0, 0) + b.median(r, 1, 1) + b.median(r, 2, 2) });
      }
   tiles.sort(function (p, q) { return p.m - q.m; });
   function std(v) {
      var m = 0, s = 0;
      for (var i = 0; i < v.length; i++) m += v[i];
      m /= v.length;
      for (i = 0; i < v.length; i++) s += (v[i] - m) * (v[i] - m);
      return Math.sqrt(s / v.length);
   }
   function mad(v) {
      var h = v.length >> 1, m = v.slice().sort()[h];
      return 1.4826 * v.map(function (x) { return Math.abs(x - m); }).sort()[h];
   }
   return [0, 1, 2].map(function (c) {
      var d = [], n = [];
      tiles.slice(0, S.count).forEach(function (t) {
         a.getSamples(buf, t.r, c);
         b.getSamples(ref, t.r, c);
         n.push(mad(ref));
         for (var i = 0; i < buf.length; i++) buf[i] -= ref[i];
         d.push(std(buf));
      });
      return { diff: PREP.median(d), noise: PREP.median(n) };
   });
}

// Critère 2 de la spec : même entrée que la chaîne manuelle, même résultat.
function run_prep_sh2132() {
   var manual = ImageWindow.open(SH2132_MANUAL)[0];
   try {
      return withPrep(SH2132_STACK, function (r) {
         var img = r.window.mainView.image, ref = manual.mainView.image;
         assertTrue(marginsSum(r.report.margins) === 0, "aucun recadrage");
         var sky = PREP.skyLevels(ref), d = skyDifference(img, ref);
         var a = HOO.analyzeTarget(r.window.mainView), out = "différence / bruit : ";
         out += d.map(function (v) { return v.diff.toExponential(2) + " / " + v.noise.toExponential(2); }).join(", ") +
            " ; ciel manuel " + sky.map(function (v) { return v.toExponential(4); }).join(" ") +
            ", script " + r.report.sky.map(function (v) { return v.toExponential(4); }).join(" ") + " ; ΣO/ΣHa " + a.oRatio.toFixed(4);
         console.writeln(out);
         for (var c = 0; c < 3; c++) {
            assertNear(r.report.sky[c], sky[c], 0.02 * sky[c], "ciel du canal " + c + " ; " + out);
            assertTrue(d[c].diff < d[c].noise, "différence du canal " + c + " ; " + out);
         }
         assertNear(a.oRatio, 0.353, 0.01, "ΣO/ΣHa ; " + out);
         assertTrue(a.suggestion === "classic" && a.warnings.length === 0, "conseil " + a.suggestion + " " + a.warnings);
         assertTrue(r.window.hasAstrometricSolution, "solution astrométrique gardée");
         return pass("prep Sh2-132 comme la chaîne manuelle") + "\n" + out;
      });
   } finally {
      manual.forceClose();
   }
}

function marginsSum(m) { return m.top + m.bottom + m.left + m.right; }

// Critère 3 : empilements AstroWizard et Seestar de SH2-142, Classique conseillé sans avertissement.
function run_prep_sh2142(file) {
   return withPrep(SH2142_DIR + file, function (r) {
      var a = HOO.analyzeTarget(r.window.mainView);
      var out = file + " : ΣO/ΣHa " + a.oRatio + ", " + a.suggestion + " (" + a.confidence + ") " + a.warnings.join(" ");
      assertTrue(a.suggestion === "classic" && a.warnings.length === 0, out);
      return pass("prep " + out);
   });
}
