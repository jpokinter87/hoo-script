// Tests de l'analyse de la cible, sur images synthétiques (bruit gaussien à germe fixe).
// Inclure avant : assert.js, HOOCore.js, test_stats.js (noiseImage).

// Vue RGB de 256 px : fond bg, bruit sigma, et un disque de nébuleuse (Hα en rampe du bord au
// centre) dont l'OIII vaut ratio × Hα ; G et B reçoivent aussi la fuite du Hα. nebula 0 : fond seul.
function analysisWindow(bg, sigma, nebula, ratio) {
   var S = 256, w = new ImageWindow(S, S, 3, 32, true, true, HOO.uid("test_analysis"));
   try {
      var v = w.mainView, r = new Rect(0, 0, S, S), a = new Float32Array(S * S);
      v.beginProcess();
      for (var c = 0; c < 3; c++) {
         var img = noiseImage(S, S, bg, sigma, 100 + c);
         img.getSamples(a, r, 0);
         img.free();
         var k = c === 0 ? 1 : HOO.ANALYSIS.kLeak + ratio;
         for (var y = 0; y < S; y++)
            for (var x = 0; x < S; x++) {
               var d = Math.sqrt((x - 128) * (x - 128) + (y - 128) * (y - 128));
               if (d < 50) a[y * S + x] += k * nebula * (1.5 - d / 100);
            }
         v.image.setSamples(a, r, c);
      }
      v.endProcess();
      return w;
   } catch (e) {
      w.forceClose();
      throw e;
   }
}

function analyzeSynthetic(bg, sigma, nebula, ratio) {
   var w = analysisWindow(bg, sigma, nebula, ratio);
   try {
      return HOO.analyzeTarget(w.mainView);
   } finally {
      w.forceClose();
   }
}

function test_analysis_suggestion() {
   var cases = [ // rapport OIII/Hα, conseil, confiance
      [0.00, "orangeV3", "nette"],
      [0.10, "orangeV3", "nette"],
      [0.175, "orangeV3", "faible"],
      [0.195, "classic", "faible"],
      [0.30, "classic", "nette"]
   ];
   for (var i = 0; i < cases.length; i++) {
      var c = cases[i], a = analyzeSynthetic(0.001, 2e-5, 0.004, c[0]);
      assertNear(a.oRatio, c[0], 0.004, "rapport OIII/Hα");
      assertTrue(a.suggestion === c[1] && a.confidence === c[2],
         "rapport " + c[0] + " → " + a.suggestion + ", " + a.confidence);
      assertNear(a.nebulaPct, 100 * Math.PI * 50 * 50 / 65536, 1, "part de nébuleuse (%)");
      assertTrue(a.warnings.length === 0, "aucun avertissement : " + a.warnings.join(" "));
   }
   assertNear(a.oShare, 100, 1, "OIII détecté dans toute la nébuleuse");
   return pass("analyse : conseil selon OIII/Hα");
}

function test_analysis_no_nebula() {
   var sigmas = [2e-5, 0]; // bruit seul, puis image constante (σ nul)
   for (var i = 0; i < sigmas.length; i++) {
      var a = analyzeSynthetic(0.001, sigmas[i], 0, 0);
      assertTrue(a.suggestion === null && a.confidence === null, "pas de conseil sans nébuleuse");
      assertTrue(a.warnings.length === 1 && a.warnings[0].indexOf("nébuleuse") >= 0, "avertissement");
   }
   return pass("analyse : fond seul, pas de conseil");
}

function test_analysis_background() {
   var a = analyzeSynthetic(0.03, 2e-5, 0.004, 0.30);
   assertNear(a.background[0], 0.03, 1e-3, "médiane du fond");
   assertTrue(a.suggestion === "classic" && a.confidence === "nette", "conseil inchangé");
   assertTrue(a.warnings.length === 1 && a.warnings[0].indexOf("Fond élevé (médiane 0,030)") === 0,
      "avertissement de fond : " + a.warnings.join(" "));
   assertTrue(a.rawStack === true, "fond 0,03 : empilement brut");
   [0.001, 0.002].forEach(function (bg) {
      assertTrue(analyzeSynthetic(bg, 2e-5, 0.004, 0.30).rawStack === false, "fond " + bg + " : master");
   });
   return pass("analyse : fond élevé signalé");
}

function test_analysis_gray() {
   var w = new ImageWindow(16, 16, 1, 32, true, false, HOO.uid("test_analysis_gray"));
   var refused = false;
   try {
      HOO.analyzeTarget(w.mainView);
   } catch (e) {
      refused = e.message.indexOf("RGB") >= 0;
   } finally {
      w.forceClose();
   }
   assertTrue(refused, "niveaux de gris refusés");
   return pass("analyse : niveaux de gris refusés");
}

function test_analysis_text() {
   var a = { oRatio: 0.264, oShare: 52.3, suggestion: "classic", confidence: "nette", warnings: [] };
   assertTrue(HOO.analysisText(a) ===
      "Analyse : OIII ≈ 0,26 × Hα (52 % de la nébuleuse) → <b>Classique</b> conseillé (seuils provisoires)",
      "texte, conseil net : " + HOO.analysisText(a));
   a.confidence = "faible";
   assertTrue(HOO.analysisText(a).indexOf("les deux peuvent convenir") > 0, "texte, confiance faible");
   var t = HOO.analysisText({ oRatio: null, oShare: null, suggestion: null, confidence: null, warnings: ["Attention."] });
   assertTrue(t.indexOf("Analyse : pas de conseil") === 0 && t.indexOf("conseillé") < 0, "texte sans conseil");
   assertTrue(/<font color="[^"]+">Attention\.<\/font>/.test(t), "avertissement en couleur");
   return pass("analyse : texte affiché");
}

function test_analysis() {
   return [test_analysis_suggestion(), test_analysis_no_nebula(), test_analysis_background(),
      test_analysis_gray(), test_analysis_text()].join("\n");
}
