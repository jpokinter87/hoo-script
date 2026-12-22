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

// ---------------------------------------------------------------------------
// Mode NBN (Classique) : RGB synthétique injecté comme RGB_sl
// ---------------------------------------------------------------------------

// Teinte HSV en degrés, dans [0, 360).
function hueOf(v) {
   var mx = Math.max(v[0], v[1], v[2]), mn = Math.min(v[0], v[1], v[2]), d = mx - mn;
   if (d <= 0) return 0;
   var h = mx === v[0] ? ((v[1] - v[2]) / d) % 6 : (mx === v[1] ? (v[2] - v[0]) / d + 2 : (v[0] - v[1]) / d + 4);
   h *= 60;
   return h < 0 ? h + 360 : h;
}

// 64 × 64 px : lignes 0–11 « Hα » (R fort), 12–23 « OIII » (G = B forts), 24–63 fond gris
// (62,5 % de l'image : il fait la médiane de la luminance, avec un MAD nul).
var NBN_BG = 0.1;
function nbnRGBWindow() {
   var S = 64;
   var w = new ImageWindow(S, S, 3, 32, true, true, HOO.uid("test_RGB"));
   var zone = [[0.6, 0.12, 0.12], [0.15, 0.5, 0.5], [NBN_BG, NBN_BG, NBN_BG]];
   w.mainView.beginProcess();
   for (var c = 0; c < 3; c++) {
      var a = new Float32Array(S * S);
      for (var y = 0; y < S; y++)
         for (var x = 0; x < S; x++)
            a[y * S + x] = zone[y < 12 ? 0 : (y < 24 ? 1 : 2)][c];
      w.mainView.image.setSamples(a, new Rect(0, 0, S, S), c);
   }
   w.mainView.endProcess();
   return w;
}

function nbnAt(w, y) {
   var img = w.mainView.image;
   return [img.sample(32, y, 0), img.sample(32, y, 1), img.sample(32, y, 2)];
}

// Compose en mode NBN ; rend { ha, o3, bg, noirC } (couleurs au centre de chaque zone).
function composeNbn(extra) {
   var ch = { RGB_sl: nbnRGBWindow() };
   var out = null;
   try {
      var p = HOO.withDefaults({ nxtRGB: 0, lhe1: false, lhe2: false }, HOO.PRESETS.classic);
      p = HOO.withDefaults(extra || {}, p);
      out = HOO.stageB(ch, p);
      assertTrue(out.window.mainView.image.isColor, "NBN : sortie RGB");
      assertTrue(out.window.visible === false, "NBN : sortie cachée");
      assertTrue(out.window !== ch.RGB_sl && out.window !== ch.RGB_n, "NBN : l'entrée (cache) n'est pas modifiée");
      return { ha: nbnAt(out.window, 6), o3: nbnAt(out.window, 18), bg: nbnAt(out.window, 50),
         noirC: out.thresholds.noirC };
   } finally {
      if (out) out.window.forceClose();
      HOO.disposeChannels(ch);
   }
}

function test_nbn_colors() {
   var r = composeNbn();
   var hHa = hueOf(r.ha), hO = hueOf(r.o3);
   assertTrue(hHa < 45 || hHa > 330, "NBN : zone Hα rouge (teinte " + hHa.toFixed(1) + "°, " + r.ha.join("/") + ")");
   assertTrue(hO >= 180 && hO <= 250, "NBN : zone OIII bleutée (teinte " + hO.toFixed(1) + "°, " + r.o3.join("/") + ")");
   assertNear(r.noirC, NBN_BG, 1e-4, "NBN : noirC = m_L + kNc·s_L (fond uniforme : s_L = 0)");
   return pass("NBN : couleurs (Hα " + hHa.toFixed(1) + "°, OIII " + hO.toFixed(1) + "°)");
}

function test_nbn_sky() {
   var sky = [0.02, 0.03, 0.05];
   var r = composeNbn({ skyCR: sky[0], skyCG: sky[1], skyCB: sky[2] });
   for (var c = 0; c < 3; c++)
      assertNear(r.bg[c], sky[c], 0.005, "NBN : fond au point noir → skyC, canal " + c);
   var m = composeNbn({ noirC: 0.05 });
   assertNear(m.noirC, 0.05, 1e-9, "NBN : noirC imposé");
   return pass("NBN : ciel et point noir");
}

function test_nbn_hue() {
   var a = composeNbn(), b = composeNbn({ hueHa: 5 });
   var d = hueOf(b.ha) - hueOf(a.ha);
   if (d > 180) d -= 360;
   if (d < -180) d += 360;
   assertNear(d, 5, 1.5, "NBN : hueHa +5 décale la teinte du Hα");
   assertNear(hueOf(b.o3), hueOf(a.o3), 1, "NBN : hueHa ne touche pas l'OIII");
   var s = composeNbn({ satC: 1.5 });
   assertTrue(s.ha[0] - s.ha[2] > a.ha[0] - a.ha[2], "NBN : satC > 1 sature davantage");
   return pass("NBN : teinte et saturation (Δ " + d.toFixed(2) + "°)");
}

function test_stageB() {
   var before = openWindowIds().length;
   var r = [test_method(), test_orange_noO(), test_orange_strongO(), test_guards(), test_lhe_runs(),
      test_nbn_colors(), test_nbn_sky(), test_nbn_hue()];
   assertTrue(openWindowIds().length === before, "aucune fenêtre laissée ouverte (" + openWindowIds().join(",") + ")");
   return r.join("\n");
}
