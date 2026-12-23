// Mesures du tableau de la spécification Classique NBN, appliquées de la même façon
// à la référence (traités/starless.xisf) et à la vue sans étoiles du script.
// Inclure avant : calib_ic405.js (hueDeg, quantile).

var SH2142_DIR = "/media/data_nvme/Seestar/S50_Pro/SH2-142 (Wizard Nebula)/";
// Copie de traités/starless.xisf (pixels identiques) sans l'historique d'AstroWizard : ses réglages
// ABE, inconnus de PixInsight 1.9.5, ouvraient trois alertes bloquantes à chaque ouverture.
var SH2142_REF_STARLESS = SH2142_DIR + "output/sh2-142_reference_starless_sans_historique.xisf";
var SH2142_REF_JPEG = SH2142_DIR + "traités/SH2-142_S50Pro_6H05_PI.jpg";
var SH2142_MASTER = SH2142_DIR + "output/sh2-142_crop_gc_spcc_bxt_nxt_linear.xisf";

// Une ligne et une colonne sur `step` de chacun des trois canaux.
function sampledRGB(img, step) {
   var W = img.width, H = img.height;
   var nx = Math.floor(W / step), ny = Math.floor(H / step);
   var out = [new Float32Array(nx * ny), new Float32Array(nx * ny), new Float32Array(nx * ny)];
   var row = new Float32Array(W);
   for (var c = 0; c < 3; c++) {
      var k = 0;
      for (var j = 0; j < ny; j++) {
         img.getSamples(row, new Rect(0, j * step, W, j * step + 1), c);
         for (var i = 0; i < nx; i++) out[c][k++] = row[i * step];
      }
   }
   return out;
}

// Médiane de teintes autour de 0° (rouge) : les teintes > 180° sont ramenées en négatif.
function medianHueRed(h) {
   var a = h.map(function (v) { return v > 180 ? v - 360 : v; });
   var m = quantile(a, 0.5);
   return m < 0 ? m + 360 : m;
}

function hooMeasures(view, step) {
   var s = sampledRGB(view.image, step || 2), R = s[0], G = s[1], B = s[2];
   var n = R.length, L = new Float32Array(n);
   var clip = 0;
   var white = 0, red = 0, blue = 0;
   var redH = [], redS = [], redL = [], bluH = [], bluS = [], bluL = [];
   for (var k = 0; k < n; k++) {
      var r = R[k], g = G[k], b = B[k];
      L[k] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (r >= 0.999 || g >= 0.999 || b >= 0.999) clip++;
      if (L[k] <= 0.3) continue;
      var mx = Math.max(r, g, b), sat = mx > 0 ? (mx - Math.min(r, g, b)) / mx : 0;
      var h = hueDeg(r, g, b);
      if (sat < 0.18) { white++; continue; }
      if (h < 45 || h > 330) {
         red++; redH.push(h); redS.push(sat); redL.push(L[k]);
      } else if (h >= 180 && h <= 250) {
         blue++; bluH.push(h); bluS.push(sat); bluL.push(L[k]);
      }
   }
   var p30 = quantile(L, 0.30), sky = [[], [], []];
   for (var k = 0; k < n; k++)
      if (L[k] <= p30) { sky[0].push(R[k]); sky[1].push(G[k]); sky[2].push(B[k]); }
   var tot = white + red + blue;
   return {
      skyL: p30, medL: quantile(L, 0.5),
      skyR: quantile(sky[0], 0.5), skyG: quantile(sky[1], 0.5), skyB: quantile(sky[2], 0.5),
      haHue: medianHueRed(redH), haSat: quantile(redS, 0.5), haL: quantile(redL, 0.5),
      oHue: quantile(bluH, 0.5), oSat: quantile(bluS, 0.5), oL: quantile(bluL, 0.5),
      pctWhite: tot ? 100 * white / tot : NaN, pctRed: tot ? 100 * red / tot : NaN,
      pctBlue: tot ? 100 * blue / tot : NaN,
      clipPct: 100 * clip / n
   };
}

function fmtHoo(m) {
   function f(v, d) { return v.toFixed(d); }
   return "ciel L " + f(m.skyL, 3) + " (méd. " + f(m.medL, 3) + ") RGB " + f(m.skyR, 3) + "/" + f(m.skyG, 3) +
      "/" + f(m.skyB, 3) + " ; Hα " + f(m.haHue, 1) + "° s " + f(m.haSat, 2) + " L " + f(m.haL, 2) +
      " ; OIII " + f(m.oHue, 1) + "° s " + f(m.oSat, 2) + " L " + f(m.oL, 2) +
      " ; blanc/rouge/bleu " + f(m.pctWhite, 0) + "/" + f(m.pctRed, 0) + "/" + f(m.pctBlue, 0) +
      " % ; écrêté " + f(m.clipPct, 3) + " %";
}

// Tolérances du tableau de la spécification. `ref` : mesures de la référence.
function checkHoo(ours, ref) {
   var report = "\nNOUS  " + fmtHoo(ours) + "\nRÉF.  " + fmtHoo(ref);
   function hueDiff(a, b) { var d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; }
   assertNear(ours.skyL, ref.skyL, 0.010, "luminance du ciel" + report);
   assertTrue(ours.skyB > ours.skyG && ours.skyG > ours.skyR, "ciel bleu nuit (B > G > R)" + report);
   assertTrue(hueDiff(ours.haHue, ref.haHue) <= 4, "teinte du Hα" + report);
   assertNear(ours.haSat, ref.haSat, 0.07, "saturation du Hα" + report);
   assertNear(ours.haL, ref.haL, 0.06, "luminance du Hα" + report);
   assertTrue(hueDiff(ours.oHue, ref.oHue) <= 6, "teinte de l'OIII" + report);
   assertNear(ours.oSat, ref.oSat, 0.07, "saturation de l'OIII" + report);
   assertNear(ours.oL, ref.oL, 0.06, "luminance de l'OIII" + report);
   assertNear(ours.pctWhite, ref.pctWhite, 8, "part de blanc" + report);
   assertNear(ours.pctRed, ref.pctRed, 8, "part de rouge" + report);
   assertNear(ours.pctBlue, ref.pctBlue, 8, "part de bleu" + report);
   assertTrue(ours.clipPct < 0.1, "écrêtage hors étoiles" + report);
   return report;
}

// Test d'abord : le code de mesure redonne les valeurs de la spécification sur la référence.
function test_measure_ref() {
   var w = ImageWindow.open(SH2142_REF_STARLESS)[0];
   try {
      var m = hooMeasures(w.mainView, 2);
      var msg = "mesure de la référence\n" + fmtHoo(m);
      assertNear(m.skyL, 0.069, 0.003, msg);
      assertNear(m.medL, 0.074, 0.003, msg);
      assertNear(m.skyR, 0.055, 0.004, msg);
      assertNear(m.skyG, 0.066, 0.004, msg);
      assertNear(m.skyB, 0.093, 0.004, msg);
      assertNear(m.haHue, 11.6, 1, msg);
      assertNear(m.haSat, 0.35, 0.02, msg);
      assertNear(m.haL, 0.44, 0.02, msg);
      assertNear(m.oHue, 213.5, 1, msg);
      assertNear(m.oSat, 0.33, 0.02, msg);
      assertNear(m.oL, 0.52, 0.02, msg);
      assertNear(m.pctWhite, 32, 2, msg);
      assertNear(m.pctRed, 31, 2, msg);
      assertNear(m.pctBlue, 37, 2, msg);
      return pass("mesures de la référence SH2-142") + "\n" + fmtHoo(m);
   } finally {
      w.forceClose();
   }
}
