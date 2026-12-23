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
// Mode NBN (Classique) : RGB synthétique injecté comme RGB_st (entrée déjà étirée)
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
// bg(x, y) : fond [R, G, B] facultatif, à la place du fond gris uniforme NBN_BG.
function nbnRGBWindow(bg) {
   var S = 64;
   var w = new ImageWindow(S, S, 3, 32, true, true, HOO.uid("test_RGB"));
   var zone = [[0.6, 0.12, 0.12], [0.15, 0.5, 0.5], [NBN_BG, NBN_BG, NBN_BG]];
   w.mainView.beginProcess();
   for (var c = 0; c < 3; c++) {
      var a = new Float32Array(S * S);
      for (var y = 0; y < S; y++)
         for (var x = 0; x < S; x++)
            a[y * S + x] = y >= 24 && bg ? bg(x, y)[c] : zone[y < 12 ? 0 : (y < 24 ? 1 : 2)][c];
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
function composeNbn(extra, bg) {
   var ch = { RGB_st: nbnRGBWindow(bg), RGB_stKey: HOO.PRESETS.classic.nbnTarget };
   var out = null;
   try {
      var p = HOO.withDefaults({ nxtRGB: 0, lhe1: false, lhe2: false, nbnO3Auto: false }, HOO.PRESETS.classic);
      p = HOO.withDefaults(extra || {}, p);
      out = HOO.stageB(ch, p);
      assertTrue(out.window.mainView.image.isColor, "NBN : sortie RGB");
      assertTrue(out.window.visible === false, "NBN : sortie cachée");
      assertTrue(out.window !== ch.RGB_st && out.window !== ch.RGB_n, "NBN : l'entrée (cache) n'est pas modifiée");
      return { ha: nbnAt(out.window, 6), o3: nbnAt(out.window, 18), bg: nbnAt(out.window, 50),
         noirC: out.thresholds.noirC, o3Boost: out.o3Boost };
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

// Étape couleur seule (HOO.nbnColorExprs) sur une image unie 8 × 8 de couleur rgb.
function nbnColorOnly(rgb, extra) {
   var w = new ImageWindow(8, 8, 3, 32, true, true, HOO.uid("test_col"));
   try {
      w.mainView.beginProcess();
      for (var c = 0; c < 3; c++) {
         var a = new Float32Array(64);
         for (var i = 0; i < 64; i++) a[i] = rgb[c];
         w.mainView.image.setSamples(a, new Rect(0, 0, 8, 8), c);
      }
      w.mainView.endProcess();
      var e = HOO.nbnColorExprs(HOO.withDefaults(extra, { hueHa: 0, satC: 1, skyCR: 0, skyCG: 0, skyCB: 0,
         satFaint: 1, satLo: 0, satHi: 0.001, satMax: 1, dimFaint: 0 }));
      var pm = new PixelMath;
      pm.useSingleExpression = false;
      pm.expression = e[0]; pm.expression1 = e[1]; pm.expression2 = e[2];
      pm.symbols = HOO.NBN_COLOR_SYMBOLS;
      pm.createNewImage = false;
      pm.truncate = true;
      pm.executeOn(w.mainView, false);
      var img = w.mainView.image;
      return [img.sample(4, 4, 0), img.sample(4, 4, 1), img.sample(4, 4, 2)];
   } finally {
      w.forceClose();
   }
}

// La sortie de NBN est peu saturée : un orangé pâle doit tourner autant qu'un rouge vif.
function test_nbn_hue_pale() {
   var orange = [0.50, 0.47, 0.45], blue = [0.45, 0.50, 0.52];
   var o = nbnColorOnly(orange, { hueHa: -20 }), b = nbnColorOnly(blue, { hueHa: -20 });
   var d = hueOf(o) - hueOf(orange);
   if (d > 180) d -= 360;
   if (d < -180) d += 360;
   assertNear(d, -20, 3, "NBN : hueHa −20 tourne un orangé pâle (" + hueOf(orange).toFixed(1) + "° → " + hueOf(o).toFixed(1) + "°)");
   assertNear(hueOf(b), hueOf(blue), 0.5, "NBN : hueHa ne touche pas un bleu pâle");
   return pass("NBN : teinte d'un Hα pâle (Δ " + d.toFixed(2) + "°)");
}

// Saturation bornée : un ton clair et vif ne sort pas de [0 ; 0,99] et garde sa teinte.
function test_nbn_sat_gamut() {
   var c = [0.9, 0.6, 0.5], o = nbnColorOnly(c, { satC: 3 });
   assertTrue(Math.max(o[0], o[1], o[2]) <= 0.99 + 1e-6 && Math.min(o[0], o[1], o[2]) >= 0, "NBN : satC 3 reste dans [0 ; 0,99] (" + o.join("/") + ")");
   assertNear(hueOf(o), hueOf(c), 0.5, "NBN : satC garde la teinte");
   assertTrue(o[0] - o[2] > c[0] - c[2], "NBN : satC sature quand même");
   return pass("NBN : saturation bornée (" + o.map(function (v) { return v.toFixed(3); }).join("/") + ")");
}

function test_nbn_hue() {
   var a = composeNbn({ hueHa: 0, satC: 1, satMax: 1 }), b = composeNbn({ hueHa: 5, satC: 1, satMax: 1 });
   var d = hueOf(b.ha) - hueOf(a.ha);
   if (d > 180) d -= 360;
   if (d < -180) d += 360;
   assertNear(d, 5, 1.5, "NBN : hueHa +5 décale la teinte du Hα");
   assertNear(hueOf(b.o3), hueOf(a.o3), 1, "NBN : hueHa ne touche pas l'OIII");
   var s = composeNbn({ hueHa: 0, satC: 1.5, satMax: 1 });
   assertTrue(s.ha[0] - s.ha[2] > a.ha[0] - a.ha[2], "NBN : satC > 1 sature davantage");
   return pass("NBN : teinte et saturation (Δ " + d.toFixed(2) + "°)");
}

// Fond cyan (R plus bas que V et B), comme l'entrée de SH2-132 : le ciel doit sortir neutre.
function test_nbn_tinted_sky() {
   var r = composeNbn({ kNc: 0, skyCR: 0, skyCG: 0, skyCB: 0 }, function () { return [0.06, 0.12, 0.12]; });
   var chroma = Math.max(r.bg[0], r.bg[1], r.bg[2]) - Math.min(r.bg[0], r.bg[1], r.bg[2]);
   assertTrue(chroma < 0.002, "NBN : un fond cyan ne bleuit pas le ciel (" + r.bg.join("/") + ")");
   return pass("NBN : fond teinté neutralisé (chroma " + chroma.toFixed(4) + ")");
}

// Champ rempli de nébulosité : s_L mesure la nébuleuse, pas le ciel. Il est borné à NBN_SKY_S_MAX.
function test_nbn_sky_spread() {
   var r = composeNbn({ kNc: -2.5 }, function (x) { var v = 0.2 + 0.3 * x / 63; return [v, v, v]; });
   var ch = { RGB_st: nbnRGBWindow(function (x) { var v = 0.2 + 0.3 * x / 63; return [v, v, v]; }) }, m;
   try { m = composeNbnLumaStats(ch.RGB_st); } finally { HOO.disposeChannels(ch); }
   assertTrue(m.s > 0.06, "NBN : image de test assez dispersée (s_L " + m.s + ")");
   assertNear(r.noirC, m.m - 2.5 * 0.03, 1e-3, "NBN : dispersion bornée dans le point noir");
   return pass("NBN : point noir d'un champ rempli");
}

function composeNbnLumaStats(w) {
   var l = HOO.newImage(w.mainView, "0.2126*$T[0] + 0.7152*$T[1] + 0.0722*$T[2]", "tL", 2);
   try { return HOO.robustStats(l.mainView.image); } finally { l.forceClose(); }
}

function test_nbn_sat_faint() {
   var o = { satC: 4, satFaint: 1, satLo: 0.12, satHi: 0.38 };
   var faint = [0.07, 0.09, 0.10], bright = [0.45, 0.50, 0.52];
   var f = nbnColorOnly(faint, o), b = nbnColorOnly(bright, o);
   for (var c = 0; c < 3; c++) assertNear(f[c], faint[c], 1e-4, "NBN : le fond faible n'est pas saturé, canal " + c);
   assertNear(b[2] - b[0], 4 * (bright[2] - bright[0]), 1e-3, "NBN : la nébuleuse brillante reçoit satC en entier");
   return pass("NBN : saturation selon le signal");
}

function test_nbn_sat_max() {
   var c = [0.20, 0.35, 0.45], o = nbnColorOnly(c, { satC: 4, satMax: 0.5 });
   assertNear((o[2] - o[0]) / o[2], 0.5, 1e-3, "NBN : saturation plafonnée à satMax (" + o.join("/") + ")");
   assertNear(hueOf(o), hueOf(c), 0.5, "NBN : satMax garde la teinte");
   return pass("NBN : saturation plafonnée");
}

// dimFaint assombrit les tons faibles sans changer leur teinte ni toucher à la nébuleuse brillante.
function test_nbn_dim_faint() {
   var o = { dimFaint: 0.6, satLo: 0.12, satHi: 0.38 };
   var faint = [0.07, 0.09, 0.10], bright = [0.45, 0.50, 0.52];
   var f = nbnColorOnly(faint, o), b = nbnColorOnly(bright, o);
   for (var c = 0; c < 3; c++) {
      assertNear(f[c], 0.4 * faint[c], 1e-4, "NBN : le fond faible est assombri, canal " + c);
      assertNear(b[c], bright[c], 1e-4, "NBN : la nébuleuse brillante est intacte, canal " + c);
   }
   return pass("NBN : tons faibles assombris");
}

// keepHa épargne le Hα faible (rouge en excès avant NBN), pas les volutes bleues ni le ciel.
function test_nbn_keep_ha() {
   function lum(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
   function patch(rgb, keep) {
      return composeNbn({ keepHa: keep }, function (x, y) {
         return x > 20 && x < 44 && y > 42 && y < 58 ? rgb : [NBN_BG, NBN_BG, NBN_BG];
      }).bg;
   }
   var red = [0.24, 0.13, 0.13], blue = [0.12, 0.2, 0.2], grey = [NBN_BG, NBN_BG, NBN_BG];
   var r0 = patch(red, 0), r1 = patch(red, 1), rh = patch(red, 0.5);
   assertTrue(lum(r1) > lum(r0) + 0.01, "NBN : Hα faible plus clair (" + lum(r0).toFixed(3) + " → " + lum(r1).toFixed(3) + ")");
   assertTrue(lum(rh) > lum(r0) && lum(rh) < lum(r1), "NBN : keepHa progressif");
   [blue, grey].forEach(function (c) {
      var a = patch(c, 0), b = patch(c, 1);
      for (var i = 0; i < 3; i++) assertNear(b[i], a[i], 1e-5, "NBN : keepHa sans effet hors du Hα, canal " + i);
   });
   return pass("NBN : Hα faible conservé (L " + lum(r0).toFixed(3) + " → " + lum(r1).toFixed(3) + ")");
}

// Renfort automatique de l'OIII : plus fort si la cible a peu d'OIII, borné, indépendant des
// curseurs de couleur ; sans nébuleuse, celui du préréglage.
function test_nbn_auto_boost() {
   function boost(o3, extra) {   // fond remplacé : nébuleuse Hα + OIII d'intensité o3
      return composeNbn(HOO.withDefaults(extra || {}, { nbnO3Auto: true, nbnO3Boost: 0.7 }), function (x, y) {
         return y < 36 ? [0.5, o3 + 0.004 * x, o3 + 0.004 * x] : [NBN_BG, NBN_BG, NBN_BG];
      }).o3Boost;
   }
   var weak = boost(0.12), strong = boost(0.4), A = HOO.NBN_AUTO;
   assertTrue(weak > strong + 0.05, "NBN : moins d'OIII, plus de renfort (" + weak + " / " + strong + ")");
   assertTrue(weak <= A.max && strong >= A.min, "NBN : renfort automatique borné");
   assertNear(boost(0.12, { satC: 2, hueHa: 10, dimFaint: 0 }), weak, 1e-9, "NBN : renfort indépendant des curseurs de couleur");
   assertNear(composeNbn({ nbnO3Boost: 0.7 }).o3Boost, 0.7, 0, "NBN : renfort manuel respecté");
   var flat = { RGB_st: nbnRGBWindow(), RGB_stKey: HOO.PRESETS.classic.nbnTarget }, out = null;
   try {
      HOO.applyRGB(flat.RGB_st.mainView, ["0.1", "0.1", "0.1"], "", "image unie");
      out = HOO.stageB(flat, HOO.withDefaults({ nxtRGB: 0, lhe1: false, lhe2: false }, HOO.PRESETS.classic));
      assertNear(out.o3Boost, HOO.PRESETS.classic.nbnO3Boost, 0, "NBN : sans nébuleuse, renfort du préréglage");
   } finally {
      if (out) out.window.forceClose();
      HOO.disposeChannels(flat);
   }
   return pass("NBN : renfort automatique (" + weak.toFixed(2) + " / " + strong.toFixed(2) + ")");
}

function test_stageB() {
   var before = openWindowIds().length;
   var r = [test_method(), test_orange_noO(), test_orange_strongO(), test_guards(), test_lhe_runs(),
      test_nbn_colors(), test_nbn_sky(), test_nbn_hue(), test_nbn_hue_pale(), test_nbn_sat_gamut(),
      test_nbn_tinted_sky(), test_nbn_sky_spread(), test_nbn_sat_faint(), test_nbn_sat_max(), test_nbn_dim_faint(), test_nbn_keep_ha(), test_nbn_auto_boost()];
   assertTrue(openWindowIds().length === before, "aucune fenêtre laissée ouverte (" + openWindowIds().join(",") + ")");
   return r.join("\n");
}
