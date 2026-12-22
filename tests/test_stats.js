// Tests des statistiques robustes, du centile et des seuils automatiques.

// Générateur pseudo-aléatoire à germe fixe (LCG) + Box-Muller : reproductible.
function makeLCG(seed) {
   var state = seed >>> 0;
   return function () {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state + 0.5) / 4294967296;
   };
}

function noiseImage(w, h, mean, sigma, seed) {
   var rnd = makeLCG(seed);
   var n = w * h;
   var a = new Float32Array(n);
   for (var i = 0; i < n; i++) {
      var u1 = rnd(), u2 = rnd();
      a[i] = mean + sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
   }
   var img = new Image(w, h, 1);
   img.setSamples(a);
   return img;
}

function rampImage(w, h) {
   var n = w * h;
   var a = new Float32Array(n);
   for (var i = 0; i < n; i++)
      a[i] = i / (n - 1);
   var img = new Image(w, h, 1);
   img.setSamples(a);
   return img;
}

function test_robustStats() {
   var img = noiseImage(256, 256, 0.1, 0.01, 12345);
   try {
      var st = HOO.robustStats(img);
      assertNear(st.m, 0.1, 0.002, "médiane du bruit");
      assertNear(st.s, 0.01, 0.001, "1,4826·MAD du bruit");
   } finally {
      img.free();
   }
   return pass("robustStats");
}

function test_percentile() {
   var img = rampImage(256, 256);
   try {
      assertNear(HOO.percentile(img, 99.9), 0.999, 0.002, "centile 99,9 d'une rampe");
      assertNear(HOO.percentile(img, 50), 0.5, 0.002, "centile 50 d'une rampe");
   } finally {
      img.free();
   }
   return pass("percentile");
}

function test_thresholds() {
   var ha = noiseImage(256, 256, 0.10, 0.01, 1);
   var on = noiseImage(256, 256, 0.12, 0.004, 2);
   var os = noiseImage(256, 256, 0.125, 0.002, 3);
   try {
      var p = { kN: 2, pW: 99, kO: 1, kA: 10, kG: 1, wG: 6 };
      var t = HOO.thresholds({ Ha: ha, O_n: on, O_smooth: os }, p);
      assertNear(t.noirHa, 0.10 + 2 * 0.01, 0.003, "noirHa auto");
      assertNear(t.blancHa, 0.10 + 2.326 * 0.01, 0.002, "blancHa = centile pW (99 % d'une gaussienne)");
      assertNear(t.seuilO, 0.12 + 0.004, 0.001, "seuilO auto");
      assertNear(t.ampO, 10 * 0.004, 0.004, "ampO auto");
      assertNear(t.porteO, 0.125 + 0.002, 0.0005, "porteO auto");
      assertNear(t.largeurO, 6 * 0.002, 0.0012, "largeurO auto");

      // Mode manuel : une valeur numérique remplace le calcul automatique.
      p.noirHa = 0.11;
      p.porteO = 0.127;
      var tm = HOO.thresholds({ Ha: ha, O_n: on, O_smooth: os }, p);
      assertNear(tm.noirHa, 0.11, 1e-9, "noirHa manuel");
      assertNear(tm.porteO, 0.127, 1e-9, "porteO manuel");
      assertNear(tm.seuilO, t.seuilO, 1e-9, "seuilO reste auto");

      // Garde-fous : pas de division par zéro dans les formules.
      p.wG = 0; p.kA = 0; p.pW = 0;
      var tz = HOO.thresholds({ Ha: ha, O_n: on, O_smooth: os }, p);
      assertTrue(tz.largeurO > 0 && tz.ampO > 0 && tz.blancHa > tz.noirHa, "largeurs strictement positives");
   } finally {
      ha.free(); on.free(); os.free();
   }
   return pass("thresholds");
}

function test_stats() {
   return [test_robustStats(), test_percentile(), test_thresholds()].join("\n");
}
