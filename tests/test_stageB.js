// Tests de l'étage B (composition) sur des canaux synthétiques uniformes.

// Fonction de transfert des tons moyens, identique à mtf() de PixelMath.
function mtfJS(m, x) {
   if (x <= 0) return 0;
   if (x >= 1) return 1;
   return (m - 1) * x / ((2 * m - 1) * x - m);
}

function uniformWindow(value, base) {
   var S = 32;
   var w = new ImageWindow(S, S, 1, 32, true, false, HOO.uid("test_" + base));
   var a = new Float32Array(S * S);
   for (var i = 0; i < a.length; i++) a[i] = value;
   w.mainView.beginProcess();
   w.mainView.image.setSamples(a);
   w.mainView.endProcess();
   return w;
}

function fakeChannels(ha, on, os) {
   return { Ha_sl: uniformWindow(ha, "Ha"), O_n: uniformWindow(on, "On"), O_smooth: uniformWindow(os, "Os") };
}

// Seuils neutres : h = mtf(γ, Ha), O_g = mtf(γO, O_n)·O_smooth·min(1, 2h).
var NEUTRAL = { noirHa: 0, blancHa: 1, seuilO: 0, ampO: 1, porteO: 0, largeurO: 1, lhe1: false, lhe2: false };

function rgbAt(w) {
   var img = w.mainView.image;
   return [img.sample(16, 16, 0), img.sample(16, 16, 1), img.sample(16, 16, 2)];
}

function composeWith(presetName, ha, on, os, extra) {
   var ch = fakeChannels(ha, on, os);
   var out = null;
   try {
      var p = HOO.withDefaults(NEUTRAL, HOO.PRESETS[presetName]);
      p = HOO.withDefaults(extra || {}, p);
      out = HOO.stageB(ch, p);
      assertTrue(out.window.mainView.image.isColor, "sortie RGB");
      assertTrue(out.window.visible === false, "sortie cachée");
      return rgbAt(out.window);
   } finally {
      if (out) out.window.forceClose();
      HOO.disposeChannels(ch);
   }
}

// Mode de composition : Orange v3 garde les formules, Classique passe par NBN.
function test_method() {
   assertTrue(HOO.PRESETS.orangeV3.method === "formulas", "Orange v3 : formules");
   assertTrue(HOO.PRESETS.classic.method === "nbn", "Classique : NBN");
   var err = "";
   try {
      composeWith("orangeV3", 0.5, 0, 0, { method: "inconnue" });
   } catch (e) {
      err = e.message;
   }
   assertTrue(err.indexOf("inconnue") >= 0, "méthode inconnue refusée : " + err);
   return pass("mode de composition");
}

function test_orange_noO() {
   var P = HOO.PRESETS.orangeV3;
   var b = P.b;
   var v = composeWith("orangeV3", 0.5, 0, 0);
   var R = v[0] - P.skyR * b, G = v[1] - P.skyG * b, B = v[2] - P.skyB * b;
   assertTrue(R > 0.1, "orange : Hα présent dans R");
   assertNear(G / R, P.gH, 0.005, "orange : G/R = gH hors piédestal");
   assertNear(B / R, P.bH, 0.005, "orange : B/R = bH hors piédestal");
   return pass("orange sans OIII");
}

function test_orange_strongO() {
   var P = HOO.PRESETS.orangeV3;
   var b = P.b, k = 0.95 * (1 - b);
   // Ha = 1 → h = 1 ; O_n = O_smooth = 1 → O_g = 1.
   var v = composeWith("orangeV3", 1, 1, 1);
   assertNear(v[0], P.skyR * b + k * (1 - P.aR), 1e-4, "R atténué de aR");
   assertNear(v[2], P.skyB * b + k * (P.bH + P.bO * (1 - P.aB)), 1e-4, "B : OIII atténué de aB où h est fort");

   // Même OIII sur un Hα faible : le bleu est moins atténué.
   var haLow = 0.02;
   var u = composeWith("orangeV3", haLow, 1, 1);
   var hl = mtfJS(P.gammaHa, haLow);
   var og = Math.min(1, 2 * hl);
   assertNear(u[2], P.skyB * b + k * (P.bH * hl + P.bO * og * (1 - P.aB * hl)), 1e-4, "B avec Hα faible");
   return pass("orange avec OIII fort");
}

function test_guards() {
   // Largeurs nulles imposées : les garde-fous évitent toute division par zéro.
   var v = composeWith("orangeV3", 0.5, 0.5, 0.5, { ampO: 0, largeurO: 0, blancHa: 0 });
   for (var c = 0; c < 3; c++)
      assertTrue(isFinite(v[c]) && v[c] >= 0 && v[c] <= 1, "canal " + c + " fini dans [0,1]");
   return pass("garde-fous");
}

function test_lhe_runs() {
   // Les passes LHE s'exécutent (image uniforme : elle reste dans [0,1]).
   var v = composeWith("orangeV3", 0.5, 0.5, 0.5, { lhe1: true, lhe2: true });
   for (var c = 0; c < 3; c++)
      assertTrue(v[c] >= 0 && v[c] <= 1, "LHE canal " + c);
   return pass("LHE");
}

function test_stageB() {
   var before = openWindowIds().length;
   var r = [test_method(), test_orange_noO(), test_orange_strongO(), test_guards(), test_lhe_runs()];
   assertTrue(openWindowIds().length === before, "aucune fenêtre laissée ouverte (" + openWindowIds().join(",") + ")");
   return r.join("\n");
}
